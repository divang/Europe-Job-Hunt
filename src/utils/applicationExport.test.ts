import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findMatchingApplication,
  serializeApplicationsToCsv,
  serializeApplicationsToJson,
} from './applicationExport';
import { ApplicationRecord } from '../types';

const SAMPLE_APP: ApplicationRecord = {
  id: 'app-manual-1',
  jobId: 'manual-n8n-staff',
  jobTitle: 'Staff Platform Engineer, "Agentic"',
  company: 'n8n GmbH',
  location: 'Berlin, Germany',
  portalName: 'Ashby ATS',
  sourceUrl: 'https://jobs.ashbyhq.com/n8n/123',
  applyUrl: 'https://jobs.ashbyhq.com/n8n/123',
  stage: 'Applied',
  appliedAt: '2026-12-04T09:00:00.000Z',
  updatedAt: '2026-12-04T09:00:00.000Z',
  matchScore: 98,
  cultureScore: 90,
  salaryRange: '€130k–€155k',
  quickApplied: false,
  submissionConfirmed: true,
  confirmedAt: '2026-12-04T09:00:00.000Z',
  confirmationRef: 'ASH-9912',
  appliedViaUrl: 'https://jobs.ashbyhq.com/n8n/123',
  interviews: [],
  notes: '=SUM(A1:A2) Submitted manually',
};

test('serializeApplicationsToCsv produces valid RFC 4180 CSV and neutralizes formula cells', () => {
  const csv = serializeApplicationsToCsv([SAMPLE_APP]);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('Company,Role Title,Location,Stage'));
  assert.ok(lines[1].includes('"Staff Platform Engineer, ""Agentic"""'));
  assert.ok(lines[1].includes("'=SUM(A1:A2) Submitted manually"));
  assert.ok(lines[1].includes('ASH-9912'));
});

test('serializeApplicationsToJson outputs parseable portable JSON backup', () => {
  const json = serializeApplicationsToJson([SAMPLE_APP]);
  const parsed = JSON.parse(json);
  assert.equal(parsed.count, 1);
  assert.equal(parsed.applications[0].company, 'n8n GmbH');
});

test('findMatchingApplication detects applied jobs by applyUrl or company + title', () => {
  assert.ok(
    findMatchingApplication([SAMPLE_APP], {
      company: 'Different Name',
      title: 'Different Title',
      applyUrl: 'https://jobs.ashbyhq.com/n8n/123/',
    }),
  );
  assert.ok(
    findMatchingApplication([SAMPLE_APP], {
      company: '  n8n gmbh ',
      title: 'staff platform engineer, "agentic"',
    }),
  );
  assert.equal(
    findMatchingApplication([SAMPLE_APP], {
      company: 'Stripe',
      title: 'Staff Security Engineer',
      applyUrl: 'https://job-boards.greenhouse.io/stripe/999',
    }),
    undefined,
  );
});
