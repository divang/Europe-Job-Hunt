import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ApplicationRecord, PortalSource, ScanResultSummary, ScoredJob } from '../types';
import { formatSalaryEur } from '../utils/matching';
import { isStrongMatchJob } from '../utils/visaAudit';

interface JobFeedViewProps {
  jobs: ScoredJob[];
  portals: PortalSource[];
  applications: ApplicationRecord[];
  lastScan: ScanResultSummary | null;
  applyingJobId: string | null;
  deepScanningJobId: string | null;
  onOpenApplyModal: (jobId: string) => void;
  onSaveJob: (jobId: string) => void;
  onTailorJob: (jobId: string) => void;
  onDeepScanJob: (jobId: string) => void;
  onOpenPortals: () => void;
}

type FeedFilter = 'strong-match' | 'all' | 'not-mentioned' | 'restricted' | 'remote' | 'english';

export function JobFeedView({
  jobs,
  portals,
  applications,
  lastScan,
  applyingJobId,
  deepScanningJobId,
  onOpenApplyModal,
  onSaveJob,
  onTailorJob,
  onDeepScanJob,
  onOpenPortals,
}: JobFeedViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FeedFilter>('strong-match');
  const [portalFilter, setPortalFilter] = useState<string>('all');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(jobs[0]?.id ?? null);
  const [copiedUrlId, setCopiedUrlId] = useState<string | null>(null);

  const appByJobId = useMemo(() => {
    const map = new Map<string, ApplicationRecord>();
    for (const app of applications) {
      map.set(app.jobId, app);
    }
    return map;
  }, [applications]);

  const strongMatchCount = useMemo(() => jobs.filter((j) => isStrongMatchJob(j)).length, [jobs]);
  const restrictedCount = useMemo(
    () => jobs.filter((j) => j.visaAudit?.status === 'restricted-local').length,
    [jobs],
  );
  const notMentionedCount = useMemo(
    () => jobs.filter((j) => !j.visaAudit || j.visaAudit.status === 'not-mentioned').length,
    [jobs],
  );

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return jobs.filter((job) => {
      if (portalFilter !== 'all' && job.portalId !== portalFilter) return false;
      if (activeFilter === 'strong-match' && !isStrongMatchJob(job)) return false;
      if (activeFilter === 'restricted' && job.visaAudit?.status !== 'restricted-local') return false;
      if (
        activeFilter === 'not-mentioned' &&
        job.visaAudit &&
        job.visaAudit.status !== 'not-mentioned'
      ) {
        return false;
      }
      if (activeFilter === 'english' && job.germanRequired !== 'None (English Only)') return false;
      if (activeFilter === 'remote' && job.workMode !== 'Remote') return false;

      if (q) {
        const hay = `${job.title} ${job.company} ${job.location} ${job.portalName} ${job.skills.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [jobs, searchQuery, activeFilter, portalFilter]);

  function handleCopyUrl(jobId: string, url: string) {
    navigator.clipboard?.writeText(url);
    setCopiedUrlId(jobId);
    setTimeout(() => setCopiedUrlId((curr) => (curr === jobId ? null : curr)), 1800);
  }

  const selectedJob = useMemo(() => {
    return (
      filteredJobs.find((j) => j.id === selectedJobId) ??
      filteredJobs[0] ??
      null
    );
  }, [filteredJobs, selectedJobId]);

  const enabledPortalsCount = portals.filter((p) => p.enabled).length;
  const verifiedVisaCount = jobs.filter((j) => j.visaAudit?.status === 'verified-sponsored').length;

  return (
    <div className="space-y-6">
      {/* Top KPI summary strip — flat architectural hairline container, tabular numerals */}
      <section aria-label="Job search overview" className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Strong Match (Visa Verified)</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
              {strongMatchCount}
            </span>
            <span className="text-xs text-slate-500">
              explicit sponsorship &amp; ≥80% fit
            </span>
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Aggregated Roles</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {jobs.length}
            </span>
            <span className="text-xs text-slate-500">
              across {enabledPortalsCount} active portals
            </span>
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Deep-Scan Content Audit</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-blue-700 font-mono tabular-nums">
              {verifiedVisaCount}
            </span>
            <span className="text-xs text-slate-500">
              confirmed · <span className="text-amber-700 font-medium">{restrictedCount} restricted</span>
            </span>
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Confirmed Applications</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {applications.filter((a) => a.stage !== 'Saved').length}
            </span>
            <span className="text-xs text-slate-500">
              {applications.filter((a) => a.stage === 'Saved').length} saved drafts
            </span>
          </div>
        </div>
      </section>

      {lastScan && (
        <div
          role="status"
          className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm"
        >
          <div className="text-slate-700">
            <span className="font-semibold text-slate-900">Deep scan complete:</span>{' '}
            checked <span className="font-mono tabular-nums font-medium">{lastScan.scannedPortals}</span> portals, deep-scanned{' '}
            <span className="font-mono tabular-nums font-medium">{lastScan.liveScrapedCount}</span> full job descriptions ({lastScan.newJobsCount} newly added, {lastScan.notificationsTriggered} alerts triggered).
          </div>
          <button
            type="button"
            onClick={onOpenPortals}
            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
          >
            Inspect portal logs
          </button>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Job feed filters"
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
        >
          {(
            [
              { id: 'strong-match', label: `Strong Match (${strongMatchCount})` },
              { id: 'all', label: `All (${jobs.length})` },
              { id: 'not-mentioned', label: `Unverified (${notMentionedCount})` },
              { id: 'restricted', label: `Restricted (${restrictedCount})` },
              { id: 'remote', label: 'Remote EU' },
              { id: 'english', label: 'English' },
            ] as Array<{ id: FeedFilter; label: string }>
          ).map((tab) => {
            const isActive = activeFilter === tab.id;
            const isStrongTab = tab.id === 'strong-match';
            const isRestrictedTab = tab.id === 'restricted';
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700 ${
                  isActive
                    ? isStrongTab
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : isRestrictedTab
                        ? 'bg-amber-700 text-white shadow-xs'
                        : 'bg-white text-slate-900 shadow-xs'
                    : isStrongTab
                      ? 'text-emerald-800 hover:bg-emerald-50/70'
                      : isRestrictedTab && restrictedCount > 0
                        ? 'text-amber-800 hover:bg-amber-50/70'
                        : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          <div className="relative">
            <label htmlFor="job-search-input" className="sr-only">
              Search jobs by title, company, city, or skill
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="job-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Berlin, Java, Kafka…"
              className="w-full sm:w-52 pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="portal-filter-select" className="sr-only">
              Filter by job portal
            </label>
            <select
              id="portal-filter-select"
              value={portalFilter}
              onChange={(e) => setPortalFilter(e.target.value)}
              className="w-full sm:w-44 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-600"
            >
              <option value="all">All Portals ({portals.length})</option>
              {portals.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Contextual strip for Strong Match / Restricted tabs */}
      {activeFilter === 'strong-match' && (
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              <strong>Strong Match criteria:</strong> Full job page text explicitly confirms{' '}
              <strong>Visa Sponsorship or Relocation Support</strong>, zero local-residency restrictions detected, and ≥80% profile match.
            </span>
          </div>
          {restrictedCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveFilter('restricted')}
              className="font-medium text-amber-800 hover:underline whitespace-nowrap shrink-0"
            >
              View {restrictedCount} excluded local-only role{restrictedCount > 1 ? 's' : ''}
            </button>
          )}
        </div>
      )}

      {activeFilter === 'restricted' && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-xl px-4 py-2.5 flex items-center gap-2 text-xs text-amber-900">
          <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            <strong>Excluded from Strong Match:</strong> Deep content scan found local residency, specific country eligibility, or no-sponsorship conditions inside these job descriptions.
          </span>
        </div>
      )}

      {/* Main Split Workspace: Prioritized Listings List + Selected Role Deep Breakdown */}
      {filteredJobs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-base font-semibold text-slate-900">No job listings match your current filters</p>
          <p className="text-sm text-slate-500 mt-1">
            Try clearing your search keyword or switching back to all portals.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setActiveFilter('all');
              setPortalFilter('all');
            }}
            className="mt-4 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left column: Prioritized Job Feed */}
          <div
            className="xl:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden"
            data-testid="job-feed-list"
          >
            {filteredJobs.map((job) => {
              const isSelected = selectedJob?.id === job.id;
              const existingApp = appByJobId.get(job.id);
              const isConfirmedApplied = Boolean(existingApp && existingApp.stage !== 'Saved');
              const isSavedDraft = Boolean(existingApp && existingApp.stage === 'Saved');
              const isBusy = applyingJobId === job.id;
              const directUrl = job.applyUrl || job.sourceUrl;
              const isDirect = job.urlType === 'direct-posting';

              return (
                <article
                  key={job.id}
                  className={`p-5 transition-colors ${
                    isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span className="font-semibold text-slate-800">{job.company}</span>
                        <span aria-hidden="true">·</span>
                        <span>{job.location}</span>
                        <span aria-hidden="true">·</span>
                        <span>{job.workMode}</span>
                        <span aria-hidden="true">·</span>
                        <span className={isDirect ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                          {isDirect ? 'Direct Job URL' : 'Portal Search'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedJobId(job.id)}
                        className="mt-1 text-left text-base font-semibold text-slate-900 hover:text-blue-700 transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 rounded block"
                      >
                        {job.title}
                      </button>

                      <div className="mt-2 flex items-center flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span className="font-mono tabular-nums font-medium text-slate-900">
                          {formatSalaryEur(job.salaryMinEur, job.salaryMaxEur)}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          /
                        </span>
                        {job.visaAudit?.status === 'verified-sponsored' ? (
                          <span className="text-emerald-700 font-medium">
                            Visa &amp; Relocation Confirmed ✓
                          </span>
                        ) : job.visaAudit?.status === 'restricted-local' ? (
                          <span className="text-amber-700 font-medium">
                            Local Residency Condition ⚠
                          </span>
                        ) : (
                          <span className="text-slate-500">Visa Not Mentioned in JD</span>
                        )}
                        <span aria-hidden="true" className="text-slate-300">
                          /
                        </span>
                        <span>German: {job.germanRequired}</span>
                      </div>

                      <div className="mt-2 flex items-center flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="line-clamp-1">{job.skills.join(' · ')}</span>
                      </div>

                      <div className="mt-2 flex items-center flex-wrap gap-x-3 gap-y-1 text-xs">
                        <a
                          href={directUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline whitespace-nowrap"
                        >
                          Direct Apply URL
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        {job.companyCareersUrl && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <a
                              href={job.companyCareersUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-blue-700 hover:underline whitespace-nowrap"
                            >
                              Company Careers
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Right side score & detail-apply confirmation actions */}
                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                      <div className="text-left sm:text-right">
                        <div className="text-lg font-semibold font-mono tabular-nums text-blue-700 leading-none">
                          {job.match.overallScore}%
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                          Culture {job.match.cultureScore}%
                        </div>
                      </div>

                      <div className="flex items-center gap-2 mt-1">
                        <button
                          type="button"
                          onClick={() => onTailorJob(job.id)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
                        >
                          AI Tailor
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onOpenApplyModal(job.id)}
                          aria-label={
                            isConfirmedApplied
                              ? `Confirmed applied to ${job.title}`
                              : isSavedDraft
                                ? `Confirm submission for ${job.title}`
                                : `Detail Apply to ${job.title}`
                          }
                          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            isConfirmedApplied
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100/70'
                              : isSavedDraft
                                ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100/70'
                                : 'bg-blue-700 text-white hover:bg-blue-800'
                          }`}
                        >
                          {isConfirmedApplied ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {existingApp?.stage} ✓
                            </>
                          ) : isSavedDraft ? (
                            <>
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Confirm Apply
                            </>
                          ) : (
                            <>
                              <ExternalLink className="w-3.5 h-3.5" />
                              {isBusy ? 'Saving…' : 'Detail Apply'}
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Right column: Selected Job Match & Culture Deep Inspector */}
          {selectedJob && (
            <aside
              aria-label="Selected job details"
              className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 xl:sticky xl:top-22 space-y-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3 text-xs text-slate-500">
                  <div className="font-medium text-slate-700 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span>{selectedJob.company}</span>
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">{selectedJob.culture.companySize} employees</span>
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">
                      Glassdoor{' '}
                      <span className="font-mono tabular-nums">
                        {selectedJob.culture.glassdoorRating.toFixed(1)}
                      </span>
                    </span>
                  </div>
                  <a
                    href={selectedJob.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    {selectedJob.portalName}
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
                <h2 className="text-xl font-semibold text-slate-900 mt-1.5 leading-snug">
                  {selectedJob.title}
                </h2>
                <div className="mt-2 text-sm text-slate-600 flex items-center flex-wrap gap-x-2 gap-y-1">
                  <span>{selectedJob.location}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedJob.workMode}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {formatSalaryEur(selectedJob.salaryMinEur, selectedJob.salaryMaxEur)}
                  </span>
                </div>
              </div>

              {/* Action bar */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {(() => {
                  const existingApp = appByJobId.get(selectedJob.id);
                  const isConfirmedApplied = Boolean(existingApp && existingApp.stage !== 'Saved');
                  const isSaved = Boolean(existingApp && existingApp.stage === 'Saved');

                  return (
                    <>
                      <button
                        type="button"
                        disabled={applyingJobId === selectedJob.id}
                        onClick={() => onOpenApplyModal(selectedJob.id)}
                        className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                          isConfirmedApplied
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100/70'
                            : isSaved
                              ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100/70'
                              : 'bg-blue-700 text-white hover:bg-blue-800'
                        }`}
                      >
                        {isConfirmedApplied ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : isSaved ? (
                          <ShieldCheck className="w-4 h-4" />
                        ) : (
                          <ExternalLink className="w-4 h-4" />
                        )}
                        {isConfirmedApplied
                          ? `Confirmed (${existingApp?.stage})`
                          : isSaved
                            ? 'Open Apply URL & Confirm'
                            : 'Detail Apply & Confirm'}
                      </button>

                      <button
                        type="button"
                        onClick={() => onTailorJob(selectedJob.id)}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <FileText className="w-4 h-4 text-blue-700" />
                        Tailor CV &amp; Anschreiben
                      </button>

                      {!isConfirmedApplied && !isSaved && (
                        <button
                          type="button"
                          onClick={() => onSaveJob(selectedJob.id)}
                          aria-label={`Save ${selectedJob.title}`}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Bookmark className="w-4 h-4" />
                          Save Draft
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>

              {/* Full-Page Deep Content Visa & Relocation Audit (placed above fold for instant trust) */}
              {(() => {
                const audit = selectedJob.visaAudit;
                const status = audit?.status ?? (selectedJob.visaSponsorship ? 'verified-sponsored' : 'not-mentioned');
                const isDeepScanning = deepScanningJobId === selectedJob.id;
                return (
                  <div
                    className="border-t border-slate-200 pt-4 space-y-2.5"
                    data-testid="visa-audit-panel"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {status === 'verified-sponsored' ? (
                          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                        ) : status === 'restricted-local' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                        ) : (
                          <Search className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                        <h3 className="text-xs font-semibold text-slate-900">
                          Full-Page Visa &amp; Relocation Audit
                        </h3>
                      </div>

                      <button
                        type="button"
                        disabled={isDeepScanning}
                        onClick={() => onDeepScanJob(selectedJob.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3 h-3 ${isDeepScanning ? 'animate-spin' : ''}`} />
                        {isDeepScanning ? 'Scanning…' : 'Re-Scan Full Page'}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={
                          status === 'verified-sponsored'
                            ? 'font-medium text-emerald-700'
                            : status === 'restricted-local'
                              ? 'font-medium text-amber-800'
                              : 'font-medium text-slate-600'
                        }
                      >
                        {status === 'verified-sponsored'
                          ? `Verified (${audit?.matchedSignals.join(' · ') || 'Confirmed'})`
                          : status === 'restricted-local'
                            ? `Restricted (${audit?.matchedSignals.join(' · ') || 'Local Residency'})`
                            : 'Not Explicitly Mentioned in JD'}
                      </span>
                      {audit?.scannedCharCount ? (
                        <span className="text-slate-400 font-mono tabular-nums whitespace-nowrap shrink-0">
                          {audit.scannedCharCount.toLocaleString()} chars scanned
                        </span>
                      ) : null}
                    </div>

                    {audit && audit.restrictionQuotes.length > 0 && (
                      <div className="bg-amber-50 border-l-2 border-amber-600 rounded-r-lg px-3 py-2 space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-900">
                          Verbatim Condition Found on Job Page
                        </div>
                        {audit.restrictionQuotes.map((quote) => (
                          <blockquote key={quote} className="text-xs text-amber-950 italic leading-relaxed">
                            “{quote}”
                          </blockquote>
                        ))}
                        <p className="text-[11px] text-amber-800">
                          Excluded from Strong Match because of this residency or visa condition.
                        </p>
                      </div>
                    )}

                    {audit && audit.evidenceQuotes.length > 0 && (
                      <div className="bg-emerald-50/80 border-l-2 border-emerald-600 rounded-r-lg px-3 py-2 space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-900">
                          Verbatim Evidence Found on Job Page
                        </div>
                        {audit.evidenceQuotes.map((quote) => (
                          <blockquote key={quote} className="text-xs text-emerald-950 italic leading-relaxed">
                            “{quote}”
                          </blockquote>
                        ))}
                      </div>
                    )}

                    {status === 'not-mentioned' && (
                      <p className="text-xs text-slate-500 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                        No explicit visa sponsorship, relocation package, or local-residency restriction appeared in the full job text. Click <strong>Re-Scan Full Page</strong> to re-fetch live or confirm with the recruiter.
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* Direct Detail Apply URL & External Submission Verification */}
              {(() => {
                const directUrl = selectedJob.applyUrl || selectedJob.sourceUrl;
                const isDirect = selectedJob.urlType === 'direct-posting';
                const existingApp = appByJobId.get(selectedJob.id);
                return (
                  <div className="border-t border-slate-200 pt-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        Direct Detail Apply URL
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          isDirect ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {isDirect ? 'Verified Individual Posting ✓' : 'Portal Search Page'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-1.5">
                      <code
                        className="flex-1 min-w-0 text-xs font-mono text-slate-800 truncate px-2"
                        title={directUrl}
                      >
                        {directUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopyUrl(selectedJob.id, directUrl)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0"
                      >
                        {copiedUrlId === selectedJob.id ? (
                          <Check className="w-3 h-3 text-emerald-700" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        {copiedUrlId === selectedJob.id ? 'Copied' : 'Copy'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <a
                        href={directUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50/70 border border-blue-200 hover:bg-blue-100/70 rounded-md transition-colors whitespace-nowrap"
                      >
                        Open Direct Apply Page
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      {selectedJob.companyCareersUrl && (
                        <a
                          href={selectedJob.companyCareersUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
                        >
                          {selectedJob.company} Careers
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>

                    {existingApp?.submissionConfirmed ? (
                      <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                        <strong>Submission Confirmed</strong>
                        {existingApp.confirmedAt
                          ? ` on ${new Date(existingApp.confirmedAt).toLocaleDateString('en-GB', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}`
                          : ''}
                        {existingApp.confirmationRef ? ` · Ref: ${existingApp.confirmationRef}` : ''}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 leading-relaxed">
                        <strong>Confirmation required:</strong> Open the direct URL above to submit your application on the employer’s site, then click <strong>Detail Apply &amp; Confirm</strong> to log your confirmation receipt and auto-schedule a 7-day follow-up.
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* Transparent Priority Breakdown */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Match &amp; Culture Priority Breakdown
                </h3>
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <div className="text-xs text-slate-500">Profile &amp; Skills</div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                      {selectedJob.match.profileScore}%
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Company Culture</div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-blue-700 mt-0.5">
                      {selectedJob.match.cultureScore}%
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Visa &amp; Relocation</div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-emerald-700 mt-0.5">
                      {selectedJob.match.relocationFitScore}%
                    </div>
                  </div>
                </div>

                {/* Culture Dimension Bars */}
                <div className="space-y-2 pt-1">
                  {(
                    [
                      ['Work-Life Balance', selectedJob.culture.workLifeBalance],
                      ['English Engineering Culture', selectedJob.culture.englishCulture],
                      ['Visa & Relocation Support', selectedJob.culture.visaRelocationSupport],
                      ['Remote / Hybrid Flexibility', selectedJob.culture.remoteFlexibility],
                    ] as Array<[string, number]>
                  ).map(([label, val]) => (
                    <div key={label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600">{label}</span>
                        <span className="font-mono tabular-nums text-slate-900 font-medium">{val}%</span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-700 rounded-full"
                          style={{ width: `${val}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <ul className="text-xs text-slate-600 space-y-1 pt-1 list-disc list-inside">
                  {selectedJob.culture.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </div>

              {/* Skills Alignment */}
              <div className="border-t border-slate-200 pt-4 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Skill Alignment</h3>
                <p className="text-xs text-slate-600">
                  <span className="font-medium text-emerald-700">Matched:</span>{' '}
                  {selectedJob.match.matchedSkills.length > 0
                    ? selectedJob.match.matchedSkills.join(' · ')
                    : 'General transferrable engineering skills'}
                </p>
                {selectedJob.match.missingSkills.length > 0 && (
                  <p className="text-xs text-slate-600">
                    <span className="font-medium text-amber-700">Address in tailored CV:</span>{' '}
                    {selectedJob.match.missingSkills.join(' · ')}
                  </p>
                )}
              </div>

              {/* Role Overview */}
              <div className="border-t border-slate-200 pt-4 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Role Summary</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {selectedJob.description}
                </p>
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
