export type ResolvedAtsType =
  | 'greenhouse'
  | 'ashby'
  | 'lever'
  | 'personio'
  | 'smartrecruiters'
  | 'recruitee'
  | 'workable'
  | 'linkedin-direct'
  | 'careers-page';

export interface ParsedLinkedInQuery {
  keywords: string;
  location: string;
  originalUrl: string;
  normalizedFromCountryKeyword: boolean;
}

export interface DetectedAtsTarget {
  ats: ResolvedAtsType;
  slug?: string;
  careersUrl: string;
  atsBoardUrl?: string;
}

const LEGAL_SUFFIX_RX =
  /\b(?:gmbh|ag|se|ug|kg|ohg|gbr|inc\.?|ltd\.?|llc|corp\.?|corporation|b\.v\.|n\.v\.|s\.a\.|s\.à\.r\.l\.|sarl|co\.\s*kg|& co\.?|holding|holdings|group|international|deutschland|germany|europe|emea|technologies|technology|solutions|software|systems|labs|digital|ventures|services|consulting|consulting\s+group|haftungsbeschränkt)\b/gi;

const STAFFING_AGENCY_RX =
  /\b(?:hays|ferchau|brunel|randstad|adecco|amadeus\s*fire|gulp|robert\s*half|michael\s*page|page\s*personnel|dis\s+ag|manpower|experis|modis|akkodis|alten\s+gmbh|bertrandt|solcom|computer\s*futures|progressive\s*recruitment|sthree|k-tronik|personalberatung|zeitarbeit|harvey\s*nash|nigel\s*frank|frank\s*recruitment|austin\s*fraser|darwin\s*recruitment|op\s*recruitment|westhouse|ratbacher|k-recruiting|epm\s*scientific|glocomms|pharma\s*partners|real\s*staffing|huxley|morgan\s*mckinley|emagine|etengo|top\s*itservices|academic\s*work|univativ|solv\s*recruitment|connecting\s*talents)\b/i;

const GENERIC_COUNTRY_ONLY_RX = /^(?:germany|deutschland|de|berlin|munich|münchen|hamburg|frankfurt|europe|eu)$/i;

export function isStaffingAgencyName(companyName: string): boolean {
  return STAFFING_AGENCY_RX.test(companyName || '');
}

/**
 * Parses a LinkedIn jobs search URL (e.g. https://www.linkedin.com/jobs/search-results/?keywords=germany)
 * into clean search parameters for LinkedIn's public guest jobs search endpoint.
 *
 * When a user supplies only a country/city as `keywords` (e.g. `?keywords=germany`) without a `location`,
 * LinkedIn's server IP geolocation otherwise returns US jobs matching "Germantown".
 * In that case, we map `location` to Germany (or the city + Germany) and apply the requested engineering role query.
 */
export function parseLinkedInSearchUrl(
  rawInput: string,
  roleHint = 'Software Engineer',
): ParsedLinkedInQuery {
  const trimmed = (rawInput || '').trim();
  const cleanRoleHint = (roleHint || 'Software Engineer').trim() || 'Software Engineer';

  if (!trimmed) {
    return {
      keywords: cleanRoleHint,
      location: 'Germany',
      originalUrl: 'https://www.linkedin.com/jobs/search-results/?keywords=germany',
      normalizedFromCountryKeyword: true,
    };
  }

  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    parsedUrl = null;
  }

  if (parsedUrl && parsedUrl.hostname.toLowerCase().includes('linkedin.com')) {
    const rawKeywords = (parsedUrl.searchParams.get('keywords') || '').trim();
    const rawLocation = (parsedUrl.searchParams.get('location') || '').trim();

    if (!rawLocation && (!rawKeywords || GENERIC_COUNTRY_ONLY_RX.test(rawKeywords))) {
      const normalizedLoc =
        !rawKeywords || /^(?:germany|deutschland|de|europe|eu)$/i.test(rawKeywords)
          ? 'Germany'
          : `${rawKeywords}, Germany`;
      return {
        keywords: cleanRoleHint,
        location: normalizedLoc,
        originalUrl: parsedUrl.toString(),
        normalizedFromCountryKeyword: true,
      };
    }

    // If user specified e.g. keywords=Java+Germany with no location, extract Germany as location
    if (!rawLocation && /\bgermany\b/i.test(rawKeywords)) {
      const stripped = rawKeywords.replace(/\bgermany\b/gi, '').replace(/\s+/g, ' ').trim();
      return {
        keywords: stripped || cleanRoleHint,
        location: 'Germany',
        originalUrl: parsedUrl.toString(),
        normalizedFromCountryKeyword: true,
      };
    }

    return {
      keywords: rawKeywords || cleanRoleHint,
      location: rawLocation || 'Germany',
      originalUrl: parsedUrl.toString(),
      normalizedFromCountryKeyword: false,
    };
  }

  // Fallback: treat plain text input as keyword query in Germany
  return {
    keywords: GENERIC_COUNTRY_ONLY_RX.test(trimmed) ? cleanRoleHint : trimmed,
    location: 'Germany',
    originalUrl: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(trimmed)}&location=Germany`,
    normalizedFromCountryKeyword: GENERIC_COUNTRY_ONLY_RX.test(trimmed),
  };
}

function normalizeGermanUmlauts(input: string, expand: boolean): string {
  if (expand) {
    return input
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss');
  }
  return input
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ß/g, 'ss');
}

/**
 * Generates ordered, deduplicated ATS slug candidates for a company name discovered on LinkedIn.
 * Examples:
 * - "flaschenpost SE" -> ["flaschenpost"]
 * - "Cara Care" -> ["caracare", "cara-care"]
 * - "Redcare Pharmacy" -> ["redcarepharmacy", "redcare-pharmacy", "redcare"]
 * - "InterFace AG • Individualsoftware & Betrieb" -> ["interface"]
 */
export function generateCompanySlugs(companyName: string): string[] {
  if (!companyName || !companyName.trim()) return [];

  // Strip bullet/pipe/dash taglines (e.g. "InterFace AG • Individualsoftware & Betrieb")
  const primary = companyName
    .split(/\s+[•|–—]\s+|\s+-\s+/)[0]
    .replace(/\([^)]*\)/g, ' ')
    .trim();

  const stripped = primary
    .replace(LEGAL_SUFFIX_RX, ' ')
    .replace(/[.,'’"!?/\\:+&]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const baseCandidates = [stripped, primary]
    .map((s) => s.toLowerCase().trim())
    .filter((s) => s.length >= 2);

  const slugs: string[] = [];
  const seen = new Set<string>();
  const addSlug = (s: string) => {
    const clean = s.replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-');
    if (clean.length < 2 || clean.length > 48) return;
    if (!/^[a-z0-9-]+$/.test(clean)) return;
    if (seen.has(clean)) return;
    seen.add(clean);
    slugs.push(clean);
  };

  for (const raw of baseCandidates) {
    const expanded = normalizeGermanUmlauts(raw, true);
    const simple = normalizeGermanUmlauts(raw, false);

    for (const variant of [expanded, simple]) {
      const words = variant
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/[\s-]+/)
        .filter(Boolean);
      if (words.length === 0) continue;

      const joined = words.join('');
      const hyphenated = words.join('-');
      addSlug(joined);
      if (words.length > 1) {
        addSlug(hyphenated);
      }
      // First word fallback for multi-word brands like "Redcare Pharmacy" or "HDI Group"
      if (words.length >= 2 && words[0].length >= 4) {
        addSlug(words[0]);
      }
    }
  }

  return slugs.slice(0, 6);
}

/**
 * Unwraps LinkedIn's external redirect wrappers and extracts the employer's direct apply / career URL
 * from a LinkedIn public guest job detail HTML document.
 */
export function extractExternalApplyUrlFromLinkedInHtml(html: string): string | null {
  if (!html) return null;

  const candidates: string[] = [];

  // 1. LinkedIn guest job detail stores offsite apply URL inside <code id="applyUrl"><!--"https://..."--></code>
  const codeBlockMatch = html.match(/id=["']applyUrl["'][^>]*>([\s\S]*?)<\/code>/i);
  if (codeBlockMatch?.[1]) {
    const inner = codeBlockMatch[1]
      .replace(/<!--/g, '')
      .replace(/-->/g, '')
      .replace(/&amp;/g, '&')
      .trim();
    const quoted = inner.match(/"(https?:\/\/[^"]+)"/i) || inner.match(/(https?:\/\/[^\s"'<>]+)/i);
    if (quoted?.[1]) candidates.push(quoted[1]);
  }

  // 2. Direct offsite apply links in anchor tags
  const redirectMatches = html.matchAll(
    /https?:\/\/(?:www\.)?linkedin\.com\/redir\/redirect\?[^"'<>\s]+/gi,
  );
  for (const m of redirectMatches) {
    candidates.push(m[0].replace(/&amp;/g, '&'));
  }

  // 3. Embedded known ATS URLs anywhere in the job detail HTML
  const atsUrlMatches = html.matchAll(
    /https?:\/\/(?:boards\.greenhouse\.io|job-boards\.greenhouse\.io|jobs\.ashbyhq\.com|jobs\.lever\.co|jobs\.smartrecruiters\.com|apply\.workable\.com|[a-z0-9-]+\.jobs\.personio\.de|[a-z0-9-]+\.recruitee\.com)\/[^\s"'<>)]+/gi,
  );
  for (const m of atsUrlMatches) {
    candidates.push(m[0].replace(/&amp;/g, '&'));
  }

  for (const raw of candidates) {
    try {
      const parsed = new URL(raw);
      if (
        parsed.hostname.toLowerCase().includes('linkedin.com') &&
        parsed.pathname.includes('/redir/')
      ) {
        const innerTarget = parsed.searchParams.get('url');
        if (innerTarget && /^https?:\/\//i.test(innerTarget)) {
          const decoded = new URL(innerTarget);
          if (!decoded.hostname.toLowerCase().includes('linkedin.com')) {
            return decoded.toString();
          }
        }
        continue;
      }
      if (!parsed.hostname.toLowerCase().includes('linkedin.com')) {
        return parsed.toString();
      }
    } catch {
      // skip malformed candidate
    }
  }

  return null;
}

/**
 * Classifies an employer career/apply URL into a known public ATS platform & extracts its board slug
 * so the scanner can pull ALL Germany engineering openings directly from that employer's ATS.
 */
export function detectAtsFromUrl(rawUrl: string): DetectedAtsTarget | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const segments = parsed.pathname.split('/').filter(Boolean);

    // Greenhouse (boards.greenhouse.io/{slug}, job-boards.greenhouse.io/{slug}, or ?gh_jid=...)
    if (host.includes('greenhouse.io') && segments[0]) {
      const slug = segments[0].toLowerCase();
      return {
        ats: 'greenhouse',
        slug,
        careersUrl: `https://job-boards.greenhouse.io/${slug}`,
        atsBoardUrl: `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`,
      };
    }

    // Ashby (jobs.ashbyhq.com/{slug})
    if (host.includes('ashbyhq.com') && segments[0]) {
      const slug = segments[0].toLowerCase();
      return {
        ats: 'ashby',
        slug,
        careersUrl: `https://jobs.ashbyhq.com/${slug}`,
        atsBoardUrl: `https://api.ashbyhq.com/posting-api/job-board/${slug}`,
      };
    }

    // Lever (jobs.lever.co/{slug} or jobs.eu.lever.co/{slug})
    if (host.includes('lever.co') && segments[0]) {
      const slug = segments[0].toLowerCase();
      return {
        ats: 'lever',
        slug,
        careersUrl: `https://jobs.lever.co/${slug}`,
        atsBoardUrl: `https://api.lever.co/v0/postings/${slug}?mode=json`,
      };
    }

    // Personio ({slug}.jobs.personio.de or {slug}.jobs.personio.com)
    const personioMatch = host.match(/^([a-z0-9-]+)\.jobs\.personio\.(?:de|com)$/i);
    if (personioMatch?.[1]) {
      const slug = personioMatch[1].toLowerCase();
      return {
        ats: 'personio',
        slug,
        careersUrl: `https://${slug}.jobs.personio.de/`,
        atsBoardUrl: `https://${slug}.jobs.personio.de/xml`,
      };
    }

    // SmartRecruiters (jobs.smartrecruiters.com/{CompanyIdentifier})
    if (host.includes('smartrecruiters.com') && segments[0]) {
      const slug = segments[0];
      return {
        ats: 'smartrecruiters',
        slug,
        careersUrl: `https://jobs.smartrecruiters.com/${slug}`,
        atsBoardUrl: `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings?limit=50`,
      };
    }

    // Recruitee ({slug}.recruitee.com)
    const recruiteeMatch = host.match(/^([a-z0-9-]+)\.recruitee\.com$/i);
    if (recruiteeMatch?.[1]) {
      const slug = recruiteeMatch[1].toLowerCase();
      return {
        ats: 'recruitee',
        slug,
        careersUrl: `https://${slug}.recruitee.com/`,
        atsBoardUrl: `https://${slug}.recruitee.com/api/offers/`,
      };
    }

    // Workable (apply.workable.com/{slug})
    if (host === 'apply.workable.com' && segments[0]) {
      const slug = segments[0].toLowerCase();
      return {
        ats: 'workable',
        slug,
        careersUrl: `https://apply.workable.com/${slug}/`,
      };
    }

    // Generic company career portal URL (origin + first path segment if careers/jobs)
    const careerRoot =
      segments[0] && /^(?:careers?|jobs?|karriere|en|de|join-us)$/i.test(segments[0])
        ? `${parsed.origin}/${segments[0]}`
        : `${parsed.origin}/`;

    return {
      ats: 'careers-page',
      careersUrl: careerRoot,
    };
  } catch {
    return null;
  }
}

export function buildFallbackCareersUrl(companyName: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(`${companyName} careers Germany engineering`)}`;
}
