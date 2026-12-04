import type {
  CandidateProfile,
  GermanyCompanyHiringSummary,
  GermanyRoleSample,
  GermanLevel,
  LanguageRequirement,
} from '../types/index.ts';

function decodeAndStripHtml(raw: string): string {
  return String(raw || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\s*(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr)\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function stripHtml(raw: string): string {
  return decodeAndStripHtml(raw).replace(/\s+/g, ' ').trim();
}

const GERMAN_C1_RX =
  /\b(?:(?:fluent|fluency|business[- ]?fluent|business[- ]?level|native(?:-level)?|full\s+professional\s+proficiency|proficient|bilingual|c1|c2)\s+(?:in\s+)?(?:both\s+)?(?:written\s+and\s+spoken\s+|spoken\s+and\s+written\s+)?(?:english\s+and\s+)?german|german\s*(?:and\s+english\s*)?(?:\(|:|-|level)?\s*(?:c1|c2|fluent|fluency|native|business[- ]?fluent|business[- ]?level)|fluency\s+in\s+(?:both\s+)?german(?:\s+and\s+english)?|fluent\s+in\s+(?:both\s+)?german(?:\s+and\s+english)?|verhandlungssicheres?\s+deutsch|sehr\s+gute\s+deutschkenntnisse|flie(?:ß|ss)ende?\s+deutsch(?:kenntnisse)?|deutsch\s*\(?(?:c1|c2|muttersprach|verhandlungssicher|flie(?:ß|ss)end)|muttersprachliche\s+deutschkenntnisse)\b/i;

const GERMAN_B2_RX =
  /\b(?:(?:b2)\s+(?:in\s+)?german|german\s*(?:\(|:|-|level)?\s*b2|(?:good|strong|solid|excellent|working|professional)\s+(?:command\s+of\s+|proficiency\s+in\s+|written\s+and\s+spoken\s+|spoken\s+and\s+written\s+)?german|proficiency\s+in\s+(?:both\s+)?(?:english\s+and\s+)?german|german\s+(?:language\s+)?proficiency|(?<!no\s|not\s|without\s)german\s+(?:language\s+)?(?:skills?\s+)?(?:are\s+|is\s+)?(?:required|mandatory|essential|a\s+must)|(?:speak|communicate\s+in)\s+(?:fluent\s+|good\s+)?german|gute\s+deutschkenntnisse|deutschkenntnisse\s+(?:sind\s+)?erforderlich|sichere\s+deutschkenntnisse|deutsch\s+und\s+englisch\s+(?:in\s+wort\s+und\s+schrift|flie(?:ß|ss)end|sicher))\b/i;

const GERMAN_B1_PLUS_RX =
  /\b(?:b1\s+german|german\s*(?:\(|:|-|level)?\s*b1|german\s+(?:is\s+)?(?:a\s+)?(?:plus|bonus|advantage|nice\s+to\s+have|helpful)|basic\s+german|conversational\s+german|deutsch(?:kenntnisse)?\s+(?:sind\s+)?von\s+vorteil|wünschenswert.*deutsch)\b/i;

const ENGLISH_ONLY_EXPLICIT_RX =
  /\b(?:english\s+is\s+(?:our\s+)?(?:working|company|official|primary)\s+language|no\s+german\s+(?:language\s+)?(?:skills?\s+)?(?:is\s+|are\s+)?required|german\s+(?:is\s+)?not\s+required|english[- ]speaking\s+(?:team|environment|workplace)|fluent\s+in\s+english\s+is\s+(?:all|sufficient)|working\s+language\s+is\s+english)\b/i;

const GERMAN_PROSE_MARKERS_RX =
  /\b(?:deine\s+aufgaben|ihre\s+aufgaben|was\s+du\s+mitbringst|was\s+sie\s+mitbringen|wir\s+bieten|über\s+uns|unser\s+team|softwareentwickler|berufserfahrung|kennstnisse|vollzeit|unbefristet)\b/gi;

function findEvidenceSentence(cleanMultiline: string, rx: RegExp): string | undefined {
  const sentences = cleanMultiline
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .map((s) => s.replace(/^[\s•\-*–—]+/, '').trim())
    .filter((s) => s.length >= 10);

  for (const sentence of sentences) {
    if (rx.test(sentence)) {
      return sentence.length <= 180 ? sentence : `${sentence.slice(0, 179).trimEnd()}…`;
    }
  }
  return undefined;
}

export interface LanguageAuditResult {
  languageRequired: LanguageRequirement;
  evidenceQuote?: string;
}

/**
 * Extracts both the required spoken/written language level and the exact verbatim sentence from the full JD.
 */
export function extractLanguageAudit(
  title: string,
  description: string = '',
): LanguageAuditResult {
  const cleanMultiline = `${title}\n${decodeAndStripHtml(description)}`;
  const cleanText = cleanMultiline.replace(/\s+/g, ' ').trim();

  if (GERMAN_C1_RX.test(cleanText)) {
    return {
      languageRequired: 'German C1 / Fluent',
      evidenceQuote: findEvidenceSentence(cleanMultiline, GERMAN_C1_RX),
    };
  }
  if (GERMAN_B2_RX.test(cleanText)) {
    return {
      languageRequired: 'German B2',
      evidenceQuote: findEvidenceSentence(cleanMultiline, GERMAN_B2_RX),
    };
  }
  if (ENGLISH_ONLY_EXPLICIT_RX.test(cleanText)) {
    return {
      languageRequired: 'English Only',
      evidenceQuote: findEvidenceSentence(cleanMultiline, ENGLISH_ONLY_EXPLICIT_RX),
    };
  }
  if (GERMAN_B1_PLUS_RX.test(cleanText)) {
    return {
      languageRequired: 'German B1 (Helpful)',
      evidenceQuote: findEvidenceSentence(cleanMultiline, GERMAN_B1_PLUS_RX),
    };
  }

  // If the posting itself is written predominantly in German prose without an English-only note,
  // employers practically expect at least B2 German.
  const germanHits = cleanText.match(GERMAN_PROSE_MARKERS_RX) || [];
  if (germanHits.length >= 3) {
    return {
      languageRequired: 'German B2',
      evidenceQuote: 'Job posting is written in German without an English-only statement.',
    };
  }

  return { languageRequired: 'English Only' };
}

/**
 * Extracts the spoken/written language level required for a German job posting.
 */
export function extractLanguageRequirement(
  title: string,
  description: string = '',
): LanguageRequirement {
  return extractLanguageAudit(title, description).languageRequired;
}

interface TechPattern {
  label: string;
  regex: RegExp;
}

const MAJOR_TECH_PATTERNS: TechPattern[] = [
  { label: 'TypeScript', regex: /\btypescript\b/i },
  { label: 'Python', regex: /\bpython\b/i },
  { label: 'Go', regex: /\b(?:golang|go\s+(?:backend|engineer|developer|microservices|services|lang)|(?:rust|java|python|typescript|c\+\+)\s*(?:,|\/|or|and)\s*go\b|\bgo\s*(?:,|\/|or|and)\s*(?:rust|java|python|typescript|c\+\+))/i },
  { label: 'Rust', regex: /\brust\b(?!\s+(?:belt|free))/i },
  { label: 'Java', regex: /\bjava\b(?!\s*script)/i },
  { label: 'Kotlin', regex: /\bkotlin\b/i },
  { label: 'C++', regex: /(?:^|[\s,(/])c\+\+(?:$|[\s,)/.;])/i },
  { label: 'C#', regex: /(?:^|[\s,(/])(?:c#|\.net\s*core|dotnet)(?:$|[\s,)/.;])/i },
  { label: 'Scala', regex: /\bscala\b/i },
  { label: 'React', regex: /\breact(?:\.js|js)?\b/i },
  { label: 'Next.js', regex: /\bnext\.?js\b/i },
  { label: 'Node.js', regex: /\bnode\.?js\b/i },
  { label: 'Angular', regex: /\bangular\b/i },
  { label: 'Vue.js', regex: /\bvue(?:\.js|js)?\b/i },
  { label: 'Spring Boot', regex: /\bspring\s*(?:boot|webflux|framework)?\b/i },
  { label: 'PostgreSQL', regex: /\b(?:postgres|postgresql)\b/i },
  { label: 'MySQL', regex: /\bmysql\b/i },
  { label: 'MongoDB', regex: /\bmongodb\b/i },
  { label: 'Redis', regex: /\bredis\b/i },
  { label: 'ClickHouse', regex: /\bclickhouse\b/i },
  { label: 'Elasticsearch', regex: /\b(?:elasticsearch|opensearch)\b/i },
  { label: 'Snowflake', regex: /\bsnowflake\b/i },
  { label: 'Kafka', regex: /\b(?:apache\s+)?kafka\b/i },
  { label: 'Spark', regex: /\b(?:apache\s+)?(?:spark|pyspark)\b/i },
  { label: 'Flink', regex: /\b(?:apache\s+)?flink\b/i },
  { label: 'Airflow', regex: /\bairflow\b/i },
  { label: 'dbt', regex: /\bdbt\b/i },
  { label: 'AWS', regex: /\b(?:aws|amazon\s+web\s+services)\b/i },
  { label: 'GCP', regex: /\b(?:gcp|google\s+cloud)\b/i },
  { label: 'Azure', regex: /\b(?:microsoft\s+)?azure\b/i },
  { label: 'Kubernetes', regex: /\b(?:kubernetes|k8s)\b/i },
  { label: 'Docker', regex: /\bdocker\b/i },
  { label: 'Terraform', regex: /\bterraform\b/i },
  { label: 'GraphQL', regex: /\bgraphql\b/i },
  { label: 'gRPC', regex: /\bgrpc\b/i },
  { label: 'PyTorch', regex: /\bpytorch\b/i },
  { label: 'CUDA', regex: /\bcuda\b/i },
  { label: 'LLM / GenAI', regex: /\b(?:llms?|large\s+language\s+models?|genai|generative\s+ai|rag\b|agentic|langchain|transformers)\b/i },
  { label: 'OpenTelemetry', regex: /\b(?:opentelemetry|prometheus|grafana)\b/i },
  { label: 'PHP', regex: /\b(?:php|symfony|laravel)\b/i },
  { label: 'Ruby', regex: /\b(?:ruby(?:\s+on\s+rails)?)\b/i },
  { label: 'Swift / iOS', regex: /\b(?:swift|swiftui|ios\s+sdk)\b/i },
  { label: 'Embedded / ROS2', regex: /\b(?:embedded\s+linux|ros2?|rtos|autosar|fpga)\b/i },
];

/**
 * Extracts up to 8 canonical major technologies from a job title + description.
 */
export function extractMajorTechStack(
  title: string,
  description: string = '',
  maxItems: number = 8,
): string[] {
  const cleanTitle = (title || '').trim();
  const cleanDesc = stripHtml(description);
  const fullText = `${cleanTitle} ${cleanDesc}`;
  if (!fullText.trim()) return [];

  const scored: Array<{ label: string; score: number }> = [];
  for (const tech of MAJOR_TECH_PATTERNS) {
    const inTitle = tech.regex.test(cleanTitle);
    const matches = fullText.match(new RegExp(tech.regex.source, 'gi'));
    if (inTitle || (matches && matches.length > 0)) {
      const score = (inTitle ? 10 : 0) + (matches ? Math.min(matches.length, 6) : 0);
      scored.push({ label: tech.label, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxItems)
    .map((s) => s.label);
}

const KNOWN_COMPANY_DOMAINS: Array<{ regex: RegExp; domain: string }> = [
  { regex: /\b(?:helsing|hensoldt|airbus)\b/i, domain: 'AI / Defense & Aerospace' },
  { regex: /\b(?:openai|deepl|black\s+forest\s+labs|mistral|parloa|langfuse|vesoma|aleph\s+alpha)\b/i, domain: 'AI & Generative ML' },
  { regex: /\b(?:n26|sumup|raisin|upvest|solaris|billie|qonto|pennylane|bunch|stripe|clark|trade\s+republic|scalable)\b/i, domain: 'FinTech & Banking' },
  { regex: /\b(?:databricks|celonis|mongodb|confluent|cockroach\s*labs|elastic|snowflake)\b/i, domain: 'Data & Analytics Platform' },
  { regex: /\b(?:grafana|datadog|cloudflare|gitlab|sentry|dynatrace)\b/i, domain: 'Cloud & Observability' },
  { regex: /\b(?:enpal|twaice|1komma5|sonnen)\b/i, domain: 'Climate & Energy Tech' },
  { regex: /\b(?:flix|finn|moia|sixt|tier|bmw|mercedes|volkswagen)\b/i, domain: 'Mobility & Automotive' },
  { regex: /\b(?:n8n|contentful|taktile|plane|plancraft|personio|pitch|kittl|bryter)\b/i, domain: 'DevTools & B2B SaaS' },
  { regex: /\b(?:hellofresh|wolt|getyourguide|grover|hive|zalando|delivery\s+hero|about\s+you|auto1)\b/i, domain: 'E-Commerce & Consumer' },
  { regex: /\b(?:ottonova|getsafe|ada\s+health|doctolib)\b/i, domain: 'InsurTech & HealthTech' },
  { regex: /\b(?:proglove|kinexon|neura|agile\s+robots|siemens|bosch)\b/i, domain: 'Industrial IoT & Robotics' },
];

const DOMAIN_KEYWORD_RULES: Array<{ domain: string; regex: RegExp }> = [
  { domain: 'AI & Generative ML', regex: /\b(?:llm|generative\s+ai|machine\s+learning|computer\s+vision|deep\s+learning|inference|post-training|agentic\s+ai|diffusion|nlp)\b/i },
  { domain: 'FinTech & Banking', regex: /\b(?:fintech|banking|payments?|sepa|bafin|trading|investment|wealth|lending|checkout|treasury|credit\s+card)\b/i },
  { domain: 'Data & Analytics Platform', regex: /\b(?:data\s+platform|lakehouse|warehouse|analytics|streaming\s+data|process\s+mining|database\s+engine|big\s+data)\b/i },
  { domain: 'Cloud & Observability', regex: /\b(?:observability|monitoring|telemetry|cloud\s+security|edge\s+network|devops\s+platform|kubernetes\s+platform|cybersecurity)\b/i },
  { domain: 'Climate & Energy Tech', regex: /\b(?:solar|renewable|energy\s+systems|battery|ev\s+charging|climate\s+tech|smart\s+grid|decarbon)\b/i },
  { domain: 'Mobility & Automotive', regex: /\b(?:automotive|autonomous\s+driving|mobility|fleet|transport|aviation|adas|vehicle)\b/i },
  { domain: 'InsurTech & HealthTech', regex: /\b(?:healthtech|insurtech|medical|clinical|patient|healthcare|insurance|pharma|medtech)\b/i },
  { domain: 'E-Commerce & Consumer', regex: /\b(?:e-commerce|ecommerce|marketplace|retail|logistics|fulfillment|delivery|travel\s+platform)\b/i },
  { domain: 'Industrial IoT & Robotics', regex: /\b(?:robotics|iot|embedded|hardware|manufacturing|industrial|wearable\s+scanner|automation\s+hardware)\b/i },
  { domain: 'DevTools & B2B SaaS', regex: /\b(?:saas|workflow\s+automation|developer\s+tools|cms|crm|erp|b2b\s+platform|hr\s+tech)\b/i },
];

/**
 * Classifies a company/role into a clear primary industry or engineering domain.
 */
export function extractPrimaryDomain(
  company: string,
  title: string = '',
  description: string = '',
): string {
  for (const known of KNOWN_COMPANY_DOMAINS) {
    if (known.regex.test(company)) {
      return known.domain;
    }
  }
  const text = `${title} ${stripHtml(description).slice(0, 1800)}`;
  for (const rule of DOMAIN_KEYWORD_RULES) {
    if (rule.regex.test(text)) {
      return rule.domain;
    }
  }
  return 'Enterprise Software';
}

const GERMAN_LEVEL_RANK: Record<GermanLevel, number> = {
  'None (English Only)': 0,
  A2: 1,
  B1: 2,
  B2: 3,
  C1: 4,
  Native: 5,
};

/**
 * Returns true if the job requires German proficiency above the candidate's current level.
 */
export function isLanguageGapForProfile(
  required: LanguageRequirement,
  candidateGermanLevel: GermanLevel,
): boolean {
  const rank = GERMAN_LEVEL_RANK[candidateGermanLevel] ?? 0;
  if (required === 'German C1 / Fluent') return rank < 4;
  if (required === 'German B2') return rank < 3;
  // English Only or German B1 (Helpful) are not blockers
  return false;
}

const PROFILE_SKILL_ALIASES: Record<string, RegExp> = {
  Kafka: /\b(?:apache\s+)?kafka\b/i,
  Spark: /\b(?:apache\s+)?spark\b/i,
  Go: /\b(?:golang|go\s*(?:,|\/|\)|lang|backend|services|driver)|(?:rust|java|python|c\+\+|jdbc)\s*[,\/]\s*go)\b/i,
  Java: /\bjava\b(?!\s*script)/i,
  'C++': /(?:^|[\s,(/])c\+\+(?:$|[\s,)/.;])/i,
  'C#': /(?:^|[\s,(/])(?:c#|\.net)(?:$|[\s,)/.;])/i,
  'Spring Boot': /\bspring(?:\s+boot|\s+webflux|\s+5|\s+framework)?\b/i,
  'Node.js': /\bnode\.?js\b/i,
  'LLM / GenAI': /\b(?:genai|rag|graphrag|ai\s+agents|llm|vector\s+search)\b/i,
  OpenTelemetry: /\b(?:opentelemetry|observability)\b/i,
  Kubernetes: /\b(?:kubernetes|k8s)\b/i,
  'Swift / iOS': /\b(?:swift|ios)\b/i,
  'Embedded / ROS2': /\b(?:embedded|ros2?|rtos)\b/i,
};

/**
 * Checks whether a canonical tech skill is already covered by the candidate's profile skills or master resume.
 * Uses strict exact-skill or word-boundary matching to avoid false substring matches (e.g. "Go" inside "MongoDB").
 */
export function isSkillCoveredByProfile(skill: string, profile: CandidateProfile): boolean {
  const normalizedSkills = profile.skills.map((s) => s.trim().toLowerCase());
  const target = skill.trim().toLowerCase();

  // Exact canonical match on explicit skills list
  if (normalizedSkills.some((s) => s === target)) {
    return true;
  }

  const combinedCorpus = `${profile.skills.join(' , ')} ${profile.masterResume || ''}`;
  const aliasRx = PROFILE_SKILL_ALIASES[skill];
  if (aliasRx) {
    return aliasRx.test(combinedCorpus);
  }

  // Exact word-boundary match in skills + master resume
  const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[\\s,(/•-])${escaped}(?:$|[\\s,)/.;])`, 'i').test(combinedCorpus);
}

const DOMAIN_TECH_KEYWORDS_RX =
  /\b(?:distributed|platform|backend|back-end|data|database|storage|cloud|infrastructure|systems?|kernel|agentic|genai|llm|ai|ml|sre|reliability|connectivity|streaming|kafka|spark|java|rust|go|golang|python|kubernetes)\b/i;

export interface RoleFitScore {
  fitPercent: number;
  stackFitPercent: number;
  matchedStack: string[];
  skillsToDevelop: string[];
  hasLanguageGap: boolean;
  hasHardBlocker: boolean;
  blockers: string[];
  visaMatchLabel: 'Visa Verified' | 'Visa Unlisted' | 'Local Residency Only';
}

/**
 * Computes an individual fitment score (0–100) for a single Germany job opening against the candidate's profile.
 * Weights:
 * - Tech Stack Alignment: 50 pts (direct ratio of matched vs requested role stack)
 * - Seniority & Role Scope Alignment: 20 pts
 * - Language Level Compatibility: 15 pts
 * - Visa / Relocation Compatibility: 15 pts
 *
 * Hard Disqualifier Caps (prevents false-positive high scores on mismatched requirements):
 * - Required German C1/B2 gap for English-only candidate -> capped at <= 32% (C1) or <= 38% (B2)
 * - Local residency / no visa sponsorship when candidate needs visa -> capped at <= 38%
 * - Both German requirement AND local residency condition -> capped at <= 24%
 */
export function scoreGermanyRoleForProfile(
  role: GermanyRoleSample,
  profile: CandidateProfile,
): RoleFitScore {
  const matchedStack: string[] = [];
  const skillsToDevelop: string[] = [];

  for (const tech of role.techStack) {
    if (isSkillCoveredByProfile(tech, profile)) {
      matchedStack.push(tech);
    } else {
      skillsToDevelop.push(tech);
    }
  }

  const hasLanguageGap = isLanguageGapForProfile(role.languageRequired, profile.germanLevel);
  const hasVisaBlocker =
    profile.needsVisaSponsorship && role.visaStatus === 'restricted-local';

  // 1. Tech stack score (0-50)
  let stackScore: number;
  let stackFitPercent: number;
  if (role.techStack.length > 0) {
    const ratio = matchedStack.length / role.techStack.length;
    stackScore = Math.round(ratio * 50);
    stackFitPercent = Math.round(ratio * 100);
  } else {
    // Role did not specify explicit stack tokens in the listing text
    const titleSignal = DOMAIN_TECH_KEYWORDS_RX.test(role.title) ? 6 : 0;
    stackScore = 32 + titleSignal;
    stackFitPercent = Math.round((stackScore / 50) * 100);
  }

  // 2. Seniority & title scope alignment (0-20)
  const targetRolesText = `${profile.headline} ${profile.targetRoles.join(' ')}`.toLowerCase();
  const seeksSeniorPlus =
    profile.yearsExperience >= 10 ||
    /\b(?:principal|staff|architect|lead|distinguished)\b/.test(targetRolesText);

  let levelScore = 15;
  if (seeksSeniorPlus) {
    if (
      role.tier === 'Principal / Distinguished' ||
      role.tier === 'Staff / Lead' ||
      role.tier === 'Architect'
    ) {
      levelScore = 20;
    } else if (role.tier === 'Senior SE') {
      levelScore = 17;
    } else {
      // Flat startup Software Engineer IC
      levelScore = DOMAIN_TECH_KEYWORDS_RX.test(role.title) ? 15 : 13;
    }
  } else {
    if (role.tier === 'Software Engineer') levelScore = 20;
    else if (role.tier === 'Senior SE') levelScore = 17;
    else levelScore = 13;
  }

  // 3. Language fit (0-15)
  let languageScore = 15;
  if (hasLanguageGap) {
    languageScore = role.languageRequired === 'German C1 / Fluent' ? 0 : 3;
  } else if (role.languageRequired === 'German B1 (Helpful)') {
    languageScore = 13;
  }

  // 4. Visa / relocation fit (0-15)
  let visaScore = 15;
  if (profile.needsVisaSponsorship) {
    if (role.visaStatus === 'verified-sponsored') {
      visaScore = 15;
    } else if (role.visaStatus === 'not-mentioned') {
      visaScore = 9;
    } else {
      visaScore = 1;
    }
  }

  const rawScore = stackScore + levelScore + languageScore + visaScore;
  const blockers: string[] = [];
  let cap = 100;

  if (hasLanguageGap) {
    blockers.push(`Requires ${role.languageRequired}`);
    const isZeroGerman = profile.germanLevel === 'None (English Only)';
    if (role.languageRequired === 'German C1 / Fluent') {
      cap = Math.min(cap, isZeroGerman ? 32 : 42);
    } else {
      cap = Math.min(cap, isZeroGerman ? 38 : 48);
    }
  }

  if (hasVisaBlocker) {
    blockers.push('Local residency / no visa condition');
    cap = Math.min(cap, 38);
  }

  if (hasLanguageGap && hasVisaBlocker) {
    cap = Math.min(cap, 24);
  }

  const fitPercent = Math.max(5, Math.min(cap, rawScore));
  const visaMatchLabel: RoleFitScore['visaMatchLabel'] =
    role.visaStatus === 'verified-sponsored'
      ? 'Visa Verified'
      : role.visaStatus === 'restricted-local'
        ? 'Local Residency Only'
        : 'Visa Unlisted';

  return {
    fitPercent,
    stackFitPercent,
    matchedStack,
    skillsToDevelop,
    hasLanguageGap,
    hasHardBlocker: blockers.length > 0,
    blockers,
    visaMatchLabel,
  };
}

export interface CompanyGapSummary {
  matchedStack: string[];
  skillsToDevelop: string[];
  hasLanguageGap: boolean;
  fitPercent: number; // Highest opening fitment score at this company
  bestRoleFitPercent: number;
  minRoleFitPercent: number;
  avgRoleFitPercent: number;
  strongFitRolesCount: number; // Roles scoring >= 80%
}

export function getCompanyGapSummary(
  company: GermanyCompanyHiringSummary,
  profile: CandidateProfile,
): CompanyGapSummary {
  const matchedStack: string[] = [];
  const skillsToDevelop: string[] = [];

  for (const tech of company.topTechStack) {
    if (isSkillCoveredByProfile(tech, profile)) {
      matchedStack.push(tech);
    } else {
      skillsToDevelop.push(tech);
    }
  }

  const hasLanguageGap = isLanguageGapForProfile(company.languageRequired, profile.germanLevel);

  if (company.roles.length > 0) {
    const scores = company.roles.map((r) => scoreGermanyRoleForProfile(r, profile).fitPercent);
    const bestRoleFitPercent = Math.max(...scores);
    const minRoleFitPercent = Math.min(...scores);
    const avgRoleFitPercent = Math.round(scores.reduce((acc, s) => acc + s, 0) / scores.length);
    const strongFitRolesCount = scores.filter((s) => s >= 80).length;

    return {
      matchedStack,
      skillsToDevelop,
      hasLanguageGap,
      fitPercent: bestRoleFitPercent,
      bestRoleFitPercent,
      minRoleFitPercent,
      avgRoleFitPercent,
      strongFitRolesCount,
    };
  }

  const totalFactors = company.topTechStack.length + 1;
  const matchedFactors = matchedStack.length + (hasLanguageGap ? 0 : 1);
  const fallbackFit = totalFactors > 0 ? Math.round((matchedFactors / totalFactors) * 100) : 75;

  return {
    matchedStack,
    skillsToDevelop,
    hasLanguageGap,
    fitPercent: fallbackFit,
    bestRoleFitPercent: fallbackFit,
    minRoleFitPercent: fallbackFit,
    avgRoleFitPercent: fallbackFit,
    strongFitRolesCount: fallbackFit >= 80 ? 1 : 0,
  };
}

export interface MarketSkillDemand {
  skill: string;
  companiesCount: number;
  rolesCount: number;
  sharePercent: number;
  category: 'Tech Stack' | 'Language';
}

export interface MarketSkillGapAnalysis {
  skillsToDevelop: MarketSkillDemand[];
  strongAdvantageSkills: MarketSkillDemand[];
  englishFitCompanies: number;
  germanGapCompanies: number;
}

/**
 * Aggregates live Germany market tech & language demand against the candidate's profile
 * to pinpoint the highest-leverage skills to develop and strongest existing skills in demand.
 */
export function analyzeProfileSkillGaps(
  companies: GermanyCompanyHiringSummary[],
  profile: CandidateProfile,
): MarketSkillGapAnalysis {
  const totalCompanies = Math.max(1, companies.length);
  const skillCompanies = new Map<string, Set<string>>();
  const skillRoles = new Map<string, number>();

  let englishFitCompanies = 0;
  let germanGapCompanies = 0;
  let germanGapRoles = 0;

  for (const comp of companies) {
    const langGap = isLanguageGapForProfile(comp.languageRequired, profile.germanLevel);
    if (langGap) {
      germanGapCompanies += 1;
      germanGapRoles += comp.germanRequiredCount || comp.totalRoles;
    } else {
      englishFitCompanies += 1;
    }

    const compSeenSkills = new Set<string>();
    for (const role of comp.roles) {
      for (const tech of role.techStack) {
        compSeenSkills.add(tech);
        skillRoles.set(tech, (skillRoles.get(tech) ?? 0) + 1);
      }
    }
    // Fallback if a company only had topTechStack populated
    if (compSeenSkills.size === 0) {
      for (const tech of comp.topTechStack) {
        compSeenSkills.add(tech);
        skillRoles.set(tech, (skillRoles.get(tech) ?? 0) + 1);
      }
    }
    for (const tech of compSeenSkills) {
      if (!skillCompanies.has(tech)) skillCompanies.set(tech, new Set());
      skillCompanies.get(tech)!.add(comp.company);
    }
  }

  const skillsToDevelop: MarketSkillDemand[] = [];
  const strongAdvantageSkills: MarketSkillDemand[] = [];

  for (const [skill, compSet] of skillCompanies.entries()) {
    const entry: MarketSkillDemand = {
      skill,
      companiesCount: compSet.size,
      rolesCount: skillRoles.get(skill) ?? 0,
      sharePercent: Math.round((compSet.size / totalCompanies) * 100),
      category: 'Tech Stack',
    };
    if (isSkillCoveredByProfile(skill, profile)) {
      strongAdvantageSkills.push(entry);
    } else {
      skillsToDevelop.push(entry);
    }
  }

  if (germanGapCompanies > 0) {
    skillsToDevelop.push({
      skill: 'German B2+',
      companiesCount: germanGapCompanies,
      rolesCount: germanGapRoles,
      sharePercent: Math.round((germanGapCompanies / totalCompanies) * 100),
      category: 'Language',
    });
  }

  skillsToDevelop.sort((a, b) => b.rolesCount - a.rolesCount || b.companiesCount - a.companiesCount);
  strongAdvantageSkills.sort((a, b) => b.rolesCount - a.rolesCount || b.companiesCount - a.companiesCount);

  return {
    skillsToDevelop: skillsToDevelop.slice(0, 8),
    strongAdvantageSkills: strongAdvantageSkills.slice(0, 10),
    englishFitCompanies,
    germanGapCompanies,
  };
}
