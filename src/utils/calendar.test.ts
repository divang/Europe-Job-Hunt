import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGoogleCalendarUrl, generateIcsContent, toIcsUtcTimestamp } from './calendar';
import { CalendarEvent } from '../types';

const sampleEvent: CalendarEvent = {
  id: 'ev-101',
  title: 'Technical Interview',
  type: 'Interview',
  startIso: '2026-12-08T14:00:00.000Z',
  endIso: '2026-12-08T15:00:00.000Z',
  company: 'Celonis',
  locationOrLink: 'https://meet.google.com/abc-defg-hij',
  notes: 'Review TypeScript, distributed systems; bring questions.',
};

test('toIcsUtcTimestamp formats UTC timestamps cleanly', () => {
  assert.equal(toIcsUtcTimestamp('2026-12-08T14:00:00.000Z'), '20261208T140000Z');
});

test('generateIcsContent creates valid RFC 5545 VCALENDAR with escaped text', () => {
  const ics = generateIcsContent([sampleEvent]);
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('END:VCALENDAR'));
  assert.ok(ics.includes('DTSTART:20261208T140000Z'));
  assert.ok(ics.includes('DTEND:20261208T150000Z'));
  assert.ok(ics.includes('SUMMARY:Technical Interview — Celonis'));
  assert.ok(ics.includes('Review TypeScript\\, distributed systems\\; bring questions.'));
  assert.ok(ics.includes('TRIGGER:-PT30M'));
});

test('buildGoogleCalendarUrl creates pre-filled Google Calendar template link', () => {
  const url = buildGoogleCalendarUrl(sampleEvent);
  assert.ok(url.startsWith('https://calendar.google.com/calendar/render?'));
  assert.ok(url.includes('action=TEMPLATE'));
  assert.ok(url.includes('20261208T140000Z%2F20261208T150000Z'));
  assert.ok(url.includes('Celonis'));
});
