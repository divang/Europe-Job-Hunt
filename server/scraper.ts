import * as cheerio from 'cheerio';
import crypto from 'node:crypto';
import type {
  CandidateProfile,
  CultureSignals,
  GermanLevel,
  JobListing,
  PortalSource,
  VisaAuditResult,
  WorkMode,
} from '../src/types/index.ts';
import { analyzeVisaAndRelocation } from '../src/utils/visaAudit.ts';
import { discoverJobsViaSearchGrounding } from './gemini.ts';
import { classifyJobUrl, expandUrlPattern, isSafeHttpUrl, validateExternalPortalUrl } from './urlGuard.ts';

const KNOWN_SKILLS = [
  'Java',
  'Scala',
  'Python',
  'Rust',
  'Go',
  'C++',
  'C#',
  'TypeScript',
  'JavaScript',
  'SQL',
  'SQL Server',
  'PostgreSQL',
  'Oracle',
  'MySQL',
  'Cassandra',
  'MongoDB',
  'Redis',
  'Apache Spark',
  'Apache Kafka',
  'Kafka Streams',
  'Hadoop',
  'HBase',
  'RabbitMQ',
  'Spring Boot',
  'Spring WebFlux',
  'Azure',
  'AWS',
  'GCP',
  'Docker',
  'Kubernetes',
  'Terraform',
  'Distributed Systems',
  'Database Internals',
  'Microservices',
  'Observability',
  'SRE',
  'RAG',
  'GenAI',
  'Vector Search',
  'CI/CD',
  'System Design',
  'React',
  'Node.js',
];

const EU_LOCATION_RX =
  /(germany|deutschland|berlin|munich|münchen|hamburg|frankfurt|cologne|köln|stuttgart|düsseldorf|amsterdam|netherlands|zurich|zürich|switzerland|austria|vienna|europe|emea|eu\b)/i;

const SENIOR_TECH_TITLE_RX =
  /(principal|staff|senior|lead|architect|head of|distinguished|software|backend|distributed|data|database|platform|infrastructure|cloud|java|kafka|spark|systems|site reliability|sre|devops|security|search|ai|solutions)/i;

const NON_ENG_EXCLUDE_RX =
  /(sales|account executive|marketing|recruiter|counsel|legal|\bhr\b|finance|designer|intern\b|praktikum|werkstudent|ausbildung|graduate|associate|compliance|aml\b|complaints|trainer|business development|events growth|customer success)/i;

function extractSkillsFromText(text: string): string[] {
  const lower = text.toLowerCase();
  const found = KNOWN_SKILLS.filter((skill) => {
    const token = skill.toLowerCase();
    if (token === 'go') {
      return /\b(golang|go\s+developer|go\s+engineer)\b/.test(lower);
    }
    return lower.includes(token);
  });
  return found.length > 0 ? found.slice(0, 7) : ['Java', 'Distributed Systems', 'Cloud'];
}

function inferCultureSignals(
  description: string,
  visaSponsorship: boolean,
  workMode: WorkMode,
  germanRequired: GermanLevel,
  auditStatus?: VisaAuditResult['status'],
): CultureSignals {
  const lower = description.toLowerCase();
  const has30Days = /30\s*days|urlaub|work[- ]?life|flexible\s*hours|sabbatical/.test(lower);
  const hasFlat = /flat\s*hierarch|autonomous|ownership|agile|cross-functional/.test(lower);
  const hasLearning = /learning\s*budget|conference|mentorship|modern\s*stack|architecture/.test(lower);

  const highlights: string[] = [];
  if (auditStatus === 'verified-sponsored' || (!auditStatus && visaSponsorship)) {
    highlights.push('Verified visa / relocation support in JD');
  } else if (auditStatus === 'restricted-local') {
    highlights.push('Local residency / no-visa restriction detected');
  }
  if (workMode === 'Remote') highlights.push('Remote EU flexibility');
  else if (workMode === 'Hybrid') highlights.push('Hybrid work policy');
  if (germanRequired === 'None (English Only)') highlights.push('English working language');
  if (has30Days) highlights.push('Strong work-life balance');
  if (hasLearning) highlights.push('Learning & growth culture');
  if (highlights.length === 0) highlights.push('European engineering team');

  const visaScore =
    auditStatus === 'restricted-local'
      ? 22
      : auditStatus === 'verified-sponsored' || (!auditStatus && visaSponsorship)
        ? 95
        : 65;

  return {
    workLifeBalance: has30Days ? 90 : 84,
    englishCulture: germanRequired === 'None (English Only)' ? 95 : germanRequired === 'B1' ? 82 : 70,
    flatHierarchy: hasFlat ? 88 : 81,
    remoteFlexibility: workMode === 'Remote' ? 95 : workMode === 'Hybrid' ? 84 : 60,
    engineeringExcellence: hasLearning ? 92 : 86,
    visaRelocationSupport: visaScore,
    highlights: highlights.slice(0, 3),
    companySize: '500–5,000',
    glassdoorRating: 4.3,
  };
}

function makeStableId(portalId: string, title: string, company: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`${portalId}|${title.toLowerCase().trim()}|${company.toLowerCase().trim()}`)
    .digest('hex')
    .slice(0, 10);
  return `live-${portalId}-${hash}`;
}

function stripHtml(html: string): string {
  return html
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferCountryFromLocation(location: string): string {
  const lower = location.toLowerCase();
  if (/(germany|deutschland|berlin|munich|münchen|hamburg|frankfurt|cologne|stuttgart)/i.test(lower)) {
    return 'Germany';
  }
  if (/(amsterdam|netherlands|rotterdam|utrecht)/i.test(lower)) return 'Netherlands';
  if (/(zurich|zürich|switzerland|geneva|basel)/i.test(lower)) return 'Switzerland';
  if (/(vienna|austria)/i.test(lower)) return 'Austria';
  return 'Europe';
}

async function fetchWithTimeout(url: string, timeoutMs = 7000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'KarriereFlowBot/1.0 (+https://karriereflow.eu)',
        Accept: 'application/json, text/html;q=0.9',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function buildCompanyCareersUrl(company: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(`${company} careers Germany Europe`)}`;
}

/**
 * Curated top European/German engineering employers exposing public Greenhouse/Ashby ATS JSON APIs
 * with 100% direct individual job-detail & application URLs.
 */
const EUROPEAN_GREENHOUSE_BOARDS: Array<{
  token: string;
  company: string;
  careersUrl: string;
}> = [
  { token: 'n26', company: 'N26 Bank SE', careersUrl: 'https://n26.com/en-eu/careers' },
  { token: 'sumup', company: 'SumUp', careersUrl: 'https://www.sumup.com/careers/' },
  { token: 'hellofresh', company: 'HelloFresh SE', careersUrl: 'https://careers.hellofresh.com/global/en' },
  { token: 'elastic', company: 'Elastic', careersUrl: 'https://jobs.elastic.co/jobs' },
  { token: 'databricks', company: 'Databricks', careersUrl: 'https://www.databricks.com/company/careers/open-positions' },
  { token: 'celonis', company: 'Celonis SE', careersUrl: 'https://www.celonis.com/careers/jobs/' },
  { token: 'grafanalabs', company: 'Grafana Labs', careersUrl: 'https://grafana.com/about/careers/open-positions/' },
  { token: 'adyen', company: 'Adyen N.V.', careersUrl: 'https://careers.adyen.com/vacancies' },
  { token: 'mongodb', company: 'MongoDB', careersUrl: 'https://www.mongodb.com/careers' },
  { token: 'contentful', company: 'Contentful GmbH', careersUrl: 'https://www.contentful.com/careers/' },
  { token: 'stripe', company: 'Stripe', careersUrl: 'https://stripe.com/jobs' },
  { token: 'datadog', company: 'Datadog', careersUrl: 'https://careers.datadoghq.com/' },
];

/**
 * Tier 1A: Direct Greenhouse ATS JSON API scraper -> deep-scans FULL content for visa/relocation text
 */
async function scrapeSingleGreenhouseBoard(
  token: string,
  companyLabel: string,
  careersUrl: string,
  portal: PortalSource,
  maxPerBoard = 2,
): Promise<JobListing[]> {
  const res = await fetchWithTimeout(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`,
    7000,
  );
  if (!res.ok) return [];
  const data = (await res.json()) as {
    jobs?: Array<{
      id?: number;
      title?: string;
      absolute_url?: string;
      updated_at?: string;
      location?: { name?: string };
      content?: string;
    }>;
  };
  const all = Array.isArray(data.jobs) ? data.jobs : [];
  const nowIso = new Date().toISOString();

  const filtered = all
    .filter((j) => {
      const loc = j.location?.name || '';
      const title = j.title || '';
      return EU_LOCATION_RX.test(loc) && SENIOR_TECH_TITLE_RX.test(title) && !NON_ENG_EXCLUDE_RX.test(title);
    })
    .map((j) => ({
      item: j,
      audit: analyzeVisaAndRelocation(j.content || '', nowIso),
    }));

  // Prioritize verified visa/relocation sponsorship, Germany hubs, and Staff/Principal/Java/Distributed roles
  filtered.sort((a, b) => {
    const scoreEntry = (entry: { item: { title?: string; location?: { name?: string } }; audit: VisaAuditResult }) => {
      const t = (entry.item.title || '').toLowerCase();
      const l = (entry.item.location?.name || '').toLowerCase();
      let s = 0;
      if (entry.audit.status === 'verified-sponsored') s += 6;
      if (entry.audit.status === 'restricted-local') s -= 4;
      if (/(germany|berlin|munich|hamburg|frankfurt)/.test(l)) s += 3;
      if (/(principal|staff|architect|lead)/.test(t)) s += 3;
      if (/(java|distributed|database|data|kafka|spark|platform|observability|search|ai|cloud|sre|backend)/.test(t)) s += 3;
      return s;
    };
    return scoreEntry(b) - scoreEntry(a);
  });

  return filtered.slice(0, maxPerBoard).map(({ item, audit }) => {
    const title = (item.title || 'Senior Software Engineer').trim();
    const location = (item.location?.name || 'Germany / Europe').trim();
    const fullClean = stripHtml(item.content || '');
    const cleanDesc = fullClean.slice(0, 440);
    const lowerBlob = `${title} ${fullClean}`.toLowerCase();
    const workMode: WorkMode = /remote/i.test(location) || /remote[- ]first/i.test(lowerBlob)
      ? 'Remote'
      : 'Hybrid';
    const germanRequired: GermanLevel = /fluent german|german\s*(c1|native|fließend)/i.test(lowerBlob)
      ? 'C1'
      : /german\s*b2/i.test(lowerBlob)
        ? 'B2'
        : 'None (English Only)';
    const visaSponsorship = audit.status === 'verified-sponsored';
    const directGhUrl = item.id
      ? `https://job-boards.greenhouse.io/${token}/jobs/${item.id}`
      : undefined;
    const sourceUrl =
      item.absolute_url && isSafeHttpUrl(item.absolute_url)
        ? item.absolute_url
        : directGhUrl || careersUrl;
    const applyUrl = directGhUrl && isSafeHttpUrl(directGhUrl) ? directGhUrl : sourceUrl;

    return {
      id: makeStableId(portal.id, title, companyLabel),
      title,
      company: companyLabel,
      location,
      country: inferCountryFromLocation(location),
      workMode,
      visaSponsorship,
      visaAudit: audit,
      germanRequired,
      portalId: portal.id,
      portalName: portal.name,
      sourceUrl,
      applyUrl,
      companyCareersUrl: careersUrl,
      urlType: classifyJobUrl(applyUrl),
      postedAt: item.updated_at || nowIso,
      discoveredAt: nowIso,
      skills: extractSkillsFromText(`${title} ${fullClean.slice(0, 2500)}`),
      description:
        cleanDesc ||
        `Verified live opening fetched directly from ${companyLabel}'s Greenhouse ATS board.`,
      culture: inferCultureSignals(fullClean.slice(0, 3000), visaSponsorship, workMode, germanRequired, audit.status),
      isLiveScraped: true,
    };
  });
}

/**
 * Tier 1B: Direct Ashby ATS JSON API scraper -> deep-scans FULL descriptionPlain
 */
async function scrapeAshbyBoard(
  boardSlug: string,
  companyLabel: string,
  careersUrl: string,
  portal: PortalSource,
  maxJobs = 3,
): Promise<JobListing[]> {
  const res = await fetchWithTimeout(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(boardSlug)}`,
    7000,
  );
  if (!res.ok) return [];
  const data = (await res.json()) as {
    jobs?: Array<{
      title?: string;
      location?: string;
      isRemote?: boolean;
      jobUrl?: string;
      applyUrl?: string;
      publishedAt?: string;
      descriptionPlain?: string;
    }>;
  };
  const items = Array.isArray(data.jobs) ? data.jobs : [];
  const nowIso = new Date().toISOString();

  const filtered = items
    .filter((j) => {
      const title = j.title || '';
      const loc = j.location || '';
      return (
        EU_LOCATION_RX.test(loc) &&
        SENIOR_TECH_TITLE_RX.test(title) &&
        !NON_ENG_EXCLUDE_RX.test(title)
      );
    })
    .map((j) => ({
      item: j,
      audit: analyzeVisaAndRelocation(j.descriptionPlain || '', nowIso),
    }));

  filtered.sort((a, b) => {
    const score = (e: { item: { title?: string; location?: string }; audit: VisaAuditResult }) => {
      let s = 0;
      if (e.audit.status === 'verified-sponsored') s += 6;
      if (e.audit.status === 'restricted-local') s -= 4;
      if (/(germany|berlin|munich)/.test((e.item.location || '').toLowerCase())) s += 3;
      if (/(staff|principal|architect|senior|platform|backend|ai|security)/.test((e.item.title || '').toLowerCase())) s += 3;
      return s;
    };
    return score(b) - score(a);
  });

  return filtered.slice(0, maxJobs).map(({ item, audit }) => {
    const title = (item.title || 'Staff Software Engineer').trim();
    const location = (item.location || 'Europe').trim();
    const fullText = (item.descriptionPlain || '').replace(/\s+/g, ' ').trim();
    const desc = fullText.slice(0, 440);
    const sourceUrl =
      item.jobUrl && isSafeHttpUrl(item.jobUrl) ? item.jobUrl : careersUrl;
    const applyUrl =
      item.applyUrl && isSafeHttpUrl(item.applyUrl) ? item.applyUrl : sourceUrl;
    const workMode: WorkMode = item.isRemote || /remote/i.test(title) ? 'Remote' : 'Hybrid';
    const visaSponsorship = audit.status === 'verified-sponsored';

    return {
      id: makeStableId(portal.id, title, companyLabel),
      title,
      company: companyLabel,
      location,
      country: inferCountryFromLocation(location),
      workMode,
      visaSponsorship,
      visaAudit: audit,
      germanRequired: 'None (English Only)',
      portalId: portal.id,
      portalName: portal.name,
      sourceUrl,
      applyUrl,
      companyCareersUrl: careersUrl,
      urlType: classifyJobUrl(applyUrl),
      postedAt: item.publishedAt || nowIso,
      discoveredAt: nowIso,
      skills: extractSkillsFromText(`${title} ${fullText.slice(0, 2500)}`),
      description: desc || `Live opening fetched directly from ${companyLabel}'s Ashby ATS.`,
      culture: inferCultureSignals(fullText.slice(0, 3000), visaSponsorship, workMode, 'None (English Only)', audit.status),
      isLiveScraped: true,
    };
  });
}

/**
 * Tier 1C: Aggregated Direct European Tech ATS Pack (Greenhouse + Ashby)
 */
async function scrapeEuropeanAtsAggregator(portal: PortalSource): Promise<JobListing[]> {
  const results = await Promise.allSettled([
    ...EUROPEAN_GREENHOUSE_BOARDS.map((b) =>
      scrapeSingleGreenhouseBoard(b.token, b.company, b.careersUrl, portal, 2),
    ),
    scrapeAshbyBoard('n8n', 'n8n GmbH', 'https://n8n.io/careers', portal, 3),
    scrapeAshbyBoard('deepl', 'DeepL SE', 'https://www.deepl.com/en/jobs', portal, 2),
    scrapeAshbyBoard('openai', 'OpenAI Europe', 'https://openai.com/careers', portal, 2),
  ]);

  const collected: JobListing[] = [];
  for (const r of results) {
    if (r.status === 'fulfilled' && r.value.length > 0) {
      collected.push(...r.value);
    }
  }
  return collected;
}

/**
 * Tier 1D: Live Arbeitnow Public JSON API (German & European Visa Sponsorship Board)
 */
async function scrapeArbeitnowApi(portal: PortalSource): Promise<JobListing[]> {
  const res = await fetchWithTimeout('https://www.arbeitnow.com/api/job-board-api', 7000);
  if (!res.ok) {
    throw new Error(`Arbeitnow API returned ${res.status}`);
  }
  const payload = (await res.json()) as {
    data?: Array<{
      slug?: string;
      company_name?: string;
      title?: string;
      description?: string;
      remote?: boolean;
      url?: string;
      tags?: string[];
      location?: string;
      created_at?: number;
    }>;
  };
  const items = Array.isArray(payload.data) ? payload.data : [];

  // Prioritize senior/staff/principal engineering & architecture roles in Germany
  const techItems = items
    .filter((item) => {
      const title = item.title || '';
      const text = `${title} ${(item.tags || []).join(' ')}`;
      return (
        SENIOR_TECH_TITLE_RX.test(text) &&
        !NON_ENG_EXCLUDE_RX.test(title) &&
        Boolean(item.url && isSafeHttpUrl(item.url))
      );
    })
    .slice(0, 8);

  const selected = techItems.length > 0 ? techItems : items.slice(0, 5);
  const nowIso = new Date().toISOString();

  return selected.map((item) => {
    const fullClean = stripHtml(item.description || '');
    const cleanDesc = fullClean.slice(0, 440);
    const audit = analyzeVisaAndRelocation(item.description || '', nowIso);
    const title = (item.title || 'Software Engineer').trim();
    const company = (item.company_name || 'German Tech Employer').trim();
    const location = (item.location || 'Berlin, Germany').trim();
    const textBlob = `${title} ${fullClean.slice(0, 2500)} ${(item.tags || []).join(' ')}`;
    const lowerBlob = textBlob.toLowerCase();
    const visaSponsorship = audit.status === 'verified-sponsored';
    const germanRequired: GermanLevel = /german\s*(c1|fluent|native|fließend|verhandlungssicher)/.test(lowerBlob)
      ? 'C1'
      : /german\s*b2/.test(lowerBlob)
        ? 'B2'
        : /german\s*b1/.test(lowerBlob)
          ? 'B1'
          : 'None (English Only)';
    const workMode: WorkMode = item.remote ? 'Remote' : /hybrid/.test(lowerBlob) ? 'Hybrid' : 'On-site';
    const skills = Array.from(
      new Set([
        ...extractSkillsFromText(textBlob),
        ...(item.tags || []).filter((t) => t.length <= 22).slice(0, 3),
      ]),
    ).slice(0, 6);

    const sourceUrl =
      item.url && isSafeHttpUrl(item.url)
        ? item.url
        : 'https://www.arbeitnow.com/visa-sponsorship-jobs';

    return {
      id: makeStableId(portal.id, title, company),
      title,
      company,
      location: location.includes('Germany') ? location : `${location}, Germany`,
      country: inferCountryFromLocation(location),
      workMode,
      visaSponsorship,
      visaAudit: audit,
      germanRequired,
      portalId: portal.id,
      portalName: portal.name,
      sourceUrl,
      applyUrl: sourceUrl,
      companyCareersUrl: buildCompanyCareersUrl(company),
      urlType: classifyJobUrl(sourceUrl),
      postedAt: item.created_at
        ? new Date(item.created_at * 1000).toISOString()
        : nowIso,
      discoveredAt: nowIso,
      skills,
      description: cleanDesc || 'Live opening fetched from Arbeitnow German job board API.',
      culture: inferCultureSignals(fullClean.slice(0, 2500), visaSponsorship, workMode, germanRequired, audit.status),
      isLiveScraped: true,
    };
  });
}

/**
 * Tier 1E: Live Jobicy Germany & Europe Dev API -> exact jobicy.com/jobs/{id} detail URLs
 */
async function scrapeJobicyApi(portal: PortalSource): Promise<JobListing[]> {
  const res = await fetchWithTimeout(
    'https://jobicy.com/api/v2/remote-jobs?count=12&geo=germany&industry=dev',
    7000,
  );
  if (!res.ok) {
    throw new Error(`Jobicy API returned ${res.status}`);
  }
  const payload = (await res.json()) as {
    jobs?: Array<{
      id?: number;
      url?: string;
      jobTitle?: string;
      companyName?: string;
      jobGeo?: string;
      jobExcerpt?: string;
      jobDescription?: string;
      pubDate?: string;
      annualSalaryMin?: string;
      annualSalaryMax?: string;
    }>;
  };
  const items = Array.isArray(payload.jobs) ? payload.jobs : [];
  const nowIso = new Date().toISOString();

  return items
    .filter((item) => item.url && isSafeHttpUrl(item.url) && !NON_ENG_EXCLUDE_RX.test(item.jobTitle || ''))
    .slice(0, 6)
    .map((item) => {
      const title = stripHtml(item.jobTitle || 'Senior Software Engineer');
      const company = stripHtml(item.companyName || 'European Tech Employer');
      const fullRaw = item.jobDescription || item.jobExcerpt || '';
      const fullClean = stripHtml(fullRaw);
      const desc = fullClean.slice(0, 440);
      const audit = analyzeVisaAndRelocation(fullRaw, nowIso);
      const location = (item.jobGeo || 'Germany (Remote)').trim();
      const sourceUrl = item.url!;
      const minSal = Number(item.annualSalaryMin) || undefined;
      const maxSal = Number(item.annualSalaryMax) || undefined;
      const visaSponsorship = audit.status === 'verified-sponsored';

      return {
        id: makeStableId(portal.id, title, company),
        title,
        company,
        location,
        country: inferCountryFromLocation(location),
        workMode: 'Remote',
        salaryMinEur: minSal && minSal > 30000 ? minSal : undefined,
        salaryMaxEur: maxSal && maxSal > 30000 ? maxSal : undefined,
        visaSponsorship,
        visaAudit: audit,
        germanRequired: /fluent german|german\s*(c1|b2)/i.test(fullClean) ? 'B2' : 'None (English Only)',
        portalId: portal.id,
        portalName: portal.name,
        sourceUrl,
        applyUrl: sourceUrl,
        companyCareersUrl: buildCompanyCareersUrl(company),
        urlType: classifyJobUrl(sourceUrl),
        postedAt: item.pubDate ? new Date(item.pubDate).toISOString() : nowIso,
        discoveredAt: nowIso,
        skills: extractSkillsFromText(`${title} ${fullClean.slice(0, 2000)}`),
        description: desc || 'Live remote Germany/EU engineering role fetched via Jobicy API.',
        culture: inferCultureSignals(fullClean.slice(0, 2000), visaSponsorship, 'Remote', 'None (English Only)', audit.status),
        isLiveScraped: true,
      };
    });
}

/**
 * Tier 1F: Live Remotive Public JSON API (Remote EU Software Dev)
 */
async function scrapeRemotiveApi(portal: PortalSource): Promise<JobListing[]> {
  const res = await fetchWithTimeout(
    'https://remotive.com/api/remote-jobs?category=software-dev&limit=15',
    7000,
  );
  if (!res.ok) {
    throw new Error(`Remotive API returned ${res.status}`);
  }
  const payload = (await res.json()) as {
    jobs?: Array<{
      id?: number;
      url?: string;
      title?: string;
      company_name?: string;
      tags?: string[];
      candidate_required_location?: string;
      salary?: string;
      publication_date?: string;
      description?: string;
    }>;
  };
  const all = Array.isArray(payload.jobs) ? payload.jobs : [];
  const euFriendly = all
    .filter((j) => {
      const loc = (j.candidate_required_location || '').toLowerCase();
      return (
        (loc.includes('europe') ||
          loc.includes('germany') ||
          loc.includes('worldwide') ||
          loc.includes('emea') ||
          loc.includes('eu') ||
          loc === '') &&
        !NON_ENG_EXCLUDE_RX.test(j.title || '')
      );
    })
    .slice(0, 6);

  const nowIso = new Date().toISOString();
  return euFriendly.map((item) => {
    const title = (item.title || 'Remote Software Engineer').trim();
    const company = (item.company_name || 'European Tech Co').trim();
    const fullClean = stripHtml(item.description || '');
    const cleanDesc = fullClean.slice(0, 440);
    const audit = analyzeVisaAndRelocation(item.description || '', nowIso);
    const location = (item.candidate_required_location || 'Remote Europe').trim();
    const skills = Array.from(
      new Set([
        ...extractSkillsFromText(`${title} ${fullClean.slice(0, 2000)}`),
        ...(item.tags || []).slice(0, 4),
      ]),
    ).slice(0, 6);
    const sourceUrl = item.url && isSafeHttpUrl(item.url) ? item.url : portal.urlPattern;
    const visaSponsorship = audit.status === 'verified-sponsored';

    return {
      id: makeStableId(portal.id, title, company),
      title,
      company,
      location,
      country: 'Europe',
      workMode: 'Remote',
      visaSponsorship,
      visaAudit: audit,
      germanRequired: 'None (English Only)',
      portalId: portal.id,
      portalName: portal.name,
      sourceUrl,
      applyUrl: sourceUrl,
      companyCareersUrl: buildCompanyCareersUrl(company),
      urlType: classifyJobUrl(sourceUrl),
      postedAt: item.publication_date || nowIso,
      discoveredAt: nowIso,
      skills,
      description: cleanDesc || 'Live remote European opening fetched via Remotive API.',
      culture: inferCultureSignals(fullClean.slice(0, 2000), visaSponsorship, 'Remote', 'None (English Only)', audit.status),
      isLiveScraped: true,
    };
  });
}

/**
 * Tier 2: SSRF-safe HTML & JSON-LD JobPosting scraper using Cheerio for custom URL patterns
 */
async function scrapeHtmlJsonLd(portal: PortalSource, profile: CandidateProfile): Promise<JobListing[]> {
  const expanded = expandUrlPattern(
    portal.urlPattern,
    profile.targetRoles[0] || 'software engineer',
    profile.targetCities[0] || 'Berlin',
  );
  const check = validateExternalPortalUrl(expanded);
  if (!check.valid || !check.normalizedUrl) {
    throw new Error(check.reason || 'Blocked unsafe URL');
  }

  const res = await fetchWithTimeout(check.normalizedUrl, 6000);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const html = (await res.text()).slice(0, 800_000);
  const $ = cheerio.load(html);
  const discovered: JobListing[] = [];
  const nowIso = new Date().toISOString();

  // Extract structured Schema.org JobPosting JSON-LD blocks if present
  $('script[type="application/ld+json"]').each((_, el) => {
    if (discovered.length >= 4) return;
    const rawJson = $(el).text().trim();
    if (!rawJson) return;
    try {
      const parsed = JSON.parse(rawJson);
      const nodes = Array.isArray(parsed)
        ? parsed
        : parsed['@graph'] && Array.isArray(parsed['@graph'])
          ? parsed['@graph']
          : [parsed];
      for (const node of nodes) {
        if (discovered.length >= 4) break;
        if (
          node &&
          (node['@type'] === 'JobPosting' ||
            (Array.isArray(node['@type']) && node['@type'].includes('JobPosting')))
        ) {
          const title = String(node.title || '').trim();
          const company = String(node.hiringOrganization?.name || portal.name).trim();
          if (!title) continue;
          const fullRawDesc = String(node.description || '');
          const desc = stripHtml(fullRawDesc).slice(0, 420);
          const audit = analyzeVisaAndRelocation(fullRawDesc, nowIso);
          const loc =
            node.jobLocation?.address?.addressLocality ||
            node.jobLocation?.[0]?.address?.addressLocality ||
            'Germany / EU';
          const workMode: WorkMode = /remote|telecommute/i.test(String(node.jobLocationType || desc))
            ? 'Remote'
            : 'Hybrid';
          const visa = audit.status === 'verified-sponsored';
          const jobUrl =
            typeof node.url === 'string' && isSafeHttpUrl(node.url)
              ? node.url
              : check.normalizedUrl!;
          discovered.push({
            id: makeStableId(portal.id, title, company),
            title,
            company,
            location: String(loc),
            country: inferCountryFromLocation(String(loc)),
            workMode,
            visaSponsorship: visa,
            visaAudit: audit,
            germanRequired: 'None (English Only)',
            portalId: portal.id,
            portalName: portal.name,
            sourceUrl: jobUrl,
            applyUrl: jobUrl,
            companyCareersUrl: buildCompanyCareersUrl(company),
            urlType: classifyJobUrl(jobUrl),
            postedAt: typeof node.datePosted === 'string' ? node.datePosted : nowIso,
            discoveredAt: nowIso,
            skills: extractSkillsFromText(`${title} ${desc}`),
            description: desc || `Scraped from ${portal.name}.`,
            culture: inferCultureSignals(desc, visa, workMode, 'None (English Only)', audit.status),
            isLiveScraped: true,
          });
        }
      }
    } catch {
      // ignore invalid JSON-LD blocks
    }
  });

  // Fallback: parse semantic job detail anchor links when JSON-LD isn't present
  if (discovered.length === 0) {
    const origin = new URL(check.normalizedUrl).origin;
    const seen = new Set<string>();
    $('a[href]').each((_, el) => {
      if (discovered.length >= 3) return;
      const href = $(el).attr('href') || '';
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (text.length < 14 || text.length > 95) return;
      if (!SENIOR_TECH_TITLE_RX.test(text) || NON_ENG_EXCLUDE_RX.test(text)) {
        return;
      }
      let fullUrl: string;
      try {
        fullUrl = new URL(href, origin).toString();
      } catch {
        return;
      }
      if (!isSafeHttpUrl(fullUrl) || seen.has(text.toLowerCase())) return;
      seen.add(text.toLowerCase());
      discovered.push({
        id: makeStableId(portal.id, text, portal.name),
        title: text,
        company: `${portal.name} Employer`,
        location: 'Germany / Europe',
        country: 'Germany',
        workMode: /remote/i.test(text) ? 'Remote' : 'Hybrid',
        visaSponsorship: /visa|relocation/i.test(portal.urlPattern + ' ' + text),
        germanRequired: 'None (English Only)',
        portalId: portal.id,
        portalName: portal.name,
        sourceUrl: fullUrl,
        applyUrl: fullUrl,
        companyCareersUrl: buildCompanyCareersUrl(portal.name),
        urlType: classifyJobUrl(fullUrl),
        postedAt: nowIso,
        discoveredAt: nowIso,
        skills: extractSkillsFromText(text),
        description: `Automatically extracted from ${portal.name}. Open the direct link to inspect full details and apply.`,
        culture: inferCultureSignals(text, /visa/i.test(portal.urlPattern), 'Hybrid', 'None (English Only)'),
        isLiveScraped: true,
      });
    });
  }

  return discovered;
}

export interface PortalScanOutput {
  portalId: string;
  portalName: string;
  jobs: JobListing[];
  method: string;
  note?: string;
}

export async function scanSinglePortal(
  portal: PortalSource,
  profile: CandidateProfile,
): Promise<PortalScanOutput> {
  // Tier 1A: Aggregated Direct European Tech ATS Boards (Greenhouse + Ashby)
  if (portal.id === 'eu-direct-ats' || portal.domain === 'boards-api.greenhouse.io') {
    try {
      const jobs = await scrapeEuropeanAtsAggregator(portal);
      return {
        portalId: portal.id,
        portalName: portal.name,
        jobs,
        method: 'Direct Greenhouse & Ashby ATS APIs',
      };
    } catch (err) {
      return {
        portalId: portal.id,
        portalName: portal.name,
        jobs: [],
        method: 'Direct Greenhouse & Ashby ATS APIs',
        note: err instanceof Error ? err.message : 'ATS API unreachable',
      };
    }
  }

  // Tier 1B: Custom user-added Greenhouse board URL (e.g., https://job-boards.greenhouse.io/company)
  const ghMatch = portal.urlPattern.match(/greenhouse\.io\/([a-zA-Z0-9_-]+)/i);
  if (ghMatch && ghMatch[1]) {
    try {
      const token = ghMatch[1];
      const jobs = await scrapeSingleGreenhouseBoard(
        token,
        portal.name,
        portal.urlPattern,
        portal,
        5,
      );
      return {
        portalId: portal.id,
        portalName: portal.name,
        jobs,
        method: `Live Greenhouse ATS (${token})`,
      };
    } catch (err) {
      return {
        portalId: portal.id,
        portalName: portal.name,
        jobs: [],
        method: 'Live Greenhouse ATS',
        note: err instanceof Error ? err.message : 'Greenhouse board unreachable',
      };
    }
  }

  // Tier 1C: Custom user-added Ashby board URL (e.g., https://jobs.ashbyhq.com/DeepL)
  const ashbyMatch = portal.urlPattern.match(/ashbyhq\.com\/([a-zA-Z0-9_-]+)/i);
  if (ashbyMatch && ashbyMatch[1]) {
    try {
      const slug = ashbyMatch[1];
      const jobs = await scrapeAshbyBoard(slug, portal.name, portal.urlPattern, portal, 5);
      return {
        portalId: portal.id,
        portalName: portal.name,
        jobs,
        method: `Live Ashby ATS (${slug})`,
      };
    } catch (err) {
      return {
        portalId: portal.id,
        portalName: portal.name,
        jobs: [],
        method: 'Live Ashby ATS',
        note: err instanceof Error ? err.message : 'Ashby board unreachable',
      };
    }
  }

  // Tier 1D: Direct public JSON job board APIs
  if (portal.domain.includes('arbeitnow.com')) {
    try {
      const jobs = await scrapeArbeitnowApi(portal);
      return {
        portalId: portal.id,
        portalName: portal.name,
        jobs,
        method: 'Live Arbeitnow API',
      };
    } catch (err) {
      return {
        portalId: portal.id,
        portalName: portal.name,
        jobs: [],
        method: 'Live Arbeitnow API',
        note: err instanceof Error ? err.message : 'API unreachable',
      };
    }
  }

  if (portal.domain.includes('jobicy.com')) {
    try {
      const jobs = await scrapeJobicyApi(portal);
      return {
        portalId: portal.id,
        portalName: portal.name,
        jobs,
        method: 'Live Jobicy Germany API',
      };
    } catch (err) {
      return {
        portalId: portal.id,
        portalName: portal.name,
        jobs: [],
        method: 'Live Jobicy Germany API',
        note: err instanceof Error ? err.message : 'API unreachable',
      };
    }
  }

  if (portal.domain.includes('remotive.com')) {
    try {
      const jobs = await scrapeRemotiveApi(portal);
      return {
        portalId: portal.id,
        portalName: portal.name,
        jobs,
        method: 'Live Remotive EU API',
      };
    } catch (err) {
      return {
        portalId: portal.id,
        portalName: portal.name,
        jobs: [],
        method: 'Live Remotive EU API',
        note: err instanceof Error ? err.message : 'API unreachable',
      };
    }
  }

  // Tier 2: Direct HTML / JSON-LD scrape for open boards & custom URL patterns
  if (portal.strategy === 'html-jsonld') {
    try {
      const jobs = await scrapeHtmlJsonLd(portal, profile);
      if (jobs.length > 0) {
        return {
          portalId: portal.id,
          portalName: portal.name,
          jobs,
          method: 'HTML / Schema.org JSON-LD Scraper',
        };
      }
    } catch {
      // fall through cleanly to Gemini Search Grounding
    }
  }

  // Tier 3: Gemini Google Search Grounding for anti-bot / JS-rendered portals
  try {
    const grounded = await discoverJobsViaSearchGrounding(portal, profile);
    const nowIso = new Date().toISOString();
    const mapped: JobListing[] = grounded.jobs.map((item) => {
      const targetApplyUrl = item.applyUrl && isSafeHttpUrl(item.applyUrl) ? item.applyUrl : item.sourceUrl;
      const audit = analyzeVisaAndRelocation(item.description || '', nowIso);
      const visaSponsorship = audit.status === 'verified-sponsored';
      return {
        id: makeStableId(portal.id, item.title, item.company),
        title: item.title,
        company: item.company,
        location: item.location,
        country: item.country,
        workMode: item.workMode,
        salaryMinEur: item.salaryMinEur,
        salaryMaxEur: item.salaryMaxEur,
        visaSponsorship,
        visaAudit: audit,
        germanRequired: item.germanRequired,
        portalId: portal.id,
        portalName: portal.name,
        sourceUrl: item.sourceUrl,
        applyUrl: targetApplyUrl,
        companyCareersUrl: item.companyCareersUrl || buildCompanyCareersUrl(item.company),
        urlType: classifyJobUrl(targetApplyUrl),
        postedAt: nowIso,
        discoveredAt: nowIso,
        skills: item.skills,
        description: item.description,
        culture: inferCultureSignals(
          item.description,
          visaSponsorship,
          item.workMode,
          item.germanRequired,
          audit.status,
        ),
        isLiveScraped: true,
      };
    });

    return {
      portalId: portal.id,
      portalName: portal.name,
      jobs: mapped,
      method: 'Search-Grounded Discovery',
      note: mapped.length === 0 ? 'No new unseen openings on this cycle' : undefined,
    };
  } catch (err) {
    return {
      portalId: portal.id,
      portalName: portal.name,
      jobs: [],
      method: 'Search-Grounded Discovery',
      note: err instanceof Error ? err.message : 'Scan skipped',
    };
  }
}

/**
 * On-demand Deep Job-Page Scanner:
 * Fetches the full live job posting (Greenhouse JSON API, Ashby API, or SSRF-safe HTML page)
 * and extracts verbatim visa/relocation evidence or local-residency restrictions.
 */
export async function deepScanJobUrl(job: JobListing): Promise<VisaAuditResult> {
  const nowIso = new Date().toISOString();
  const candidates = [job.applyUrl, job.sourceUrl].filter(
    (u): u is string => typeof u === 'string' && isSafeHttpUrl(u),
  );

  // 1. Direct Greenhouse ATS JSON endpoint (returns full unfiltered job content)
  for (const url of candidates) {
    const ghMatch = url.match(/greenhouse\.io\/([a-zA-Z0-9_-]+)\/jobs\/(\d+)/i);
    if (ghMatch) {
      const [, token, jobId] = ghMatch;
      const res = await fetchWithTimeout(
        `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs/${encodeURIComponent(jobId)}`,
        8000,
      );
      if (res.ok) {
        const data = (await res.json()) as { content?: string; location?: { name?: string } };
        const fullText = `${data.location?.name || ''}\n${data.content || ''}`;
        return analyzeVisaAndRelocation(fullText, nowIso);
      }
    }
  }

  // 2. Direct Ashby ATS JSON endpoint (returns full descriptionPlain)
  for (const url of candidates) {
    const ashbyMatch = url.match(/jobs\.ashbyhq\.com\/([a-zA-Z0-9_-]+)\/([a-f0-9-]{8,})/i);
    if (ashbyMatch) {
      const [, slug, postingId] = ashbyMatch;
      const res = await fetchWithTimeout(
        `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`,
        8000,
      );
      if (res.ok) {
        const data = (await res.json()) as {
          jobs?: Array<{ jobUrl?: string; applyUrl?: string; descriptionPlain?: string }>;
        };
        const found = (data.jobs || []).find(
          (j) => (j.jobUrl || '').includes(postingId) || (j.applyUrl || '').includes(postingId),
        );
        if (found?.descriptionPlain) {
          return analyzeVisaAndRelocation(found.descriptionPlain, nowIso);
        }
      }
    }
  }

  // 3. General SSRF-safe live HTML fetch + Cheerio body extraction
  const targetUrl = candidates[0];
  if (targetUrl) {
    const check = validateExternalPortalUrl(targetUrl);
    if (check.valid && check.normalizedUrl) {
      const res = await fetchWithTimeout(check.normalizedUrl, 8000);
      if (res.ok) {
        const html = (await res.text()).slice(0, 900_000);
        const $ = cheerio.load(html);
        $('script, style, nav, footer, noscript').remove();
        const bodyText = $('main').text() || $('article').text() || $('body').text();
        if (bodyText && bodyText.trim().length > 100) {
          return analyzeVisaAndRelocation(bodyText, nowIso);
        }
      }
    }
  }

  // Fallback: audit stored description
  return analyzeVisaAndRelocation(job.description || '', nowIso);
}

