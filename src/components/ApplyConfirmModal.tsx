import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ApplicationRecord, ScoredJob, TailoredDocuments } from '../types';

export interface ConfirmApplicationPayload {
  jobId: string;
  stage: 'Applied' | 'Saved';
  submissionConfirmed: boolean;
  appliedViaUrl: string;
  confirmationRef?: string;
  notes?: string;
  tailoredDocs?: TailoredDocuments;
}

interface ApplyConfirmModalProps {
  job: ScoredJob | null;
  existingApp?: ApplicationRecord;
  tailoredDocs?: TailoredDocuments;
  submitting: boolean;
  onClose: () => void;
  onSubmitDecision: (payload: ConfirmApplicationPayload) => Promise<void>;
  onOpenTailor: (jobId: string) => void;
}

export function ApplyConfirmModal({
  job,
  existingApp,
  tailoredDocs,
  submitting,
  onClose,
  onSubmitDecision,
  onOpenTailor,
}: ApplyConfirmModalProps) {
  const directApplyUrl = job?.applyUrl || job?.sourceUrl || '';
  const [appliedViaUrl, setAppliedViaUrl] = useState(directApplyUrl);
  const [confirmationRef, setConfirmationRef] = useState(existingApp?.confirmationRef ?? '');
  const [notes, setNotes] = useState(existingApp?.notes ?? '');
  const [confirmedChecked, setConfirmedChecked] = useState(false);
  const [openedExternal, setOpenedExternal] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!job) return;
    setAppliedViaUrl(existingApp?.appliedViaUrl || job.applyUrl || job.sourceUrl);
    setConfirmationRef(existingApp?.confirmationRef ?? '');
    setNotes(existingApp?.notes ?? '');
    setConfirmedChecked(Boolean(existingApp?.submissionConfirmed));
    setOpenedExternal(false);
    setCopiedKey(null);
  }, [job?.id, existingApp?.id]);

  if (!job) return null;

  const isDirectPosting = job.urlType === 'direct-posting';

  function copyText(key: string, text: string) {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
  }

  async function handleConfirmSubmitted(e: React.FormEvent) {
    e.preventDefault();
    if (!job || !confirmedChecked) return;
    await onSubmitDecision({
      jobId: job.id,
      stage: 'Applied',
      submissionConfirmed: true,
      appliedViaUrl: appliedViaUrl.trim() || directApplyUrl,
      confirmationRef: confirmationRef.trim() || undefined,
      notes: notes.trim() || undefined,
      tailoredDocs,
    });
  }

  async function handleSaveDraft() {
    if (!job) return;
    await onSubmitDecision({
      jobId: job.id,
      stage: 'Saved',
      submissionConfirmed: false,
      appliedViaUrl: appliedViaUrl.trim() || directApplyUrl,
      confirmationRef: confirmationRef.trim() || undefined,
      notes: notes.trim() || undefined,
      tailoredDocs,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail Apply and Submission Confirmation for ${job.company}`}
    >
      <div className="fixed inset-0 bg-slate-900/45" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 flex items-center flex-wrap gap-x-2 gap-y-0.5">
              <span className="font-semibold text-slate-800">{job.company}</span>
              <span aria-hidden="true">·</span>
              <span>{job.location}</span>
              <span aria-hidden="true">·</span>
              <span className={isDirectPosting ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                {isDirectPosting ? 'Verified Direct Job URL' : 'Portal Search URL'}
              </span>
            </div>
            <h2 className="text-base font-semibold text-slate-900 mt-1 leading-snug">
              {job.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail apply modal"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleConfirmSubmitted} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Transparent Explanation */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-xs text-slate-700 leading-relaxed">
            <strong className="text-slate-900">What “Applied” means:</strong> KarriereFlow does not auto-fill or submit external employer forms on your behalf. Use <strong>Step 1</strong> to open the exact job application page and submit externally, then complete <strong>Step 2</strong> to mark it as <strong>Applied (Confirmed)</strong> with your receipt reference and 7-day follow-up reminder.
          </div>

          {/* Step 1: Direct Detail Apply URL */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Step 1. Open Direct Job Detail &amp; Apply Page
              </h3>
              {openedExternal && (
                <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  External page opened
                </span>
              )}
            </div>

            {/* Direct URL Bar */}
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2">
              <code className="flex-1 min-w-0 text-xs font-mono text-slate-800 truncate px-2">
                {directApplyUrl}
              </code>
              <button
                type="button"
                onClick={() => copyText('url', directApplyUrl)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0"
              >
                {copiedKey === 'url' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedKey === 'url' ? 'Copied' : 'Copy URL'}
              </button>
              <a
                href={directApplyUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpenedExternal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap shrink-0"
              >
                Open Direct Apply
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {/* Secondary Verification Links & Tailored Docs Copy */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                {job.sourceUrl !== directApplyUrl && (
                  <a
                    href={job.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setOpenedExternal(true)}
                    className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline whitespace-nowrap"
                  >
                    Employer Posting Page
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {job.companyCareersUrl && (
                  <a
                    href={job.companyCareersUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-blue-700 hover:underline whitespace-nowrap"
                  >
                    {job.company} Careers Portal
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <div className="flex items-center gap-2">
                {tailoredDocs ? (
                  <>
                    <button
                      type="button"
                      onClick={() => copyText('cv', tailoredDocs.tailoredResume)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
                    >
                      {copiedKey === 'cv' ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                      {copiedKey === 'cv' ? 'CV Copied' : 'Copy Tailored CV'}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText('letter', tailoredDocs.coverLetter)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
                    >
                      {copiedKey === 'letter' ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                      {copiedKey === 'letter' ? 'Letter Copied' : `Copy ${tailoredDocs.language} Letter`}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenTailor(job.id);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Tailor CV &amp; Anschreiben first
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Step 2: External Submission Confirmation */}
          <section className="border-t border-slate-200 pt-5 space-y-3.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Step 2. Confirm External Submission
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="confirm-apply-url" className="block text-xs font-medium text-slate-700 mb-1">
                  Exact Application URL Used
                </label>
                <input
                  id="confirm-apply-url"
                  type="url"
                  value={appliedViaUrl}
                  onChange={(e) => setAppliedViaUrl(e.target.value)}
                  placeholder="https://job-boards.greenhouse.io/..."
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label htmlFor="confirm-ref-id" className="block text-xs font-medium text-slate-700 mb-1">
                  Confirmation ID / Receipt Email (Optional)
                </label>
                <input
                  id="confirm-ref-id"
                  type="text"
                  value={confirmationRef}
                  onChange={(e) => setConfirmationRef(e.target.value)}
                  placeholder="e.g., GH-8352578 or Email received"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="confirm-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Submission Notes (Optional)
              </label>
              <textarea
                id="confirm-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Submitted English CV + Anschreiben, requested EU Blue Card sponsorship…"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 bg-emerald-50/60 border border-emerald-200 rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={confirmedChecked}
                onChange={(e) => setConfirmedChecked(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <span className="text-xs text-slate-800 leading-relaxed">
                <strong>I confirm that I submitted this application externally</strong> on the employer or job portal website (this marks the role as <strong>Applied — Confirmed</strong> and schedules a 7-day Calendar follow-up).
              </span>
            </label>
          </section>

          {/* Footer Buttons */}
          <div className="border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={submitting}
              onClick={handleSaveDraft}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Bookmark className="w-3.5 h-3.5" />
              Save as Draft (Not Yet Submitted)
            </button>

            <button
              type="submit"
              disabled={!confirmedChecked || submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Recording Confirmation…' : 'Confirm Application Submitted'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
