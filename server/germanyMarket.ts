import fs from 'node:fs';
import path from 'node:path';
import type {
  CompanyStage,
  GermanyMarketSnapshot,
  GermanyRoleSample,
  JobListing,
  LanguageRequirement,
} from '../src/types/index.ts';
import {
  extractLanguageAudit,
  extractMajorTechStack,
  extractPrimaryDomain,
} from '../src/utils/germanyMarketInsights.ts';
import {
  aggregateGermanySeniorMarket,
  classifySeniorityTier,
  extractGermanCity,
  isGermanyLocation,
  mapEuresLocationToGermany,
  type RawGermanySeniorOpening,
} from '../src/utils/germanySeniorMarket.ts';
import { analyzeVisaAndRelocation } from '../src/utils/visaAudit.ts';
import { isSafeHttpUrl, validateExternalPortalUrl } from './urlGuard.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CACHE_PATH = path.resolve(DATA_DIR, 'germany-market.json');

interface GreenhouseBoardTarget {
  token: string;
  company: string;
  companyStage: CompanyStage;
  careersUrl: string;
}

interface AshbyBoardTarget {
  slug: string;
  company: string;
  companyStage: CompanyStage;
  careersUrl: string;
}

interface LeverBoardTarget {
  slug: string;
  company: string;
  companyStage: CompanyStage;
  careersUrl: string;
}

interface PersonioBoardTarget {
  slug: string;
  company: string;
  companyStage: CompanyStage;
  careersUrl: string;
}

const GERMANY_GREENHOUSE_BOARDS: GreenhouseBoardTarget[] = [
  // Verified German Startups & Scaleups on Greenhouse
  { token: 'helsing', company: 'Helsing', companyStage: 'Startup / Scaleup', careersUrl: 'https://helsing.ai/careers' },
  { token: 'raisin', company: 'Raisin', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.raisin.com/careers/' },
  { token: 'solarisbank', company: 'Solaris', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.solarisgroup.com/en/careers/' },
  { token: 'grover', company: 'Grover', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.grover.com/careers' },
  { token: 'hive', company: 'Hive', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.hive.app/careers' },
  { token: 'sumup', company: 'SumUp', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.sumup.com/careers/' },
  { token: 'n26', company: 'N26 Bank SE', companyStage: 'Startup / Scaleup', careersUrl: 'https://n26.com/en-eu/careers' },
  { token: 'contentful', company: 'Contentful GmbH', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.contentful.com/careers/' },
  { token: 'getyourguide', company: 'GetYourGuide', companyStage: 'Startup / Scaleup', careersUrl: 'https://careers.getyourguide.com/' },
  { token: 'flix', company: 'Flix SE', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.flixcareers.com/' },
  { token: 'wolt', company: 'Wolt', companyStage: 'Startup / Scaleup', careersUrl: 'https://careers.wolt.com/' },
  // Global & Enterprise Tech with German Engineering Hubs
  { token: 'databricks', company: 'Databricks', companyStage: 'Enterprise / Tech', careersUrl: 'https://www.databricks.com/company/careers/open-positions' },
  { token: 'celonis', company: 'Celonis SE', companyStage: 'Enterprise / Tech', careersUrl: 'https://www.celonis.com/careers/jobs/' },
  { token: 'grafanalabs', company: 'Grafana Labs', companyStage: 'Enterprise / Tech', careersUrl: 'https://grafana.com/about/careers/open-positions/' },
  { token: 'hellofresh', company: 'HelloFresh SE', companyStage: 'Enterprise / Tech', careersUrl: 'https://careers.hellofresh.com/global/en' },
  { token: 'mongodb', company: 'MongoDB', companyStage: 'Enterprise / Tech', careersUrl: 'https://www.mongodb.com/careers' },
  { token: 'elastic', company: 'Elastic', companyStage: 'Enterprise / Tech', careersUrl: 'https://jobs.elastic.co/jobs' },
  { token: 'gitlab', company: 'GitLab', companyStage: 'Enterprise / Tech', careersUrl: 'https://about.gitlab.com/jobs/' },
  { token: 'stripe', company: 'Stripe', companyStage: 'Enterprise / Tech', careersUrl: 'https://stripe.com/jobs' },
  { token: 'datadog', company: 'Datadog', companyStage: 'Enterprise / Tech', careersUrl: 'https://careers.datadoghq.com/' },
  { token: 'cloudflare', company: 'Cloudflare', companyStage: 'Enterprise / Tech', careersUrl: 'https://www.cloudflare.com/careers/' },
  { token: 'confluent', company: 'Confluent', companyStage: 'Enterprise / Tech', careersUrl: 'https://www.confluent.io/careers/' },
  { token: 'cockroachlabs', company: 'Cockroach Labs', companyStage: 'Enterprise / Tech', careersUrl: 'https://www.cockroachlabs.com/careers/' },
];

const GERMANY_ASHBY_BOARDS: AshbyBoardTarget[] = [
  // Verified German & European Startups hiring in Germany on Ashby
  { slug: 'enpal', company: 'Enpal', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.enpal.de/karriere' },
  { slug: 'n8n', company: 'n8n GmbH', companyStage: 'Startup / Scaleup', careersUrl: 'https://n8n.io/careers' },
  { slug: 'upvest', company: 'Upvest', companyStage: 'Startup / Scaleup', careersUrl: 'https://upvest.co/careers' },
  { slug: 'parloa', company: 'Parloa', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.parloa.com/careers/' },
  { slug: 'taktile', company: 'Taktile', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.taktile.com/careers' },
  { slug: 'black-forest-labs', company: 'Black Forest Labs', companyStage: 'Startup / Scaleup', careersUrl: 'https://blackforestlabs.ai/careers/' },
  { slug: 'plancraft', company: 'Plancraft', companyStage: 'Startup / Scaleup', careersUrl: 'https://plancraft.com/karriere' },
  { slug: 'bunch', company: 'bunch', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.bunch.capital/careers' },
  { slug: 'billie', company: 'Billie', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.billie.io/careers' },
  { slug: 'pennylane', company: 'Pennylane', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.pennylane.com/careers' },
  { slug: 'qonto', company: 'Qonto', companyStage: 'Startup / Scaleup', careersUrl: 'https://qonto.com/en/careers' },
  { slug: 'plane', company: 'Plane', companyStage: 'Startup / Scaleup', careersUrl: 'https://plane.so/careers' },
  { slug: 'deepl', company: 'DeepL SE', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.deepl.com/en/jobs' },
  { slug: 'langfuse', company: 'Langfuse', companyStage: 'Startup / Scaleup', careersUrl: 'https://langfuse.com/careers' },
  { slug: 'mistral', company: 'Mistral AI', companyStage: 'Startup / Scaleup', careersUrl: 'https://mistral.ai/careers/' },
  { slug: 'openai', company: 'OpenAI Europe', companyStage: 'Enterprise / Tech', careersUrl: 'https://openai.com/careers' },
  { slug: 'sentry', company: 'Sentry', companyStage: 'Enterprise / Tech', careersUrl: 'https://sentry.io/careers/' },
];

const GERMANY_LEVER_BOARDS: LeverBoardTarget[] = [
  { slug: 'finn', company: 'FINN', companyStage: 'Startup / Scaleup', careersUrl: 'https://www.finn.com/en-DE/careers' },
];

const GERMANY_PERSONIO_BOARDS: PersonioBoardTarget[] = [
  { slug: 'ottonova', company: 'ottonova', companyStage: 'Startup / Scaleup', careersUrl: 'https://ottonova.jobs.personio.de/' },
  { slug: 'proglove', company: 'ProGlove', companyStage: 'Startup / Scaleup', careersUrl: 'https://proglove.jobs.personio.de/' },
  { slug: 'clark', company: 'CLARK', companyStage: 'Startup / Scaleup', careersUrl: 'https://clark.jobs.personio.de/' },
  { slug: 'twaice', company: 'TWAICE', companyStage: 'Startup / Scaleup', careersUrl: 'https://twaice.jobs.personio.de/' },
];

const STAFFING_AGENCY_RX =
  /\b(?:hays|ferchau|brunel|randstad|adecco|amadeus\s*fire|gulp|robert\s*half|michael\s*page|page\s*personnel|dis\s+ag|manpower|experis|modis|akkodis|alten\s+gmbh|bertrandt|solcom|computer\s*futures|progressive\s*recruitment|sThree|k-tronik|personalberatung|zeitarbeit)\b/i;

function toIsoDate(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    // Handle Unix seconds (< 1e12) vs milliseconds (>= 1e12)
    const ms = value < 1e12 ? value * 1000 : value;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 10000,
  init?: RequestInit,
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'KarriereFlowBot/1.0 (+https://karriereflow.eu)',
        Accept: 'application/json',
        ...(init?.headers || {}),
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 9000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'KarriereFlowBot/1.0 (+https://karriereflow.eu)',
        Accept: 'application/xml, text/xml, text/plain',
      },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGreenhouseGermanyOpenings(
  board: GreenhouseBoardTarget,
  nowIso: string,
): Promise<RawGermanySeniorOpening[]> {
  const data = await fetchJsonWithTimeout<{
    jobs?: Array<{
      id?: number;
      title?: string;
      absolute_url?: string;
      location?: { name?: string };
      content?: string;
      first_published?: string;
      updated_at?: string;
    }>;
  }>(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.token)}/jobs?content=true`, 10000);

  if (!data || !Array.isArray(data.jobs)) return [];

  const matched: RawGermanySeniorOpening[] = [];
  for (const job of data.jobs) {
    const title = (job.title || '').trim();
    const location = (job.location?.name || '').trim();
    if (!isGermanyLocation(location)) continue;
    if (!classifySeniorityTier(title)) continue;

    const content = job.content || '';
    const audit = analyzeVisaAndRelocation(content, nowIso);
    const langAudit = extractLanguageAudit(title, content);
    const directUrl = job.id
      ? `https://job-boards.greenhouse.io/${board.token}/jobs/${job.id}`
      : job.absolute_url && isSafeHttpUrl(job.absolute_url)
        ? job.absolute_url
        : board.careersUrl;

    matched.push({
      company: board.company,
      companyStage: board.companyStage,
      careersUrl: board.careersUrl,
      sourceBoard: 'Greenhouse ATS',
      title,
      location,
      applyUrl: directUrl,
      visaStatus: audit.status,
      postedAt: toIsoDate(job.first_published || job.updated_at),
      languageRequired: langAudit.languageRequired,
      languageEvidence: langAudit.evidenceQuote,
      restrictionQuotes: audit.restrictionQuotes,
      visaEvidence: audit.evidenceQuotes,
      deepScannedAt: nowIso,
      techStack: extractMajorTechStack(title, content),
      primaryDomain: extractPrimaryDomain(board.company, title, content),
    });
  }
  return matched;
}

async function fetchAshbyGermanyOpenings(
  board: AshbyBoardTarget,
  nowIso: string,
): Promise<RawGermanySeniorOpening[]> {
  const data = await fetchJsonWithTimeout<{
    jobs?: Array<{
      title?: string;
      location?: string;
      jobUrl?: string;
      applyUrl?: string;
      descriptionPlain?: string;
      publishedAt?: string;
    }>;
  }>(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board.slug)}`, 9500);

  if (!data || !Array.isArray(data.jobs)) return [];

  const matched: RawGermanySeniorOpening[] = [];
  for (const job of data.jobs) {
    const title = (job.title || '').trim();
    const location = (job.location || '').trim();
    if (!isGermanyLocation(location)) continue;
    if (!classifySeniorityTier(title)) continue;

    const desc = job.descriptionPlain || '';
    const audit = analyzeVisaAndRelocation(desc, nowIso);
    const langAudit = extractLanguageAudit(title, desc);
    const applyUrl =
      job.applyUrl && isSafeHttpUrl(job.applyUrl)
        ? job.applyUrl
        : job.jobUrl && isSafeHttpUrl(job.jobUrl)
          ? job.jobUrl
          : board.careersUrl;

    matched.push({
      company: board.company,
      companyStage: board.companyStage,
      careersUrl: board.careersUrl,
      sourceBoard: 'Ashby ATS',
      title,
      location,
      applyUrl,
      visaStatus: audit.status,
      postedAt: toIsoDate(job.publishedAt),
      languageRequired: langAudit.languageRequired,
      languageEvidence: langAudit.evidenceQuote,
      restrictionQuotes: audit.restrictionQuotes,
      visaEvidence: audit.evidenceQuotes,
      deepScannedAt: nowIso,
      techStack: extractMajorTechStack(title, desc),
      primaryDomain: extractPrimaryDomain(board.company, title, desc),
    });
  }
  return matched;
}

async function fetchLeverGermanyOpenings(
  board: LeverBoardTarget,
  nowIso: string,
): Promise<RawGermanySeniorOpening[]> {
  const data = await fetchJsonWithTimeout<
    Array<{
      text?: string;
      hostedUrl?: string;
      applyUrl?: string;
      createdAt?: number;
      descriptionPlain?: string;
      categories?: { location?: string; allLocations?: string[] };
    }>
  >(`https://api.lever.co/v0/postings/${encodeURIComponent(board.slug)}?mode=json`, 9000);

  if (!Array.isArray(data)) return [];

  const matched: RawGermanySeniorOpening[] = [];
  for (const job of data) {
    const title = (job.text || '').trim();
    const location =
      (job.categories?.location || (job.categories?.allLocations || []).join(', ')).trim();
    if (!isGermanyLocation(location)) continue;
    if (!classifySeniorityTier(title)) continue;

    const desc = job.descriptionPlain || '';
    const audit = analyzeVisaAndRelocation(desc, nowIso);
    const langAudit = extractLanguageAudit(title, desc);
    const applyUrl =
      job.hostedUrl && isSafeHttpUrl(job.hostedUrl)
        ? job.hostedUrl
        : job.applyUrl && isSafeHttpUrl(job.applyUrl)
          ? job.applyUrl
          : board.careersUrl;

    matched.push({
      company: board.company,
      companyStage: board.companyStage,
      careersUrl: board.careersUrl,
      sourceBoard: 'Lever ATS',
      title,
      location,
      applyUrl,
      visaStatus: audit.status,
      postedAt: toIsoDate(job.createdAt),
      languageRequired: langAudit.languageRequired,
      languageEvidence: langAudit.evidenceQuote,
      restrictionQuotes: audit.restrictionQuotes,
      visaEvidence: audit.evidenceQuotes,
      deepScannedAt: nowIso,
      techStack: extractMajorTechStack(title, desc),
      primaryDomain: extractPrimaryDomain(board.company, title, desc),
    });
  }
  return matched;
}

function extractXmlTag(block: string, tag: string): string {
  const rx = new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`, 'i');
  const m = block.match(rx);
  return m ? m[1].trim() : '';
}

async function fetchPersonioGermanyOpenings(
  board: PersonioBoardTarget,
  nowIso: string,
): Promise<RawGermanySeniorOpening[]> {
  const xml = await fetchTextWithTimeout(`https://${encodeURIComponent(board.slug)}.jobs.personio.de/xml`, 9000);
  if (!xml || !xml.includes('<position>')) return [];

  const matched: RawGermanySeniorOpening[] = [];
  const positionBlocks = xml.match(/<position>[\s\S]*?<\/position>/gi) || [];

  for (const block of positionBlocks) {
    const id = extractXmlTag(block, 'id');
    const title = extractXmlTag(block, 'name');
    const office = extractXmlTag(block, 'office');
    const createdAt = extractXmlTag(block, 'createdAt');
    const description = block.replace(/<[^>]+>/g, ' ');

    if (!title || !isGermanyLocation(office)) continue;
    if (!classifySeniorityTier(title)) continue;

    const audit = analyzeVisaAndRelocation(description, nowIso);
    const langAudit = extractLanguageAudit(title, description);
    const applyUrl = id
      ? `https://${board.slug}.jobs.personio.de/job/${encodeURIComponent(id)}`
      : board.careersUrl;

    matched.push({
      company: board.company,
      companyStage: board.companyStage,
      careersUrl: board.careersUrl,
      sourceBoard: 'Personio ATS',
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
      techStack: extractMajorTechStack(title, description),
      primaryDomain: extractPrimaryDomain(board.company, title, description),
    });
  }
  return matched;
}

async function fetchEuresGermanyOpenings(
  keyword: string,
  nowIso: string,
): Promise<RawGermanySeniorOpening[]> {
  const data = await fetchJsonWithTimeout<{
    jvs?: Array<{
      id?: string;
      title?: string;
      description?: string;
      creationDate?: number;
      lastModificationDate?: number;
      locationMap?: Record<string, Array<string | null>>;
      employer?: { name?: string | null; website?: string | null };
    }>;
  }>(
    'https://europa.eu/eures/api/jv-searchengine/public/jv-search/search',
    14000,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      body: JSON.stringify({
        resultsPerPage: 50,
        page: 1,
        sortSearch: 'BEST_MATCH',
        keywords: [{ keyword, specificSearchCode: 'EVERYWHERE' }],
        locationCodes: ['de'],
      }),
    },
  );

  if (!data || !Array.isArray(data.jvs)) return [];

  const matched: RawGermanySeniorOpening[] = [];
  for (const item of data.jvs) {
    const title = (item.title || '').trim();
    const employerName = (item.employer?.name || '').trim();
    if (!title || !employerName) continue;
    if (STAFFING_AGENCY_RX.test(employerName)) continue;
    if (!classifySeniorityTier(title)) continue;

    const nutsCodes = item.locationMap?.DE || [];
    const location = mapEuresLocationToGermany(nutsCodes, `${title} ${(item.description || '').slice(0, 600)}`);
    const desc = item.description || '';
    const audit = analyzeVisaAndRelocation(desc, nowIso);
    const langAudit = extractLanguageAudit(title, desc);
    const detailUrl = item.id
      ? `https://europa.eu/eures/portal/jv-se/jv-details/${encodeURIComponent(item.id)}?lang=en`
      : 'https://europa.eu/eures/portal/jv-se/search?locationCodes=de&lang=en';

    const careersUrl =
      item.employer?.website && isSafeHttpUrl(item.employer.website)
        ? item.employer.website
        : detailUrl;

    matched.push({
      company: employerName,
      careersUrl,
      sourceBoard: 'EURES Germany',
      title,
      location,
      applyUrl: detailUrl,
      visaStatus: audit.status,
      postedAt: toIsoDate(item.creationDate || item.lastModificationDate),
      languageRequired: langAudit.languageRequired,
      languageEvidence: langAudit.evidenceQuote,
      restrictionQuotes: audit.restrictionQuotes,
      visaEvidence: audit.evidenceQuotes,
      deepScannedAt: nowIso,
      techStack: extractMajorTechStack(title, desc),
      primaryDomain: extractPrimaryDomain(employerName, title, desc),
    });
  }
  return matched;
}

async function fetchArbeitnowGermanyOpenings(
  page: number,
  nowIso: string,
): Promise<RawGermanySeniorOpening[]> {
  const data = await fetchJsonWithTimeout<{
    data?: Array<{
      company_name?: string;
      title?: string;
      description?: string;
      url?: string;
      location?: string;
      created_at?: number;
    }>;
  }>(`https://www.arbeitnow.com/api/job-board-api?page=${page}`, 8500);

  if (!data || !Array.isArray(data.data)) return [];

  const matched: RawGermanySeniorOpening[] = [];
  for (const item of data.data) {
    const title = (item.title || '').trim();
    const company = (item.company_name || '').trim();
    const location = (item.location || '').trim();
    const url = item.url && isSafeHttpUrl(item.url) ? item.url : 'https://www.arbeitnow.com/visa-sponsorship-jobs';
    if (!company || !title) continue;
    if (STAFFING_AGENCY_RX.test(company)) continue;
    if (!isGermanyLocation(location, url)) continue;
    if (!classifySeniorityTier(title)) continue;

    const desc = item.description || '';
    const audit = analyzeVisaAndRelocation(desc, nowIso);
    const langAudit = extractLanguageAudit(title, desc);
    matched.push({
      company,
      companyStage: 'Startup / Scaleup',
      careersUrl: `https://www.google.com/search?q=${encodeURIComponent(`${company} careers Germany`)}`,
      sourceBoard: 'Arbeitnow Germany',
      title,
      location: location || 'Germany',
      applyUrl: url,
      visaStatus: audit.status,
      postedAt: toIsoDate(item.created_at),
      languageRequired: langAudit.languageRequired,
      languageEvidence: langAudit.evidenceQuote,
      restrictionQuotes: audit.restrictionQuotes,
      visaEvidence: audit.evidenceQuotes,
      deepScannedAt: nowIso,
      techStack: extractMajorTechStack(title, desc),
      primaryDomain: extractPrimaryDomain(company, title, desc),
    });
  }
  return matched;
}

async function fetchJobicyGermanyOpenings(nowIso: string): Promise<RawGermanySeniorOpening[]> {
  const data = await fetchJsonWithTimeout<{
    jobs?: Array<{
      url?: string;
      jobTitle?: string;
      companyName?: string;
      jobGeo?: string;
      jobDescription?: string;
      jobExcerpt?: string;
      pubDate?: string;
    }>;
  }>('https://jobicy.com/api/v2/remote-jobs?count=50&geo=germany&industry=dev', 8500);

  if (!data || !Array.isArray(data.jobs)) return [];

  const matched: RawGermanySeniorOpening[] = [];
  for (const item of data.jobs) {
    const title = (item.jobTitle || '').replace(/<[^>]+>/g, '').trim();
    const company = (item.companyName || '').replace(/<[^>]+>/g, '').trim();
    const location = (item.jobGeo || 'Remote, Germany').trim();
    const url = item.url && isSafeHttpUrl(item.url) ? item.url : 'https://jobicy.com/jobs-germany';
    if (!company || !title) continue;
    if (!isGermanyLocation(location)) continue;
    if (!classifySeniorityTier(title)) continue;

    const desc = item.jobDescription || item.jobExcerpt || '';
    const audit = analyzeVisaAndRelocation(desc, nowIso);
    const langAudit = extractLanguageAudit(title, desc);
    matched.push({
      company,
      careersUrl: `https://www.google.com/search?q=${encodeURIComponent(`${company} careers Germany`)}`,
      sourceBoard: 'Jobicy Germany',
      title,
      location,
      applyUrl: url,
      visaStatus: audit.status,
      postedAt: toIsoDate(item.pubDate),
      languageRequired: langAudit.languageRequired,
      languageEvidence: langAudit.evidenceQuote,
      restrictionQuotes: audit.restrictionQuotes,
      visaEvidence: audit.evidenceQuotes,
      deepScannedAt: nowIso,
      techStack: extractMajorTechStack(title, desc),
      primaryDomain: extractPrimaryDomain(company, title, desc),
    });
  }
  return matched;
}

let cachedSnapshot: GermanyMarketSnapshot | null = null;

function loadCachedSnapshot(): GermanyMarketSnapshot | null {
  if (cachedSnapshot) return cachedSnapshot;
  try {
    if (fs.existsSync(CACHE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf-8')) as GermanyMarketSnapshot;
      const hasDeepScanMetadata =
        parsed &&
        Array.isArray(parsed.companies) &&
        typeof parsed.englishFriendlyCompaniesCount === 'number' &&
        parsed.companies.some((c) => c.roles.some((r) => Boolean(r.deepScannedAt)));
      if (hasDeepScanMetadata) {
        cachedSnapshot = parsed;
        return parsed;
      }
    }
  } catch {
    // ignore corrupt or old-schema cache
  }
  return null;
}

function saveCachedSnapshot(snapshot: GermanyMarketSnapshot): void {
  cachedSnapshot = snapshot;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${CACHE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2), 'utf-8');
    fs.renameSync(tmp, CACHE_PATH);
  } catch (err) {
    console.error('Failed to persist Germany market snapshot:', err);
  }
}

export function getCachedGermanyMarket(): GermanyMarketSnapshot | null {
  return loadCachedSnapshot();
}

/**
 * Performs a live parallel scan across:
 * - 23 German Startup & Tech Greenhouse ATS boards
 * - 17 German & European Startup Ashby ATS boards
 * - Lever ATS (FINN) & 5 Personio XML German startup boards
 * - EURES Official European Commission Germany API (4 SE/Senior/Staff/Architect queries)
 * - Arbeitnow Germany API (pages 1–4) & Jobicy Germany Dev API
 * - Plus any stored Germany engineering jobs in the user's feed
 */
export async function scanGermanySeniorMarket(
  existingJobs: JobListing[] = [],
): Promise<GermanyMarketSnapshot> {
  const nowIso = new Date().toISOString();

  const tasks: Array<Promise<RawGermanySeniorOpening[]>> = [
    ...GERMANY_GREENHOUSE_BOARDS.map((b) => fetchGreenhouseGermanyOpenings(b, nowIso)),
    ...GERMANY_ASHBY_BOARDS.map((b) => fetchAshbyGermanyOpenings(b, nowIso)),
    ...GERMANY_LEVER_BOARDS.map((b) => fetchLeverGermanyOpenings(b, nowIso)),
    ...GERMANY_PERSONIO_BOARDS.map((b) => fetchPersonioGermanyOpenings(b, nowIso)),
    fetchEuresGermanyOpenings('Senior Software Engineer', nowIso),
    fetchEuresGermanyOpenings('Software Engineer', nowIso),
    fetchEuresGermanyOpenings('Software Architect', nowIso),
    fetchArbeitnowGermanyOpenings(1, nowIso),
    fetchArbeitnowGermanyOpenings(2, nowIso),
    fetchArbeitnowGermanyOpenings(3, nowIso),
    fetchArbeitnowGermanyOpenings(4, nowIso),
    fetchJobicyGermanyOpenings(nowIso),
  ];

  const settled = await Promise.allSettled(tasks);
  const allOpenings: RawGermanySeniorOpening[] = [];

  for (const result of settled) {
    if (result.status === 'fulfilled' && result.value.length > 0) {
      allOpenings.push(...result.value);
    }
  }

  // Fold in any Germany engineering roles already stored in the user's feed
  for (const job of existingJobs) {
    if (!isGermanyLocation(job.location, job.applyUrl || job.sourceUrl)) continue;
    if (!classifySeniorityTier(job.title)) continue;
    const desc = `${job.description || ''} ${(job.skills || []).join(' ')}`;
    const extractedStack = extractMajorTechStack(job.title, desc);
    const langAudit = extractLanguageAudit(job.title, desc);
    const explicitLang: LanguageRequirement =
      job.germanRequired === 'C1' || job.germanRequired === 'Native'
        ? 'German C1 / Fluent'
        : job.germanRequired === 'B2'
          ? 'German B2'
          : job.germanRequired === 'B1'
            ? 'German B1 (Helpful)'
            : langAudit.languageRequired;

    allOpenings.push({
      company: job.company,
      careersUrl: job.companyCareersUrl || job.sourceUrl,
      sourceBoard: job.portalName,
      title: job.title,
      location: job.location,
      applyUrl: job.applyUrl || job.sourceUrl,
      visaStatus: job.visaAudit?.status ?? (job.visaSponsorship ? 'verified-sponsored' : 'not-mentioned'),
      postedAt: toIsoDate(job.postedAt),
      languageRequired: explicitLang,
      languageEvidence: langAudit.evidenceQuote,
      restrictionQuotes: job.visaAudit?.restrictionQuotes,
      visaEvidence: job.visaAudit?.evidenceQuotes,
      deepScannedAt: job.visaAudit?.scannedAt || nowIso,
      techStack: extractedStack.length > 0 ? extractedStack : job.skills.slice(0, 6),
      primaryDomain: extractPrimaryDomain(job.company, job.title, desc),
    });
  }

  const totalSources =
    GERMANY_GREENHOUSE_BOARDS.length +
    GERMANY_ASHBY_BOARDS.length +
    GERMANY_LEVER_BOARDS.length +
    GERMANY_PERSONIO_BOARDS.length +
    3; // + EURES Germany + Arbeitnow Germany + Jobicy Germany

  const snapshot = aggregateGermanySeniorMarket(allOpenings, totalSources, nowIso);
  saveCachedSnapshot(snapshot);
  return snapshot;
}

/**
 * Merges newly discovered openings (e.g. from LinkedIn company -> career page ATS resolution)
 * into the live GermanyMarketSnapshot, preserving existing companies and deduplicating roles.
 */
export function mergeOpeningsIntoGermanyMarketSnapshot(
  newOpenings: RawGermanySeniorOpening[],
  extraSourcesScanned = 0,
): GermanyMarketSnapshot {
  const nowIso = new Date().toISOString();
  const existing = loadCachedSnapshot();
  const combined: RawGermanySeniorOpening[] = [...newOpenings];

  if (existing) {
    for (const comp of existing.companies) {
      for (const role of comp.roles) {
        combined.push({
          company: comp.company,
          companyStage: comp.companyStage,
          careersUrl: comp.careersUrl,
          sourceBoard: role.source || comp.sourceBoard,
          title: role.title,
          location: role.location,
          applyUrl: role.applyUrl,
          visaStatus: role.visaStatus,
          postedAt: role.postedAt,
          languageRequired: role.languageRequired,
          languageEvidence: role.languageEvidence,
          restrictionQuotes: role.restrictionQuotes,
          visaEvidence: role.visaEvidence,
          deepScannedAt: role.deepScannedAt,
          techStack: role.techStack,
          primaryDomain: role.primaryDomain,
        });
      }
    }
  }

  const totalSources = (existing?.sourcesScanned ?? 0) + extraSourcesScanned;
  const merged = aggregateGermanySeniorMarket(combined, totalSources, nowIso);
  saveCachedSnapshot(merged);
  return merged;
}

function resolveGreenhouseApiUrl(rawUrl: string, companyHint?: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const ghPathMatch = parsed.pathname.match(/^\/([^/]+)\/jobs\/(\d+)/i);
    if (host.includes('greenhouse.io') && ghPathMatch) {
      return `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(ghPathMatch[1])}/jobs/${encodeURIComponent(ghPathMatch[2])}`;
    }

    const ghJid = parsed.searchParams.get('gh_jid');
    if (ghJid && /^\d+$/.test(ghJid)) {
      const normalizedHint = (companyHint || '').trim().toLowerCase();
      const matchedBoard = GERMANY_GREENHOUSE_BOARDS.find(
        (b) =>
          host.includes(b.token.toLowerCase()) ||
          (normalizedHint && b.company.toLowerCase() === normalizedHint),
      );
      if (matchedBoard) {
        return `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(matchedBoard.token)}/jobs/${encodeURIComponent(ghJid)}`;
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function fetchLiveJobPageText(
  normalizedUrl: string,
  companyHint?: string,
): Promise<{ text: string; fetchedTitle?: string }> {
  const ghApiUrl = resolveGreenhouseApiUrl(normalizedUrl, companyHint);
  if (ghApiUrl) {
    const ghJob = await fetchJsonWithTimeout<{ title?: string; content?: string }>(ghApiUrl, 10000);
    if (ghJob && typeof ghJob.content === 'string' && ghJob.content.trim().length > 40) {
      return { text: ghJob.content, fetchedTitle: ghJob.title };
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 11000);
  try {
    const res = await fetch(normalizedUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9,de;q=0.8',
      },
    });
    if (!res.ok) {
      throw new Error(`Employer page responded with HTTP ${res.status}.`);
    }
    const html = await res.text();
    return { text: html.slice(0, 1_500_000) };
  } finally {
    clearTimeout(timer);
  }
}

function recomputeCompanyAndSnapshotCounts(snapshot: GermanyMarketSnapshot): void {
  for (const comp of snapshot.companies) {
    let englishFriendlyCount = 0;
    let germanRequiredCount = 0;
    let germanC1Count = 0;
    let germanB1Count = 0;
    let visaVerifiedCount = 0;
    let restrictedCount = 0;

    for (const r of comp.roles) {
      if (r.languageRequired === 'English Only') {
        englishFriendlyCount += 1;
      } else if (r.languageRequired === 'German B1 (Helpful)') {
        englishFriendlyCount += 1;
        germanB1Count += 1;
      } else if (r.languageRequired === 'German C1 / Fluent') {
        germanRequiredCount += 1;
        germanC1Count += 1;
      } else {
        germanRequiredCount += 1;
      }

      if (r.visaStatus === 'verified-sponsored') visaVerifiedCount += 1;
      else if (r.visaStatus === 'restricted-local') restrictedCount += 1;
    }

    let languageRequired: LanguageRequirement = 'English Only';
    if (englishFriendlyCount === 0 && germanRequiredCount > 0) {
      languageRequired =
        germanC1Count >= germanRequiredCount / 2 ? 'German C1 / Fluent' : 'German B2';
    } else if (
      englishFriendlyCount > 0 &&
      germanB1Count === englishFriendlyCount &&
      germanRequiredCount === 0
    ) {
      languageRequired = 'German B1 (Helpful)';
    }

    comp.englishFriendlyCount = englishFriendlyCount;
    comp.germanRequiredCount = germanRequiredCount;
    comp.visaVerifiedCount = visaVerifiedCount;
    comp.restrictedCount = restrictedCount;
    comp.languageRequired = languageRequired;
  }

  snapshot.englishFriendlyCompaniesCount = snapshot.companies.filter(
    (c) => c.englishFriendlyCount > 0,
  ).length;
  snapshot.visaVerifiedCompanies = snapshot.companies.filter(
    (c) => c.visaVerifiedCount > 0,
  ).length;
}

/**
 * Performs an on-demand live full-page deep scan of any Germany Market opening URL
 * (language requirements, local residency/commutable-distance restrictions, visa evidence, and tech stack),
 * updates the cached market snapshot, and returns the audited role + fresh snapshot.
 */
export async function deepScanGermanyMarketRole(input: {
  applyUrl: string;
  company?: string;
  title?: string;
}): Promise<{
  role: GermanyRoleSample;
  snapshot: GermanyMarketSnapshot | null;
  scannedCharCount: number;
}> {
  const validation = validateExternalPortalUrl(input.applyUrl);
  if (!validation.valid || !validation.normalizedUrl) {
    throw new Error(validation.reason || 'Invalid or unsafe job posting URL.');
  }

  const nowIso = new Date().toISOString();
  const { text, fetchedTitle } = await fetchLiveJobPageText(
    validation.normalizedUrl,
    input.company,
  );
  const effectiveTitle = (input.title || fetchedTitle || '').trim();
  const audit = analyzeVisaAndRelocation(text, nowIso);
  const langAudit = extractLanguageAudit(effectiveTitle, text);
  const stack = extractMajorTechStack(effectiveTitle, text);

  const snapshot = loadCachedSnapshot();
  const normUrl = validation.normalizedUrl.toLowerCase().replace(/\/+$/, '');
  const normTitle = effectiveTitle.toLowerCase();
  const normCompany = (input.company || '').trim().toLowerCase();

  let matchedRole: GermanyRoleSample | null = null;
  if (snapshot) {
    for (const comp of snapshot.companies) {
      for (const role of comp.roles) {
        const roleUrl = role.applyUrl.toLowerCase().replace(/\/+$/, '');
        const urlMatch = roleUrl === normUrl;
        const companyTitleMatch =
          Boolean(normCompany && normTitle) &&
          comp.company.toLowerCase() === normCompany &&
          role.title.toLowerCase() === normTitle;

        if (urlMatch || companyTitleMatch) {
          role.visaStatus = audit.status;
          role.restrictionQuotes = audit.restrictionQuotes;
          role.visaEvidence = audit.evidenceQuotes;
          role.languageRequired = langAudit.languageRequired;
          role.languageEvidence = langAudit.evidenceQuote;
          role.deepScannedAt = nowIso;
          if (stack.length > 0) {
            role.techStack = stack;
          }
          matchedRole = role;
          break;
        }
      }
      if (matchedRole) break;
    }

    if (matchedRole) {
      recomputeCompanyAndSnapshotCounts(snapshot);
      saveCachedSnapshot(snapshot);
    }
  }

  const fallbackRole: GermanyRoleSample = matchedRole ?? {
    title: effectiveTitle || 'Software Engineer',
    tier: classifySeniorityTier(effectiveTitle) ?? 'Software Engineer',
    location: 'Germany',
    city: extractGermanCity('Germany'),
    country: 'Germany',
    applyUrl: validation.normalizedUrl,
    visaStatus: audit.status,
    source: 'Live Deep Scan',
    postedAt: null,
    ageDays: null,
    languageRequired: langAudit.languageRequired,
    languageEvidence: langAudit.evidenceQuote,
    restrictionQuotes: audit.restrictionQuotes,
    visaEvidence: audit.evidenceQuotes,
    deepScannedAt: nowIso,
    techStack: stack,
    primaryDomain: extractPrimaryDomain(input.company || '', effectiveTitle, text),
  };

  return {
    role: fallbackRole,
    snapshot,
    scannedCharCount: audit.scannedCharCount,
  };
}
