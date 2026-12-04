import * as cheerio from 'cheerio';
import type {
  LinkedInDiscoveredCompany,
  LinkedInDiscoveryResult,
} from '../src/types/index.ts';
import {
  extractLanguageAudit,
  extractMajorTechStack,
  extractPrimaryDomain,
} from '../src/utils/germanyMarketInsights.ts';
import {
  classifySeniorityTier,
  isGermanyLocation,
  type RawGermanySeniorOpening,
} from '../src/utils/germanySeniorMarket.ts';
import {
  buildFallbackCareersUrl,
  detectAtsFromUrl,
  extractExternalApplyUrlFromLinkedInHtml,
  generateCompanySlugs,
  isStaffingAgencyName,
  parseLinkedInSearchUrl,
  type ResolvedAtsType,
} from '../src/utils/linkedinDiscovery.ts';
import { analyzeVisaAndRelocation } from '../src/utils/visaAudit.ts';
import { isSafeHttpUrl } from './urlGuard.ts';
import {
  getCachedGermanyMarket,
  mergeOpeningsIntoGermanyMarketSnapshot,
  scanGermanySeniorMarket,
} from './germanyMarket.ts';

interface LinkedInJobCard {
  jobId: string;
  title: string;
  company: string;
  location: string;
  linkedinUrl: string;
  postedAt: string | null;
}

interface CompanyBucket {
  company: string;
  jobs: LinkedInJobCard[];
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ATS_LABELS: Record<ResolvedAtsType, string> = {
  greenhouse: 'Greenhouse ATS',
  ashby: 'Ashby ATS',
  lever: 'Lever ATS',
  personio: 'Personio ATS',
  smartrecruiters: 'SmartRecruiters ATS',
  recruitee: 'Recruitee ATS',
  workable: 'Workable Careers',
  'careers-page': 'Company Career Page',
  'linkedin-direct': 'LinkedIn Full JD',
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toIsoDate(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    const ms = value < 1e12 ? value * 1000 : value;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

async function fetchWithTimeout(
  url: string,
  timeoutMs = 7000,
  accept = 'application/json, text/html;q=0.9',
): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: accept,
        'Accept-Language': 'en-US,en;q=0.9,de;q=0.8',
      },
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonSafe<T>(url: string, timeoutMs = 5500): Promise<T | null> {
  const res = await fetchWithTimeout(url, timeoutMs, 'application/json');
  if (!res || !res.ok) return null;
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchTextSafe(url: string, timeoutMs = 6000): Promise<string | null> {
  const res = await fetchWithTimeout(url, timeoutMs, 'text/html, application/xml, text/plain');
  if (!res || !res.ok) return null;
  try {
    return await res.text();
  } catch {
    return null;
  }
}

/**
 * Step 1: Crawls LinkedIn's public guest jobs search endpoint across paginated pages
 * with polite spacing and 429 backoff to extract live hiring companies in Germany.
 */
async function crawlLinkedInGuestJobs(
  keywords: string,
  location: string,
  maxPages: number,
): Promise<{ cards: LinkedInJobCard[]; pagesScanned: number }> {
  const cards: LinkedInJobCard[] = [];
  const seenJobIds = new Set<string>();
  let pagesScanned = 0;

  for (let page = 0; page < maxPages; page++) {
    const start = page * 10;
    const params = new URLSearchParams({
      keywords,
      location,
      start: String(start),
    });
    const url = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?${params.toString()}`;

    let res = await fetchWithTimeout(url, 9000, 'text/html');
    if (res && res.status === 429) {
      await sleep(1600);
      res = await fetchWithTimeout(url, 9000, 'text/html');
    }
    if (res && res.status === 429) {
      await sleep(2600);
      res = await fetchWithTimeout(url, 9000, 'text/html');
    }
    if (!res || !res.ok) {
      if (page > 0) break;
      continue;
    }

    const html = await res.text();
    const $ = cheerio.load(html);
    const items = $('li');
    pagesScanned += 1;

    if (items.length === 0) break;

    items.each((_, el) => {
      const title = $(el).find('.base-search-card__title').text().trim();
      const company = $(el).find('.base-search-card__subtitle').text().trim();
      const loc = $(el).find('.job-search-card__location').text().trim();
      const rawHref = $(el).find('a.base-card__full-link').attr('href') || '';
      const cleanHref = rawHref.split('?')[0];
      const urn = $(el).find('[data-entity-urn]').attr('data-entity-urn') || '';
      const idMatch = urn.match(/(\d+)$/) || cleanHref.match(/-(\d+)$/);
      const jobId = idMatch?.[1] || '';
      const timeAttr = $(el).find('time').attr('datetime') || '';

      if (!title || !company) return;
      if (isStaffingAgencyName(company)) return;
      if (jobId && seenJobIds.has(jobId)) return;
      if (jobId) seenJobIds.add(jobId);

      cards.push({
        jobId,
        title,
        company,
        location: loc || location,
        linkedinUrl: isSafeHttpUrl(cleanHref)
          ? cleanHref
          : jobId
            ? `https://www.linkedin.com/jobs/view/${jobId}`
            : `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(`${company} ${title}`)}&location=Germany`,
        postedAt: toIsoDate(timeAttr),
      });
    });

    if (page < maxPages - 1) {
      await sleep(650);
    }
  }

  return { cards, pagesScanned };
}

/**
 * Fetches Germany engineering roles from a specific Greenhouse board slug.
 */
async function probeGreenhouseSlug(
  slug: string,
  company: string,
  nowIso: string,
): Promise<{ openings: RawGermanySeniorOpening[]; careersUrl: string; boardUrl: string } | null> {
  const boardUrl = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`;
  const data = await fetchJsonSafe<{
    jobs?: Array<{
      id?: number;
      title?: string;
      absolute_url?: string;
      location?: { name?: string };
      content?: string;
      first_published?: string;
      updated_at?: string;
    }>;
  }>(boardUrl, 5000);

  if (!data || !Array.isArray(data.jobs) || data.jobs.length === 0) return null;

  const openings: RawGermanySeniorOpening[] = [];
  for (const job of data.jobs) {
    const title = (job.title || '').trim();
    const loc = (job.location?.name || '').trim();
    if (!isGermanyLocation(loc)) continue;
    if (!classifySeniorityTier(title)) continue;

    const content = job.content || '';
    const audit = analyzeVisaAndRelocation(content, nowIso);
    const langAudit = extractLanguageAudit(title, content);
    const applyUrl = job.id
      ? `https://job-boards.greenhouse.io/${slug}/jobs/${job.id}`
      : job.absolute_url && isSafeHttpUrl(job.absolute_url)
        ? job.absolute_url
        : `https://job-boards.greenhouse.io/${slug}`;

    openings.push({
      company,
      careersUrl: `https://job-boards.greenhouse.io/${slug}`,
      sourceBoard: 'LinkedIn -> Greenhouse ATS',
      title,
      location: loc,
      applyUrl,
      visaStatus: audit.status,
      postedAt: toIsoDate(job.first_published || job.updated_at),
      languageRequired: langAudit.languageRequired,
      languageEvidence: langAudit.evidenceQuote,
      restrictionQuotes: audit.restrictionQuotes,
      visaEvidence: audit.evidenceQuotes,
      deepScannedAt: nowIso,
      techStack: extractMajorTechStack(title, content),
      primaryDomain: extractPrimaryDomain(company, title, content),
    });
  }

  if (openings.length === 0) return null;
  return {
    openings,
    careersUrl: `https://job-boards.greenhouse.io/${slug}`,
    boardUrl,
  };
}

/**
 * Fetches Germany engineering roles from a specific Ashby board slug.
 */
async function probeAshbySlug(
  slug: string,
  company: string,
  nowIso: string,
): Promise<{ openings: RawGermanySeniorOpening[]; careersUrl: string; boardUrl: string } | null> {
  const boardUrl = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`;
  const data = await fetchJsonSafe<{
    jobs?: Array<{
      title?: string;
      location?: string;
      jobUrl?: string;
      applyUrl?: string;
      descriptionPlain?: string;
      publishedAt?: string;
    }>;
  }>(boardUrl, 5000);

  if (!data || !Array.isArray(data.jobs) || data.jobs.length === 0) return null;

  const openings: RawGermanySeniorOpening[] = [];
  for (const job of data.jobs) {
    const title = (job.title || '').trim();
    const loc = (job.location || '').trim();
    if (!isGermanyLocation(loc)) continue;
    if (!classifySeniorityTier(title)) continue;

    const desc = job.descriptionPlain || '';
    const audit = analyzeVisaAndRelocation(desc, nowIso);
    const langAudit = extractLanguageAudit(title, desc);
    const applyUrl =
      job.applyUrl && isSafeHttpUrl(job.applyUrl)
        ? job.applyUrl
        : job.jobUrl && isSafeHttpUrl(job.jobUrl)
          ? job.jobUrl
          : `https://jobs.ashbyhq.com/${slug}`;

    openings.push({
      company,
      companyStage: 'Startup / Scaleup',
      careersUrl: `https://jobs.ashbyhq.com/${slug}`,
      sourceBoard: 'LinkedIn -> Ashby ATS',
      title,
      location: loc,
      applyUrl,
      visaStatus: audit.status,
      postedAt: toIsoDate(job.publishedAt),
      languageRequired: langAudit.languageRequired,
      languageEvidence: langAudit.evidenceQuote,
      restrictionQuotes: audit.restrictionQuotes,
      visaEvidence: audit.evidenceQuotes,
      deepScannedAt: nowIso,
      techStack: extractMajorTechStack(title, desc),
      primaryDomain: extractPrimaryDomain(company, title, desc),
    });
  }

  if (openings.length === 0) return null;
  return {
    openings,
    careersUrl: `https://jobs.ashbyhq.com/${slug}`,
    boardUrl,
  };
}

/**
 * Fetches Germany engineering roles from a specific Lever board slug.
 */
async function probeLeverSlug(
  slug: string,
  company: string,
  nowIso: string,
): Promise<{ openings: RawGermanySeniorOpening[]; careersUrl: string; boardUrl: string } | null> {
  const boardUrl = `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`;
  const data = await fetchJsonSafe<
    Array<{
      text?: string;
      hostedUrl?: string;
      applyUrl?: string;
      createdAt?: number;
      descriptionPlain?: string;
      categories?: { location?: string; allLocations?: string[] };
    }>
  >(boardUrl, 4500);

  if (!Array.isArray(data) || data.length === 0) return null;

  const openings: RawGermanySeniorOpening[] = [];
  for (const job of data) {
    const title = (job.text || '').trim();
    const loc = (job.categories?.location || (job.categories?.allLocations || []).join(', ')).trim();
    if (!isGermanyLocation(loc)) continue;
    if (!classifySeniorityTier(title)) continue;

    const desc = job.descriptionPlain || '';
    const audit = analyzeVisaAndRelocation(desc, nowIso);
    const langAudit = extractLanguageAudit(title, desc);
    const applyUrl =
      job.hostedUrl && isSafeHttpUrl(job.hostedUrl)
        ? job.hostedUrl
        : job.applyUrl && isSafeHttpUrl(job.applyUrl)
          ? job.applyUrl
          : `https://jobs.lever.co/${slug}`;

    openings.push({
      company,
      careersUrl: `https://jobs.lever.co/${slug}`,
      sourceBoard: 'LinkedIn -> Lever ATS',
      title,
      location: loc,
      applyUrl,
      visaStatus: audit.status,
      postedAt: toIsoDate(job.createdAt),
      languageRequired: langAudit.languageRequired,
      languageEvidence: langAudit.evidenceQuote,
      restrictionQuotes: audit.restrictionQuotes,
      visaEvidence: audit.evidenceQuotes,
      deepScannedAt: nowIso,
      techStack: extractMajorTechStack(title, desc),
      primaryDomain: extractPrimaryDomain(company, title, desc),
    });
  }

  if (openings.length === 0) return null;
  return {
    openings,
    careersUrl: `https://jobs.lever.co/${slug}`,
    boardUrl,
  };
}

function extractXmlTag(block: string, tag: string): string {
  const rx = new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`, 'i');
  const m = block.match(rx);
  return m ? m[1].trim() : '';
}

/**
 * Fetches Germany engineering roles from a Personio XML career page ({slug}.jobs.personio.de/xml).
 */
async function probePersonioSlug(
  slug: string,
  company: string,
  nowIso: string,
): Promise<{ openings: RawGermanySeniorOpening[]; careersUrl: string; boardUrl: string } | null> {
  const boardUrl = `https://${encodeURIComponent(slug)}.jobs.personio.de/xml`;
  const xml = await fetchTextSafe(boardUrl, 4500);
  if (!xml || !xml.includes('<position>')) return null;

  const openings: RawGermanySeniorOpening[] = [];
  const blocks = xml.match(/<position>[\s\S]*?<\/position>/gi) || [];

  for (const block of blocks) {
    const id = extractXmlTag(block, 'id');
    const title = extractXmlTag(block, 'name');
    const office = extractXmlTag(block, 'office');
    const createdAt = extractXmlTag(block, 'createdAt');
    const desc = block.replace(/<[^>]+>/g, ' ');

    if (!title || !isGermanyLocation(office)) continue;
    if (!classifySeniorityTier(title)) continue;

    const audit = analyzeVisaAndRelocation(desc, nowIso);
    const langAudit = extractLanguageAudit(title, desc);
    const careersUrl = `https://${slug}.jobs.personio.de/`;
    const applyUrl = id ? `${careersUrl}job/${encodeURIComponent(id)}` : careersUrl;

    openings.push({
      company,
      companyStage: 'Startup / Scaleup',
      careersUrl,
      sourceBoard: 'LinkedIn -> Personio ATS',
      title,
      location: office,
      applyUrl,
      visaStatus: audit.status,
      postedAt: toIsoDate(createdAt),
      languageRequired: langAudit.languageRequired,
      languageEvidence: langAudit.evidenceQuote,
      restrictionQuotes: audit.restrictionQuotes,
      visaEvidence: audit.evidenceQuotes,
      deepScannedAt: nowIso,
      techStack: extractMajorTechStack(title, desc),
      primaryDomain: extractPrimaryDomain(company, title, desc),
    });
  }

  if (openings.length === 0) return null;
  return {
    openings,
    careersUrl: `https://${slug}.jobs.personio.de/`,
    boardUrl,
  };
}

/**
 * Fetches Germany engineering roles from SmartRecruiters public postings API.
 */
async function probeSmartRecruitersSlug(
  slug: string,
  company: string,
  nowIso: string,
): Promise<{ openings: RawGermanySeniorOpening[]; careersUrl: string; boardUrl: string } | null> {
  const boardUrl = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings?limit=50`;
  const data = await fetchJsonSafe<{
    content?: Array<{
      id?: string;
      name?: string;
      releasedDate?: string;
      location?: { city?: string; country?: string; remote?: boolean };
      ref?: string;
    }>;
  }>(boardUrl, 4500);

  if (!data || !Array.isArray(data.content) || data.content.length === 0) return null;

  const openings: RawGermanySeniorOpening[] = [];
  for (const job of data.content) {
    const title = (job.name || '').trim();
    const city = job.location?.city || '';
    const countryCode = (job.location?.country || '').toLowerCase();
    const loc = countryCode === 'de' ? `${city ? `${city}, ` : ''}Germany` : `${city} ${countryCode}`.trim();
    if (!isGermanyLocation(loc)) continue;
    if (!classifySeniorityTier(title)) continue;

    const careersUrl = `https://jobs.smartrecruiters.com/${slug}`;
    const applyUrl = job.id ? `${careersUrl}/${job.id}` : careersUrl;
    const langAudit = extractLanguageAudit(title, '');

    openings.push({
      company,
      careersUrl,
      sourceBoard: 'LinkedIn -> SmartRecruiters',
      title,
      location: loc || 'Germany',
      applyUrl,
      visaStatus: 'not-mentioned',
      postedAt: toIsoDate(job.releasedDate),
      languageRequired: langAudit.languageRequired,
      languageEvidence: langAudit.evidenceQuote,
      techStack: extractMajorTechStack(title, ''),
      primaryDomain: extractPrimaryDomain(company, title, ''),
      deepScannedAt: nowIso,
    });
  }

  if (openings.length === 0) return null;
  return {
    openings,
    careersUrl: `https://jobs.smartrecruiters.com/${slug}`,
    boardUrl,
  };
}

/**
 * Fetches Germany engineering roles from Recruitee public offers API ({slug}.recruitee.com/api/offers/).
 */
async function probeRecruiteeSlug(
  slug: string,
  company: string,
  nowIso: string,
): Promise<{ openings: RawGermanySeniorOpening[]; careersUrl: string; boardUrl: string } | null> {
  const boardUrl = `https://${encodeURIComponent(slug)}.recruitee.com/api/offers/`;
  const data = await fetchJsonSafe<{
    offers?: Array<{
      title?: string;
      location?: string;
      city?: string;
      country?: string;
      description?: string;
      requirements?: string;
      careers_url?: string;
      published_at?: string;
    }>;
  }>(boardUrl, 4500);

  if (!data || !Array.isArray(data.offers) || data.offers.length === 0) return null;

  const openings: RawGermanySeniorOpening[] = [];
  for (const offer of data.offers) {
    const title = (offer.title || '').trim();
    const loc = [offer.city, offer.country, offer.location].filter(Boolean).join(', ');
    if (!isGermanyLocation(loc)) continue;
    if (!classifySeniorityTier(title)) continue;

    const desc = `${offer.description || ''} ${offer.requirements || ''}`.replace(/<[^>]+>/g, ' ');
    const audit = analyzeVisaAndRelocation(desc, nowIso);
    const langAudit = extractLanguageAudit(title, desc);
    const careersUrl = `https://${slug}.recruitee.com/`;
    const applyUrl =
      offer.careers_url && isSafeHttpUrl(offer.careers_url) ? offer.careers_url : careersUrl;

    openings.push({
      company,
      companyStage: 'Startup / Scaleup',
      careersUrl,
      sourceBoard: 'LinkedIn -> Recruitee ATS',
      title,
      location: loc,
      applyUrl,
      visaStatus: audit.status,
      postedAt: toIsoDate(offer.published_at),
      languageRequired: langAudit.languageRequired,
      languageEvidence: langAudit.evidenceQuote,
      restrictionQuotes: audit.restrictionQuotes,
      visaEvidence: audit.evidenceQuotes,
      deepScannedAt: nowIso,
      techStack: extractMajorTechStack(title, desc),
      primaryDomain: extractPrimaryDomain(company, title, desc),
    });
  }

  if (openings.length === 0) return null;
  return {
    openings,
    careersUrl: `https://${slug}.recruitee.com/`,
    boardUrl,
  };
}

async function probeSpecificAts(
  ats: ResolvedAtsType,
  slug: string,
  company: string,
  nowIso: string,
): Promise<{
  atsType: ResolvedAtsType;
  openings: RawGermanySeniorOpening[];
  careersUrl: string;
  boardUrl?: string;
} | null> {
  if (ats === 'greenhouse') {
    const r = await probeGreenhouseSlug(slug, company, nowIso);
    return r ? { atsType: 'greenhouse', ...r } : null;
  }
  if (ats === 'ashby') {
    const r = await probeAshbySlug(slug, company, nowIso);
    return r ? { atsType: 'ashby', ...r } : null;
  }
  if (ats === 'lever') {
    const r = await probeLeverSlug(slug, company, nowIso);
    return r ? { atsType: 'lever', ...r } : null;
  }
  if (ats === 'personio') {
    const r = await probePersonioSlug(slug, company, nowIso);
    return r ? { atsType: 'personio', ...r } : null;
  }
  if (ats === 'smartrecruiters') {
    const r = await probeSmartRecruitersSlug(slug, company, nowIso);
    return r ? { atsType: 'smartrecruiters', ...r } : null;
  }
  if (ats === 'recruitee') {
    const r = await probeRecruiteeSlug(slug, company, nowIso);
    return r ? { atsType: 'recruitee', ...r } : null;
  }
  return null;
}

/**
 * Probes top candidate slugs across public ATS APIs (Greenhouse, Ashby, Personio, Lever, Recruitee)
 * for a company discovered on LinkedIn.
 */
async function probeCompanyPublicAtsBySlug(
  company: string,
  nowIso: string,
): Promise<{
  atsType: ResolvedAtsType;
  openings: RawGermanySeniorOpening[];
  careersUrl: string;
  boardUrl?: string;
} | null> {
  const slugs = generateCompanySlugs(company).slice(0, 2);
  if (slugs.length === 0) return null;

  const primarySlug = slugs[0];
  // Probe Greenhouse, Ashby, Personio, Lever, Recruitee in parallel for the primary slug
  const primaryChecks = await Promise.all([
    probeGreenhouseSlug(primarySlug, company, nowIso).then((r) =>
      r ? { atsType: 'greenhouse' as const, ...r } : null,
    ),
    probeAshbySlug(primarySlug, company, nowIso).then((r) =>
      r ? { atsType: 'ashby' as const, ...r } : null,
    ),
    probePersonioSlug(primarySlug, company, nowIso).then((r) =>
      r ? { atsType: 'personio' as const, ...r } : null,
    ),
    probeLeverSlug(primarySlug, company, nowIso).then((r) =>
      r ? { atsType: 'lever' as const, ...r } : null,
    ),
    probeRecruiteeSlug(primarySlug, company, nowIso).then((r) =>
      r ? { atsType: 'recruitee' as const, ...r } : null,
    ),
  ]);

  const primaryHit = primaryChecks.find(Boolean);
  if (primaryHit) return primaryHit;

  // If there is a second hyphenated/brand slug, try Greenhouse + Ashby + Personio
  if (slugs[1]) {
    const secondaryChecks = await Promise.all([
      probeGreenhouseSlug(slugs[1], company, nowIso).then((r) =>
        r ? { atsType: 'greenhouse' as const, ...r } : null,
      ),
      probeAshbySlug(slugs[1], company, nowIso).then((r) =>
        r ? { atsType: 'ashby' as const, ...r } : null,
      ),
      probePersonioSlug(slugs[1], company, nowIso).then((r) =>
        r ? { atsType: 'personio' as const, ...r } : null,
      ),
    ]);
    const secondaryHit = secondaryChecks.find(Boolean);
    if (secondaryHit) return secondaryHit;
  }

  return null;
}

/**
 * Fetches LinkedIn's public job detail HTML for a jobId to extract:
 * 1) Full job description text for deep Visa/Language/Tech-Stack audit
 * 2) External company career page / ATS apply URL (if offsite apply)
 */
async function fetchLinkedInJobDetail(jobId: string): Promise<{
  descriptionText: string;
  externalApplyUrl: string | null;
} | null> {
  if (!jobId) return null;
  const html = await fetchTextSafe(
    `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${encodeURIComponent(jobId)}`,
    6500,
  );
  if (!html) return null;

  const $ = cheerio.load(html);
  const descriptionText = $('.show-more-less-html__markup').text().replace(/\s+/g, ' ').trim();
  const externalApplyUrl = extractExternalApplyUrlFromLinkedInHtml(html);

  return {
    descriptionText,
    externalApplyUrl,
  };
}

/**
 * Resolves a single LinkedIn-discovered company to its official career page / ATS board
 * and deep-scans its Germany engineering openings.
 */
async function resolveAndScanLinkedInCompany(
  bucket: CompanyBucket,
  nowIso: string,
): Promise<{
  summary: LinkedInDiscoveredCompany;
  openings: RawGermanySeniorOpening[];
}> {
  const sampleJob = bucket.jobs[0];

  // 1. Direct ATS probe via generated company slugs
  const atsHit = await probeCompanyPublicAtsBySlug(bucket.company, nowIso);
  if (atsHit && atsHit.openings.length > 0) {
    const visaVerifiedCount = atsHit.openings.filter((o) => o.visaStatus === 'verified-sponsored').length;
    const englishFriendlyCount = atsHit.openings.filter(
      (o) => o.languageRequired === 'English Only' || o.languageRequired === 'German B1 (Helpful)',
    ).length;

    return {
      summary: {
        company: bucket.company,
        atsType: atsHit.atsType,
        atsLabel: ATS_LABELS[atsHit.atsType],
        careersUrl: atsHit.careersUrl,
        atsBoardUrl: atsHit.boardUrl,
        linkedinJobsSeen: bucket.jobs.length,
        germanyEngineeringRolesFound: atsHit.openings.length,
        sampleLocation: sampleJob.location,
        sampleTitle: atsHit.openings[0].title,
        visaVerifiedCount,
        englishFriendlyCount,
      },
      openings: atsHit.openings,
    };
  }

  // 2. Fallback: fetch LinkedIn public job detail to discover offsite career page URL + full JD
  const detail = await fetchLinkedInJobDetail(sampleJob.jobId);
  let resolvedAtsType: ResolvedAtsType = 'linkedin-direct';
  let resolvedCareersUrl = buildFallbackCareersUrl(bucket.company);
  let resolvedBoardUrl: string | undefined;

  if (detail?.externalApplyUrl) {
    const detected = detectAtsFromUrl(detail.externalApplyUrl);
    if (detected) {
      resolvedAtsType = detected.ats;
      resolvedCareersUrl = detected.careersUrl;
      resolvedBoardUrl = detected.atsBoardUrl;

      // If LinkedIn's external URL revealed an ATS board slug we hadn't tried yet, scan the FULL ATS board!
      if (detected.slug && detected.ats !== 'careers-page' && detected.ats !== 'workable') {
        const revealedHit = await probeSpecificAts(
          detected.ats,
          detected.slug,
          bucket.company,
          nowIso,
        );
        if (revealedHit && revealedHit.openings.length > 0) {
          const visaVerifiedCount = revealedHit.openings.filter(
            (o) => o.visaStatus === 'verified-sponsored',
          ).length;
          const englishFriendlyCount = revealedHit.openings.filter(
            (o) => o.languageRequired === 'English Only' || o.languageRequired === 'German B1 (Helpful)',
          ).length;

          return {
            summary: {
              company: bucket.company,
              atsType: revealedHit.atsType,
              atsLabel: ATS_LABELS[revealedHit.atsType],
              careersUrl: revealedHit.careersUrl,
              atsBoardUrl: revealedHit.boardUrl,
              linkedinJobsSeen: bucket.jobs.length,
              germanyEngineeringRolesFound: revealedHit.openings.length,
              sampleLocation: sampleJob.location,
              sampleTitle: revealedHit.openings[0].title,
              visaVerifiedCount,
              englishFriendlyCount,
            },
            openings: revealedHit.openings,
          };
        }
      }
    }
  }

  // 3. Build deeply-audited Germany engineering opening(s) from the LinkedIn job cards + full JD
  const openings: RawGermanySeniorOpening[] = [];
  for (let i = 0; i < bucket.jobs.length; i++) {
    const card = bucket.jobs[i];
    if (!isGermanyLocation(card.location)) continue;
    if (!classifySeniorityTier(card.title)) continue;

    const jdText = i === 0 && detail?.descriptionText ? detail.descriptionText : card.title;
    const audit = analyzeVisaAndRelocation(jdText, nowIso);
    const langAudit = extractLanguageAudit(card.title, jdText);

    openings.push({
      company: bucket.company,
      careersUrl: resolvedCareersUrl,
      sourceBoard:
        resolvedAtsType === 'careers-page'
          ? 'LinkedIn -> Career Page'
          : 'LinkedIn Germany',
      title: card.title,
      location: card.location,
      applyUrl:
        i === 0 && detail?.externalApplyUrl && isSafeHttpUrl(detail.externalApplyUrl)
          ? detail.externalApplyUrl
          : card.linkedinUrl,
      visaStatus: audit.status,
      postedAt: card.postedAt,
      languageRequired: langAudit.languageRequired,
      languageEvidence: langAudit.evidenceQuote,
      restrictionQuotes: audit.restrictionQuotes,
      visaEvidence: audit.evidenceQuotes,
      deepScannedAt: i === 0 && detail?.descriptionText ? nowIso : undefined,
      techStack: extractMajorTechStack(card.title, jdText),
      primaryDomain: extractPrimaryDomain(bucket.company, card.title, jdText),
    });
  }

  const visaVerifiedCount = openings.filter((o) => o.visaStatus === 'verified-sponsored').length;
  const englishFriendlyCount = openings.filter(
    (o) => o.languageRequired === 'English Only' || o.languageRequired === 'German B1 (Helpful)',
  ).length;

  return {
    summary: {
      company: bucket.company,
      atsType: resolvedAtsType,
      atsLabel: ATS_LABELS[resolvedAtsType],
      careersUrl: resolvedCareersUrl,
      atsBoardUrl: resolvedBoardUrl,
      linkedinJobsSeen: bucket.jobs.length,
      germanyEngineeringRolesFound: openings.length,
      sampleLocation: sampleJob.location,
      sampleTitle: openings[0]?.title || sampleJob.title,
      visaVerifiedCount,
      englishFriendlyCount,
    },
    openings,
  };
}

/**
 * Full end-to-end pipeline:
 * 1. Parses any LinkedIn Jobs search URL (e.g. https://www.linkedin.com/jobs/search-results/?keywords=germany)
 * 2. Crawls up to `maxPages` of live LinkedIn postings to extract unique hiring companies
 * 3. Resolves each company's official Career Page / ATS board (Greenhouse, Ashby, Personio, Lever, SmartRecruiters, Recruitee, or Offsite Career Page)
 * 4. Deep-scans every discovered opening for Visa/Relocation, German Language Level, and Tech Stack
 * 5. Merges all findings into the live GermanyMarketSnapshot for instant best-fit ranking.
 */
export async function scanLinkedInCompaniesAndCareerPages(input: {
  searchUrl: string;
  roleQuery?: string;
  maxPages?: number;
}): Promise<LinkedInDiscoveryResult> {
  const nowIso = new Date().toISOString();
  const parsed = parseLinkedInSearchUrl(input.searchUrl, input.roleQuery || 'Software Engineer');
  const maxPages = Math.max(2, Math.min(10, Math.round(Number(input.maxPages) || 6)));

  // Ensure baseline Germany Market snapshot exists before merging so we don't wipe existing ATS boards
  if (!getCachedGermanyMarket()) {
    await scanGermanySeniorMarket([]);
  }

  const { cards, pagesScanned } = await crawlLinkedInGuestJobs(
    parsed.keywords,
    parsed.location,
    maxPages,
  );

  // Group live LinkedIn postings by unique company
  const bucketMap = new Map<string, CompanyBucket>();
  for (const card of cards) {
    const key = card.company.trim().toLowerCase();
    if (!bucketMap.has(key)) {
      bucketMap.set(key, { company: card.company.trim(), jobs: [] });
    }
    bucketMap.get(key)!.jobs.push(card);
  }

  // Resolve up to 30 unique companies in bounded batches of 6 for fast response (~10–15s)
  const companyBuckets = Array.from(bucketMap.values()).slice(0, 30);
  const discoveredCompanies: LinkedInDiscoveredCompany[] = [];
  const allNewOpenings: RawGermanySeniorOpening[] = [];

  const BATCH_SIZE = 6;
  for (let i = 0; i < companyBuckets.length; i += BATCH_SIZE) {
    const batch = companyBuckets.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((bucket) => resolveAndScanLinkedInCompany(bucket, nowIso)),
    );

    for (const r of results) {
      if (r.status === 'fulfilled') {
        discoveredCompanies.push(r.value.summary);
        if (r.value.openings.length > 0) {
          allNewOpenings.push(...r.value.openings);
        }
      }
    }
  }

  // Sort discovered companies: public ATS boards with most Germany engineering roles first
  discoveredCompanies.sort((a, b) => {
    const aAts = a.atsType !== 'linkedin-direct' && a.atsType !== 'careers-page' ? 1 : 0;
    const bAts = b.atsType !== 'linkedin-direct' && b.atsType !== 'careers-page' ? 1 : 0;
    if (bAts !== aAts) return bAts - aAts;
    if (b.germanyEngineeringRolesFound !== a.germanyEngineeringRolesFound) {
      return b.germanyEngineeringRolesFound - a.germanyEngineeringRolesFound;
    }
    return b.linkedinJobsSeen - a.linkedinJobsSeen;
  });

  const atsBoardsResolved = discoveredCompanies.filter(
    (c) => c.atsType !== 'linkedin-direct' && c.atsType !== 'careers-page',
  ).length;
  const directCareerPagesResolved = discoveredCompanies.filter(
    (c) => c.atsType === 'careers-page',
  ).length;

  const snapshot = mergeOpeningsIntoGermanyMarketSnapshot(
    allNewOpenings,
    Math.max(1, atsBoardsResolved),
  );

  return {
    scannedAt: nowIso,
    inputUrl: parsed.originalUrl,
    effectiveKeywords: parsed.keywords,
    effectiveLocation: parsed.location,
    normalizedFromCountryKeyword: parsed.normalizedFromCountryKeyword,
    linkedinPagesScanned: pagesScanned,
    linkedinJobsScanned: cards.length,
    companiesDiscovered: discoveredCompanies.length,
    atsBoardsResolved,
    directCareerPagesResolved,
    openingsExtracted: allNewOpenings.length,
    discoveredCompanies,
    snapshot,
  };
}
