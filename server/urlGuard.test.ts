import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyJobUrl, expandUrlPattern, validateExternalPortalUrl } from './urlGuard';

test('validateExternalPortalUrl allows valid public European job portal URLs and patterns', () => {
  const r1 = validateExternalPortalUrl('https://www.arbeitnow.com/visa-sponsorship-jobs');
  assert.equal(r1.valid, true);
  assert.equal(r1.hostname, 'www.arbeitnow.com');

  const r2 = validateExternalPortalUrl('https://www.stepstone.de/en/jobs/{role}/in-{city}');
  assert.equal(r2.valid, true);
  assert.equal(r2.hostname, 'www.stepstone.de');

  const r3 = validateExternalPortalUrl('landing.jobs');
  assert.equal(r3.valid, true);
  assert.equal(r3.normalizedUrl, 'https://landing.jobs');
});

test('validateExternalPortalUrl blocks SSRF vectors and unsafe schemes', () => {
  assert.equal(validateExternalPortalUrl('http://127.0.0.1:8080/admin').valid, false);
  assert.equal(validateExternalPortalUrl('http://localhost:3000').valid, false);
  assert.equal(validateExternalPortalUrl('http://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateExternalPortalUrl('http://10.0.0.5/internal').valid, false);
  assert.equal(validateExternalPortalUrl('http://192.168.1.1').valid, false);
  assert.equal(validateExternalPortalUrl('javascript:alert(1)').valid, false);
  assert.equal(validateExternalPortalUrl('file:///etc/passwd').valid, false);
  assert.equal(validateExternalPortalUrl('https://user:pass@example.com').valid, false);
});

test('expandUrlPattern encodes role and city placeholders safely', () => {
  const expanded = expandUrlPattern(
    'https://www.stepstone.de/en/jobs/{role}/in-{city}',
    'Full Stack Engineer',
    'Munich',
  );
  assert.equal(expanded, 'https://www.stepstone.de/en/jobs/Full%20Stack%20Engineer/in-Munich');
});

test('classifyJobUrl distinguishes exact direct job-detail URLs from generic search pages', () => {
  assert.equal(
    classifyJobUrl('https://job-boards.greenhouse.io/elastic/jobs/8352578'),
    'direct-posting',
  );
  assert.equal(
    classifyJobUrl('https://databricks.com/company/careers/open-positions/job?gh_jid=8892971002'),
    'direct-posting',
  );
  assert.equal(
    classifyJobUrl('https://jobs.ashbyhq.com/DeepL/fb25de9d-3b6f-4c5f-8b33-41aba66ba997/application'),
    'direct-posting',
  );
  assert.equal(
    classifyJobUrl('https://www.arbeitnow.com/jobs/companies/alexander-thamm-gmbh/principal-devops-engineer-munich-223016'),
    'direct-posting',
  );
  assert.equal(
    classifyJobUrl('https://jobicy.com/jobs/165214-e-invoicing-edi-integration-engineer'),
    'direct-posting',
  );
  assert.equal(
    classifyJobUrl('https://www.arbeitnow.com/visa-sponsorship-jobs?search=Kafka'),
    'portal-search',
  );
  assert.equal(
    classifyJobUrl('https://germantechjobs.de/jobs'),
    'portal-search',
  );
  assert.equal(
    classifyJobUrl('https://europa.eu/eures/portal/jv-se/home?lang=en&pageCode=find_a_job'),
    'portal-search',
  );
});

