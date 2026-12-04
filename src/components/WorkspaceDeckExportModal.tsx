import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  Presentation,
  ShieldCheck,
  X,
} from 'lucide-react';
import { getWorkspaceAccessToken, signInForWorkspaceExport } from '../firebase';
import {
  AGENTOPS_SLIDE_DECK,
  DEFAULT_DECK_TITLE,
  exportDeckToGoogleDocs,
  exportDeckToGoogleSlides,
  WorkspaceExportResult,
} from '../utils/workspaceDeckExporter';

interface WorkspaceDeckExportModalProps {
  open: boolean;
  onClose: () => void;
  onExportSuccess?: (result: WorkspaceExportResult) => void;
}

export function WorkspaceDeckExportModal({
  open,
  onClose,
  onExportSuccess,
}: WorkspaceDeckExportModalProps) {
  const [target, setTarget] = useState<'slides' | 'docs'>('slides');
  const [title, setTitle] = useState(DEFAULT_DECK_TITLE);
  const [accessToken, setAccessToken] = useState<string | null>(() => getWorkspaceAccessToken());
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [confirmStepOpen, setConfirmStepOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WorkspaceExportResult | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!open) return null;

  async function handleGoogleWorkspaceSignIn() {
    setSigningIn(true);
    setError(null);
    try {
      const res = await signInForWorkspaceExport();
      setAccessToken(res.accessToken);
      setSignedInEmail(res.user.email || res.user.displayName || 'Connected Google Account');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or could not complete.',
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handleConfirmCreate() {
    const token = accessToken || getWorkspaceAccessToken();
    if (!token) {
      setError('Please sign in with Google first to authorize Google Slides / Docs creation.');
      setConfirmStepOpen(false);
      return;
    }

    setExporting(true);
    setError(null);
    try {
      const exported =
        target === 'slides'
          ? await exportDeckToGoogleSlides(token, title, AGENTOPS_SLIDE_DECK)
          : await exportDeckToGoogleDocs(token, title, AGENTOPS_SLIDE_DECK);
      setResult(exported);
      setConfirmStepOpen(false);
      onExportSuccess?.(exported);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create file in Google Workspace.';
      // If token expired (401), clear in-memory token so user can re-sign in cleanly
      if (msg.includes('(401)')) {
        setAccessToken(null);
      }
      setError(msg);
      setConfirmStepOpen(false);
    } finally {
      setExporting(false);
    }
  }

  async function handleCopyUrl() {
    if (!result?.url) return;
    try {
      await navigator.clipboard.writeText(result.url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  const effectiveToken = accessToken || getWorkspaceAccessToken();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-export-title"
      data-testid="workspace-export-modal"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 id="workspace-export-title" className="text-base font-semibold text-slate-900">
              Export 10-Slide LLMOps &amp; AgentOps Deck
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Creates a brand-new Google Slides presentation (with Presenter Speaker Notes) or a
              formatted Google Doc directly in your Google account.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Format Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setTarget('slides');
                setResult(null);
                setConfirmStepOpen(false);
              }}
              data-testid="export-target-slides"
              className={`p-3.5 rounded-xl border-2 text-left transition-all flex items-start gap-3 ${
                target === 'slides'
                  ? 'border-amber-500 bg-amber-50/40'
                  : 'border-slate-200 hover:border-slate-300 bg-white'
              }`}
            >
              <span className="p-2 rounded-lg bg-amber-100 text-amber-700 shrink-0">
                <Presentation className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900">Google Slides</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  10 formatted slides + presenter speaker notes
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setTarget('docs');
                setResult(null);
                setConfirmStepOpen(false);
              }}
              data-testid="export-target-docs"
              className={`p-3.5 rounded-xl border-2 text-left transition-all flex items-start gap-3 ${
                target === 'docs'
                  ? 'border-blue-600 bg-blue-50/40'
                  : 'border-slate-200 hover:border-slate-300 bg-white'
              }`}
            >
              <span className="p-2 rounded-lg bg-blue-100 text-blue-700 shrink-0">
                <FileText className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900">Google Docs</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Structured teaching script, code map &amp; comparison guide
                </div>
              </div>
            </button>
          </div>

          {/* Document / Presentation Title */}
          <div>
            <label
              htmlFor="workspace-deck-title"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {target === 'slides' ? 'Presentation Title' : 'Document Title'}
            </label>
            <input
              id="workspace-deck-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {/* 10-Slide Outline Preview */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
                Included 10-Slide Curriculum Outline
              </span>
              <span className="text-slate-500 font-mono">10 slides · speaker notes included</span>
            </div>
            <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 text-xs">
              {AGENTOPS_SLIDE_DECK.map((slide) => (
                <div key={slide.slideNumber} className="px-3.5 py-2 flex items-start gap-2.5">
                  <span className="font-mono font-semibold text-blue-700 w-5 shrink-0">
                    {String(slide.slideNumber).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900">{slide.title}</div>
                    <div className="text-[11px] text-slate-500 truncate">{slide.demoMapping}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Google Sign-In Section (Official GSI Button Style) */}
          {!effectiveToken ? (
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="text-xs text-slate-700">
                <div className="font-semibold text-slate-900">Connect your Google account</div>
                <p className="text-slate-600 mt-0.5">
                  Sign in with Google to grant permission to create your presentation or document.
                </p>
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleWorkspaceSignIn()}
                data-testid="workspace-gsi-btn"
                className="inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 shadow-xs text-sm font-medium text-slate-800 transition-colors shrink-0 disabled:opacity-60"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                ) : (
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    className="w-4 h-4 block shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                )}
                <span>{signingIn ? 'Signing in…' : 'Sign in with Google'}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <span className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                Google Workspace connected{signedInEmail ? ` (${signedInEmail})` : ''}
              </span>
              <button
                type="button"
                onClick={() => void handleGoogleWorkspaceSignIn()}
                className="text-emerald-800 hover:underline font-medium"
              >
                Switch account
              </button>
            </div>
          )}

          {/* Explicit Confirmation Step before mutating Google Workspace */}
          {confirmStepOpen && effectiveToken && !result && (
            <div
              className="border-2 border-blue-200 bg-blue-50/70 rounded-xl p-4 space-y-3"
              data-testid="workspace-confirm-box"
            >
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-800 space-y-1">
                  <div className="font-semibold text-slate-900">
                    Confirm creation in {target === 'slides' ? 'Google Slides' : 'Google Docs'}?
                  </div>
                  <p>
                    This will create a brand-new{' '}
                    <strong>
                      {target === 'slides'
                        ? '10-slide Google Slides presentation (with presenter notes)'
                        : 'formatted Google Doc'}
                    </strong>{' '}
                    titled <strong>&ldquo;{title.trim() || DEFAULT_DECK_TITLE}&rdquo;</strong> in
                    your Google account. No existing files will be modified or deleted.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => setConfirmStepOpen(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => void handleConfirmCreate()}
                  data-testid="workspace-confirm-create-btn"
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg"
                >
                  {exporting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {exporting
                      ? `Writing to ${target === 'slides' ? 'Google Slides' : 'Google Docs'}…`
                      : `Confirm & Create in ${target === 'slides' ? 'Google Slides' : 'Google Docs'}`}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}

          {/* Success Result Card */}
          {result && (
            <div
              className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-3"
              data-testid="workspace-export-success"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-emerald-950">
                    Created in {result.kind === 'slides' ? 'Google Slides' : 'Google Docs'}!
                  </div>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    &ldquo;{result.title}&rdquo; ({result.slidesCreated} slides written with code
                    mappings &amp; speaker notes).
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={result.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in {result.kind === 'slides' ? 'Google Slides' : 'Google Docs'}</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100 rounded-lg transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedUrl ? 'Copied!' : 'Copy Link'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:text-slate-900"
          >
            Close
          </button>

          {effectiveToken && !confirmStepOpen && (
            <button
              type="button"
              disabled={exporting}
              onClick={() => {
                setResult(null);
                setConfirmStepOpen(true);
              }}
              data-testid="workspace-prepare-export-btn"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors"
            >
              {target === 'slides' ? (
                <Presentation className="w-4 h-4" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
              <span>
                {result
                  ? `Export Another Copy to ${target === 'slides' ? 'Slides' : 'Docs'}`
                  : `Create in ${target === 'slides' ? 'Google Slides' : 'Google Docs'}`}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
