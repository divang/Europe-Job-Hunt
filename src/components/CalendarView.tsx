import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Copy,
  Download,
  ExternalLink,
  Plus,
  Trash2,
} from 'lucide-react';
import { ApplicationRecord, CalendarEvent } from '../types';
import { buildGoogleCalendarUrl, generateIcsContent } from '../utils/calendar';

interface CalendarViewProps {
  events: CalendarEvent[];
  applications: ApplicationRecord[];
  onCreateEvent: (payload: {
    title: string;
    type: CalendarEvent['type'];
    startIso: string;
    endIso: string;
    company: string;
    locationOrLink: string;
    notes: string;
    applicationId?: string;
  }) => Promise<void>;
  onDeleteEvent: (id: string) => Promise<void>;
}

const TYPE_LABEL_COLOR: Record<CalendarEvent['type'], string> = {
  Interview: 'text-blue-700',
  'Follow-up': 'text-amber-700',
  Deadline: 'text-red-700',
  Prep: 'text-emerald-700',
};

export function CalendarView({
  events,
  applications,
  onCreateEvent,
  onDeleteEvent,
}: CalendarViewProps) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState<CalendarEvent['type']>('Interview');
  const [company, setCompany] = useState('');
  const [dateTime, setDateTime] = useState('2026-12-09T10:00');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [locationOrLink, setLocationOrLink] = useState('https://meet.google.com/interview');
  const [notes, setNotes] = useState('');
  const [linkedAppId, setLinkedAppId] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedFeed, setCopiedFeed] = useState(false);

  const sortedEvents = useMemo(
    () => [...events].sort((a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime()),
    [events],
  );

  // Build December 2026 calendar grid (Dec 1, 2026 is a Tuesday)
  const calendarDays = useMemo(() => {
    const year = 2026;
    const month = 11; // Dec (0-indexed)
    const firstDayOfWeek = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7; // Mon=0
    const daysInMonth = 31;
    const cells: Array<{ day: number | null; events: CalendarEvent[] }> = [];

    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ day: null, events: [] });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dayEvents = sortedEvents.filter((ev) => {
        const d = new Date(ev.startIso);
        return d.getUTCFullYear() === year && d.getUTCMonth() === month && d.getUTCDate() === day;
      });
      cells.push({ day, events: dayEvents });
    }
    return cells;
  }, [sortedEvents]);

  const feedUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/calendar.ics` : '/api/calendar.ics';

  function downloadIcs(targetEvents: CalendarEvent[], filename: string) {
    const content = generateIcsContent(targetEvents);
    const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleCopyFeedUrl() {
    navigator.clipboard?.writeText(feedUrl);
    setCopiedFeed(true);
    setTimeout(() => setCopiedFeed(false), 1800);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!title.trim() || !dateTime) {
      setErrorMsg('Please enter an event title and date/time.');
      return;
    }
    const start = new Date(dateTime);
    if (Number.isNaN(start.getTime())) {
      setErrorMsg('Please select a valid date and time.');
      return;
    }
    const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
    setSubmitting(true);
    try {
      const appRef = applications.find((a) => a.id === linkedAppId);
      await onCreateEvent({
        title: title.trim(),
        type,
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        company: company.trim() || appRef?.company || 'General',
        locationOrLink: locationOrLink.trim() || 'Video Call',
        notes: notes.trim(),
        applicationId: linkedAppId || undefined,
      });
      setTitle('');
      setCompany('');
      setNotes('');
      setLinkedAppId('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to schedule event.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Sync Header Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-900">
            Interview &amp; Follow-up Calendar Sync
          </h2>
          <p className="text-sm text-slate-600">
            Every Quick Apply automatically schedules a 7-day follow-up reminder. Export standard RFC 5545 <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">.ics</code> files, subscribe via your live iCal URL, or send individual interviews directly to Google Calendar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyFeedUrl}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            {copiedFeed ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedFeed ? 'iCal Feed Copied' : 'Copy Live iCal Feed URL'}
          </button>

          <button
            type="button"
            onClick={() => downloadIcs(sortedEvents, 'karriereflow-all-events.ics')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export All (.ics)
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Month Calendar Grid + Upcoming Agenda */}
        <div className="xl:col-span-8 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">December 2026</h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {sortedEvents.length} scheduled events
              </span>
            </div>

            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <div key={d} className="py-2 px-3 text-center">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
              {calendarDays.map((cell, idx) => (
                <div
                  key={idx}
                  className={`min-h-[82px] p-2 ${cell.day === null ? 'bg-slate-50/50' : 'bg-white'}`}
                >
                  {cell.day !== null && (
                    <>
                      <div
                        className={`text-xs font-mono tabular-nums ${
                          cell.day === 1 ? 'font-bold text-blue-700' : 'text-slate-500'
                        }`}
                      >
                        {cell.day}
                      </div>
                      <div className="mt-1 space-y-1">
                        {cell.events.slice(0, 2).map((ev) => (
                          <div
                            key={ev.id}
                            title={`${ev.title} — ${ev.company}`}
                            className="text-[11px] leading-tight truncate font-medium text-slate-800 bg-blue-50/70 px-1.5 py-0.5 rounded"
                          >
                            {ev.company}
                          </div>
                        ))}
                        {cell.events.length > 2 && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            +{cell.events.length - 2} more
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Upcoming Agenda List */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Upcoming Schedule &amp; One-Click Sync</h3>
            </div>
            {sortedEvents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No upcoming interviews or reminders scheduled.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {sortedEvents.map((ev) => (
                  <article
                    key={ev.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center flex-wrap gap-x-2 text-xs">
                        <span className={`font-semibold ${TYPE_LABEL_COLOR[ev.type]}`}>{ev.type}</span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-semibold text-slate-800">{ev.company}</span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {new Date(ev.startIso).toLocaleString('en-GB', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <h4 className="text-sm font-semibold text-slate-900">{ev.title}</h4>
                      {ev.notes && <p className="text-xs text-slate-600">{ev.notes}</p>}
                      <p className="text-xs text-slate-400 truncate">{ev.locationOrLink}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={buildGoogleCalendarUrl(ev)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-200 hover:bg-blue-50 rounded-md whitespace-nowrap"
                      >
                        Google Cal
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => downloadIcs([ev], `${ev.company.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${ev.id}.ics`)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
                      >
                        <Download className="w-3 h-3" />
                        .ics
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteEvent(ev.id)}
                        aria-label={`Delete event ${ev.title}`}
                        className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right: Schedule Interview or Follow-up Form */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-700" />
            <h3 className="text-base font-semibold text-slate-900">Schedule Event</h3>
          </div>
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div>
              <label htmlFor="cal-title" className="block text-xs font-medium text-slate-700 mb-1">
                Event Title *
              </label>
              <input
                id="cal-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Technical Architecture Round"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cal-type" className="block text-xs font-medium text-slate-700 mb-1">
                  Category
                </label>
                <select
                  id="cal-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as CalendarEvent['type'])}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="Interview">Interview</option>
                  <option value="Follow-up">Follow-up</option>
                  <option value="Deadline">Deadline</option>
                  <option value="Prep">Prep Session</option>
                </select>
              </div>
              <div>
                <label htmlFor="cal-duration" className="block text-xs font-medium text-slate-700 mb-1">
                  Duration
                </label>
                <select
                  id="cal-duration"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value={30}>30 min</option>
                  <option value={45}>45 min</option>
                  <option value={60}>60 min</option>
                  <option value={90}>90 min</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="cal-linked-app" className="block text-xs font-medium text-slate-700 mb-1">
                Link to Application (optional)
              </label>
              <select
                id="cal-linked-app"
                value={linkedAppId}
                onChange={(e) => {
                  setLinkedAppId(e.target.value);
                  const found = applications.find((a) => a.id === e.target.value);
                  if (found) setCompany(found.company);
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              >
                <option value="">None</option>
                {applications.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.company} — {a.jobTitle.slice(0, 32)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cal-company" className="block text-xs font-medium text-slate-700 mb-1">
                Company
              </label>
              <input
                id="cal-company"
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g., DeepL SE"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="cal-datetime" className="block text-xs font-medium text-slate-700 mb-1">
                Date &amp; Time *
              </label>
              <input
                id="cal-datetime"
                type="datetime-local"
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="cal-location" className="block text-xs font-medium text-slate-700 mb-1">
                Video Link / Location
              </label>
              <input
                id="cal-location"
                type="text"
                value={locationOrLink}
                onChange={(e) => setLocationOrLink(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="cal-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Notes
              </label>
              <textarea
                id="cal-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Preparation checklist, interviewer names, follow-up talking points…"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs text-red-700 font-medium">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Scheduling…' : 'Add to Calendar'}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
