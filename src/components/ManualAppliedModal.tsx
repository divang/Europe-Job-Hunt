import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, X } from 'lucide-react';
import { ApplicationStage } from '../types';

export interface ManualAppliedPrefill {
  jobTitle?: string;
  company?: string;
  location?: string;
  portalName?: string;
  applyUrl?: string;
  companyCareersUrl?: string;
  matchScore?: number;
  salaryRange?: string;
  notes?: string;
}

export interface ManualAppliedSubmitPayload {
  jobTitle: string;
  company: string;
  location: string;
  portalName: string;
  applyUrl?: string;
  companyCareersUrl?: string;
  stage: ApplicationStage;
  matchScore?: number;
  salaryRange?: string;
  confirmationRef?: string;
  notes?: string;
  scheduleFollowUp: boolean;
  downloadCsvCopy?: boolean;
}

interface ManualAppliedModalProps {
  open: boolean;
  prefill: ManualAppliedPrefill | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (payload: ManualAppliedSubmitPayload) => Promise<void>;
}

const STAGES: ApplicationStage[] = [
  'Applied',
  'Saved',
  'Screening',
  'Technical Interview',
  'Final Round',
  'Offer',
];

export function ManualAppliedModal({
  open,
  prefill,
  submitting,
  onClose,
  onSubmit,
}: ManualAppliedModalProps) {
  const [jobTitle, setJobTitle] = useState('');
  const [company, setCompany] = useState('');
  const [location, setLocation] = useState('Berlin, Germany');
  const [portalName, setPortalName] = useState('Direct Company Site');
  const [applyUrl, setApplyUrl] = useState('');
  const [stage, setStage] = useState<ApplicationStage>('Applied');
  const [confirmationRef, setConfirmationRef] = useState('');
  const [salaryRange, setSalaryRange] = useState('');
  const [notes, setNotes] = useState('');
  const [scheduleFollowUp, setScheduleFollowUp] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setJobTitle(prefill?.jobTitle || '');
    setCompany(prefill?.company || '');
    setLocation(prefill?.location || 'Berlin, Germany');
    setPortalName(prefill?.portalName || 'Direct Company Site');
    setApplyUrl(prefill?.applyUrl || '');
    setStage('Applied');
    setConfirmationRef('');
    setSalaryRange(prefill?.salaryRange || '');
    setNotes(prefill?.notes || '');
    setScheduleFollowUp(true);
    setError(null);
  }, [open, prefill]);

  if (!open) return null;

  async function submitForm(downloadCsvCopy: boolean) {
    setError(null);
    if (!jobTitle.trim() || !company.trim()) {
      setError('Enter both Role Title and Company Name to mark this application.');
      return;
    }
    const trimmedUrl = applyUrl.trim();
    if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
      setError('Job URL must start with https:// or http:// (or leave blank).');
      return;
    }

    try {
      await onSubmit({
        jobTitle: jobTitle.trim(),
        company: company.trim(),
        location: location.trim() || 'Germany',
        portalName: portalName.trim() || 'Direct Company Site',
        applyUrl: trimmedUrl || undefined,
        companyCareersUrl: prefill?.companyCareersUrl,
        stage,
        matchScore: prefill?.matchScore,
        salaryRange: salaryRange.trim() || undefined,
        confirmationRef: confirmationRef.trim() || undefined,
        notes: notes.trim() || undefined,
        scheduleFollowUp,
        downloadCsvCopy,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save manual application.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-applied-modal-title"
      data-testid="manual-applied-modal"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-xl max-h-[92vh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div>
            <h2 id="manual-applied-modal-title" className="text-base font-semibold text-slate-900">
              Mark Manually Applied
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Save any job you applied to directly—from Germany Market, LinkedIn, EURES, or a company careers site—into your tracker and optionally download a CSV copy to save anywhere.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close manual applied modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitForm(false);
          }}
          className="p-5 space-y-4 text-sm"
        >
          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="manual-role-title" className="block text-xs font-medium text-slate-700 mb-1">
                Role Title *
              </label>
              <input
                id="manual-role-title"
                type="text"
                required
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="e.g. Staff Backend Engineer (Java)"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="manual-company" className="block text-xs font-medium text-slate-700 mb-1">
                Company *
              </label>
              <input
                id="manual-company"
                type="text"
                required
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g. n8n GmbH, SumUp, SAP"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="manual-location" className="block text-xs font-medium text-slate-700 mb-1">
                City, Country
              </label>
              <input
                id="manual-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Berlin, Germany"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="manual-portal" className="block text-xs font-medium text-slate-700 mb-1">
                Applied Via / Portal
              </label>
              <input
                id="manual-portal"
                type="text"
                value={portalName}
                onChange={(e) => setPortalName(e.target.value)}
                placeholder="e.g. Direct Site, LinkedIn, EURES, Ashby"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="manual-apply-url" className="block text-xs font-medium text-slate-700">
                Direct Job / Application URL
              </label>
              {applyUrl.trim() && /^https?:\/\//i.test(applyUrl.trim()) && (
                <a
                  href={applyUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                >
                  Open Link
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <input
              id="manual-apply-url"
              type="url"
              value={applyUrl}
              onChange={(e) => setApplyUrl(e.target.value)}
              placeholder="https://jobs.ashbyhq.com/... or LinkedIn / company career URL"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label htmlFor="manual-stage" className="block text-xs font-medium text-slate-700 mb-1">
                Status / Stage
              </label>
              <select
                id="manual-stage"
                value={stage}
                onChange={(e) => setStage(e.target.value as ApplicationStage)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-blue-600"
              >
                {STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="manual-conf-ref" className="block text-xs font-medium text-slate-700 mb-1">
                Confirmation / Ref #
              </label>
              <input
                id="manual-conf-ref"
                type="text"
                value={confirmationRef}
                onChange={(e) => setConfirmationRef(e.target.value)}
                placeholder="e.g. Email receipt / Job ID"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="manual-salary" className="block text-xs font-medium text-slate-700 mb-1">
                Salary Range
              </label>
              <input
                id="manual-salary"
                type="text"
                value={salaryRange}
                onChange={(e) => setSalaryRange(e.target.value)}
                placeholder="e.g. €115k–€140k"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="manual-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Notes (CV version used, referral, recruiter contact)
            </label>
            <textarea
              id="manual-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes about your submission..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 resize-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={scheduleFollowUp}
              onChange={(e) => setScheduleFollowUp(e.target.checked)}
              className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span>Schedule automatic 7-day follow-up reminder on Calendar</span>
          </label>

          <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg whitespace-nowrap"
            >
              Cancel
            </button>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitForm(true)}
                data-testid="manual-applied-save-csv-btn"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Save &amp; Download CSV
              </button>

              <button
                type="submit"
                disabled={submitting}
                data-testid="manual-applied-submit-btn"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-400 rounded-lg transition-colors whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {submitting ? 'Saving…' : 'Mark as Applied'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
