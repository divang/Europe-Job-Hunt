import { ApplicationRecord, ApplicationStage, CandidateProfile, ScoredJob } from '../types';

export interface FunnelStep {
  stage: string;
  count: number;
  conversionPct: number;
}

export interface PortalRoiRow {
  portalName: string;
  jobsCount: number;
  avgMatchScore: number;
  applicationsCount: number;
  interviewsCount: number;
  visaRatioPct: number;
}

export interface WeeklyActivityPoint {
  weekLabel: string;
  applied: number;
  interviews: number;
}

export interface SkillGapItem {
  skill: string;
  demandCount: number;
  hasSkill: boolean;
}

export interface AnalyticsDashboardData {
  totalJobs: number;
  visaSponsoredJobs: number;
  totalApplications: number;
  activeInterviews: number;
  offersCount: number;
  interviewRatePct: number;
  avgMatchScore: number;
  avgCultureScore: number;
  funnel: FunnelStep[];
  portalRoi: PortalRoiRow[];
  weeklyVelocity: WeeklyActivityPoint[];
  topSkills: SkillGapItem[];
}

const STAGE_ORDER: ApplicationStage[] = [
  'Applied',
  'Screening',
  'Technical Interview',
  'Final Round',
  'Offer',
];

function stageRank(stage: ApplicationStage): number {
  const idx = STAGE_ORDER.indexOf(stage);
  return idx === -1 ? -1 : idx;
}

export function computeAnalytics(
  scoredJobs: ScoredJob[],
  applications: ApplicationRecord[],
  profile: CandidateProfile,
): AnalyticsDashboardData {
  const totalJobs = scoredJobs.length;
  const visaSponsoredJobs = scoredJobs.filter((j) => j.visaSponsorship).length;

  const submittedApps = applications.filter((a) => a.stage !== 'Saved');
  const totalApplications = submittedApps.length;

  const reachedInterview = submittedApps.filter(
    (a) =>
      a.stage === 'Screening' ||
      a.stage === 'Technical Interview' ||
      a.stage === 'Final Round' ||
      a.stage === 'Offer' ||
      a.interviews.length > 0,
  );
  const activeInterviews = applications.filter(
    (a) =>
      a.stage === 'Screening' ||
      a.stage === 'Technical Interview' ||
      a.stage === 'Final Round',
  ).length;
  const offersCount = applications.filter((a) => a.stage === 'Offer').length;

  const interviewRatePct =
    totalApplications > 0 ? Math.round((reachedInterview.length / totalApplications) * 100) : 0;

  const avgMatchScore =
    totalJobs > 0
      ? Math.round(scoredJobs.reduce((acc, j) => acc + j.match.overallScore, 0) / totalJobs)
      : 0;

  const avgCultureScore =
    totalJobs > 0
      ? Math.round(scoredJobs.reduce((acc, j) => acc + j.match.cultureScore, 0) / totalJobs)
      : 0;

  // Cumulative funnel: how many applications reached at least each stage
  const funnelCounts = STAGE_ORDER.map((stage, idx) => {
    const count = submittedApps.filter((app) => {
      if (app.stage === 'Rejected') {
        if (idx === 0) return true;
        if (idx === 1 && app.interviews.length >= 1) return true;
        if (idx === 2 && app.interviews.length >= 2) return true;
        return false;
      }
      return stageRank(app.stage) >= idx;
    }).length;
    return {
      stage,
      count,
      conversionPct: totalApplications > 0 ? Math.round((count / totalApplications) * 100) : 0,
    };
  });

  // Portal ROI breakdown
  const portalMap = new Map<
    string,
    { jobs: number; matchSum: number; visaCount: number; apps: number; interviews: number }
  >();
  for (const job of scoredJobs) {
    const entry = portalMap.get(job.portalName) ?? {
      jobs: 0,
      matchSum: 0,
      visaCount: 0,
      apps: 0,
      interviews: 0,
    };
    entry.jobs += 1;
    entry.matchSum += job.match.overallScore;
    if (job.visaSponsorship) entry.visaCount += 1;
    portalMap.set(job.portalName, entry);
  }
  for (const app of submittedApps) {
    const entry = portalMap.get(app.portalName) ?? {
      jobs: 0,
      matchSum: 0,
      visaCount: 0,
      apps: 0,
      interviews: 0,
    };
    entry.apps += 1;
    if (app.interviews.length > 0 || stageRank(app.stage) >= 1) {
      entry.interviews += 1;
    }
    portalMap.set(app.portalName, entry);
  }

  const portalRoi: PortalRoiRow[] = Array.from(portalMap.entries())
    .map(([portalName, d]) => ({
      portalName,
      jobsCount: d.jobs,
      avgMatchScore: d.jobs > 0 ? Math.round(d.matchSum / d.jobs) : 0,
      applicationsCount: d.apps,
      interviewsCount: d.interviews,
      visaRatioPct: d.jobs > 0 ? Math.round((d.visaCount / d.jobs) * 100) : 0,
    }))
    .sort((a, b) => b.avgMatchScore - a.avgMatchScore);

  // Weekly velocity over the last 4 weeks
  const now = new Date('2026-12-01T12:00:00Z').getTime();
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const weeklyVelocity: WeeklyActivityPoint[] = [3, 2, 1, 0].map((weeksAgo) => {
    const start = now - (weeksAgo + 1) * weekMs;
    const end = now - weeksAgo * weekMs;
    const applied = submittedApps.filter((a) => {
      const ts = new Date(a.appliedAt).getTime();
      return ts >= start && ts < end + (weeksAgo === 0 ? weekMs : 0);
    }).length;
    const interviews = applications.reduce((sum, a) => {
      const hits = a.interviews.filter((iv) => {
        const ts = new Date(iv.date).getTime();
        return ts >= start && ts < end + (weeksAgo === 0 ? weekMs : 0);
      }).length;
      return sum + hits;
    }, 0);
    const label = weeksAgo === 0 ? 'This Week' : `${weeksAgo}w ago`;
    return { weekLabel: label, applied, interviews };
  });

  // Top skills demand vs candidate profile
  const userSkillsNorm = new Set(profile.skills.map((s) => s.trim().toLowerCase()));
  const skillFreq = new Map<string, number>();
  for (const job of scoredJobs) {
    for (const sk of job.skills) {
      skillFreq.set(sk, (skillFreq.get(sk) ?? 0) + 1);
    }
  }
  const topSkills: SkillGapItem[] = Array.from(skillFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([skill, demandCount]) => ({
      skill,
      demandCount,
      hasSkill: userSkillsNorm.has(skill.trim().toLowerCase()),
    }));

  return {
    totalJobs,
    visaSponsoredJobs,
    totalApplications,
    activeInterviews,
    offersCount,
    interviewRatePct,
    avgMatchScore,
    avgCultureScore,
    funnel: funnelCounts,
    portalRoi,
    weeklyVelocity,
    topSkills,
  };
}
