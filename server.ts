import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import {
  clearAgentOpsTraces,
  getAgentOpsState,
  promoteCanaryPrompt,
  rollbackAgentOpsConfig,
  runAgentOpsBatch,
  updateAgentOpsConfig,
} from './server/agentOpsEngine.ts';
import { generateTailoredApplication, parseCvWithGemini } from './server/gemini.ts';
import {
  deepScanGermanyMarketRole,
  getCachedGermanyMarket,
  scanGermanySeniorMarket,
} from './server/germanyMarket.ts';
import { scanLinkedInCompaniesAndCareerPages } from './server/linkedinCompanyScanner.ts';
import { deepScanJobUrl, scanSinglePortal } from './server/scraper.ts';
import { store } from './server/store.ts';
import { isSafeHttpUrl, validateExternalPortalUrl } from './server/urlGuard.ts';
import type {
  AlertCriteria,
  ApplicationRecord,
  ApplicationStage,
  CalendarEvent,
  CandidateProfile,
  InterviewRound,
  JobNotification,
  PortalSource,
  PortalStrategy,
  ScanResultSummary,
} from './src/types/index.ts';
import { addDaysIso, generateIcsContent } from './src/utils/calendar.ts';
import {
  formatSalaryEur,
  jobMatchesAlertCriteria,
  scoreAndSortJobs,
  scoreJobForProfile,
} from './src/utils/matching.ts';

const PORT = Number(process.env.PORT) || 3000;

const ALLOWED_STAGES = new Set<ApplicationStage>([
  'Saved',
  'Applied',
  'Screening',
  'Technical Interview',
  'Final Round',
  'Offer',
  'Rejected',
]);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  // 1. Full application state bootstrap
  app.get('/api/state', (_req, res) => {
    res.json(store.getState());
  });

  // 2. Real-time Server-Sent Events stream for new matching job alerts
  app.get('/api/notifications/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`event: connected\ndata: ${JSON.stringify({ connectedAt: new Date().toISOString() })}\n\n`);
    store.addSseClient(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      store.removeSseClient(res);
    });
  });

  // 3. Live subscribable RFC 5545 .ics Calendar Feed
  app.get('/api/calendar.ics', (_req, res) => {
    const state = store.getState();
    const ics = generateIcsContent(state.events, 'KarriereFlow Interviews & Follow-ups');
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="karriereflow-schedule.ics"');
    res.send(ics);
  });

  // 4. Portal management (add custom URL pattern, toggle enabled, delete)
  app.post('/api/portals', (req, res) => {
    const { name, urlPattern, region, strategy, scanIntervalMinutes } = req.body ?? {};
    if (typeof urlPattern !== 'string' || !urlPattern.trim()) {
      return res.status(400).json({ error: 'Please provide a valid portal URL or URL pattern.' });
    }

    const validation = validateExternalPortalUrl(urlPattern);
    if (!validation.valid || !validation.normalizedUrl || !validation.hostname) {
      return res.status(400).json({ error: validation.reason || 'Invalid or unsafe portal URL.' });
    }

    const cleanName =
      typeof name === 'string' && name.trim().length > 0
        ? name.trim().slice(0, 80)
        : validation.hostname.replace(/^www\./, '');

    const validStrategy: PortalStrategy =
      strategy === 'live-api' || strategy === 'html-jsonld' || strategy === 'ai-search-grounding'
        ? strategy
        : 'html-jsonld';

    const newPortal: PortalSource = {
      id: `portal-${crypto.randomBytes(4).toString('hex')}`,
      name: cleanName,
      domain: validation.hostname.replace(/^www\./, ''),
      urlPattern: validation.normalizedUrl,
      region: typeof region === 'string' && region.trim() ? region.trim().slice(0, 60) : 'Europe / Germany',
      strategy: validStrategy,
      enabled: true,
      scanIntervalMinutes: Math.max(15, Math.min(1440, Number(scanIntervalMinutes) || 60)),
      lastScannedAt: null,
      lastJobsFound: 0,
      status: 'ready',
    };

    store.updateState((draft) => {
      draft.portals.unshift(newPortal);
    });

    return res.status(201).json(newPortal);
  });

  app.patch('/api/portals/:id', (req, res) => {
    const { id } = req.params;
    const { enabled, urlPattern, scanIntervalMinutes } = req.body ?? {};
    let updated: PortalSource | undefined;

    if (typeof urlPattern === 'string') {
      const check = validateExternalPortalUrl(urlPattern);
      if (!check.valid) {
        return res.status(400).json({ error: check.reason || 'Invalid URL pattern.' });
      }
    }

    store.updateState((draft) => {
      const target = draft.portals.find((p) => p.id === id);
      if (!target) return;
      if (typeof enabled === 'boolean') target.enabled = enabled;
      if (typeof urlPattern === 'string') {
        const check = validateExternalPortalUrl(urlPattern);
        if (check.valid && check.normalizedUrl && check.hostname) {
          target.urlPattern = check.normalizedUrl;
          target.domain = check.hostname.replace(/^www\./, '');
        }
      }
      if (typeof scanIntervalMinutes === 'number' && !Number.isNaN(scanIntervalMinutes)) {
        target.scanIntervalMinutes = Math.max(15, Math.min(1440, scanIntervalMinutes));
      }
      updated = target;
    });

    if (!updated) {
      return res.status(404).json({ error: 'Portal not found.' });
    }
    return res.json(updated);
  });

  app.delete('/api/portals/:id', (req, res) => {
    const { id } = req.params;
    let removed = false;
    store.updateState((draft) => {
      const before = draft.portals.length;
      draft.portals = draft.portals.filter((p) => p.id !== id);
      removed = draft.portals.length < before;
    });
    if (!removed) {
      return res.status(404).json({ error: 'Portal not found.' });
    }
    return res.json({ ok: true });
  });

  // 5. Trigger live multi-portal or single-portal scan
  app.post('/api/scan', async (req, res) => {
    const { portalId } = req.body ?? {};
    const state = store.getState();

    const targets = portalId
      ? state.portals.filter((p) => p.id === portalId)
      : [...state.portals.filter((p) => p.enabled)]
          .sort((a, b) => (a.strategy === 'live-api' ? -1 : b.strategy === 'live-api' ? 1 : 0))
          .slice(0, 8); // Prioritize live ATS & direct job APIs first, plus top search-grounded portals

    if (targets.length === 0) {
      return res.status(400).json({ error: 'No enabled portals selected for scanning.' });
    }

    const scanOutputs = await Promise.all(
      targets.map((portal) => scanSinglePortal(portal, state.profile)),
    );

    const nowIso = new Date().toISOString();
    let newJobsCount = 0;
    let liveScrapedCount = 0;
    const newlyTriggeredNotifications: JobNotification[] = [];

    store.updateState((draft) => {
      const existingIds = new Set(draft.jobs.map((j) => j.id));
      const existingTitleCompany = new Set(
        draft.jobs.map((j) => `${j.title.toLowerCase()}|${j.company.toLowerCase()}`),
      );

      for (const out of scanOutputs) {
        const portalRef = draft.portals.find((p) => p.id === out.portalId);
        if (portalRef) {
          portalRef.lastScannedAt = nowIso;
          portalRef.status = 'synced';
          portalRef.lastError = out.note;
          if (out.jobs.length > 0) {
            portalRef.lastJobsFound = out.jobs.length;
          }
        }

        for (const job of out.jobs) {
          liveScrapedCount += 1;
          const sig = `${job.title.toLowerCase()}|${job.company.toLowerCase()}`;
          if (existingIds.has(job.id) || existingTitleCompany.has(sig)) {
            continue;
          }
          existingIds.add(job.id);
          existingTitleCompany.add(sig);
          draft.jobs.unshift(job);
          newJobsCount += 1;

          // Evaluate real-time alert criteria
          const scored = { ...job, match: scoreJobForProfile(job, draft.profile) };
          const alertCheck = jobMatchesAlertCriteria(scored, draft.alertCriteria);
          if (alertCheck.matched) {
            const notif: JobNotification = {
              id: `notif-${crypto.randomBytes(4).toString('hex')}`,
              jobId: job.id,
              title: job.title,
              company: job.company,
              location: job.location,
              portalName: job.portalName,
              matchScore: scored.match.overallScore,
              cultureScore: scored.match.cultureScore,
              visaSponsorship: job.visaSponsorship,
              createdAt: nowIso,
              read: false,
              reason: alertCheck.reason,
            };
            draft.notifications.unshift(notif);
            newlyTriggeredNotifications.push(notif);
          }
        }
      }
    });

    for (const notif of newlyTriggeredNotifications) {
      store.broadcastNotification(notif);
    }

    const summary: ScanResultSummary = {
      scannedPortals: targets.length,
      newJobsCount,
      liveScrapedCount,
      notificationsTriggered: newlyTriggeredNotifications.length,
      completedAt: nowIso,
      portalReports: scanOutputs.map((o) => ({
        portalId: o.portalId,
        portalName: o.portalName,
        found: o.jobs.length,
        method: o.method,
        note: o.note,
      })),
    };
    store.broadcastScanUpdate(summary);

    return res.json({
      summary,
      state: store.getState(),
    });
  });

  // 5b. On-demand deep full-page scan of a single job's live URL for visa/relocation evidence & restrictions
  app.post('/api/jobs/:id/deep-scan', async (req, res) => {
    const { id } = req.params;
    const state = store.getState();
    const job = state.jobs.find((j) => j.id === id);
    if (!job) {
      return res.status(404).json({ error: 'Job listing not found.' });
    }

    try {
      const audit = await deepScanJobUrl(job);
      let updatedJob = job;

      store.updateState((draft) => {
        const target = draft.jobs.find((j) => j.id === id);
        if (!target) return;
        target.visaAudit = audit;
        target.visaSponsorship = audit.status === 'verified-sponsored';
        target.culture = {
          ...target.culture,
          visaRelocationSupport:
            audit.status === 'verified-sponsored'
              ? Math.max(target.culture.visaRelocationSupport, 94)
              : audit.status === 'restricted-local'
                ? 22
                : Math.min(target.culture.visaRelocationSupport, 68),
        };
        updatedJob = target;
      });

      return res.json({
        job: updatedJob,
        audit,
        state: store.getState(),
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not fetch live job page for deep audit.';
      return res.status(502).json({ error: message });
    }
  });

  // 5c. Live Germany Senior+ Software Engineering Market Index (cached read + on-demand live refresh)
  app.get('/api/germany-market', async (_req, res) => {
    const cached = getCachedGermanyMarket();
    if (cached) {
      return res.json(cached);
    }
    try {
      const snapshot = await scanGermanySeniorMarket(store.getState().jobs);
      return res.json(snapshot);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not fetch live Germany engineering market data.';
      return res.status(502).json({ error: message });
    }
  });

  app.post('/api/germany-market/refresh', async (_req, res) => {
    try {
      const snapshot = await scanGermanySeniorMarket(store.getState().jobs);
      return res.json(snapshot);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to refresh Germany senior engineering companies.';
      return res.status(502).json({ error: message });
    }
  });

  app.post('/api/germany-market/linkedin-scan', async (req, res) => {
    const { searchUrl, roleQuery, maxPages } = req.body ?? {};
    const urlStr =
      typeof searchUrl === 'string' && searchUrl.trim()
        ? searchUrl.trim()
        : 'https://www.linkedin.com/jobs/search-results/?keywords=germany';
    try {
      const result = await scanLinkedInCompaniesAndCareerPages({
        searchUrl: urlStr,
        roleQuery: typeof roleQuery === 'string' ? roleQuery.trim() : 'Software Engineer',
        maxPages: typeof maxPages === 'number' ? maxPages : 6,
      });
      return res.json(result);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to scan LinkedIn companies and career pages.';
      return res.status(502).json({ error: message });
    }
  });

  app.post('/api/germany-market/deep-scan-role', async (req, res) => {
    const { applyUrl, company, title } = req.body ?? {};
    if (typeof applyUrl !== 'string' || !applyUrl.trim()) {
      return res.status(400).json({ error: 'A valid job posting URL is required for deep scan.' });
    }
    try {
      const result = await deepScanGermanyMarketRole({
        applyUrl: applyUrl.trim(),
        company: typeof company === 'string' ? company.trim() : undefined,
        title: typeof title === 'string' ? title.trim() : undefined,
      });
      return res.json(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not fetch live job page for deep profile scan.';
      return res.status(502).json({ error: message });
    }
  });

  // 5d. Stateless in-memory CV parsing via Gemini (never persists personal CV files to server disk)
  app.post('/api/cv/parse', async (req, res) => {
    const { fileName, mimeType, base64Data, textContent } = req.body ?? {};
    const cleanName = typeof fileName === 'string' && fileName.trim() ? fileName.trim().slice(0, 180) : 'resume.pdf';
    const cleanMime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : 'text/plain';

    const allowedMimes = new Set(['application/pdf', 'text/plain', 'text/markdown']);
    if (!allowedMimes.has(cleanMime)) {
      return res.status(400).json({ error: 'Only PDF (.pdf) and plain text (.txt, .md) CVs are supported.' });
    }

    if (cleanMime === 'application/pdf') {
      if (typeof base64Data !== 'string' || base64Data.length < 40) {
        return res.status(400).json({ error: 'Uploaded PDF data is missing or empty.' });
      }
      if (base64Data.length > 7_000_000) {
        return res.status(413).json({ error: 'Uploaded PDF exceeds the 5 MB limit.' });
      }
    } else if (typeof textContent !== 'string' || textContent.trim().length < 20) {
      return res.status(400).json({ error: 'CV text content is too short to extract a profile.' });
    }

    try {
      const parsedProfile = await parseCvWithGemini({
        fileName: cleanName,
        mimeType: cleanMime,
        base64Data: typeof base64Data === 'string' ? base64Data : undefined,
        textContent: typeof textContent === 'string' ? textContent : undefined,
      });
      return res.json({
        parsedProfile,
        cvFileName: cleanName,
        cvMimeType: cleanMime,
        parsedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to parse uploaded CV.';
      return res.status(502).json({ error: message });
    }
  });

  // 6. AI Resume & Cover Letter (Anschreiben) Tailoring via Gemini 4 Hydrogen
  app.post('/api/ai/tailor', async (req, res) => {
    const { jobId, language, tone, profileOverride } = req.body ?? {};
    const state = store.getState();
    const job = state.jobs.find((j) => j.id === jobId);
    if (!job) {
      return res.status(404).json({ error: 'Selected job listing was not found.' });
    }

    const validLang: 'EN' | 'DE' = language === 'DE' ? 'DE' : 'EN';
    const validTone: 'German Formal' | 'Modern Tech' | 'Executive Concise' =
      tone === 'German Formal' || tone === 'Executive Concise' ? tone : 'Modern Tech';

    const effectiveProfile: CandidateProfile =
      profileOverride && typeof profileOverride === 'object' && typeof profileOverride.masterResume === 'string'
        ? { ...state.profile, ...(profileOverride as Partial<CandidateProfile>) }
        : state.profile;

    try {
      const docs = await generateTailoredApplication({
        profile: effectiveProfile,
        job,
        language: validLang,
        tone: validTone,
      });

      // Attach tailored docs to existing application if already tracked
      store.updateState((draft) => {
        const existingApp = draft.applications.find((a) => a.jobId === job.id);
        if (existingApp) {
          existingApp.tailoredDocs = docs;
          existingApp.updatedAt = new Date().toISOString();
        }
      });

      return res.json(docs);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate tailored resume and cover letter.';
      return res.status(502).json({ error: message });
    }
  });

  // 6b. LLMOps & AgentOps Control Plane (Model Gateway, Canary Rollout, Quality Gate, Telemetry & Rollback)
  app.get('/api/agentops/state', (_req, res) => {
    return res.json(getAgentOpsState());
  });

  app.put('/api/agentops/config', (req, res) => {
    const { config, reason } = req.body ?? {};
    if (!config || typeof config !== 'object') {
      return res.status(400).json({ error: 'Invalid AgentOps config payload.' });
    }
    const updated = updateAgentOpsConfig(
      config,
      typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 140) : undefined,
    );
    return res.json(updated);
  });

  app.post('/api/agentops/promote-canary', (_req, res) => {
    const result = promoteCanaryPrompt();
    return res.json(result);
  });

  app.post('/api/agentops/rollback', (_req, res) => {
    const result = rollbackAgentOpsConfig();
    if (!result.restoredSnapshot) {
      return res.status(400).json({ error: 'No prior configuration snapshot available to roll back.' });
    }
    return res.json(result);
  });

  app.post('/api/agentops/traces/clear', (_req, res) => {
    return res.json(clearAgentOpsTraces());
  });

  app.post('/api/agentops/run', async (req, res) => {
    const { jobIds, language, tone, simulatePrimaryFailure, profileOverride } = req.body ?? {};
    const state = store.getState();

    const effectiveProfile: CandidateProfile =
      profileOverride &&
      typeof profileOverride === 'object' &&
      typeof profileOverride.masterResume === 'string'
        ? { ...state.profile, ...(profileOverride as Partial<CandidateProfile>) }
        : state.profile;

    const scoredJobs = scoreAndSortJobs(state.jobs, effectiveProfile);
    if (scoredJobs.length === 0) {
      return res.status(400).json({ error: 'No jobs available in the feed to run the AgentOps pipeline.' });
    }

    const validLang: 'EN' | 'DE' = language === 'DE' ? 'DE' : 'EN';
    const validTone: 'German Formal' | 'Modern Tech' | 'Executive Concise' =
      tone === 'German Formal' || tone === 'Executive Concise' ? tone : 'Modern Tech';

    const cleanJobIds = Array.isArray(jobIds)
      ? jobIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).slice(0, 6)
      : undefined;

    try {
      const result = await runAgentOpsBatch({
        scoredJobs,
        profile: effectiveProfile,
        jobIds: cleanJobIds,
        language: validLang,
        tone: validTone,
        simulatePrimaryFailure: Boolean(simulatePrimaryFailure),
      });
      return res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AgentOps batch run failed.';
      return res.status(502).json({ error: message });
    }
  });

  app.post('/api/agentops/run-stream', async (req, res) => {
    const { jobIds, language, tone, simulatePrimaryFailure, profileOverride } = req.body ?? {};
    const state = store.getState();

    const effectiveProfile: CandidateProfile =
      profileOverride &&
      typeof profileOverride === 'object' &&
      typeof profileOverride.masterResume === 'string'
        ? { ...state.profile, ...(profileOverride as Partial<CandidateProfile>) }
        : state.profile;

    const scoredJobs = scoreAndSortJobs(state.jobs, effectiveProfile);
    if (scoredJobs.length === 0) {
      return res.status(400).json({ error: 'No jobs available in the feed to run the AgentOps pipeline.' });
    }

    const validLang: 'EN' | 'DE' = language === 'DE' ? 'DE' : 'EN';
    const validTone: 'German Formal' | 'Modern Tech' | 'Executive Concise' =
      tone === 'German Formal' || tone === 'Executive Concise' ? tone : 'Modern Tech';

    const cleanJobIds = Array.isArray(jobIds)
      ? jobIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).slice(0, 6)
      : undefined;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (payload: unknown) => {
      if (res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      await runAgentOpsBatch({
        scoredJobs,
        profile: effectiveProfile,
        jobIds: cleanJobIds,
        language: validLang,
        tone: validTone,
        simulatePrimaryFailure: Boolean(simulatePrimaryFailure),
        onEvent: (ev) => writeEvent(ev),
      });
    } catch (err) {
      writeEvent({
        type: 'error',
        message: err instanceof Error ? err.message : 'AgentOps live stream failed.',
      });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // 7. Create or confirm an application (+ automatic 7-day Calendar follow-up reminder when confirmed Applied)
  app.post('/api/applications', (req, res) => {
    const {
      jobId,
      quickApplied,
      tailoredDocs,
      stage,
      notes,
      submissionConfirmed,
      confirmationRef,
      appliedViaUrl,
    } = req.body ?? {};
    const state = store.getState();
    const job = state.jobs.find((j) => j.id === jobId);
    if (!job) {
      return res.status(404).json({ error: 'Job not found.' });
    }

    const existing = state.applications.find((a) => a.jobId === job.id);
    const nowIso = new Date().toISOString();
    const followUpStart = addDaysIso(nowIso, 7, 9);
    const followUpEnd = addDaysIso(nowIso, 7, 9.5);
    const cleanAppliedViaUrl =
      typeof appliedViaUrl === 'string' && isSafeHttpUrl(appliedViaUrl.trim())
        ? appliedViaUrl.trim()
        : job.applyUrl && isSafeHttpUrl(job.applyUrl)
          ? job.applyUrl
          : isSafeHttpUrl(job.sourceUrl)
            ? job.sourceUrl
            : undefined;
    const cleanConfRef =
      typeof confirmationRef === 'string' && confirmationRef.trim()
        ? confirmationRef.trim().slice(0, 120)
        : undefined;

    if (existing) {
      let updatedApp = existing;
      let autoEvent: CalendarEvent | null = null;

      store.updateState((draft) => {
        const target = draft.applications.find((a) => a.id === existing.id);
        if (!target) return;
        const wasSaved = target.stage === 'Saved';
        if (stage && ALLOWED_STAGES.has(stage)) target.stage = stage;
        else if (submissionConfirmed) target.stage = 'Applied';
        if (tailoredDocs) target.tailoredDocs = tailoredDocs;
        if (typeof notes === 'string' && notes.trim()) target.notes = notes.trim();
        if (typeof submissionConfirmed === 'boolean') {
          target.submissionConfirmed = submissionConfirmed;
          if (submissionConfirmed) {
            target.confirmedAt = nowIso;
            target.appliedAt = nowIso;
          }
        }
        if (cleanConfRef !== undefined) target.confirmationRef = cleanConfRef;
        if (cleanAppliedViaUrl) target.appliedViaUrl = cleanAppliedViaUrl;
        target.updatedAt = nowIso;

        if (wasSaved && target.stage === 'Applied') {
          target.nextFollowUpDate = followUpStart;
          const alreadyHasFollowUp = draft.events.some(
            (e) => e.applicationId === target.id && e.type === 'Follow-up',
          );
          if (!alreadyHasFollowUp) {
            autoEvent = {
              id: `ev-${crypto.randomBytes(4).toString('hex')}`,
              title: `Follow-up: ${job.title.slice(0, 42)}`,
              type: 'Follow-up',
              startIso: followUpStart,
              endIso: followUpEnd,
              company: job.company,
              locationOrLink: cleanAppliedViaUrl || `Portal: ${job.portalName}`,
              applicationId: target.id,
              notes: `Automatic 7-day follow-up reminder after confirming external submission to ${job.company}.`,
              syncedToExternal: false,
            };
            draft.events.push(autoEvent);
          }
        }
        updatedApp = target;
      });
      return res.json({ application: updatedApp, autoEvent, state: store.getState() });
    }

    const breakdown = scoreJobForProfile(job, state.profile);
    const initialStage: ApplicationStage =
      stage && ALLOWED_STAGES.has(stage) ? stage : submissionConfirmed ? 'Applied' : 'Saved';
    const isConfirmed =
      typeof submissionConfirmed === 'boolean'
        ? submissionConfirmed
        : initialStage !== 'Saved';

    const newApp: ApplicationRecord = {
      id: `app-${crypto.randomBytes(4).toString('hex')}`,
      jobId: job.id,
      jobTitle: job.title,
      company: job.company,
      location: job.location,
      portalName: job.portalName,
      sourceUrl: isSafeHttpUrl(job.sourceUrl) ? job.sourceUrl : 'https://www.arbeitnow.com/',
      applyUrl: job.applyUrl && isSafeHttpUrl(job.applyUrl) ? job.applyUrl : undefined,
      companyCareersUrl:
        job.companyCareersUrl && isSafeHttpUrl(job.companyCareersUrl)
          ? job.companyCareersUrl
          : undefined,
      urlType: job.urlType,
      stage: initialStage,
      appliedAt: nowIso,
      updatedAt: nowIso,
      matchScore: breakdown.overallScore,
      cultureScore: breakdown.cultureScore,
      salaryRange: formatSalaryEur(job.salaryMinEur, job.salaryMaxEur),
      quickApplied: Boolean(quickApplied),
      submissionConfirmed: isConfirmed,
      confirmedAt: isConfirmed ? nowIso : undefined,
      confirmationRef: cleanConfRef,
      appliedViaUrl: cleanAppliedViaUrl,
      tailoredDocs,
      interviews: [],
      notes:
        typeof notes === 'string' && notes.trim()
          ? notes.trim()
          : isConfirmed
            ? `Confirmed external application submission (${breakdown.overallScore}% match).`
            : 'Saved draft — open the Direct Apply URL to submit on the employer site, then confirm.',
      nextFollowUpDate: initialStage === 'Applied' ? followUpStart : undefined,
    };

    let autoEvent: CalendarEvent | null = null;
    if (initialStage === 'Applied') {
      autoEvent = {
        id: `ev-${crypto.randomBytes(4).toString('hex')}`,
        title: `Follow-up: ${job.title.slice(0, 42)}`,
        type: 'Follow-up',
        startIso: followUpStart,
        endIso: followUpEnd,
        company: job.company,
        locationOrLink: cleanAppliedViaUrl || `Portal: ${job.portalName}`,
        applicationId: newApp.id,
        notes: `Automatic 7-day follow-up reminder after confirming external submission to ${job.company}.`,
        syncedToExternal: false,
      };
    }

    store.updateState((draft) => {
      draft.applications.unshift(newApp);
      if (autoEvent) {
        draft.events.push(autoEvent);
      }
    });

    return res.status(201).json({
      application: newApp,
      autoEvent,
      state: store.getState(),
    });
  });

  // 7b. Log or mark ANY job as manually applied (from Germany Market, Job Feed, or external sites)
  app.post('/api/applications/manual', (req, res) => {
    const {
      jobTitle,
      company,
      location,
      portalName,
      applyUrl,
      companyCareersUrl,
      stage,
      matchScore,
      salaryRange,
      confirmationRef,
      notes,
      scheduleFollowUp,
    } = req.body ?? {};

    if (typeof jobTitle !== 'string' || !jobTitle.trim() || typeof company !== 'string' || !company.trim()) {
      return res.status(400).json({ error: 'Both role title and company name are required.' });
    }

    const cleanTitle = jobTitle.trim().slice(0, 160);
    const cleanCompany = company.trim().slice(0, 120);
    const cleanLocation =
      typeof location === 'string' && location.trim()
        ? location.trim().slice(0, 120)
        : 'Germany';
    const cleanPortal =
      typeof portalName === 'string' && portalName.trim()
        ? portalName.trim().slice(0, 80)
        : 'Manual / Direct Site';
    const cleanApplyUrl =
      typeof applyUrl === 'string' && applyUrl.trim() && isSafeHttpUrl(applyUrl.trim())
        ? applyUrl.trim()
        : undefined;
    const cleanCareersUrl =
      typeof companyCareersUrl === 'string' &&
      companyCareersUrl.trim() &&
      isSafeHttpUrl(companyCareersUrl.trim())
        ? companyCareersUrl.trim()
        : undefined;
    const cleanConfRef =
      typeof confirmationRef === 'string' && confirmationRef.trim()
        ? confirmationRef.trim().slice(0, 120)
        : undefined;
    const cleanSalary =
      typeof salaryRange === 'string' && salaryRange.trim()
        ? salaryRange.trim().slice(0, 60)
        : 'Undisclosed';
    const cleanNotes =
      typeof notes === 'string' && notes.trim()
        ? notes.trim().slice(0, 1000)
        : '';
    const initialStage: ApplicationStage =
      stage && ALLOWED_STAGES.has(stage) ? stage : 'Applied';
    const isConfirmed = initialStage !== 'Saved';
    const numericFit =
      typeof matchScore === 'number' && Number.isFinite(matchScore)
        ? Math.max(0, Math.min(100, Math.round(matchScore)))
        : 85;

    const nowIso = new Date().toISOString();
    const followUpStart = addDaysIso(nowIso, 7, 9);
    const followUpEnd = addDaysIso(nowIso, 7, 9.5);
    const wantFollowUp = scheduleFollowUp !== false && initialStage === 'Applied';

    const state = store.getState();
    const normUrl = cleanApplyUrl ? cleanApplyUrl.toLowerCase().replace(/\/+$/, '') : '';
    const existing = state.applications.find((a) => {
      if (normUrl) {
        const urls = [a.applyUrl, a.appliedViaUrl, a.sourceUrl]
          .filter((u): u is string => Boolean(u))
          .map((u) => u.toLowerCase().replace(/\/+$/, ''));
        if (urls.includes(normUrl)) return true;
      }
      return (
        a.company.trim().toLowerCase() === cleanCompany.toLowerCase() &&
        a.jobTitle.trim().toLowerCase() === cleanTitle.toLowerCase()
      );
    });

    if (existing) {
      let updatedApp = existing;
      let autoEvent: CalendarEvent | null = null;
      store.updateState((draft) => {
        const target = draft.applications.find((a) => a.id === existing.id);
        if (!target) return;
        target.stage = initialStage;
        target.location = cleanLocation;
        target.portalName = cleanPortal;
        if (cleanApplyUrl) {
          target.applyUrl = cleanApplyUrl;
          target.appliedViaUrl = cleanApplyUrl;
          target.sourceUrl = cleanApplyUrl;
        }
        if (cleanCareersUrl) target.companyCareersUrl = cleanCareersUrl;
        if (cleanConfRef !== undefined) target.confirmationRef = cleanConfRef;
        if (cleanSalary !== 'Undisclosed') target.salaryRange = cleanSalary;
        if (cleanNotes) target.notes = cleanNotes;
        target.submissionConfirmed = isConfirmed;
        if (isConfirmed) {
          target.confirmedAt = nowIso;
          target.appliedAt = nowIso;
        }
        target.updatedAt = nowIso;

        if (wantFollowUp) {
          target.nextFollowUpDate = followUpStart;
          const alreadyHasFollowUp = draft.events.some(
            (e) => e.applicationId === target.id && e.type === 'Follow-up',
          );
          if (!alreadyHasFollowUp) {
            autoEvent = {
              id: `ev-${crypto.randomBytes(4).toString('hex')}`,
              title: `Follow-up: ${cleanTitle.slice(0, 42)}`,
              type: 'Follow-up',
              startIso: followUpStart,
              endIso: followUpEnd,
              company: cleanCompany,
              locationOrLink: cleanApplyUrl || `Portal: ${cleanPortal}`,
              applicationId: target.id,
              notes: `Automatic 7-day follow-up reminder after marking manual application to ${cleanCompany}.`,
              syncedToExternal: false,
            };
            draft.events.push(autoEvent);
          }
        }
        updatedApp = target;
      });
      return res.json({ application: updatedApp, autoEvent, state: store.getState() });
    }

    const manualId = `app-manual-${crypto.randomBytes(4).toString('hex')}`;
    const newApp: ApplicationRecord = {
      id: manualId,
      jobId: `manual-${crypto.randomBytes(4).toString('hex')}`,
      jobTitle: cleanTitle,
      company: cleanCompany,
      location: cleanLocation,
      portalName: cleanPortal,
      sourceUrl: cleanApplyUrl || cleanCareersUrl || 'https://europa.eu/eures/',
      applyUrl: cleanApplyUrl,
      companyCareersUrl: cleanCareersUrl,
      urlType: cleanApplyUrl ? 'direct-posting' : undefined,
      stage: initialStage,
      appliedAt: nowIso,
      updatedAt: nowIso,
      matchScore: numericFit,
      cultureScore: 85,
      salaryRange: cleanSalary,
      quickApplied: false,
      submissionConfirmed: isConfirmed,
      confirmedAt: isConfirmed ? nowIso : undefined,
      confirmationRef: cleanConfRef,
      appliedViaUrl: cleanApplyUrl,
      interviews: [],
      notes:
        cleanNotes ||
        (isConfirmed
          ? `Manually marked as applied via ${cleanPortal}.`
          : `Saved manually via ${cleanPortal}.`),
      nextFollowUpDate: wantFollowUp ? followUpStart : undefined,
    };

    let autoEvent: CalendarEvent | null = null;
    if (wantFollowUp) {
      autoEvent = {
        id: `ev-${crypto.randomBytes(4).toString('hex')}`,
        title: `Follow-up: ${cleanTitle.slice(0, 42)}`,
        type: 'Follow-up',
        startIso: followUpStart,
        endIso: followUpEnd,
        company: cleanCompany,
        locationOrLink: cleanApplyUrl || `Portal: ${cleanPortal}`,
        applicationId: newApp.id,
        notes: `Automatic 7-day follow-up reminder after marking manual application to ${cleanCompany}.`,
        syncedToExternal: false,
      };
    }

    store.updateState((draft) => {
      draft.applications.unshift(newApp);
      if (autoEvent) {
        draft.events.push(autoEvent);
      }
    });

    return res.status(201).json({
      application: newApp,
      autoEvent,
      state: store.getState(),
    });
  });

  // 8. Update application stage, confirmation receipt, notes, or tailored docs
  app.patch('/api/applications/:id', (req, res) => {
    const { id } = req.params;
    const { stage, notes, tailoredDocs, submissionConfirmed, confirmationRef, appliedViaUrl } =
      req.body ?? {};
    let updated: ApplicationRecord | undefined;
    const nowIso = new Date().toISOString();

    store.updateState((draft) => {
      const target = draft.applications.find((a) => a.id === id);
      if (!target) return;
      if (stage && ALLOWED_STAGES.has(stage)) {
        target.stage = stage;
      }
      if (typeof notes === 'string') {
        target.notes = notes;
      }
      if (tailoredDocs) {
        target.tailoredDocs = tailoredDocs;
      }
      if (typeof submissionConfirmed === 'boolean') {
        target.submissionConfirmed = submissionConfirmed;
        if (submissionConfirmed && !target.confirmedAt) {
          target.confirmedAt = nowIso;
        }
        if (submissionConfirmed && target.stage === 'Saved') {
          target.stage = 'Applied';
          target.appliedAt = nowIso;
        }
      }
      if (typeof confirmationRef === 'string') {
        target.confirmationRef = confirmationRef.trim().slice(0, 120) || undefined;
      }
      if (typeof appliedViaUrl === 'string' && isSafeHttpUrl(appliedViaUrl.trim())) {
        target.appliedViaUrl = appliedViaUrl.trim();
      }
      target.updatedAt = nowIso;
      updated = target;
    });

    if (!updated) {
      return res.status(404).json({ error: 'Application not found.' });
    }
    return res.json({ application: updated, state: store.getState() });
  });

  app.delete('/api/applications/:id', (req, res) => {
    const { id } = req.params;
    store.updateState((draft) => {
      draft.applications = draft.applications.filter((a) => a.id !== id);
      draft.events = draft.events.filter((e) => e.applicationId !== id);
    });
    return res.json({ ok: true, state: store.getState() });
  });

  // 9. Log an interview round & automatically sync it to the Calendar
  app.post('/api/applications/:id/interviews', (req, res) => {
    const { id } = req.params;
    const { date, type, interviewer, outcome, notes, locationOrLink } = req.body ?? {};
    if (typeof date !== 'string' || !date.trim() || typeof interviewer !== 'string' || !interviewer.trim()) {
      return res.status(400).json({ error: 'Interview date and interviewer name are required.' });
    }

    const startDate = new Date(date);
    if (Number.isNaN(startDate.getTime())) {
      return res.status(400).json({ error: 'Invalid interview date format.' });
    }
    const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);

    const newRound: InterviewRound = {
      id: `iv-${crypto.randomBytes(4).toString('hex')}`,
      date: startDate.toISOString(),
      type: type || 'Technical Challenge',
      interviewer: interviewer.trim().slice(0, 100),
      outcome: outcome || 'Scheduled',
      notes: typeof notes === 'string' ? notes.trim().slice(0, 600) : '',
    };

    let foundApp: ApplicationRecord | undefined;
    store.updateState((draft) => {
      const target = draft.applications.find((a) => a.id === id);
      if (!target) return;
      target.interviews.push(newRound);
      target.updatedAt = new Date().toISOString();
      if (target.stage === 'Applied' || target.stage === 'Saved') {
        target.stage = newRound.type === 'HR Screen' ? 'Screening' : 'Technical Interview';
      }
      draft.events.push({
        id: `ev-${crypto.randomBytes(4).toString('hex')}`,
        title: `${newRound.type} (${newRound.interviewer})`,
        type: 'Interview',
        startIso: startDate.toISOString(),
        endIso: endDate.toISOString(),
        company: target.company,
        locationOrLink:
          typeof locationOrLink === 'string' && locationOrLink.trim()
            ? locationOrLink.trim()
            : 'Video Interview',
        applicationId: target.id,
        notes: newRound.notes || `Interview round for ${target.jobTitle}`,
        syncedToExternal: false,
      });
      foundApp = target;
    });

    if (!foundApp) {
      return res.status(404).json({ error: 'Application not found.' });
    }
    return res.status(201).json({ application: foundApp, state: store.getState() });
  });

  // 10. Calendar events CRUD
  app.post('/api/events', (req, res) => {
    const { title, type, startIso, endIso, company, locationOrLink, notes, applicationId } = req.body ?? {};
    if (typeof title !== 'string' || !title.trim() || typeof startIso !== 'string') {
      return res.status(400).json({ error: 'Event title and start time are required.' });
    }
    const start = new Date(startIso);
    if (Number.isNaN(start.getTime())) {
      return res.status(400).json({ error: 'Invalid start date.' });
    }
    const end = endIso && !Number.isNaN(new Date(endIso).getTime())
      ? new Date(endIso)
      : new Date(start.getTime() + 45 * 60 * 1000);

    const newEvent: CalendarEvent = {
      id: `ev-${crypto.randomBytes(4).toString('hex')}`,
      title: title.trim().slice(0, 120),
      type: ['Interview', 'Follow-up', 'Deadline', 'Prep'].includes(type) ? type : 'Interview',
      startIso: start.toISOString(),
      endIso: end.toISOString(),
      company: typeof company === 'string' && company.trim() ? company.trim().slice(0, 80) : 'General',
      locationOrLink: typeof locationOrLink === 'string' ? locationOrLink.trim().slice(0, 200) : 'Video Call',
      applicationId: typeof applicationId === 'string' ? applicationId : undefined,
      notes: typeof notes === 'string' ? notes.trim().slice(0, 500) : '',
      syncedToExternal: false,
    };

    store.updateState((draft) => {
      draft.events.push(newEvent);
    });

    return res.status(201).json({ event: newEvent, state: store.getState() });
  });

  app.delete('/api/events/:id', (req, res) => {
    const { id } = req.params;
    store.updateState((draft) => {
      draft.events = draft.events.filter((e) => e.id !== id);
    });
    return res.json({ ok: true, state: store.getState() });
  });

  // 11. Update Candidate Profile & Alert Criteria
  app.put('/api/profile', (req, res) => {
    const { profile, alertCriteria } = req.body ?? {};
    store.updateState((draft) => {
      if (profile && typeof profile === 'object') {
        draft.profile = { ...draft.profile, ...(profile as Partial<CandidateProfile>) };
      }
      if (alertCriteria && typeof alertCriteria === 'object') {
        draft.alertCriteria = { ...draft.alertCriteria, ...(alertCriteria as Partial<AlertCriteria>) };
      }
    });
    return res.json(store.getState());
  });

  // 12. Notifications read / mark-all-read / trigger live test alert
  app.post('/api/notifications/read-all', (_req, res) => {
    store.updateState((draft) => {
      for (const n of draft.notifications) {
        n.read = true;
      }
    });
    return res.json(store.getState());
  });

  app.patch('/api/notifications/:id/read', (req, res) => {
    const { id } = req.params;
    store.updateState((draft) => {
      const target = draft.notifications.find((n) => n.id === id);
      if (target) target.read = true;
    });
    return res.json(store.getState());
  });

  app.get('/healthz', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  // Mount Vite dev server in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KarriereFlow server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start KarriereFlow server:', err);
  process.exit(1);
});
