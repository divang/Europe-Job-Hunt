import type { CalendarEvent } from '../types/index.ts';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Formats an ISO timestamp into RFC 5545 UTC datetime (YYYYMMDDTHHMMSSZ).
 */
export function toIcsUtcTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '20261201T090000Z';
  }
  return (
    `${date.getUTCFullYear()}` +
    `${pad2(date.getUTCMonth() + 1)}` +
    `${pad2(date.getUTCDate())}T` +
    `${pad2(date.getUTCHours())}` +
    `${pad2(date.getUTCMinutes())}` +
    `${pad2(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/**
 * Generates an RFC 5545 compliant .ics calendar string for one or more events.
 */
export function generateIcsContent(events: CalendarEvent[], calendarName = 'KarriereFlow EU Job Search'): string {
  const nowStamp = toIcsUtcTimestamp(new Date().toISOString());
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//KarriereFlow//EU Job Tracker//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  for (const ev of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeIcsText(ev.id)}@karriereflow.eu`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${toIcsUtcTimestamp(ev.startIso)}`,
      `DTEND:${toIcsUtcTimestamp(ev.endIso)}`,
      `SUMMARY:${escapeIcsText(`${ev.title} — ${ev.company}`)}`,
      `LOCATION:${escapeIcsText(ev.locationOrLink || 'Video Call')}`,
      `DESCRIPTION:${escapeIcsText(`[${ev.type}] ${ev.notes || 'Scheduled via KarriereFlow'}`)}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT30M',
      'ACTION:DISPLAY',
      'DESCRIPTION:Upcoming KarriereFlow interview or follow-up reminder',
      'END:VALARM',
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

/**
 * Builds a pre-filled Google Calendar event creation URL for one-click syncing.
 */
export function buildGoogleCalendarUrl(event: CalendarEvent): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${event.title} — ${event.company}`,
    dates: `${toIcsUtcTimestamp(event.startIso)}/${toIcsUtcTimestamp(event.endIso)}`,
    details: `[${event.type}] ${event.notes || 'Scheduled via KarriereFlow EU Job Aggregator'}`,
    location: event.locationOrLink || 'Video Interview',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function addDaysIso(baseIso: string, days: number, hourUtc = 9): string {
  const base = new Date(baseIso);
  const target = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + days, hourUtc, 0, 0));
  return target.toISOString();
}
