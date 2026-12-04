import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateGermanySeniorMarket,
  classifySeniorityTier,
  computeAgeDays,
  extractGermanCity,
  formatCityCountry,
  formatPostedAge,
  isGermanyLocation,
  mapEuresLocationToGermany,
  RawGermanySeniorOpening,
} from './germanySeniorMarket';

test('isGermanyLocation accepts German cities/remote-Germany and rejects non-German locations', () => {
  assert.equal(isGermanyLocation('Berlin, Germany'), true);
  assert.equal(isGermanyLocation('München'), true);
  assert.equal(isGermanyLocation('Remote - Germany'), true);
  assert.equal(isGermanyLocation('Frankfurt am Main'), true);
  assert.equal(isGermanyLocation('Freiburg (Germany)'), true);
  assert.equal(isGermanyLocation('Amsterdam, Netherlands'), false);
  assert.equal(isGermanyLocation('Paris, France', 'https://www.arbeitnow.fr/jobs/123'), false);
  assert.equal(isGermanyLocation('Zurich, Switzerland'), false);
});

test('extractGermanCity and formatCityCountry normalize German cities cleanly', () => {
  assert.equal(extractGermanCity('Berlin, Berlin, Germany'), 'Berlin');
  assert.equal(extractGermanCity('München, Bayern'), 'Munich');
  assert.equal(extractGermanCity('Köln, Germany'), 'Cologne');
  assert.equal(extractGermanCity('Germany (Remote)'), 'Remote');
  assert.equal(formatCityCountry('Berlin'), 'Berlin, Germany');
  assert.equal(formatCityCountry('Remote'), 'Remote, Germany');
});

test('mapEuresLocationToGermany translates NUTS codes and fallback text into City, Germany', () => {
  assert.equal(mapEuresLocationToGermany(['DE300']), 'Berlin, Germany');
  assert.equal(mapEuresLocationToGermany(['DE212']), 'Munich, Germany');
  assert.equal(mapEuresLocationToGermany(['DE600']), 'Hamburg, Germany');
  assert.equal(mapEuresLocationToGermany([null], 'Backend Engineer in Frankfurt am Main'), 'Frankfurt, Germany');
  assert.equal(mapEuresLocationToGermany([null], 'Remote Homeoffice in Deutschland'), 'Remote, Germany');
});

test('computeAgeDays and formatPostedAge compute job age accurately', () => {
  const ref = '2026-12-03T12:00:00.000Z';
  assert.equal(computeAgeDays('2026-12-03T08:00:00.000Z', ref), 0);
  assert.equal(formatPostedAge(0), 'Today');
  assert.equal(computeAgeDays('2026-11-30T12:00:00.000Z', ref), 3);
  assert.equal(formatPostedAge(3), '3d ago');
  assert.equal(computeAgeDays('2026-11-12T12:00:00.000Z', ref), 21);
  assert.equal(formatPostedAge(21), '3w ago');
  assert.equal(computeAgeDays('2026-09-01T12:00:00.000Z', ref), 93);
  assert.equal(formatPostedAge(93), '3mo ago');
  assert.equal(computeAgeDays(null, ref), null);
});

test('classifySeniorityTier classifies flat Software Engineer, Senior SE, Staff/Lead, Principal, and Architect', () => {
  assert.equal(classifySeniorityTier('Software Engineer (Backend)'), 'Software Engineer');
  assert.equal(classifySeniorityTier('Fullstack Software Engineer - Core Product'), 'Software Engineer');
  assert.equal(classifySeniorityTier('Product Engineer (m/f/d)'), 'Software Engineer');
  assert.equal(classifySeniorityTier('Platform Engineer, Kubernetes'), 'Software Engineer');
  assert.equal(classifySeniorityTier('Principal Java Engineer — Distributed Systems'), 'Principal / Distinguished');
  assert.equal(classifySeniorityTier('Principle Software Engineer, Platform'), 'Principal / Distinguished');
  assert.equal(classifySeniorityTier('Staff Platform Engineer, Agentic Engineering'), 'Staff / Lead');
  assert.equal(classifySeniorityTier('Tech Lead Backend Engineer (Java/Kafka)'), 'Staff / Lead');
  assert.equal(classifySeniorityTier('Lead Solutions Architect — Generative AI'), 'Architect');
  assert.equal(classifySeniorityTier('Senior Backend Engineer - Identity'), 'Senior SE');
  assert.equal(classifySeniorityTier('Sr Security Engineer | Remote | Europe'), 'Senior SE');

  // Exclusions
  assert.equal(classifySeniorityTier('Junior Software Engineer'), null);
  assert.equal(classifySeniorityTier('Working Student Backend Engineering'), null);
  assert.equal(classifySeniorityTier('Senior Account Executive - DACH'), null);
  assert.equal(classifySeniorityTier('Senior Technical Recruiter'), null);
  assert.equal(classifySeniorityTier('Mechanical Engineer - Munich'), null);
});

test('aggregateGermanySeniorMarket tracks flat SE roles, startups, city startup counts, and freshest posted dates', () => {
  const ref = '2026-12-03T14:00:00.000Z';
  const openings: RawGermanySeniorOpening[] = [
    {
      company: 'Upvest',
      companyStage: 'Startup / Scaleup',
      careersUrl: 'https://upvest.co/careers',
      sourceBoard: 'Ashby ATS',
      title: 'Software Engineer - Core Banking API',
      location: 'Berlin, Germany',
      applyUrl: 'https://jobs.ashbyhq.com/upvest/1',
      visaStatus: 'verified-sponsored',
      postedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      company: 'Upvest GmbH',
      companyStage: 'Startup / Scaleup',
      careersUrl: 'https://upvest.co/careers',
      sourceBoard: 'Ashby ATS',
      title: 'Senior Backend Engineer',
      location: 'Berlin',
      applyUrl: 'https://jobs.ashbyhq.com/upvest/2',
      visaStatus: 'not-mentioned',
      postedAt: '2026-11-20T10:00:00.000Z',
    },
    {
      company: 'Databricks',
      companyStage: 'Enterprise / Tech',
      careersUrl: 'https://www.databricks.com/company/careers/open-positions',
      sourceBoard: 'Greenhouse ATS',
      title: 'Lead Solutions Architect',
      location: 'Munich, Germany',
      applyUrl: 'https://job-boards.greenhouse.io/databricks/jobs/1',
      visaStatus: 'not-mentioned',
      postedAt: '2026-11-28T10:00:00.000Z',
    },
    {
      company: 'Black Forest Labs',
      companyStage: 'Startup / Scaleup',
      careersUrl: 'https://blackforestlabs.ai/careers',
      sourceBoard: 'Ashby ATS',
      title: 'Principal Engineer, Inference',
      location: 'Freiburg, Germany',
      applyUrl: 'https://jobs.ashbyhq.com/black-forest-labs/2',
      visaStatus: 'verified-sponsored',
      postedAt: '2026-12-02T10:00:00.000Z',
    },
    {
      // Non-Germany should be excluded
      company: 'Adyen N.V.',
      careersUrl: 'https://careers.adyen.com/vacancies',
      sourceBoard: 'Greenhouse ATS',
      title: 'Senior Java Engineer',
      location: 'Amsterdam, Netherlands',
      applyUrl: 'https://job-boards.greenhouse.io/adyen/jobs/3',
      visaStatus: 'not-mentioned',
      postedAt: '2026-12-02T10:00:00.000Z',
    },
  ];

  const snapshot = aggregateGermanySeniorMarket(openings, 45, ref);
  assert.equal(snapshot.totalCompanies, 3);
  assert.equal(snapshot.startupCompaniesCount, 2);
  assert.equal(snapshot.totalSeniorRoles, 4);
  assert.equal(snapshot.visaVerifiedCompanies, 2);

  const upvest = snapshot.companies.find((c) => c.company.includes('Upvest'));
  assert.ok(upvest);
  assert.equal(upvest.companyStage, 'Startup / Scaleup');
  assert.equal(upvest.softwareEngineerCount, 1);
  assert.equal(upvest.seniorSeCount, 1);
  assert.equal(upvest.latestAgeDays, 2);
  assert.equal(upvest.country, 'Germany');
  assert.equal(upvest.roles[0].ageDays, 2); // freshest first

  const seTier = snapshot.tierSummary.find((t) => t.tier === 'Software Engineer');
  assert.equal(seTier?.companiesCount, 1);
  assert.equal(seTier?.rolesCount, 1);

  const berlinCity = snapshot.cityBreakdown.find((c) => c.city === 'Berlin');
  assert.ok(berlinCity);
  assert.equal(berlinCity.country, 'Germany');
  assert.equal(berlinCity.companiesCount, 1);
  assert.equal(berlinCity.startupCount, 1);
});
