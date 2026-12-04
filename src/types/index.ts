export type WorkMode = 'Remote' | 'Hybrid' | 'On-site';

export type GermanLevel = 'None (English Only)' | 'A2' | 'B1' | 'B2' | 'C1' | 'Native';

export type PortalStrategy = 'live-api' | 'html-jsonld' | 'ai-search-grounding';

export type JobUrlType = 'direct-posting' | 'portal-search';

export type ApplicationStage =
  | 'Saved'
  | 'Applied'
  | 'Screening'
  | 'Technical Interview'
  | 'Final Round'
  | 'Offer'
  | 'Rejected';

export type CultureDimension =
  | 'workLifeBalance'
  | 'englishCulture'
  | 'flatHierarchy'
  | 'remoteFlexibility'
  | 'engineeringExcellence'
  | 'visaRelocationSupport';

export interface PortalSource {
  id: string;
  name: string;
  domain: string;
  urlPattern: string;
  region: string;
  strategy: PortalStrategy;
  enabled: boolean;
  scanIntervalMinutes: number;
  lastScannedAt: string | null;
  lastJobsFound: number;
  status: 'ready' | 'scanning' | 'synced' | 'error';
  lastError?: string;
}

export interface CultureSignals {
  workLifeBalance: number; // 0-100
  englishCulture: number; // 0-100
  flatHierarchy: number; // 0-100
  remoteFlexibility: number; // 0-100
  engineeringExcellence: number; // 0-100
  visaRelocationSupport: number; // 0-100
  highlights: string[];
  companySize: string;
  glassdoorRating: number;
}

export type VisaAuditStatus = 'verified-sponsored' | 'restricted-local' | 'not-mentioned';

export interface VisaAuditResult {
  status: VisaAuditStatus;
  evidenceQuotes: string[];
  restrictionQuotes: string[];
  matchedSignals: string[];
  scannedAt: string;
  scannedCharCount: number;
}

export interface JobListing {
  id: string;
  title: string;
  company: string;
  location: string;
  country: string;
  workMode: WorkMode;
  salaryMinEur?: number;
  salaryMaxEur?: number;
  visaSponsorship: boolean;
  visaAudit?: VisaAuditResult;
  germanRequired: GermanLevel;
  portalId: string;
  portalName: string;
  sourceUrl: string;
  applyUrl?: string;
  companyCareersUrl?: string;
  urlType?: JobUrlType;
  postedAt: string;
  discoveredAt: string;
  skills: string[];
  description: string;
  culture: CultureSignals;
  isLiveScraped?: boolean;
}

export interface JobMatchBreakdown {
  overallScore: number; // 0-100
  profileScore: number; // 0-100
  cultureScore: number; // 0-100
  relocationFitScore: number; // 0-100
  matchedSkills: string[];
  missingSkills: string[];
  reasons: string[];
}

export interface ScoredJob extends JobListing {
  match: JobMatchBreakdown;
}

export interface CandidateProfile {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  currentLocation: string;
  targetRoles: string[];
  skills: string[];
  yearsExperience: number;
  germanLevel: GermanLevel;
  needsVisaSponsorship: boolean;
  targetCities: string[];
  minSalaryEur: number;
  preferredWorkModes: WorkMode[];
  cultureWeights: Record<CultureDimension, number>; // 1-5 importance
  masterResume: string;
  avatarUrl: string;
  linkedinUrl?: string;
  resumePdfUrl?: string;
}

export interface AlertCriteria {
  enabled: boolean;
  minOverallScore: number;
  requireVisaSponsorship: boolean;
  englishOnlyOk: boolean;
  keywords: string[];
  preferredCities: string[];
}

export interface TailoredDocuments {
  jobId: string;
  language: 'EN' | 'DE';
  tone: 'German Formal' | 'Modern Tech' | 'Executive Concise';
  tailoredSummary: string;
  tailoredResume: string;
  coverLetter: string;
  atsKeywordsAdded: string[];
  keyChanges: string[];
  estimatedAtsScore: number;
  generatedAt: string;
}

export interface InterviewRound {
  id: string;
  date: string;
  type: 'HR Screen' | 'Hiring Manager' | 'Technical Challenge' | 'System Design' | 'Culture Fit' | 'Final Executive';
  interviewer: string;
  outcome: 'Scheduled' | 'Passed' | 'Pending Feedback' | 'Declined';
  notes: string;
}

export interface ApplicationRecord {
  id: string;
  jobId: string;
  jobTitle: string;
  company: string;
  location: string;
  portalName: string;
  sourceUrl: string;
  applyUrl?: string;
  companyCareersUrl?: string;
  urlType?: JobUrlType;
  stage: ApplicationStage;
  appliedAt: string;
  updatedAt: string;
  matchScore: number;
  cultureScore: number;
  salaryRange: string;
  quickApplied: boolean;
  submissionConfirmed?: boolean;
  confirmedAt?: string;
  confirmationRef?: string;
  appliedViaUrl?: string;
  tailoredDocs?: TailoredDocuments;
  interviews: InterviewRound[];
  notes: string;
  nextFollowUpDate?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  type: 'Interview' | 'Follow-up' | 'Deadline' | 'Prep';
  startIso: string;
  endIso: string;
  company: string;
  locationOrLink: string;
  applicationId?: string;
  notes: string;
  syncedToExternal?: boolean;
}

export interface JobNotification {
  id: string;
  jobId: string;
  title: string;
  company: string;
  location: string;
  portalName: string;
  matchScore: number;
  cultureScore: number;
  visaSponsorship: boolean;
  createdAt: string;
  read: boolean;
  reason: string;
}

export interface ScanResultSummary {
  scannedPortals: number;
  newJobsCount: number;
  liveScrapedCount: number;
  notificationsTriggered: number;
  completedAt: string;
  portalReports: Array<{
    portalId: string;
    portalName: string;
    found: number;
    method: string;
    note?: string;
  }>;
}

export interface AppStatePayload {
  profile: CandidateProfile;
  alertCriteria: AlertCriteria;
  portals: PortalSource[];
  jobs: JobListing[];
  applications: ApplicationRecord[];
  events: CalendarEvent[];
  notifications: JobNotification[];
}

export type SeniorityTier =
  | 'Software Engineer'
  | 'Senior SE'
  | 'Staff / Lead'
  | 'Principal / Distinguished'
  | 'Architect';

export type CompanyStage = 'Startup / Scaleup' | 'Enterprise / Tech';

export type LanguageRequirement =
  | 'English Only'
  | 'German B1 (Helpful)'
  | 'German B2'
  | 'German C1 / Fluent';

export interface GermanyRoleSample {
  title: string;
  tier: SeniorityTier;
  location: string;
  city: string;
  country: string;
  applyUrl: string;
  visaStatus: VisaAuditStatus;
  source: string;
  postedAt: string | null;
  ageDays: number | null;
  languageRequired: LanguageRequirement;
  languageEvidence?: string;
  restrictionQuotes?: string[];
  visaEvidence?: string[];
  deepScannedAt?: string;
  techStack: string[];
  primaryDomain: string;
}

export interface GermanyCompanyHiringSummary {
  company: string;
  companyStage: CompanyStage;
  primaryDomain: string;
  languageRequired: LanguageRequirement;
  englishFriendlyCount: number;
  germanRequiredCount: number;
  topTechStack: string[];
  careersUrl: string;
  sourceBoard: string;
  cities: string[];
  country: string;
  totalRoles: number;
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

export interface GermanyMarketSnapshot {
  refreshedAt: string;
  sourcesScanned: number;
  totalCompanies: number;
  startupCompaniesCount: number;
  englishFriendlyCompaniesCount: number;
  totalSeniorRoles: number;
  visaVerifiedCompanies: number;
  tierSummary: Array<{
    tier: SeniorityTier;
    companiesCount: number;
    rolesCount: number;
  }>;
  cityBreakdown: Array<{
    city: string;
    country: string;
    companiesCount: number;
    startupCount: number;
    rolesCount: number;
  }>;
  companies: GermanyCompanyHiringSummary[];
}

export interface LinkedInDiscoveredCompany {
  company: string;
  atsType:
    | 'greenhouse'
    | 'ashby'
    | 'lever'
    | 'personio'
    | 'smartrecruiters'
    | 'recruitee'
    | 'workable'
    | 'linkedin-direct'
    | 'careers-page';
  atsLabel: string;
  careersUrl: string;
  atsBoardUrl?: string;
  linkedinJobsSeen: number;
  germanyEngineeringRolesFound: number;
  sampleLocation: string;
  sampleTitle: string;
  visaVerifiedCount: number;
  englishFriendlyCount: number;
}

export interface LinkedInDiscoveryResult {
  scannedAt: string;
  inputUrl: string;
  effectiveKeywords: string;
  effectiveLocation: string;
  normalizedFromCountryKeyword: boolean;
  linkedinPagesScanned: number;
  linkedinJobsScanned: number;
  companiesDiscovered: number;
  atsBoardsResolved: number;
  directCareerPagesResolved: number;
  openingsExtracted: number;
  discoveredCompanies: LinkedInDiscoveredCompany[];
  snapshot: GermanyMarketSnapshot;
}

export interface PromptVersionSpec {
  version: string;
  label: string;
  status: 'active' | 'canary' | 'archived';
  createdAt: string;
  changelog: string;
  systemInstruction: string;
}

export interface AgentOpsConfig {
  primaryModel: string;
  fallbackModel: string;
  judgeModel: string;
  activePromptVersion: string;
  canaryPromptVersion: string;
  canaryTrafficPercent: number;
  minFitScoreToDraft: number;
  blockHardVisaOrLanguageGaps: boolean;
  enableQualityGate: boolean;
  minJudgeGroundedScore: number;
  maxRetries: number;
  maxRunsPerMinute: number;
  sessionTokenBudget: number;
  updatedAt: string;
}

export interface AgentOpsConfigSnapshot {
  id: string;
  savedAt: string;
  reason: string;
  config: AgentOpsConfig;
}

export type AgentOpsRouteDecision =
  | 'SKIP_BLOCKED'
  | 'SKIP_LOW_FIT'
  | 'LLM_DRAFT_FAST'
  | 'LLM_DRAFT_PRIMARY';

export type AgentOpsFinalStatus =
  | 'SKIPPED_PRE_LLM'
  | 'READY_TO_APPLY'
  | 'BLOCKED_BY_QUALITY_GATE'
  | 'RATE_LIMITED'
  | 'BUDGET_EXCEEDED'
  | 'ERROR';

export interface DeterministicCheckResult {
  passed: boolean;
  failures: string[];
}

export interface JudgeEvalResult {
  verdict: 'PASS' | 'FAIL';
  groundedScore: number;
  relevanceScore: number;
  toneScore: number;
  fabricatedClaims: string[];
  reason: string;
}

export interface AgentOpsSpan {
  name: string;
  stage: 'config' | 'router' | 'gateway' | 'judge' | 'commit';
  status: 'ok' | 'skipped' | 'fallback' | 'error';
  latencyMs: number;
  model?: string;
  tokens?: number;
  detail: string;
}

export interface AgentOpsTraceRecord {
  id: string;
  timestamp: string;
  jobId: string;
  jobTitle: string;
  company: string;
  location: string;
  matchScore: number;
  route: AgentOpsRouteDecision;
  routeReason: string;
  promptVersion: string;
  promptLane: 'active' | 'canary';
  requestedModel: string | null;
  actualModelUsed: string | null;
  fallbackTriggered: boolean;
  fallbackReason?: string;
  deterministicCheck?: DeterministicCheckResult;
  judgeEval?: JudgeEvalResult | null;
  qualityGateVerdict: 'PASS' | 'FAIL' | 'SKIPPED';
  qualityGateSummary: string;
  finalStatus: AgentOpsFinalStatus;
  totalLatencyMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  estimatedSavedTokens: number;
  spans: AgentOpsSpan[];
  tailoredDocs?: TailoredDocuments;
  errorMessage?: string;
}

export interface AgentOpsMetrics {
  totalRuns: number;
  draftedRuns: number;
  skippedRuns: number;
  blockedByGateRuns: number;
  errorRuns: number;
  fallbackTriggeredCount: number;
  fallbackRatePercent: number;
  qualityGatePassRatePercent: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  totalTokensUsed: number;
  totalCostUsd: number;
  estimatedTokensSaved: number;
  estimatedCostSavedUsd: number;
  budgetUsedPercent: number;
  promptVersionStats: Array<{
    version: string;
    runs: number;
    passRatePercent: number;
    avgLatencyMs: number;
    avgTokens: number;
    avgGroundedScore: number | null;
  }>;
}

export interface AgentOpsStatePayload {
  config: AgentOpsConfig;
  promptVersions: PromptVersionSpec[];
  configHistory: AgentOpsConfigSnapshot[];
  traces: AgentOpsTraceRecord[];
  metrics: AgentOpsMetrics;
}

export type AgentOpsNodeId = 'load' | 'router' | 'gateway' | 'judge' | 'skip' | 'commit';

export interface AgentOpsLiveLogItem {
  id: string;
  nodeId: AgentOpsNodeId;
  nodeLabel: string;
  jobId?: string;
  company?: string;
  status: 'running' | 'ok' | 'fallback' | 'skipped' | 'error';
  latencyMs: number;
  tokens: number;
  savedTokens?: number;
  model?: string;
  detail: string;
  timestamp: string;
}

export type AgentOpsStreamEvent =
  | {
      type: 'batch_start';
      batchId: string;
      totalJobs: number;
      jobs: Array<{ id: string; company: string; title: string; matchScore: number }>;
      startedAt: string;
    }
  | {
      type: 'node_start';
      nodeId: AgentOpsNodeId;
      nodeLabel: string;
      jobId?: string;
      company?: string;
      model?: string;
      detail: string;
      timestamp: string;
    }
  | {
      type: 'node_done';
      nodeId: AgentOpsNodeId;
      nodeLabel: string;
      jobId?: string;
      company?: string;
      status: 'ok' | 'fallback' | 'skipped' | 'error';
      latencyMs: number;
      tokens: number;
      savedTokens?: number;
      model?: string;
      detail: string;
      timestamp: string;
    }
  | {
      type: 'trace_done';
      trace: AgentOpsTraceRecord;
      state: AgentOpsStatePayload;
    }
  | {
      type: 'batch_done';
      batchId: string;
      totalLatencyMs: number;
      totalTokens: number;
      totalSavedTokens: number;
      newTraces: AgentOpsTraceRecord[];
      state: AgentOpsStatePayload;
    }
  | {
      type: 'error';
      message: string;
    };


