import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { ApplicationRecord, CandidateProfile, ScoredJob, TailoredDocuments } from '../types';

interface TailorStudioViewProps {
  jobs: ScoredJob[];
  selectedJobId: string | null;
  profile: CandidateProfile;
  applications: ApplicationRecord[];
  tailoredCache: Record<string, TailoredDocuments>;
  onSelectJob: (jobId: string) => void;
  onGenerateTailored: (params: {
    jobId: string;
    language: 'EN' | 'DE';
    tone: 'German Formal' | 'Modern Tech' | 'Executive Concise';
  }) => Promise<TailoredDocuments>;
  onApplyWithTailored: (jobId: string, docs?: TailoredDocuments) => void;
}

export function TailorStudioView({
  jobs,
  selectedJobId,
  profile,
  applications,
  tailoredCache,
  onSelectJob,
  onGenerateTailored,
  onApplyWithTailored,
}: TailorStudioViewProps) {
  const activeJob = jobs.find((j) => j.id === selectedJobId) ?? jobs[0] ?? null;
  const existingApp = activeJob ? applications.find((a) => a.jobId === activeJob.id) : undefined;
  const cachedDocs = activeJob
    ? tailoredCache[activeJob.id] ?? existingApp?.tailoredDocs ?? null
    : null;

  const [language, setLanguage] = useState<'EN' | 'DE'>('EN');
  const [tone, setTone] = useState<'German Formal' | 'Modern Tech' | 'Executive Concise'>(
    'Modern Tech',
  );
  const [activeDocTab, setActiveDocTab] = useState<'resume' | 'cover-letter'>('resume');
  const [resumeDraft, setResumeDraft] = useState(cachedDocs?.tailoredResume ?? profile.masterResume);
  const [coverLetterDraft, setCoverLetterDraft] = useState(cachedDocs?.coverLetter ?? '');
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (cachedDocs) {
      setResumeDraft(cachedDocs.tailoredResume);
      setCoverLetterDraft(cachedDocs.coverLetter);
      setLanguage(cachedDocs.language);
      setTone(cachedDocs.tone);
    } else {
      setResumeDraft(profile.masterResume);
      setCoverLetterDraft('');
    }
    setErrorMsg(null);
  }, [activeJob?.id, cachedDocs, profile.masterResume]);

  if (!activeJob) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <p className="text-base font-semibold text-slate-900">No jobs available to tailor</p>
        <p className="text-sm text-slate-500 mt-1">Scan portals first to load European job postings.</p>
      </div>
    );
  }

  async function handleGenerate() {
    if (!activeJob) return;
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const result = await onGenerateTailored({
        jobId: activeJob.id,
        language,
        tone,
      });
      setResumeDraft(result.tailoredResume);
      setCoverLetterDraft(result.coverLetter);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not generate tailored documents. Check your API configuration.',
      );
    } finally {
      setIsGenerating(false);
    }
  }

  function handleCopy(label: string, text: string) {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 1800);
  }

  function handleDownload(filename: string, text: string) {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleSubmitPackage() {
    if (!activeJob) return;
    setSubmitting(true);
    try {
      const updatedDocs: TailoredDocuments | undefined = cachedDocs
        ? {
            ...cachedDocs,
            tailoredResume: resumeDraft,
            coverLetter: coverLetterDraft,
          }
        : coverLetterDraft.trim()
          ? {
              jobId: activeJob.id,
              language,
              tone,
              tailoredSummary: 'Custom edited application package',
              tailoredResume: resumeDraft,
              coverLetter: coverLetterDraft,
              atsKeywordsAdded: activeJob.match.matchedSkills,
              keyChanges: ['Manually reviewed and tailored for role'],
              estimatedAtsScore: activeJob.match.overallScore,
              generatedAt: new Date().toISOString(),
            }
          : undefined;
      await onApplyWithTailored(activeJob.id, updatedDocs);
    } finally {
      setSubmitting(false);
    }
  }

  const isApplied = existingApp && existingApp.stage !== 'Saved';

  return (
    <div className="space-y-6">
      {/* Control Bar: Target Job + Language (EN/DE Anschreiben) + Tone + Generate */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 no-print">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 flex-1">
            <div className="sm:col-span-6">
              <label htmlFor="tailor-job-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                Target Opening
              </label>
              <select
                id="tailor-job-select"
                value={activeJob.id}
                onChange={(e) => onSelectJob(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              >
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.company} — {j.title} ({j.match.overallScore}%)
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Anschreiben Language
              </span>
              <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
                {(['EN', 'DE'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setLanguage(lang)}
                    className={`flex-1 py-1 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      language === lang
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lang === 'EN' ? 'English' : 'Deutsch'}
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="tailor-tone-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                Writing Style
              </label>
              <select
                id="tailor-tone-select"
                value={tone}
                onChange={(e) =>
                  setTone(e.target.value as 'German Formal' | 'Modern Tech' | 'Executive Concise')
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-blue-600"
              >
                <option value="Modern Tech">Modern Tech (Berlin / Startups)</option>
                <option value="German Formal">German Formal (DIN 5008 / DAX)</option>
                <option value="Executive Concise">Executive Concise</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${isGenerating ? 'animate-spin' : ''}`} />
              {isGenerating ? 'Tailoring with AI…' : 'Generate Tailored CV & Letter'}
            </button>

            <button
              type="button"
              onClick={handleSubmitPackage}
              disabled={submitting}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                isApplied
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100/70'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {isApplied ? <Check className="w-4 h-4" /> : <ExternalLink className="w-4 h-4" />}
              {isApplied ? `Confirmed (${existingApp.stage})` : 'Detail Apply & Confirm'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Role: <strong className="text-slate-800">{activeJob.title}</strong> at {activeJob.company}
            </span>
            <span aria-hidden="true">·</span>
            <span>{activeJob.location}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-blue-700 font-medium">
              Match {activeJob.match.overallScore}%
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <a
              href={activeJob.applyUrl || activeJob.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              Direct Apply URL
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            {activeJob.companyCareersUrl && (
              <a
                href={activeJob.companyCareersUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-blue-700 hover:underline whitespace-nowrap"
              >
                Company Careers
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>

        {errorMsg && (
          <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Main Editor + ATS Insights Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Document Editor */}
        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 no-print">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setActiveDocTab('resume')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeDocTab === 'resume'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tailored Resume (CV)
              </button>
              <button
                type="button"
                onClick={() => setActiveDocTab('cover-letter')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeDocTab === 'cover-letter'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cover Letter / Anschreiben ({language})
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    activeDocTab,
                    activeDocTab === 'resume' ? resumeDraft : coverLetterDraft,
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md whitespace-nowrap"
              >
                {copiedField === activeDocTab ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedField === activeDocTab ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleDownload(
                    `${activeJob.company.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${
                      activeDocTab === 'resume' ? 'resume' : `anschreiben-${language.toLowerCase()}`
                    }.txt`,
                    activeDocTab === 'resume' ? resumeDraft : coverLetterDraft,
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download .txt
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Print PDF
              </button>
            </div>
          </div>

          <div className="p-5">
            {activeDocTab === 'resume' ? (
              <div>
                <label htmlFor="tailored-resume-editor" className="sr-only">
                  Tailored Resume Content
                </label>
                <textarea
                  id="tailored-resume-editor"
                  value={resumeDraft}
                  onChange={(e) => setResumeDraft(e.target.value)}
                  rows={22}
                  className="w-full font-mono text-xs leading-relaxed text-slate-800 bg-slate-50/50 border border-slate-200 rounded-lg p-4 focus:outline-none focus:border-blue-600 resize-y"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="tailored-cover-letter-editor" className="sr-only">
                  Tailored Cover Letter or Anschreiben Content
                </label>
                {coverLetterDraft ? (
                  <textarea
                    id="tailored-cover-letter-editor"
                    value={coverLetterDraft}
                    onChange={(e) => setCoverLetterDraft(e.target.value)}
                    rows={22}
                    className="w-full text-sm leading-relaxed text-slate-800 bg-slate-50/50 border border-slate-200 rounded-lg p-5 focus:outline-none focus:border-blue-600 resize-y"
                  />
                ) : (
                  <div className="border border-dashed border-slate-300 rounded-lg p-10 text-center">
                    <FileText className="w-6 h-6 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold text-slate-900 mt-3">
                      Ready to draft your {language === 'DE' ? 'German Anschreiben' : 'European Cover Letter'}
                    </p>
                    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                      Click “Generate Tailored CV &amp; Letter” to align your master resume with {activeJob.company}’s ATS keywords and generate a ready-to-send letter.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right panel: Tailoring Audit & German Recruiter Checklist */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5 no-print">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">ATS &amp; Tailoring Breakdown</h3>
            <p className="text-xs text-slate-500 mt-1">
              {cachedDocs
                ? `Generated ${new Date(cachedDocs.generatedAt).toLocaleTimeString()} · ${cachedDocs.tone} (${cachedDocs.language})`
                : 'Click Generate to run Gemini 4 optimization against this exact role.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 border-t border-slate-200 pt-4">
            <div>
              <div className="text-xs text-slate-500">Estimated ATS Fit</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-blue-700 mt-0.5">
                {cachedDocs ? `${cachedDocs.estimatedAtsScore}%` : `${activeJob.match.profileScore}%`}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Culture Alignment</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {activeJob.match.cultureScore}%
              </div>
            </div>
          </div>

          {cachedDocs ? (
            <>
              <div className="border-t border-slate-200 pt-4 space-y-2">
                <h4 className="text-xs font-semibold text-slate-900">Targeted Executive Summary</h4>
                <p className="text-xs text-slate-600 leading-relaxed">{cachedDocs.tailoredSummary}</p>
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-2">
                <h4 className="text-xs font-semibold text-slate-900">Keywords Woven Into CV</h4>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {cachedDocs.atsKeywordsAdded.join(' · ')}
                </p>
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-2">
                <h4 className="text-xs font-semibold text-slate-900">Key Optimization Changes</h4>
                <ul className="text-xs text-slate-600 space-y-1.5 list-disc list-inside">
                  {cachedDocs.keyChanges.map((change) => (
                    <li key={change}>{change}</li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <div className="border-t border-slate-200 pt-4 space-y-2.5 text-xs text-slate-600">
              <h4 className="font-semibold text-slate-900">Target Role Keywords</h4>
              <p>{activeJob.skills.join(' · ')}</p>
              {activeJob.match.missingSkills.length > 0 && (
                <p className="text-amber-700">
                  Gap keywords to highlight: {activeJob.match.missingSkills.join(', ')}
                </p>
              )}
              <h4 className="font-semibold text-slate-900 pt-2">German Market Standards Applied</h4>
              <ul className="space-y-1 list-disc list-inside">
                <li>Explicit EU Blue Card / Anabin H+ eligibility framing</li>
                <li>DIN 5008 business letter etiquette for German Anschreiben</li>
                <li>Quantified impact bullets prioritized for ATS parsers</li>
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
