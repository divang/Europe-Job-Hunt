import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectAtsFromUrl,
  extractExternalApplyUrlFromLinkedInHtml,
  generateCompanySlugs,
  isStaffingAgencyName,
  parseLinkedInSearchUrl,
} from './linkedinDiscovery';

test('parseLinkedInSearchUrl normalizes ?keywords=germany to Germany location + engineering role', () => {
  const parsed = parseLinkedInSearchUrl(
    'https://www.linkedin.com/jobs/search-results/?keywords=germany',
    'Software Engineer',
  );
  assert.equal(parsed.location, 'Germany');
  assert.equal(parsed.keywords, 'Software Engineer');
  assert.equal(parsed.normalizedFromCountryKeyword, true);

  const specific = parseLinkedInSearchUrl(
    'https://www.linkedin.com/jobs/search/?keywords=Java+Kafka&location=Berlin%2C+Germany',
  );
  assert.equal(specific.keywords, 'Java Kafka');
  assert.equal(specific.location, 'Berlin, Germany');
  assert.equal(specific.normalizedFromCountryKeyword, false);
});

test('generateCompanySlugs strips German legal suffixes, umlauts, and taglines cleanly', () => {
  assert.ok(generateCompanySlugs('flaschenpost SE').includes('flaschenpost'));
  assert.ok(generateCompanySlugs('Cara Care').includes('caracare'));
  assert.ok(generateCompanySlugs('Cara Care').includes('cara-care'));
  assert.ok(generateCompanySlugs('InterFace AG • Individualsoftware & Betrieb').includes('interface'));
  assert.ok(generateCompanySlugs('Redcare Pharmacy').includes('redcare'));
  assert.ok(generateCompanySlugs('Müller Tech GmbH').includes('muellertech'));
});

test('extractExternalApplyUrlFromLinkedInHtml unwraps code#applyUrl and LinkedIn redir wrappers', () => {
  const html1 = `<code id="applyUrl" style="display: none"><!--"https://www.linkedin.com/redir/redirect?url=https%3A%2F%2Fboards.greenhouse.io%2Fclickhouse%2Fjobs%2F4123456&urlHash=abc"--></code>`;
  assert.equal(
    extractExternalApplyUrlFromLinkedInHtml(html1),
    'https://boards.greenhouse.io/clickhouse/jobs/4123456',
  );

  const html2 = `<div><a href="https://jobs.ashbyhq.com/upvest/9f8a1234">Apply</a></div>`;
  assert.equal(
    extractExternalApplyUrlFromLinkedInHtml(html2),
    'https://jobs.ashbyhq.com/upvest/9f8a1234',
  );
});

test('detectAtsFromUrl identifies Greenhouse, Ashby, Lever, Personio, SmartRecruiters, Recruitee, and generic career pages', () => {
  const gh = detectAtsFromUrl('https://boards.greenhouse.io/clickhouse/jobs/4123456');
  assert.equal(gh?.ats, 'greenhouse');
  assert.equal(gh?.slug, 'clickhouse');

  const ashby = detectAtsFromUrl('https://jobs.ashbyhq.com/upvest/abc-123');
  assert.equal(ashby?.ats, 'ashby');
  assert.equal(ashby?.slug, 'upvest');

  const personio = detectAtsFromUrl('https://apaleo.jobs.personio.de/job/123456');
  assert.equal(personio?.ats, 'personio');
  assert.equal(personio?.slug, 'apaleo');

  const sr = detectAtsFromUrl('https://jobs.smartrecruiters.com/BoschGroup/7440000123');
  assert.equal(sr?.ats, 'smartrecruiters');
  assert.equal(sr?.slug, 'BoschGroup');

  const generic = detectAtsFromUrl('https://careers.snowflake.com/us/en/job/12345');
  assert.equal(generic?.ats, 'careers-page');
  assert.equal(generic?.careersUrl, 'https://careers.snowflake.com/');
});

test('isStaffingAgencyName filters German IT recruitment agencies while preserving direct employers', () => {
  assert.equal(isStaffingAgencyName('Hays'), true);
  assert.equal(isStaffingAgencyName('FERCHAU GmbH'), true);
  assert.equal(isStaffingAgencyName('ClickHouse'), false);
  assert.equal(isStaffingAgencyName('Apaleo'), false);
});
