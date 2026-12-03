// Dates and times for the client's calls (9 Oct). A call is a UTC moment
// (startIso) and a length; everything here reads it in the phone's own
// timezone, from the phone's clock (`now`), so nothing is decided on the
// server with the wrong clock.

import { clockRange, dayWords, monthWords, weekdayWords } from "./clientDates";

const DAY = 86400000;

/** Whole calendar days from now to the moment, in local time. */
export function daysUntil(startMs: number, now: number): number {
  const d = new Date(startMs);
  const t = new Date(now);
  const dayOf = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
  return Math.round((dayOf(d) - dayOf(t)) / DAY);
}

/** "TODAY", "TOMORROW", "IN 4 DAYS": the next call's eyebrow. */
export function untilLabel(startMs: number, now: number): string {
  const n = daysUntil(startMs, now);
  if (n <= 0) return "Today";
  if (n === 1) return "Tomorrow";
  return `In ${n} days`;
}

/** "today", "yesterday", "3 days ago", "2 weeks ago" from 14 days, "in March" past 60. */
export function agoLabel(startMs: number, now: number): string {
  const n = -daysUntil(startMs, now);
  if (n <= 0) return "today";
  if (n === 1) return "yesterday";
  if (n < 14) return `${n} days ago`;
  if (n <= 60) return `${Math.round(n / 7)} weeks ago`;
  const d = new Date(startMs);
  const m = monthWords(d, { year: false });
  return d.getFullYear() === new Date(now).getFullYear() ? `in ${m}` : `in ${m} ${d.getFullYear()}`;
}

/** Ten minutes before the start until the end: the Join window. */
export function startingNow(startMs: number, durationMin: number, now: number): boolean {
  return now >= startMs - 10 * 60000 && now <= startMs + durationMin * 60000;
}

// The call's own room (3 Dec, Alex: docs/calls-plan.md, phase 1a; lib/callRooms.ts): it opens 15 minutes before the
// call and closes an hour after its booked end, unless the coach pressed End; once both are in it never ends by itself
// (the hour after is that room). Pure, so the lobby, Home's row and the server read one window.
export const ROOM_LEAD_MIN = 15;
export const ROOM_TAIL_MIN = 60;
export type RoomPhase = "before" | "open" | "closed";

/** Where the room stands at `nowMs`: before it opens, open, or closed (its hour after the end gone by, or ended). */
export function roomPhase(startMs: number, durationMin: number, nowMs: number, endedAt?: string | null): RoomPhase {
  if (endedAt) return "closed";
  if (!Number.isFinite(startMs)) return "closed";
  if (nowMs < startMs - ROOM_LEAD_MIN * 60000) return "before";
  if (nowMs > startMs + (durationMin + ROOM_TAIL_MIN) * 60000) return "closed";
  return "open";
}

/** "18:00 – 18:30", 24-hour on every phone (3 Nov, Alex: the audit). */
export function timeRange(startMs: number, durationMin: number): string {
  return clockRange(new Date(startMs), new Date(startMs + durationMin * 60000));
}

/** The date tile: "TUE", "13", "OCT". */
export function tileParts(startMs: number): { weekday: string; day: string; month: string } {
  const d = new Date(startMs);
  return { weekday: weekdayWords(d, { short: true }).toUpperCase(), day: String(d.getDate()), month: monthWords(d, { short: true, year: false }).toUpperCase() };
}

/** "6 Oct", with the year when it isn't this one. */
export function shortDate(startMs: number, _now: number): string {
  return dayWords(new Date(startMs));
}

/** "TUE 13 OCT", the detail's eyebrow (the year after it when it isn't this one). */
export function eyebrowDate(startMs: number): string {
  return dayWords(new Date(startMs), { weekday: "short" }).toUpperCase();
}

/** The agreed points out of what the coach wrote: one per line, bullets
 *  stripped. A single block with no line breaks stays one paragraph (the
 *  caller tells by the array having one entry and `prose` true). */
export function agreedPoints(notes: string[] | string | null | undefined): { points: string[]; prose: boolean } {
  if (!notes) return { points: [], prose: false };
  if (Array.isArray(notes)) return { points: notes.map((s) => s.trim()).filter(Boolean), prose: false };
  const lines = notes
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•–—]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
  if (lines.length <= 1) return { points: lines, prose: lines.length === 1 };
  return { points: lines, prose: false };
}

/** An .ics file for the call, as a data URL the phone can save. */
export function icsDataUrl(v: { title: string; startMs: number; durationMin: number; url: string | null; coach: string }): string {
  const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Norcoach//Meetings//EN",
    "BEGIN:VEVENT",
    `UID:ironline-${v.startMs}@ironline`,
    `DTSTAMP:${stamp(Date.now())}`,
    `DTSTART:${stamp(v.startMs)}`,
    `DTEND:${stamp(v.startMs + v.durationMin * 60000)}`,
    `SUMMARY:${esc(v.title)}`,
    `DESCRIPTION:${esc(`Call with ${v.coach}${v.url ? `\n${v.url}` : ""}`)}`,
    ...(v.url ? [`URL:${v.url}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join("\r\n"))}`;
}
