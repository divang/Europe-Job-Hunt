import type { ScoredJob, VisaAuditResult, VisaAuditStatus } from '../types/index.ts';

function decodeAndCleanText(raw: string): string {
  return String(raw || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<\s*(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr)\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function splitIntoClauses(cleanText: string): string[] {
  const lines = cleanText
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .flatMap((seg) => {
      // Split long emoji-separated benefits blocks into concise clauses
      if (seg.length > 260) {
        return seg.split(/(?=[\u{1F300}-\u{1FAFF}])/u);
      }
      return [seg];
    })
    .map((s) => s.replace(/^[\s•\-*–—]+/, '').trim())
    .filter((s) => s.length >= 12);

  return lines;
}

function trimQuote(clause: string, maxLen = 220): string {
  const compact = clause.replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen - 1).trimEnd()}…`;
}

// Positive explicit sponsorship or relocation support patterns (English & German)
const POSITIVE_SIGNAL_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'Visa Sponsorship',
    regex:
      /\b(?:visa\s+sponsorship|sponsor(?:s|ing)?\s+(?:a\s+)?(?:work\s+)?visas?|visa\s+support|visa\s+assistance|work\s+permit\s+(?:support|sponsorship|assistance)|visum-?unterstützung|visumsunterstützung|visa-unterstützung)\b/i,
  },
  {
    label: 'EU Blue Card',
    regex: /\b(?:eu\s+blue\s+card|blue\s+card\s+(?:support|sponsorship|eligible|assistance)|blaue\s+karte)\b/i,
  },
  {
    label: 'Relocation Package / Support',
    regex:
      /\b(?:relocation\s+(?:package|support|assistance|budget|allowance|bonus|program|benefits|aid|concierge)|international\s+relocation|full\s+relocation|help\s+you\s+relocate|support\s+your\s+relocation|relocation-?paket|umzugspaket|umzugsunterstützung|umzugskosten)\b/i,
  },
  {
    label: '30% Tax Ruling / HSM',
    regex: /\b(?:30%\s+(?:tax\s+)?ruling|highly\s+skilled\s+migrant\s+(?:visa|sponsorship|permit))\b/i,
  },
];

// Explicit target-country sponsorship clause that qualifies a conditional "other countries" sentence
// e.g., "We can sponsor visas to Germany; for any other country, you need to have existing right to work."
const CONDITIONAL_TARGET_COUNTRY_SPONSOR_RX =
  /\b(?:can|will|do|we)\s+sponsor\s+(?:a\s+)?(?:work\s+)?visas?\s+(?:to|for|in)\s+(?:germany|deutschland|berlin|munich|münchen|hamburg|frankfurt|netherlands|amsterdam|europe|eu\b)/i;

// Hard negative / local-only / no-sponsorship restriction patterns
const RESTRICTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'No Visa Sponsorship',
    regex:
      /\b(?:unable\s+to\s+(?:provide|offer)\s+(?:visa\s+)?sponsorship|cannot\s+(?:provide|offer\s+)?(?:visa\s+)?sponsor(?:ship)?|not\s+able\s+to\s+sponsor|no\s+visa\s+sponsorship|do\s+not\s+(?:offer|provide|support)\s+(?:visa\s+)?sponsorship|does\s+not\s+(?:offer|provide)\s+(?:visa\s+)?sponsorship|visa\s+sponsorship\s+(?:is\s+)?not\s+(?:offered|available|provided|supported)|sponsorship\s+(?:is\s+)?not\s+(?:offered|available|provided)|not\s+eligible\s+for\s+(?:visa\s+)?sponsorship|without\s+(?:requiring\s+)?(?:visa\s+)?sponsorship|keine\s+visa-?unterstützung|keine\s+visum-?unterstützung)\b/i,
  },
  {
    label: 'No Relocation Support',
    regex:
      /\b(?:no\s+relocation\s+(?:support|assistance|package|provided|offered)|relocation\s+(?:assistance|support|package)?\s*(?:is\s+)?not\s+(?:offered|available|provided|supported)|unable\s+to\s+(?:provide|offer)\s+relocation|cannot\s+(?:provide|offer)\s+relocation|local\s+candidates\s+only)\b/i,
  },
  {
    label: 'Local Residency Condition',
    regex:
      /\b(?:interested\s+in\s+applications\s+from|only\s+accepting\s+applications\s+from|only\s+considering\s+candidates\s+(?:located|based|residing)\s+in|candidates\s+must\s+(?:already\s+)?be\s+(?:based|located|residing|living)\s+in|must\s+(?:already\s+)?(?:reside|live|be\s+located|be\s+based)\s+in|applicants\s+must\s+be\s+(?:based|located|residing)\s+in|must\s+currently\s+(?:live|reside|be\s+based|be\s+located)\s+in|the\s+location\s+for\s+(?:the|this)\s+role\s+must\s+be\s+in|within\s+(?:a\s+)?commutable\s+distance|must\s+be\s+locally\s+based|müssen\s+bereits\s+in\s+deutschland\s+(?:leben|wohnen))\b/i,
  },
  {
    label: 'Existing Work Permit Required',
    regex:
      /\b(?:must\s+(?:already\s+)?(?:have|hold|possess)\s+(?:the\s+|a\s+)?(?:right\s+to\s+work|valid\s+work\s+permit|work\s+authorization)|existing\s+right\s+to\s+work|valid\s+(?:eu\s+)?work\s+permit\s+(?:is\s+)?required|arbeitserlaubnis\s+(?:ist\s+)?erforderlich)\b/i,
  },
];

// Negation guard inside a single clause so "Visa sponsorship is not offered" is never counted as positive
const CLAUSE_NEGATION_RX =
  /\b(?:not\s+(?:offer|offered|provide|provided|available|eligible|supported|able\s+to\s+sponsor)|unable\s+to|cannot|can't|do\s+not|does\s+not|don't|no\s+visa|without\s+(?:requiring\s+)?(?:visa\s+)?sponsorship|keine\s+visa|keine\s+visum)\b/i;

/**
 * Deeply analyzes the FULL job posting text (not truncated snippets) to detect:
 *  - 'verified-sponsored': Explicit positive visa sponsorship / relocation support / Blue Card language
 *    with NO conflicting local-only or no-sponsorship restriction.
 *  - 'restricted-local': Explicit no-sponsorship, existing work permit, or local residency restriction
 *    (e.g., "interested in applications from the UK, Ireland, Spain and Germany").
 *  - 'not-mentioned': Neither explicit visa/relocation sponsorship nor restriction appears on the page.
 */
export function analyzeVisaAndRelocation(
  fullText: string,
  scannedAt: string = new Date().toISOString(),
): VisaAuditResult {
  const cleanText = decodeAndCleanText(fullText);
  const clauses = splitIntoClauses(cleanText);

  const evidenceQuotes: string[] = [];
  const restrictionQuotes: string[] = [];
  const matchedSignalsSet = new Set<string>();

  for (const clause of clauses) {
    const isTargetCountryConditionalSponsor = CONDITIONAL_TARGET_COUNTRY_SPONSOR_RX.test(clause);

    // 1. Check hard restrictions first
    let clauseHasRestriction = false;
    for (const rule of RESTRICTION_PATTERNS) {
      if (rule.regex.test(clause)) {
        // Exception: "We can sponsor visas to Germany; for any other country, you need to have existing right to work."
        if (rule.label === 'Existing Work Permit Required' && isTargetCountryConditionalSponsor) {
          continue;
        }
        clauseHasRestriction = true;
        matchedSignalsSet.add(rule.label);
        const q = trimQuote(clause);
        if (!restrictionQuotes.includes(q)) {
          restrictionQuotes.push(q);
        }
      }
    }

    if (clauseHasRestriction) {
      continue;
    }

    // 2. Check positive visa sponsorship / relocation signals (skip negated clauses)
    if (CLAUSE_NEGATION_RX.test(clause) && !isTargetCountryConditionalSponsor) {
      continue;
    }

    let matchedPositive = false;
    for (const rule of POSITIVE_SIGNAL_PATTERNS) {
      if (rule.regex.test(clause)) {
        matchedPositive = true;
        matchedSignalsSet.add(rule.label);
      }
    }

    if (matchedPositive) {
      const q = trimQuote(clause);
      if (!evidenceQuotes.includes(q)) {
        evidenceQuotes.push(q);
      }
    }
  }

  let status: VisaAuditStatus = 'not-mentioned';
  if (restrictionQuotes.length > 0) {
    status = 'restricted-local';
  } else if (evidenceQuotes.length > 0) {
    status = 'verified-sponsored';
  }

  return {
    status,
    evidenceQuotes: evidenceQuotes.slice(0, 3),
    restrictionQuotes: restrictionQuotes.slice(0, 3),
    matchedSignals: Array.from(matchedSignalsSet),
    scannedAt,
    scannedCharCount: cleanText.length,
  };
}

/**
 * Determines whether a scored job qualifies for the dedicated "Strong Match" tab:
 * MUST have full-page verified visa/relocation sponsorship, ZERO local-only restrictions,
 * and strong profile/culture alignment (default >= 80%).
 */
export function isStrongMatchJob(job: ScoredJob, minOverallScore = 80): boolean {
  if (!job.visaAudit) return false;
  if (job.visaAudit.status !== 'verified-sponsored') return false;
  if (job.visaAudit.restrictionQuotes.length > 0) return false;
  return job.match.overallScore >= minOverallScore;
}
