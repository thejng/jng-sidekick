import { en } from 'chrono-node';

export type FoundDate = { start: number; end: number | null; hasTime: boolean; context: string; deadline: boolean };

const DEADLINE = /deadline|last date|due\b|apply by|clos(?:es|ing)|register by|registration ends|submit|submission|before|valid (?:till|until)|expires?/i;

/** Upcoming dates in some text. Numeric dates are read day first (05/01 is 5 January). */
export function findDates(text: string, ref = new Date(), limit = 12): FoundDate[] {
  const out: FoundDate[] = [];
  const seen = new Set<string>();
  for (const r of en.GB.parse(text.slice(0, 60_000), ref, { forwardDate: true })) {
    const s = r.start;
    if (!(s.isCertain('day') || s.isCertain('weekday'))) continue;
    // Bare numbers like "3.5" or "10-12" are rarely dates.
    if (/^[\d.\-\s]+$/.test(r.text) && r.text.replace(/\D/g, '').length < 6) continue;
    const hasTime = s.isCertain('hour');
    const start = s.date();
    if (hasTime ? start < ref : start.toDateString() !== ref.toDateString() && start < ref) continue;
    const key = start.toDateString() + (hasTime ? start.toTimeString() : '');
    if (seen.has(key)) continue;
    seen.add(key);
    const from = Math.max(text.lastIndexOf('\n', r.index), text.lastIndexOf('. ', r.index), r.index - 110) + 1;
    const after = r.index + r.text.length;
    const nl = text.indexOf('\n', after);
    const context = text.slice(from, Math.min(nl < 0 ? text.length : nl, after + 70)).replace(/\s+/g, ' ').trim();
    out.push({ start: +start, end: r.end ? +r.end.date() : null, hasTime, context, deadline: DEADLINE.test(text.slice(from, r.index)) });
    if (out.length >= limit) break;
  }
  return out.sort((a, b) => Number(b.deadline) - Number(a.deadline) || a.start - b.start);
}

export function showDate(ms: number, hasTime: boolean): string {
  const d = new Date(ms);
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
  return hasTime ? `${day}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : day;
}

export function meetingLink(text: string): string {
  return text.match(/https:\/\/(?:meet\.google\.com|[\w.-]*zoom\.us|teams\.(?:microsoft|live)\.com)\/[^\s<>"')]+/i)?.[0] ?? '';
}

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;

/** Google Calendar's "new event" page with the details filled in. Nothing is saved until you press Save there. */
export function calendarUrl(e: { title: string; start: number; end: number | null; hasTime: boolean; details?: string; location?: string }): string {
  const s = new Date(e.start);
  let dates: string;
  if (e.hasTime) {
    const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
    dates = `${utc(e.start)}/${utc(e.end && e.end > e.start ? e.end : e.start + 3_600_000)}`;
  } else {
    const last = new Date(e.end && e.end > e.start ? e.end : e.start);
    dates = `${ymd(s)}/${ymd(new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1))}`;
  }
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates });
  if (e.details) q.set('details', e.details.slice(0, 1200));
  if (e.location) q.set('location', e.location);
  return `https://calendar.google.com/calendar/render?${q}`;
}

/** "remind me to call mom tomorrow 6pm" */
export function parseReminder(input: string, ref = new Date()): { text: string; at: number } | { error: string } | null {
  const m = input.trim().match(/^remind(?: me)?(?: to| about| that)?\s+(.+)$/i);
  if (!m) return null;
  const r = en.GB.parse(m[1], ref, { forwardDate: true })[0];
  if (!r) return { error: 'Add a time, like "tomorrow 6pm" or "in 20 minutes".' };
  const at = r.start.date();
  if (!r.start.isCertain('hour')) at.setHours(9, 0, 0, 0);
  if (+at <= +ref) return { error: 'That time has already passed.' };
  const text = (m[1].slice(0, r.index) + ' ' + m[1].slice(r.index + r.text.length))
    .replace(/\s+/g, ' ').trim().replace(/^(?:to|about|that)\s+/i, '').replace(/\s+(?:at|on|by|in)$/i, '');
  return { text: text || 'Reminder', at: +at };
}
