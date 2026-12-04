import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Play,
  Presentation,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  AgentOpsWorkflowCanvas,
  LiveWorkflowState,
} from './AgentOpsWorkflowCanvas';
import { WorkspaceDeckExportModal } from './WorkspaceDeckExportModal';
import {
  AgentOpsConfig,
  AgentOpsStatePayload,
  AgentOpsTraceRecord,
  ScoredJob,
  TailoredDocuments,
} from '../types';

interface AgentOpsViewProps {
  agentOps: AgentOpsStatePayload | null;
  liveWorkflow: LiveWorkflowState;
  scoredJobs: ScoredJob[];
  running: boolean;
  savingConfig: boolean;
  onRunBatch: (options: {
    language: 'EN' | 'DE';
    tone: 'German Formal' | 'Modern Tech' | 'Executive Concise';
    simulatePrimaryFailure: boolean;
  }) => Promise<void>;
  onSaveConfig: (config: Partial<AgentOpsConfig>, reason?: string) => Promise<void>;
  onPromoteCanary: () => Promise<void>;
  onRollback: () => Promise<void>;
  onClearTraces: () => Promise<void>;
  onUseDraftToApply: (jobId: string, docs: TailoredDocuments) => void;
}

const AVAILABLE_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen (Primary Reasoning)' },
  { id: 'gemini-3.1-flash-lite', label: 'gemini-3.1-flash-lite (Fast / Judge / Fallback)' },
];

function formatLatency(ms: number): string {
  if (!ms || ms <= 0) return '0 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function formatUsd(usd: number): string {
  if (!usd || usd <= 0) return '$0.0000';
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(3)}`;
}

function getRouteLabel(route: AgentOpsTraceRecord['route']): { text: string; tone: string } {
  switch (route) {
    case 'SKIP_BLOCKED':
      return { text: 'SKIP · BLOCKED', tone: 'text-amber-800 bg-amber-50 border-amber-200' };
    case 'SKIP_LOW_FIT':
      return { text: 'SKIP · LOW FIT', tone: 'text-slate-700 bg-slate-100 border-slate-200' };
    case 'LLM_DRAFT_FAST':
      return { text: 'LLM · FAST TIER', tone: 'text-sky-800 bg-sky-50 border-sky-200' };
    case 'LLM_DRAFT_PRIMARY':
      return { text: 'LLM · PRIMARY', tone: 'text-blue-800 bg-blue-50 border-blue-200' };
  }
}

function getStatusBadge(status: AgentOpsTraceRecord['finalStatus']): { text: string; tone: string } {
  switch (status) {
    case 'READY_TO_APPLY':
      return { text: 'READY TO APPLY', tone: 'text-emerald-800 bg-emerald-50 border-emerald-200' };
    case 'SKIPPED_PRE_LLM':
      return { text: 'SKIPPED ($0)', tone: 'text-slate-700 bg-slate-100 border-slate-200' };
    case 'BLOCKED_BY_QUALITY_GATE':
      return { text: 'GATE BLOCKED', tone: 'text-rose-800 bg-rose-50 border-rose-200' };
    case 'RATE_LIMITED':
      return { text: 'RATE LIMITED', tone: 'text-amber-800 bg-amber-50 border-amber-200' };
    case 'BUDGET_EXCEEDED':
      return { text: 'BUDGET CAP', tone: 'text-rose-800 bg-rose-50 border-rose-200' };
    case 'ERROR':
      return { text: 'GATEWAY ERROR', tone: 'text-rose-800 bg-rose-50 border-rose-200' };
  }
}

export function AgentOpsView({
  agentOps,
  liveWorkflow,
  scoredJobs,
  running,
  savingConfig,
  onRunBatch,
  onSaveConfig,
  onPromoteCanary,
  onRollback,
  onClearTraces,
  onUseDraftToApply,
}: AgentOpsViewProps) {
  const [language, setLanguage] = useState<'EN' | 'DE'>('EN');
  const [tone, setTone] = useState<'German Formal' | 'Modern Tech' | 'Executive Concise'>('Modern Tech');
  const [simulatePrimaryFailure, setSimulatePrimaryFailure] = useState(false);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [draftPreviewTab, setDraftPreviewTab] = useState<'coverLetter' | 'resume'>('coverLetter');
  const [draftConfig, setDraftConfig] = useState<AgentOpsConfig | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);

  useEffect(() => {
    if (agentOps?.config) {
      setDraftConfig(agentOps.config);
    }
  }, [agentOps?.config]);

  useEffect(() => {
    if (!agentOps || agentOps.traces.length === 0) {
      setSelectedTraceId(null);
      return;
    }
    setSelectedTraceId((prev) => {
      if (prev && agentOps.traces.some((t) => t.id === prev)) return prev;
      return agentOps.traces[0].id;
    });
  }, [agentOps]);

  const selectedTrace = useMemo(
    () => agentOps?.traces.find((t) => t.id === selectedTraceId) ?? agentOps?.traces[0] ?? null,
    [agentOps, selectedTraceId],
  );

  const hasUnsavedConfig = useMemo(() => {
    if (!agentOps || !draftConfig) return false;
    const c = agentOps.config;
    return (
      draftConfig.primaryModel !== c.primaryModel ||
      draftConfig.fallbackModel !== c.fallbackModel ||
      draftConfig.judgeModel !== c.judgeModel ||
      draftConfig.activePromptVersion !== c.activePromptVersion ||
      draftConfig.canaryPromptVersion !== c.canaryPromptVersion ||
      draftConfig.canaryTrafficPercent !== c.canaryTrafficPercent ||
      draftConfig.minFitScoreToDraft !== c.minFitScoreToDraft ||
      draftConfig.blockHardVisaOrLanguageGaps !== c.blockHardVisaOrLanguageGaps ||
      draftConfig.enableQualityGate !== c.enableQualityGate ||
      draftConfig.minJudgeGroundedScore !== c.minJudgeGroundedScore ||
      draftConfig.maxRetries !== c.maxRetries ||
      draftConfig.maxRunsPerMinute !== c.maxRunsPerMinute ||
      draftConfig.sessionTokenBudget !== c.sessionTokenBudget
    );
  }, [agentOps, draftConfig]);

  if (!agentOps || !draftConfig) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        Loading AgentOps Control Plane...
      </div>
    );
  }

  const { metrics, promptVersions, configHistory, traces } = agentOps;
  const activePromptSpec = promptVersions.find((v) => v.version === draftConfig.activePromptVersion);
  const canaryPromptSpec = promptVersions.find((v) => v.version === draftConfig.canaryPromptVersion);

  return (
    <div className="space-y-6" data-testid="agentops-studio-view">
      {/* Header & Live Batch Trigger */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700">
              <Activity className="w-3.5 h-3.5 shrink-0" />
              <span>EU / Germany Visa Job Agent · Production Control Plane</span>
            </div>
            <h2 className="text-lg font-semibold text-slate-900 mt-1">
              LLMOps &amp; AgentOps Studio
            </h2>
            <p className="text-sm text-slate-600 mt-0.5 max-w-3xl">
              Run live jobs through deterministic pre-LLM cost routing, a unified Model Gateway with
              automatic fallbacks, canary prompt rollouts, LLM-as-a-Judge quality gates, and span-level
              telemetry.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-slate-100">
          <select
            aria-label="Draft language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as 'EN' | 'DE')}
            className="text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="EN">EN Cover Letter</option>
            <option value="DE">DE Anschreiben</option>
          </select>

          <select
            aria-label="Draft tone"
            value={tone}
            onChange={(e) =>
              setTone(e.target.value as 'German Formal' | 'Modern Tech' | 'Executive Concise')
            }
            className="text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="Modern Tech">Modern Tech</option>
            <option value="German Formal">German Formal</option>
            <option value="Executive Concise">Executive Concise</option>
          </select>

          <label
            className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer select-none transition-colors ${
              simulatePrimaryFailure
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <input
              type="checkbox"
              checked={simulatePrimaryFailure}
              onChange={(e) => setSimulatePrimaryFailure(e.target.checked)}
              data-testid="agentops-chaos-toggle"
              className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
            />
            <Zap className="w-3.5 h-3.5 text-amber-600" />
            <span>Chaos Drill: Force Fallback</span>
          </label>

          <button
            type="button"
            disabled={running || scoredJobs.length === 0}
            onClick={() => void onRunBatch({ language, tone, simulatePrimaryFailure })}
            data-testid="agentops-run-batch-btn"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap"
          >
            <Play className={`w-4 h-4 ${running ? 'animate-pulse' : ''}`} />
            <span>{running ? 'Running Agent Batch…' : 'Run Live Agent Batch (4 Jobs)'}</span>
          </button>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            data-testid="agentops-export-slides-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors whitespace-nowrap"
          >
            <Presentation className="w-3.5 h-3.5 text-amber-700" />
            <span>Export to Slides / Docs</span>
          </button>

          {traces.length > 0 && (
            <button
              type="button"
              onClick={() => void onClearTraces()}
              data-testid="agentops-reset-traces-btn"
              title="Clear recorded traces"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-rose-700 bg-white border border-slate-300 hover:border-rose-300 rounded-lg transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </section>

      {/* 6-KPI Continuous Monitoring Strip */}
      <section aria-label="AgentOps Telemetry KPIs" className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total Pipeline Runs</div>
          <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {metrics.totalRuns}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {metrics.draftedRuns} ready · {metrics.skippedRuns} skipped
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Pre-LLM Cost Saved</div>
          <div className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums mt-1">
            {metrics.estimatedTokensSaved.toLocaleString()}
          </div>
          <div className="text-xs text-emerald-700 mt-1">
            tokens saved ({formatUsd(metrics.estimatedCostSavedUsd)})
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Quality Gate Pass</div>
          <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {metrics.qualityGatePassRatePercent}%
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {metrics.blockedByGateRuns} quarantined by judge
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Fallback Recovery</div>
          <div className="text-2xl font-semibold text-amber-700 font-mono tabular-nums mt-1">
            {metrics.fallbackRatePercent}%
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {metrics.fallbackTriggeredCount} auto-failover(s)
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Latency (p50 / p95)</div>
          <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-1.5">
            {formatLatency(metrics.p50LatencyMs)} / {formatLatency(metrics.p95LatencyMs)}
          </div>
          <div className="text-xs text-slate-500 mt-1">End-to-end LLM + Judge</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Token Budget</span>
            <span className="font-mono text-slate-700">{metrics.budgetUsedPercent}%</span>
          </div>
          <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {metrics.totalTokensUsed.toLocaleString()}
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2">
            <div
              className={`h-full rounded-full transition-all ${
                metrics.budgetUsedPercent > 80 ? 'bg-rose-600' : 'bg-blue-600'
              }`}
              style={{ width: `${Math.min(100, metrics.budgetUsedPercent)}%` }}
            />
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {formatUsd(metrics.totalCostUsd)} spent / {draftConfig.sessionTokenBudget.toLocaleString()} cap
          </div>
        </div>
      </section>

      {/* Live n8n-Style Execution Workflow Canvas */}
      <AgentOpsWorkflowCanvas
        workflow={liveWorkflow}
        config={agentOps.config}
        feedCount={scoredJobs.length}
      />

      {/* Main 2-Column Workspace: Left Control Plane | Right Live Trace & Span Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: Config, Prompt Lifecycle, Canary Rollout, Rollback & A/B Table */}
        <div className="xl:col-span-5 space-y-5">
          {/* Prompt Lifecycle & Rollout Strategy */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Prompt Lifecycle, Canary &amp; Rollback
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Versioned prompts with traffic splitting, promotion, and instant rollback.
                </p>
              </div>
              <button
                type="button"
                disabled={configHistory.length === 0 || savingConfig}
                onClick={() => void onRollback()}
                data-testid="agentops-rollback-btn"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Rollback ({configHistory.length})</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Active Stable Prompt
                </label>
                <select
                  value={draftConfig.activePromptVersion}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, activePromptVersion: e.target.value })
                  }
                  className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-800"
                >
                  {promptVersions.map((v) => (
                    <option key={v.version} value={v.version}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Canary Candidate Prompt
                </label>
                <select
                  value={draftConfig.canaryPromptVersion}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, canaryPromptVersion: e.target.value })
                  }
                  className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-800"
                >
                  {promptVersions.map((v) => (
                    <option key={v.version} value={v.version}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium text-slate-700">Canary Traffic Split</span>
                <span className="font-mono font-semibold text-blue-700">
                  {100 - draftConfig.canaryTrafficPercent}% Active / {draftConfig.canaryTrafficPercent}% Canary
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={draftConfig.canaryTrafficPercent}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, canaryTrafficPercent: Number(e.target.value) })
                }
                className="w-full accent-blue-700"
              />
            </div>

            {activePromptSpec && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">
                    Active: {activePromptSpec.version}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {canaryPromptSpec && canaryPromptSpec.version !== activePromptSpec.version
                      ? `Canary: ${canaryPromptSpec.version}`
                      : 'Single-lane'}
                  </span>
                </div>
                <p className="text-slate-600 leading-relaxed">{activePromptSpec.changelog}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={savingConfig || !hasUnsavedConfig}
                onClick={() => void onSaveConfig(draftConfig, 'Updated prompt/gateway/routing policy')}
                data-testid="agentops-save-config-btn"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-lg transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingConfig ? 'Saving…' : 'Save Policy'}</span>
              </button>

              <button
                type="button"
                disabled={
                  savingConfig ||
                  draftConfig.canaryPromptVersion === draftConfig.activePromptVersion
                }
                onClick={() => void onPromoteCanary()}
                data-testid="agentops-promote-canary-btn"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-45 rounded-lg transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Promote Canary to 100%</span>
              </button>
            </div>

            {configHistory.length > 0 && (
              <div className="text-[11px] text-slate-500 border-t border-slate-100 pt-2">
                Last snapshot: <span className="text-slate-700 font-medium">{configHistory[0].reason}</span> (
                {new Date(configHistory[0].savedAt).toLocaleTimeString()})
              </div>
            )}
          </section>

          {/* Model Gateway, Cost Router & Capacity Guards */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Model Gateway, Routing &amp; Capacity Guards
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Primary Model
                </label>
                <select
                  value={draftConfig.primaryModel}
                  onChange={(e) => setDraftConfig({ ...draftConfig, primaryModel: e.target.value })}
                  className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-800"
                >
                  {AVAILABLE_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Fallback Model
                </label>
                <select
                  value={draftConfig.fallbackModel}
                  onChange={(e) => setDraftConfig({ ...draftConfig, fallbackModel: e.target.value })}
                  className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-800"
                >
                  {AVAILABLE_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Min Fit Score (%)
                </label>
                <input
                  type="number"
                  min={40}
                  max={98}
                  value={draftConfig.minFitScoreToDraft}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, minFitScoreToDraft: Number(e.target.value) })
                  }
                  className="w-full text-xs font-mono border border-slate-300 rounded-lg px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Rate Limit / min
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={draftConfig.maxRunsPerMinute}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, maxRunsPerMinute: Number(e.target.value) })
                  }
                  className="w-full text-xs font-mono border border-slate-300 rounded-lg px-2.5 py-2"
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Token Budget
                </label>
                <input
                  type="number"
                  min={5000}
                  step={10000}
                  value={draftConfig.sessionTokenBudget}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, sessionTokenBudget: Number(e.target.value) })
                  }
                  className="w-full text-xs font-mono border border-slate-300 rounded-lg px-2.5 py-2"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center justify-between gap-3 text-xs text-slate-700 cursor-pointer">
                <span>Block local-only visa &amp; German B2+ gaps pre-LLM ($0 filter)</span>
                <input
                  type="checkbox"
                  checked={draftConfig.blockHardVisaOrLanguageGaps}
                  onChange={(e) =>
                    setDraftConfig({
                      ...draftConfig,
                      blockHardVisaOrLanguageGaps: e.target.checked,
                    })
                  }
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
              </label>

              <label className="flex items-center justify-between gap-3 text-xs text-slate-700 cursor-pointer">
                <span>Enforce LLM-as-a-Judge Quality Gate (min {draftConfig.minJudgeGroundedScore}/5 grounding)</span>
                <input
                  type="checkbox"
                  checked={draftConfig.enableQualityGate}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, enableQualityGate: e.target.checked })
                  }
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
              </label>
            </div>
          </section>

          {/* Prompt Version A/B Telemetry Comparison */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Prompt Version A/B Evaluation
            </h3>
            {metrics.promptVersionStats.length === 0 ? (
              <p className="text-xs text-slate-500">
                Run a live agent batch to compare Active vs. Canary prompt pass rates, grounding scores, and latency.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-2 font-medium">Prompt</th>
                      <th className="py-2 px-2 font-medium text-right">Runs</th>
                      <th className="py-2 px-2 font-medium text-right">Pass %</th>
                      <th className="py-2 px-2 font-medium text-right">Grounded</th>
                      <th className="py-2 pl-2 font-medium text-right">Avg Lat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {metrics.promptVersionStats.map((row) => (
                      <tr key={row.version}>
                        <td className="py-2 pr-2 font-sans font-medium text-slate-800">
                          {row.version}
                        </td>
                        <td className="py-2 px-2 text-right text-slate-700">{row.runs}</td>
                        <td className="py-2 px-2 text-right text-emerald-700 font-semibold">
                          {row.passRatePercent}%
                        </td>
                        <td className="py-2 px-2 text-right text-slate-700">
                          {row.avgGroundedScore !== null ? `${row.avgGroundedScore}/5` : '—'}
                        </td>
                        <td className="py-2 pl-2 text-right text-slate-600">
                          {formatLatency(row.avgLatencyMs)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Live Execution Traces & Span Waterfall Inspector */}
        <div className="xl:col-span-7 space-y-5">
          {/* Trace Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Live Execution Traces ({traces.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click any trace to inspect its span waterfall, quality gate scores, and tailored documents.
                </p>
              </div>
            </div>

            {traces.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <Activity className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-medium text-slate-700">
                  No AgentOps traces recorded yet
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Click <strong>Run Live Agent Batch (4 Jobs)</strong> above to run a mixed batch of
                  real jobs from your feed through pre-LLM filtering, the Gemini Model Gateway, and
                  the LLM-as-a-Judge Quality Gate.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">Job &amp; Company</th>
                      <th className="py-2.5 px-2 font-medium">Route</th>
                      <th className="py-2.5 px-2 font-medium">Model / Prompt</th>
                      <th className="py-2.5 px-2 font-medium">Status</th>
                      <th className="py-2.5 px-3 font-medium text-right">Tokens / Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {traces.map((trace) => {
                      const active = selectedTrace?.id === trace.id;
                      const routeStyle = getRouteLabel(trace.route);
                      const statusStyle = getStatusBadge(trace.finalStatus);
                      return (
                        <tr
                          key={trace.id}
                          onClick={() => setSelectedTraceId(trace.id)}
                          data-testid={`agentops-trace-row-${trace.id}`}
                          className={`cursor-pointer transition-colors ${
                            active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-2.5 px-3 max-w-[165px]">
                            <div className="font-semibold text-slate-900 truncate">
                              {trace.company}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {trace.jobTitle} · <span className="font-mono">{trace.matchScore}%</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap">
                            <span
                              className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-semibold ${routeStyle.tone}`}
                            >
                              {routeStyle.text}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap">
                            <div className="font-mono text-[11px] text-slate-800">
                              {trace.actualModelUsed ?? 'No LLM call'}
                            </div>
                            <div className="text-[10px] text-slate-500 flex items-center gap-1">
                              <span>{trace.promptVersion}</span>
                              {trace.promptLane === 'canary' && (
                                <span className="text-blue-700 font-semibold">(canary)</span>
                              )}
                              {trace.fallbackTriggered && (
                                <span className="text-amber-700 font-semibold">· fallback</span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap">
                            <span
                              className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-semibold ${statusStyle.tone}`}
                            >
                              {statusStyle.text}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                            <div className="text-[11px] text-slate-800">
                              {trace.totalTokens > 0
                                ? `${trace.totalTokens.toLocaleString()} tok`
                                : `-${trace.estimatedSavedTokens.toLocaleString()} saved`}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {formatLatency(trace.totalLatencyMs)}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Deep Trace Inspector: Span Waterfall + Judge Rubric + Tailored Draft */}
          {selectedTrace && (
            <section
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-5"
              data-testid="agentops-trace-inspector"
            >
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[11px] text-slate-400">{selectedTrace.id}</span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${getStatusBadge(selectedTrace.finalStatus).tone}`}
                    >
                      {getStatusBadge(selectedTrace.finalStatus).text}
                    </span>
                    {selectedTrace.fallbackTriggered && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold bg-amber-50 border-amber-200 text-amber-800">
                        <AlertTriangle className="w-3 h-3" />
                        Auto-Fallback Triggered
                      </span>
                    )}
                  </div>
                  <h4 className="text-base font-semibold text-slate-900 mt-1">
                    {selectedTrace.jobTitle} — {selectedTrace.company}
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">{selectedTrace.routeReason}</p>
                </div>

                {selectedTrace.tailoredDocs && selectedTrace.finalStatus === 'READY_TO_APPLY' && (
                  <button
                    type="button"
                    onClick={() =>
                      onUseDraftToApply(selectedTrace.jobId, selectedTrace.tailoredDocs!)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Review &amp; Apply</span>
                  </button>
                )}
              </div>

              {/* Span Waterfall */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-500" />
                    Execution Span Waterfall
                  </span>
                  <span className="font-mono text-slate-500">
                    Total: {formatLatency(selectedTrace.totalLatencyMs)} ·{' '}
                    {selectedTrace.totalTokens.toLocaleString()} tok ({formatUsd(selectedTrace.estimatedCostUsd)})
                  </span>
                </div>

                <div className="space-y-2">
                  {selectedTrace.spans.map((span, idx) => {
                    const pct =
                      selectedTrace.totalLatencyMs > 0
                        ? Math.max(4, Math.min(100, Math.round((span.latencyMs / selectedTrace.totalLatencyMs) * 100)))
                        : 100;
                    const barColor =
                      span.status === 'ok'
                        ? 'bg-emerald-500'
                        : span.status === 'fallback'
                          ? 'bg-amber-500'
                          : span.status === 'skipped'
                            ? 'bg-slate-400'
                            : 'bg-rose-500';

                    return (
                      <div
                        key={`${span.name}-${idx}`}
                        className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/60 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${barColor}`} />
                            <span className="font-mono font-semibold text-slate-900 truncate">
                              {span.name}
                            </span>
                            {span.model && (
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                                {span.model}
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-slate-600 shrink-0">
                            {span.tokens ? `${span.tokens.toLocaleString()} tok · ` : ''}
                            {formatLatency(span.latencyMs)}
                          </div>
                        </div>
                        <div className="w-full h-1.5 bg-slate-200/70 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                        </div>
                        <p className="text-[11px] text-slate-600">{span.detail}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Quality Gate Evaluation Breakdown */}
              <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/50 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    {selectedTrace.qualityGateVerdict === 'PASS' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : selectedTrace.qualityGateVerdict === 'FAIL' ? (
                      <ShieldAlert className="w-4 h-4 text-rose-600" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-slate-400" />
                    )}
                    Quality Gate Verdict: {selectedTrace.qualityGateVerdict}
                  </span>
                  {selectedTrace.judgeEval && (
                    <div className="flex items-center gap-3 text-[11px] font-mono text-slate-700">
                      <span>Grounded: {selectedTrace.judgeEval.groundedScore}/5</span>
                      <span>Relevance: {selectedTrace.judgeEval.relevanceScore}/5</span>
                      <span>Tone: {selectedTrace.judgeEval.toneScore}/5</span>
                    </div>
                  )}
                </div>
                <p className="text-xs text-slate-700">{selectedTrace.qualityGateSummary}</p>
                {selectedTrace.judgeEval && selectedTrace.judgeEval.fabricatedClaims.length > 0 && (
                  <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-md p-2">
                    <strong>Flagged Claims:</strong> {selectedTrace.judgeEval.fabricatedClaims.join('; ')}
                  </div>
                )}
              </div>

              {/* Tailored Document Output Preview */}
              {selectedTrace.tailoredDocs && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="bg-slate-50 border-b border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDraftPreviewTab('coverLetter')}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                          draftPreviewTab === 'coverLetter'
                            ? 'bg-white text-blue-800 shadow-xs border border-slate-200'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Cover Letter ({selectedTrace.tailoredDocs.language})
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftPreviewTab('resume')}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                          draftPreviewTab === 'resume'
                            ? 'bg-white text-blue-800 shadow-xs border border-slate-200'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Tailored CV (ATS {selectedTrace.tailoredDocs.estimatedAtsScore}%)
                      </button>
                    </div>
                    <span className="text-[11px] text-slate-500">
                      Prompt {selectedTrace.promptVersion}
                    </span>
                  </div>
                  <pre className="p-4 text-xs text-slate-700 whitespace-pre-wrap font-sans max-h-60 overflow-y-auto leading-relaxed bg-white">
                    {draftPreviewTab === 'coverLetter'
                      ? selectedTrace.tailoredDocs.coverLetter
                      : selectedTrace.tailoredDocs.tailoredResume}
                  </pre>
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      <WorkspaceDeckExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
      />
    </div>
  );
}
