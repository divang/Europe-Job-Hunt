import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Globe,
  RefreshCw,
  ScanSearch,
  Search,
} from 'lucide-react';
import {
  ApplicationRecord,
  CandidateProfile,
  CompanyStage,
  GermanyCompanyHiringSummary,
  GermanyMarketSnapshot,
  GermanyRoleSample,
  LinkedInDiscoveryResult,
  SeniorityTier,
} from '../types';
import { findMatchingApplication } from '../utils/applicationExport';
import {
  analyzeProfileSkillGaps,
  getCompanyGapSummary,
  isLanguageGapForProfile,
  isSkillCoveredByProfile,
  RoleFitScore,
  scoreGermanyRoleForProfile,
} from '../utils/germanyMarketInsights';
import {
  formatCityCountry,
  formatPostedAge,
  formatPostedDate,
} from '../utils/germanySeniorMarket';
import { ManualAppliedPrefill } from './ManualAppliedModal';

interface GermanyMarketViewProps {
  snapshot: GermanyMarketSnapshot | null;
  profile: CandidateProfile;
  applications: ApplicationRecord[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  deepScanningRoleUrl: string | null;
  linkedinScanning: boolean;
  linkedinResult: LinkedInDiscoveryResult | null;
  linkedinError: string | null;
  onRefresh: () => void;
  onDeepScanRole: (input: { applyUrl: string; company: string; title: string }) => void;
  onScanLinkedInCompanies: (input: { searchUrl: string; roleQuery: string }) => void;
  onMarkManualApplied: (prefill: ManualAppliedPrefill) => void;
}

type ViewMode = 'companies' | 'openings';
type TierFilter = 'all' | 'startups' | 'english-only' | SeniorityTier | 'visa-verified';
type SortMode = 'roles-desc' | 'best-fit' | 'freshest' | 'visa-first' | 'startups-first' | 'alpha';

interface ScoredGermanyOpening {
  id: string;
  company: string;
  companyStage: CompanyStage;
  careersUrl: string;
  sourceBoard: string;
  role: GermanyRoleSample;
  fit: RoleFitScore;
}

function formatRefreshTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return 'Just now';
  }
}

function formatCompanyCitiesColumn(cities: string[], country: string): string {
  if (!cities.length) return country;
  if (cities.length === 1) return formatCityCountry(cities[0], country);
  const visible = cities.slice(0, 2).join(' · ');
  const extra = cities.length > 2 ? ` +${cities.length - 2}` : '';
  return `${visible}${extra}, ${country}`;
}

function formatRoleLevelBreakdown(comp: GermanyCompanyHiringSummary): string {
  const parts: string[] = [];
  if (comp.softwareEngineerCount > 0) parts.push(`${comp.softwareEngineerCount} SE`);
  if (comp.seniorSeCount > 0) parts.push(`${comp.seniorSeCount} Sr`);
  if (comp.staffLeadCount > 0) parts.push(`${comp.staffLeadCount} Stf`);
  if (comp.principalCount > 0) parts.push(`${comp.principalCount} Prin`);
  if (comp.architectCount > 0) parts.push(`${comp.architectCount} Arch`);
  return parts.join(' · ');
}

function fitColorClass(fitPercent: number, hasHardBlocker = false): string {
  if (hasHardBlocker || fitPercent <= 38) return 'text-rose-700';
  if (fitPercent >= 80) return 'text-emerald-700';
  if (fitPercent >= 60) return 'text-blue-700';
  return 'text-amber-700';
}

export function GermanyMarketView({
  snapshot,
  profile,
  applications,
  loading,
  refreshing,
  error,
  deepScanningRoleUrl,
  linkedinScanning,
  linkedinResult,
  linkedinError,
  onRefresh,
  onDeepScanRole,
  onScanLinkedInCompanies,
  onMarkManualApplied,
}: GermanyMarketViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('companies');
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [skillFilter, setSkillFilter] = useState<string | null>(null);
  const [hideHardBlockers, setHideHardBlockers] = useState(false);
  const [onlyLinkedInCompanies, setOnlyLinkedInCompanies] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('roles-desc');
  const [expandedCompany, setExpandedCompany] = useState<string | null>(null);
  const [showAllOpenings, setShowAllOpenings] = useState(false);
  const [linkedinUrlInput, setLinkedinUrlInput] = useState(
    'https://www.linkedin.com/jobs/search-results/?keywords=germany',
  );
  const [linkedinRoleInput, setLinkedinRoleInput] = useState('Software Engineer');
  const [showLinkedInDetails, setShowLinkedInDetails] = useState(true);
  const resultsSectionRef = useRef<HTMLDivElement | null>(null);

  const linkedinCompanySet = useMemo(() => {
    const set = new Set<string>();
    if (linkedinResult) {
      for (const c of linkedinResult.discoveredCompanies) {
        set.add(c.company.trim().toLowerCase());
      }
    }
    return set;
  }, [linkedinResult]);

  const marketGapAnalysis = useMemo(() => {
    if (!snapshot) return null;
    return analyzeProfileSkillGaps(snapshot.companies, profile);
  }, [snapshot, profile]);

  const companyGapMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getCompanyGapSummary>>();
    if (!snapshot) return map;
    for (const comp of snapshot.companies) {
      map.set(comp.company, getCompanyGapSummary(comp, profile));
    }
    return map;
  }, [snapshot, profile]);

  const allScoredOpenings = useMemo<ScoredGermanyOpening[]>(() => {
    if (!snapshot) return [];
    const list: ScoredGermanyOpening[] = [];
    for (const comp of snapshot.companies) {
      comp.roles.forEach((role, idx) => {
        list.push({
          id: `${comp.company}::${role.title}::${role.city}::${idx}`,
          company: comp.company,
          companyStage: comp.companyStage,
          careersUrl: comp.careersUrl,
          sourceBoard: comp.sourceBoard,
          role,
          fit: scoreGermanyRoleForProfile(role, profile),
        });
      });
    }
    return list;
  }, [snapshot, profile]);

  const blockedOpeningsCount = useMemo(
    () => allScoredOpenings.filter((item) => item.fit.hasHardBlocker).length,
    [allScoredOpenings],
  );

  const handleSelectSkill = (skill: string) => {
    if (skillFilter === skill) {
      setSkillFilter(null);
      return;
    }
    setSkillFilter(skill);
    setViewMode('openings');
    setSortMode('best-fit');
    setShowAllOpenings(false);
    requestAnimationFrame(() => {
      resultsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const filteredCompanies = useMemo(() => {
    if (!snapshot) return [];
    const q = searchQuery.trim().toLowerCase();

    const list = snapshot.companies.filter((comp) => {
      if (tierFilter === 'startups' && comp.companyStage !== 'Startup / Scaleup') return false;
      if (tierFilter === 'english-only' && comp.englishFriendlyCount === 0) return false;
      if (tierFilter === 'Software Engineer' && comp.softwareEngineerCount === 0) return false;
      if (tierFilter === 'Senior SE' && comp.seniorSeCount === 0) return false;
      if (tierFilter === 'Staff / Lead' && comp.staffLeadCount === 0) return false;
      if (tierFilter === 'Principal / Distinguished' && comp.principalCount === 0) return false;
      if (tierFilter === 'Architect' && comp.architectCount === 0) return false;
      if (tierFilter === 'visa-verified' && comp.visaVerifiedCount === 0) return false;

      if (cityFilter !== 'all' && !comp.cities.includes(cityFilter)) return false;

      if (skillFilter) {
        if (skillFilter === 'German B2+') {
          if (!isLanguageGapForProfile(comp.languageRequired, profile.germanLevel)) return false;
        } else {
          const hasSkill =
            comp.topTechStack.includes(skillFilter) ||
            comp.roles.some((r) => r.techStack.includes(skillFilter));
          if (!hasSkill) return false;
        }
      }

      if (onlyLinkedInCompanies && linkedinCompanySet.size > 0) {
        if (!linkedinCompanySet.has(comp.company.trim().toLowerCase())) return false;
      }

      if (hideHardBlockers) {
        const hasEligibleRole = comp.roles.some(
          (r) => !scoreGermanyRoleForProfile(r, profile).hasHardBlocker,
        );
        if (!hasEligibleRole) return false;
      }

      if (q) {
        const hay = `${comp.company} ${comp.companyStage} ${comp.primaryDomain} ${comp.languageRequired} ${comp.topTechStack.join(' ')} ${comp.cities.join(' ')} ${comp.country} ${comp.sourceBoard} ${comp.roles.map((r) => r.title).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'best-fit') {
        const aGap = companyGapMap.get(a.company);
        const bGap = companyGapMap.get(b.company);
        const aFit = aGap?.bestRoleFitPercent ?? 0;
        const bFit = bGap?.bestRoleFitPercent ?? 0;
        if (bFit !== aFit) return bFit - aFit;
        const aStrong = aGap?.strongFitRolesCount ?? 0;
        const bStrong = bGap?.strongFitRolesCount ?? 0;
        if (bStrong !== aStrong) return bStrong - aStrong;
        return b.totalRoles - a.totalRoles;
      }
      if (sortMode === 'freshest') {
        const aAge = a.latestAgeDays ?? Number.MAX_SAFE_INTEGER;
        const bAge = b.latestAgeDays ?? Number.MAX_SAFE_INTEGER;
        if (aAge !== bAge) return aAge - bAge;
        return b.totalRoles - a.totalRoles;
      }
      if (sortMode === 'visa-first') {
        if (b.visaVerifiedCount !== a.visaVerifiedCount) return b.visaVerifiedCount - a.visaVerifiedCount;
        return b.totalRoles - a.totalRoles;
      }
      if (sortMode === 'startups-first') {
        const aS = a.companyStage === 'Startup / Scaleup' ? 0 : 1;
        const bS = b.companyStage === 'Startup / Scaleup' ? 0 : 1;
        if (aS !== bS) return aS - bS;
        return b.totalRoles - a.totalRoles;
      }
      if (sortMode === 'alpha') {
        return a.company.localeCompare(b.company);
      }
      if (b.totalRoles !== a.totalRoles) return b.totalRoles - a.totalRoles;
      return b.visaVerifiedCount - a.visaVerifiedCount;
    });
  }, [snapshot, tierFilter, cityFilter, skillFilter, hideHardBlockers, onlyLinkedInCompanies, linkedinCompanySet, searchQuery, sortMode, companyGapMap, profile]);

  const filteredOpenings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = allScoredOpenings.filter((item) => {
      const { role, fit } = item;
      if (tierFilter === 'startups' && item.companyStage !== 'Startup / Scaleup') return false;
      if (tierFilter === 'english-only' && fit.hasLanguageGap) return false;
      if (
        (tierFilter === 'Software Engineer' ||
          tierFilter === 'Senior SE' ||
          tierFilter === 'Staff / Lead' ||
          tierFilter === 'Principal / Distinguished' ||
          tierFilter === 'Architect') &&
        role.tier !== tierFilter
      ) {
        return false;
      }
      if (tierFilter === 'visa-verified' && role.visaStatus !== 'verified-sponsored') return false;

      if (cityFilter !== 'all' && role.city !== cityFilter) return false;

      if (skillFilter) {
        if (skillFilter === 'German B2+') {
          if (!fit.hasLanguageGap) return false;
        } else if (!role.techStack.includes(skillFilter)) {
          return false;
        }
      }

      if (onlyLinkedInCompanies && linkedinCompanySet.size > 0) {
        if (!linkedinCompanySet.has(item.company.trim().toLowerCase())) return false;
      }

      if (hideHardBlockers && fit.hasHardBlocker) return false;

      if (q) {
        const hay = `${role.title} ${item.company} ${item.companyStage} ${role.primaryDomain} ${role.languageRequired} ${role.techStack.join(' ')} ${role.city} ${role.country} ${role.tier} ${role.source}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'freshest') {
        const aAge = a.role.ageDays ?? Number.MAX_SAFE_INTEGER;
        const bAge = b.role.ageDays ?? Number.MAX_SAFE_INTEGER;
        if (aAge !== bAge) return aAge - bAge;
        return b.fit.fitPercent - a.fit.fitPercent;
      }
      if (sortMode === 'visa-first') {
        const rank = (v: GermanyRoleSample['visaStatus']) =>
          v === 'verified-sponsored' ? 0 : v === 'not-mentioned' ? 1 : 2;
        const diff = rank(a.role.visaStatus) - rank(b.role.visaStatus);
        if (diff !== 0) return diff;
        return b.fit.fitPercent - a.fit.fitPercent;
      }
      if (sortMode === 'startups-first') {
        const aS = a.companyStage === 'Startup / Scaleup' ? 0 : 1;
        const bS = b.companyStage === 'Startup / Scaleup' ? 0 : 1;
        if (aS !== bS) return aS - bS;
        return b.fit.fitPercent - a.fit.fitPercent;
      }
      if (sortMode === 'alpha') {
        const cmp = a.company.localeCompare(b.company);
        if (cmp !== 0) return cmp;
        return b.fit.fitPercent - a.fit.fitPercent;
      }
      // Default for Job Openings ('best-fit' or 'roles-desc'): highest per-opening fitment first
      if (b.fit.fitPercent !== a.fit.fitPercent) return b.fit.fitPercent - a.fit.fitPercent;
      const aVisa = a.role.visaStatus === 'verified-sponsored' ? 0 : 1;
      const bVisa = b.role.visaStatus === 'verified-sponsored' ? 0 : 1;
      if (aVisa !== bVisa) return aVisa - bVisa;
      const aAge = a.role.ageDays ?? Number.MAX_SAFE_INTEGER;
      const bAge = b.role.ageDays ?? Number.MAX_SAFE_INTEGER;
      return aAge - bAge;
    });
  }, [allScoredOpenings, tierFilter, cityFilter, skillFilter, hideHardBlockers, onlyLinkedInCompanies, linkedinCompanySet, searchQuery, sortMode]);

  const visibleOpenings = showAllOpenings ? filteredOpenings : filteredOpenings.slice(0, 60);

  if (loading && !snapshot) {
    return (
      <div className="space-y-6 animate-pulse" aria-label="Loading Germany software engineering market">
        <div className="h-24 bg-white border border-slate-200 rounded-xl" />
        <div className="h-28 bg-white border border-slate-200 rounded-xl" />
        <div className="h-96 bg-white border border-slate-200 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header bar with live refresh action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Germany Software Engineering &amp; Startup Employers
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Live employer counts across EURES Germany, German startup ATS boards, Arbeitnow, and Jobicy — every individual opening scored against your stack, seniority, language, and visa profile.
            {snapshot && (
              <>
                {' '}
                Refreshed{' '}
                <span className="font-mono tabular-nums font-medium text-slate-700" data-testid="germany-refreshed-at">
                  {formatRefreshTime(snapshot.refreshedAt)}
                </span>
                .
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing Live Data…' : 'Refresh Live Count'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-900"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="font-semibold text-amber-900 underline whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* LinkedIn Company -> Official Career Page & ATS Scanner */}
      <section
        aria-label="LinkedIn company career page scanner"
        data-testid="linkedin-scanner-panel"
        className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3.5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-700 shrink-0" />
              LinkedIn Company → Official Career Page &amp; ATS Scanner
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Crawls live LinkedIn search results, extracts unique hiring companies (skipping staffing agencies), resolves each company&apos;s official career page or public ATS (Greenhouse, Ashby, Lever, Personio, SmartRecruiters, Recruitee), and scores every opening against your profile.
            </p>
          </div>
          {linkedinResult && (
            <button
              type="button"
              onClick={() => {
                const next = !onlyLinkedInCompanies;
                setOnlyLinkedInCompanies(next);
                if (next) {
                  setSortMode('best-fit');
                  resultsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
              }}
              data-testid="linkedin-filter-toggle-btn"
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
                onlyLinkedInCompanies
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
              }`}
            >
              {onlyLinkedInCompanies
                ? `Showing LinkedIn Companies (${linkedinResult.companiesDiscovered}) ×`
                : `Filter Table to LinkedIn Discoveries (${linkedinResult.companiesDiscovered})`}
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onScanLinkedInCompanies({
              searchUrl: linkedinUrlInput,
              roleQuery: linkedinRoleInput,
            });
          }}
          className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5"
        >
          <input
            type="url"
            value={linkedinUrlInput}
            onChange={(e) => setLinkedinUrlInput(e.target.value)}
            placeholder="https://www.linkedin.com/jobs/search-results/?keywords=germany"
            aria-label="LinkedIn jobs search URL"
            data-testid="linkedin-url-input"
            className="flex-1 min-w-0 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
          />
          <input
            type="text"
            value={linkedinRoleInput}
            onChange={(e) => setLinkedinRoleInput(e.target.value)}
            placeholder="Role focus (e.g. Software Engineer, Java)"
            aria-label="Role keyword focus"
            data-testid="linkedin-role-input"
            className="w-full md:w-52 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
          />
          <button
            type="submit"
            disabled={linkedinScanning}
            data-testid="linkedin-scan-btn"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ScanSearch className={`w-3.5 h-3.5 ${linkedinScanning ? 'animate-pulse' : ''}`} />
            {linkedinScanning ? 'Resolving Career Pages…' : 'Scan LinkedIn & Career Pages'}
          </button>
        </form>

        {linkedinError && (
          <div
            role="alert"
            className="bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 text-xs text-rose-800"
          >
            {linkedinError}
          </div>
        )}

        {linkedinResult && (
          <div className="pt-2 border-t border-slate-200 space-y-2.5" data-testid="linkedin-result-summary">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
                <span>
                  <strong className="font-mono tabular-nums text-slate-900">
                    {linkedinResult.linkedinJobsScanned}
                  </strong>{' '}
                  LinkedIn jobs scanned
                </span>
                <span>
                  <strong className="font-mono tabular-nums text-slate-900">
                    {linkedinResult.companiesDiscovered}
                  </strong>{' '}
                  unique companies
                </span>
                <span>
                  <strong className="font-mono tabular-nums text-emerald-700">
                    {linkedinResult.atsBoardsResolved}
                  </strong>{' '}
                  public ATS boards +{' '}
                  <strong className="font-mono tabular-nums text-blue-700">
                    {linkedinResult.directCareerPagesResolved}
                  </strong>{' '}
                  career pages resolved
                </span>
                <span>
                  <strong className="font-mono tabular-nums text-slate-900">
                    {linkedinResult.openingsExtracted}
                  </strong>{' '}
                  Germany roles merged &amp; scored
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowLinkedInDetails((v) => !v)}
                className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
              >
                {showLinkedInDetails ? 'Hide Career URLs' : 'Show Resolved Career URLs'}
              </button>
            </div>

            {showLinkedInDetails && linkedinResult.discoveredCompanies.length > 0 && (
              <div className="overflow-x-auto max-h-64 overflow-y-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 sticky top-0">
                    <tr>
                      <th className="px-3 py-2">Company (from LinkedIn)</th>
                      <th className="px-3 py-2">Resolved Career / ATS URL</th>
                      <th className="px-3 py-2">Scan Source</th>
                      <th className="px-3 py-2 text-right">DE Roles</th>
                      <th className="px-3 py-2 text-right">Best Fit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {linkedinResult.discoveredCompanies.map((item) => {
                      const gap = companyGapMap.get(item.company);
                      const isAts =
                        item.atsType !== 'linkedin-direct' && item.atsType !== 'careers-page';
                      return (
                        <tr key={item.company} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-900">{item.company}</div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                              {item.sampleTitle} · {item.sampleLocation}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <a
                              href={item.careersUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-blue-700 hover:underline text-[11px] max-w-[260px] truncate"
                            >
                              <span
                                className={`truncate ${
                                  item.careersUrl.includes('google.com/search') ? 'font-sans' : 'font-mono'
                                }`}
                              >
                                {item.careersUrl.includes('google.com/search')
                                  ? 'Find Official Careers Page'
                                  : item.careersUrl.replace(/^https?:\/\//, '')}
                              </span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={`font-medium ${
                                isAts
                                  ? 'text-emerald-700'
                                  : item.atsType === 'careers-page'
                                    ? 'text-blue-700'
                                    : 'text-slate-600'
                              }`}
                            >
                              {item.atsLabel}
                              {isAts ? ' ✓' : ''}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800">
                            {item.germanyEngineeringRolesFound}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                            {gap ? (
                              <span className={fitColorClass(gap.bestRoleFitPercent)}>
                                {gap.bestRoleFitPercent}%
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Primary KPI Strip */}
      <section
        aria-label="Germany engineering market summary"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200"
      >
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Companies Hiring in Germany</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className="text-2xl font-semibold text-blue-700 font-mono tabular-nums"
              data-testid="germany-total-companies"
            >
              {snapshot?.totalCompanies ?? 0}
            </span>
            <span className="text-xs text-slate-500">
              incl.{' '}
              <span className="font-mono tabular-nums font-medium text-slate-700" data-testid="germany-startup-count">
                {snapshot?.startupCompaniesCount ?? 0}
              </span>{' '}
              startups
            </span>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Open SE &amp; Senior+ Roles</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className="text-2xl font-semibold text-slate-900 font-mono tabular-nums"
              data-testid="germany-total-roles"
            >
              {snapshot?.totalSeniorRoles ?? 0}
            </span>
            <span className="text-xs text-slate-500">Flat SE through Architect</span>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">English-Only Friendly</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums"
              data-testid="germany-english-friendly"
            >
              {snapshot?.englishFriendlyCompaniesCount ?? 0}
            </span>
            <span className="text-xs text-slate-500">
              of {snapshot?.totalCompanies ?? 0} fit your language
            </span>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Visa &amp; Relocation Verified</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {snapshot?.visaVerifiedCompanies ?? 0}
            </span>
            <span className="text-xs text-slate-500">
              across {snapshot?.sourcesScanned ?? 0} live sources
            </span>
          </div>
        </div>
      </section>

      {/* Profile Readiness & Clickable Skill Demand Panel */}
      {marketGapAnalysis && (
        <section
          aria-label="Skills to develop and existing skills in demand"
          data-testid="skills-to-develop-panel"
          className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200"
        >
          <div className="lg:col-span-6 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900">
                Top Skills to Develop for Best Fit in Germany (Not in Your Profile Yet)
              </h3>
              {skillFilter && (
                <button
                  type="button"
                  onClick={() => setSkillFilter(null)}
                  className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  Clear Skill Filter
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Click any skill to inspect matching individual job openings with per-role fitment scores.
            </p>
            <div className="mt-3 flex items-center flex-wrap gap-x-3.5 gap-y-2 text-xs">
              {marketGapAnalysis.skillsToDevelop.length === 0 ? (
                <span className="text-emerald-700 font-medium">
                  Your current profile covers the major requested stack across these openings.
                </span>
              ) : (
                marketGapAnalysis.skillsToDevelop.map((item, idx) => {
                  const active = skillFilter === item.skill;
                  return (
                    <React.Fragment key={item.skill}>
                      {idx > 0 && (
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSelectSkill(item.skill)}
                        aria-pressed={active}
                        title={`View ${item.rolesCount} open roles across ${item.companiesCount} companies requiring ${item.skill}`}
                        className={`whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 rounded ${
                          active
                            ? 'font-semibold text-blue-700 underline underline-offset-4'
                            : 'text-amber-800 hover:text-amber-950 hover:underline underline-offset-4 font-medium'
                        }`}
                      >
                        +{item.skill}{' '}
                        <span className="font-mono tabular-nums text-slate-500 font-normal">
                          ({item.rolesCount})
                        </span>
                      </button>
                    </React.Fragment>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-6 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900">
                Your Strongest Existing Skills in Demand ({profile.fullName})
              </h3>
              <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                Click a skill to view scored jobs
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Language profile: <span className="font-medium text-slate-700">{profile.germanLevel}</span>
              {' · '}
              <span className="font-mono tabular-nums text-emerald-700 font-medium">
                {marketGapAnalysis.englishFitCompanies} fit directly
              </span>
              {marketGapAnalysis.germanGapCompanies > 0 && (
                <>
                  {' · '}
                  <span className="font-mono tabular-nums text-amber-700 font-medium">
                    {marketGapAnalysis.germanGapCompanies} need German B2+
                  </span>
                </>
              )}
            </p>
            <div
              className="mt-3 flex items-center flex-wrap gap-x-3.5 gap-y-2 text-xs text-slate-700"
              data-testid="existing-skills-demand-list"
            >
              {marketGapAnalysis.strongAdvantageSkills.map((item, idx) => {
                const active = skillFilter === item.skill;
                return (
                  <React.Fragment key={item.skill}>
                    {idx > 0 && (
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSelectSkill(item.skill)}
                      aria-pressed={active}
                      data-testid={`existing-skill-${item.skill.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                      title={`View all ${item.rolesCount} open roles across ${item.companiesCount} companies requiring ${item.skill} with individual fitment scores`}
                      className={`whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 rounded ${
                        active
                          ? 'font-semibold text-blue-700 underline underline-offset-4'
                          : 'font-medium text-emerald-800 hover:text-blue-700 hover:underline underline-offset-4'
                      }`}
                    >
                      {item.skill} ✓{' '}
                      <span className="font-mono tabular-nums text-slate-500 font-normal">
                        ({item.rolesCount})
                      </span>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Role Level Breakdown (5 interactive cells including flat Software Engineer) */}
      {snapshot && (
        <section
          aria-label="Breakdown by engineering level"
          className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 divide-y lg:divide-y-0 divide-x divide-slate-200 overflow-hidden"
        >
          {snapshot.tierSummary.map((item) => {
            const active = tierFilter === item.tier;
            return (
              <button
                key={item.tier}
                type="button"
                onClick={() => setTierFilter(active ? 'all' : item.tier)}
                aria-pressed={active}
                className={`p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 ${
                  active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-semibold truncate ${active ? 'text-blue-800' : 'text-slate-700'}`}>
                    {item.tier === 'Software Engineer' ? 'Software Engineer (Flat)' : item.tier}
                  </span>
                  <span className="text-xs text-slate-400 shrink-0">
                    {active ? 'Active' : 'Filter'}
                  </span>
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5 flex-wrap">
                  <span className="text-lg font-semibold text-slate-900 font-mono tabular-nums">
                    {item.companiesCount}
                  </span>
                  <span className="text-xs text-slate-500">
                    {item.companiesCount === 1 ? 'co.' : 'cos.'}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-xs font-mono tabular-nums font-medium text-slate-700">
                    {item.rolesCount} {item.rolesCount === 1 ? 'role' : 'roles'}
                  </span>
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* German City Planner Strip */}
      {snapshot && snapshot.cityBreakdown.length > 0 && (
        <section
          aria-label="German cities hiring comparison"
          className="bg-white border border-slate-200 rounded-xl px-5 py-3.5"
        >
          <div className="flex items-center justify-between gap-3 mb-2">
            <h3 className="text-xs font-semibold text-slate-800">
              City Comparison — Where Companies &amp; Startups Are Hiring in Germany
            </h3>
            {cityFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setCityFilter('all')}
                className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
              >
                Show All Cities
              </button>
            )}
          </div>
          <div className="flex items-center flex-wrap gap-x-4 gap-y-2 text-xs text-slate-600">
            <button
              type="button"
              onClick={() => setCityFilter('all')}
              className={`whitespace-nowrap transition-colors ${
                cityFilter === 'all'
                  ? 'font-semibold text-blue-700 underline underline-offset-4'
                  : 'hover:text-slate-900'
              }`}
            >
              All Germany ({snapshot.totalCompanies})
            </button>
            {snapshot.cityBreakdown.map((hub) => {
              const active = cityFilter === hub.city;
              return (
                <React.Fragment key={hub.city}>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => setCityFilter(active ? 'all' : hub.city)}
                    className={`whitespace-nowrap transition-colors ${
                      active
                        ? 'font-semibold text-blue-700 underline underline-offset-4'
                        : 'hover:text-slate-900'
                    }`}
                  >
                    {formatCityCountry(hub.city, hub.country)}{' '}
                    <span className="font-mono tabular-nums text-slate-500">
                      ({hub.companiesCount}
                      {hub.startupCount > 0
                        ? ` · ${hub.startupCount} ${hub.startupCount === 1 ? 'startup' : 'startups'}`
                        : ''}
                      )
                    </span>
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </section>
      )}

      {/* Search, Segmented Filter Tabs & Sort Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter by type, language, role level, or visa status"
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
        >
          {(
            [
              { id: 'all', label: `All (${snapshot?.totalCompanies ?? 0})` },
              { id: 'startups', label: `Startups (${snapshot?.startupCompaniesCount ?? 0})` },
              { id: 'english-only', label: `English (${snapshot?.englishFriendlyCompaniesCount ?? 0})` },
              { id: 'Software Engineer', label: 'SE (Flat)' },
              { id: 'Senior SE', label: 'Senior' },
              { id: 'Staff / Lead', label: 'Staff' },
              { id: 'Architect', label: 'Architect' },
              { id: 'visa-verified', label: `Visa (${snapshot?.visaVerifiedCompanies ?? 0})` },
            ] as Array<{ id: TierFilter; label: string }>
          ).map((tab) => {
            const active = tierFilter === tab.id;
            const isVisa = tab.id === 'visa-verified';
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setTierFilter(tab.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700 ${
                  active
                    ? isVisa
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'bg-white text-slate-900 shadow-xs'
                    : isVisa
                      ? 'text-emerald-800 hover:bg-emerald-50/70'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
          <div className="relative">
            <label htmlFor="germany-company-search" className="sr-only">
              Search company, role title, domain, tech stack, or city in Germany
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="germany-company-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={viewMode === 'openings' ? 'Search role, company, stack…' : 'Search company, stack…'}
              className="w-full sm:w-52 pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="germany-company-sort" className="sr-only">
              Sort results
            </label>
            <select
              id="germany-company-sort"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="w-full sm:w-44 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-600"
            >
              {viewMode === 'openings' ? (
                <>
                  <option value="best-fit">Best Opening Fit</option>
                  <option value="freshest">Freshest Posted</option>
                  <option value="visa-first">Visa Verified First</option>
                  <option value="startups-first">Startups First</option>
                  <option value="alpha">Company A–Z</option>
                </>
              ) : (
                <>
                  <option value="roles-desc">Most Open Roles</option>
                  <option value="best-fit">Highest Top-Role Fit</option>
                  <option value="freshest">Freshest Posted</option>
                  <option value="startups-first">Startups First</option>
                  <option value="visa-first">Visa Verified First</option>
                  <option value="alpha">Company A–Z</option>
                </>
              )}
            </select>
          </div>
        </div>
      </div>

      {/* Main Results Surface: Companies vs Individual Scored Job Openings */}
      <div
        ref={resultsSectionRef}
        className="bg-white border border-slate-200 rounded-xl overflow-hidden scroll-mt-4"
      >
        {/* View Mode Switcher & Active Skill Context Bar */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div
            role="tablist"
            aria-label="Switch between grouped companies and individual scored job openings"
            className="inline-flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'companies'}
              data-testid="view-mode-companies"
              onClick={() => setViewMode('companies')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'companies'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Companies{' '}
              <span className="font-mono tabular-nums text-slate-500">
                ({filteredCompanies.length})
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'openings'}
              data-testid="view-mode-openings"
              onClick={() => {
                setViewMode('openings');
                if (sortMode === 'roles-desc') setSortMode('best-fit');
              }}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'openings'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Individual Job Openings{' '}
              <span className="font-mono tabular-nums text-slate-500">
                ({filteredOpenings.length})
              </span>
            </button>
          </div>

          <div className="text-xs text-slate-600 flex items-center flex-wrap gap-x-3 gap-y-1.5">
            <label
              className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none whitespace-nowrap"
              title="Hide openings that require German B2/C1 or impose a local-residency / no-relocation condition"
            >
              <input
                type="checkbox"
                checked={hideHardBlockers}
                onChange={(e) => setHideHardBlockers(e.target.checked)}
                data-testid="hide-hard-blockers-toggle"
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span className="font-medium">Hide German / Local Blockers</span>
              {blockedOpeningsCount > 0 && (
                <span className="font-mono tabular-nums text-slate-500">
                  ({blockedOpeningsCount})
                </span>
              )}
            </label>

            <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
              ·
            </span>

            {skillFilter ? (
              <>
                <span data-testid="active-skill-banner">
                  Filtered by skill:{' '}
                  <strong className="font-semibold text-slate-900">{skillFilter}</strong>
                  {' · '}
                  <span className="font-mono tabular-nums font-medium text-slate-800">
                    {filteredOpenings.length} {filteredOpenings.length === 1 ? 'opening' : 'openings'}
                  </span>{' '}
                  across{' '}
                  <span className="font-mono tabular-nums font-medium text-slate-800">
                    {filteredCompanies.length} {filteredCompanies.length === 1 ? 'company' : 'companies'}
                  </span>
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => setSkillFilter(null)}
                  className="font-medium text-blue-700 hover:underline whitespace-nowrap"
                >
                  Clear Skill
                </button>
              </>
            ) : (
              <span className="text-slate-500">
                Deep JD scan caps fitment at ≤38% if German B2/C1 or local residency is required (≤24% if both).
              </span>
            )}
          </div>
        </div>

        {/* VIEW 1: Individual Job Openings Table */}
        {viewMode === 'openings' ? (
          filteredOpenings.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-semibold text-slate-900">
                No individual Germany openings match the active filters
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Clear your search, skill filter, or switch back to all levels and cities.
              </p>
              <button
                type="button"
                onClick={() => {
                  setTierFilter('all');
                  setCityFilter('all');
                  setSkillFilter(null);
                  setHideHardBlockers(false);
                  setSearchQuery('');
                }}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div>
              <div className="overflow-x-auto">
                <table className="w-full table-fixed text-left border-collapse" data-testid="germany-openings-table">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 pl-4 pr-2 w-[25%]">Job Opening &amp; Company</th>
                      <th className="py-3 px-2 w-[15%]">Domain &amp; Language</th>
                      <th className="py-3 px-2 w-[11%]">City, Country</th>
                      <th className="py-3 px-2 w-[19%]">Role Stack &amp; Develop (+)</th>
                      <th className="py-3 px-2 w-[9%] whitespace-nowrap">Posted</th>
                      <th className="py-3 px-2 text-right w-[10%] whitespace-nowrap">Opening Fit</th>
                      <th className="py-3 pl-1 pr-4 text-right w-[11%] whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {visibleOpenings.map((item) => {
                      const { role, fit } = item;
                      const isDeepScanning = deepScanningRoleUrl === role.applyUrl;
                      const evidenceQuotes = [
                        fit.hasLanguageGap ? role.languageEvidence : undefined,
                        role.visaStatus === 'restricted-local' ? role.restrictionQuotes?.[0] : undefined,
                      ].filter((q): q is string => Boolean(q));
                      return (
                        <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 pl-4 pr-2 align-top">
                            <div className="font-semibold text-slate-900 leading-snug text-[13px]">
                              {role.title}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1 flex-wrap">
                              <span className="font-medium text-slate-800">{item.company}</span>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-700">{role.tier}</span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  item.companyStage === 'Startup / Scaleup'
                                    ? 'text-blue-700 font-medium'
                                    : 'text-slate-500'
                                }
                              >
                                {item.companyStage === 'Startup / Scaleup' ? 'Startup' : 'Enterprise'}
                              </span>
                            </div>
                            {fit.hasHardBlocker && (
                              <div
                                className="mt-1 text-[11px] leading-snug"
                                data-testid="opening-blocker-evidence"
                                title={evidenceQuotes.join(' | ')}
                              >
                                <span className="font-semibold text-rose-700">
                                  Blocker: {fit.blockers.join(' · ')}
                                </span>
                                {evidenceQuotes.slice(0, 2).map((quote, qIdx) => (
                                  <span
                                    key={qIdx}
                                    className="block text-slate-500 italic truncate mt-0.5"
                                    title={quote}
                                  >
                                    “{quote}”
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-2 align-top text-xs">
                            <div className="font-medium text-slate-800 leading-snug">
                              {role.primaryDomain}
                            </div>
                            <div className="mt-0.5 whitespace-nowrap">
                              {fit.hasLanguageGap ? (
                                <span
                                  className="font-medium text-rose-700"
                                  title={
                                    role.languageEvidence
                                      ? `${role.languageRequired} — JD states: "${role.languageEvidence}"`
                                      : `Requires ${role.languageRequired} — your profile is ${profile.germanLevel}`
                                  }
                                >
                                  {role.languageRequired} ⚠
                                </span>
                              ) : (
                                <span className="text-emerald-700 font-medium">
                                  {role.languageRequired} ✓
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-2 align-top text-xs text-slate-700 leading-snug">
                            {formatCityCountry(role.city, role.country)}
                          </td>

                          <td className="py-3 px-2 align-top text-xs">
                            {role.techStack.length === 0 ? (
                              <span className="text-slate-400">Stack unlisted in posting</span>
                            ) : (
                              <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 leading-snug">
                                {role.techStack.map((tech, idx) => {
                                  const covered = isSkillCoveredByProfile(tech, profile);
                                  const isHighlighted = skillFilter === tech;
                                  return (
                                    <React.Fragment key={tech}>
                                      {idx > 0 && (
                                        <span aria-hidden="true" className="text-slate-400">
                                          ·
                                        </span>
                                      )}
                                      <span
                                        className={
                                          isHighlighted
                                            ? covered
                                              ? 'font-semibold text-emerald-800 underline underline-offset-2'
                                              : 'font-semibold text-amber-800 underline underline-offset-2'
                                            : covered
                                              ? 'text-slate-700'
                                              : 'text-amber-700 font-medium'
                                        }
                                      >
                                        {covered ? tech : `+${tech}`}
                                      </span>
                                    </React.Fragment>
                                  );
                                })}
                              </div>
                            )}
                            {role.techStack.length > 0 && (
                              <div className="text-[11px] mt-0.5">
                                {fit.skillsToDevelop.length === 0 ? (
                                  <span className="text-emerald-700 font-medium">Full Stack Match ✓</span>
                                ) : (
                                  <span className="text-amber-700">
                                    Develop: +{fit.skillsToDevelop.slice(0, 3).join(', +')}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-2 align-top text-xs whitespace-nowrap">
                            {role.postedAt ? (
                              <div>
                                <div
                                  className={`font-mono tabular-nums font-medium ${
                                    (role.ageDays ?? 999) <= 7
                                      ? 'text-emerald-700'
                                      : (role.ageDays ?? 999) <= 30
                                        ? 'text-slate-800'
                                        : 'text-slate-500'
                                  }`}
                                >
                                  {formatPostedAge(role.ageDays)}
                                </div>
                                <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                                  {formatPostedDate(role.postedAt)}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>

                          <td className="py-3 px-2 align-top text-right text-xs whitespace-nowrap">
                            <div
                              className={`font-mono tabular-nums font-semibold ${fitColorClass(
                                fit.fitPercent,
                                fit.hasHardBlocker,
                              )}`}
                              data-testid="opening-fit-score"
                              title={
                                fit.hasHardBlocker
                                  ? `Capped due to hard blocker: ${fit.blockers.join(', ')}`
                                  : `Stack fit ${fit.stackFitPercent}%`
                              }
                            >
                              {fit.fitPercent}% fit
                            </div>
                            <div className="mt-0.5 text-[11px]">
                              {role.visaStatus === 'verified-sponsored' ? (
                                <span
                                  className="font-medium text-emerald-700"
                                  title={role.visaEvidence?.[0]}
                                >
                                  Visa ✓
                                </span>
                              ) : role.visaStatus === 'restricted-local' ? (
                                <span
                                  className="font-medium text-rose-700"
                                  title={role.restrictionQuotes?.[0] || 'Local residency / no visa condition detected'}
                                >
                                  Restr. ⚠
                                </span>
                              ) : (
                                <span className="text-slate-400">Visa unlisted</span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 pl-1 pr-4 align-top text-right text-xs whitespace-nowrap">
                            {(() => {
                              const existing = findMatchingApplication(applications, {
                                company: item.company,
                                title: role.title,
                                applyUrl: role.applyUrl,
                              });
                              const isApplied = Boolean(existing && existing.stage !== 'Saved');
                              return (
                                <div className="flex flex-col items-end gap-1">
                                  <a
                                    href={role.applyUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                                  >
                                    Apply
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onDeepScanRole({
                                        applyUrl: role.applyUrl,
                                        company: item.company,
                                        title: role.title,
                                      })
                                    }
                                    disabled={isDeepScanning}
                                    data-testid="opening-deep-scan-btn"
                                    title="Re-fetch the live job posting page to verify language, relocation, and local residency clauses"
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-blue-700 disabled:text-blue-400 transition-colors"
                                  >
                                    <ScanSearch
                                      className={`w-3 h-3 ${isDeepScanning ? 'animate-pulse' : ''}`}
                                    />
                                    {isDeepScanning ? 'Scanning…' : 'Deep Scan'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onMarkManualApplied({
                                        jobTitle: role.title,
                                        company: item.company,
                                        location: formatCityCountry(role.city, role.country),
                                        portalName: role.source,
                                        applyUrl: role.applyUrl,
                                        companyCareersUrl: item.careersUrl,
                                        matchScore: fit.fitPercent,
                                      })
                                    }
                                    data-testid="opening-mark-applied-btn"
                                    className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors ${
                                      isApplied
                                        ? 'text-emerald-700'
                                        : 'text-slate-600 hover:text-emerald-700'
                                    }`}
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    {isApplied ? 'Applied ✓' : 'Mark Applied'}
                                  </button>
                                </div>
                              );
                            })()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {filteredOpenings.length > 60 && (
                <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/40 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Showing{' '}
                    <span className="font-mono tabular-nums font-medium text-slate-800">
                      {visibleOpenings.length}
                    </span>{' '}
                    of{' '}
                    <span className="font-mono tabular-nums font-medium text-slate-800">
                      {filteredOpenings.length}
                    </span>{' '}
                    individual openings
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllOpenings((prev) => !prev)}
                    className="font-medium text-blue-700 hover:underline"
                  >
                    {showAllOpenings ? 'Show Top 60 Only' : `Show All ${filteredOpenings.length} Openings`}
                  </button>
                </div>
              )}
            </div>
          )
        ) : /* VIEW 2: Grouped Companies Table */
        filteredCompanies.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-slate-900">
              No German companies match the active filters
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Clear your search, skill filter, or switch back to all companies and cities.
            </p>
            <button
              type="button"
              onClick={() => {
                setTierFilter('all');
                setCityFilter('all');
                setSkillFilter(null);
                setHideHardBlockers(false);
                setSearchQuery('');
              }}
              className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse" data-testid="germany-companies-table">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-4 pr-2 w-[19%]">Company</th>
                  <th className="py-3 px-2 w-[16%]">Domain &amp; Language</th>
                  <th className="py-3 px-2 w-[14%]">City, Country</th>
                  <th className="py-3 px-2 w-[20%]">Major Stack &amp; Develop (+)</th>
                  <th className="py-3 px-2 text-right w-[10%] whitespace-nowrap">Roles</th>
                  <th className="py-3 px-2 w-[9%] whitespace-nowrap">Latest Post</th>
                  <th className="py-3 pl-2 pr-4 text-right w-[12%] whitespace-nowrap">Role Fit &amp; Visa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredCompanies.map((comp) => {
                  const isExpanded = expandedCompany === comp.company;
                  const gap = companyGapMap.get(comp.company) ?? getCompanyGapSummary(comp, profile);
                  const hasRoleRange =
                    comp.roles.length > 1 && gap.bestRoleFitPercent !== gap.minRoleFitPercent;

                  const sortedCompanyRoles = isExpanded
                    ? comp.roles
                        .map((role) => ({
                          role,
                          fit: scoreGermanyRoleForProfile(role, profile),
                        }))
                        .sort((a, b) => {
                          if (b.fit.fitPercent !== a.fit.fitPercent) {
                            return b.fit.fitPercent - a.fit.fitPercent;
                          }
                          const aAge = a.role.ageDays ?? Number.MAX_SAFE_INTEGER;
                          const bAge = b.role.ageDays ?? Number.MAX_SAFE_INTEGER;
                          return aAge - bAge;
                        })
                    : [];

                  return (
                    <React.Fragment key={comp.company}>
                      <tr
                        className={`transition-colors ${
                          isExpanded ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 pl-4 pr-2 align-top">
                          <div className="flex items-start justify-between gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCompany(isExpanded ? null : comp.company)
                              }
                              aria-expanded={isExpanded}
                              className="flex items-center gap-1.5 text-left font-semibold text-slate-900 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-blue-700 rounded"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-blue-700 shrink-0" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                              )}
                              <span>{comp.company}</span>
                            </button>
                          </div>
                          <div className="pl-5 text-[11px] text-slate-500 mt-0.5 flex items-center gap-1 flex-wrap">
                            <span
                              className={
                                comp.companyStage === 'Startup / Scaleup'
                                  ? 'text-blue-700 font-medium'
                                  : 'text-slate-500'
                              }
                            >
                              {comp.companyStage === 'Startup / Scaleup' ? 'Startup' : 'Enterprise'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{comp.sourceBoard.replace(' ATS', '')}</span>
                            <span aria-hidden="true">·</span>
                            <a
                              href={comp.careersUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 font-medium text-blue-700 hover:underline whitespace-nowrap"
                            >
                              Careers
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </div>
                        </td>

                        <td className="py-3 px-2 align-top text-xs">
                          <div className="font-medium text-slate-800 leading-snug">{comp.primaryDomain}</div>
                          <div className="mt-0.5 whitespace-nowrap">
                            {gap.hasLanguageGap ? (
                              <span
                                className="font-medium text-amber-700"
                                title={`Requires ${comp.languageRequired} — your profile is ${profile.germanLevel}`}
                              >
                                {comp.languageRequired} ⚠
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-medium">
                                {comp.languageRequired} ✓
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-2 align-top text-xs text-slate-700 leading-snug">
                          {formatCompanyCitiesColumn(comp.cities, comp.country)}
                        </td>

                        <td className="py-3 px-2 align-top text-xs">
                          {comp.topTechStack.length === 0 ? (
                            <span className="text-slate-400">Stack unlisted</span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 leading-snug">
                              {comp.topTechStack.map((tech, idx) => {
                                const covered = isSkillCoveredByProfile(tech, profile);
                                return (
                                  <React.Fragment key={tech}>
                                    {idx > 0 && (
                                      <span aria-hidden="true" className="text-slate-400">
                                        ·
                                      </span>
                                    )}
                                    <span
                                      className={
                                        covered
                                          ? 'text-slate-700'
                                          : 'text-amber-700 font-medium'
                                      }
                                      title={
                                        covered
                                          ? `${tech} matches your profile`
                                          : `Develop ${tech} to improve fit at ${comp.company}`
                                      }
                                    >
                                      {covered ? tech : `+${tech}`}
                                    </span>
                                  </React.Fragment>
                                );
                              })}
                            </div>
                          )}
                          {gap.skillsToDevelop.length > 0 && (
                            <div className="text-[11px] text-amber-700 mt-0.5">
                              Develop: {gap.skillsToDevelop.slice(0, 3).join(', ')}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-2 align-top text-right">
                          <div className="font-mono tabular-nums font-semibold text-slate-900">
                            {comp.totalRoles}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums leading-tight mt-0.5">
                            {formatRoleLevelBreakdown(comp)}
                          </div>
                        </td>

                        <td className="py-3 px-2 align-top text-xs whitespace-nowrap">
                          {comp.latestPostedAt ? (
                            <div>
                              <div
                                className={`font-mono tabular-nums font-medium ${
                                  (comp.latestAgeDays ?? 999) <= 7
                                    ? 'text-emerald-700'
                                    : (comp.latestAgeDays ?? 999) <= 30
                                      ? 'text-slate-800'
                                      : 'text-slate-500'
                                }`}
                              >
                                {formatPostedAge(comp.latestAgeDays)}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                                {formatPostedDate(comp.latestPostedAt)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        <td className="py-3 pl-2 pr-4 align-top text-right text-xs whitespace-nowrap">
                          <div
                            className={`font-mono tabular-nums font-semibold ${fitColorClass(
                              gap.bestRoleFitPercent,
                            )}`}
                            title={
                              hasRoleRange
                                ? `Individual role fitment ranges from ${gap.minRoleFitPercent}% to ${gap.bestRoleFitPercent}% (click company name to inspect each role)`
                                : `Role fitment score: ${gap.bestRoleFitPercent}%`
                            }
                          >
                            {hasRoleRange
                              ? `Top ${gap.bestRoleFitPercent}%`
                              : `${gap.bestRoleFitPercent}% fit`}
                          </div>
                          {hasRoleRange && (
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {gap.minRoleFitPercent}–{gap.bestRoleFitPercent}%
                              {gap.strongFitRolesCount > 0 ? ` · ${gap.strongFitRolesCount} ≥80%` : ''}
                            </div>
                          )}
                          <div className="mt-0.5 text-[11px]">
                            {comp.visaVerifiedCount > 0 ? (
                              <span className="font-medium text-emerald-700">
                                {comp.visaVerifiedCount} Visa ✓
                              </span>
                            ) : comp.restrictedCount > 0 ? (
                              <span className="font-medium text-amber-700">
                                {comp.restrictedCount} Restr. ⚠
                              </span>
                            ) : (
                              <span className="text-slate-400">Visa unlisted</span>
                            )}
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={7} className="px-6 py-4">
                            <div className="flex items-center justify-between gap-2 mb-3">
                              <span className="text-xs font-semibold text-slate-800">
                                Live Engineering Roles at {comp.company} in Germany ({comp.roles.length}) — Ranked by Individual Opening Fitment
                              </span>
                              <button
                                type="button"
                                onClick={() => setExpandedCompany(null)}
                                className="text-xs text-slate-500 hover:text-slate-900"
                              >
                                Collapse
                              </button>
                            </div>
                            <ul
                              className="divide-y divide-slate-200 border-t border-slate-200"
                              data-testid="expanded-company-roles"
                            >
                              {sortedCompanyRoles.slice(0, 20).map(({ role, fit }) => {
                                const isDeepScanning = deepScanningRoleUrl === role.applyUrl;
                                const blockerQuotes = [
                                  fit.hasLanguageGap ? role.languageEvidence : undefined,
                                  role.visaStatus === 'restricted-local'
                                    ? role.restrictionQuotes?.[0]
                                    : undefined,
                                ].filter((q): q is string => Boolean(q));
                                return (
                                <li
                                  key={`${role.title}-${role.city}-${role.applyUrl}`}
                                  className="py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs"
                                >
                                  <div className="min-w-0 space-y-1">
                                    <div className="font-medium text-slate-900">{role.title}</div>
                                    <div className="text-slate-500 flex items-center flex-wrap gap-x-2 gap-y-0.5">
                                      <span className="font-medium text-slate-700">{role.tier}</span>
                                      <span aria-hidden="true">·</span>
                                      <span title={role.location}>
                                        {formatCityCountry(role.city, role.country)}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums text-slate-700">
                                        {role.postedAt
                                          ? `Posted ${formatPostedDate(role.postedAt)} (${formatPostedAge(role.ageDays)})`
                                          : 'Post date unlisted'}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      {fit.hasLanguageGap ? (
                                        <span className="text-rose-700 font-medium">
                                          {role.languageRequired} ⚠ (Blocker)
                                        </span>
                                      ) : (
                                        <span className="text-emerald-700 font-medium">
                                          {role.languageRequired} ✓
                                        </span>
                                      )}
                                      <span aria-hidden="true">·</span>
                                      {role.visaStatus === 'verified-sponsored' ? (
                                        <span className="text-emerald-700 font-medium">
                                          Visa / Relocation Confirmed ✓
                                        </span>
                                      ) : role.visaStatus === 'restricted-local' ? (
                                        <span className="text-rose-700 font-medium">
                                          Local Residency Condition ⚠
                                        </span>
                                      ) : (
                                        <span>Visa Not Mentioned</span>
                                      )}
                                    </div>

                                    {fit.hasHardBlocker && blockerQuotes.length > 0 && (
                                      <div className="text-[11px] text-rose-700 space-y-0.5">
                                        {blockerQuotes.map((quote, qIdx) => (
                                          <div key={qIdx} className="italic">
                                            JD Evidence: “{quote}”
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    {(fit.matchedStack.length > 0 || fit.skillsToDevelop.length > 0) && (
                                      <div className="flex items-center flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
                                        {fit.matchedStack.length > 0 && (
                                          <span className="text-slate-600">
                                            <span className="font-medium text-slate-700">Matched Stack:</span>{' '}
                                            {fit.matchedStack.join(' · ')}
                                          </span>
                                        )}
                                        {fit.skillsToDevelop.length > 0 ? (
                                          <span className="text-amber-700 font-medium">
                                            To Develop: +{fit.skillsToDevelop.join(', +')}
                                          </span>
                                        ) : (
                                          <span className="text-emerald-700 font-medium">
                                            Full Stack Match ✓
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex items-center sm:flex-col sm:items-end justify-between gap-1 shrink-0">
                                    <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                                      <span
                                        className={`font-mono tabular-nums font-semibold ${fitColorClass(
                                          fit.fitPercent,
                                          fit.hasHardBlocker,
                                        )}`}
                                        data-testid="expanded-role-fit-score"
                                      >
                                        {fit.fitPercent}% fit
                                      </span>
                                      {role.techStack.length > 0 && (
                                        <span className="text-[11px] font-mono tabular-nums text-slate-500">
                                          ({fit.matchedStack.length}/{role.techStack.length} stack)
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-3 whitespace-nowrap">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onDeepScanRole({
                                            applyUrl: role.applyUrl,
                                            company: comp.company,
                                            title: role.title,
                                          })
                                        }
                                        disabled={isDeepScanning}
                                        data-testid="expanded-role-deep-scan-btn"
                                        className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-blue-700 disabled:text-blue-400 transition-colors"
                                      >
                                        <ScanSearch
                                          className={`w-3 h-3 ${isDeepScanning ? 'animate-pulse' : ''}`}
                                        />
                                        {isDeepScanning ? 'Scanning…' : 'Deep Scan'}
                                      </button>
                                      {(() => {
                                        const existing = findMatchingApplication(applications, {
                                          company: comp.company,
                                          title: role.title,
                                          applyUrl: role.applyUrl,
                                        });
                                        const isApplied = Boolean(existing && existing.stage !== 'Saved');
                                        return (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onMarkManualApplied({
                                                jobTitle: role.title,
                                                company: comp.company,
                                                location: formatCityCountry(role.city, role.country),
                                                portalName: role.source,
                                                applyUrl: role.applyUrl,
                                                companyCareersUrl: comp.careersUrl,
                                                matchScore: fit.fitPercent,
                                              })
                                            }
                                            data-testid="expanded-role-mark-applied-btn"
                                            className={`inline-flex items-center gap-1 font-medium transition-colors ${
                                              isApplied
                                                ? 'text-emerald-700'
                                                : 'text-slate-600 hover:text-emerald-700'
                                            }`}
                                          >
                                            <CheckCircle2 className="w-3 h-3" />
                                            {isApplied ? 'Applied ✓' : 'Mark Applied'}
                                          </button>
                                        );
                                      })()}
                                      <a
                                        href={role.applyUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                                      >
                                        Direct Apply
                                        <ExternalLink className="w-3 h-3" />
                                      </a>
                                    </div>
                                  </div>
                                </li>
                                );
                              })}
                            </ul>
                            {comp.roles.length > 20 && (
                              <p className="text-xs text-slate-500 mt-2">
                                Showing top 20 best-fitting of {comp.roles.length} live openings. Open{' '}
                                <a
                                  href={comp.careersUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-blue-700 hover:underline"
                                >
                                  {comp.company} Careers
                                </a>{' '}
                                for all roles.
                              </p>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
