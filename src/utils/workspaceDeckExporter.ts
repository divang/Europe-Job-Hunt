export interface PresentationSlideSpec {
  slideNumber: number;
  title: string;
  subtitle?: string;
  bullets: string[];
  demoMapping: string;
  speakerNotes: string;
}

export const DEFAULT_DECK_TITLE =
  'LLMOps & AgentOps in Production — EU/Germany Visa Job Agent';

export const AGENTOPS_SLIDE_DECK: PresentationSlideSpec[] = [
  {
    slideNumber: 1,
    title: 'LLMOps & AgentOps in Production',
    subtitle:
      'Automating an EU/Germany Visa Job Application Agent — Reliability, Cost, Quality Gates & Live Observability (SWE Track)',
    bullets: [
      'Real-World Scale Problem: 50+ job portals & 500+ companies in Germany/EU requiring daily visa/German screening, CV tailoring & EN/DE Cover Letters (Anschreiben).',
      'Why Naive Agents Fail: Blind LLM calls waste tokens on local-only / German-C1 jobs, risk hallucinated resume claims, and break on upstream 429/503 errors.',
      'Goal: Operate a deployed agent safely at scale using routing, gateways, fallbacks, prompt lifecycles, quality gates, capacity guards, canary rollouts & live monitoring.',
    ],
    demoMapping: 'Live Demo: KarriereFlow -> AgentOps Studio (15-min concepts + 15-min live walkthrough)',
    speakerNotes:
      'Building an agent demo takes an afternoon. Operating an agent reliably at production scale—without burning money or sending hallucinated CVs to employers—is what LLMOps and AgentOps solve.',
  },
  {
    slideNumber: 2,
    title: 'Where Is the Code? Code-First vs. Low-Code / No-Code',
    bullets: [
      'Pure Policy, Routing & Eval Engine (Unit-Tested): src/utils/agentOps.ts + src/utils/agentOps.test.ts (canary hashing, pre-LLM router, rate/budget guards, p50/p95 telemetry).',
      'Unified Model Gateway & Streaming Backend: server/agentOpsEngine.ts + server.ts (POST /api/agentops/run-stream via Server-Sent Events, timeouts, retries, fallback, LLM Judge).',
      'Visual Control Plane UI: src/components/AgentOpsWorkflowCanvas.tsx + AgentOpsView.tsx (live n8n-style node canvas, timers, tokens, span waterfall, 1-click rollback).',
      'Code-First (This App) vs. Low-Code (n8n) vs. No-Code (Zapier): SWE code gives unit tests, strict evals & security; exposing a visual control plane lets operators tune configs without redeploys.',
    ],
    demoMapping: 'Demo: Show live visual canvas backed by real TypeScript unit tests & Express SSE API',
    speakerNotes:
      'Highlight how this app bridges both worlds: SWEs own version-controlled, unit-tested TypeScript in the backend, while operators get a low-code-style control plane to swap models, prompts, and canary splits safely.',
  },
  {
    slideNumber: 3,
    title: 'How It Works: The 5-Stage AgentOps Production Loop',
    bullets: [
      '1. Load Config & Canary Split: Loads active vs. canary prompt versions and thresholds from decoupled config (data/agentops.json).',
      '2. Pre-LLM Cost Router: Splits jobs into Top Branch (LLM Draft) vs. Bottom Branch ($0 Fast Skip).',
      '3. Unified Model Gateway: Calls primary model with timeout/retry -> automatic failover to fallback model.',
      '4. 2-Layer Quality Gate: Runs deterministic checks (1 ms, $0) + LLM-as-a-Judge grounding verification.',
      '5. Continuous Monitoring & Human-in-the-Loop: Streams live node telemetry, logs span waterfalls, and queues only PASS drafts for Review & Apply.',
    ],
    demoMapping: 'Demo: Walk left-to-right across the 6 connected nodes in AgentOps Studio',
    speakerNotes:
      'Every node on our live workflow canvas maps 1-to-1 to a production AgentOps capability. AgentOps connects LLMOps practices directly to the operational lifecycle of agents acting in the real world.',
  },
  {
    slideNumber: 4,
    title: 'Model Selection, Routing & Cost Optimization',
    bullets: [
      'Rule #1 of Cost Optimization: Never pay an LLM to decide what deterministic code already knows.',
      'Pre-LLM Cost Router (SKIP_BLOCKED / SKIP_LOW_FIT): Local-residency jobs (no visa), German B2/C1 blockers, and fit < 75% short-circuit in 1 ms at $0 / 0 tokens (~2,200 tokens saved per job).',
      'Tiered Model Routing: Flagship visa-verified roles route to primary reasoning model (gemini-4-hydrogen); mid-tier matches and LLM Judge route to fast lite tier (gemini-3.1-flash-lite).',
      'Measured Impact: Live KPI strip tracks both Tokens Spent AND Pre-LLM Tokens/USD Saved.',
    ],
    demoMapping: 'Code: evaluateJobRoutingDecision() in src/utils/agentOps.ts -> Bottom green branch ($0 skip)',
    speakerNotes:
      'In a 4-job mixed batch, our bottom branch skips 2 ineligible jobs in 2 milliseconds and saves 4,400 tokens before the LLM is ever invoked.',
  },
  {
    slideNumber: 5,
    title: 'Unified Model Gateways, Timeouts & Automatic Fallbacks',
    bullets: [
      'Model Gateway Pattern: Centralizes API auth, headers, retries, timeouts, fallback routing, and token/cost accounting in one server-side module.',
      'Latency vs. Reliability Tradeoff: Retries fix brief errors, but unbounded retries ruin p95 latency—pair strict per-attempt timeouts (28s primary / 20s lite) with fast failover.',
      'Automatic Fallback: On upstream 429/503 or timeout, gateway transparently fails over from gemini-4-hydrogen -> gemini-3.1-flash-lite with zero user-facing crash.',
      'Chaos Engineering Drill: Toggle "Chaos Drill: Force Fallback" to inject a simulated 503 and watch amber failover spans execute live.',
    ],
    demoMapping: 'Code: invokeModelGateway() in server/agentOpsEngine.ts -> Chaos Drill toggle in UI',
    speakerNotes:
      'Never scatter raw model SDK calls across business logic. Put a Model Gateway in front so retries, timeouts, fallbacks, and token accounting happen consistently everywhere.',
  },
  {
    slideNumber: 6,
    title: 'Model, Prompt & Configuration Lifecycle Management',
    bullets: [
      'Treat Prompts & Model Routes as Versioned Artifacts: Decoupled from app code, immutable, auditable, and hot-swappable.',
      'Lifecycle States: canary (testing on traffic slice) -> active (stable production) -> archived (retained for reproducibility & audit).',
      'Versioned Prompt Registry in Demo: v1.0-concise (archived baseline), v1.1-german-din5008 (active DIN 5008 + EU Blue Card), v2.0-evidence-grounded (canary strict fact citation).',
      'Config Audit Trail: Every policy save records a timestamped snapshot in configHistory for governance and instant recovery.',
    ],
    demoMapping: 'Code: DEFAULT_PROMPT_VERSIONS & updateAgentOpsConfig() -> Prompt Lifecycle panel',
    speakerNotes:
      'If someone edits a prompt inline in code and deploys, you cannot measure regressions or roll back safely. Externalized, versioned prompt and config management fixes this.',
  },
  {
    slideNumber: 7,
    title: 'Production Evaluation & 2-Layer Quality Gates',
    bullets: [
      'Why Production Gates Matter: Offline evals test before launch; live Quality Gates intercept hallucinations BEFORE an agent applies to an employer.',
      'Layer 1 — Deterministic Gate (1 ms, $0): Catches short/empty drafts, template placeholder leaks ([Company Name], TBD), missing company mention, and invalid ATS scores.',
      'Layer 2 — LLM-as-a-Judge (gemini-3.1-flash-lite): Audits generated CV + Cover Letter against Master Resume for groundedScore (1-5), relevanceScore, toneScore & fabricatedClaims[].',
      'Quarantine Policy: Drafts failing grounding (e.g., exaggerated years of experience) turn the Quality Gate node red and are blocked as BLOCKED_BY_QUALITY_GATE.',
    ],
    demoMapping: 'Code: runDeterministicQualityChecks() & computeFinalQualityVerdict() -> Red Judge node',
    speakerNotes:
      'In live testing, our LLM-as-a-Judge caught a real hallucinated 12-year experience claim from the fallback model, turned the Quality Gate node red, and quarantined the draft automatically.',
  },
  {
    slideNumber: 8,
    title: 'Rollout Strategies, Canary Splits & 1-Click Rollback',
    bullets: [
      'Never Flip 100% Traffic Blindly: A new prompt can subtly inflate token usage, increase latency, or trigger more hallucinations.',
      'Deterministic Canary Rollout: Stable hash splitter (0%-100% slider) routes a repeatable traffic slice to the canary prompt (v2.0-evidence-grounded).',
      'Side-by-Side A/B Evaluation: Live table compares Active vs. Canary on Runs, Quality Gate Pass %, Avg Grounded /5, and Avg Latency.',
      'Promote or Rollback in 1 Click: Graduate a winning canary to 100% active, or click Rollback to restore the prior config snapshot instantaneously.',
    ],
    demoMapping: 'Code: selectPromptVersionForRun(), /api/agentops/promote-canary & /api/agentops/rollback',
    speakerNotes:
      'This brings classic SRE release safety—canary traffic splits, metric verification, and instant rollback—directly into prompt and model operations.',
  },
  {
    slideNumber: 9,
    title: 'Capacity, Rate Limits & Continuous Monitoring',
    bullets: [
      'Circuit Breakers for Agent Loops: Sliding 60-second rate limiter (maxRunsPerMinute) + hard sessionTokenBudget cap prevent runaway spend or provider 429 storms.',
      'Live Streaming Execution Canvas (SSE): Real-time spinning node status, live ticking stopwatch, curved item-count Bezier wires, and filterable Live Execution Logs.',
      'Span Waterfall Observability: Every trace breaks down exact latency and tokens across config -> router -> gateway (primary/fallback) -> judge -> commit.',
      'Production SLIs Tracked Continuously: p50 & p95 latency, Token Budget %, Pre-LLM Cost Saved, Fallback Recovery %, and Quality Gate Pass %.',
    ],
    demoMapping: 'Code: checkCapacityAndBudget(), computeAgentOpsMetrics() & AgentOpsWorkflowCanvas.tsx',
    speakerNotes:
      'Notice our dashboard tracks both spend AND savings—proving to leadership how much cost pre-LLM routing avoided while monitoring p95 latency and quality gate health.',
  },
  {
    slideNumber: 10,
    title: 'Framework Comparison: Code-First vs. n8n vs. Zapier vs. Managed Ops',
    bullets: [
      'This App (Code-First TS/Express): Best for SWEs & production SaaS — full unit tests, custom gateway/timeouts, SSE live canvas, strict quality gates & security; team owns code.',
      'n8n (Low-Code): Best for Ops engineers, technical PMs & fast workshops — built-in visual execution canvas & error branches, fast to assemble, harder CI/CD & deep unit testing.',
      'Zapier / Make (No-Code): Best for simple trigger-action glue — zero code, but hits a ceiling on custom LLM-as-a-Judge rubrics, canary hashing, and span waterfalls.',
      'LangGraph + LiteLLM + Langfuse (Enterprise Stack): Industry standard at large scale — dedicated model gateway (LiteLLM/Portkey) + OpenTelemetry tracing & prompt registry (Langfuse/LangSmith).',
      'Production Takeaway: Prototype in n8n to validate value in hours; graduate to Code-First + Gateway + Observability when you need unit tests, canary rollouts & strict SLAs.',
    ],
    demoMapping: 'Live Q&A: Ask learners which layer they would adopt first in their own production stack',
    speakerNotes:
      'Close with practical architecture judgment: low-code tools like n8n are fantastic for fast discovery and stakeholder demos, while SWE production systems rely on code-first gateways, automated eval gates, and continuous observability.',
  },
];

/**
 * Pure builder for Google Slides API batchUpdate requests.
 * Creates all 10 slides with explicit placeholderIdMappings and deletes the blank initial slide.
 */
export function buildSlidesCreateRequests(
  slides: PresentationSlideSpec[],
  initialBlankSlideId?: string,
): Array<Record<string, unknown>> {
  const requests: Array<Record<string, unknown>> = [];

  for (const slide of slides) {
    const slideObjectId = `kf_slide_${slide.slideNumber}`;
    const titleId = `kf_title_${slide.slideNumber}`;
    const bodyId = `kf_body_${slide.slideNumber}`;
    const isCover = slide.slideNumber === 1;

    requests.push({
      createSlide: {
        objectId: slideObjectId,
        insertionIndex: slide.slideNumber - 1,
        slideLayoutReference: {
          predefinedLayout: isCover ? 'TITLE' : 'TITLE_AND_BODY',
        },
        placeholderIdMappings: isCover
          ? [
              {
                layoutPlaceholder: { type: 'CENTERED_TITLE', index: 0 },
                objectId: titleId,
              },
              {
                layoutPlaceholder: { type: 'SUBTITLE', index: 0 },
                objectId: bodyId,
              },
            ]
          : [
              {
                layoutPlaceholder: { type: 'TITLE', index: 0 },
                objectId: titleId,
              },
              {
                layoutPlaceholder: { type: 'BODY', index: 0 },
                objectId: bodyId,
              },
            ],
      },
    });

    const titleText = isCover ? slide.title : `${slide.slideNumber}. ${slide.title}`;
    const bodyText = isCover
      ? [slide.subtitle || '', '', ...slide.bullets.map((b) => `• ${b}`)].filter(Boolean).join('\n')
      : [...slide.bullets.map((b) => `• ${b}`), '', `Demo Mapping: ${slide.demoMapping}`].join('\n');

    requests.push({
      insertText: {
        objectId: titleId,
        insertionIndex: 0,
        text: titleText,
      },
    });

    requests.push({
      insertText: {
        objectId: bodyId,
        insertionIndex: 0,
        text: bodyText,
      },
    });
  }

  if (initialBlankSlideId) {
    requests.push({
      deleteObject: {
        objectId: initialBlankSlideId,
      },
    });
  }

  return requests;
}

/**
 * Pure builder for Google Docs API batchUpdate requests.
 * Inserts a cleanly structured presentation script + speaker notes document with heading styles.
 */
export function buildGoogleDocRequests(
  docTitle: string,
  slides: PresentationSlideSpec[],
): Array<Record<string, unknown>> {
  interface Segment {
    text: string;
    style: 'TITLE' | 'SUBTITLE' | 'HEADING_1' | 'NORMAL_TEXT';
  }

  const segments: Segment[] = [
    { text: `${docTitle}\n`, style: 'TITLE' },
    {
      text: 'Prepared from KarriereFlow AgentOps Studio — 10-Slide Instructor Guide & Live Demo Script\n\n',
      style: 'SUBTITLE',
    },
  ];

  for (const slide of slides) {
    segments.push({
      text: `Slide ${slide.slideNumber}: ${slide.title}\n`,
      style: 'HEADING_1',
    });
    if (slide.subtitle) {
      segments.push({
        text: `${slide.subtitle}\n`,
        style: 'NORMAL_TEXT',
      });
    }
    for (const bullet of slide.bullets) {
      segments.push({
        text: `• ${bullet}\n`,
        style: 'NORMAL_TEXT',
      });
    }
    segments.push({
      text: `Demo Mapping: ${slide.demoMapping}\n`,
      style: 'NORMAL_TEXT',
    });
    segments.push({
      text: `Speaker Note: ${slide.speakerNotes}\n\n`,
      style: 'NORMAL_TEXT',
    });
  }

  const fullText = segments.map((s) => s.text).join('');
  const requests: Array<Record<string, unknown>> = [
    {
      insertText: {
        location: { index: 1 },
        text: fullText,
      },
    },
  ];

  let cursor = 1;
  for (const seg of segments) {
    const start = cursor;
    const end = cursor + seg.text.length;
    cursor = end;
    if (seg.style !== 'NORMAL_TEXT') {
      requests.push({
        updateParagraphStyle: {
          range: { startIndex: start, endIndex: Math.max(start + 1, end - 1) },
          paragraphStyle: { namedStyleType: seg.style },
          fields: 'namedStyleType',
        },
      });
    }
  }

  return requests;
}

export interface WorkspaceExportResult {
  kind: 'slides' | 'docs';
  id: string;
  title: string;
  url: string;
  slidesCreated: number;
}

/**
 * Creates a brand-new 10-slide Google Slides deck (including presenter speaker notes)
 * directly in the authenticated user's Google Workspace account.
 */
export async function exportDeckToGoogleSlides(
  accessToken: string,
  deckTitle: string = DEFAULT_DECK_TITLE,
  slides: PresentationSlideSpec[] = AGENTOPS_SLIDE_DECK,
): Promise<WorkspaceExportResult> {
  const createRes = await fetch('https://slides.googleapis.com/v1/presentations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: deckTitle.trim() || DEFAULT_DECK_TITLE }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw new Error(
      `Google Slides API error (${createRes.status}): ${errText.slice(0, 200) || 'Failed to create presentation.'}`,
    );
  }

  const created = (await createRes.json()) as {
    presentationId: string;
    slides?: Array<{ objectId: string }>;
  };
  const presentationId = created.presentationId;
  const initialBlankSlideId = created.slides?.[0]?.objectId;

  const requests = buildSlidesCreateRequests(slides, initialBlankSlideId);
  const updateRes = await fetch(
    `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    },
  );

  if (!updateRes.ok) {
    const errText = await updateRes.text().catch(() => '');
    throw new Error(
      `Google Slides batchUpdate failed (${updateRes.status}): ${errText.slice(0, 200) || 'Could not populate slides.'}`,
    );
  }

  // Best-effort pass: populate Speaker Notes on each slide
  try {
    const metaRes = await fetch(
      `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}?fields=slides(objectId,slideProperties/notesPage/notesProperties/speakerNotesObjectId)`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    if (metaRes.ok) {
      const meta = (await metaRes.json()) as {
        slides?: Array<{
          objectId: string;
          slideProperties?: {
            notesPage?: { notesProperties?: { speakerNotesObjectId?: string } };
          };
        }>;
      };
      const notesRequests: Array<Record<string, unknown>> = [];
      for (const slide of slides) {
        const expectedObjId = `kf_slide_${slide.slideNumber}`;
        const found = meta.slides?.find((s) => s.objectId === expectedObjId);
        const notesId = found?.slideProperties?.notesPage?.notesProperties?.speakerNotesObjectId;
        if (notesId && slide.speakerNotes) {
          notesRequests.push({
            insertText: {
              objectId: notesId,
              insertionIndex: 0,
              text: `${slide.speakerNotes}\n\n${slide.demoMapping}`,
            },
          });
        }
      }
      if (notesRequests.length > 0) {
        await fetch(
          `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}:batchUpdate`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ requests: notesRequests }),
          },
        );
      }
    }
  } catch {
    // Non-fatal: slides are already created and populated
  }

  return {
    kind: 'slides',
    id: presentationId,
    title: deckTitle.trim() || DEFAULT_DECK_TITLE,
    url: `https://docs.google.com/presentation/d/${presentationId}/edit`,
    slidesCreated: slides.length,
  };
}

/**
 * Creates a brand-new formatted Google Doc containing all 10 slides,
 * code/demo mappings, framework comparisons, and presenter speaker notes.
 */
export async function exportDeckToGoogleDocs(
  accessToken: string,
  docTitle: string = DEFAULT_DECK_TITLE,
  slides: PresentationSlideSpec[] = AGENTOPS_SLIDE_DECK,
): Promise<WorkspaceExportResult> {
  const cleanTitle = docTitle.trim() || DEFAULT_DECK_TITLE;
  const createRes = await fetch('https://docs.googleapis.com/v1/documents', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: cleanTitle }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw new Error(
      `Google Docs API error (${createRes.status}): ${errText.slice(0, 200) || 'Failed to create document.'}`,
    );
  }

  const created = (await createRes.json()) as { documentId: string };
  const documentId = created.documentId;

  const requests = buildGoogleDocRequests(cleanTitle, slides);
  const updateRes = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    },
  );

  if (!updateRes.ok) {
    const errText = await updateRes.text().catch(() => '');
    throw new Error(
      `Google Docs batchUpdate failed (${updateRes.status}): ${errText.slice(0, 200) || 'Could not write document content.'}`,
    );
  }

  return {
    kind: 'docs',
    id: documentId,
    title: cleanTitle,
    url: `https://docs.google.com/document/d/${documentId}/edit`,
    slidesCreated: slides.length,
  };
}
