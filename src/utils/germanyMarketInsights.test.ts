import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_STATE } from '../data/seedData';
import {
  analyzeProfileSkillGaps,
  extractLanguageAudit,
  extractLanguageRequirement,
  extractMajorTechStack,
  extractPrimaryDomain,
  getCompanyGapSummary,
  isLanguageGapForProfile,
  isSkillCoveredByProfile,
  scoreGermanyRoleForProfile,
} from './germanyMarketInsights';
import { aggregateGermanySeniorMarket, RawGermanySeniorOpening } from './germanySeniorMarket';
import { analyzeVisaAndRelocation } from './visaAudit';

test('extractLanguageRequirement accurately classifies English Only, B1, B2, and C1 German requirements', () => {
  assert.equal(
    extractLanguageRequirement('Senior Backend Engineer', 'English is our working language. No German required.'),
    'English Only',
  );
  assert.equal(
    extractLanguageRequirement('Software Engineer', 'Fluent English; German (B1) is a plus for daily life.'),
    'German B1 (Helpful)',
  );
  assert.equal(
    extractLanguageRequirement('Senior Software Engineer', 'We expect German (B2) and good English communication skills.'),
    'German B2',
  );
  assert.equal(
    extractLanguageRequirement('Software Architect', 'Verhandlungssicheres Deutsch (C1) und sehr gutes Englisch.'),
    'German C1 / Fluent',
  );
  assert.equal(
    extractLanguageRequirement(
      'Senior Softwareentwickler',
      'Deine Aufgaben: Entwicklung von Backend-Systemen. Was du mitbringst: Berufserfahrung. Wir bieten unbefristet Vollzeit.',
    ),
    'German B2',
  );
});

test('extractMajorTechStack extracts canonical engineering stack ordered by relevance', () => {
  const stack = extractMajorTechStack(
    'Senior TypeScript & Go Engineer',
    'You will build microservices in Go and TypeScript using PostgreSQL, Kafka, Kubernetes, Terraform, and AWS.',
  );
  assert.ok(stack.includes('TypeScript'));
  assert.ok(stack.includes('Go'));
  assert.ok(stack.includes('PostgreSQL'));
  assert.ok(stack.includes('Kafka'));
  assert.ok(stack.includes('Kubernetes'));
  assert.ok(stack.includes('Terraform'));
  assert.ok(stack.includes('AWS'));
});

test('extractPrimaryDomain classifies known German companies and JD domains cleanly', () => {
  assert.equal(extractPrimaryDomain('Helsing', 'Software Engineer', ''), 'AI / Defense & Aerospace');
  assert.equal(extractPrimaryDomain('Upvest', 'Backend Engineer', ''), 'FinTech & Banking');
  assert.equal(extractPrimaryDomain('Enpal', 'Senior Software Engineer', ''), 'Climate & Energy Tech');
  assert.equal(extractPrimaryDomain('Black Forest Labs', 'Research Engineer', ''), 'AI & Generative ML');
  assert.equal(
    extractPrimaryDomain('Acme GmbH', 'AI Engineer', 'Build generative AI and LLM inference pipelines'),
    'AI & Generative ML',
  );
});

test('isSkillCoveredByProfile and isLanguageGapForProfile accurately identify candidate gaps vs strengths', () => {
  const profile = INITIAL_STATE.profile;
  // Already in default sample profile / resume
  assert.equal(isSkillCoveredByProfile('Java', profile), true);
  assert.equal(isSkillCoveredByProfile('Kafka', profile), true);
  assert.equal(isSkillCoveredByProfile('Kubernetes', profile), true);
  assert.equal(isSkillCoveredByProfile('LLM / GenAI', profile), true);
  assert.equal(isSkillCoveredByProfile('Go', profile), true);

  // Genuine skills to develop (not in sample resume)
  assert.equal(isSkillCoveredByProfile('TypeScript', profile), false);
  assert.equal(isSkillCoveredByProfile('PostgreSQL', profile), false);
  assert.equal(isSkillCoveredByProfile('Terraform', profile), false);
  assert.equal(isSkillCoveredByProfile('React', profile), false);

  // Guard against false substring matches (e.g. "Go" inside "MongoDB", "Java" inside "JavaScript")
  const minimalProfile = {
    ...profile,
    skills: ['MongoDB', 'JavaScript'],
    masterResume: 'Built MongoDB and JavaScript web portals and ready to go live.',
  };
  assert.equal(isSkillCoveredByProfile('Go', minimalProfile), false);
  assert.equal(isSkillCoveredByProfile('Java', minimalProfile), false);

  // Language gap check (default profile is None (English Only))
  assert.equal(isLanguageGapForProfile('English Only', profile.germanLevel), false);
  assert.equal(isLanguageGapForProfile('German B1 (Helpful)', profile.germanLevel), false);
  assert.equal(isLanguageGapForProfile('German B2', profile.germanLevel), true);
  assert.equal(isLanguageGapForProfile('German C1 / Fluent', profile.germanLevel), true);
});

test('scoreGermanyRoleForProfile produces distinct per-opening fitment scores across roles at the same company', () => {
  const profile = INITIAL_STATE.profile;

  const staffAgenticRole = scoreGermanyRoleForProfile(
    {
      title: 'Staff Platform Engineer, Agentic Engineering',
      tier: 'Staff / Lead',
      location: 'Berlin, Germany',
      city: 'Berlin',
      country: 'Germany',
      applyUrl: 'https://jobs.ashbyhq.com/n8n/1',
      visaStatus: 'verified-sponsored',
      source: 'Ashby ATS',
      postedAt: '2026-12-01T00:00:00.000Z',
      ageDays: 2,
      languageRequired: 'English Only',
      techStack: ['LLM / GenAI', 'Kubernetes'],
      primaryDomain: 'DevTools & B2B SaaS',
    },
    profile,
  );

  const frontendVueRole = scoreGermanyRoleForProfile(
    {
      title: 'Senior Product Engineer (TS/NodeJS/Vue)',
      tier: 'Senior SE',
      location: 'Berlin, Germany',
      city: 'Berlin',
      country: 'Germany',
      applyUrl: 'https://jobs.ashbyhq.com/n8n/2',
      visaStatus: 'verified-sponsored',
      source: 'Ashby ATS',
      postedAt: '2026-11-15T00:00:00.000Z',
      ageDays: 18,
      languageRequired: 'English Only',
      techStack: ['TypeScript', 'Vue.js', 'React', 'Node.js', 'OpenTelemetry'],
      primaryDomain: 'DevTools & B2B SaaS',
    },
    profile,
  );

  const germanRestrictedRole = scoreGermanyRoleForProfile(
    {
      title: 'Software Engineer (Frontend)',
      tier: 'Software Engineer',
      location: 'Munich, Germany',
      city: 'Munich',
      country: 'Germany',
      applyUrl: 'https://jobs.ashbyhq.com/n8n/3',
      visaStatus: 'restricted-local',
      source: 'Ashby ATS',
      postedAt: '2026-11-01T00:00:00.000Z',
      ageDays: 32,
      languageRequired: 'German B2',
      techStack: ['TypeScript', 'React'],
      primaryDomain: 'DevTools & B2B SaaS',
    },
    profile,
  );

  assert.equal(staffAgenticRole.fitPercent, 100);
  assert.deepEqual(staffAgenticRole.skillsToDevelop, []);
  assert.ok(frontendVueRole.fitPercent < staffAgenticRole.fitPercent - 20);
  assert.deepEqual(frontendVueRole.skillsToDevelop, ['TypeScript', 'Vue.js', 'React', 'Node.js']);
  assert.ok(germanRestrictedRole.fitPercent < 30);
  assert.equal(germanRestrictedRole.hasLanguageGap, true);
});

test('getCompanyGapSummary aggregates per-opening fit range and strong-fit role counts', () => {
  const openings: RawGermanySeniorOpening[] = [
    {
      company: 'n8n GmbH',
      companyStage: 'Startup / Scaleup',
      careersUrl: 'https://n8n.io/careers',
      sourceBoard: 'Ashby ATS',
      title: 'Staff Platform Engineer, Agentic Engineering',
      location: 'Berlin, Germany',
      applyUrl: 'https://jobs.ashbyhq.com/n8n/1',
      visaStatus: 'verified-sponsored',
      postedAt: '2026-12-01T10:00:00.000Z',
      languageRequired: 'English Only',
      techStack: ['LLM / GenAI', 'Kubernetes'],
      primaryDomain: 'DevTools & B2B SaaS',
    },
    {
      company: 'n8n GmbH',
      companyStage: 'Startup / Scaleup',
      careersUrl: 'https://n8n.io/careers',
      sourceBoard: 'Ashby ATS',
      title: 'Senior Product Engineer (TS/Vue)',
      location: 'Berlin, Germany',
      applyUrl: 'https://jobs.ashbyhq.com/n8n/2',
      visaStatus: 'verified-sponsored',
      postedAt: '2026-11-20T10:00:00.000Z',
      languageRequired: 'English Only',
      techStack: ['TypeScript', 'Vue.js', 'React'],
      primaryDomain: 'DevTools & B2B SaaS',
    },
  ];

  const snapshot = aggregateGermanySeniorMarket(openings, 1, '2026-12-03T12:00:00.000Z');
  const summary = getCompanyGapSummary(snapshot.companies[0], INITIAL_STATE.profile);
  assert.equal(summary.bestRoleFitPercent, 100);
  assert.equal(summary.minRoleFitPercent, 47);
  assert.equal(summary.strongFitRolesCount, 1);
  assert.equal(summary.fitPercent, 100);
});

test('analyzeProfileSkillGaps ranks top missing tech skills & German B2+ across live market', () => {
  const openings: RawGermanySeniorOpening[] = [
    {
      company: 'Upvest',
      companyStage: 'Startup / Scaleup',
      careersUrl: 'https://upvest.co/careers',
      sourceBoard: 'Ashby ATS',
      title: 'Senior Go & Terraform Engineer',
      location: 'Berlin, Germany',
      applyUrl: 'https://jobs.ashbyhq.com/upvest/1',
      visaStatus: 'verified-sponsored',
      postedAt: '2026-12-01T10:00:00.000Z',
      languageRequired: 'English Only',
      techStack: ['Go', 'PostgreSQL', 'Terraform', 'Kubernetes'],
      primaryDomain: 'FinTech & Banking',
    },
    {
      company: 'Enpal',
      companyStage: 'Startup / Scaleup',
      careersUrl: 'https://www.enpal.de/karriere',
      sourceBoard: 'Ashby ATS',
      title: 'Software Engineer (TypeScript)',
      location: 'Berlin, Germany',
      applyUrl: 'https://jobs.ashbyhq.com/enpal/2',
      visaStatus: 'not-mentioned',
      postedAt: '2026-12-02T10:00:00.000Z',
      languageRequired: 'German B2',
      techStack: ['TypeScript', 'PostgreSQL', 'AWS', 'Terraform'],
      primaryDomain: 'Climate & Energy Tech',
    },
  ];

  const snapshot = aggregateGermanySeniorMarket(openings, 2, '2026-12-03T12:00:00.000Z');
  const analysis = analyzeProfileSkillGaps(snapshot.companies, INITIAL_STATE.profile);

  assert.equal(analysis.englishFitCompanies, 1);
  assert.equal(analysis.germanGapCompanies, 1);

  const missingNames = analysis.skillsToDevelop.map((s) => s.skill);
  assert.ok(missingNames.includes('PostgreSQL'));
  assert.ok(missingNames.includes('Terraform'));
  assert.ok(missingNames.includes('TypeScript'));
  assert.ok(missingNames.includes('German B2+'));
  assert.equal(missingNames.includes('Go'), false);
  assert.equal(missingNames.includes('Kubernetes'), false);

  const postgresGap = analysis.skillsToDevelop.find((s) => s.skill === 'PostgreSQL');
  assert.equal(postgresGap?.companiesCount, 2);
  assert.equal(postgresGap?.sharePercent, 100);
});

test('Databricks #8917711002 regression: decodes Greenhouse HTML, flags German fluency + Munich/Berlin residency, and caps fitment <= 24%', () => {
  const databricksEntityEncodedHtml = `
    &lt;p&gt;As a Solutions Architect for Digital Natives &amp; Startups, you will architect Spark, Kafka, Python, and AWS lakehouse workloads.&lt;/p&gt;
    &lt;ul&gt;
      &lt;li&gt;The location for the role must be in the Munich or Berlin region (or within a commutable distance for a hybrid schedule).&lt;/li&gt;
      &lt;li&gt;Fluency in German and English is required as a minimum.&lt;/li&gt;
      &lt;li&gt;Hands-on experience with Apache Spark, Python, Java, Kubernetes, and AWS.&lt;/li&gt;
    &lt;/ul&gt;
  `;

  const langAudit = extractLanguageAudit(
    'Solutions Architect - Digital Natives and Startups',
    databricksEntityEncodedHtml,
  );
  assert.equal(langAudit.languageRequired, 'German C1 / Fluent');
  assert.ok(langAudit.evidenceQuote?.includes('Fluency in German and English is required'));

  const visaAudit = analyzeVisaAndRelocation(databricksEntityEncodedHtml);
  assert.equal(visaAudit.status, 'restricted-local');
  assert.ok(
    visaAudit.restrictionQuotes.some((q) =>
      q.includes('location for the role must be in the Munich or Berlin region'),
    ),
  );

  const stack = extractMajorTechStack(
    'Solutions Architect - Digital Natives and Startups',
    databricksEntityEncodedHtml,
  );
  assert.ok(stack.includes('Spark'));
  assert.ok(stack.includes('Python'));

  const fit = scoreGermanyRoleForProfile(
    {
      title: 'Solutions Architect - Digital Natives and Startups',
      tier: 'Architect',
      location: 'Berlin, Germany; Munich, Germany',
      city: 'Berlin',
      country: 'Germany',
      applyUrl: 'https://job-boards.greenhouse.io/databricks/jobs/8917711002',
      visaStatus: visaAudit.status,
      source: 'Greenhouse ATS',
      postedAt: '2026-11-28T00:00:00.000Z',
      ageDays: 5,
      languageRequired: langAudit.languageRequired,
      languageEvidence: langAudit.evidenceQuote,
      restrictionQuotes: visaAudit.restrictionQuotes,
      techStack: stack,
      primaryDomain: 'Data & Analytics Platform',
    },
    INITIAL_STATE.profile,
  );

  assert.equal(fit.hasLanguageGap, true);
  assert.equal(fit.hasHardBlocker, true);
  assert.equal(fit.blockers.length, 2);
  assert.ok(fit.fitPercent <= 24, `Expected hard-blocked Databricks role <= 24%, got ${fit.fitPercent}%`);
});
