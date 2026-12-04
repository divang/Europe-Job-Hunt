/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { AgentOpsView } from './components/AgentOpsView';
import {
  applyStreamEventToWorkflow,
  createInitialLiveWorkflowState,
  hydrateWorkflowFromTraces,
  LiveWorkflowState,
} from './components/AgentOpsWorkflowCanvas';
import { AnalyticsView } from './components/AnalyticsView';
import { ApplyConfirmModal, ConfirmApplicationPayload } from './components/ApplyConfirmModal';
import { CalendarView } from './components/CalendarView';
import { CvMatchModal } from './components/CvMatchModal';
import { GermanyMarketView } from './components/GermanyMarketView';
import { JobFeedView } from './components/JobFeedView';
import {
  ManualAppliedModal,
  ManualAppliedPrefill,
  ManualAppliedSubmitPayload,
} from './components/ManualAppliedModal';
import { NotificationDrawer } from './components/NotificationDrawer';
import { PortalsView } from './components/PortalsView';
import { ProfileView } from './components/ProfileView';
import { NavSection, Sidebar } from './components/Sidebar';
import { TailorStudioView } from './components/TailorStudioView';
import { TopBar } from './components/TopBar';
import { TrackerView } from './components/TrackerView';
import { INITIAL_STATE } from './data/seedData';
import {
  AgentOpsConfig,
  AgentOpsStatePayload,
  AgentOpsStreamEvent,
  AlertCriteria,
  ApplicationStage,
  AppStatePayload,
  CalendarEvent,
  CandidateProfile,
  GermanyMarketSnapshot,
  InterviewRound,
  JobNotification,
  LinkedInDiscoveryResult,
  PortalStrategy,
  ScanResultSummary,
  TailoredDocuments,
} from './types';
import { computeAnalytics } from './utils/analytics';
import {
  serializeApplicationsToCsv,
  triggerTextFileDownload,
} from './utils/applicationExport';
import { scoreAndSortJobs } from './utils/matching';
import {
  deleteUserCvProfile,
  saveUserCvProfile,
  signInWithGoogle,
  signOutGoogle,
  StoredCvMetadata,
  subscribeAuthState,
  subscribeUserCvProfile,
} from './firebase';

export default function App() {
  const [appState, setAppState] = useState<AppStatePayload>(INITIAL_STATE);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<NavSection>('feed');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [tailorJobId, setTailorJobId] = useState<string | null>(INITIAL_STATE.jobs[0]?.id ?? null);
  const [tailoredCache, setTailoredCache] = useState<Record<string, TailoredDocuments>>({});
  const [isScanning, setIsScanning] = useState(false);
  const [scanningPortalId, setScanningPortalId] = useState<string | null>(null);
  const [lastScan, setLastScan] = useState<ScanResultSummary | null>(null);
  const [applyingJobId, setApplyingJobId] = useState<string | null>(null);
  const [deepScanningJobId, setDeepScanningJobId] = useState<string | null>(null);
  const [applyModalJobId, setApplyModalJobId] = useState<string | null>(null);
  const [applyModalDocs, setApplyModalDocs] = useState<TailoredDocuments | undefined>(undefined);
  const [germanyMarket, setGermanyMarket] = useState<GermanyMarketSnapshot | null>(null);
  const [germanyMarketLoading, setGermanyMarketLoading] = useState(false);
  const [germanyMarketRefreshing, setGermanyMarketRefreshing] = useState(false);
  const [germanyMarketError, setGermanyMarketError] = useState<string | null>(null);
  const [deepScanningRoleUrl, setDeepScanningRoleUrl] = useState<string | null>(null);
  const [linkedinScanning, setLinkedinScanning] = useState(false);
  const [linkedinResult, setLinkedinResult] = useState<LinkedInDiscoveryResult | null>(null);
  const [linkedinError, setLinkedinError] = useState<string | null>(null);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualModalPrefill, setManualModalPrefill] = useState<ManualAppliedPrefill | null>(null);
  const [savingManualApp, setSavingManualApp] = useState(false);
  const [agentOpsState, setAgentOpsState] = useState<AgentOpsStatePayload | null>(null);
  const [liveWorkflow, setLiveWorkflow] = useState<LiveWorkflowState>(() =>
    createInitialLiveWorkflowState(),
  );
  const [agentOpsRunning, setAgentOpsRunning] = useState(false);
  const [agentOpsSavingConfig, setAgentOpsSavingConfig] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Firebase Auth & private per-user Firestore CV state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [privateCvProfile, setPrivateCvProfile] = useState<CandidateProfile | null>(null);
  const [privateCvMeta, setPrivateCvMeta] = useState<StoredCvMetadata | null>(null);
  const [cvModalOpen, setCvModalOpen] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  // Load persisted state from Express backend
  useEffect(() => {
    let mounted = true;
    fetch('/api/state')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed to load state'))))
      .then((data: AppStatePayload) => {
        if (mounted && data && Array.isArray(data.jobs)) {
          setAppState(data);
          if (data.jobs[0]) {
            setTailorJobId((prev) => prev ?? data.jobs[0].id);
          }
        }
      })
      .catch(() => {
        // Keep seed state if backend is restarting
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    // Preload cached Germany senior engineering market count for sidebar badge
    fetch('/api/germany-market')
      .then((res) => (res.ok ? res.json() : null))
      .then((snap: GermanyMarketSnapshot | null) => {
        if (mounted && snap && Array.isArray(snap.companies)) {
          setGermanyMarket(snap);
        }
      })
      .catch(() => {
        // Will load on section click
      });

    // Preload AgentOps Control Plane state
    fetch('/api/agentops/state')
      .then((res) => (res.ok ? res.json() : null))
      .then((ao: AgentOpsStatePayload | null) => {
        if (mounted && ao && ao.config) {
          setAgentOpsState(ao);
          if (ao.traces.length > 0) {
            setLiveWorkflow(hydrateWorkflowFromTraces(ao.traces));
          }
        }
      })
      .catch(() => {
        // Retry when opened
      });

    return () => {
      mounted = false;
    };
  }, []);

  // Subscribe to Server-Sent Events for real-time job match notifications
  useEffect(() => {
    const es = new EventSource('/api/notifications/stream');
    es.addEventListener('notification', (event) => {
      try {
        const incoming = JSON.parse((event as MessageEvent).data) as JobNotification;
        setAppState((prev) => {
          if (prev.notifications.some((n) => n.id === incoming.id)) return prev;
          return {
            ...prev,
            notifications: [incoming, ...prev.notifications],
          };
        });
        showToast(`New ${incoming.matchScore}% match: ${incoming.title} at ${incoming.company}`);
      } catch {
        // ignore malformed SSE payloads
      }
    });
    return () => es.close();
  }, [showToast]);

  // Subscribe to Firebase Authentication state
  useEffect(() => {
    const unsub = subscribeAuthState((user) => {
      setFirebaseUser(user);
      setAuthLoading(false);
      if (!user) {
        setPrivateCvProfile(null);
        setPrivateCvMeta(null);
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to the signed-in user's private Firestore CV document
  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = subscribeUserCvProfile(
      firebaseUser,
      (stored) => {
        if (!stored) {
          setPrivateCvProfile(null);
          setPrivateCvMeta(null);
          return;
        }
        const { cvFileName, cvMimeType, cvUploadedAt, ...candidateFields } = stored;
        setPrivateCvProfile(candidateFields);
        setPrivateCvMeta({ cvFileName, cvMimeType, cvUploadedAt });
      },
      (err) => {
        setAuthError(err.message);
      },
    );
    return () => unsub();
  }, [firebaseUser]);

  const activeProfile = useMemo<CandidateProfile>(
    () => privateCvProfile ?? appState.profile,
    [privateCvProfile, appState.profile],
  );

  const scoredJobs = useMemo(
    () => scoreAndSortJobs(appState.jobs, activeProfile),
    [appState.jobs, activeProfile],
  );

  const analytics = useMemo(
    () => computeAnalytics(scoredJobs, appState.applications, activeProfile),
    [scoredJobs, appState.applications, activeProfile],
  );

  const appliedJobIds = useMemo(
    () =>
      new Set(
        appState.applications.filter((a) => a.stage !== 'Saved').map((a) => a.jobId),
      ),
    [appState.applications],
  );

  const unreadNotifications = useMemo(
    () => appState.notifications.filter((n) => !n.read).length,
    [appState.notifications],
  );

  // Handlers
  const handleRefreshGermanyMarket = useCallback(
    async (silentToast = false) => {
      setGermanyMarketRefreshing(true);
      setGermanyMarketError(null);
      if (!germanyMarket) setGermanyMarketLoading(true);
      try {
        const res = await fetch('/api/germany-market/refresh', { method: 'POST' });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not refresh Germany market counts.');
        }
        setGermanyMarket(data as GermanyMarketSnapshot);
        if (!silentToast) {
          showToast(
            `Germany Market refreshed: ${data.totalCompanies} companies (${data.startupCompaniesCount ?? 0} startups) hiring across ${data.totalSeniorRoles} SE & Senior+ roles.`,
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to refresh Germany market data.';
        setGermanyMarketError(msg);
      } finally {
        setGermanyMarketLoading(false);
        setGermanyMarketRefreshing(false);
      }
    },
    [germanyMarket, showToast],
  );

  const handleDeepScanGermanyRole = useCallback(
    async (input: { applyUrl: string; company: string; title: string }) => {
      setDeepScanningRoleUrl(input.applyUrl);
      try {
        const res = await fetch('/api/germany-market/deep-scan-role', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not deep-scan this job posting.');
        }
        if (data.snapshot && Array.isArray(data.snapshot.companies)) {
          setGermanyMarket(data.snapshot as GermanyMarketSnapshot);
        }
        const role = data.role;
        const chars = typeof data.scannedCharCount === 'number' ? data.scannedCharCount : 0;
        const flags: string[] = [];
        if (role?.languageRequired && role.languageRequired !== 'English Only') {
          flags.push(role.languageRequired);
        } else {
          flags.push('English OK');
        }
        if (role?.visaStatus === 'restricted-local') {
          flags.push('Local Residency Condition');
        } else if (role?.visaStatus === 'verified-sponsored') {
          flags.push('Visa Verified');
        }
        showToast(
          `Deep scan (${chars.toLocaleString()} chars) for ${input.company}: ${flags.join(' · ')}.`,
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Deep scan failed.');
      } finally {
        setDeepScanningRoleUrl(null);
      }
    },
    [showToast],
  );

  const handleScanLinkedInCompanies = useCallback(
    async (input: { searchUrl: string; roleQuery: string }) => {
      setLinkedinScanning(true);
      setLinkedinError(null);
      try {
        const res = await fetch('/api/germany-market/linkedin-scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            searchUrl: input.searchUrl,
            roleQuery: input.roleQuery,
            maxPages: 6,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not scan LinkedIn companies and career pages.');
        }
        const result = data as LinkedInDiscoveryResult;
        setLinkedinResult(result);
        if (result.snapshot && Array.isArray(result.snapshot.companies)) {
          setGermanyMarket(result.snapshot);
        }
        showToast(
          `LinkedIn scan: ${result.companiesDiscovered} companies found, ${result.atsBoardsResolved} ATS boards & ${result.directCareerPagesResolved} career pages resolved (${result.openingsExtracted} roles merged).`,
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to scan LinkedIn companies.';
        setLinkedinError(msg);
      } finally {
        setLinkedinScanning(false);
      }
    },
    [showToast],
  );

  function handleSelectSection(section: NavSection) {
    setActiveSection(section);
    if (section === 'germany-market' && !germanyMarketRefreshing) {
      // Fresh live scan whenever the user clicks into the Germany Market section
      void handleRefreshGermanyMarket(false);
    }
  }

  async function handleScanPortals(portalId?: string) {
    setIsScanning(true);
    setScanningPortalId(portalId ?? null);
    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(portalId ? { portalId } : {}),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Portal scan failed.');
      }
      setAppState(data.state);
      setLastScan(data.summary);
      showToast(
        `Scanned ${data.summary.scannedPortals} portal(s): ${data.summary.newJobsCount} new listings added.`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Scan failed.');
    } finally {
      setIsScanning(false);
      setScanningPortalId(null);
    }
  }

  function handleOpenApplyModal(jobId: string, docs?: TailoredDocuments) {
    setApplyModalJobId(jobId);
    setApplyModalDocs(docs ?? tailoredCache[jobId]);
  }

  async function handleConfirmApplication(payload: ConfirmApplicationPayload) {
    setApplyingJobId(payload.jobId);
    try {
      const res = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: payload.jobId,
          quickApplied: false,
          stage: payload.stage,
          submissionConfirmed: payload.submissionConfirmed,
          appliedViaUrl: payload.appliedViaUrl,
          confirmationRef: payload.confirmationRef,
          notes: payload.notes,
          tailoredDocs: payload.tailoredDocs ?? tailoredCache[payload.jobId],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not record application.');
      setAppState(data.state);
      setApplyModalJobId(null);
      setApplyModalDocs(undefined);
      if (payload.submissionConfirmed) {
        showToast(
          `Confirmed submission to ${data.application.company} & scheduled 7-day Calendar follow-up.`,
        );
      } else {
        showToast(`Saved ${data.application.company} as draft (not yet submitted).`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save application.');
    } finally {
      setApplyingJobId(null);
    }
  }

  function handleOpenManualApplied(prefill?: ManualAppliedPrefill) {
    setManualModalPrefill(prefill ?? null);
    setManualModalOpen(true);
  }

  async function handleSubmitManualApplied(payload: ManualAppliedSubmitPayload) {
    setSavingManualApp(true);
    try {
      const res = await fetch('/api/applications/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save manual application.');
      }
      setAppState(data.state);
      setManualModalOpen(false);
      setManualModalPrefill(null);

      if (payload.downloadCsvCopy) {
        const today = new Date().toISOString().slice(0, 10);
        const csv = serializeApplicationsToCsv(data.state.applications);
        triggerTextFileDownload(`karriereflow-applied-jobs-${today}.csv`, csv, 'text/csv;charset=utf-8;');
        showToast(
          `Marked "${data.application.jobTitle}" at ${data.application.company} as ${data.application.stage} & downloaded CSV copy.`,
        );
      } else {
        showToast(
          `Marked "${data.application.jobTitle}" at ${data.application.company} as ${data.application.stage} in Application Tracker.`,
        );
      }
    } finally {
      setSavingManualApp(false);
    }
  }

  async function handleConfirmTrackedSubmission(
    appId: string,
    payload: { confirmationRef?: string; appliedViaUrl?: string },
  ) {
    const res = await fetch(`/api/applications/${encodeURIComponent(appId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stage: 'Applied',
        submissionConfirmed: true,
        confirmationRef: payload.confirmationRef,
        appliedViaUrl: payload.appliedViaUrl,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setAppState(data.state);
      showToast(`Confirmed external submission to ${data.application.company}.`);
    }
  }

  async function handleSaveJob(jobId: string) {
    const res = await fetch('/api/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobId,
        stage: 'Saved',
        quickApplied: false,
        submissionConfirmed: false,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setAppState(data.state);
      showToast(`Saved ${data.application.company} as draft in Application Tracker.`);
    }
  }

  function handleOpenTailor(jobId: string) {
    setTailorJobId(jobId);
    setActiveSection('tailor');
  }

  async function handleDeepScanJob(jobId: string) {
    setDeepScanningJobId(jobId);
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/deep-scan`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Deep job page scan failed.');
      }
      setAppState(data.state);
      const status = data.audit?.status;
      const chars = data.audit?.scannedCharCount ?? 0;
      if (status === 'verified-sponsored') {
        showToast(
          `Deep scan (${chars.toLocaleString()} chars): Visa/relocation support confirmed for ${data.job.company}.`,
        );
      } else if (status === 'restricted-local') {
        showToast(
          `Deep scan (${chars.toLocaleString()} chars): Local residency or no-visa condition found at ${data.job.company}.`,
        );
      } else {
        showToast(
          `Deep scan (${chars.toLocaleString()} chars): No explicit visa/relocation statement found on ${data.job.company}'s page.`,
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Deep scan failed.');
    } finally {
      setDeepScanningJobId(null);
    }
  }

  async function handleAddPortal(input: {
    name: string;
    urlPattern: string;
    region: string;
    strategy: PortalStrategy;
    scanIntervalMinutes: number;
  }) {
    const res = await fetch('/api/portals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Could not add portal.');
    }
    setAppState((prev) => ({
      ...prev,
      portals: [data, ...prev.portals],
    }));
    showToast(`Added portal "${data.name}" to automated scanner.`);
  }

  async function handleTogglePortal(id: string, enabled: boolean) {
    const res = await fetch(`/api/portals/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    if (res.ok) {
      const updated = await res.json();
      setAppState((prev) => ({
        ...prev,
        portals: prev.portals.map((p) => (p.id === id ? updated : p)),
      }));
    }
  }

  async function handleDeletePortal(id: string) {
    const res = await fetch(`/api/portals/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setAppState((prev) => ({
        ...prev,
        portals: prev.portals.filter((p) => p.id !== id),
      }));
      showToast('Removed portal from scanner list.');
    }
  }

  async function handleGenerateTailored(params: {
    jobId: string;
    language: 'EN' | 'DE';
    tone: 'German Formal' | 'Modern Tech' | 'Executive Concise';
  }): Promise<TailoredDocuments> {
    const res = await fetch('/api/ai/tailor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...params,
        profileOverride: activeProfile,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'AI tailoring failed.');
    }
    setTailoredCache((prev) => ({ ...prev, [params.jobId]: data }));
    showToast(`Generated tailored resume & ${params.language} Anschreiben.`);
    return data;
  }

  async function handleRunAgentOpsBatch(options: {
    language: 'EN' | 'DE';
    tone: 'German Formal' | 'Modern Tech' | 'Executive Concise';
    simulatePrimaryFailure: boolean;
  }) {
    setAgentOpsRunning(true);
    setLiveWorkflow({
      ...createInitialLiveWorkflowState(),
      status: 'running',
      startedAtMs: Date.now(),
    });
    try {
      const res = await fetch('/api/agentops/run-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...options,
          profileOverride: activeProfile,
        }),
      });
      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'AgentOps live stream failed.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalBatchEvent: Extract<AgentOpsStreamEvent, { type: 'batch_done' }> | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';

        for (const chunk of chunks) {
          const line = chunk
            .split('\n')
            .find((l) => l.startsWith('data: '));
          if (!line) continue;
          try {
            const event = JSON.parse(line.slice(6)) as AgentOpsStreamEvent;
            setLiveWorkflow((prev) => applyStreamEventToWorkflow(prev, event));
            if (event.type === 'trace_done' && event.state) {
              setAgentOpsState(event.state);
            } else if (event.type === 'batch_done') {
              finalBatchEvent = event;
              setAgentOpsState(event.state);
            } else if (event.type === 'error') {
              throw new Error(event.message);
            }
          } catch (parseErr) {
            if (parseErr instanceof Error && parseErr.message !== 'Unexpected end of JSON input') {
              throw parseErr;
            }
          }
        }
      }

      if (finalBatchEvent) {
        const newTraces = finalBatchEvent.newTraces;
        const drafted = newTraces.filter((t) => t.finalStatus === 'READY_TO_APPLY').length;
        const skipped = newTraces.filter((t) => t.finalStatus === 'SKIPPED_PRE_LLM').length;
        const fallbacks = newTraces.filter((t) => t.fallbackTriggered).length;
        showToast(
          `AgentOps live batch done in ${(finalBatchEvent.totalLatencyMs / 1000).toFixed(1)}s: ${drafted} drafted, ${skipped} skipped ($0)${fallbacks > 0 ? `, ${fallbacks} failover(s)` : ''}.`,
        );
      }
    } catch (err) {
      setLiveWorkflow((prev) => ({ ...prev, status: 'error' }));
      showToast(err instanceof Error ? err.message : 'AgentOps batch run failed.');
    } finally {
      setAgentOpsRunning(false);
    }
  }

  async function handleSaveAgentOpsConfig(config: Partial<AgentOpsConfig>, reason?: string) {
    setAgentOpsSavingConfig(true);
    try {
      const res = await fetch('/api/agentops/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config, reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update AgentOps config.');
      setAgentOpsState(data as AgentOpsStatePayload);
      showToast('Saved AgentOps routing, model gateway, and canary configuration.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update AgentOps config.');
    } finally {
      setAgentOpsSavingConfig(false);
    }
  }

  async function handlePromoteAgentOpsCanary() {
    setAgentOpsSavingConfig(true);
    try {
      const res = await fetch('/api/agentops/promote-canary', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not promote canary prompt.');
      if (data.state) setAgentOpsState(data.state as AgentOpsStatePayload);
      showToast(`Promoted canary prompt ${data.promotedVersion} to 100% active production traffic.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Canary promotion failed.');
    } finally {
      setAgentOpsSavingConfig(false);
    }
  }

  async function handleRollbackAgentOps() {
    setAgentOpsSavingConfig(true);
    try {
      const res = await fetch('/api/agentops/rollback', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Rollback failed.');
      if (data.state) setAgentOpsState(data.state as AgentOpsStatePayload);
      showToast(
        `Rolled back AgentOps policy to snapshot "${data.restoredSnapshot?.reason ?? 'previous'}".`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setAgentOpsSavingConfig(false);
    }
  }

  async function handleClearAgentOpsTraces() {
    const res = await fetch('/api/agentops/traces/clear', { method: 'POST' });
    if (res.ok) {
      const data = (await res.json()) as AgentOpsStatePayload;
      setAgentOpsState(data);
      setLiveWorkflow(createInitialLiveWorkflowState());
      showToast('Cleared AgentOps trace history.');
    }
  }

  async function handleUpdateStage(appId: string, stage: ApplicationStage) {
    const res = await fetch(`/api/applications/${encodeURIComponent(appId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage }),
    });
    if (res.ok) {
      const data = await res.json();
      setAppState(data.state);
      showToast(`Moved ${data.application.company} to ${stage}.`);
    }
  }

  async function handleUpdateNotes(appId: string, notes: string) {
    const res = await fetch(`/api/applications/${encodeURIComponent(appId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes }),
    });
    if (res.ok) {
      const data = await res.json();
      setAppState(data.state);
    }
  }

  async function handleDeleteApplication(appId: string) {
    const res = await fetch(`/api/applications/${encodeURIComponent(appId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const data = await res.json();
      setAppState(data.state);
      showToast('Removed application from tracker.');
    }
  }

  async function handleAddInterview(
    appId: string,
    payload: {
      date: string;
      type: InterviewRound['type'];
      interviewer: string;
      outcome: InterviewRound['outcome'];
      notes: string;
      locationOrLink: string;
    },
  ) {
    const res = await fetch(`/api/applications/${encodeURIComponent(appId)}/interviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Could not log interview round.');
    }
    setAppState(data.state);
    showToast(`Logged ${payload.type} & synced to Calendar.`);
  }

  async function handleCreateEvent(payload: {
    title: string;
    type: CalendarEvent['type'];
    startIso: string;
    endIso: string;
    company: string;
    locationOrLink: string;
    notes: string;
    applicationId?: string;
  }) {
    const res = await fetch('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Could not create calendar event.');
    }
    setAppState(data.state);
    showToast(`Scheduled "${payload.title}" on Calendar.`);
  }

  async function handleDeleteEvent(id: string) {
    const res = await fetch(`/api/events/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const data = await res.json();
      setAppState(data.state);
    }
  }

  async function handleSignInWithGoogle() {
    setAuthError(null);
    try {
      const user = await signInWithGoogle();
      showToast(`Signed in as ${user.displayName || user.email}. You can now upload your CV privately.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.';
      setAuthError(msg);
      throw err;
    }
  }

  async function handleSignOutGoogle() {
    await signOutGoogle();
    setPrivateCvProfile(null);
    setPrivateCvMeta(null);
    showToast('Signed out of Google. Showing anonymous Guest sample profile.');
  }

  async function handleSavePrivateCvProfile(
    profile: CandidateProfile,
    meta: StoredCvMetadata,
  ) {
    if (!firebaseUser) {
      throw new Error('Please sign in with Google before saving a private CV.');
    }
    await saveUserCvProfile(firebaseUser, profile, meta);
    setPrivateCvProfile(profile);
    setPrivateCvMeta(meta);
    showToast(`Private CV "${meta.cvFileName}" saved to your Google account. Scores updated!`);
  }

  async function handleDeletePrivateCvProfile() {
    if (!firebaseUser) return;
    await deleteUserCvProfile(firebaseUser.uid);
    setPrivateCvProfile(null);
    setPrivateCvMeta(null);
    showToast('Deleted your private CV profile from Firebase.');
  }

  async function handleSaveProfileAndAlerts(
    profile: CandidateProfile,
    alertCriteria: AlertCriteria,
  ) {
    if (firebaseUser) {
      await saveUserCvProfile(
        firebaseUser,
        profile,
        privateCvMeta ?? {
          cvFileName: 'manual-profile.txt',
          cvMimeType: 'text/plain',
          cvUploadedAt: new Date().toISOString(),
        },
      );
      setPrivateCvProfile(profile);
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertCriteria }),
      });
      if (res.ok) {
        const updated = await res.json();
        setAppState(updated);
      }
      showToast('Private profile saved to your Google account & alert rules updated.');
      return;
    }

    const res = await fetch('/api/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile, alertCriteria }),
    });
    if (res.ok) {
      const updated = await res.json();
      setAppState(updated);
      showToast('Profile, culture weights, and alert rules updated.');
    }
  }

  async function handleMarkAllRead() {
    const res = await fetch('/api/notifications/read-all', { method: 'POST' });
    if (res.ok) {
      setAppState(await res.json());
    }
  }

  async function handleMarkRead(id: string) {
    const res = await fetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    });
    if (res.ok) {
      setAppState(await res.json());
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        profile={activeProfile}
        user={firebaseUser}
        cvFileName={privateCvMeta?.cvFileName ?? null}
        onOpenCvMatch={() => setCvModalOpen(true)}
        counts={{
          jobs: scoredJobs.length,
          germanyCompanies: germanyMarket?.totalCompanies,
          portals: appState.portals.filter((p) => p.enabled).length,
          agentOpsRuns: agentOpsState?.metrics.totalRuns,
          applications: appState.applications.length,
          upcomingEvents: appState.events.length,
        }}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeSection={activeSection}
          unreadNotifications={unreadNotifications}
          isScanning={isScanning}
          user={firebaseUser}
          hasUploadedCv={Boolean(privateCvMeta?.cvFileName)}
          onScanAll={() => handleScanPortals(undefined)}
          onOpenCvMatch={() => setCvModalOpen(true)}
          onOpenManualApplied={() => handleOpenManualApplied()}
          onOpenNotifications={() => setNotificationsOpen(true)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1360px] w-full mx-auto">
          {loading ? (
            <div className="space-y-4 animate-pulse" aria-label="Loading workspace">
              <div className="h-24 bg-white border border-slate-200 rounded-xl" />
              <div className="h-96 bg-white border border-slate-200 rounded-xl" />
            </div>
          ) : (
            <>
              {activeSection === 'feed' && (
                <JobFeedView
                  jobs={scoredJobs}
                  portals={appState.portals}
                  applications={appState.applications}
                  lastScan={lastScan}
                  applyingJobId={applyingJobId}
                  deepScanningJobId={deepScanningJobId}
                  onOpenApplyModal={(id) => handleOpenApplyModal(id)}
                  onSaveJob={handleSaveJob}
                  onTailorJob={handleOpenTailor}
                  onDeepScanJob={handleDeepScanJob}
                  onOpenPortals={() => setActiveSection('portals')}
                />
              )}

              {activeSection === 'germany-market' && (
                <GermanyMarketView
                  snapshot={germanyMarket}
                  profile={activeProfile}
                  applications={appState.applications}
                  loading={germanyMarketLoading}
                  refreshing={germanyMarketRefreshing}
                  error={germanyMarketError}
                  deepScanningRoleUrl={deepScanningRoleUrl}
                  linkedinScanning={linkedinScanning}
                  linkedinResult={linkedinResult}
                  linkedinError={linkedinError}
                  onRefresh={() => void handleRefreshGermanyMarket(false)}
                  onDeepScanRole={(input) => void handleDeepScanGermanyRole(input)}
                  onScanLinkedInCompanies={(input) => void handleScanLinkedInCompanies(input)}
                  onMarkManualApplied={(prefill) => handleOpenManualApplied(prefill)}
                />
              )}

              {activeSection === 'portals' && (
                <PortalsView
                  portals={appState.portals}
                  isScanning={isScanning}
                  scanningPortalId={scanningPortalId}
                  lastScan={lastScan}
                  onAddPortal={handleAddPortal}
                  onTogglePortal={handleTogglePortal}
                  onDeletePortal={handleDeletePortal}
                  onScanPortal={handleScanPortals}
                />
              )}

              {activeSection === 'tailor' && (
                <TailorStudioView
                  jobs={scoredJobs}
                  selectedJobId={tailorJobId}
                  profile={activeProfile}
                  applications={appState.applications}
                  tailoredCache={tailoredCache}
                  onSelectJob={setTailorJobId}
                  onGenerateTailored={handleGenerateTailored}
                  onApplyWithTailored={handleOpenApplyModal}
                />
              )}

              {activeSection === 'agentops' && (
                <AgentOpsView
                  agentOps={agentOpsState}
                  liveWorkflow={liveWorkflow}
                  scoredJobs={scoredJobs}
                  running={agentOpsRunning}
                  savingConfig={agentOpsSavingConfig}
                  onRunBatch={handleRunAgentOpsBatch}
                  onSaveConfig={handleSaveAgentOpsConfig}
                  onPromoteCanary={handlePromoteAgentOpsCanary}
                  onRollback={handleRollbackAgentOps}
                  onClearTraces={handleClearAgentOpsTraces}
                  onUseDraftToApply={(jobId, docs) => {
                    setTailoredCache((prev) => ({ ...prev, [jobId]: docs }));
                    handleOpenApplyModal(jobId, docs);
                  }}
                />
              )}

              {activeSection === 'tracker' && (
                <TrackerView
                  applications={appState.applications}
                  onUpdateStage={handleUpdateStage}
                  onUpdateNotes={handleUpdateNotes}
                  onConfirmSubmission={handleConfirmTrackedSubmission}
                  onAddInterview={handleAddInterview}
                  onDeleteApplication={handleDeleteApplication}
                  onOpenTailor={handleOpenTailor}
                  onOpenManualApplied={() => handleOpenManualApplied()}
                />
              )}

              {activeSection === 'analytics' && <AnalyticsView analytics={analytics} />}

              {activeSection === 'calendar' && (
                <CalendarView
                  events={appState.events}
                  applications={appState.applications}
                  onCreateEvent={handleCreateEvent}
                  onDeleteEvent={handleDeleteEvent}
                />
              )}

              {activeSection === 'profile' && (
                <ProfileView
                  profile={activeProfile}
                  alertCriteria={appState.alertCriteria}
                  onSaveProfileAndAlerts={handleSaveProfileAndAlerts}
                />
              )}
            </>
          )}
        </main>
      </div>

      <ApplyConfirmModal
        job={scoredJobs.find((j) => j.id === applyModalJobId) ?? null}
        existingApp={appState.applications.find((a) => a.jobId === applyModalJobId)}
        tailoredDocs={applyModalDocs ?? (applyModalJobId ? tailoredCache[applyModalJobId] : undefined)}
        submitting={Boolean(applyModalJobId && applyingJobId === applyModalJobId)}
        onClose={() => {
          setApplyModalJobId(null);
          setApplyModalDocs(undefined);
        }}
        onSubmitDecision={handleConfirmApplication}
        onOpenTailor={handleOpenTailor}
      />

      <ManualAppliedModal
        open={manualModalOpen}
        prefill={manualModalPrefill}
        submitting={savingManualApp}
        onClose={() => {
          setManualModalOpen(false);
          setManualModalPrefill(null);
        }}
        onSubmit={handleSubmitManualApplied}
      />

      <CvMatchModal
        open={cvModalOpen}
        user={firebaseUser}
        authLoading={authLoading}
        authError={authError}
        profile={activeProfile}
        cvMeta={privateCvMeta}
        germanyMarket={germanyMarket}
        scoredJobs={scoredJobs}
        onClose={() => setCvModalOpen(false)}
        onSignInWithGoogle={handleSignInWithGoogle}
        onSignOut={handleSignOutGoogle}
        onSavePrivateCvProfile={handleSavePrivateCvProfile}
        onDeletePrivateCvProfile={handleDeletePrivateCvProfile}
        onJumpToGermanyMatches={() => handleSelectSection('germany-market')}
      />

      <NotificationDrawer
        open={notificationsOpen}
        notifications={appState.notifications}
        onClose={() => setNotificationsOpen(false)}
        onMarkAllRead={handleMarkAllRead}
        onMarkRead={handleMarkRead}
        onQuickApply={(id) => handleOpenApplyModal(id)}
        onTailorJob={handleOpenTailor}
        appliedJobIds={appliedJobIds}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg max-w-md flex items-center gap-3 no-print"
        >
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-white text-sm leading-none px-1"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
