import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  FastForward,
  GitBranch,
  Layers,
  Loader2,
  ShieldCheck,
  Terminal,
  Zap,
} from 'lucide-react';
import {
  AgentOpsConfig,
  AgentOpsLiveLogItem,
  AgentOpsNodeId,
  AgentOpsStreamEvent,
  AgentOpsTraceRecord,
} from '../types';

export interface WorkflowNodeRuntime {
  status: 'idle' | 'running' | 'ok' | 'fallback' | 'skipped' | 'error';
  items: number;
  totalLatencyMs: number;
  totalTokens: number;
  savedTokens: number;
  activeCompany?: string;
  activeModel?: string;
  startedAtMs?: number;
  lastDetail: string;
}

export interface LiveWorkflowState {
  status: 'idle' | 'running' | 'done' | 'error';
  batchId: string | null;
  startedAtMs: number | null;
  totalJobs: number;
  completedJobs: number;
  totalLatencyMs: number;
  totalTokens: number;
  totalSavedTokens: number;
  nodes: Record<AgentOpsNodeId, WorkflowNodeRuntime>;
  logs: AgentOpsLiveLogItem[];
}

const NODE_IDS: AgentOpsNodeId[] = ['load', 'router', 'gateway', 'judge', 'skip', 'commit'];

function emptyNode(defaultDetail: string): WorkflowNodeRuntime {
  return {
    status: 'idle',
    items: 0,
    totalLatencyMs: 0,
    totalTokens: 0,
    savedTokens: 0,
    lastDetail: defaultDetail,
  };
}

export function createInitialLiveWorkflowState(): LiveWorkflowState {
  return {
    status: 'idle',
    batchId: null,
    startedAtMs: null,
    totalJobs: 0,
    completedJobs: 0,
    totalLatencyMs: 0,
    totalTokens: 0,
    totalSavedTokens: 0,
    nodes: {
      load: emptyNode('Loads active policy, canary %, and mixed job batch'),
      router: emptyNode('Blocks visa/German gaps & low-fit roles at $0'),
      gateway: emptyNode('Drafts CV + Cover Letter via Primary / Fallback'),
      judge: emptyNode('Deterministic rules + LLM-as-a-Judge grounding check'),
      skip: emptyNode('Logs skipped roles with $0 & 0 tokens spent'),
      commit: emptyNode('Commits telemetry & queues verified drafts'),
    },
    logs: [],
  };
}

/**
 * Hydrates the n8n-style workflow canvas from the most recent persisted traces (up to 4)
 * so the canvas displays meaningful numbers immediately on load before clicking Run.
 */
export function hydrateWorkflowFromTraces(traces: AgentOpsTraceRecord[]): LiveWorkflowState {
  const base = createInitialLiveWorkflowState();
  if (!traces || traces.length === 0) return base;

  const recent = traces.slice(0, Math.min(4, traces.length));
  base.status = 'done';
  base.totalJobs = recent.length;
  base.completedJobs = recent.length;

  let totalLatency = 0;
  let totalTokens = 0;
  let totalSaved = 0;

  base.nodes.load = {
    status: 'ok',
    items: recent.length,
    totalLatencyMs: 14,
    totalTokens: 0,
    savedTokens: 0,
    lastDetail: `Loaded ${recent.length} jobs from live feed`,
  };

  for (const t of recent) {
    totalLatency += t.totalLatencyMs;
    totalTokens += t.totalTokens;
    totalSaved += t.estimatedSavedTokens;

    base.nodes.router.items += 1;
    base.nodes.router.status = 'ok';
    base.nodes.router.totalLatencyMs += 1;

    if (t.route === 'SKIP_BLOCKED' || t.route === 'SKIP_LOW_FIT') {
      base.nodes.skip.items += 1;
      base.nodes.skip.status = 'skipped';
      base.nodes.skip.totalLatencyMs += 1;
      base.nodes.skip.savedTokens += t.estimatedSavedTokens;
      base.nodes.skip.lastDetail = `Saved ${base.nodes.skip.savedTokens.toLocaleString()} tokens ($0)`;
    } else {
      const gwSpans = t.spans.filter((s) => s.stage === 'gateway');
      const judgeSpans = t.spans.filter((s) => s.stage === 'judge');
      const gwLat = gwSpans.reduce((s, x) => s + x.latencyMs, 0);
      const gwTok = gwSpans.reduce((s, x) => s + (x.tokens ?? 0), 0);
      const jLat = judgeSpans.reduce((s, x) => s + x.latencyMs, 0);
      const jTok = judgeSpans.reduce((s, x) => s + (x.tokens ?? 0), 0);

      base.nodes.gateway.items += 1;
      base.nodes.gateway.totalLatencyMs += gwLat || t.totalLatencyMs;
      base.nodes.gateway.totalTokens += gwTok || t.totalTokens;
      base.nodes.gateway.activeModel = t.actualModelUsed ?? undefined;
      base.nodes.gateway.status =
        t.finalStatus === 'ERROR'
          ? 'error'
          : t.fallbackTriggered || base.nodes.gateway.status === 'fallback'
            ? 'fallback'
            : 'ok';
      base.nodes.gateway.lastDetail = t.fallbackTriggered
        ? `Recovered via ${t.actualModelUsed}`
        : `Drafted via ${t.actualModelUsed ?? 'Gateway'}`;

      if (t.qualityGateVerdict !== 'SKIPPED') {
        base.nodes.judge.items += 1;
        base.nodes.judge.totalLatencyMs += jLat;
        base.nodes.judge.totalTokens += jTok;
        base.nodes.judge.status =
          t.qualityGateVerdict === 'FAIL' || base.nodes.judge.status === 'error' ? 'error' : 'ok';
        base.nodes.judge.lastDetail = `${base.nodes.judge.items} draft(s) evaluated`;
      }
    }

    base.nodes.commit.items += 1;
    base.nodes.commit.status = 'ok';
    base.nodes.commit.totalLatencyMs += 1;
    base.nodes.commit.lastDetail = `Logged ${base.nodes.commit.items} trace(s)`;
  }

  base.nodes.router.lastDetail = `Routed ${base.nodes.gateway.items} to LLM · ${base.nodes.skip.items} skipped ($0)`;
  base.totalLatencyMs = totalLatency;
  base.totalTokens = totalTokens;
  base.totalSavedTokens = totalSaved;

  base.logs = recent.map((t, idx) => ({
    id: `hist-${t.id}-${idx}`,
    nodeId: t.route === 'SKIP_BLOCKED' || t.route === 'SKIP_LOW_FIT' ? 'skip' : 'commit',
    nodeLabel:
      t.route === 'SKIP_BLOCKED' || t.route === 'SKIP_LOW_FIT'
        ? 'Skip Pre-LLM ($0)'
        : 'Draft + Quality Gate',
    jobId: t.jobId,
    company: t.company,
    status:
      t.finalStatus === 'SKIPPED_PRE_LLM'
        ? 'skipped'
        : t.fallbackTriggered
          ? 'fallback'
          : t.finalStatus === 'READY_TO_APPLY'
            ? 'ok'
            : 'error',
    latencyMs: t.totalLatencyMs,
    tokens: t.totalTokens,
    savedTokens: t.estimatedSavedTokens,
    model: t.actualModelUsed ?? undefined,
    detail: t.route === 'SKIP_BLOCKED' || t.route === 'SKIP_LOW_FIT' ? t.routeReason : t.qualityGateSummary,
    timestamp: t.timestamp,
  }));

  return base;
}

export function applyStreamEventToWorkflow(
  prev: LiveWorkflowState,
  event: AgentOpsStreamEvent,
): LiveWorkflowState {
  if (event.type === 'batch_start') {
    const fresh = createInitialLiveWorkflowState();
    return {
      ...fresh,
      status: 'running',
      batchId: event.batchId,
      startedAtMs: Date.now(),
      totalJobs: event.totalJobs,
    };
  }

  if (event.type === 'node_start') {
    const prevNode = prev.nodes[event.nodeId];
    const logItem: AgentOpsLiveLogItem = {
      id: `log-start-${event.nodeId}-${event.jobId ?? 'batch'}-${prev.logs.length}`,
      nodeId: event.nodeId,
      nodeLabel: event.nodeLabel,
      jobId: event.jobId,
      company: event.company,
      status: 'running',
      latencyMs: 0,
      tokens: 0,
      model: event.model,
      detail: event.detail,
      timestamp: event.timestamp,
    };
    return {
      ...prev,
      status: 'running',
      nodes: {
        ...prev.nodes,
        [event.nodeId]: {
          ...prevNode,
          status: 'running',
          activeCompany: event.company,
          activeModel: event.model ?? prevNode.activeModel,
          startedAtMs: Date.now(),
          lastDetail: event.detail,
        },
      },
      logs: [logItem, ...prev.logs].slice(0, 40),
    };
  }

  if (event.type === 'node_done') {
    const prevNode = prev.nodes[event.nodeId];
    const nextStatus =
      event.status === 'error'
        ? 'error'
        : event.status === 'fallback' || prevNode.status === 'fallback'
          ? 'fallback'
          : event.status;

    const nextItems =
      event.nodeId === 'load' ? Math.max(prev.totalJobs, 1) : prevNode.items + 1;

    // Update matching running log entry if present, otherwise prepend
    let updatedExisting = false;
    const nextLogs = prev.logs.map((item) => {
      if (
        !updatedExisting &&
        item.status === 'running' &&
        item.nodeId === event.nodeId &&
        item.jobId === event.jobId
      ) {
        updatedExisting = true;
        return {
          ...item,
          status: event.status,
          latencyMs: event.latencyMs,
          tokens: event.tokens,
          savedTokens: event.savedTokens,
          model: event.model ?? item.model,
          detail: event.detail,
          timestamp: event.timestamp,
        };
      }
      return item;
    });

    if (!updatedExisting) {
      nextLogs.unshift({
        id: `log-done-${event.nodeId}-${event.jobId ?? 'batch'}-${prev.logs.length}`,
        nodeId: event.nodeId,
        nodeLabel: event.nodeLabel,
        jobId: event.jobId,
        company: event.company,
        status: event.status,
        latencyMs: event.latencyMs,
        tokens: event.tokens,
        savedTokens: event.savedTokens,
        model: event.model,
        detail: event.detail,
        timestamp: event.timestamp,
      });
    }

    return {
      ...prev,
      totalTokens: prev.totalTokens + event.tokens,
      totalSavedTokens:
        event.nodeId === 'skip'
          ? prev.totalSavedTokens + (event.savedTokens ?? 0)
          : prev.totalSavedTokens,
      nodes: {
        ...prev.nodes,
        [event.nodeId]: {
          ...prevNode,
          status: nextStatus,
          items: nextItems,
          totalLatencyMs: prevNode.totalLatencyMs + event.latencyMs,
          totalTokens: prevNode.totalTokens + event.tokens,
          savedTokens: prevNode.savedTokens + (event.savedTokens ?? 0),
          activeCompany: undefined,
          activeModel: event.model ?? prevNode.activeModel,
          startedAtMs: undefined,
          lastDetail: event.detail,
        },
      },
      logs: nextLogs.slice(0, 40),
    };
  }

  if (event.type === 'trace_done') {
    return {
      ...prev,
      completedJobs: prev.completedJobs + 1,
    };
  }

  if (event.type === 'batch_done') {
    const finalizedNodes = { ...prev.nodes };
    for (const id of NODE_IDS) {
      if (finalizedNodes[id].status === 'running') {
        finalizedNodes[id] = { ...finalizedNodes[id], status: 'ok', startedAtMs: undefined };
      }
    }
    return {
      ...prev,
      status: 'done',
      totalLatencyMs: event.totalLatencyMs,
      totalTokens: event.totalTokens,
      totalSavedTokens: event.totalSavedTokens,
      nodes: finalizedNodes,
    };
  }

  if (event.type === 'error') {
    return {
      ...prev,
      status: 'error',
    };
  }

  return prev;
}

function formatDuration(ms: number): string {
  if (!ms || ms <= 0) return '0 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

interface AgentOpsWorkflowCanvasProps {
  workflow: LiveWorkflowState;
  config: AgentOpsConfig;
  feedCount: number;
}

interface NodeMeta {
  id: AgentOpsNodeId;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function AgentOpsWorkflowCanvas({
  workflow,
  config,
  feedCount,
}: AgentOpsWorkflowCanvasProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedNodeFilter, setSelectedNodeFilter] = useState<AgentOpsNodeId | 'all'>('all');

  // 100ms live stopwatch tick while any node or batch is actively running
  useEffect(() => {
    if (workflow.status !== 'running') return;
    const timer = setInterval(() => setNowMs(Date.now()), 100);
    return () => clearInterval(timer);
  }, [workflow.status]);

  const nodesMeta: NodeMeta[] = useMemo(
    () => [
      {
        id: 'load',
        title: 'Load Config & Jobs',
        subtitle: `${config.activePromptVersion} · ${config.canaryTrafficPercent}%`,
        icon: GitBranch,
        x: 12,
        y: 96,
        w: 162,
        h: 82,
      },
      {
        id: 'router',
        title: 'Route by Job Fit',
        subtitle: `≥${config.minFitScoreToDraft}% fit · Visa/DE`,
        icon: Layers,
        x: 214,
        y: 96,
        w: 160,
        h: 82,
      },
      {
        id: 'gateway',
        title: 'Model Gateway',
        subtitle: `${config.primaryModel} → fb`,
        icon: Cpu,
        x: 426,
        y: 20,
        w: 174,
        h: 84,
      },
      {
        id: 'judge',
        title: 'Quality Gate',
        subtitle: `Rules + ${config.judgeModel}`,
        icon: ShieldCheck,
        x: 646,
        y: 20,
        w: 174,
        h: 84,
      },
      {
        id: 'skip',
        title: 'Skip Pre-LLM ($0)',
        subtitle: 'Blocked / low-fit fast path',
        icon: FastForward,
        x: 534,
        y: 168,
        w: 178,
        h: 82,
      },
      {
        id: 'commit',
        title: 'Log & Ready',
        subtitle: 'Traces + apply queue',
        icon: Database,
        x: 866,
        y: 96,
        w: 152,
        h: 82,
      },
    ],
    [config],
  );

  const liveTotalMs =
    workflow.status === 'running' && workflow.startedAtMs
      ? Math.max(0, nowMs - workflow.startedAtMs)
      : workflow.totalLatencyMs;

  const filteredLogs = useMemo(() => {
    if (selectedNodeFilter === 'all') return workflow.logs;
    return workflow.logs.filter((l) => l.nodeId === selectedNodeFilter);
  }, [workflow.logs, selectedNodeFilter]);

  const edges = useMemo(() => {
    const n = workflow.nodes;
    const isLlmActive = n.gateway.status === 'running' || n.judge.status === 'running';
    const isLlmDone = n.gateway.items > 0;
    const isJudgeDone = n.judge.items > 0;
    const isSkipActive = n.skip.status === 'running';
    const isSkipDone = n.skip.items > 0;

    return [
      {
        id: 'load-router',
        d: 'M 174 137 C 194 137, 194 137, 214 137',
        state: n.router.status === 'running' ? 'running' : n.load.items > 0 ? 'done' : 'idle',
        label: n.load.items > 0 ? `${n.load.items} items` : '',
        lx: 194,
        ly: 122,
      },
      {
        id: 'router-gateway',
        d: 'M 374 126 C 400 126, 398 62, 426 62',
        state: n.gateway.status === 'running' ? 'running' : isLlmDone ? 'done' : 'idle',
        label: isLlmDone || n.gateway.status === 'running' ? `${Math.max(n.gateway.items, n.gateway.status === 'running' ? 1 : 0)} LLM` : '',
        lx: 398,
        ly: 78,
      },
      {
        id: 'gateway-judge',
        d: 'M 600 62 C 623 62, 623 62, 646 62',
        state: n.judge.status === 'running' ? 'running' : isJudgeDone ? 'done' : 'idle',
        label: n.gateway.items > 0 ? `${n.gateway.items} draft${n.gateway.items > 1 ? 's' : ''}` : '',
        lx: 623,
        ly: 48,
      },
      {
        id: 'judge-commit',
        d: 'M 820 62 C 845 62, 842 126, 866 126',
        state: isJudgeDone ? 'done' : isLlmActive ? 'running' : 'idle',
        label: isJudgeDone ? `${n.judge.items} gated` : '',
        lx: 844,
        ly: 78,
      },
      {
        id: 'router-skip',
        d: 'M 374 148 C 436 148, 462 209, 534 209',
        state: isSkipActive ? 'running' : isSkipDone ? 'done' : 'idle',
        label: isSkipDone ? `${n.skip.items} skipped · $0` : '',
        lx: 452,
        ly: 198,
      },
      {
        id: 'skip-commit',
        d: 'M 712 209 C 796 209, 812 148, 866 148',
        state: isSkipDone ? 'done' : 'idle',
        label: isSkipDone ? `${n.skip.items} logged` : '',
        lx: 788,
        ly: 198,
      },
    ];
  }, [workflow.nodes]);

  return (
    <section
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      data-testid="agentops-live-canvas"
    >
      {/* Top Canvas Status Bar (n8n-style execution summary) */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 text-xs">
          {workflow.status === 'running' ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-blue-700">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>
                Executing Live ({workflow.completedJobs}/{workflow.totalJobs} jobs)
              </span>
            </span>
          ) : workflow.status === 'done' ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Execution Complete</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
              <Clock className="w-3.5 h-3.5" />
              <span>Ready to Execute</span>
            </span>
          )}

          <span className="text-slate-300">|</span>
          <span className="font-mono font-semibold text-slate-800" data-testid="canvas-live-timer">
            {formatDuration(liveTotalMs)}
          </span>
          <span className="text-slate-300">|</span>
          <span className="font-mono text-slate-700" data-testid="canvas-live-tokens">
            {workflow.totalTokens.toLocaleString()} Tokens
          </span>
          {workflow.totalSavedTokens > 0 && (
            <>
              <span className="text-slate-300 hidden sm:inline">|</span>
              <span className="font-mono text-emerald-700 font-medium hidden sm:inline">
                {workflow.totalSavedTokens.toLocaleString()} Saved ($0)
              </span>
            </>
          )}
        </div>

        <div className="text-[11px] text-slate-500">
          Feed inventory: <strong className="text-slate-700">{feedCount}</strong> scored roles · Click any node to filter live logs
        </div>
      </div>

      {/* n8n-style Dotted Workflow Graph */}
      <div className="overflow-x-auto bg-slate-50/40 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:18px_18px] p-4">
        <div className="relative mx-auto" style={{ width: 1030, height: 268 }}>
          {/* Curved Bezier Connector Wires */}
          <svg
            width={1030}
            height={268}
            viewBox="0 0 1030 268"
            className="absolute inset-0 pointer-events-none"
            aria-hidden="true"
          >
            {edges.map((edge) => {
              const stroke =
                edge.state === 'running'
                  ? '#2563eb'
                  : edge.state === 'done'
                    ? '#16a34a'
                    : '#cbd5e1';
              const pillW = Math.max(54, edge.label.length * 6.5 + 14);
              return (
                <g key={edge.id}>
                  <path
                    d={edge.d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={edge.state === 'idle' ? 2 : 2.5}
                    strokeDasharray={edge.state === 'running' ? '6 4' : undefined}
                    className={edge.state === 'running' ? 'animate-pulse' : undefined}
                  />
                  {edge.label && (
                    <g transform={`translate(${edge.lx}, ${edge.ly})`}>
                      <rect
                        x={-pillW / 2}
                        y={-9}
                        width={pillW}
                        height={18}
                        rx={4}
                        fill="#ffffff"
                        stroke={edge.state === 'done' ? '#bbf7d0' : '#bfdbfe'}
                        strokeWidth={1}
                      />
                      <text
                        x={0}
                        y={3.5}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={600}
                        fill={edge.state === 'done' ? '#15803d' : '#1d4ed8'}
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {edge.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Interactive Workflow Nodes */}
          {nodesMeta.map((node) => {
            const rt = workflow.nodes[node.id];
            const Icon = node.icon;
            const isRunning = rt.status === 'running';
            const isSelected = selectedNodeFilter === node.id;

            const elapsedNow =
              isRunning && rt.startedAtMs
                ? rt.totalLatencyMs + Math.max(0, nowMs - rt.startedAtMs)
                : rt.totalLatencyMs;

            const borderStyle = isRunning
              ? 'border-blue-600 ring-4 ring-blue-100 bg-white'
              : rt.status === 'ok' || rt.status === 'skipped'
                ? 'border-emerald-500 bg-white'
                : rt.status === 'fallback'
                  ? 'border-amber-500 bg-amber-50/30'
                  : rt.status === 'error'
                    ? 'border-rose-500 bg-rose-50/30'
                    : 'border-slate-300 bg-white';

            return (
              <button
                key={node.id}
                type="button"
                onClick={() =>
                  setSelectedNodeFilter((prev) => (prev === node.id ? 'all' : node.id))
                }
                data-testid={`workflow-node-${node.id}`}
                data-node-status={rt.status}
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.w,
                  height: node.h,
                }}
                className={`absolute rounded-xl border-2 px-3 py-2 text-left shadow-xs transition-all cursor-pointer flex flex-col justify-between ${borderStyle} ${
                  isSelected ? 'shadow-md -translate-y-0.5' : 'hover:shadow-sm'
                }`}
              >
                {/* Port dots on left & right like n8n */}
                {node.id !== 'load' && (
                  <span className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white border-2 border-slate-400" />
                )}
                {node.id !== 'commit' && (
                  <span className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white border-2 border-slate-400" />
                )}

                <div className="flex items-start justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`p-1 rounded-md shrink-0 ${
                        isRunning
                          ? 'bg-blue-100 text-blue-700'
                          : rt.status === 'fallback'
                            ? 'bg-amber-100 text-amber-700'
                            : rt.status === 'ok' || rt.status === 'skipped'
                              ? 'bg-emerald-100 text-emerald-700'
                              : rt.status === 'error'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isRunning ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Icon className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-900 truncate">
                      {node.title}
                    </span>
                  </div>

                  {/* Corner status indicator */}
                  {rt.status === 'ok' || rt.status === 'skipped' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : rt.status === 'fallback' ? (
                    <Zap className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  ) : rt.status === 'error' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  ) : null}
                </div>

                {/* Live active sub-label or static subtitle */}
                <div className="text-[10px] text-slate-500 truncate">
                  {isRunning && rt.activeCompany
                    ? `Running: ${rt.activeCompany}…`
                    : rt.status === 'fallback'
                      ? `Fallback: ${rt.activeModel ?? config.fallbackModel}`
                      : node.subtitle}
                </div>

                {/* Bottom live telemetry bar: Duration + Tokens */}
                <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-100 font-mono text-[10px]">
                  <span
                    className={
                      isRunning
                        ? 'text-blue-700 font-semibold'
                        : elapsedNow > 0
                          ? 'text-slate-700 font-medium'
                          : 'text-slate-400'
                    }
                  >
                    {elapsedNow > 0 || isRunning ? formatDuration(elapsedNow) : '—'}
                  </span>
                  <span
                    className={
                      node.id === 'skip' && rt.savedTokens > 0
                        ? 'text-emerald-700 font-semibold'
                        : rt.totalTokens > 0
                          ? 'text-slate-800 font-semibold'
                          : 'text-slate-400'
                    }
                  >
                    {node.id === 'skip' && rt.savedTokens > 0
                      ? `-${rt.savedTokens.toLocaleString()} tok`
                      : rt.totalTokens > 0
                        ? `${rt.totalTokens.toLocaleString()} tok`
                        : rt.items > 0
                          ? `${rt.items} item${rt.items > 1 ? 's' : ''}`
                          : '0 tok'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Execution Log Drawer (like n8n's bottom Logs panel) */}
      <div className="border-t border-slate-200 bg-white">
        <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-slate-700">
            <Terminal className="w-3.5 h-3.5 text-slate-500" />
            <span>Live Execution Logs</span>
            {selectedNodeFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedNodeFilter('all')}
                className="text-[11px] font-medium text-blue-700 hover:underline"
              >
                (Filtered: {selectedNodeFilter} · Clear)
              </button>
            )}
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            {filteredLogs.length} event{filteredLogs.length === 1 ? '' : 's'}
          </span>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="px-4 py-3 text-xs text-slate-500">
            Click <strong>Run Live Agent Batch (4 Jobs)</strong> to watch each workflow node execute
            in real time with live elapsed timers and token usage.
          </div>
        ) : (
          <div className="max-h-36 overflow-y-auto divide-y divide-slate-100" data-testid="canvas-live-logs">
            {filteredLogs.slice(0, 12).map((log) => (
              <div
                key={log.id}
                className="px-4 py-2 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/80"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {log.status === 'running' ? (
                    <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin shrink-0" />
                  ) : log.status === 'ok' || log.status === 'skipped' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : log.status === 'fallback' ? (
                    <Zap className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  )}
                  <span className="font-semibold text-slate-800 whitespace-nowrap">
                    {log.nodeLabel}
                  </span>
                  {log.company && (
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium whitespace-nowrap">
                      {log.company}
                    </span>
                  )}
                  <span className="text-slate-500 truncate">{log.detail}</span>
                </div>

                <div className="flex items-center gap-3 font-mono text-[11px] shrink-0">
                  {log.tokens > 0 ? (
                    <span className="text-slate-800 font-medium">
                      {log.tokens.toLocaleString()} tok
                    </span>
                  ) : log.savedTokens ? (
                    <span className="text-emerald-700 font-medium">
                      -{log.savedTokens.toLocaleString()} saved
                    </span>
                  ) : (
                    <span className="text-slate-400">0 tok</span>
                  )}
                  <span className="text-slate-600 w-14 text-right">
                    {log.status === 'running' ? 'running…' : formatDuration(log.latencyMs)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
