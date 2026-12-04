import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeVisaAndRelocation, isStrongMatchJob } from './visaAudit';
import { ScoredJob } from '../types';

test('detects Grafana Labs #6250631004 local residency condition as restricted-local', () => {
  const grafanaText = `
    About the role: Build database observability in Grafana Cloud.
    This is a remote opportunity and we would be interested in applications from the UK, Ireland, Spain and Germany.
    We offer competitive compensation and great benefits.
  `;
  const audit = analyzeVisaAndRelocation(grafanaText, '2026-12-01T12:00:00.000Z');
  assert.equal(audit.status, 'restricted-local');
  assert.ok(audit.restrictionQuotes.some((q) => q.includes('interested in applications from the UK')));
  assert.equal(audit.evidenceQuotes.length, 0);
});

test('detects N26 #8219953 relocation package with visa support as verified-sponsored', () => {
  const n26Text = `
    What we offer:
    A relocation package with visa support for those who need it.
    30 days of vacation and flexible hybrid working in Berlin.
  `;
  const audit = analyzeVisaAndRelocation(n26Text);
  assert.equal(audit.status, 'verified-sponsored');
  assert.ok(audit.evidenceQuotes.some((q) => q.includes('relocation package with visa support')));
  assert.equal(audit.restrictionQuotes.length, 0);
});

test('handles n8n Germany visa sponsorship with other-country condition as verified-sponsored', () => {
  const n8nText = `
    Location & Eligibility:
    We can sponsor visas to Germany; for any other country, you need to have existing right to work.
    Full remote flexibility across Europe.
  `;
  const audit = analyzeVisaAndRelocation(n8nText);
  assert.equal(audit.status, 'verified-sponsored');
  assert.ok(audit.evidenceQuotes.some((q) => q.includes('sponsor visas to Germany')));
  assert.equal(audit.restrictionQuotes.length, 0);
});

test('rejects negated sponsorship phrases like Celonis "Visa sponsorship is not offered"', () => {
  const celonisUsText = `
    We offer a great relocation experience for domestic hires.
    Visa sponsorship is not offered for this role.
  `;
  const audit = analyzeVisaAndRelocation(celonisUsText);
  assert.equal(audit.status, 'restricted-local');
  assert.ok(audit.restrictionQuotes.some((q) => q.includes('Visa sponsorship is not offered')));
});

test('classifies postings without visa or relocation text as not-mentioned', () => {
  const neutralText = `
    Senior Java Engineer in Berlin. Work on high-throughput distributed systems, Kafka, and Kubernetes.
    Benefits include 30 days vacation, hardware budget, and learning stipend.
  `;
  const audit = analyzeVisaAndRelocation(neutralText);
  assert.equal(audit.status, 'not-mentioned');
  assert.equal(audit.evidenceQuotes.length, 0);
  assert.equal(audit.restrictionQuotes.length, 0);
});

test('supports German-language relocation and visa signals', () => {
  const germanPos = 'Wir bieten ein umfassendes Relocation-Paket und Visum-Unterstützung für internationale Bewerber.';
  const posAudit = analyzeVisaAndRelocation(germanPos);
  assert.equal(posAudit.status, 'verified-sponsored');

  const germanNeg = 'Hinweis: Für diese Position bieten wir leider keine Visa-Unterstützung an.';
  const negAudit = analyzeVisaAndRelocation(germanNeg);
  assert.equal(negAudit.status, 'restricted-local');
});

test('isStrongMatchJob requires verified-sponsored status, no restrictions, and score >= 80', () => {
  const baseJob: ScoredJob = {
    id: 'test-1',
    title: 'Staff Platform Engineer',
    company: 'n8n',
    location: 'Germany (Remote)',
    country: 'Germany',
    workMode: 'Remote',
    visaSponsorship: true,
    germanRequired: 'None (English Only)',
    portalId: 'eu-direct-ats',
    portalName: 'Direct EU Tech ATS',
    sourceUrl: 'https://jobs.ashbyhq.com/n8n/1',
    postedAt: '2026-12-01T00:00:00Z',
    discoveredAt: '2026-12-01T00:00:00Z',
    skills: ['Java', 'Kubernetes'],
    description: 'Platform engineering',
    culture: {
      workLifeBalance: 90,
      englishCulture: 95,
      flatHierarchy: 90,
      remoteFlexibility: 95,
      engineeringExcellence: 92,
      visaRelocationSupport: 95,
      highlights: [],
      companySize: '300+',
      glassdoorRating: 4.5,
    },
    match: {
      overallScore: 91,
      profileScore: 90,
      cultureScore: 92,
      relocationFitScore: 95,
      matchedSkills: ['Java', 'Kubernetes'],
      missingSkills: [],
      reasons: [],
    },
    visaAudit: {
      status: 'verified-sponsored',
      evidenceQuotes: ['We can sponsor visas to Germany.'],
      restrictionQuotes: [],
      matchedSignals: ['Visa Sponsorship'],
      scannedAt: '2026-12-01T00:00:00Z',
      scannedCharCount: 5000,
    },
  };

  assert.equal(isStrongMatchJob(baseJob), true);
  assert.equal(
    isStrongMatchJob({
      ...baseJob,
      visaAudit: { ...baseJob.visaAudit!, status: 'restricted-local', restrictionQuotes: ['UK only'] },
    }),
    false,
  );
  assert.equal(
    isStrongMatchJob({
      ...baseJob,
      visaAudit: { ...baseJob.visaAudit!, status: 'not-mentioned', evidenceQuotes: [] },
    }),
    false,
  );
  assert.equal(
    isStrongMatchJob({
      ...baseJob,
      match: { ...baseJob.match, overallScore: 76 },
    }),
    false,
  );
});

test('flags Databricks #8917711002 Munich/Berlin commutable distance clause as restricted-local', () => {
  const databricksJd = `
    &lt;p&gt;Solutions Architect - Digital Natives and Startups&lt;/p&gt;
    &lt;li&gt;The location for the role must be in the Munich or Berlin region (or within a commutable distance for a hybrid schedule).&lt;/li&gt;
    &lt;li&gt;Fluency in German and English is required as a minimum.&lt;/li&gt;
  `;
  const audit = analyzeVisaAndRelocation(databricksJd);
  assert.equal(audit.status, 'restricted-local');
  assert.ok(
    audit.restrictionQuotes.some((q) =>
      q.includes('Munich or Berlin region') || q.includes('commutable distance'),
    ),
  );
});
