import React, { useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  Lock,
  LogOut,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CandidateProfile,
  GermanyMarketSnapshot,
  GermanLevel,
  ScoredJob,
} from '../types';
import { StoredCvMetadata } from '../firebase';
import { scoreGermanyRoleForProfile } from '../utils/germanyMarketInsights';
import { formatCityCountry } from '../utils/germanySeniorMarket';

interface CvMatchModalProps {
  open: boolean;
  user: User | null;
  authLoading: boolean;
  authError: string | null;
  profile: CandidateProfile;
  cvMeta: StoredCvMetadata | null;
  germanyMarket: GermanyMarketSnapshot | null;
  scoredJobs: ScoredJob[];
  onClose: () => void;
  onSignInWithGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSavePrivateCvProfile: (profile: CandidateProfile, meta: StoredCvMetadata) => Promise<void>;
  onDeletePrivateCvProfile: () => Promise<void>;
  onJumpToGermanyMatches: () => void;
}

const GERMAN_LEVEL_OPTIONS: GermanLevel[] = [
  'None (English Only)',
  'A2',
  'B1',
  'B2',
  'C1',
  'Native',
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

export function CvMatchModal({
  open,
  user,
  authLoading,
  authError,
  profile,
  cvMeta,
  germanyMarket,
  scoredJobs,
  onClose,
  onSignInWithGoogle,
  onSignOut,
  onSavePrivateCvProfile,
  onDeletePrivateCvProfile,
  onJumpToGermanyMatches,
}: CvMatchModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Draft parsed profile ready for review & saving
  const [draftProfile, setDraftProfile] = useState<CandidateProfile | null>(null);
  const [draftMeta, setDraftMeta] = useState<StoredCvMetadata | null>(null);

  const activePreviewProfile = draftProfile ?? profile;

  const topGermanyMatches = useMemo(() => {
    if (!germanyMarket) return [];
    const list: Array<{
      company: string;
      title: string;
      cityCountry: string;
      applyUrl: string;
      languageRequired: string;
      visaStatus: string;
      fitPercent: number;
      matchedStack: string[];
      hasHardBlocker: boolean;
    }> = [];
    for (const comp of germanyMarket.companies) {
      for (const role of comp.roles) {
        const fit = scoreGermanyRoleForProfile(role, activePreviewProfile);
        if (fit.hasHardBlocker) continue;
        list.push({
          company: comp.company,
          title: role.title,
          cityCountry: formatCityCountry(role.city, role.country),
          applyUrl: role.applyUrl,
          languageRequired: role.languageRequired,
          visaStatus: role.visaStatus,
          fitPercent: fit.fitPercent,
          matchedStack: fit.matchedStack,
          hasHardBlocker: fit.hasHardBlocker,
        });
      }
    }
    return list
      .sort((a, b) => {
        if (b.fitPercent !== a.fitPercent) return b.fitPercent - a.fitPercent;
        const aVisa = a.visaStatus === 'verified-sponsored' ? 0 : 1;
        const bVisa = b.visaStatus === 'verified-sponsored' ? 0 : 1;
        return aVisa - bVisa;
      })
      .slice(0, 6);
  }, [germanyMarket, activePreviewProfile]);

  const topFeedMatches = useMemo(() => scoredJobs.slice(0, 4), [scoredJobs]);

  if (!open) return null;

  async function handleGoogleClick() {
    setErrorMsg(null);
    setSigningIn(true);
    try {
      await onSignInWithGoogle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSigningIn(false);
    }
  }

  async function runCvParse(payload: {
    fileName: string;
    mimeType: string;
    base64Data?: string;
    textContent?: string;
  }) {
    setErrorMsg(null);
    setStatusMsg(null);
    setParsing(true);
    try {
      const res = await fetch('/api/cv/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not parse CV.');
      }

      const parsed = data.parsedProfile as Partial<CandidateProfile>;
      const merged: CandidateProfile = {
        ...profile,
        fullName: parsed.fullName || user?.displayName || profile.fullName,
        headline: parsed.headline || profile.headline,
        email: parsed.email || user?.email || profile.email,
        phone: parsed.phone ?? '',
        currentLocation: parsed.currentLocation || profile.currentLocation,
        linkedinUrl: parsed.linkedinUrl ?? '',
        resumePdfUrl: '',
        avatarUrl: user?.photoURL || profile.avatarUrl || '',
        yearsExperience:
          typeof parsed.yearsExperience === 'number' ? parsed.yearsExperience : profile.yearsExperience,
        germanLevel: parsed.germanLevel || profile.germanLevel,
        needsVisaSponsorship:
          typeof parsed.needsVisaSponsorship === 'boolean'
            ? parsed.needsVisaSponsorship
            : profile.needsVisaSponsorship,
        skills:
          Array.isArray(parsed.skills) && parsed.skills.length > 0 ? parsed.skills : profile.skills,
        targetRoles:
          Array.isArray(parsed.targetRoles) && parsed.targetRoles.length > 0
            ? parsed.targetRoles
            : profile.targetRoles,
        targetCities:
          Array.isArray(parsed.targetCities) && parsed.targetCities.length > 0
            ? parsed.targetCities
            : profile.targetCities,
        masterResume: parsed.masterResume || profile.masterResume,
      };
      const meta: StoredCvMetadata = {
        cvFileName: data.cvFileName || payload.fileName,
        cvMimeType: data.cvMimeType || payload.mimeType,
        cvUploadedAt: data.parsedAt || new Date().toISOString(),
      };

      setDraftProfile(merged);
      setDraftMeta(meta);
      setStatusMsg(
        `Extracted ${merged.skills.length} skills & ${merged.yearsExperience} yrs experience from "${meta.cvFileName}". Review below and save to your private account.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to analyze CV.');
    } finally {
      setParsing(false);
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('CV file must be 5 MB or smaller.');
      return;
    }

    const lower = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
    const isText =
      file.type.startsWith('text/') || lower.endsWith('.txt') || lower.endsWith('.md');

    if (!isPdf && !isText) {
      setErrorMsg('Please upload a PDF (.pdf) or plain text (.txt, .md) CV.');
      return;
    }

    if (isText) {
      const textContent = await file.text();
      await runCvParse({
        fileName: file.name,
        mimeType: 'text/plain',
        textContent,
      });
    } else {
      const base64Data = await fileToBase64(file);
      await runCvParse({
        fileName: file.name,
        mimeType: 'application/pdf',
        base64Data,
      });
    }
  }

  async function handleParsePastedText() {
    if (pastedText.trim().length < 40) {
      setErrorMsg('Please paste at least a short CV summary (40+ characters).');
      return;
    }
    await runCvParse({
      fileName: 'pasted-cv.txt',
      mimeType: 'text/plain',
      textContent: pastedText.trim(),
    });
  }

  async function handleSaveDraft() {
    if (!draftProfile || !draftMeta) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await onSavePrivateCvProfile(draftProfile, draftMeta);
      setStatusMsg('Saved privately to your Google account. All Germany & EU match scores are now personalized to your CV.');
      setDraftProfile(null);
      setDraftMeta(null);
      setShowPasteBox(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save CV profile to Firestore.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveCv() {
    setDeleting(true);
    setErrorMsg(null);
    try {
      await onDeletePrivateCvProfile();
      setDraftProfile(null);
      setDraftMeta(null);
      setStatusMsg('Deleted your private CV profile from Firebase.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete private CV profile.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cv-match-modal-title"
      data-testid="cv-match-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="cv-match-modal-title"
              className="text-base font-semibold text-slate-900 flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-blue-700 shrink-0" />
              Private CV Upload &amp; Best-Match Finder
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Sign in with Google to store your CV strictly in your own private account — never in the Git repository.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CV match modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {(errorMsg || authError) && (
            <div
              role="alert"
              className="bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5 text-xs text-rose-800"
            >
              {errorMsg || authError}
            </div>
          )}

          {statusMsg && (
            <div
              role="status"
              className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {!user ? (
            /* Signed-out Gate */
            <div className="border border-slate-200 rounded-xl p-6 text-center space-y-4 bg-slate-50/60">
              <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="text-sm font-semibold text-slate-900">
                  Sign in with Google to upload your CV privately
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Upload a PDF or text CV and KarriereFlow extracts your tech stack, seniority, German level, and visa track to score every live German &amp; European opening — stored strictly under your private Google UID with zero personal data in code.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleGoogleClick()}
                disabled={signingIn || authLoading}
                data-testid="google-signin-btn"
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                {signingIn ? 'Opening Google Sign-In…' : 'Continue with Google'}
              </button>
              <p className="text-[11px] text-slate-400">
                Protected by owner-only Firebase Authentication &amp; Firestore security rules.
              </p>
            </div>
          ) : (
            /* Signed-in CV Upload + Best Matches */
            <>
              {/* Account Bar */}
              <div className="flex items-center justify-between gap-3 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="flex items-center gap-3 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Google User'}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-blue-700 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                      {(user.displayName || user.email || 'U').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {user.displayName || 'Signed in with Google'}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {user.email} · Private Firestore Profile
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  data-testid="google-signout-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 bg-white rounded-lg whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>

              {/* Upload Zone */}
              <div className="border border-dashed border-slate-300 rounded-xl p-5 bg-white space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {cvMeta?.cvFileName ? 'Replace or Re-scan Your CV' : 'Upload Your CV (PDF or TXT)'}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {cvMeta?.cvFileName ? (
                        <>
                          Active private CV:{' '}
                          <span className="font-medium text-slate-800">{cvMeta.cvFileName}</span>
                        </>
                      ) : (
                        'Max 5 MB · Parsed in memory via Gemini and saved only to your private account.'
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.txt,.md,application/pdf,text/plain"
                      onChange={(e) => void handleFileChange(e)}
                      className="hidden"
                      data-testid="cv-file-input"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={parsing}
                      data-testid="cv-upload-btn"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {parsing ? 'Analyzing CV…' : 'Upload PDF / TXT'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPasteBox((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Paste Text
                    </button>
                  </div>
                </div>

                {showPasteBox && (
                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <textarea
                      rows={5}
                      value={pastedText}
                      onChange={(e) => setPastedText(e.target.value)}
                      placeholder="Paste your CV text here to extract skills, seniority, and language level…"
                      className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => void handleParsePastedText()}
                        disabled={parsing}
                        className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg"
                      >
                        {parsing ? 'Parsing…' : 'Extract Skills & Match'}
                      </button>
                    </div>
                  </div>
                )}

                {cvMeta?.cvFileName && !draftProfile && (
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-500">
                      Profile active:{' '}
                      <strong className="text-slate-800">{profile.skills.length} skills</strong> ·{' '}
                      <strong className="text-slate-800">{profile.yearsExperience} yrs</strong> ·{' '}
                      <strong className="text-slate-800">{profile.germanLevel}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleRemoveCv()}
                      disabled={deleting}
                      className="inline-flex items-center gap-1 text-rose-700 hover:underline font-medium"
                    >
                      <Trash2 className="w-3 h-3" />
                      {deleting ? 'Removing…' : 'Delete Saved CV'}
                    </button>
                  </div>
                )}
              </div>

              {/* Draft Review & Save Panel */}
              {draftProfile && draftMeta && (
                <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-blue-900">
                      Parsed CV Preview — Review Before Saving
                    </h4>
                    <span className="text-[11px] text-blue-700 font-mono">
                      {draftMeta.cvFileName}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <label className="block">
                      <span className="text-slate-600 font-medium">Full Name</span>
                      <input
                        type="text"
                        value={draftProfile.fullName}
                        onChange={(e) =>
                          setDraftProfile({ ...draftProfile, fullName: e.target.value })
                        }
                        className="mt-1 w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900"
                      />
                    </label>
                    <label className="block">
                      <span className="text-slate-600 font-medium">German Proficiency</span>
                      <select
                        value={draftProfile.germanLevel}
                        onChange={(e) =>
                          setDraftProfile({
                            ...draftProfile,
                            germanLevel: e.target.value as GermanLevel,
                          })
                        }
                        className="mt-1 w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900"
                      >
                        {GERMAN_LEVEL_OPTIONS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="text-slate-600 font-medium">Headline</span>
                      <input
                        type="text"
                        value={draftProfile.headline}
                        onChange={(e) =>
                          setDraftProfile({ ...draftProfile, headline: e.target.value })
                        }
                        className="mt-1 w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900"
                      />
                    </label>
                    <label className="inline-flex items-center gap-2 sm:col-span-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftProfile.needsVisaSponsorship}
                        onChange={(e) =>
                          setDraftProfile({
                            ...draftProfile,
                            needsVisaSponsorship: e.target.checked,
                          })
                        }
                        className="rounded border-slate-300 text-blue-700"
                      />
                      <span className="text-slate-700 font-medium">
                        Need Visa Sponsorship / EU Blue Card (caps local-only roles)
                      </span>
                    </label>
                  </div>

                  <div className="text-xs">
                    <span className="text-slate-600 font-medium">
                      Extracted Skills ({draftProfile.skills.length}):
                    </span>
                    <div className="mt-1 text-slate-800 leading-relaxed">
                      {draftProfile.skills.slice(0, 18).join(' · ')}
                      {draftProfile.skills.length > 18 && ` +${draftProfile.skills.length - 18} more`}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftProfile(null);
                        setDraftMeta(null);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveDraft()}
                      disabled={saving}
                      data-testid="save-cv-profile-btn"
                      className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-400 rounded-lg"
                    >
                      {saving ? 'Saving Privately…' : 'Save Private CV & Find Best Matches'}
                    </button>
                  </div>
                </div>
              )}

              {/* Instant Personalized Best Matches Preview */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Top Eligible Matches for {activePreviewProfile.fullName} (No German/Residency Blockers)
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToGermanyMatches();
                      onClose();
                    }}
                    className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                  >
                    Explore All in Germany Market →
                  </button>
                </div>

                {topGermanyMatches.length > 0 ? (
                  <ul className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
                    {topGermanyMatches.map((m, idx) => (
                      <li
                        key={`${m.company}-${m.title}-${idx}`}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{m.title}</div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            <span className="font-medium text-slate-700">{m.company}</span>
                            {' · '}
                            {m.cityCountry}
                            {' · '}
                            <span className="text-emerald-700 font-medium">{m.languageRequired}</span>
                            {m.visaStatus === 'verified-sponsored' && (
                              <span className="text-emerald-700 font-medium"> · Visa ✓</span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono tabular-nums font-semibold text-emerald-700">
                            {m.fitPercent}% fit
                          </span>
                          <a
                            href={m.applyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-700 font-medium hover:underline"
                          >
                            Apply
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <ul className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
                    {topFeedMatches.map((job) => (
                      <li
                        key={job.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{job.title}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {job.company} · {job.location}
                          </div>
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-emerald-700 shrink-0">
                          {job.match.overallScore}% match
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
