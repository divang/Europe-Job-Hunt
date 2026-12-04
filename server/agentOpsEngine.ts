import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AgentOpsConfig,
  AgentOpsConfigSnapshot,
  AgentOpsSpan,
  AgentOpsStatePayload,
  AgentOpsStreamEvent,
  AgentOpsTraceRecord,
  CandidateProfile,
  JudgeEvalResult,
  PromptVersionSpec,
  ScoredJob,
  TailoredDocuments,
} from '../src/types/index.ts';
import {
  checkCapacityAndBudget,
  computeAgentOpsMetrics,
  computeFinalQualityVerdict,
  DEFAULT_AGENT_OPS_CONFIG,
  DEFAULT_PROMPT_VERSIONS,
  estimateCallCostUsd,
  evaluateJobRoutingDecision,
  runDeterministicQualityChecks,
  selectPromptVersionForRun,
} from '../src/utils/agentOps.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const AGENTOPS_PATH = path.join(DATA_DIR, 'agentops.json');

const ALLOWED_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);

interface PersistedAgentOpsStore {
  config: AgentOpsConfig;
  promptVersions: PromptVersionSpec[];
  configHistory: AgentOpsConfigSnapshot[];
  traces: AgentOpsTraceRecord[];
  recentLlmTimestampsMs: number[];
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getSafeThinkingLevel(model: string): ThinkingLevel {
  return model === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
}

function syncPromptStatuses(
  versions: PromptVersionSpec[],
  config: AgentOpsConfig,
): PromptVersionSpec[] {
  return versions.map((v) => ({
    ...v,
    status:
      v.version === config.activePromptVersion
        ? 'active'
        : v.version === config.canaryPromptVersion
          ? 'canary'
          : 'archived',
  }));
}

function loadStore(): PersistedAgentOpsStore {
  try {
    if (fs.existsSync(AGENTOPS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(AGENTOPS_PATH, 'utf-8')) as Partial<PersistedAgentOpsStore>;
      const config: AgentOpsConfig = {
        ...DEFAULT_AGENT_OPS_CONFIG,
        ...(parsed.config ?? {}),
      };
      // Guard against stale model strings if disk state ever had an unsupported alias
      if (!ALLOWED_MODELS.has(config.primaryModel)) config.primaryModel = DEFAULT_AGENT_OPS_CONFIG.primaryModel;
      if (!ALLOWED_MODELS.has(config.fallbackModel)) config.fallbackModel = DEFAULT_AGENT_OPS_CONFIG.fallbackModel;
      if (!ALLOWED_MODELS.has(config.judgeModel)) config.judgeModel = DEFAULT_AGENT_OPS_CONFIG.judgeModel;

      const baseVersions =
        Array.isArray(parsed.promptVersions) && parsed.promptVersions.length > 0
          ? parsed.promptVersions
          : structuredClone(DEFAULT_PROMPT_VERSIONS);

      return {
        config,
        promptVersions: syncPromptStatuses(baseVersions, config),
        configHistory: Array.isArray(parsed.configHistory) ? parsed.configHistory.slice(0, 20) : [],
        traces: Array.isArray(parsed.traces) ? parsed.traces.slice(0, 80) : [],
        recentLlmTimestampsMs: Array.isArray(parsed.recentLlmTimestampsMs)
          ? parsed.recentLlmTimestampsMs.filter((t) => Date.now() - t < 120_000)
          : [],
      };
    }
  } catch {
    // Fallback to clean defaults on corrupt JSON
  }

  return {
    config: structuredClone(DEFAULT_AGENT_OPS_CONFIG),
    promptVersions: syncPromptStatuses(structuredClone(DEFAULT_PROMPT_VERSIONS), DEFAULT_AGENT_OPS_CONFIG),
    configHistory: [],
    traces: [],
    recentLlmTimestampsMs: [],
  };
}

let memoryStore: PersistedAgentOpsStore = loadStore();

function persistStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(AGENTOPS_PATH, JSON.stringify(memoryStore, null, 2), 'utf-8');
  } catch {
    // Ignore read-only filesystem errors
  }
}

export function getAgentOpsState(): AgentOpsStatePayload {
  const metrics = computeAgentOpsMetrics(memoryStore.traces, memoryStore.config);
  return {
    config: memoryStore.config,
    promptVersions: memoryStore.promptVersions,
    configHistory: memoryStore.configHistory,
    traces: memoryStore.traces,
    metrics,
  };
}

function pushConfigSnapshot(reason: string): void {
  const snapshot: AgentOpsConfigSnapshot = {
    id: `cfg-${crypto.randomBytes(4).toString('hex')}`,
    savedAt: new Date().toISOString(),
    reason,
    config: structuredClone(memoryStore.config),
  };
  memoryStore.configHistory.unshift(snapshot);
  memoryStore.configHistory = memoryStore.configHistory.slice(0, 20);
}

export function updateAgentOpsConfig(
  patch: Partial<AgentOpsConfig>,
  reason = 'Manual control-plane config update',
): AgentOpsStatePayload {
  pushConfigSnapshot(reason);

  const next: AgentOpsConfig = {
    ...memoryStore.config,
    updatedAt: new Date().toISOString(),
  };

  if (typeof patch.primaryModel === 'string' && ALLOWED_MODELS.has(patch.primaryModel)) {
    next.primaryModel = patch.primaryModel;
  }
  if (typeof patch.fallbackModel === 'string' && ALLOWED_MODELS.has(patch.fallbackModel)) {
    next.fallbackModel = patch.fallbackModel;
  }
  if (typeof patch.judgeModel === 'string' && ALLOWED_MODELS.has(patch.judgeModel)) {
    next.judgeModel = patch.judgeModel;
  }

  const validVersions = new Set(memoryStore.promptVersions.map((v) => v.version));
  if (typeof patch.activePromptVersion === 'string' && validVersions.has(patch.activePromptVersion)) {
    next.activePromptVersion = patch.activePromptVersion;
  }
  if (typeof patch.canaryPromptVersion === 'string' && validVersions.has(patch.canaryPromptVersion)) {
    next.canaryPromptVersion = patch.canaryPromptVersion;
  }
  if (typeof patch.canaryTrafficPercent === 'number' && Number.isFinite(patch.canaryTrafficPercent)) {
    next.canaryTrafficPercent = Math.max(0, Math.min(100, Math.round(patch.canaryTrafficPercent)));
  }
  if (typeof patch.minFitScoreToDraft === 'number' && Number.isFinite(patch.minFitScoreToDraft)) {
    next.minFitScoreToDraft = Math.max(40, Math.min(98, Math.round(patch.minFitScoreToDraft)));
  }
  if (typeof patch.blockHardVisaOrLanguageGaps === 'boolean') {
    next.blockHardVisaOrLanguageGaps = patch.blockHardVisaOrLanguageGaps;
  }
  if (typeof patch.enableQualityGate === 'boolean') {
    next.enableQualityGate = patch.enableQualityGate;
  }
  if (typeof patch.minJudgeGroundedScore === 'number' && Number.isFinite(patch.minJudgeGroundedScore)) {
    next.minJudgeGroundedScore = Math.max(1, Math.min(5, Math.round(patch.minJudgeGroundedScore)));
  }
  if (typeof patch.maxRetries === 'number' && Number.isFinite(patch.maxRetries)) {
    next.maxRetries = Math.max(0, Math.min(3, Math.round(patch.maxRetries)));
  }
  if (typeof patch.maxRunsPerMinute === 'number' && Number.isFinite(patch.maxRunsPerMinute)) {
    next.maxRunsPerMinute = Math.max(1, Math.min(60, Math.round(patch.maxRunsPerMinute)));
  }
  if (typeof patch.sessionTokenBudget === 'number' && Number.isFinite(patch.sessionTokenBudget)) {
    next.sessionTokenBudget = Math.max(5000, Math.min(2_000_000, Math.round(patch.sessionTokenBudget)));
  }

  memoryStore.config = next;
  memoryStore.promptVersions = syncPromptStatuses(memoryStore.promptVersions, next);
  persistStore();
  return getAgentOpsState();
}

export function promoteCanaryPrompt(): { state: AgentOpsStatePayload; promotedVersion: string } {
  const canary = memoryStore.config.canaryPromptVersion;
  if (!canary || canary === memoryStore.config.activePromptVersion) {
    return { state: getAgentOpsState(), promotedVersion: memoryStore.config.activePromptVersion };
  }
  pushConfigSnapshot(`Before promoting canary ${canary} to 100% active`);
  memoryStore.config = {
    ...memoryStore.config,
    activePromptVersion: canary,
    canaryTrafficPercent: 0,
    updatedAt: new Date().toISOString(),
  };
  memoryStore.promptVersions = syncPromptStatuses(memoryStore.promptVersions, memoryStore.config);
  persistStore();
  return { state: getAgentOpsState(), promotedVersion: canary };
}

export function rollbackAgentOpsConfig(): {
  state: AgentOpsStatePayload;
  restoredSnapshot: AgentOpsConfigSnapshot | null;
} {
  const latest = memoryStore.configHistory.shift() ?? null;
  if (!latest) {
    return { state: getAgentOpsState(), restoredSnapshot: null };
  }
  memoryStore.config = {
    ...latest.config,
    updatedAt: new Date().toISOString(),
  };
  memoryStore.promptVersions = syncPromptStatuses(memoryStore.promptVersions, memoryStore.config);
  persistStore();
  return { state: getAgentOpsState(), restoredSnapshot: latest };
}

export function clearAgentOpsTraces(): AgentOpsStatePayload {
  memoryStore.traces = [];
  memoryStore.recentLlmTimestampsMs = [];
  persistStore();
  return getAgentOpsState();
}

interface GatewayResult<T> {
  data: T;
  modelUsed: string;
  fallbackTriggered: boolean;
  fallbackReason?: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  spans: AgentOpsSpan[];
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Unified Model Gateway:
 * - Single server-side entry point for all LLM calls
 * - Enforces User-Agent, safe ThinkingLevel per model, retries with exponential backoff
 * - Automatically falls back from primary -> fallback model on upstream error or Chaos Drill injection
 * - Captures exact token usageMetadata and per-attempt span latencies
 */
async function invokeModelGateway<T>(params: {
  ai: GoogleGenAI;
  stageLabel: string;
  stageType: 'gateway' | 'judge';
  requestedModel: string;
  fallbackModel: string;
  systemInstruction: string;
  prompt: string;
  responseSchema: Record<string, unknown>;
  maxRetries: number;
  simulatePrimaryFailure?: boolean;
}): Promise<GatewayResult<T>> {
  const {
    ai,
    stageLabel,
    stageType,
    requestedModel,
    fallbackModel,
    systemInstruction,
    prompt,
    responseSchema,
    maxRetries,
    simulatePrimaryFailure,
  } = params;

  const spans: AgentOpsSpan[] = [];
  let primaryErrorMsg = '';

  const runModelOnce = async (model: string): Promise<{
    parsed: T;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    latencyMs: number;
  }> => {
    const t0 = Date.now();
    const timeoutMs = model === 'gemini-3.1-flash-lite' ? 20_000 : 28_000;
    const response = await Promise.race([
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: getSafeThinkingLevel(model) },
          responseMimeType: 'application/json',
          responseSchema,
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error(`Model ${model} timed out after ${timeoutMs / 1000}s`)),
          timeoutMs,
        ),
      ),
    ]);
    const latencyMs = Date.now() - t0;
    const raw = (response.text ?? '').trim();
    if (!raw) {
      throw new Error(`Model ${model} returned empty JSON output.`);
    }
    const parsed = JSON.parse(raw) as T;
    const usage = response.usageMetadata;
    const inputTokens = Number(usage?.promptTokenCount) || Math.ceil(prompt.length / 4);
    const outputTokens = Number(usage?.candidatesTokenCount) || Math.ceil(raw.length / 4);
    const totalTokens = Number(usage?.totalTokenCount) || inputTokens + outputTokens;
    return { parsed, inputTokens, outputTokens, totalTokens, latencyMs };
  };

  if (simulatePrimaryFailure && stageType === 'gateway') {
    primaryErrorMsg = `Injected Chaos Drill: Simulated 503 upstream timeout on ${requestedModel}.`;
    spans.push({
      name: `${stageLabel}:primary`,
      stage: stageType,
      status: 'error',
      latencyMs: 120,
      model: requestedModel,
      tokens: 0,
      detail: primaryErrorMsg,
    });
  } else {
    const attempts = Math.max(1, 1 + Math.min(2, maxRetries));
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const tStart = Date.now();
      try {
        const result = await runModelOnce(requestedModel);
        spans.push({
          name: `${stageLabel}:primary`,
          stage: stageType,
          status: 'ok',
          latencyMs: result.latencyMs,
          model: requestedModel,
          tokens: result.totalTokens,
          detail: `Succeeded on attempt ${attempt}/${attempts} (${result.inputTokens} in / ${result.outputTokens} out tokens).`,
        });
        return {
          data: result.parsed,
          modelUsed: requestedModel,
          fallbackTriggered: false,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          totalTokens: result.totalTokens,
          spans,
        };
      } catch (err) {
        const elapsed = Date.now() - tStart;
        primaryErrorMsg = err instanceof Error ? err.message : String(err);
        spans.push({
          name: `${stageLabel}:primary-attempt-${attempt}`,
          stage: stageType,
          status: 'error',
          latencyMs: elapsed,
          model: requestedModel,
          tokens: 0,
          detail: `Attempt ${attempt} failed: ${primaryErrorMsg.slice(0, 140)}`,
        });
        if (attempt < attempts) {
          await sleep(200 * attempt);
        }
      }
    }
  }

  // Fallback path if fallbackModel differs OR if Chaos Drill specifically forced fallback
  const actualFallback =
    fallbackModel && fallbackModel !== requestedModel
      ? fallbackModel
      : 'gemini-3.1-flash-lite';

  try {
    const fb = await runModelOnce(actualFallback);
    spans.push({
      name: `${stageLabel}:fallback`,
      stage: stageType,
      status: 'fallback',
      latencyMs: fb.latencyMs,
      model: actualFallback,
      tokens: fb.totalTokens,
      detail: `Recovered automatically via fallback ${actualFallback} (${fb.inputTokens} in / ${fb.outputTokens} out tokens).`,
    });
    return {
      data: fb.parsed,
      modelUsed: actualFallback,
      fallbackTriggered: true,
      fallbackReason: primaryErrorMsg,
      inputTokens: fb.inputTokens,
      outputTokens: fb.outputTokens,
      totalTokens: fb.totalTokens,
      spans,
    };
  } catch (fbErr) {
    const fbMsg = fbErr instanceof Error ? fbErr.message : String(fbErr);
    spans.push({
      name: `${stageLabel}:fallback`,
      stage: stageType,
      status: 'error',
      latencyMs: 0,
      model: actualFallback,
      tokens: 0,
      detail: `Fallback ${actualFallback} also failed: ${fbMsg.slice(0, 140)}`,
    });
    throw new Error(
      `Primary (${requestedModel}) failed [${primaryErrorMsg}] and fallback (${actualFallback}) failed [${fbMsg}].`,
    );
  }
}

/**
 * Picks a realistic mixed batch of up to 4 jobs from the live scored feed so one click
 * demonstrates BOTH pre-LLM cost savings (SKIP_BLOCKED / SKIP_LOW_FIT) AND live LLM drafting + judging.
 */
export function selectDemoBatchJobs(
  scoredJobs: ScoredJob[],
  profile: CandidateProfile,
  config: AgentOpsConfig,
  explicitJobIds?: string[],
): ScoredJob[] {
  if (explicitJobIds && explicitJobIds.length > 0) {
    const idSet = new Set(explicitJobIds);
    return scoredJobs.filter((j) => idSet.has(j.id)).slice(0, 6);
  }

  const chosen: ScoredJob[] = [];
  const usedIds = new Set<string>();

  const pushIf = (job: ScoredJob | undefined) => {
    if (job && !usedIds.has(job.id)) {
      chosen.push(job);
      usedIds.add(job.id);
    }
  };

  const withRoutes = scoredJobs.map((job) => ({
    job,
    decision: evaluateJobRoutingDecision(job, profile, config),
  }));

  // 1. Top flagship eligible job (LLM_DRAFT_PRIMARY)
  pushIf(withRoutes.find((r) => r.decision.route === 'LLM_DRAFT_PRIMARY')?.job);
  // 2. A blocked job (SKIP_BLOCKED - visa/local or German requirement)
  pushIf(withRoutes.find((r) => r.decision.route === 'SKIP_BLOCKED')?.job);
  // 3. A low-fit job (SKIP_LOW_FIT) or fast-tier job (LLM_DRAFT_FAST)
  pushIf(
    withRoutes.find((r) => r.decision.route === 'SKIP_LOW_FIT')?.job ??
      withRoutes.find((r) => r.decision.route === 'LLM_DRAFT_FAST')?.job,
  );
  // 4. Second eligible job (prefer a distinct company so the batch showcases broader diversity)
  const usedCompanies = new Set(chosen.map((j) => j.company.toLowerCase()));
  pushIf(
    withRoutes.find(
      (r) =>
        !usedIds.has(r.job.id) &&
        !usedCompanies.has(r.job.company.toLowerCase()) &&
        (r.decision.route === 'LLM_DRAFT_FAST' || r.decision.route === 'LLM_DRAFT_PRIMARY'),
    )?.job ??
      withRoutes.find(
        (r) =>
          !usedIds.has(r.job.id) &&
          (r.decision.route === 'LLM_DRAFT_FAST' || r.decision.route === 'LLM_DRAFT_PRIMARY'),
      )?.job,
  );

  // Fill up to 4 if fewer found
  for (const item of withRoutes) {
    if (chosen.length >= 4) break;
    pushIf(item.job);
  }

  return chosen;
}

const DRAFT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    tailoredSummary: {
      type: Type.STRING,
      description: '2-3 sentence targeted executive summary aligned to the job.',
    },
    tailoredResume: {
      type: Type.STRING,
      description: 'Complete ATS-optimized tailored resume text grounded strictly in the Master Resume.',
    },
    coverLetter: {
      type: Type.STRING,
      description: 'Complete bespoke cover letter / German Anschreiben naming the target company.',
    },
    atsKeywordsAdded: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Up to 8 ATS keywords aligned to the JD.',
    },
    keyChanges: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3 to 5 bullet notes explaining what was tailored.',
    },
    estimatedAtsScore: {
      type: Type.INTEGER,
      description: 'Realistic ATS alignment score between 75 and 99.',
    },
  },
  required: [
    'tailoredSummary',
    'tailoredResume',
    'coverLetter',
    'atsKeywordsAdded',
    'keyChanges',
    'estimatedAtsScore',
  ],
};

const JUDGE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    verdict: {
      type: Type.STRING,
      enum: ['PASS', 'FAIL'],
      description: 'PASS only if all facts are grounded in Master Resume and cover letter fits the role.',
    },
    groundedScore: {
      type: Type.INTEGER,
      description: '1 to 5 factual grounding score (5 = zero fabricated claims).',
    },
    relevanceScore: {
      type: Type.INTEGER,
      description: '1 to 5 alignment with job description and EU/German norms.',
    },
    toneScore: {
      type: Type.INTEGER,
      description: '1 to 5 professional tone & clarity score.',
    },
    fabricatedClaims: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'List any employer, degree, or major skill invented that is absent from Master Resume (empty array if none).',
    },
    reason: {
      type: Type.STRING,
      description: 'One concise sentence explaining the quality gate verdict.',
    },
  },
  required: [
    'verdict',
    'groundedScore',
    'relevanceScore',
    'toneScore',
    'fabricatedClaims',
    'reason',
  ],
};

export async function runAgentOpsBatch(params: {
  scoredJobs: ScoredJob[];
  profile: CandidateProfile;
  jobIds?: string[];
  language?: 'EN' | 'DE';
  tone?: 'German Formal' | 'Modern Tech' | 'Executive Concise';
  simulatePrimaryFailure?: boolean;
  onEvent?: (event: AgentOpsStreamEvent) => void;
}): Promise<{
  newTraces: AgentOpsTraceRecord[];
  state: AgentOpsStatePayload;
}> {
  const {
    scoredJobs,
    profile,
    jobIds,
    language = 'EN',
    tone = 'Modern Tech',
    simulatePrimaryFailure = false,
    onEvent,
  } = params;

  const emit = (ev: AgentOpsStreamEvent) => {
    try {
      onEvent?.(ev);
    } catch {
      // Ignore client disconnect errors during streaming
    }
  };

  const batchStartMs = Date.now();
  const batchId = `batch-${crypto.randomBytes(4).toString('hex')}`;
  const config = memoryStore.config;

  const tLoad = Date.now();
  const batchJobs = selectDemoBatchJobs(scoredJobs, profile, config, jobIds);
  const ai = createGeminiClient();
  const newTraces: AgentOpsTraceRecord[] = [];

  emit({
    type: 'batch_start',
    batchId,
    totalJobs: batchJobs.length,
    jobs: batchJobs.map((j) => ({
      id: j.id,
      company: j.company,
      title: j.title,
      matchScore: j.match.overallScore,
    })),
    startedAt: new Date().toISOString(),
  });

  emit({
    type: 'node_start',
    nodeId: 'load',
    nodeLabel: 'Load Config & Jobs',
    detail: `Loading active policy (${config.activePromptVersion} / ${config.canaryTrafficPercent}% canary) and selecting ${batchJobs.length} mixed jobs.`,
    timestamp: new Date().toISOString(),
  });

  const loadLatency = Math.max(12, Date.now() - tLoad);
  emit({
    type: 'node_done',
    nodeId: 'load',
    nodeLabel: 'Load Config & Jobs',
    status: 'ok',
    latencyMs: loadLatency,
    tokens: 0,
    detail: `Loaded ${batchJobs.length} jobs (${batchJobs.map((j) => j.company).join(', ')}) with ${config.primaryModel} primary.`,
    timestamp: new Date().toISOString(),
  });

  let batchTotalTokens = 0;
  let batchTotalSavedTokens = 0;

  for (let idx = 0; idx < batchJobs.length; idx++) {
    const job = batchJobs[idx];
    const runStart = Date.now();
    const traceId = `tr-${crypto.randomBytes(4).toString('hex')}`;
    const spans: AgentOpsSpan[] = [];

    // Stage 1: Prompt & Config Version Selection (Canary Rollout)
    const tCfg = Date.now();
    const promptChoice = selectPromptVersionForRun(
      config,
      `${job.id}:${memoryStore.traces.length + idx}`,
    );
    const promptSpec =
      memoryStore.promptVersions.find((v) => v.version === promptChoice.version) ??
      memoryStore.promptVersions[0];

    spans.push({
      name: 'config:canary-select',
      stage: 'config',
      status: 'ok',
      latencyMs: Math.max(1, Date.now() - tCfg),
      detail: `Selected prompt ${promptSpec.version} (${promptChoice.lane} lane · canary ${config.canaryTrafficPercent}%).`,
    });

    // Stage 2: Pre-LLM Deterministic Cost Router
    emit({
      type: 'node_start',
      nodeId: 'router',
      nodeLabel: 'Pre-LLM Cost Router',
      jobId: job.id,
      company: job.company,
      detail: `Evaluating visa audit, German requirement, and ${job.match.overallScore}% fit for ${job.company}.`,
      timestamp: new Date().toISOString(),
    });

    const tRoute = Date.now();
    const decision = evaluateJobRoutingDecision(job, profile, config);
    const routeLatency = Math.max(1, Date.now() - tRoute);
    spans.push({
      name: 'router:pre-llm-policy',
      stage: 'router',
      status: decision.selectedModel ? 'ok' : 'skipped',
      latencyMs: routeLatency,
      model: decision.selectedModel ?? undefined,
      tokens: 0,
      detail: decision.reason,
    });

    emit({
      type: 'node_done',
      nodeId: 'router',
      nodeLabel: 'Pre-LLM Cost Router',
      jobId: job.id,
      company: job.company,
      status: decision.selectedModel ? 'ok' : 'skipped',
      latencyMs: routeLatency,
      tokens: 0,
      savedTokens: decision.estimatedSavedTokens,
      model: decision.selectedModel ?? undefined,
      detail: decision.reason,
      timestamp: new Date().toISOString(),
    });

    if (!decision.selectedModel) {
      emit({
        type: 'node_start',
        nodeId: 'skip',
        nodeLabel: 'Skip Pre-LLM ($0)',
        jobId: job.id,
        company: job.company,
        detail: `Short-circuiting ${job.company} without LLM call.`,
        timestamp: new Date().toISOString(),
      });

      const trace: AgentOpsTraceRecord = {
        id: traceId,
        timestamp: new Date().toISOString(),
        jobId: job.id,
        jobTitle: job.title,
        company: job.company,
        location: job.location,
        matchScore: job.match.overallScore,
        route: decision.route,
        routeReason: decision.reason,
        promptVersion: promptSpec.version,
        promptLane: promptChoice.lane,
        requestedModel: null,
        actualModelUsed: null,
        fallbackTriggered: false,
        qualityGateVerdict: 'SKIPPED',
        qualityGateSummary: 'Skipped before LLM invocation — $0 and 0 tokens spent.',
        finalStatus: 'SKIPPED_PRE_LLM',
        totalLatencyMs: Math.max(1, Date.now() - runStart),
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        estimatedSavedTokens: decision.estimatedSavedTokens,
        spans,
      };
      batchTotalSavedTokens += decision.estimatedSavedTokens;
      memoryStore.traces.unshift(trace);
      memoryStore.traces = memoryStore.traces.slice(0, 80);
      newTraces.push(trace);

      emit({
        type: 'node_done',
        nodeId: 'skip',
        nodeLabel: 'Skip Pre-LLM ($0)',
        jobId: job.id,
        company: job.company,
        status: 'skipped',
        latencyMs: 1,
        tokens: 0,
        savedTokens: decision.estimatedSavedTokens,
        detail: `Saved ~${decision.estimatedSavedTokens.toLocaleString()} tokens ($0 spent) on ${job.company}.`,
        timestamp: new Date().toISOString(),
      });

      emit({
        type: 'node_done',
        nodeId: 'commit',
        nodeLabel: 'Log & Ready Queue',
        jobId: job.id,
        company: job.company,
        status: 'ok',
        latencyMs: 1,
        tokens: 0,
        savedTokens: decision.estimatedSavedTokens,
        detail: `Logged skipped trace for ${job.company}.`,
        timestamp: new Date().toISOString(),
      });

      emit({
        type: 'trace_done',
        trace,
        state: getAgentOpsState(),
      });
      continue;
    }

    // Stage 2b: Capacity, Rate Limit & Session Token Budget Check
    const currentTokensUsed = memoryStore.traces.reduce((acc, t) => acc + t.totalTokens, 0);
    const capCheck = checkCapacityAndBudget({
      recentRunTimestampsMs: memoryStore.recentLlmTimestampsMs,
      nowMs: Date.now(),
      sessionTokensUsed: currentTokensUsed,
      config,
    });

    if (!capCheck.allowed) {
      spans.push({
        name: 'router:capacity-guard',
        stage: 'router',
        status: 'error',
        latencyMs: 1,
        detail: capCheck.reason || 'Capacity limit reached.',
      });
      const trace: AgentOpsTraceRecord = {
        id: traceId,
        timestamp: new Date().toISOString(),
        jobId: job.id,
        jobTitle: job.title,
        company: job.company,
        location: job.location,
        matchScore: job.match.overallScore,
        route: decision.route,
        routeReason: decision.reason,
        promptVersion: promptSpec.version,
        promptLane: promptChoice.lane,
        requestedModel: decision.selectedModel,
        actualModelUsed: null,
        fallbackTriggered: false,
        qualityGateVerdict: 'SKIPPED',
        qualityGateSummary: capCheck.reason || 'Blocked by capacity guard.',
        finalStatus: capCheck.code === 'RATE_LIMITED' ? 'RATE_LIMITED' : 'BUDGET_EXCEEDED',
        totalLatencyMs: Math.max(1, Date.now() - runStart),
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        estimatedSavedTokens: 0,
        spans,
        errorMessage: capCheck.reason,
      };
      memoryStore.traces.unshift(trace);
      memoryStore.traces = memoryStore.traces.slice(0, 80);
      newTraces.push(trace);
      emit({
        type: 'node_done',
        nodeId: 'gateway',
        nodeLabel: 'Model Gateway',
        jobId: job.id,
        company: job.company,
        status: 'error',
        latencyMs: 1,
        tokens: 0,
        detail: capCheck.reason || 'Blocked by capacity guard.',
        timestamp: new Date().toISOString(),
      });
      emit({ type: 'trace_done', trace, state: getAgentOpsState() });
      continue;
    }

    if (!ai) {
      const msg = 'GEMINI_API_KEY is not configured in Settings > Secrets.';
      spans.push({
        name: 'gateway:auth-check',
        stage: 'gateway',
        status: 'error',
        latencyMs: 1,
        detail: msg,
      });
      const trace: AgentOpsTraceRecord = {
        id: traceId,
        timestamp: new Date().toISOString(),
        jobId: job.id,
        jobTitle: job.title,
        company: job.company,
        location: job.location,
        matchScore: job.match.overallScore,
        route: decision.route,
        routeReason: decision.reason,
        promptVersion: promptSpec.version,
        promptLane: promptChoice.lane,
        requestedModel: decision.selectedModel,
        actualModelUsed: null,
        fallbackTriggered: false,
        qualityGateVerdict: 'SKIPPED',
        qualityGateSummary: msg,
        finalStatus: 'ERROR',
        totalLatencyMs: Math.max(1, Date.now() - runStart),
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        estimatedSavedTokens: 0,
        spans,
        errorMessage: msg,
      };
      memoryStore.traces.unshift(trace);
      memoryStore.traces = memoryStore.traces.slice(0, 80);
      newTraces.push(trace);
      emit({
        type: 'node_done',
        nodeId: 'gateway',
        nodeLabel: 'Model Gateway',
        jobId: job.id,
        company: job.company,
        status: 'error',
        latencyMs: 1,
        tokens: 0,
        detail: msg,
        timestamp: new Date().toISOString(),
      });
      emit({ type: 'trace_done', trace, state: getAgentOpsState() });
      continue;
    }

    // Record rate-limit timestamp before invoking gateway
    memoryStore.recentLlmTimestampsMs.push(Date.now());
    memoryStore.recentLlmTimestampsMs = memoryStore.recentLlmTimestampsMs.filter(
      (ts) => Date.now() - ts < 120_000,
    );

    const languageDirective =
      language === 'DE'
        ? 'Write the Cover Letter (Anschreiben) in natural German following DIN 5008 etiquette, and keep the resume ATS-friendly for German engineering teams.'
        : 'Write both tailored resume and cover letter in crisp European business English tailored for German/EU hiring managers.';

    const draftPrompt = `Tailor the candidate's master resume and write a bespoke cover letter for this opening.

TARGET JOB:
- Role: ${job.title}
- Company: ${job.company}
- Location: ${job.location} (${job.workMode})
- Visa Sponsorship: ${job.visaSponsorship ? 'Yes' : 'Not explicitly stated'}
- German Required: ${job.germanRequired}
- Core Skills: ${job.skills.join(', ')}
- Description: ${job.description.slice(0, 1800)}

CANDIDATE PROFILE:
- Name: ${profile.fullName}
- Headline: ${profile.headline}
- Years of Experience: ${profile.yearsExperience}
- German Level: ${profile.germanLevel}
- Needs Visa Sponsorship: ${profile.needsVisaSponsorship ? 'Yes (EU Blue Card eligible)' : 'No'}
- Skills: ${profile.skills.join(', ')}

MASTER RESUME:
${profile.masterResume.slice(0, 4500)}

REQUIREMENTS:
- Tone: ${tone}
- ${languageDirective}
- Mention "${job.company}" explicitly in the cover letter.
- Strictly use ONLY real facts from the Master Resume. Return valid JSON.`;

    try {
      // Stage 3: Unified Model Gateway (with automatic fallback)
      emit({
        type: 'node_start',
        nodeId: 'gateway',
        nodeLabel: 'Model Gateway',
        jobId: job.id,
        company: job.company,
        model: decision.selectedModel,
        detail: `Drafting tailored CV + ${language} Cover Letter for ${job.company} via ${decision.selectedModel} (${promptSpec.version})${simulatePrimaryFailure ? ' [Chaos Fallback Active]' : ''}…`,
        timestamp: new Date().toISOString(),
      });

      const tGwStart = Date.now();
      const draftCall = await invokeModelGateway<
        Omit<TailoredDocuments, 'jobId' | 'language' | 'tone' | 'generatedAt'>
      >({
        ai,
        stageLabel: 'gateway:draft',
        stageType: 'gateway',
        requestedModel: decision.selectedModel,
        fallbackModel: config.fallbackModel,
        systemInstruction: promptSpec.systemInstruction,
        prompt: draftPrompt,
        responseSchema: DRAFT_RESPONSE_SCHEMA,
        maxRetries: config.maxRetries,
        simulatePrimaryFailure,
      });
      const gwLatency = Math.max(1, Date.now() - tGwStart);

      spans.push(...draftCall.spans);

      emit({
        type: 'node_done',
        nodeId: 'gateway',
        nodeLabel: 'Model Gateway',
        jobId: job.id,
        company: job.company,
        status: draftCall.fallbackTriggered ? 'fallback' : 'ok',
        latencyMs: gwLatency,
        tokens: draftCall.totalTokens,
        model: draftCall.modelUsed,
        detail: draftCall.fallbackTriggered
          ? `Recovered via fallback ${draftCall.modelUsed} for ${job.company} (${draftCall.totalTokens.toLocaleString()} tok).`
          : `Drafted CV + Cover Letter for ${job.company} via ${draftCall.modelUsed} (${draftCall.totalTokens.toLocaleString()} tok).`,
        timestamp: new Date().toISOString(),
      });

      const tailoredDocs: TailoredDocuments = {
        jobId: job.id,
        language,
        tone,
        tailoredSummary: draftCall.data.tailoredSummary,
        tailoredResume: draftCall.data.tailoredResume,
        coverLetter: draftCall.data.coverLetter,
        atsKeywordsAdded: Array.isArray(draftCall.data.atsKeywordsAdded)
          ? draftCall.data.atsKeywordsAdded.slice(0, 10)
          : [],
        keyChanges: Array.isArray(draftCall.data.keyChanges)
          ? draftCall.data.keyChanges.slice(0, 6)
          : [],
        estimatedAtsScore: Math.max(
          50,
          Math.min(99, Number(draftCall.data.estimatedAtsScore) || 86),
        ),
        generatedAt: new Date().toISOString(),
      };

      let totalIn = draftCall.inputTokens;
      let totalOut = draftCall.outputTokens;
      let totalCost = estimateCallCostUsd(
        draftCall.modelUsed,
        draftCall.inputTokens,
        draftCall.outputTokens,
      );

      // Stage 4: Quality Gate (Layer 1 deterministic + Layer 2 LLM Judge)
      emit({
        type: 'node_start',
        nodeId: 'judge',
        nodeLabel: 'Quality Gate (Judge)',
        jobId: job.id,
        company: job.company,
        model: config.enableQualityGate ? config.judgeModel : 'deterministic-only',
        detail: `Auditing ${job.company} draft for factual grounding, placeholders, and company alignment…`,
        timestamp: new Date().toISOString(),
      });

      const tJudgeTotal = Date.now();
      let judgeTokens = 0;

      const tDet = Date.now();
      const detCheck = runDeterministicQualityChecks({
        tailoredResume: tailoredDocs.tailoredResume,
        coverLetter: tailoredDocs.coverLetter,
        company: job.company,
        estimatedAtsScore: tailoredDocs.estimatedAtsScore,
      });
      spans.push({
        name: 'judge:deterministic-checks',
        stage: 'judge',
        status: detCheck.passed ? 'ok' : 'error',
        latencyMs: Math.max(1, Date.now() - tDet),
        tokens: 0,
        detail: detCheck.passed
          ? 'Passed length, placeholder-leak, company-mention, and ATS-bounds checks.'
          : detCheck.failures.join(' '),
      });

      let judgeEval: JudgeEvalResult | null = null;
      if (config.enableQualityGate && detCheck.passed) {
        const judgePrompt = `You are a strict LLMOps Quality Gate Judge auditing an AI-tailored job application BEFORE it is shown to the candidate.
Compare the GENERATED RESUME + COVER LETTER against the SOURCE MASTER RESUME and TARGET JOB.
Flag any fabricated employers, invented degrees, or major ungrounded claims.

SOURCE MASTER RESUME:
${profile.masterResume.slice(0, 3500)}

TARGET JOB:
${job.title} at ${job.company} (${job.location})
Skills: ${job.skills.join(', ')}

GENERATED RESUME:
${tailoredDocs.tailoredResume.slice(0, 2500)}

GENERATED COVER LETTER:
${tailoredDocs.coverLetter.slice(0, 2000)}

Score groundedScore (1-5), relevanceScore (1-5), toneScore (1-5), list any fabricatedClaims, and return verdict "PASS" or "FAIL".`;

        try {
          const judgeCall = await invokeModelGateway<JudgeEvalResult>({
            ai,
            stageLabel: 'judge:llm-eval',
            stageType: 'judge',
            requestedModel: config.judgeModel,
            fallbackModel: 'gemini-3.1-flash-lite',
            systemInstruction:
              'You are a strict factual-grounding evaluator for European software engineering job applications. Return concise JSON.',
            prompt: judgePrompt,
            responseSchema: JUDGE_RESPONSE_SCHEMA,
            maxRetries: 1,
            simulatePrimaryFailure: false,
          });
          spans.push(...judgeCall.spans);
          judgeEval = {
            verdict: judgeCall.data.verdict === 'FAIL' ? 'FAIL' : 'PASS',
            groundedScore: Math.max(1, Math.min(5, Math.round(Number(judgeCall.data.groundedScore) || 4))),
            relevanceScore: Math.max(1, Math.min(5, Math.round(Number(judgeCall.data.relevanceScore) || 4))),
            toneScore: Math.max(1, Math.min(5, Math.round(Number(judgeCall.data.toneScore) || 4))),
            fabricatedClaims: Array.isArray(judgeCall.data.fabricatedClaims)
              ? judgeCall.data.fabricatedClaims.map(String).filter(Boolean).slice(0, 5)
              : [],
            reason: (judgeCall.data.reason || 'Evaluated by LLM Judge.').slice(0, 240),
          };
          totalIn += judgeCall.inputTokens;
          totalOut += judgeCall.outputTokens;
          judgeTokens = judgeCall.totalTokens;
          totalCost += estimateCallCostUsd(
            judgeCall.modelUsed,
            judgeCall.inputTokens,
            judgeCall.outputTokens,
          );
        } catch (judgeErr) {
          spans.push({
            name: 'judge:llm-eval',
            stage: 'judge',
            status: 'error',
            latencyMs: 0,
            model: config.judgeModel,
            detail: `Judge call error (degraded to deterministic gate): ${judgeErr instanceof Error ? judgeErr.message.slice(0, 120) : 'Unknown'}`,
          });
        }
      }

      const finalGate = computeFinalQualityVerdict(
        detCheck,
        judgeEval,
        config.minJudgeGroundedScore,
      );

      const finalStatus =
        finalGate.verdict === 'PASS' ? 'READY_TO_APPLY' : 'BLOCKED_BY_QUALITY_GATE';

      emit({
        type: 'node_done',
        nodeId: 'judge',
        nodeLabel: 'Quality Gate (Judge)',
        jobId: job.id,
        company: job.company,
        status: finalGate.verdict === 'PASS' ? 'ok' : 'error',
        latencyMs: Math.max(1, Date.now() - tJudgeTotal),
        tokens: judgeTokens,
        model: config.enableQualityGate ? config.judgeModel : 'rules',
        detail: `${finalGate.verdict} — ${finalGate.summary}`,
        timestamp: new Date().toISOString(),
      });

      spans.push({
        name: 'commit:trace-audit',
        stage: 'commit',
        status: finalGate.verdict === 'PASS' ? 'ok' : 'error',
        latencyMs: 1,
        detail:
          finalGate.verdict === 'PASS'
            ? 'Draft cleared all quality gates and is ready for human-in-the-loop submission.'
            : 'Draft quarantined by Quality Gate — blocked from outbound application.',
      });

      const traceTokens = totalIn + totalOut;
      batchTotalTokens += traceTokens;

      const trace: AgentOpsTraceRecord = {
        id: traceId,
        timestamp: new Date().toISOString(),
        jobId: job.id,
        jobTitle: job.title,
        company: job.company,
        location: job.location,
        matchScore: job.match.overallScore,
        route: decision.route,
        routeReason: decision.reason,
        promptVersion: promptSpec.version,
        promptLane: promptChoice.lane,
        requestedModel: decision.selectedModel,
        actualModelUsed: draftCall.modelUsed,
        fallbackTriggered: draftCall.fallbackTriggered,
        fallbackReason: draftCall.fallbackReason,
        deterministicCheck: detCheck,
        judgeEval,
        qualityGateVerdict: finalGate.verdict,
        qualityGateSummary: finalGate.summary,
        finalStatus,
        totalLatencyMs: Math.max(1, Date.now() - runStart),
        inputTokens: totalIn,
        outputTokens: totalOut,
        totalTokens: traceTokens,
        estimatedCostUsd: Number(totalCost.toFixed(6)),
        estimatedSavedTokens: 0,
        spans,
        tailoredDocs,
      };
      memoryStore.traces.unshift(trace);
      memoryStore.traces = memoryStore.traces.slice(0, 80);
      newTraces.push(trace);

      emit({
        type: 'node_done',
        nodeId: 'commit',
        nodeLabel: 'Log & Ready Queue',
        jobId: job.id,
        company: job.company,
        status: finalGate.verdict === 'PASS' ? 'ok' : 'error',
        latencyMs: 1,
        tokens: 0,
        detail:
          finalGate.verdict === 'PASS'
            ? `${job.company} draft committed to Ready-to-Apply queue.`
            : `${job.company} draft quarantined by Quality Gate.`,
        timestamp: new Date().toISOString(),
      });

      emit({
        type: 'trace_done',
        trace,
        state: getAgentOpsState(),
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Model Gateway failed.';
      const trace: AgentOpsTraceRecord = {
        id: traceId,
        timestamp: new Date().toISOString(),
        jobId: job.id,
        jobTitle: job.title,
        company: job.company,
        location: job.location,
        matchScore: job.match.overallScore,
        route: decision.route,
        routeReason: decision.reason,
        promptVersion: promptSpec.version,
        promptLane: promptChoice.lane,
        requestedModel: decision.selectedModel,
        actualModelUsed: null,
        fallbackTriggered: true,
        fallbackReason: errMsg,
        qualityGateVerdict: 'SKIPPED',
        qualityGateSummary: 'Skipped because Model Gateway failed.',
        finalStatus: 'ERROR',
        totalLatencyMs: Math.max(1, Date.now() - runStart),
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        estimatedSavedTokens: 0,
        spans,
        errorMessage: errMsg,
      };
      memoryStore.traces.unshift(trace);
      memoryStore.traces = memoryStore.traces.slice(0, 80);
      newTraces.push(trace);

      emit({
        type: 'node_done',
        nodeId: 'gateway',
        nodeLabel: 'Model Gateway',
        jobId: job.id,
        company: job.company,
        status: 'error',
        latencyMs: Math.max(1, Date.now() - runStart),
        tokens: 0,
        detail: errMsg,
        timestamp: new Date().toISOString(),
      });
      emit({ type: 'trace_done', trace, state: getAgentOpsState() });
    }
  }

  memoryStore.traces = memoryStore.traces.slice(0, 80);
  persistStore();

  const finalState = getAgentOpsState();
  emit({
    type: 'batch_done',
    batchId,
    totalLatencyMs: Math.max(1, Date.now() - batchStartMs),
    totalTokens: batchTotalTokens,
    totalSavedTokens: batchTotalSavedTokens,
    newTraces,
    state: finalState,
  });

  return {
    newTraces,
    state: finalState,
  };
}
