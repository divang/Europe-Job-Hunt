import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { ApplicationRecord, ApplicationStage, InterviewRound } from '../types';
import {
  serializeApplicationsToCsv,
  serializeApplicationsToJson,
  triggerTextFileDownload,
} from '../utils/applicationExport';

interface TrackerViewProps {
  applications: ApplicationRecord[];
  onUpdateStage: (appId: string, stage: ApplicationStage) => Promise<void>;
  onUpdateNotes: (appId: string, notes: string) => Promise<void>;
  onConfirmSubmission: (
    appId: string,
    payload: { confirmationRef?: string; appliedViaUrl?: string },
  ) => Promise<void>;
  onAddInterview: (
    appId: string,
    payload: {
      date: string;
      type: InterviewRound['type'];
      interviewer: string;
      outcome: InterviewRound['outcome'];
      notes: string;
      locationOrLink: string;
    },
  ) => Promise<void>;
  onDeleteApplication: (appId: string) => Promise<void>;
  onOpenTailor: (jobId: string) => void;
  onOpenManualApplied: () => void;
}

const STAGES: ApplicationStage[] = [
  'Saved',
  'Applied',
  'Screening',
  'Technical Interview',
  'Final Round',
  'Offer',
  'Rejected',
];

const STAGE_TEXT_COLOR: Record<ApplicationStage, string> = {
  Saved: 'text-slate-600',
  Applied: 'text-blue-700',
  Screening: 'text-indigo-700',
  'Technical Interview': 'text-amber-700',
  'Final Round': 'text-emerald-700',
  Offer: 'text-emerald-800 font-semibold',
  Rejected: 'text-red-700',
};

export function TrackerView({
  applications,
  onUpdateStage,
  onUpdateNotes,
  onConfirmSubmission,
  onAddInterview,
  onDeleteApplication,
  onOpenTailor,
  onOpenManualApplied,
}: TrackerViewProps) {
  const [viewMode, setViewMode] = useState<'board' | 'table'>('board');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);

  // Submission confirmation editor inside drawer
  const [confirmUrlDraft, setConfirmUrlDraft] = useState('');
  const [confirmRefDraft, setConfirmRefDraft] = useState('');
  const [savingConfirmation, setSavingConfirmation] = useState(false);

  // Interview log form inside drawer
  const [showAddRound, setShowAddRound] = useState(false);
  const [roundDate, setRoundDate] = useState('2026-12-09T11:00');
  const [roundType, setRoundType] = useState<InterviewRound['type']>('Technical Challenge');
  const [roundInterviewer, setRoundInterviewer] = useState('');
  const [roundOutcome, setRoundOutcome] = useState<InterviewRound['outcome']>('Scheduled');
  const [roundLink, setRoundLink] = useState('https://meet.google.com/interview-room');
  const [roundNotes, setRoundNotes] = useState('');
  const [roundError, setRoundError] = useState<string | null>(null);
  const [savingRound, setSavingRound] = useState(false);

  const selectedApp = useMemo(
    () => applications.find((a) => a.id === selectedAppId) ?? null,
    [applications, selectedAppId],
  );

  useEffect(() => {
    if (!selectedApp) return;
    setConfirmUrlDraft(
      selectedApp.appliedViaUrl || selectedApp.applyUrl || selectedApp.sourceUrl,
    );
    setConfirmRefDraft(selectedApp.confirmationRef || '');
  }, [selectedApp?.id]);

  const filteredApps = useMemo(() => {
    if (stageFilter === 'all') return applications;
    return applications.filter((a) => a.stage === stageFilter);
  }, [applications, stageFilter]);

  async function handleLogInterview(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedApp) return;
    setRoundError(null);
    if (!roundInterviewer.trim() || !roundDate) {
      setRoundError('Enter both the interview date/time and interviewer name.');
      return;
    }
    setSavingRound(true);
    try {
      await onAddInterview(selectedApp.id, {
        date: new Date(roundDate).toISOString(),
        type: roundType,
        interviewer: roundInterviewer.trim(),
        outcome: roundOutcome,
        notes: roundNotes.trim(),
        locationOrLink: roundLink.trim(),
      });
      setRoundInterviewer('');
      setRoundNotes('');
      setShowAddRound(false);
    } catch (err) {
      setRoundError(err instanceof Error ? err.message : 'Failed to log interview.');
    } finally {
      setSavingRound(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setViewMode('board')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              viewMode === 'board' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pipeline Board
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              viewMode === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            History Table ({applications.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <label htmlFor="tracker-stage-filter" className="text-xs font-medium text-slate-600 whitespace-nowrap">
              Stage:
            </label>
            <select
              id="tracker-stage-filter"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-blue-600"
            >
              <option value="all">All Stages ({applications.length})</option>
              {STAGES.map((st) => (
                <option key={st} value={st}>
                  {st} ({applications.filter((a) => a.stage === st).length})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              const today = new Date().toISOString().slice(0, 10);
              triggerTextFileDownload(
                `karriereflow-applied-jobs-${today}.csv`,
                serializeApplicationsToCsv(applications),
                'text/csv;charset=utf-8;',
              );
            }}
            data-testid="tracker-export-csv-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Save CSV
          </button>

          <button
            type="button"
            onClick={() => {
              const today = new Date().toISOString().slice(0, 10);
              triggerTextFileDownload(
                `karriereflow-applied-jobs-${today}.json`,
                serializeApplicationsToJson(applications),
                'application/json;charset=utf-8;',
              );
            }}
            data-testid="tracker-export-json-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Save JSON
          </button>

          <button
            type="button"
            onClick={onOpenManualApplied}
            data-testid="tracker-manual-applied-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Manual Applied
          </button>
        </div>
      </div>

      {/* Board View */}
      {viewMode === 'board' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {(['Applied', 'Screening', 'Technical Interview', 'Final Round', 'Offer', 'Saved', 'Rejected'] as ApplicationStage[])
            .filter((stage) => stageFilter === 'all' || stageFilter === stage)
            .map((stage) => {
              const items = applications.filter((a) => a.stage === stage);
              return (
                <section
                  key={stage}
                  aria-label={`${stage} applications`}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                >
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                    <h2 className={`text-xs font-semibold ${STAGE_TEXT_COLOR[stage]}`}>{stage}</h2>
                    <span className="text-xs font-mono tabular-nums text-slate-500">{items.length}</span>
                  </div>

                  {items.length === 0 ? (
                    <div className="p-4 text-xs text-slate-400">No applications in {stage}.</div>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {items.map((app) => (
                        <div key={app.id} className="p-4 space-y-2 hover:bg-slate-50/60 transition-colors">
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                            <span className="font-semibold text-slate-800 truncate">{app.company}</span>
                            <span className="font-mono tabular-nums text-blue-700 font-medium shrink-0">
                              {app.matchScore}%
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedAppId(app.id)}
                            className="text-left text-sm font-semibold text-slate-900 hover:text-blue-700 leading-snug block"
                          >
                            {app.jobTitle}
                          </button>
                          <div className="text-xs text-slate-500 flex items-center flex-wrap gap-x-1.5">
                            <span>{app.location}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{app.salaryRange}</span>
                          </div>
                          <div className="text-xs text-slate-500 flex items-center justify-between pt-1">
                            <span className={app.submissionConfirmed ? 'text-emerald-700 font-medium' : 'text-amber-700'}>
                              {app.submissionConfirmed
                                ? `Confirmed ✓ · ${app.interviews.length} iv`
                                : 'Not yet submitted'}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedAppId(app.id)}
                              className="text-blue-700 font-medium hover:underline"
                            >
                              Inspect &amp; Confirm
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
        </div>
      ) : (
        /* High-Density Table View */
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Company &amp; Role</th>
                  <th className="py-3 px-4">Portal</th>
                  <th className="py-3 px-4">Stage</th>
                  <th className="py-3 px-4 text-right">Match</th>
                  <th className="py-3 px-4 text-right">Rounds</th>
                  <th className="py-3 px-4 text-right">Applied</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredApps.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{app.jobTitle}</div>
                      <div className="text-xs text-slate-500">
                        {app.company} · {app.location} · <span className="font-mono tabular-nums">{app.salaryRange}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {app.portalName}
                    </td>
                    <td className="py-3.5 px-4">
                      <label htmlFor={`stage-select-${app.id}`} className="sr-only">
                        Update stage for {app.company}
                      </label>
                      <select
                        id={`stage-select-${app.id}`}
                        value={app.stage}
                        onChange={(e) => onUpdateStage(app.id, e.target.value as ApplicationStage)}
                        className={`text-xs font-medium bg-white border border-slate-200 rounded-md px-2 py-1 focus:outline-none focus:border-blue-600 ${STAGE_TEXT_COLOR[app.stage]}`}
                      >
                        {STAGES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs font-semibold text-blue-700">
                      {app.matchScore}%
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                      {app.interviews.length}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                      {new Date(app.appliedAt).toLocaleDateString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                      })}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedAppId(app.id)}
                        className="text-xs font-medium text-blue-700 hover:underline"
                      >
                        Interview History
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Application & Interview History Drawer */}
      {selectedApp && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Application details for ${selectedApp.company}`}
        >
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={() => setSelectedAppId(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs text-slate-500 flex items-center gap-2">
                  <span className="font-semibold text-slate-800">{selectedApp.company}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedApp.location}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{selectedApp.salaryRange}</span>
                </div>
                <h2 className="text-base font-semibold text-slate-900 mt-0.5 leading-snug">
                  {selectedApp.jobTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAppId(null)}
                aria-label="Close application detail drawer"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Stage & Quick Links */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label htmlFor="drawer-stage-select" className="text-xs font-medium text-slate-600">
                    Current Stage:
                  </label>
                  <select
                    id="drawer-stage-select"
                    value={selectedApp.stage}
                    onChange={(e) =>
                      onUpdateStage(selectedApp.id, e.target.value as ApplicationStage)
                    }
                    className="px-3 py-1.5 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    {STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenTailor(selectedApp.jobId);
                      setSelectedAppId(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5 text-blue-700" />
                    Tailored CV &amp; Letter
                  </button>
                  <a
                    href={selectedApp.appliedViaUrl || selectedApp.applyUrl || selectedApp.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                  >
                    Direct Apply URL
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  {selectedApp.companyCareersUrl && (
                    <a
                      href={selectedApp.companyCareersUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-blue-700 hover:underline whitespace-nowrap"
                    >
                      Company Careers
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>

              {/* Submission Confirmation Proof */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    {selectedApp.submissionConfirmed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-amber-700" />
                    )}
                    External Submission Confirmation
                  </h3>
                  <span
                    className={`text-xs font-medium ${
                      selectedApp.submissionConfirmed ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {selectedApp.submissionConfirmed ? 'Confirmed ✓' : 'Awaiting Confirmation'}
                  </span>
                </div>

                {selectedApp.submissionConfirmed ? (
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3.5 space-y-1.5 text-xs text-slate-700">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-emerald-900">Confirmed externally</span>
                      {selectedApp.confirmedAt && (
                        <span className="font-mono tabular-nums text-emerald-800">
                          {new Date(selectedApp.confirmedAt).toLocaleString('en-GB', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>
                    {selectedApp.confirmationRef && (
                      <div>
                        <span className="text-slate-500">Receipt / Ref ID:</span>{' '}
                        <span className="font-mono font-medium text-slate-900">
                          {selectedApp.confirmationRef}
                        </span>
                      </div>
                    )}
                    <div className="truncate">
                      <span className="text-slate-500">Submitted URL:</span>{' '}
                      <a
                        href={selectedApp.appliedViaUrl || selectedApp.applyUrl || selectedApp.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-blue-700 hover:underline"
                      >
                        {selectedApp.appliedViaUrl || selectedApp.applyUrl || selectedApp.sourceUrl}
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Open the <strong>Direct Apply URL</strong> above to submit on the employer’s site, then confirm below to move this application to <strong>Applied (Confirmed)</strong>.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label htmlFor="drawer-confirm-url" className="block text-xs font-medium text-slate-700 mb-1">
                          Direct URL Submitted On
                        </label>
                        <input
                          id="drawer-confirm-url"
                          type="url"
                          value={confirmUrlDraft}
                          onChange={(e) => setConfirmUrlDraft(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md"
                        />
                      </div>
                      <div>
                        <label htmlFor="drawer-confirm-ref" className="block text-xs font-medium text-slate-700 mb-1">
                          Confirmation ID / Receipt (Optional)
                        </label>
                        <input
                          id="drawer-confirm-ref"
                          type="text"
                          value={confirmRefDraft}
                          onChange={(e) => setConfirmRefDraft(e.target.value)}
                          placeholder="e.g., Greenhouse #8352578"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={savingConfirmation}
                      onClick={async () => {
                        setSavingConfirmation(true);
                        try {
                          await onConfirmSubmission(selectedApp.id, {
                            appliedViaUrl: confirmUrlDraft.trim() || undefined,
                            confirmationRef: confirmRefDraft.trim() || undefined,
                          });
                        } finally {
                          setSavingConfirmation(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {savingConfirmation ? 'Confirming…' : 'Confirm Application Submitted'}
                    </button>
                  </div>
                )}
              </div>

              {/* Interview History Timeline */}
              <div className="border-t border-slate-200 pt-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Interview History ({selectedApp.interviews.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAddRound((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    {showAddRound ? 'Cancel' : 'Schedule / Log Round'}
                  </button>
                </div>

                {showAddRound && (
                  <form
                    onSubmit={handleLogInterview}
                    className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="iv-type" className="block text-xs font-medium text-slate-700 mb-1">
                          Round Type
                        </label>
                        <select
                          id="iv-type"
                          value={roundType}
                          onChange={(e) => setRoundType(e.target.value as InterviewRound['type'])}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                        >
                          <option value="HR Screen">HR Screen</option>
                          <option value="Hiring Manager">Hiring Manager</option>
                          <option value="Technical Challenge">Technical Challenge</option>
                          <option value="System Design">System Design</option>
                          <option value="Culture Fit">Culture Fit</option>
                          <option value="Final Executive">Final Executive</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="iv-date" className="block text-xs font-medium text-slate-700 mb-1">
                          Date &amp; Time
                        </label>
                        <input
                          id="iv-date"
                          type="datetime-local"
                          value={roundDate}
                          onChange={(e) => setRoundDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md font-mono"
                        />
                      </div>
                      <div>
                        <label htmlFor="iv-interviewer" className="block text-xs font-medium text-slate-700 mb-1">
                          Interviewer *
                        </label>
                        <input
                          id="iv-interviewer"
                          type="text"
                          value={roundInterviewer}
                          onChange={(e) => setRoundInterviewer(e.target.value)}
                          placeholder="e.g., Lena Fischer (Engineering Manager)"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                        />
                      </div>
                      <div>
                        <label htmlFor="iv-outcome" className="block text-xs font-medium text-slate-700 mb-1">
                          Outcome
                        </label>
                        <select
                          id="iv-outcome"
                          value={roundOutcome}
                          onChange={(e) =>
                            setRoundOutcome(e.target.value as InterviewRound['outcome'])
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                        >
                          <option value="Scheduled">Scheduled</option>
                          <option value="Passed">Passed</option>
                          <option value="Pending Feedback">Pending Feedback</option>
                          <option value="Declined">Declined</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="iv-link" className="block text-xs font-medium text-slate-700 mb-1">
                        Meeting Link / Office Address (syncs to Calendar)
                      </label>
                      <input
                        id="iv-link"
                        type="text"
                        value={roundLink}
                        onChange={(e) => setRoundLink(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                      />
                    </div>
                    <div>
                      <label htmlFor="iv-notes" className="block text-xs font-medium text-slate-700 mb-1">
                        Prep Notes &amp; Feedback
                      </label>
                      <textarea
                        id="iv-notes"
                        rows={2}
                        value={roundNotes}
                        onChange={(e) => setRoundNotes(e.target.value)}
                        placeholder="Topics covered, visa questions, salary expectations…"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                      />
                    </div>
                    {roundError && <p className="text-xs text-red-700 font-medium">{roundError}</p>}
                    <button
                      type="submit"
                      disabled={savingRound}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {savingRound ? 'Saving & Syncing…' : 'Save Round & Add to Calendar'}
                    </button>
                  </form>
                )}

                {selectedApp.interviews.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No interview rounds logged yet. Click “Schedule / Log Round” to record a screening call and automatically add it to your synced calendar.
                  </p>
                ) : (
                  <ol className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {selectedApp.interviews.map((iv) => (
                      <li key={iv.id} className="p-4 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900">{iv.type}</span>
                          <span
                            className={`font-medium ${
                              iv.outcome === 'Passed'
                                ? 'text-emerald-700'
                                : iv.outcome === 'Declined'
                                  ? 'text-red-700'
                                  : 'text-blue-700'
                            }`}
                          >
                            {iv.outcome}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          {new Date(iv.date).toLocaleString('en-GB', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          · {iv.interviewer}
                        </div>
                        {iv.notes && (
                          <p className="text-xs text-slate-600 leading-relaxed pt-1">{iv.notes}</p>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              {/* Persistent Application Notes */}
              <div className="border-t border-slate-200 pt-5 space-y-2">
                <label htmlFor="app-notes-editor" className="block text-sm font-semibold text-slate-900">
                  Recruiter &amp; Relocation Notes
                </label>
                <textarea
                  id="app-notes-editor"
                  rows={4}
                  defaultValue={selectedApp.notes}
                  onBlur={(e) => {
                    if (e.target.value !== selectedApp.notes) {
                      onUpdateNotes(selectedApp.id, e.target.value);
                    }
                  }}
                  className="w-full text-sm text-slate-700 bg-slate-50/50 border border-slate-200 rounded-lg p-3 focus:outline-none focus:border-blue-600"
                />
                <p className="text-xs text-slate-400">Changes save automatically when you leave the field.</p>
              </div>

              <div className="border-t border-slate-200 pt-5 flex justify-end">
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteApplication(selectedApp.id);
                    setSelectedAppId(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove Application
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
