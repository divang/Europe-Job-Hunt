import { ApplicationRecord } from '../types';

function neutralizeCsvFormula(value: string): string {
  const trimmed = value.trimStart();
  if (trimmed.startsWith('=') || trimmed.startsWith('+') || trimmed.startsWith('-') || trimmed.startsWith('@')) {
    return `'${value}`;
  }
  return value;
}

function escapeCsvCell(raw: string | number | boolean | undefined | null): string {
  const str = raw == null ? '' : String(raw);
  const safe = neutralizeCsvFormula(str);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Serializes tracked/manually applied job records to RFC 4180 CSV so users can save a portable copy anywhere
 * (Excel, Google Sheets, local disk, Drive, Notion).
 */
export function serializeApplicationsToCsv(applications: ApplicationRecord[]): string {
  const headers = [
    'Company',
    'Role Title',
    'Location',
    'Stage',
    'Submission Confirmed',
    'Applied Date',
    'Portal / Source',
    'Apply URL',
    'Confirmation Ref',
    'Fit Score (%)',
    'Salary Range',
    'Notes',
  ];

  const rows = applications.map((app) => [
    escapeCsvCell(app.company),
    escapeCsvCell(app.jobTitle),
    escapeCsvCell(app.location),
    escapeCsvCell(app.stage),
    escapeCsvCell(app.submissionConfirmed ? 'Yes' : 'No'),
    escapeCsvCell(app.appliedAt ? app.appliedAt.slice(0, 10) : ''),
    escapeCsvCell(app.portalName),
    escapeCsvCell(app.appliedViaUrl || app.applyUrl || app.sourceUrl),
    escapeCsvCell(app.confirmationRef || ''),
    escapeCsvCell(app.matchScore),
    escapeCsvCell(app.salaryRange || ''),
    escapeCsvCell(app.notes || ''),
  ]);

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export function serializeApplicationsToJson(applications: ApplicationRecord[]): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      count: applications.length,
      applications,
    },
    null,
    2,
  );
}

function normalizeUrlKey(url?: string): string {
  if (!url) return '';
  return url.trim().toLowerCase().replace(/\/+$/, '');
}

function normalizeTextKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Checks whether an opening (by URL or Company + Title) is already tracked in applications.
 */
export function findMatchingApplication(
  applications: ApplicationRecord[],
  candidate: { company: string; title: string; applyUrl?: string },
): ApplicationRecord | undefined {
  const targetUrl = normalizeUrlKey(candidate.applyUrl);
  const targetCompany = normalizeTextKey(candidate.company);
  const targetTitle = normalizeTextKey(candidate.title);

  return applications.find((app) => {
    if (targetUrl) {
      const appUrls = [
        normalizeUrlKey(app.applyUrl),
        normalizeUrlKey(app.appliedViaUrl),
        normalizeUrlKey(app.sourceUrl),
      ].filter(Boolean);
      if (appUrls.includes(targetUrl)) return true;
    }
    return (
      normalizeTextKey(app.company) === targetCompany &&
      normalizeTextKey(app.jobTitle) === targetTitle
    );
  });
}

export function triggerTextFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
