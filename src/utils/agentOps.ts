import type {
  AgentOpsConfig,
  AgentOpsMetrics,
  AgentOpsRouteDecision,
  AgentOpsTraceRecord,
  CandidateProfile,
  DeterministicCheckResult,
  JudgeEvalResult,
  PromptVersionSpec,
  ScoredJob,
} from '../types/index.ts';

export const DEFAULT_PROMPT_VERSIONS: PromptVersionSpec[] = [
  {
    version: 'v1.0-concise',
    label: 'v1.0 Concise ATS Baseline',
    status: 'archived',
    createdAt: '2026-11-10T09:00:00.000Z',
    changelog: 'Initial baseline prompt for concise English resume & cover letter alignment.',
    systemInstruction:
      'You are a concise European technical recruiter. Tailor the resume summary and write a short cover letter focused strictly on matching ATS keywords from the job description. Never fabricate employers, dates, or degrees.',
  },
  {
    version: 'v1.1-german-din5008',
    label: 'v1.1 DIN 5008 & Visa Explicit',
    status: 'active',
    createdAt: '2026-11-24T10:30:00.000Z',
    changelog: 'Adds German DIN 5008 Anschreiben etiquette and explicit EU Blue Card / relocation readiness.',
    systemInstruction:
      'You are a senior German & European technical career strategist. Follow German DIN 5008 clarity, highlight genuine distributed systems & engineering impact from the Master Resume, explicitly note EU Blue Card / relocation readiness where relevant, and NEVER invent unverified skills or employers.',
  },
  {
    version: 'v2.0-evidence-grounded',
    label: 'v2.0 Evidence-Grounded (Canary)',
    status: 'canary',
    createdAt: '2026-12-03T14:00:00.000Z',
    changelog: 'Requires every tailored bullet to cite verifiable achievements from Master Resume and reduces verbosity by 20%.',
    systemInstruction:
      'You are a strict evidence-grounded European career architect. Every claim in the tailored resume and cover letter MUST trace directly to facts present in the Master Resume. Explicitly map top 5 job requirements to real prior impact, maintain crisp executive brevity, and never fabricate credentials or years of experience.',
  },
];

export const DEFAULT_AGENT_OPS_CONFIG: AgentOpsConfig = {
  primaryModel: 'gemini-4-hydrogen',
  fallbackModel: 'gemini-3.1-flash-lite',
  judgeModel: 'gemini-3.1-flash-lite',
  activePromptVersion: 'v1.1-german-din5008',
  canaryPromptVersion: 'v2.0-evidence-grounded',
  canaryTrafficPercent: 25,
  minFitScoreToDraft: 75,
  blockHardVisaOrLanguageGaps: true,
  enableQualityGate: true,
  minJudgeGroundedScore: 4,
  maxRetries: 2,
  maxRunsPerMinute: 12,
  sessionTokenBudget: 120000,
  updatedAt: '2026-12-04T09:00:00.000Z',
};

// Approximate USD per 1M tokens for classroom cost-estimation telemetry
const MODEL_PRICING_PER_MILLION: Record<string, { input: number; output: number }> = {
  'gemini-4-hydrogen': { input: 0.30, output: 1.20 },
  'gemini-3.1-flash-lite': { input: 0.075, output: 0.30 },
};

const AVG_SAVED_TOKENS_PER_SKIPPED_JOB = 2200;

export function estimateCallCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const rate = MODEL_PRICING_PER_MILLION[model] ?? { input: 0.25, output: 1.0 };
  const cost = (inputTokens * rate.input + outputTokens * rate.output) / 1_000_000;
  return Number(cost.toFixed(6));
}

export function estimateSavedCostPerSkipUsd(primaryModel: string): number {
  return estimateCallCostUsd(primaryModel, 1400, 800);
}

/**
 * Deterministic canary router: assigns active vs. canary prompt version using a stable hash
 * of (jobId + runIndex) so rollout splits are repeatable and auditable.
 */
export function selectPromptVersionForRun(
  config: AgentOpsConfig,
  seedKey: string,
): { version: string; lane: 'active' | 'canary' } {
  const pct = Math.max(0, Math.min(100, Math.round(config.canaryTrafficPercent)));
  if (pct <= 0 || !config.canaryPromptVersion || config.canaryPromptVersion === config.activePromptVersion) {
    return { version: config.activePromptVersion, lane: 'active' };
  }
  if (pct >= 100) {
    return { version: config.canaryPromptVersion, lane: 'canary' };
  }

  let hash = 0;
  for (let i = 0; i < seedKey.length; i++) {
    hash = (hash * 31 + seedKey.charCodeAt(i)) % 10000;
  }
  const bucket = Math.abs(hash) % 100;
  if (bucket < pct) {
    return { version: config.canaryPromptVersion, lane: 'canary' };
  }
  return { version: config.activePromptVersion, lane: 'active' };
}

const GERMAN_RANK: Record<string, number> = {
  'None (English Only)': 0,
  A2: 1,
  B1: 2,
  B2: 3,
  C1: 4,
  Native: 5,
};

/**
 * Pre-LLM Deterministic Cost Router:
 * Decides BEFORE spending any LLM tokens whether a job should be:
 *  - SKIP_BLOCKED (local-only residency when candidate needs visa, or German B2+ gap)
 *  - SKIP_LOW_FIT (fit score below configured threshold)
 *  - LLM_DRAFT_PRIMARY (high-fit eligible job -> route to primary model)
 *  - LLM_DRAFT_FAST (moderate-high fit English job when cost optimization prefers lite tier)
 */
export function evaluateJobRoutingDecision(
  job: ScoredJob,
  profile: CandidateProfile,
  config: AgentOpsConfig,
): {
  route: AgentOpsRouteDecision;
  selectedModel: string | null;
  reason: string;
  estimatedSavedTokens: number;
} {
  const isLocalRestricted = job.visaAudit?.status === 'restricted-local';
  const candidateGerman = GERMAN_RANK[profile.germanLevel] ?? 0;
  const requiredGerman = GERMAN_RANK[job.germanRequired] ?? 0;
  const hasGermanBlocker = requiredGerman >= 3 && candidateGerman < requiredGerman;

  if (config.blockHardVisaOrLanguageGaps) {
    if (profile.needsVisaSponsorship && isLocalRestricted) {
      return {
        route: 'SKIP_BLOCKED',
        selectedModel: null,
        reason: 'Blocked pre-LLM: Local residency / no-visa restriction detected in JD ($0 spent).',
        estimatedSavedTokens: AVG_SAVED_TOKENS_PER_SKIPPED_JOB,
      };
    }
    if (hasGermanBlocker) {
      return {
        route: 'SKIP_BLOCKED',
        selectedModel: null,
        reason: `Blocked pre-LLM: Requires German ${job.germanRequired} vs. candidate ${profile.germanLevel} ($0 spent).`,
        estimatedSavedTokens: AVG_SAVED_TOKENS_PER_SKIPPED_JOB,
      };
    }
  }

  if (job.match.overallScore < config.minFitScoreToDraft) {
    return {
      route: 'SKIP_LOW_FIT',
      selectedModel: null,
      reason: `Skipped pre-LLM: Match score ${job.match.overallScore}% is below configured threshold ${config.minFitScoreToDraft}% ($0 spent).`,
      estimatedSavedTokens: AVG_SAVED_TOKENS_PER_SKIPPED_JOB,
    };
  }

  // Model selection & routing: use primary model for flagship high-fit or visa-verified roles,
  // or fast lite tier for lower-priority mid-tier matches (threshold .. threshold + 6)
  if (
    job.match.overallScore < config.minFitScoreToDraft + 6 &&
    job.visaAudit?.status !== 'verified-sponsored' &&
    config.primaryModel !== config.fallbackModel
  ) {
    return {
      route: 'LLM_DRAFT_FAST',
      selectedModel: config.fallbackModel,
      reason: `Routed to fast model (${config.fallbackModel}): Solid ${job.match.overallScore}% fit without verified visa flag — optimizes latency & cost.`,
      estimatedSavedTokens: 0,
    };
  }

  return {
    route: 'LLM_DRAFT_PRIMARY',
    selectedModel: config.primaryModel,
    reason: `Routed to primary model (${config.primaryModel}): High ${job.match.overallScore}% fit${job.visaAudit?.status === 'verified-sponsored' ? ' + verified visa sponsorship' : ''}.`,
    estimatedSavedTokens: 0,
  };
}

/**
 * Capacity, sliding-window rate limiter, and session token budget enforcement.
 */
export function checkCapacityAndBudget(params: {
  recentRunTimestampsMs: number[];
  nowMs: number;
  sessionTokensUsed: number;
  config: AgentOpsConfig;
}): { allowed: boolean; code?: 'RATE_LIMITED' | 'BUDGET_EXCEEDED'; reason?: string } {
  const { recentRunTimestampsMs, nowMs, sessionTokensUsed, config } = params;
  const oneMinuteAgo = nowMs - 60_000;
  const runsInLastMinute = recentRunTimestampsMs.filter((ts) => ts >= oneMinuteAgo).length;

  if (runsInLastMinute >= config.maxRunsPerMinute) {
    return {
      allowed: false,
      code: 'RATE_LIMITED',
      reason: `Rate limit reached (${runsInLastMinute}/${config.maxRunsPerMinute} LLM calls in last 60s). Wait briefly or raise capacity limit.`,
    };
  }

  if (sessionTokensUsed >= config.sessionTokenBudget) {
    return {
      allowed: false,
      code: 'BUDGET_EXCEEDED',
      reason: `Session token budget exhausted (${sessionTokensUsed.toLocaleString()}/${config.sessionTokenBudget.toLocaleString()} tokens). Raise budget or reset demo traces.`,
    };
  }

  return { allowed: true };
}

const PLACEHOLDER_LEAK_RX =
  /(\[company\s*name\]|\[your\s*name\]|\[hiring\s*manager\]|\[insert[^\]]*\]|\btbd\b|<company>|<role>)/i;

/**
 * Layer 1 Deterministic Quality Gate (0ms, $0):
 * Catches schema/completeness defects, unfilled template placeholders, and missing company targeting
 * before spending judge tokens or letting an application draft be marked ready.
 */
export function runDeterministicQualityChecks(params: {
  tailoredResume: string;
  coverLetter: string;
  company: string;
  estimatedAtsScore: number;
}): DeterministicCheckResult {
  const failures: string[] = [];
  const resume = (params.tailoredResume || '').trim();
  const letter = (params.coverLetter || '').trim();

  if (resume.length < 180) {
    failures.push('Tailored resume is unexpectedly short (< 180 chars).');
  }
  if (letter.length < 180) {
    failures.push('Cover letter / Anschreiben is unexpectedly short (< 180 chars).');
  }
  if (PLACEHOLDER_LEAK_RX.test(resume) || PLACEHOLDER_LEAK_RX.test(letter)) {
    failures.push('Unfilled template placeholder detected (e.g. [Company Name] or TBD).');
  }
  if (
    params.company &&
    params.company.length >= 3 &&
    !letter.toLowerCase().includes(params.company.toLowerCase().split(' ')[0])
  ) {
    failures.push(`Cover letter does not explicitly mention target company "${params.company}".`);
  }
  if (params.estimatedAtsScore < 50 || params.estimatedAtsScore > 100) {
    failures.push(`ATS score out of valid bounds (${params.estimatedAtsScore}).`);
  }

  return {
    passed: failures.length === 0,
    failures,
  };
}

/**
 * Combines Layer 1 deterministic checks and Layer 2 LLM-as-a-Judge rubric into a final gate verdict.
 */
export function computeFinalQualityVerdict(
  det: DeterministicCheckResult,
  judge: JudgeEvalResult | null,
  minGroundedScore: number,
): { verdict: 'PASS' | 'FAIL'; summary: string } {
  if (!det.passed) {
    return {
      verdict: 'FAIL',
      summary: `Deterministic gate failed: ${det.failures.join(' ')}`,
    };
  }
  if (!judge) {
    return {
      verdict: 'PASS',
      summary: 'Deterministic checks passed (LLM Judge disabled in config).',
    };
  }
  if (judge.verdict === 'FAIL' || judge.groundedScore < minGroundedScore || judge.fabricatedClaims.length > 0) {
    const fabNote =
      judge.fabricatedClaims.length > 0
        ? ` Fabricated claims flagged: ${judge.fabricatedClaims.join('; ')}.`
        : '';
    return {
      verdict: 'FAIL',
      summary: `LLM Judge blocked draft (grounded ${judge.groundedScore}/5 < ${minGroundedScore} or policy fail). ${judge.reason}${fabNote}`.trim(),
    };
  }
  return {
    verdict: 'PASS',
    summary: `Verified PASS (grounded ${judge.groundedScore}/5, relevance ${judge.relevanceScore}/5): ${judge.reason}`,
  };
}

function percentile(sortedNums: number[], p: number): number {
  if (sortedNums.length === 0) return 0;
  const idx = Math.min(sortedNums.length - 1, Math.max(0, Math.ceil((p / 100) * sortedNums.length) - 1));
  return Math.round(sortedNums[idx]);
}

/**
 * Aggregates continuous monitoring telemetry across all recorded AgentOps traces,
 * including per-prompt-version canary vs. active comparison.
 */
export function computeAgentOpsMetrics(
  traces: AgentOpsTraceRecord[],
  config: AgentOpsConfig,
): AgentOpsMetrics {
  let draftedRuns = 0;
  let skippedRuns = 0;
  let blockedByGateRuns = 0;
  let errorRuns = 0;
  let fallbackTriggeredCount = 0;
  let totalTokensUsed = 0;
  let totalCostUsd = 0;
  let estimatedTokensSaved = 0;
  let estimatedCostSavedUsd = 0;
  let judgedRuns = 0;
  let passedGateRuns = 0;
  const llmLatencies: number[] = [];

  const versionMap = new Map<
    string,
    {
      version: string;
      runs: number;
      passed: number;
      failed: number;
      totalLatency: number;
      totalTokens: number;
      totalGrounded: number;
      groundedSamples: number;
    }
  >();

  for (const t of traces) {
    totalTokensUsed += t.totalTokens;
    totalCostUsd += t.estimatedCostUsd;
    estimatedTokensSaved += t.estimatedSavedTokens;
    if (t.estimatedSavedTokens > 0) {
      estimatedCostSavedUsd += estimateSavedCostPerSkipUsd(config.primaryModel);
    }

    if (t.route === 'SKIP_BLOCKED' || t.route === 'SKIP_LOW_FIT') {
      skippedRuns += 1;
      continue;
    }

    if (t.finalStatus === 'ERROR' || t.finalStatus === 'RATE_LIMITED' || t.finalStatus === 'BUDGET_EXCEEDED') {
      errorRuns += 1;
      continue;
    }

    llmLatencies.push(t.totalLatencyMs);
    if (t.fallbackTriggered) fallbackTriggeredCount += 1;

    if (t.finalStatus === 'READY_TO_APPLY') {
      draftedRuns += 1;
    } else if (t.finalStatus === 'BLOCKED_BY_QUALITY_GATE') {
      blockedByGateRuns += 1;
    }

    if (t.qualityGateVerdict === 'PASS' || t.qualityGateVerdict === 'FAIL') {
      judgedRuns += 1;
      if (t.qualityGateVerdict === 'PASS') passedGateRuns += 1;
    }

    if (!versionMap.has(t.promptVersion)) {
      versionMap.set(t.promptVersion, {
        version: t.promptVersion,
        runs: 0,
        passed: 0,
        failed: 0,
        totalLatency: 0,
        totalTokens: 0,
        totalGrounded: 0,
        groundedSamples: 0,
      });
    }
    const bucket = versionMap.get(t.promptVersion)!;
    bucket.runs += 1;
    bucket.totalLatency += t.totalLatencyMs;
    bucket.totalTokens += t.totalTokens;
    if (t.qualityGateVerdict === 'PASS') bucket.passed += 1;
    if (t.qualityGateVerdict === 'FAIL') bucket.failed += 1;
    if (t.judgeEval) {
      bucket.totalGrounded += t.judgeEval.groundedScore;
      bucket.groundedSamples += 1;
    }
  }

  llmLatencies.sort((a, b) => a - b);
  const llmAttempted = draftedRuns + blockedByGateRuns;

  const promptVersionStats = Array.from(versionMap.values())
    .map((v) => ({
      version: v.version,
      runs: v.runs,
      passRatePercent: v.passed + v.failed > 0 ? Math.round((v.passed / (v.passed + v.failed)) * 100) : 100,
      avgLatencyMs: v.runs > 0 ? Math.round(v.totalLatency / v.runs) : 0,
      avgTokens: v.runs > 0 ? Math.round(v.totalTokens / v.runs) : 0,
      avgGroundedScore:
        v.groundedSamples > 0 ? Number((v.totalGrounded / v.groundedSamples).toFixed(1)) : null,
    }))
    .sort((a, b) => b.runs - a.runs);

  return {
    totalRuns: traces.length,
    draftedRuns,
    skippedRuns,
    blockedByGateRuns,
    errorRuns,
    fallbackTriggeredCount,
    fallbackRatePercent: llmAttempted > 0 ? Math.round((fallbackTriggeredCount / llmAttempted) * 100) : 0,
    qualityGatePassRatePercent: judgedRuns > 0 ? Math.round((passedGateRuns / judgedRuns) * 100) : 100,
    p50LatencyMs: percentile(llmLatencies, 50),
    p95LatencyMs: percentile(llmLatencies, 95),
    totalTokensUsed,
    totalCostUsd: Number(totalCostUsd.toFixed(5)),
    estimatedTokensSaved,
    estimatedCostSavedUsd: Number(estimatedCostSavedUsd.toFixed(5)),
    budgetUsedPercent:
      config.sessionTokenBudget > 0
        ? Math.min(100, Math.round((totalTokensUsed / config.sessionTokenBudget) * 100))
        : 0,
    promptVersionStats,
  };
}
