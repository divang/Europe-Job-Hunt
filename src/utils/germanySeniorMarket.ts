import type {
  CompanyStage,
  GermanyCompanyHiringSummary,
  GermanyMarketSnapshot,
  GermanyRoleSample,
  LanguageRequirement,
  SeniorityTier,
  VisaAuditStatus,
} from '../types/index.ts';
import {
  extractLanguageRequirement,
  extractMajorTechStack,
  extractPrimaryDomain,
} from './germanyMarketInsights.ts';

export interface RawGermanySeniorOpening {
  company: string;
  companyStage?: CompanyStage;
  careersUrl: string;
  sourceBoard: string;
  title: string;
  location: string;
  applyUrl: string;
  visaStatus: VisaAuditStatus;
  postedAt?: string | null;
  languageRequired?: LanguageRequirement;
  languageEvidence?: string;
  restrictionQuotes?: string[];
  visaEvidence?: string[];
  deepScannedAt?: string;
  techStack?: string[];
  primaryDomain?: string;
}

const GERMAN_LOCATION_PATTERNS: Array<{ city: string; regex: RegExp }> = [
  { city: 'Berlin', regex: /\bberlin\b/i },
  { city: 'Munich', regex: /\b(?:munich|münchen|muenchen|garching|unterföhring|ottobrunn|taufkirchen)\b/i },
  { city: 'Hamburg', regex: /\bhamburg\b/i },
  { city: 'Frankfurt', regex: /\b(?:frankfurt|eschborn|offenbach)\b/i },
  { city: 'Cologne', regex: /\b(?:cologne|köln|koeln)\b/i },
  { city: 'Stuttgart', regex: /\b(?:stuttgart|böblingen|sindelfingen)\b/i },
  { city: 'Düsseldorf', regex: /\b(?:düsseldorf|dusseldorf)\b/i },
  { city: 'Leipzig', regex: /\bleipzig\b/i },
  { city: 'Dresden', regex: /\bdresden\b/i },
  { city: 'Karlsruhe', regex: /\bkarlsruhe\b/i },
  { city: 'Nuremberg', regex: /\b(?:nuremberg|nürnberg|nuernberg|erlangen|fürth)\b/i },
  { city: 'Hanover', regex: /\b(?:hanover|hannover)\b/i },
  { city: 'Bonn', regex: /\bbonn\b/i },
  { city: 'Walldorf', regex: /\b(?:walldorf|heidelberg|mannheim)\b/i },
  { city: 'Aachen', regex: /\baachen\b/i },
  { city: 'Dortmund', regex: /\b(?:dortmund|essen|bochum)\b/i },
  { city: 'Bremen', regex: /\bbremen\b/i },
  { city: 'Augsburg', regex: /\baugsburg\b/i },
  { city: 'Freiburg', regex: /\bfreiburg\b/i },
  { city: 'Jena', regex: /\bjena\b/i },
  { city: 'Münster', regex: /\b(?:münster|muenster)\b/i },
  { city: 'Darmstadt', regex: /\bdarmstadt\b/i },
  { city: 'Ulm', regex: /\bulm\b/i },
  { city: 'Potsdam', regex: /\bpotsdam\b/i },
];

const EURES_NUTS_PREFIX_TO_CITY: Array<{ prefix: string; city: string }> = [
  { prefix: 'DE30', city: 'Berlin' },
  { prefix: 'DE212', city: 'Munich' },
  { prefix: 'DE21H', city: 'Munich' },
  { prefix: 'DE21', city: 'Munich' },
  { prefix: 'DE60', city: 'Hamburg' },
  { prefix: 'DE712', city: 'Frankfurt' },
  { prefix: 'DE71', city: 'Frankfurt' },
  { prefix: 'DEA23', city: 'Cologne' },
  { prefix: 'DEA22', city: 'Bonn' },
  { prefix: 'DEA2D', city: 'Aachen' },
  { prefix: 'DE111', city: 'Stuttgart' },
  { prefix: 'DE11', city: 'Stuttgart' },
  { prefix: 'DEA11', city: 'Düsseldorf' },
  { prefix: 'DEA1', city: 'Düsseldorf' },
  { prefix: 'DED51', city: 'Leipzig' },
  { prefix: 'DED21', city: 'Dresden' },
  { prefix: 'DE122', city: 'Karlsruhe' },
  { prefix: 'DE126', city: 'Walldorf' },
  { prefix: 'DE12', city: 'Karlsruhe' },
  { prefix: 'DE131', city: 'Freiburg' },
  { prefix: 'DE13', city: 'Freiburg' },
  { prefix: 'DE254', city: 'Nuremberg' },
  { prefix: 'DE25', city: 'Nuremberg' },
  { prefix: 'DE929', city: 'Hanover' },
  { prefix: 'DEA52', city: 'Dortmund' },
  { prefix: 'DE50', city: 'Bremen' },
  { prefix: 'DE271', city: 'Augsburg' },
  { prefix: 'DEG03', city: 'Jena' },
  { prefix: 'DEA33', city: 'Münster' },
];

const GERMANY_COUNTRY_RX = /\b(?:germany|deutschland|bavaria|bayern|nrw|baden-württemberg|hessen)\b/i;

const NON_GERMANY_DOMAIN_RX = /arbeitnow\.(?:fr|ch|nl|at|es|uk|pl)\b/i;

/**
 * Checks whether a job listing is genuinely located in Germany (on-site, hybrid, or remote in Germany).
 */
export function isGermanyLocation(location: string, sourceUrl?: string): boolean {
  const loc = (location || '').trim();
  if (sourceUrl && NON_GERMANY_DOMAIN_RX.test(sourceUrl)) {
    return false;
  }
  if (!loc) return false;
  if (GERMANY_COUNTRY_RX.test(loc)) return true;
  return GERMAN_LOCATION_PATTERNS.some((entry) => entry.regex.test(loc));
}

/**
 * Extracts a clean, normalized German city label (e.g. "Munich", "Berlin", or "Remote").
 */
export function extractGermanCity(location: string): string {
  const loc = (location || '').trim();
  for (const entry of GERMAN_LOCATION_PATTERNS) {
    if (entry.regex.test(loc)) {
      return entry.city;
    }
  }
  if (/remote/i.test(loc)) {
    return 'Remote';
  }
  return 'Multiple Cities';
}

/**
 * Maps EURES NUTS location codes (e.g. DE300, DE212) plus title/description fallback into a clean "City, Germany" string.
 */
export function mapEuresLocationToGermany(
  nutsCodes: Array<string | null | undefined>,
  fallbackText: string = '',
): string {
  for (const rawCode of nutsCodes) {
    if (!rawCode) continue;
    const code = rawCode.trim().toUpperCase();
    for (const entry of EURES_NUTS_PREFIX_TO_CITY) {
      if (code.startsWith(entry.prefix)) {
        return `${entry.city}, Germany`;
      }
    }
  }
  for (const entry of GERMAN_LOCATION_PATTERNS) {
    if (entry.regex.test(fallbackText)) {
      return `${entry.city}, Germany`;
    }
  }
  if (/\bremote\b|\bhome[\s-]?office\b/i.test(fallbackText)) {
    return 'Remote, Germany';
  }
  return 'Germany';
}

/**
 * Formats a city + country pair consistently for display in the "City, Country" column.
 */
export function formatCityCountry(city: string, country: string = 'Germany'): string {
  if (!city || city === 'Multiple Cities') return `Multiple Cities, ${country}`;
  if (city === 'Remote') return `Remote, ${country}`;
  return `${city}, ${country}`;
}

/**
 * Computes age in whole days between postedAt and referenceIso. Returns null if date is invalid.
 */
export function computeAgeDays(
  postedAt: string | null | undefined,
  referenceIso: string = new Date().toISOString(),
): number | null {
  if (!postedAt) return null;
  const postedMs = Date.parse(postedAt);
  const refMs = Date.parse(referenceIso);
  if (Number.isNaN(postedMs) || Number.isNaN(refMs)) return null;
  const diffDays = Math.floor((refMs - postedMs) / (1000 * 60 * 60 * 24));
  return Math.max(0, diffDays);
}

/**
 * Formats an age in days into a compact human-readable freshness label ("Today", "3d ago", "2w ago", "3mo ago").
 */
export function formatPostedAge(ageDays: number | null): string {
  if (ageDays === null || Number.isNaN(ageDays)) return 'Date unknown';
  if (ageDays <= 0) return 'Today';
  if (ageDays === 1) return '1d ago';
  if (ageDays < 14) return `${ageDays}d ago`;
  if (ageDays < 60) return `${Math.floor(ageDays / 7)}w ago`;
  if (ageDays < 365) return `${Math.floor(ageDays / 30)}mo ago`;
  return `${Math.floor(ageDays / 365)}y ago`;
}

/**
 * Formats an ISO timestamp into a concise calendar date ("26 Nov 2026").
 */
export function formatPostedDate(postedAt: string | null | undefined): string {
  if (!postedAt) return 'Unknown date';
  const ms = Date.parse(postedAt);
  if (Number.isNaN(ms)) return 'Unknown date';
  return new Date(ms).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

const SOFTWARE_ENG_DOMAIN_RX =
  /\b(?:software|engineer|engineering|architect|architekt|developer|backend|back-end|frontend|front-end|full[\s-]?stack|platform|infrastructure|systems|distributed|database|data\s+engineer|analytics\s+engineer|devops|sre|site\s+reliability|cloud|security\s+engineer|ml\s+engineer|machine\s+learning|ai\s+engineer|applied\s+ai|embedded|firmware|mobile|ios|android|rust|golang|java\b|python|scala|c\+\+|kubernetes|observability|integration\s+engineer|solutions\s+engineer|forward\s+deployed|entwickler|softwareentwickler|informatiker)\b/i;

const FLAT_SE_ROLE_RX =
  /\b(?:software\s+engineer|software\s+developer|softwareentwickler|backend\s+engineer|back-end\s+engineer|backend\s+developer|frontend\s+engineer|front-end\s+engineer|frontend\s+developer|full[\s-]?stack\s+(?:software\s+)?(?:engineer|developer)|platform\s+engineer|infrastructure\s+engineer|systems\s+engineer|distributed\s+systems|data\s+engineer|analytics\s+engineer|devops\s+engineer|site\s+reliability\s+engineer|\bsre\b|cloud\s+engineer|security\s+engineer|ml\s+engineer|machine\s+learning\s+engineer|ai\s+engineer|applied\s+ai\s+engineer|research\s+engineer|product\s+engineer|forward\s+deployed\s+(?:software\s+)?engineer|solutions\s+engineer|mobile\s+engineer|ios\s+engineer|android\s+engineer|embedded\s+(?:software\s+)?engineer|firmware\s+engineer|rust\s+engineer|golang\s+engineer|java\s+(?:software\s+)?(?:engineer|developer)|python\s+(?:software\s+)?(?:engineer|developer)|cloud\s+developer|application\s+developer|anwendungsentwickler)\b/i;

const NON_ENGINEERING_OR_JUNIOR_EXCLUDE_RX =
  /\b(?:sales|account\s+executive|marketing|recruiter|talent\s+acquisition|counsel|legal|\bhr\b|people\s+ops|finance|accounting|payroll|tax\b|compliance|intern\b|internship|praktikum|werkstudent|working\s+student|ausbildung|azubi|graduate|new\s+grad|junior|jr\.?\b|entry[\s-]?level|trainee|customer\s+success|business\s+development|business\s+value|operations\s+manager|support\s+specialist|project\s+manager|scrum\s+master|product\s+manager|designer|ux\b|ui\/ux|copywriter|office\s+manager|executive\s+assistant|mechanical\s+engineer|electrical\s+engineer|civil\s+engineer|field\s+service|technician|monteur|elektriker|facility|warehouse|driver|nurse|pflege)\b/i;

const PRINCIPAL_RX = /\b(?:principal|principle|distinguished|fellow)\b/i;
const ARCHITECT_RX = /\b(?:architect|architekt)\b/i;
const STAFF_LEAD_RX =
  /\b(?:staff\b|tech\s+lead|technical\s+lead|team\s+lead|lead\s+(?:software|backend|frontend|full[\s-]?stack|platform|data|systems|cloud|devops|sre|security|deployment|solutions|ml|ai|engineer|developer)|engineering\s+lead|founding\s+engineer|head\s+of\s+engineering)\b/i;
const SENIOR_SE_RX =
  /\b(?:senior|sr\.?(?:\s|$)|experienced|expert\s+(?:software|engineer|developer)|level\s*[3-6]|l[5-7]\b)\b/i;

/**
 * Classifies a job title into a Software Engineering tier:
 * Principal / Distinguished, Architect, Staff / Lead, Senior SE, or flat Software Engineer (common at startups).
 * Excludes junior/intern/student and non-software-engineering roles.
 */
export function classifySeniorityTier(title: string): SeniorityTier | null {
  const t = (title || '').trim();
  if (!t) return null;
  if (NON_ENGINEERING_OR_JUNIOR_EXCLUDE_RX.test(t)) return null;
  if (!SOFTWARE_ENG_DOMAIN_RX.test(t)) return null;

  if (PRINCIPAL_RX.test(t)) return 'Principal / Distinguished';
  if (ARCHITECT_RX.test(t)) return 'Architect';
  if (STAFF_LEAD_RX.test(t)) return 'Staff / Lead';
  if (SENIOR_SE_RX.test(t)) return 'Senior SE';
  if (FLAT_SE_ROLE_RX.test(t)) return 'Software Engineer';

  return null;
}

const ORDERED_TIERS: SeniorityTier[] = [
  'Software Engineer',
  'Senior SE',
  'Staff / Lead',
  'Principal / Distinguished',
  'Architect',
];

const ENTERPRISE_COMPANY_RX =
  /\b(?:databricks|mongodb|elastic|gitlab|stripe|datadog|cloudflare|confluent|cockroach\s*labs|grafana\s*labs|hellofresh|celonis|openai|sentry|sap\b|siemens|bosch|bmw|mercedes|volkswagen|audi|allianz|deutsche\s+(?:bank|telekom|bahn|post)|airbus|capgemini|atos|google|amazon|microsoft|meta|apple|ibm|oracle|accenture|deloitte|pwc|kpmg|ernst|hensoldt|sixt|lufthansa|infineon|continental|zf\s+friedrichshafen|zalando|delivery\s+hero)\b/i;

export function inferCompanyStage(
  company: string,
  sourceBoard: string,
  explicitStage?: CompanyStage,
): CompanyStage {
  if (explicitStage) return explicitStage;
  if (ENTERPRISE_COMPANY_RX.test(company)) return 'Enterprise / Tech';
  if (/ashby|lever|personio|arbeitnow|jobicy/i.test(sourceBoard)) return 'Startup / Scaleup';
  return 'Startup / Scaleup';
}

function normalizeCompanyKey(company: string): string {
  return company
    .trim()
    .toLowerCase()
    .replace(
      /\b(?:gmbh|se|ag|inc\.?|ltd\.?|llc|n\.v\.?|ug|co\.?\s*kg|bank|deutschland|germany|holding|europe|technologies|technology|software|solutions)\b/g,
      '',
    )
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

/**
 * Aggregates live Germany software engineering openings (flat SE + Senior/Staff/Principal/Architect)
 * by company, stage (Startup vs Enterprise), seniority tier, German city, and posting freshness.
 */
export function aggregateGermanySeniorMarket(
  openings: RawGermanySeniorOpening[],
  sourcesScanned: number,
  refreshedAt: string = new Date().toISOString(),
): GermanyMarketSnapshot {
  const companyMap = new Map<
    string,
    {
      company: string;
      companyStage: CompanyStage;
      careersUrl: string;
      sourceBoard: string;
      cities: Set<string>;
      seenRoleKeys: Set<string>;
      domainCounts: Map<string, number>;
      techCounts: Map<string, number>;
      englishFriendlyCount: number;
      germanRequiredCount: number;
      germanC1Count: number;
      germanB1Count: number;
      softwareEngineerCount: number;
      seniorSeCount: number;
      staffLeadCount: number;
      principalCount: number;
      architectCount: number;
      visaVerifiedCount: number;
      restrictedCount: number;
      latestPostedAt: string | null;
      latestAgeDays: number | null;
      roles: GermanyRoleSample[];
    }
  >();

  const tierCompanies = new Map<SeniorityTier, Set<string>>();
  const tierRoles = new Map<SeniorityTier, number>();
  for (const tier of ORDERED_TIERS) {
    tierCompanies.set(tier, new Set());
    tierRoles.set(tier, 0);
  }

  const cityCompanies = new Map<string, Set<string>>();
  const cityStartups = new Map<string, Set<string>>();
  const cityRoles = new Map<string, number>();

  for (const item of openings) {
    if (!isGermanyLocation(item.location, item.applyUrl)) continue;
    const tier = classifySeniorityTier(item.title);
    if (!tier) continue;

    const compKey = normalizeCompanyKey(item.company);
    if (!compKey) continue;

    const stage = inferCompanyStage(item.company, item.sourceBoard, item.companyStage);
    let entry = companyMap.get(compKey);
    if (!entry) {
      entry = {
        company: item.company.trim(),
        companyStage: stage,
        careersUrl: item.careersUrl,
        sourceBoard: item.sourceBoard,
        cities: new Set<string>(),
        seenRoleKeys: new Set<string>(),
        domainCounts: new Map<string, number>(),
        techCounts: new Map<string, number>(),
        englishFriendlyCount: 0,
        germanRequiredCount: 0,
        germanC1Count: 0,
        germanB1Count: 0,
        softwareEngineerCount: 0,
        seniorSeCount: 0,
        staffLeadCount: 0,
        principalCount: 0,
        architectCount: 0,
        visaVerifiedCount: 0,
        restrictedCount: 0,
        latestPostedAt: null,
        latestAgeDays: null,
        roles: [],
      };
      companyMap.set(compKey, entry);
    }

    const city = extractGermanCity(item.location);
    const roleKey = `${item.title.trim().toLowerCase()}|${city.toLowerCase()}`;
    if (entry.seenRoleKeys.has(roleKey)) continue;
    entry.seenRoleKeys.add(roleKey);

    entry.cities.add(city);

    if (tier === 'Software Engineer') entry.softwareEngineerCount += 1;
    else if (tier === 'Senior SE') entry.seniorSeCount += 1;
    else if (tier === 'Staff / Lead') entry.staffLeadCount += 1;
    else if (tier === 'Principal / Distinguished') entry.principalCount += 1;
    else if (tier === 'Architect') entry.architectCount += 1;

    if (item.visaStatus === 'verified-sponsored') entry.visaVerifiedCount += 1;
    else if (item.visaStatus === 'restricted-local') entry.restrictedCount += 1;

    const languageRequired: LanguageRequirement =
      item.languageRequired ?? extractLanguageRequirement(item.title, '');
    const techStack =
      item.techStack && item.techStack.length > 0
        ? item.techStack
        : extractMajorTechStack(item.title, '');
    const primaryDomain =
      item.primaryDomain || extractPrimaryDomain(item.company, item.title, '');

    entry.domainCounts.set(primaryDomain, (entry.domainCounts.get(primaryDomain) ?? 0) + 1);
    for (const tech of techStack) {
      entry.techCounts.set(tech, (entry.techCounts.get(tech) ?? 0) + 1);
    }
    if (languageRequired === 'English Only') {
      entry.englishFriendlyCount += 1;
    } else if (languageRequired === 'German B1 (Helpful)') {
      entry.englishFriendlyCount += 1;
      entry.germanB1Count += 1;
    } else if (languageRequired === 'German C1 / Fluent') {
      entry.germanRequiredCount += 1;
      entry.germanC1Count += 1;
    } else {
      entry.germanRequiredCount += 1;
    }

    const postedAt = item.postedAt && !Number.isNaN(Date.parse(item.postedAt)) ? item.postedAt : null;
    const ageDays = computeAgeDays(postedAt, refreshedAt);

    if (postedAt && ageDays !== null) {
      if (
        entry.latestPostedAt === null ||
        Date.parse(postedAt) > Date.parse(entry.latestPostedAt)
      ) {
        entry.latestPostedAt = postedAt;
        entry.latestAgeDays = ageDays;
      }
    }

    entry.roles.push({
      title: item.title.trim(),
      tier,
      location: item.location.trim(),
      city,
      country: 'Germany',
      applyUrl: item.applyUrl,
      visaStatus: item.visaStatus,
      source: item.sourceBoard,
      postedAt,
      ageDays,
      languageRequired,
      languageEvidence: item.languageEvidence,
      restrictionQuotes: item.restrictionQuotes,
      visaEvidence: item.visaEvidence,
      deepScannedAt: item.deepScannedAt,
      techStack,
      primaryDomain,
    });

    tierCompanies.get(tier)!.add(compKey);
    tierRoles.set(tier, (tierRoles.get(tier) ?? 0) + 1);

    if (!cityCompanies.has(city)) cityCompanies.set(city, new Set());
    if (!cityStartups.has(city)) cityStartups.set(city, new Set());
    cityCompanies.get(city)!.add(compKey);
    if (entry.companyStage === 'Startup / Scaleup') {
      cityStartups.get(city)!.add(compKey);
    }
    cityRoles.set(city, (cityRoles.get(city) ?? 0) + 1);
  }

  const companies: GermanyCompanyHiringSummary[] = Array.from(companyMap.values())
    .map((entry) => {
      // Sort roles inside each company: freshest posted first, then visa verified, then seniority
      const tierRank: Record<SeniorityTier, number> = {
        'Principal / Distinguished': 0,
        'Staff / Lead': 1,
        Architect: 2,
        'Senior SE': 3,
        'Software Engineer': 4,
      };
      const sortedRoles = [...entry.roles].sort((a, b) => {
        if (a.ageDays !== null && b.ageDays !== null && a.ageDays !== b.ageDays) {
          return a.ageDays - b.ageDays;
        }
        if (a.ageDays !== null && b.ageDays === null) return -1;
        if (b.ageDays !== null && a.ageDays === null) return 1;
        if (a.visaStatus === 'verified-sponsored' && b.visaStatus !== 'verified-sponsored') return -1;
        if (b.visaStatus === 'verified-sponsored' && a.visaStatus !== 'verified-sponsored') return 1;
        return tierRank[a.tier] - tierRank[b.tier];
      });

      // Prefer named German cities first, keeping Remote/Multiple Cities at end
      const sortedCities = Array.from(entry.cities).sort((a, b) => {
        const aSpecial = a === 'Remote' || a === 'Multiple Cities' ? 1 : 0;
        const bSpecial = b === 'Remote' || b === 'Multiple Cities' ? 1 : 0;
        if (aSpecial !== bSpecial) return aSpecial - bSpecial;
        return a.localeCompare(b);
      });

      const primaryDomain =
        Array.from(entry.domainCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ??
        'Enterprise Software';

      const topTechStack = Array.from(entry.techCounts.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 5)
        .map(([tech]) => tech);

      // Determine effective company language level: if company offers English-only roles, reflect that;
      // otherwise show the German requirement level.
      let languageRequired: LanguageRequirement = 'English Only';
      if (entry.englishFriendlyCount === 0 && entry.germanRequiredCount > 0) {
        languageRequired =
          entry.germanC1Count >= entry.germanRequiredCount / 2
            ? 'German C1 / Fluent'
            : 'German B2';
      } else if (
        entry.englishFriendlyCount > 0 &&
        entry.germanB1Count === entry.englishFriendlyCount &&
        entry.germanRequiredCount === 0
      ) {
        languageRequired = 'German B1 (Helpful)';
      }

      return {
        company: entry.company,
        companyStage: entry.companyStage,
        primaryDomain,
        languageRequired,
        englishFriendlyCount: entry.englishFriendlyCount,
        germanRequiredCount: entry.germanRequiredCount,
        topTechStack,
        careersUrl: entry.careersUrl,
        sourceBoard: entry.sourceBoard,
        cities: sortedCities,
        country: 'Germany',
        totalRoles: sortedRoles.length,
        softwareEngineerCount: entry.softwareEngineerCount,
        seniorSeCount: entry.seniorSeCount,
        staffLeadCount: entry.staffLeadCount,
        principalCount: entry.principalCount,
        architectCount: entry.architectCount,
        visaVerifiedCount: entry.visaVerifiedCount,
        restrictedCount: entry.restrictedCount,
        latestPostedAt: entry.latestPostedAt,
        latestAgeDays: entry.latestAgeDays,
        roles: sortedRoles,
      };
    })
    .sort((a, b) => {
      if (b.totalRoles !== a.totalRoles) return b.totalRoles - a.totalRoles;
      if (b.visaVerifiedCount !== a.visaVerifiedCount) return b.visaVerifiedCount - a.visaVerifiedCount;
      return a.company.localeCompare(b.company);
    });

  const totalSeniorRoles = companies.reduce((sum, c) => sum + c.totalRoles, 0);
  const startupCompaniesCount = companies.filter((c) => c.companyStage === 'Startup / Scaleup').length;
  const englishFriendlyCompaniesCount = companies.filter((c) => c.englishFriendlyCount > 0).length;
  const visaVerifiedCompanies = companies.filter((c) => c.visaVerifiedCount > 0).length;

  const tierSummary = ORDERED_TIERS.map((tier) => ({
    tier,
    companiesCount: tierCompanies.get(tier)?.size ?? 0,
    rolesCount: tierRoles.get(tier) ?? 0,
  }));

  const cityBreakdown = Array.from(cityCompanies.entries())
    .map(([city, compSet]) => ({
      city,
      country: 'Germany',
      companiesCount: compSet.size,
      startupCount: cityStartups.get(city)?.size ?? 0,
      rolesCount: cityRoles.get(city) ?? 0,
    }))
    .sort((a, b) => {
      const aGeneric = a.city === 'Multiple Cities' ? 1 : 0;
      const bGeneric = b.city === 'Multiple Cities' ? 1 : 0;
      if (aGeneric !== bGeneric) return aGeneric - bGeneric;
      return b.companiesCount - a.companiesCount || b.rolesCount - a.rolesCount;
    })
    .slice(0, 10);

  return {
    refreshedAt,
    sourcesScanned,
    totalCompanies: companies.length,
    startupCompaniesCount,
    englishFriendlyCompaniesCount,
    totalSeniorRoles,
    visaVerifiedCompanies,
    tierSummary,
    cityBreakdown,
    companies,
  };
}
