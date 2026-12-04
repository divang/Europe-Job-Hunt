import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkCapacityAndBudget,
  computeAgentOpsMetrics,
  computeFinalQualityVerdict,
  DEFAULT_AGENT_OPS_CONFIG,
  evaluateJobRoutingDecision,
  runDeterministicQualityChecks,
  selectPromptVersionForRun,
} from './agentOps';
import { INITIAL_STATE } from '../data/seedData';
import { scoreAndSortJobs } from './matching';
import { AgentOpsTraceRecord } from '../types';

test('evaluateJobRoutingDecision skips local-restricted & low-fit jobs pre-LLM ($0 spent) and routes eligible roles', () => {
  const scored = scoreAndSortJobs(INITIAL_STATE.jobs, INITIAL_STATE.profile);
  const sponsoredHighFit = scored.find((j) => j.visaAudit?.status === 'verified-sponsored');
  const localRestricted = scored.find((j) => j.visaAudit?.status === 'restricted-local');

  assert.ok(sponsoredHighFit, 'expected verified-sponsored seed job');
  assert.ok(localRestricted, 'expected restricted-local seed job');

  const highDecision = evaluateJobRoutingDecision(
    sponsoredHighFit,
    INITIAL_STATE.profile,
    DEFAULT_AGENT_OPS_CONFIG,
  );
  assert.equal(highDecision.route, 'LLM_DRAFT_PRIMARY');
  assert.equal(highDecision.selectedModel, DEFAULT_AGENT_OPS_CONFIG.primaryModel);
  assert.equal(highDecision.estimatedSavedTokens, 0);

  const blockedDecision = evaluateJobRoutingDecision(
    localRestricted,
    INITIAL_STATE.profile,
    DEFAULT_AGENT_OPS_CONFIG,
  );
  assert.equal(blockedDecision.route, 'SKIP_BLOCKED');
  assert.equal(blockedDecision.selectedModel, null);
  assert.ok(blockedDecision.estimatedSavedTokens > 0);

  const lowFitJob = {
    ...sponsoredHighFit,
    match: { ...sponsoredHighFit.match, overallScore: 52 },
  };
  const lowDecision = evaluateJobRoutingDecision(
    lowFitJob,
    INITIAL_STATE.profile,
    DEFAULT_AGENT_OPS_CONFIG,
  );
  assert.equal(lowDecision.route, 'SKIP_LOW_FIT');
  assert.equal(lowDecision.selectedModel, null);
});

test('selectPromptVersionForRun enforces 0%, 100%, and deterministic canary traffic splits', () => {
  const zeroCanary = selectPromptVersionForRun(
    { ...DEFAULT_AGENT_OPS_CONFIG, canaryTrafficPercent: 0 },
    'job-1',
  );
  assert.equal(zeroCanary.lane, 'active');
  assert.equal(zeroCanary.version, DEFAULT_AGENT_OPS_CONFIG.activePromptVersion);

  const fullCanary = selectPromptVersionForRun(
    { ...DEFAULT_AGENT_OPS_CONFIG, canaryTrafficPercent: 100 },
    'job-1',
  );
  assert.equal(fullCanary.lane, 'canary');
  assert.equal(fullCanary.version, DEFAULT_AGENT_OPS_CONFIG.canaryPromptVersion);

  // Deterministic across repeated calls
  const a = selectPromptVersionForRun({ ...DEFAULT_AGENT_OPS_CONFIG, canaryTrafficPercent: 50 }, 'job-abc-42');
  const b = selectPromptVersionForRun({ ...DEFAULT_AGENT_OPS_CONFIG, canaryTrafficPercent: 50 }, 'job-abc-42');
  assert.deepEqual(a, b);
});

test('checkCapacityAndBudget blocks sliding-window rate bursts and exhausted token budgets', () => {
  const now = 1_700_000_000_000;
  const ok = checkCapacityAndBudget({
    recentRunTimestampsMs: [now - 10_000, now - 5_000],
    nowMs: now,
    sessionTokensUsed: 5_000,
    config: DEFAULT_AGENT_OPS_CONFIG,
  });
  assert.equal(ok.allowed, true);

  const rateLimited = checkCapacityAndBudget({
    recentRunTimestampsMs: Array.from({ length: 12 }, (_, i) => now - i * 1000),
    nowMs: now,
    sessionTokensUsed: 5_000,
    config: DEFAULT_AGENT_OPS_CONFIG,
  });
  assert.equal(rateLimited.allowed, false);
  assert.equal(rateLimited.code, 'RATE_LIMITED');

  const budgetExceeded = checkCapacityAndBudget({
    recentRunTimestampsMs: [],
    nowMs: now,
    sessionTokensUsed: DEFAULT_AGENT_OPS_CONFIG.sessionTokenBudget,
    config: DEFAULT_AGENT_OPS_CONFIG,
  });
  assert.equal(budgetExceeded.allowed, false);
  assert.equal(budgetExceeded.code, 'BUDGET_EXCEEDED');
});

test('deterministic + LLM Judge quality gate catches placeholder leaks and fabricated claims', () => {
  const badPlaceholder = runDeterministicQualityChecks({
    tailoredResume: 'A'.repeat(220),
    coverLetter: 'Dear [Company Name], I am excited to apply for this engineering role in Berlin. '.repeat(4),
    company: 'n8n GmbH',
    estimatedAtsScore: 88,
  });
  assert.equal(badPlaceholder.passed, false);
  assert.ok(badPlaceholder.failures.some((f) => /placeholder/i.test(f)));

  const goodDet = runDeterministicQualityChecks({
    tailoredResume: 'Senior Distributed Systems Engineer with Java, Kafka, Kubernetes, and AWS production experience across global platforms. '.repeat(3),
    coverLetter: 'Dear n8n GmbH Engineering Team, I am eager to bring my distributed systems and agentic platform architecture background to Berlin under the EU Blue Card track. '.repeat(2),
    company: 'n8n GmbH',
    estimatedAtsScore: 91,
  });
  assert.equal(goodDet.passed, true);

  const fabricatedVerdict = computeFinalQualityVerdict(
    goodDet,
    {
      verdict: 'FAIL',
      groundedScore: 2,
      relevanceScore: 4,
      toneScore: 4,
      fabricatedClaims: ['Claimed 5 years of Solidity experience not in Master Resume'],
      reason: 'Hallucinated skill detected.',
    },
    4,
  );
  assert.equal(fabricatedVerdict.verdict, 'FAIL');

  const passVerdict = computeFinalQualityVerdict(
    goodDet,
    {
      verdict: 'PASS',
      groundedScore: 5,
      relevanceScore: 5,
      toneScore: 5,
      fabricatedClaims: [],
      reason: 'All claims grounded in Master Resume.',
    },
    4,
  );
  assert.equal(passVerdict.verdict, 'PASS');
});

test('computeAgentOpsMetrics calculates latency percentiles, cost saved, fallback rate, and prompt A/B stats', () => {
  const traces: AgentOpsTraceRecord[] = [
    {
      id: 't1',
      timestamp: '2026-12-04T10:00:00.000Z',
      jobId: 'j1',
      jobTitle: 'Staff Platform Engineer',
      company: 'n8n GmbH',
      location: 'Berlin, Germany',
      matchScore: 96,
      route: 'LLM_DRAFT_PRIMARY',
      routeReason: 'High fit',
      promptVersion: 'v1.1-german-din5008',
      promptLane: 'active',
      requestedModel: 'gemini-4-hydrogen',
      actualModelUsed: 'gemini-4-hydrogen',
      fallbackTriggered: false,
      qualityGateVerdict: 'PASS',
      qualityGateSummary: 'Verified PASS',
      finalStatus: 'READY_TO_APPLY',
      totalLatencyMs: 2400,
      inputTokens: 1200,
      outputTokens: 700,
      totalTokens: 1900,
      estimatedCostUsd: 0.0012,
      estimatedSavedTokens: 0,
      spans: [],
    },
    {
      id: 't2',
      timestamp: '2026-12-04T10:01:00.000Z',
      jobId: 'j2',
      jobTitle: 'Senior SRE',
      company: 'N26 Bank SE',
      location: 'Berlin, Germany',
      matchScore: 92,
      route: 'LLM_DRAFT_PRIMARY',
      routeReason: 'High fit',
      promptVersion: 'v2.0-evidence-grounded',
      promptLane: 'canary',
      requestedModel: 'gemini-4-hydrogen',
      actualModelUsed: 'gemini-3.1-flash-lite',
      fallbackTriggered: true,
      fallbackReason: 'Simulated primary outage',
      qualityGateVerdict: 'FAIL',
      qualityGateSummary: 'Blocked',
      finalStatus: 'BLOCKED_BY_QUALITY_GATE',
      totalLatencyMs: 3600,
      inputTokens: 1100,
      outputTokens: 600,
      totalTokens: 1700,
      estimatedCostUsd: 0.0003,
      estimatedSavedTokens: 0,
      spans: [],
    },
    {
      id: 't3',
      timestamp: '2026-12-04T10:02:00.000Z',
      jobId: 'j3',
      jobTitle: 'Senior Backend Engineer',
      company: 'Grafana Labs',
      location: 'Remote, Germany',
      matchScore: 34,
      route: 'SKIP_BLOCKED',
      routeReason: 'Local residency restriction',
      promptVersion: 'v1.1-german-din5008',
      promptLane: 'active',
      requestedModel: null,
      actualModelUsed: null,
      fallbackTriggered: false,
      qualityGateVerdict: 'SKIPPED',
      qualityGateSummary: 'Skipped pre-LLM',
      finalStatus: 'SKIPPED_PRE_LLM',
      totalLatencyMs: 2,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
      estimatedSavedTokens: 2200,
      spans: [],
    },
  ];

  const m = computeAgentOpsMetrics(traces, DEFAULT_AGENT_OPS_CONFIG);
  assert.equal(m.totalRuns, 3);
  assert.equal(m.draftedRuns, 1);
  assert.equal(m.blockedByGateRuns, 1);
  assert.equal(m.skippedRuns, 1);
  assert.equal(m.fallbackTriggeredCount, 1);
  assert.equal(m.fallbackRatePercent, 50);
  assert.equal(m.qualityGatePassRatePercent, 50);
  assert.equal(m.p50LatencyMs, 2400);
  assert.equal(m.p95LatencyMs, 3600);
  assert.equal(m.estimatedTokensSaved, 2200);
  assert.equal(m.promptVersionStats.length, 2);
});
