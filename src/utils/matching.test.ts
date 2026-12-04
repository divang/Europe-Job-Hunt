import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatSalaryEur,
  jobMatchesAlertCriteria,
  scoreAndSortJobs,
  scoreJobForProfile,
} from './matching';
import { AlertCriteria, CandidateProfile, JobListing } from '../types';

const baseProfile: CandidateProfile = {
  fullName: 'Elena Richter',
  headline: 'Senior Full-Stack Engineer',
  email: 'elena@example.com',
  phone: '+49 170 0000000',
  currentLocation: 'Bengaluru / Relocating to Germany',
  targetRoles: ['Senior Full-Stack Engineer', 'Backend Engineer'],
  skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'AWS', 'Docker'],
  yearsExperience: 6,
  germanLevel: 'B1',
  needsVisaSponsorship: true,
  targetCities: ['Berlin', 'Munich', 'Hamburg'],
  minSalaryEur: 75000,
  preferredWorkModes: ['Hybrid', 'Remote'],
  cultureWeights: {
    workLifeBalance: 5,
    englishCulture: 5,
    flatHierarchy: 4,
    remoteFlexibility: 4,
    engineeringExcellence: 5,
    visaRelocationSupport: 5,
  },
  masterResume: 'Master resume text',
  avatarUrl: '',
};

const strongJob: JobListing = {
  id: 'j1',
  title: 'Senior Full-Stack Engineer (TypeScript / Node.js)',
  company: 'N26',
  location: 'Berlin, Germany',
  country: 'Germany',
  workMode: 'Hybrid',
  salaryMinEur: 80000,
  salaryMaxEur: 95000,
  visaSponsorship: true,
  germanRequired: 'None (English Only)',
  portalId: 'arbeitnow',
  portalName: 'Arbeitnow',
  sourceUrl: 'https://www.arbeitnow.com/jobs/n26',
  postedAt: '2026-11-30T10:00:00Z',
  discoveredAt: '2026-12-01T08:00:00Z',
  skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'AWS'],
  description: 'Build European digital banking systems in Berlin.',
  culture: {
    workLifeBalance: 88,
    englishCulture: 96,
    flatHierarchy: 84,
    remoteFlexibility: 86,
    engineeringExcellence: 91,
    visaRelocationSupport: 95,
    highlights: ['Relocation package', '30 days vacation'],
    companySize: '1,500+',
    glassdoorRating: 4.3,
  },
};

const weakJob: JobListing = {
  ...strongJob,
  id: 'j2',
  title: 'SAP ABAP Consultant',
  company: 'Legacy GmbH',
  location: 'Dresden, Germany',
  workMode: 'On-site',
  salaryMinEur: 55000,
  salaryMaxEur: 62000,
  visaSponsorship: false,
  germanRequired: 'C1',
  skills: ['ABAP', 'SAP HANA', 'Fiori'],
  culture: {
    workLifeBalance: 65,
    englishCulture: 40,
    flatHierarchy: 45,
    remoteFlexibility: 30,
    engineeringExcellence: 60,
    visaRelocationSupport: 25,
    highlights: ['Traditional structure'],
    companySize: '500',
    glassdoorRating: 3.4,
  },
};

test('scoreJobForProfile prioritizes strong skill, visa, and culture match', () => {
  const strong = scoreJobForProfile(strongJob, baseProfile);
  const weak = scoreJobForProfile(weakJob, baseProfile);

  assert.ok(strong.overallScore >= 85, `Expected strong >= 85, got ${strong.overallScore}`);
  assert.ok(weak.overallScore < 55, `Expected weak < 55, got ${weak.overallScore}`);
  assert.equal(strong.matchedSkills.length, 5);
  assert.equal(strong.missingSkills.length, 0);
  assert.ok(weak.reasons.some((r) => r.includes('visa')));
});

test('scoreAndSortJobs ranks higher priority listings first', () => {
  const sorted = scoreAndSortJobs([weakJob, strongJob], baseProfile);
  assert.equal(sorted[0].id, 'j1');
  assert.equal(sorted[1].id, 'j2');
});

test('jobMatchesAlertCriteria enforces score, visa, and keyword rules', () => {
  const [scoredStrong, scoredWeak] = scoreAndSortJobs([strongJob, weakJob], baseProfile);
  const criteria: AlertCriteria = {
    enabled: true,
    minOverallScore: 80,
    requireVisaSponsorship: true,
    englishOnlyOk: true,
    keywords: ['TypeScript'],
    preferredCities: ['Berlin', 'Munich'],
  };

  assert.equal(jobMatchesAlertCriteria(scoredStrong, criteria).matched, true);
  assert.equal(jobMatchesAlertCriteria(scoredWeak, criteria).matched, false);
});

test('formatSalaryEur formats range cleanly', () => {
  assert.equal(formatSalaryEur(80000, 95000), '€80k–€95k');
  assert.equal(formatSalaryEur(undefined, undefined), 'Competitive (EUR)');
});

test('scoreJobForProfile matches backend/distributed skill aliases like Kafka and Spark', () => {
  const architectProfile: CandidateProfile = {
    ...baseProfile,
    targetRoles: ['Principal Software Engineer', 'Distributed Systems Architect'],
    skills: ['Java', 'Apache Kafka', 'Apache Spark', 'Kubernetes', 'Azure SQL', 'RAG'],
  };
  const distributedJob: JobListing = {
    ...strongJob,
    id: 'j-dist',
    title: 'Principal Distributed Systems Engineer',
    skills: ['Java', 'Kafka', 'Spark', 'K8s', 'Azure', 'GenAI'],
  };
  const result = scoreJobForProfile(distributedJob, architectProfile);
  assert.equal(result.matchedSkills.length, 6);
  assert.ok(result.overallScore >= 88);
});

test('scoreJobForProfile heavily penalizes restricted-local visaAudit when candidate needs sponsorship', () => {
  const restrictedJob: JobListing = {
    ...strongJob,
    id: 'j-restricted',
    visaSponsorship: false,
    visaAudit: {
      status: 'restricted-local',
      evidenceQuotes: [],
      restrictionQuotes: ['This is a remote opportunity and we would be interested in applications from the UK, Ireland, Spain and Germany.'],
      matchedSignals: ['Local Residency Condition'],
      scannedAt: '2026-12-01T12:00:00Z',
      scannedCharCount: 4800,
    },
  };
  const verifiedJob: JobListing = {
    ...strongJob,
    id: 'j-verified',
    visaSponsorship: true,
    visaAudit: {
      status: 'verified-sponsored',
      evidenceQuotes: ['A relocation package with visa support for those who need it.'],
      restrictionQuotes: [],
      matchedSignals: ['Visa Sponsorship', 'Relocation Package / Support'],
      scannedAt: '2026-12-01T12:00:00Z',
      scannedCharCount: 5200,
    },
  };

  const restrictedScore = scoreJobForProfile(restrictedJob, baseProfile);
  const verifiedScore = scoreJobForProfile(verifiedJob, baseProfile);
  assert.ok(verifiedScore.relocationFitScore > restrictedScore.relocationFitScore + 40);
  assert.ok(restrictedScore.reasons.some((r) => r.toLowerCase().includes('local residency')));
});

