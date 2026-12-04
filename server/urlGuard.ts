import net from 'node:net';

export interface ValidatedUrlResult {
  valid: boolean;
  normalizedUrl?: string;
  hostname?: string;
  reason?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA
  if (lower.startsWith('fe80')) return true; // link-local
  if (lower.startsWith('::ffff:')) {
    const v4 = lower.replace('::ffff:', '');
    if (net.isIP(v4) === 4) return isPrivateIpv4(v4);
  }
  return false;
}

/**
 * Validates and normalizes user-supplied job portal URLs and URL patterns.
 * Blocks non-HTTP(S) schemes, credentials in URLs, loopback, private networks,
 * and cloud metadata endpoints to protect server-side scraping.
 */
export function validateExternalPortalUrl(rawInput: string): ValidatedUrlResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, reason: 'URL cannot be empty.' };
  }

  // Temporarily replace valid template placeholders like {role} or {city} for URL parsing
  const withPrefix = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parseable = withPrefix.replace(/\{[a-zA-Z0-9_-]+\}/g, 'sample');

  let parsed: URL;
  try {
    parsed = new URL(parseable);
  } catch {
    return { valid: false, reason: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Only http:// and https:// URLs are supported.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Credentials inside URLs are not permitted.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || BLOCKED_HOSTNAMES.has(host)) {
    return { valid: false, reason: 'Local or internal hostnames are not permitted.' };
  }

  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
    return { valid: false, reason: 'Internal network domains are not permitted.' };
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4 && isPrivateIpv4(host)) {
    return { valid: false, reason: 'Private or loopback IPv4 addresses are not permitted.' };
  }
  if (ipVersion === 6 && isPrivateIpv6(host)) {
    return { valid: false, reason: 'Private or loopback IPv6 addresses are not permitted.' };
  }

  if (ipVersion === 0 && !host.includes('.')) {
    return { valid: false, reason: 'Hostname must be a valid public domain.' };
  }

  return {
    valid: true,
    normalizedUrl: withPrefix,
    hostname: host,
  };
}

/**
 * Expands URL pattern placeholders like {role} and {city} safely using URL encoding.
 */
export function expandUrlPattern(pattern: string, role = 'software engineer', city = 'Berlin'): string {
  return pattern
    .replace(/\{role\}/gi, encodeURIComponent(role))
    .replace(/\{query\}/gi, encodeURIComponent(role))
    .replace(/\{city\}/gi, encodeURIComponent(city))
    .replace(/\{location\}/gi, encodeURIComponent(city));
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Classifies whether a job URL lands directly on a specific job detail/application page
 * (e.g., Greenhouse /jobs/12345, Ashby UUID, Arbeitnow /jobs/companies/..., LinkedIn /jobs/view/...)
 * versus a generic portal search or careers listing page.
 */
export function classifyJobUrl(url: string): 'direct-posting' | 'portal-search' {
  if (!isSafeHttpUrl(url)) return 'portal-search';
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    const search = parsed.searchParams;

    // Explicit Greenhouse / ATS job ID query params
    if (search.has('gh_jid') || search.has('jk') || search.has('vjk') || search.has('jobId')) {
      return 'direct-posting';
    }

    // Known ATS direct posting paths
    if (
      (host.includes('greenhouse.io') && /\/jobs\/\d+/.test(path)) ||
      (host.includes('ashbyhq.com') && /\/[0-9a-f]{8}-[0-9a-f]{4}-/.test(path)) ||
      (host.includes('lever.co') && /\/[^/]+\/[0-9a-f-]{16,}/.test(path)) ||
      (host.includes('myworkdayjobs.com') && /\/job\//.test(path)) ||
      (host.includes('smartrecruiters.com') && /\/[^/]+\/\d+/.test(path)) ||
      (host.includes('personio.') && /\/job\/\d+/.test(path))
    ) {
      return 'direct-posting';
    }

    // Direct detail pages on European / global job boards
    if (
      (host.includes('arbeitnow.com') && /\/jobs\/companies\/[^/]+\/[^/]+/.test(path)) ||
      (host.includes('remotive.com') && /\/remote-jobs\/[^/]+\/[^/]+-\d+/.test(path)) ||
      (host.includes('jobicy.com') && /\/jobs\/\d+/.test(path)) ||
      (host.includes('linkedin.com') && /\/jobs\/view\/\d+/.test(path)) ||
      (host.includes('stepstone.de') && /\/stellenangebote--/.test(path)) ||
      (host.includes('indeed.com') && /\/viewjob/.test(path)) ||
      (host.includes('xing.com') && /\/jobs\/[^/]+-\d+/.test(path)) ||
      (host.includes('datadoghq.com') && /\/detail\/\d+/.test(path)) ||
      (host.includes('n26.com') && /\/careers\/positions\/\d+/.test(path)) ||
      (host.includes('sap.com') && /\/job\//.test(path))
    ) {
      return 'direct-posting';
    }

    // Generic careers/search endpoints are portal-search
    if (
      path === '/' ||
      /^\/(en|de)?\/?(jobs|careers|vacancies|job-listings|search|open-positions)\/?$/.test(path) ||
      search.has('search') ||
      search.has('keywords') ||
      search.has('q') ||
      path.includes('find_a_job') ||
      path.includes('/jobs/search')
    ) {
      return 'portal-search';
    }

    // Deep path with numeric ID or long slug (>= 3 segments) is usually a specific posting
    const segments = path.split('/').filter(Boolean);
    if (segments.length >= 2 && (/\d{4,}/.test(path) || segments[segments.length - 1].length >= 20)) {
      return 'direct-posting';
    }

    return 'portal-search';
  } catch {
    return 'portal-search';
  }
}

