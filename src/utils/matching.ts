import type {
  AlertCriteria,
  CandidateProfile,
  CultureDimension,
  GermanLevel,
  JobListing,
  JobMatchBreakdown,
  ScoredJob,
} from '../types/index.ts';

const GERMAN_RANK: Record<GermanLevel, number> = {
  'None (English Only)': 0,
  A2: 1,
  B1: 2,
  B2: 3,
  C1: 4,
  Native: 5,
};

const CULTURE_DIMENSIONS: CultureDimension[] = [
  'workLifeBalance',
  'englishCulture',
  'flatHierarchy',
  'remoteFlexibility',
  'engineeringExcellence',
  'visaRelocationSupport',
];

function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9+#.]/g, '');
}

const SKILL_ALIASES: Record<string, string[]> = {
  kafka: ['apachekafka', 'kafkastreams'],
  apachekafka: ['kafka', 'kafkastreams'],
  spark: ['apachespark', 'pyspark'],
  apachespark: ['spark', 'pyspark'],
  spring: ['springboot', 'springwebflux', 'spring5', 'reactivecore'],
  springboot: ['spring', 'springwebflux'],
  azure: ['azuresql', 'azuresynapse', 'azuredatabricks'],
  azuresql: ['azure', 'sqlserver'],
  sqlserver: ['azuresql', 'tds', 'jdbc'],
  rag: ['genai', 'graphrag', 'vectorsearch', 'llm', 'llms'],
  genai: ['rag', 'graphrag', 'aiagents', 'llm', 'llms'],
  kubernetes: ['k8s', 'kubernetescrd'],
  k8s: ['kubernetes'],
};

function profileHasSkill(userSkillsNorm: Set<string>, jobSkill: string): boolean {
  const norm = normalizeToken(jobSkill);
  if (!norm) return false;
  if (userSkillsNorm.has(norm)) return true;
  const aliases = SKILL_ALIASES[norm] ?? [];
  if (aliases.some((alias) => userSkillsNorm.has(alias))) return true;
  for (const userTok of userSkillsNorm) {
    const userAliases = SKILL_ALIASES[userTok] ?? [];
    if (userAliases.includes(norm)) return true;
  }
  return false;
}

/**
 * Pure deterministic matching engine for European & German job listings.
 * Computes transparent skill/role fit, company culture alignment, and relocation/visa/language readiness.
 */
export function scoreJobForProfile(job: JobListing, profile: CandidateProfile): JobMatchBreakdown {
  const userSkillMap = new Set(profile.skills.map(normalizeToken).filter(Boolean));
  const jobSkills = job.skills.filter((s) => s.trim().length > 0);

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const skill of jobSkills) {
    if (profileHasSkill(userSkillMap, skill)) {
      matchedSkills.push(skill);
    } else {
      missingSkills.push(skill);
    }
  }

  // 1. Skill & Role Match (0-100)
  const skillRatio = jobSkills.length > 0 ? matchedSkills.length / jobSkills.length : 0.65;
  const titleLower = job.title.toLowerCase();
  const roleHit = profile.targetRoles.some((role) => {
    const tokens = role.toLowerCase().split(/\s+/).filter((t) => t.length > 2);
    return tokens.some((tok) => titleLower.includes(tok));
  });

  const salaryMatches =
    !job.salaryMaxEur || profile.minSalaryEur <= 0
      ? 1
      : job.salaryMaxEur >= profile.minSalaryEur
        ? 1
        : Math.max(0.4, job.salaryMaxEur / profile.minSalaryEur);

  const profileScore = Math.round(
    Math.min(100, Math.max(15, skillRatio * 68 + (roleHit ? 20 : 6) + salaryMatches * 12)),
  );

  // 2. Company Culture Alignment (weighted average across user's 1-5 priorities)
  let weightedSum = 0;
  let totalWeight = 0;
  for (const dim of CULTURE_DIMENSIONS) {
    const weight = Math.max(1, Math.min(5, profile.cultureWeights[dim] ?? 3));
    const signal = Math.max(0, Math.min(100, job.culture[dim] ?? 70));
    weightedSum += signal * weight;
    totalWeight += weight;
  }
  const cultureScore = totalWeight > 0 ? Math.round(weightedSum / totalWeight) : 75;

  // 3. Relocation, Visa, German Level & Location Fit (0-100)
  let relocationFitScore = 100;
  const reasons: string[] = [];

  if (profile.needsVisaSponsorship) {
    const auditStatus = job.visaAudit?.status;
    if (auditStatus === 'restricted-local') {
      relocationFitScore -= 58;
      reasons.push('Local residency / no-visa condition found in job page');
    } else if (auditStatus === 'verified-sponsored' || (!auditStatus && job.visaSponsorship)) {
      reasons.push('Visa sponsorship / relocation confirmed in job text');
    } else {
      relocationFitScore -= 24;
      reasons.push('No explicit visa sponsorship mentioned in job text');
    }
  }

  const userGerman = GERMAN_RANK[profile.germanLevel] ?? 0;
  const reqGerman = GERMAN_RANK[job.germanRequired] ?? 0;
  if (reqGerman > userGerman) {
    const gap = reqGerman - userGerman;
    relocationFitScore -= Math.min(40, gap * 16);
    reasons.push(`Requires German ${job.germanRequired} (profile: ${profile.germanLevel})`);
  } else if (job.germanRequired === 'None (English Only)') {
    reasons.push('English-first workplace');
  } else {
    reasons.push(`Meets German ${job.germanRequired} requirement`);
  }

  const cityMatch = profile.targetCities.some((city) =>
    job.location.toLowerCase().includes(city.toLowerCase()),
  );
  const workModeMatch = profile.preferredWorkModes.includes(job.workMode);
  if (cityMatch) {
    reasons.push(`Located in target city (${job.location})`);
  } else if (job.workMode === 'Remote' && profile.preferredWorkModes.includes('Remote')) {
    reasons.push('Remote EU compatible');
  } else {
    relocationFitScore -= 12;
  }

  if (!workModeMatch) {
    relocationFitScore -= 10;
  }

  relocationFitScore = Math.max(10, Math.min(100, relocationFitScore));

  // Combined priority score: 45% profile + 30% culture + 25% relocation/visa/language
  const overallScore = Math.round(
    profileScore * 0.45 + cultureScore * 0.3 + relocationFitScore * 0.25,
  );

  if (matchedSkills.length > 0) {
    reasons.unshift(`${matchedSkills.length}/${jobSkills.length || 1} core skills matched`);
  }
  if (cultureScore >= 85) {
    reasons.push(`Strong culture alignment (${cultureScore}%)`);
  }

  return {
    overallScore,
    profileScore,
    cultureScore,
    relocationFitScore,
    matchedSkills,
    missingSkills,
    reasons: reasons.slice(0, 4),
  };
}

export function scoreAndSortJobs(jobs: JobListing[], profile: CandidateProfile): ScoredJob[] {
  return jobs
    .map((job) => ({
      ...job,
      match: scoreJobForProfile(job, profile),
    }))
    .sort((a, b) => {
      if (b.match.overallScore !== a.match.overallScore) {
        return b.match.overallScore - a.match.overallScore;
      }
      return b.match.cultureScore - a.match.cultureScore;
    });
}

export function jobMatchesAlertCriteria(
  scoredJob: ScoredJob,
  criteria: AlertCriteria,
): { matched: boolean; reason: string } {
  if (!criteria.enabled) {
    return { matched: false, reason: 'Alerts paused' };
  }

  if (scoredJob.match.overallScore < criteria.minOverallScore) {
    return { matched: false, reason: 'Below match threshold' };
  }

  if (criteria.requireVisaSponsorship && !scoredJob.visaSponsorship) {
    return { matched: false, reason: 'Visa sponsorship required' };
  }

  if (criteria.englishOnlyOk && scoredJob.germanRequired !== 'None (English Only)' && scoredJob.germanRequired !== 'A2' && scoredJob.germanRequired !== 'B1') {
    return { matched: false, reason: 'Requires advanced German' };
  }

  const haystack = `${scoredJob.title} ${scoredJob.description} ${scoredJob.skills.join(' ')}`.toLowerCase();
  const activeKeywords = criteria.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean);
  if (activeKeywords.length > 0 && !activeKeywords.some((kw) => haystack.includes(kw))) {
    return { matched: false, reason: 'Keyword filter not matched' };
  }

  const activeCities = criteria.preferredCities.map((c) => c.trim().toLowerCase()).filter(Boolean);
  if (
    activeCities.length > 0 &&
    !activeCities.some((city) => scoredJob.location.toLowerCase().includes(city)) &&
    scoredJob.workMode !== 'Remote'
  ) {
    return { matched: false, reason: 'Outside preferred cities' };
  }

  const tags: string[] = [`${scoredJob.match.overallScore}% overall match`];
  if (scoredJob.visaSponsorship) tags.push('Visa Sponsored');
  if (scoredJob.match.cultureScore >= 85) tags.push(`${scoredJob.match.cultureScore}% culture fit`);

  return {
    matched: true,
    reason: tags.join(' · '),
  };
}

export function formatSalaryEur(min?: number, max?: number): string {
  if (!min && !max) return 'Competitive (EUR)';
  const fmt = (n: number) => `€${Math.round(n / 1000)}k`;
  if (min && max) return `${fmt(min)}–${fmt(max)}`;
  if (min) return `From ${fmt(min)}`;
  return `Up to ${fmt(max!)}`;
}
