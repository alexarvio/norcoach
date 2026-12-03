"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addEventFromMeetingNoteAction, addMeetingAction, completeMeetingAction, moveMeetingSeriesAction, removeMeetingAction, sendChatMessageAction, updateMeetingAction } from "../../../lib/actions";
import { MEETING_TYPES, meetingTypeOf, type MeetingTypeId } from "../../../lib/meetingTypes";
import { agreedPoints } from "../../../lib/meetingDates";
import type React from "react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "../../../components/ui/dropdown-menu";
import { Dialog, DialogClose, DialogContent, DialogDescription } from "../../../components/ui/dialog";
import { CalendarIcon, ChatIcon, CheckIcon, ChevronDownIcon, MoreIcon, LinkIcon, PencilIcon, PlusIcon, TrashIcon } from "../../../components/icons";
import DateText from "../DateText";
import { MonthRange } from "../MonthRange";
import { ConfirmDialog, MessageDialog } from "../training/TrainingDraft";
import { allTimezones, SERVER_TZ, tzShort, zonedToUtc } from "../../../lib/timezones";
import TimezonePicker from "./TimezonePicker";
import { useOpenChat } from "../ChatPanel";
import { dayMonth, logDate, logDateWidth } from "../../../lib/dayMonth";
import { Sep, SepJoin } from "../Sep";
import { TimePick } from "../TimePick";
import { Fold } from "../Fold";
import { RowFold } from "../RowFold";
import { landOnSoon } from "../../../lib/landOn";
import { newOnceKey } from "../../../lib/onceKey";
import { useTodoHandlers } from "../TodoStrip";
import { saveFocusAction, saveFocusDraftAction } from "../../../lib/focusActions";
import type { CoachFocus, FocusGoalView } from "../../../lib/focus";
import { useHoldWhile, useSaveQueue } from "../useSaveQueue";
import { SaveStatus } from "../SaveStatus";
import KindMark from "../KindMark";
import { PopupTitle } from "../PopupWho";
import { RoomJoin, type RowRoom } from "./RoomJoin";

// The calmer Meetings tab, as a draft on real data, in the Training draft's
// sheet. The next call with everything to prepare it, the calls after it,
// the past calls with their recap and notes, and a month in the schedule
// dialog to book the next one from.
//
// - The next call: the date tile, the topic (typed in place), when, and the
//   way in. Under it the prep notes, which are yours alone.
//   Cancel, reschedule, or mark it completed with a recap for the client.
// - Past calls: one row a call, newest first; open, the recap for the
//   what was agreed, written for the client.
// - Schedule: the month with this client's calls and everyone else's, the
//   picked day's bookings under it, and the same date typed beside.
// The words typed on a call (the topic, the notes, the summary, To focus on) save themselves (23 Oct, Alex: as the track
// tabs), with the tab's one status after its title; the pop-ups (schedule, link, complete, delete) save through it too.

export type DraftGoal = { id: number; text: string; tone: "green" | "orange" | "muted"; status: string; def: string; done: boolean; meetingId: number | null };
export type DraftNote = { id: number; text: string; createdAt: string };
export type DraftMeeting = {
  id: number;
  date: string;
  time: string;
  /** The timezone the time was set in; null: the server's (Amsterdam). */
  tz: string | null;
  durationMinutes: number;
  topic: string;
  status: "scheduled" | "completed" | "no-show" | "cancelled";
  link: string | null;
  provider: string;
  host: string;
  prepNotes: string;
  /** Coach-only notes typed during the call. */
  meetingNotes: string;
  summary: string;
  /** The recap's one-line title, over the body on the client's Home. */
  summaryTitle: string;
  notes: DraftNote[];
  goals: DraftGoal[];
  /** Set on a repeating call: the series it belongs to. */
  seriesId: number | null;
  /** What kind of call (9 Oct): Check-in, Review or Other. */
  kind: MeetingTypeId;
  /** To focus on (23 Oct, Alex; lib/focus.ts), a call still to come: the next list as drafted on its tab, never sent;
      completing the call sends it. */
  focusDraft: string[];
  /** A completed call: the list it set, with the client's ticks as they ended; null, none. */
  focusSet: FocusSet | null;
  /** Over and never marked (2 Nov, Alex; callOver): no longer to come. Absent on a call made here, which is to come. */
  over?: boolean;
  /** Over within the week it stays owed (callToComplete): `To complete` in rust in Past calls, its Mark completed on the strip. */
  toComplete?: boolean;
  /** A call with its own room (3 Dec, Alex: docs/calls-plan.md, phase 1a; rooms on for the client, a call with no link):
      Join on its row in the link mark's place (RoomJoin). Absent: as before. */
  room?: RowRoom;
};
type FocusSet = { text: string; done: boolean }[];
export type DraftDot = { id?: number; date: string; time: string; durationMinutes: number; name: string; topic: string; mine: boolean; completed: boolean };
export type DraftMeetings = {
  today: string;
  /** The call the client asked for (9 Oct), until it is booked or let go. */
  request?: { id: number; about: string; whenSuits: string | null; createdAt: string } | null;
  upcoming: DraftMeeting | null;
  alsoScheduled: DraftMeeting[];
  past: DraftMeeting[];
  goals: DraftGoal[];
  dots: DraftDot[];
  others: { date: string; time: string; durationMinutes: number; name: string }[];
  lastLink: string | null;
  /** The coach's own time zone (Settings, set at onboarding): a new meeting starts in it. */
  coachTz?: string | null;
  /** To focus on (23 Oct, Alex; lib/focus.ts): the client's live list until the next call, with their ticks, and the call
      it came from; null, never set. */
  focus?: CoachFocus | null;
  /** Rooms on for this client (3 Dec, Alex: docs/calls-plan.md, "The switch"): every new call is a room, so Add a link and
      the schedule's link field are not offered. Absent: off, every call as before. */
  rooms?: boolean;
};

/** As lib/focus.ts keeps them (a client file can't read it): three goals, 80 characters each. */
const FOCUS_MAX = 3;
const FOCUS_CHARS = 80;
const sameWords = (a: string, b: string) => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();
/** The lines as the server keeps them: trimmed, the empty ones and repeats dropped. */
const focusLines = (rows: string[]) => rows.map((r) => r.trim().replace(/\s+/g, " ").slice(0, FOCUS_CHARS)).filter((t, i, all) => t && all.findIndex((x) => sameWords(x, t)) === i).slice(0, FOCUS_MAX);
const fillFocus = (texts: string[]) => [...texts, "", "", ""].slice(0, FOCUS_MAX);
const FOCUS_SAMPLES = ["10,000 steps on 5 days", "Log every meal, weekend too", "In bed by 23:00"];
/** Typed words go this long after the typing stops (as Nutrition's). */
const QUIET_MS = 800;

const parse = (iso: string) => new Date(`${iso}T00:00:00`);
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDaysIso = (iso: string, n: number) => {
  const d = parse(iso);
  d.setDate(d.getDate() + n);
  return isoOf(d);
};
const monthCap = (d: string) => parse(d).toLocaleDateString("en-GB", { month: "short" }).replace("Sept", "Sep");
const dayNum = (d: string) => String(parse(d).getDate());
/** Dates in words are day/month (dayMonth, 20 Oct, Alex): the day picker's head too, `Mon 9/11` (3 Nov, Alex: the audit); the past calls lead with logDate (21 Oct). */
const dayHead = (d: string) => `${parse(d).toLocaleDateString("en-GB", { weekday: "short" })} ${dayMonth(d)}`;
const toMin = (t: string) => {
  const [h, m] = t.split(":").map((x) => Number(x) || 0);
  return h * 60 + m;
};
const fromMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** "9" → "09:00", "930" → "09:30", "14.30" → "14:30"; anything unreadable is left as typed. */
const tidyTime = (raw: string) => {
  const digits = raw.replace(/[^0-9]/g, "");
  if (!digits) return "";
  const h = digits.length <= 2 ? Number(digits) : Number(digits.slice(0, -2));
  const m = digits.length <= 2 ? 0 : Number(digits.slice(-2));
  return h > 23 || m > 59 ? raw : fromMin(h * 60 + m);
};
const endTime = (time: string, dur: number) => (time ? fromMin(toMin(time) + dur) : "");
/** A call over and never marked (2 Nov, Alex): owed for a week (rust, the to-do strip carries it), then let go (grey). */
// The shared state pill's own words (6 Nov, Alex: admin audit; trn-state, was Meetings' rt-state): Completed green
// (good), To complete rust (warn), No-show red (bad), the rest grey.
const TO_COMPLETE = { text: "To complete", cls: "warn" };
const NOT_COMPLETED = { text: "Not completed", cls: "" };
const STATUS: Record<DraftMeeting["status"], { text: string; cls: string }> = { scheduled: { text: "Scheduled", cls: "" }, completed: { text: "Completed", cls: "good" }, "no-show": { text: "No-show", cls: "bad" }, cancelled: { text: "Cancelled", cls: "" } };
/** A call's title (21 Oct, Alex): the recap's title once written, else the topic, else its kind ("Review call"). */
const titleOf = (m: { summaryTitle: string; topic: string; kind: MeetingTypeId }) => m.summaryTitle.trim() || m.topic.trim() || `${meetingTypeOf(m.kind).label} call`;

/** The title with the kind after it; with no title of its own, the kind's name faint (the tag would say it twice). Past
    calls keep the kind in a column of their own (`tag={false}`). */
function CallTitle({ m, tag = true }: { m: { summaryTitle: string; topic: string; kind: MeetingTypeId }; tag?: boolean }) {
  const own = m.summaryTitle.trim() || m.topic.trim();
  return own ? (
    <>
      {own}
      {tag && <KindTag kind={m.kind} />}
    </>
  ) : (
    <span className="rt-untitled">{titleOf(m)}</span>
  );
}

/** The kind of call as a tag in its colour (21 Oct, Alex: it showed nowhere): the tint behind, the icon and word in it.
    `wide`: a column's tag, the column's width with the word centred, as every pill down a column. */
function KindTag({ kind, wide }: { kind: MeetingTypeId; wide?: boolean }) {
  const t = meetingTypeOf(kind);
  return (
    <span className={`rt-kind${wide ? " wide" : ""}`} style={{ color: t.color, background: `rgba(${t.rgb}, 0.12)` }}>
      <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={t.icon} />
      </svg>
      {t.label}
    </span>
  );
}

const providerOf = (link: string) => {
  try {
    const host = new URL(link.trim()).hostname.toLowerCase();
    if (host.endsWith("meet.google.com")) return "Google Meet";
    if (host.endsWith("zoom.us")) return "Zoom";
    if (host.endsWith("teams.microsoft.com") || host.endsWith("teams.live.com")) return "Teams";
    return "Join call";
  } catch {
    return null;
  }
};

type Dlg = { kind: "message"; label: string } | { kind: "schedule"; date: string; reschedule: DraftMeeting | null; topic?: string } | { kind: "link"; meetingId: number } | { kind: "complete"; meetingId: number } | { kind: "delete"; meetingId: number } | null;

type MeetingsProps = { clientId: number; firstName: string; plan: DraftMeetings };

/** Keyed per client (as Home): another client in the rail starts the tab afresh, so one client's calls, words waiting
 *  and save status never show, or save, under the next. */
export default function MeetingsDraft(props: MeetingsProps) {
  return <MeetingsBoard key={props.clientId} {...props} />;
}

function MeetingsBoard({ clientId, firstName, plan }: MeetingsProps) {
  const today = plan.today;
  // Everything on screen lives in state so the draft can show what an action would do.
  const [meetings, setMeetings] = useState<DraftMeeting[]>([...(plan.upcoming ? [plan.upcoming] : []), ...plan.alsoScheduled, ...plan.past]);
  const router = useRouter();
  // Every save goes to the server through the tab's one queue, then the page re-reads; what is on screen follows. The
  // pop-ups' saves too (16 Nov, Alex: the audit; they ended in a toast): the status after the title says Saving… and
  // ✓ All changes saved, or Not saved | Retry, and nothing else.
  const act = (fn: () => Promise<unknown>) =>
    q.save(async () => {
      await fn();
      return true;
    });
  const fd = (o: Record<string, string | number | null | undefined>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) if (v != null) f.set(k, String(v));
    return f;
  };
  // A recap line as an event (6 Nov, one-time key): a key a click, and a second click on the line while it is on its
  // way is not taken.
  const eventsOut = useRef(new Set<string>());
  const addEvent = (m: { id: number; date: string }, line: string) => {
    const k = `${m.id}\n${line}`;
    if (eventsOut.current.has(k)) return;
    eventsOut.current.add(k);
    const onceKey = newOnceKey();
    act(async () => {
      try {
        return await addEventFromMeetingNoteAction(fd({ meetingId: m.id, text: line, date: m.date, onceKey }));
      } finally {
        eventsOut.current.delete(k);
      }
    });
  };
  // ---- Autosave (23 Oct, Alex: as Training, Lifestyle and Nutrition): the words typed on a call go through one queue,
  // a moment after the typing stops or on leaving the field; the tab's status after its title says how it stands.
  const [refreshing, startRefresh] = useTransition();
  const reRead = () => startRefresh(() => router.refresh());
  const q = useSaveQueue(reRead);
  // The fields with words typed that haven't gone yet (their quiet moment still running).
  const [waiting, setWaiting] = useState<string[]>([]);
  // Words still waiting are not saved yet (as Nutrition's): Saving… until they have gone.
  const busy = q.saving || waiting.length > 0;
  const onWaiting = (key: string, on: boolean) => setWaiting((w) => (on ? (w.includes(key) ? w : [...w, key]) : w.includes(key) ? w.filter((k) => k !== key) : w));
  // While a save is on its way, failed, or its re-read is coming, what the server says is older than the screen.
  const hold = q.saving || q.failed || refreshing;
  const auto: Autosave = { hold, onWaiting };
  useHoldWhile(q.saving || q.failed || waiting.length > 0);
  const saveMeeting = (id: number, f: Record<string, string>) =>
    q.save(async () => {
      await updateMeetingAction(fd({ id, ...f }));
      return true;
    });
  // Compared by content: every refresh hands in new objects with the same
  // values, and resetting on those collapsed panels and threw work away.
  // Never while words wait or save: the screen is newer than the server then.
  const planKey = JSON.stringify([plan.upcoming, plan.alsoScheduled, plan.past]);
  const [seenPlan, setSeenPlan] = useState(planKey);
  if (seenPlan !== planKey && !hold && waiting.length === 0) {
    setSeenPlan(planKey);
    setMeetings([...(plan.upcoming ? [plan.upcoming] : []), ...plan.alsoScheduled, ...plan.past]);
  }
  // To focus on: the client's list as saved, and the call it came from, shown at once on a save (by content too: a
  // refresh is new objects).
  const focusKey = JSON.stringify([plan.focus?.goals ?? [], plan.focus?.meetingId ?? null]);
  const [seenFocus, setSeenFocus] = useState(focusKey);
  const [focusGoals, setFocusGoals] = useState<FocusGoalView[]>(plan.focus?.goals ?? []);
  const [focusFrom, setFocusFrom] = useState<number | null>(plan.focus?.meetingId ?? null);
  if (seenFocus !== focusKey && !hold && waiting.length === 0) {
    setSeenFocus(focusKey);
    setFocusGoals(plan.focus?.goals ?? []);
    setFocusFrom(plan.focus?.meetingId ?? null);
  }
  /** The lines as the list will be after an edit between calls: a goal kept with the same words keeps its tick (as setFocus does). */
  const keepTicks = (lines: string[]): FocusGoalView[] =>
    lines.map((text, i) => {
      const kept = focusGoals.find((g) => sameWords(g.text, text));
      return { id: kept?.id ?? -(i + 1), text, done: kept?.done ?? false };
    });
  /** The live list as typed, through the queue, straight to the client: on the past call that holds it (`holderId`), or in
   *  its own section while no completed call can. */
  const saveFocus = (lines: string[], holderId?: number) => {
    setFocusGoals(keepTicks(lines));
    if (holderId != null) setFocusFrom(holderId);
    q.save(async () => {
      await saveFocusAction(fd({ clientId, goals: JSON.stringify(lines), holderId }));
      return true;
    });
  };
  const [dlg, setDlg] = useState<Dlg>(null);
  // Messaging slides the chat in from the right (ChatPanel, 2 Oct).
  const openChat = useOpenChat();
  const close = () => setDlg(null);
  const patchMeeting = (id: number, f: Partial<DraftMeeting>) => setMeetings((prev) => prev.map((m) => (m.id === id ? { ...m, ...f } : m)));
  const byId = (id: number) => meetings.find((m) => m.id === id) ?? null;
  // What the coach owes here, done from the client's To do (24 Nov, Alex: "Build B"; was this tab's strip, 2 Nov): a call
  // they asked for (Book opens Schedule with their words as its topic), a call over and not marked completed (Mark
  // completed opens How did the call go?).
  useTodoHandlers("meetings", {
    act: (item) => {
      if (item.kind === "complete-call" && item.ref != null && byId(item.ref)) {
        setDlg({ kind: "complete", meetingId: item.ref });
        return true;
      }
      if (item.kind === "ask-call") {
        setDlg({ kind: "schedule", date: today, reschedule: null, topic: plan.request?.about });
        return true;
      }
      return false;
    },
  });
  // The calls still to come after this one in its series.
  const laterOf = (id: number) => {
    const m = byId(id);
    if (!m?.seriesId) return [];
    return meetings.filter((x) => x.seriesId === m.seriesId && x.id !== id && x.status === "scheduled" && (x.date > m.date || (x.date === m.date && x.time > m.time))).map((x) => x.id);
  };
  // Rescheduling a call of a series: how many come after it, and the series' rhythm read from its days.
  const restOf = (id: number): { count: number; every: number; first: boolean } | null => {
    const m = byId(id);
    const later = laterOf(id);
    if (!m || !later.length) return null;
    const first = !meetings.some((x) => x.seriesId === m.seriesId && x.id !== id && x.status === "scheduled" && !x.over && (x.date < m.date || (x.date === m.date && x.time < m.time)));
    const days = [m.date, ...later.map((x) => byId(x)!.date)].sort();
    const gaps = days.slice(1).map((d, i) => Math.round((parse(d).getTime() - parse(days[i]).getTime()) / (7 * 86400000))).filter((g) => g > 0);
    const snap = (g: number) => (g >= 3 ? 4 : g >= 2 ? 2 : 1);
    const tally = new Map<number, number>();
    gaps.forEach((g) => tally.set(snap(g), (tally.get(snap(g)) ?? 0) + 1));
    // The commonest; a tie goes to the longer gap.
    const every = [...tally].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 1;
    return { count: later.length, every, first };
  };
  // Delete a call's words (11 Nov, Alex: A of docs/boards/popup-anatomy-mockup.html): the call named as its row names it,
  // what is deleted with it and what stays, and the later calls of its series as the choice, their days grey under it.
  const deleteCallWords = (m: DraftMeeting) => {
    const name = (m.summaryTitle || m.topic).trim();
    const hasNotes = !!(m.prepNotes.trim() || m.meetingNotes.trim());
    const hasSummary = !!(m.summary.trim() || m.summaryTitle.trim());
    const goes = hasNotes && hasSummary ? "Its notes and summary are deleted with it." : hasSummary ? "Its summary is deleted with it." : hasNotes ? "Its notes are deleted with it." : "";
    const keeps = holder?.id === m.id && focusGoals.length ? `The goals you set on this call stay on ${firstName}’s Home.` : "";
    const later = laterOf(m.id)
      .map((id) => byId(id)!)
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
    const n = later.length;
    // Weekly when every later call is a week after the one before it: the weekday, then the days they run.
    const days = [m.date, ...later.map((x) => x.date)];
    const weekly = n > 0 && days.every((d, i) => i === 0 || Math.round((parse(d).getTime() - parse(days[i - 1]).getTime()) / 86400000) === 7);
    const span = n ? (n === 1 ? dayMonth(later[0].date) : `${dayMonth(later[0].date)} – ${dayMonth(later[n - 1].date)}`) : "";
    return {
      thing: { name: name || "Call", facts: [`${parse(m.date).toLocaleDateString("en-GB", { weekday: "short" })} ${dayMonth(m.date)}`, m.time, `${m.durationMinutes} min`] },
      title: name ? `Delete the call “${name}”?` : "Delete this call?",
      description: [goes, keeps, `${firstName} is told it’s cancelled.`].filter(Boolean).join(" "),
      tick: n ? (n === 1 ? "Also delete the next call" : `Also delete the next ${n} calls`) : null,
      tickSub: n ? (weekly ? `Every ${parse(later[0].date).toLocaleDateString("en-GB", { weekday: "long" })}, ${span}` : span) : undefined,
    };
  };

  // To come is what hasn't ended yet (2 Nov, Alex): a call that is over and never marked goes to Past calls, `To complete`
  // in rust for a week (the to-do strip at the top carries its Mark completed), then `Not completed`.
  // The day and time on a call's facts line, the zone only when the call is in another one than the coach's (11 Nov, B).
  const callWhen = (m: DraftMeeting) => {
    const day = parse(m.date).toLocaleDateString("en-GB", { weekday: "short" });
    const own = (m.tz || SERVER_TZ) === (plan.coachTz || SERVER_TZ);
    return `${day} ${m.time} – ${endTime(m.time, m.durationMinutes)}${own ? "" : ` ${zoneOf(m)}`}`;
  };
  const soonWords = (date: string) => {
    const n = Math.round((parse(date).getTime() - parse(today).getTime()) / 86400000);
    return n <= 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`;
  };
  // A call stays on top until it is marked completed (23 Nov, Alex: "I want it to always be there until I completed it";
  // a call that had ended dropped to Past calls before Finlay could set its goals). Over and not marked, it is the next
  // call, `To complete` in rust where how soon would be, Mark completed on it, for the week it is owed (toComplete,
  // callToComplete; Alex: "only the last week"); after that, or let go from the Feed, it goes to Past calls as Not completed.
  const isOver = (m: DraftMeeting) => m.over ?? m.date < today;
  const toCome = (m: DraftMeeting) => m.status === "scheduled" && (!isOver(m) || !!m.toComplete);
  const scheduled = meetings.filter(toCome).sort((a, b) => (a.date === b.date ? (a.time < b.time ? -1 : 1) : a.date < b.date ? -1 : 1));
  // A repeating call shows its next two (11 Nov, Alex: "they can check when the next call is", never six months of them):
  // the next one, and the one after it under Also scheduled, each moving up once the one before is completed or over.
  // The rest of the series stays in `meetings`, so changing what comes after still reaches it.
  const seenSeries = new Map<number, number>();
  const shown = scheduled.filter((m) => {
    if (m.seriesId == null) return true;
    const n = seenSeries.get(m.seriesId) ?? 0;
    seenSeries.set(m.seriesId, n + 1);
    return n < 2;
  });
  const upcoming = shown[0] ?? null;
  const also = shown.slice(1);
  const past = meetings.filter((m) => !toCome(m)).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.time < b.time ? 1 : -1));
  // To focus on (23 Oct, Alex: "deployed the moment I mark as completed this meeting, and then I can still edit it once it
  // goes down to past calls until I set a new sheet of to focus on on the next call"): the completed call the live list
  // came from, else the latest completed call, holds it (focusHolder, lib/focus.ts); its open row is where it is edited.
  const completedCalls = meetings.filter((m) => m.status === "completed").sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.time !== b.time ? (a.time < b.time ? 1 : -1) : b.id - a.id));
  const holder = completedCalls.find((m) => m.id === focusFrom) ?? completedCalls[0] ?? null;
  /** A call completed after this one: completing this one late leaves To focus on alone (newerCallDone in lib/focus.ts). */
  const startsAt = (m: DraftMeeting) => zonedToUtc(m.date, m.time, m.tz || SERVER_TZ).getTime();
  const supersededBy = (m: DraftMeeting) => completedCalls.some((c) => c.id !== m.id && (startsAt(c) !== startsAt(m) ? startsAt(c) > startsAt(m) : c.id > m.id));
  /** A call still to come: the next list as drafted on its To focus on tab, kept with the call and never sent. */
  const saveDraft = (id: number, lines: string[]) => {
    patchMeeting(id, { focusDraft: lines });
    q.save(async () => {
      await saveFocusDraftAction(fd({ meetingId: id, goals: JSON.stringify(lines) }));
      return true;
    });
  };
  // None open at first (21 Oct, Alex): a row opens when it is clicked.
  const [openPast, setOpenPast] = useState<number | null>(null);
  // The month's dots: what came from the server, with what was done here on top.
  const dots: DraftDot[] = [...plan.dots.filter((d) => !d.mine || meetings.some((m) => m.date === d.date && m.time === d.time && m.status !== "cancelled")), ...meetings.filter((m) => m.id < 0 && m.status !== "cancelled").map((m) => ({ date: m.date, time: m.time, durationMinutes: m.durationMinutes, name: firstName, topic: m.topic, mine: true, completed: m.status === "completed" }))];

  // ---- A call still to come, as the next call shows it (21 Oct, Alex: an Also scheduled row opens on the same): its title
  // typed in place, when, its link, and the notes one at a time. In a row the tile, the eyebrow and when are the row's own.
  const [tabs, setTabs] = useState<Record<number, "prep" | "meeting" | "summary" | "focus">>({});
  const [openAlso, setOpenAlso] = useState<number | null>(null);
  // The tile, the title (its time after it), the link, ⋯ (23 Oct, Alex: no length or how soon on the right).
  const aGrid = { gridTemplateColumns: "44px minmax(200px, 1fr) auto 32px", columnGap: 24 } as const;
  /** The call's link on its row: the link's mark, which joins the call (2 Nov, Alex: it shows there is a link; no URL on
   *  the page, 25 Oct); none yet, nothing, Add a link being in ⋯ with Edit link (2 Nov, Alex: a pill on every row was too much).
   *  A call with its own room in its place (3 Dec, Alex: docs/boards/call-room-before-mockup.html): the room's mark until
   *  it opens, then Join (and "Alex is in"). */
  const linkControl = (m: DraftMeeting) =>
    m.room && !m.link ? (
      <RoomJoin clientId={clientId} firstName={firstName} m={{ id: m.id, date: m.date, time: m.time, tz: m.tz, durationMinutes: m.durationMinutes, status: m.status, room: m.room }} />
    ) : m.link ? (
      <a className="rt-linkmark" href={m.link} target="_blank" rel="noopener noreferrer" title="Join call" aria-label="Join call">
        <LinkIcon />
      </a>
    ) : null;
  const callBody = (m: DraftMeeting) => {
    const tab = tabs[m.id] ?? "prep";
    return (
      <>
        <div className="rt-body rt-notes">
          {/* Prep notes and meeting notes are the coach's own; the summary is what the client gets on Home once the call is
              completed; To focus on (23 Oct, Alex) is the next list for the top of their Home, a draft kept with the call
              until it is completed (the live one is on the past call that holds it). A quiet list on the left, the one
              picked on the right (11 Nov, Alex: B of docs/boards/next-call-mockup.html), no counts or hints beside them. */}
          <div className="rt-notes-nav" role="tablist" aria-label="Notes" aria-orientation="vertical">
            {(["prep", "meeting", "summary", "focus"] as const).map((t) => (
              <button key={t} type="button" role="tab" className={tab === t ? "on" : ""} aria-selected={tab === t} onClick={() => setTabs((x) => ({ ...x, [m.id]: t }))}>
                {t === "prep" ? "Prep notes" : t === "meeting" ? "Meeting notes" : t === "summary" ? `Summary for ${firstName}` : "To focus on"}
              </button>
            ))}
          </div>
          <div className="rt-notes-pane" role="tabpanel">
          {tab === "focus" ? (
            // What was set last time beside it, greyed as the past is (2 Nov, Alex: "I want to be able to see what we wrote
            // down last time"): the client's live list, dated by the call that set it. None yet: the lines alone.
            <div className={`rt-focus-split${focusGoals.length ? "" : " alone"}`}>
              <FocusLines key={`f${m.id}`} goals={m.focusDraft.map((text, i) => ({ id: -(i + 1), text, done: false }))} onSave={(lines) => saveDraft(m.id, lines)} auto={auto} name={`draft${m.id}`} samples={!focusGoals.length} />
              {focusGoals.length > 0 && (
                <div className="rt-focus-last" aria-label="To focus on, last time">
                  <span className="rt-focus-last-head">
                    Last time
                    {holder && (
                      <>
                        <Sep />
                        {dayMonth(holder.date)}
                      </>
                    )}
                  </span>
                  <ul>
                    {focusGoals.map((g) => (
                      <li key={g.id}>
                        <i aria-hidden="true" />
                        {g.text}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : tab === "prep" ? (
            <PrepNotes
              key={`p${m.id}`}
              value={m.prepNotes}
              auto={auto}
              name={`prep${m.id}`}
              onSave={(v) => {
                patchMeeting(m.id, { prepNotes: v });
                saveMeeting(m.id, { prepNotes: v });
              }}
            />
          ) : tab === "meeting" ? (
            <PrepNotes
              key={`m${m.id}`}
              label="Meeting notes"
              value={m.meetingNotes}
              auto={auto}
              name={`notes${m.id}`}
              onSave={(v) => {
                patchMeeting(m.id, { meetingNotes: v });
                saveMeeting(m.id, { meetingNotes: v });
              }}
            />
          ) : (
            <PastBody
              key={`s${m.id}`}
              bare
              m={m}
              firstName={firstName}
              auto={auto}
              onSend={(f) => {
                patchMeeting(m.id, f);
                saveMeeting(m.id, f);
              }}
              onAddEvent={(line) => addEvent(m, line)}
            />
          )}
          </div>
        </div>
      </>
    );
  };

  // A call still to come as a row (21 Oct, Alex): the date tile, its title with its time and the chevron after it, its
  // link on the right (23 Oct, Alex: where its length and how soon were), ⋯; open, the call's body under it. The next call and Also scheduled are both this.
  const [nextOpen, setNextOpen] = useState(true);
  // A press on the title's words that ends somewhere else on the row; and where the keyboard goes after a fold, as the
  // button it pressed is swapped for its twin.
  const typingTitle = useRef(false);
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    const want = refocus.current;
    if (!want) return;
    refocus.current = null;
    const [kind, id] = want.split("-");
    document.querySelector<HTMLElement>(kind === "fold" ? `[data-call-fold="${id}"]` : `[data-call-title="${id}"]`)?.focus();
  });
  const callRow = (m: DraftMeeting, isOpen: boolean, toggle: () => void) => (
    <div key={m.id} id={`call-${m.id}`} className={`rd-row rt-arow${isOpen ? " open" : ""}`}>
      {/* A click anywhere opens it; for the keyboard the title is the button, ⋯ its sibling (no controls nested in a button). */}
      <div
        className="rd-row-main"
        style={aGrid}
        onClick={() => {
          // A drag that selected words (the title typed in place) is no click on the row.
          if (typingTitle.current || window.getSelection()?.toString()) {
            typingTitle.current = false;
            return;
          }
          toggle();
        }}
      >
        <span className="rt-tile">
          <small>{monthCap(m.date)}</small>
          <b>{dayNum(m.date)}</b>
        </span>
        <span className="rd-ex">
          <span className="rd-ex-name rt-call rt-call-two">
            {isOpen ? (
              // Open, the title is typed in place (11 Nov, Alex: B, the title said once): the words go a moment after the
              // typing stops; the chevron alone folds it.
              <span
                className="rt-headline"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).tagName === "INPUT") typingTitle.current = true;
                }}
              >
                <TopicField key={`t${m.id}`} value={m.topic} auto={auto} name={`topic${m.id}`} onType={(v) => patchMeeting(m.id, { topic: v })} onSend={(v) => saveMeeting(m.id, { topic: v.trim() })} />
                <button type="button" className="rd-row-hit rt-foldhit" data-call-fold={m.id} aria-expanded aria-label="Fold the call" onClick={toggle} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (refocus.current = `title-${m.id}`)}>
                  <Fold open />
                </button>
              </span>
            ) : (
              <button type="button" className="rd-row-hit" data-call-title={m.id} aria-expanded={false} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (refocus.current = `fold-${m.id}`)}>
                <CallTitle m={m} tag={false} />
                <Fold open={false} />
              </button>
            )}
            <span className="rt-callfacts">
              <KindTag kind={m.kind} />
              {m.time && (
                <>
                  <Sep />
                  {callWhen(m)}
                </>
              )}
              <Sep />
              {isOver(m) ? <span className="rt-due">To complete</span> : soonWords(m.date)}
            </span>
          </span>
        </span>
        <span className="rt-linkslot" onClick={(e) => e.stopPropagation()}>
          {linkControl(m)}
          {/* The next call's one button that commits sits on its own row (2 Nov, Alex: over the card it read as the page's). */}
          {m.id === upcoming?.id && (
            <button type="button" className="trn-pill" onClick={() => setDlg({ kind: "complete", meetingId: m.id })}>
              <CheckIcon /> Mark completed
            </button>
          )}
        </span>
        <span className="rd-row-more" onClick={(e) => e.stopPropagation()}>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger className="trn-row-more" aria-label={`More for ${m.topic || "call"}`}>
              <MoreIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="pb-menu">
              <DropdownMenuItem onSelect={() => setDlg({ kind: "schedule", date: m.date, reschedule: m })}>
                <CalendarIcon /> Reschedule
              </DropdownMenuItem>
              {/* Rooms on for the client (3 Dec, Alex: docs/calls-plan.md, "The switch"): every new call is a room, so no Add
                  a link; a call booked with one keeps Edit link, where taking it off makes it a room. */}
              {(!plan.rooms || m.link) && (
                <DropdownMenuItem onSelect={() => setDlg({ kind: "link", meetingId: m.id })}>
                  {m.link ? <PencilIcon /> : <PlusIcon />} {m.link ? "Edit link" : "Add a link"}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setDlg({ kind: "delete", meetingId: m.id })}>
                <TrashIcon /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      </div>
      <RowFold open={isOpen} className="rt-rowbody">{callBody(m)}</RowFold>
    </div>
  );
  // A link lands on its call (#call-<id>: the Feed's and the rail's Complete, 2 Nov): the row opens, comes to the middle
  // and is lit; on arrival and on a new # only (design rules 8, 9).
  const listsRef = useRef({ upcoming, past });
  useEffect(() => {
    listsRef.current = { upcoming, past };
  });
  useEffect(() => {
    let cancel: (() => void) | null = null;
    const arrive = () => {
      const id = Number(/^#call-(\d+)$/.exec(window.location.hash)?.[1]);
      if (!id) return;
      const l = listsRef.current;
      if (l.upcoming?.id === id) setNextOpen(true);
      else if (l.past.some((m) => m.id === id)) setOpenPast(id);
      else setOpenAlso(id);
      cancel?.();
      cancel = landOnSoon(() => document.getElementById(`call-${id}`));
    };
    arrive();
    window.addEventListener("hashchange", arrive);
    return () => {
      window.removeEventListener("hashchange", arrive);
      cancel?.();
    };
  }, []);
  // The kind of call in a column of its own by Status (21 Oct, Alex: so it always lines up), its tag the column's width.
  // Past calls are a log (27 Oct, Alex): the kind is its icon before the call, no Type column.
  // The date column is the whole list's logDateWidth and its chevron's 22px, as every log (16 Nov, Alex: the audit; was a
  // fixed 150px); the opened summary's tab in follows it (--rt-date, meetings.css).
  const pDateW = logDateWidth(past.map((m) => m.date)) + 22;
  const pGrid = { gridTemplateColumns: `${pDateW}px minmax(200px, 1fr) 130px 32px`, columnGap: 24 } as const;

  return (
    // Built as the track tabs are (21 Oct, Alex): Training's header, each section's title on the page and its content in one hairline card.
    <div className="rd trn rls rt">
      {/* ---- Header. */}
      <header className="trn-head bare">
        <div className="trn-head-main">
          <span className="trn-eyebrow">Meetings</span>
          <div className="trn-name-row">
            <h1 className="trn-name">{firstName}&rsquo;s calls</h1>
            {/* The tab's one save status after its title, as Training's (23 Oct, Alex): the shared part (6 Nov, Alex: admin
                audit; was written here by hand). */}
            <SaveStatus busy={busy} failed={q.failed} onRetry={q.retry} />
          </div>
        </div>
        <div className="trn-head-actions">
          {/* White pills, as Training's Phase goals and Note (21 Oct, Alex: the black ones were heavy). */}
          {/* A new call opens on today, in the month you are in (22 Nov, Alex: it opened on the last day scheduled, January). */}
          <button type="button" className="trn-pill" onClick={() => setDlg({ kind: "schedule", date: today, reschedule: null })}>
            <CalendarIcon /> Schedule a meeting
          </button>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger className="trn-more" aria-label="More for meetings">
              <MoreIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="pb-menu">
              <DropdownMenuItem onSelect={() => (openChat ? openChat() : setDlg({ kind: "message", label: "Meetings" }))}>
                <ChatIcon /> Message about meetings
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* ---- The next call. Nothing booked: no card (Schedule a meeting is where one gets booked). */}
      {upcoming && (
        <section className="rls-section">
          <div className="trn-weekhead">
            <div>
              <h2>Next call</h2>
            </div>
          </div>
          {/* The same row as Also scheduled (21 Oct, Alex: the two exactly alike), open at first. */}
          <div className="rls-card rt-card rt-calls">
            <div className="rd-rows">{callRow(upcoming, nextOpen, () => setNextOpen((o) => !o))}</div>
          </div>
        </section>
      )}

      {/* ---- Goals set with no completed call to hold them (set before a call was ever completed): the list on its own, to
          see the client's ticks, edit or clear it. Once a call is completed, its row in Past calls holds the list. */}
      {!holder && focusGoals.length > 0 && (
        <section className="rls-section">
          <div className="trn-weekhead">
            <div>
              <h2>To focus on</h2>
            </div>
          </div>
          <div className="rls-card rt-card rt-focus-card">
            <FocusLines key={`focus-${clientId}`} goals={focusGoals} onSave={saveFocus} auto={auto} name="focus" />
          </div>
        </section>
      )}

      {/* ---- Also scheduled: a row a call; it opens on what the next call has (21 Oct, Alex): its title to type, its link, its notes. */}
      {also.length > 0 && (
        <section className="rls-section">
          <div className="trn-weekhead">
            <div>
              <h2>Also scheduled</h2>
            </div>
          </div>
          <div className="rls-card rt-card rt-calls">
            <div className="rd-rows">
              {also.map((m) => callRow(m, openAlso === m.id, () => setOpenAlso((x) => (x === m.id ? null : m.id))))}
            </div>
          </div>
        </section>
      )}

      {/* ---- Past calls. */}
      <section className="rls-section">
        <div className="trn-weekhead">
          <div>
            <h2>Past calls</h2>
          </div>
        </div>
        {/* One list row (6 Nov, Alex): the full-width row, as the calls above and the Feed (rt-log, meetings.css). */}
        <div className="rls-card rt-card rt-log">
          {past.length === 0 ? (
            // The shared empty word (6 Nov, Alex: admin audit; was Meetings' rt-none).
            <p className="rls-none">None yet</p>
          ) : (
            <div className="rd-rows" style={{ "--rt-date": `${pDateW}px` } as React.CSSProperties}>
              <div className="rd-cols" aria-hidden="true" style={pGrid}>
                <span>Date</span>
                <span>Call</span>
                <span>Status</span>
                <span />
              </div>
              {past.map((m) => {
                const isOpen = openPast === m.id;
                // A call over, never marked and let go (a week on): Not completed, never "Scheduled" in the past.
                const st = m.status === "scheduled" ? (m.toComplete ? TO_COMPLETE : NOT_COMPLETED) : STATUS[m.status];
                return (
                  <div key={m.id} id={`call-${m.id}`} className={`rd-row rn-day${isOpen ? " open" : ""}`}>
                    {/* A click anywhere opens it; for the keyboard the date is the button, ⋯ its sibling. */}
                    <div className="rd-row-main" style={pGrid} onClick={() => setOpenPast((x) => (x === m.id ? null : m.id))}>
                      <span className="rd-ex">
                        <span className="rd-ex-name">
                          <button type="button" className="rd-row-hit" aria-expanded={isOpen}>
                            <span className="rd-logdate">{logDate(m.date)}</span>
                            <Fold open={isOpen} />
                          </button>
                        </span>
                      </span>
                      <span className="rd-ex">
                        <span className="rd-ex-name rt-call">
                          {/* The kind as its icon in its colour, Activity's own drawing (27 Oct, Alex; 16 Nov, the audit). */}
                          <KindMark mark="meetings" call={m.kind} />
                          <CallTitle m={m} tag={false} />
                        </span>
                      </span>
                      <span>
                        <span className={`trn-state rt-st ${st.cls}`}>{st.text}</span>
                      </span>
                      <span className="rd-row-more" onClick={(e) => e.stopPropagation()}>
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger className="trn-row-more" aria-label={`More for ${m.topic || "call"}`}>
                            <MoreIcon />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="pb-menu">
                            {m.status === "scheduled" && (
                              <DropdownMenuItem onSelect={() => setDlg({ kind: "complete", meetingId: m.id })}>
                                <CheckIcon /> Mark completed
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem onSelect={() => (openChat ? openChat() : setDlg({ kind: "message", label: `${m.topic || "Check-in call"} on ${dayMonth(m.date)}` }))}>
                              <ChatIcon /> Message about this call
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => setDlg({ kind: "delete", meetingId: m.id })}>
                              <TrashIcon /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </span>
                    </div>
                    <RowFold open={isOpen}>
                      <PastBody
                        m={m}
                        firstName={firstName}
                        auto={auto}
                        onSend={(f) => {
                          patchMeeting(m.id, f);
                          saveMeeting(m.id, f);
                        }}
                        onAddEvent={(line) => addEvent(m, line)}
                        focus={
                          // The call holding the live list: typed in place, straight to the client, until the next call
                          // is completed. An older call: the list it set, as it ended, read only. None set: nothing.
                          m.id === holder?.id ? (
                            <FocusLines key={`hf${m.id}`} goals={focusGoals} onSave={(lines) => saveFocus(lines, m.id)} auto={auto} name={`focus${m.id}`} />
                          ) : m.focusSet?.length ? (
                            <FocusRecord goals={m.focusSet} />
                          ) : null
                        }
                      />
                    </RowFold>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ---- Dialogs. One open at a time. */}
      <Dialog open={dlg != null} onOpenChange={(o) => !o && close()}>
        {dlg?.kind === "message" && (
          <MessageDialog
            firstName={firstName}
            label={dlg.label}
            onSend={(text) => {
              const label = dlg.label;
              const f = fd({ clientId, text, nonce: newOnceKey() });
              close();
              act(() => sendChatMessageAction(f));
              toast.success("Sent", { description: `${firstName} gets it on Home, about ${label}.` });
            }}
          />
        )}
        {dlg?.kind === "schedule" && (
          <ScheduleDialog
            date={dlg.date}
            reschedule={dlg.reschedule}
            rest={dlg.reschedule ? restOf(dlg.reschedule.id) : null}
            onDelete={dlg.reschedule ? () => setDlg({ kind: "delete", meetingId: dlg.reschedule!.id }) : undefined}
            initialTopic={dlg.topic ?? ""}
            lastLink={plan.lastLink}
            rooms={!!plan.rooms}
            coachTz={plan.coachTz ?? null}
            dots={dots}
            today={today}
            onSave={(v) => {
              if (dlg.reschedule && v.scope === "rest") {
                // The call and the later ones of its series, moved together: each its place in the rhythm from the new day.
                const ids = [dlg.reschedule.id, ...laterOf(dlg.reschedule.id).map((id) => byId(id)!).sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date))).map((m) => m.id)];
                const oldTopic = dlg.reschedule.topic;
                const oldLink = dlg.reschedule.link ?? null;
                ids.forEach((id, i) => {
                  const was = byId(id);
                  patchMeeting(id, {
                    date: addDaysIso(v.date, i * v.repeatWeeks * 7),
                    time: v.time,
                    tz: v.tz,
                    durationMinutes: v.durationMinutes,
                    ...(i === 0 || (was?.link ?? null) === oldLink ? { link: v.link, provider: v.link ? (providerOf(v.link) ?? "Join call") : "", host: v.link ? new URL(v.link).hostname : "" } : {}),
                    ...(i === 0 || was?.topic === oldTopic ? { topic: v.topic } : {}),
                    over: undefined,
                    toComplete: false,
                    kind: v.meetingType,
                  });
                });
                act(() => moveMeetingSeriesAction(fd({ id: dlg.reschedule!.id, date: v.date, time: v.time, tz: v.tz, durationMinutes: v.durationMinutes, topic: v.topic, link: v.link ?? "", meetingType: v.meetingType, repeatWeeks: v.repeatWeeks })));
              } else if (dlg.reschedule) {
                // Moved: whether it is over is worked out afresh from its new day (the server's flags were for the old one).
                patchMeeting(dlg.reschedule.id, { ...v, over: undefined, toComplete: false, kind: v.meetingType, provider: v.link ? (providerOf(v.link) ?? "Join call") : "", host: v.link ? new URL(v.link).hostname : "" });
                act(() => updateMeetingAction(fd({ id: dlg.reschedule!.id, date: v.date, time: v.time, tz: v.tz, durationMinutes: v.durationMinutes, topic: v.topic, link: v.link ?? "", meetingType: v.meetingType })));
              } else {
                const onceKey = newOnceKey();
                act(() => addMeetingAction(fd({ clientId, date: v.date, time: v.time, tz: v.tz, durationMinutes: v.durationMinutes, topic: v.topic, link: v.link ?? "", repeatWeeks: v.repeatWeeks, count: v.count, meetingType: v.meetingType, onceKey })));
              }
              close();
            }}
          />
        )}
        {dlg?.kind === "link" && byId(dlg.meetingId) && (
          <LinkDialog
            value={byId(dlg.meetingId)!.link ?? ""}
            onSave={(link) => {
              patchMeeting(dlg.meetingId, { link: link || null, provider: link ? (providerOf(link) ?? "Join call") : "", host: link ? new URL(link).hostname : "" });
              const id = dlg.meetingId;
              close();
              act(() => updateMeetingAction(fd({ id, link })));
            }}
          />
        )}
        {dlg?.kind === "complete" && byId(dlg.meetingId) && (
          <CompleteDialog
            firstName={firstName}
            value={byId(dlg.meetingId)!.summary}
            title={byId(dlg.meetingId)!.summaryTitle}
            // The call's own draft (its To focus on tab), else the live list as it is.
            goals={byId(dlg.meetingId)!.focusDraft.length ? byId(dlg.meetingId)!.focusDraft : focusGoals.map((g) => g.text)}
            focus={!supersededBy(byId(dlg.meetingId)!)}
            onComplete={(summary, summaryTitle, lines) => {
              const id = dlg.meetingId;
              // Completed late, after a newer call (2 Nov): the call alone, To focus on as the newer call left it.
              if (supersededBy(byId(id)!)) {
                patchMeeting(id, { status: "completed", summary, summaryTitle, focusDraft: [] });
                setOpenPast(id);
                close();
                act(() => completeMeetingAction(fd({ id, summary, summaryTitle, withFocus: 1 })));
                return;
              }
              // To focus on goes with the call, at once (23 Oct, Alex: "every time this is set on a new call the old ones
              // get overridden"): the lines replace the whole list, every tick reset, the same words too. The call holds
              // it from now; the call that held it keeps it as it ended, ticks and all.
              if (holder && holder.id !== id && (plan.focus || focusGoals.length)) patchMeeting(holder.id, { focusSet: focusGoals.length ? focusGoals.map(({ text, done }) => ({ text, done })) : null });
              patchMeeting(id, { status: "completed", summary, summaryTitle, focusDraft: [], focusSet: lines.length ? lines.map((text) => ({ text, done: false })) : null });
              setFocusGoals(lines.map((text, i) => ({ id: -(i + 1), text, done: false })));
              setFocusFrom(id);
              setOpenPast(id);
              close();
              act(async () => {
                await completeMeetingAction(fd({ id, summary, summaryTitle, withFocus: 1 }));
                await saveFocusAction(fd({ clientId, meetingId: id, fromCall: 1, goals: JSON.stringify(lines) }));
              });
            }}
          />
        )}
        {dlg?.kind === "delete" && byId(dlg.meetingId) && (
          <ConfirmDialog
            {...deleteCallWords(byId(dlg.meetingId)!)}
            confirm="Delete"
            danger
            onConfirm={(also) => {
              const gone = new Set([dlg.meetingId, ...(also ? laterOf(dlg.meetingId) : [])]);
              setMeetings((prev) => prev.filter((m) => !gone.has(m.id)));
              const id = dlg.meetingId;
              close();
              act(() => removeMeetingAction(fd({ id, following: also ? "1" : "" })));
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

/** How a field saves itself: the queue's state (`hold`: a save on its way, failed, or its re-read still coming, so the
 *  server's words are older than the screen's) and the fields with words still waiting for their quiet moment. */
type Autosave = { hold: boolean; onWaiting: (name: string, on: boolean) => void };

/** Words that save themselves (23 Oct, Alex: Meetings as the track tabs). What is typed stays in the field and goes a
 *  moment after the typing stops, on leaving the field, or as the row closes or the tab switches. The saved words come in
 *  only while the field is left and nothing is on its way, so a save coming back never moves or trims what is being
 *  typed. `typed`: typed since the field was entered (the note's line shows). */
function useAutoText(saved: string, onSend: (v: string) => void, { hold, onWaiting }: Autosave, name: string) {
  const [text, setText] = useState(saved);
  const [focused, setFocused] = useState(false);
  const [typed, setTyped] = useState(false);
  const [seen, setSeen] = useState(saved);
  if (seen !== saved && !focused && !hold) {
    setSeen(saved);
    setText(saved);
  }
  const now = useRef(text);
  const send = useRef(onSend);
  const wait = useRef(onWaiting);
  useEffect(() => {
    now.current = text;
    send.current = onSend;
    wait.current = onWaiting;
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!dirty.current) return;
    dirty.current = false;
    wait.current(name, false);
    send.current(now.current);
  };
  // The row closing or the tab switching with words still waiting: they go now.
  useEffect(
    () => () => flush(),
    // Unmount only; the refs hold what is current.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  return {
    text,
    typed,
    focused,
    bind: {
      value: text,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const v = e.target.value;
        setText(v);
        setTyped(true);
        now.current = v;
        dirty.current = true;
        wait.current(name, true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(flush, QUIET_MS);
      },
      onFocus: () => setFocused(true),
      onBlur: () => {
        setFocused(false);
        setTyped(false);
        flush();
      },
    },
  };
}

/** The call's topic, typed in place on its band; the row's title follows each key (`onType`), Enter leaves it. */
function TopicField({ value, auto, name, onType, onSend }: { value: string; auto: Autosave; name: string; onType: (v: string) => void; onSend: (v: string) => void }) {
  const f = useAutoText(value, onSend, auto, name);
  return (
    <input
      className="rt-topic"
      {...f.bind}
      onChange={(e) => {
        f.bind.onChange(e);
        onType(e.target.value);
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      placeholder="Topic"
      aria-label="Topic"
    />
  );
}

/** The coach's prep notes (or meeting notes) on a call: words on the page, no box; the line comes up once something is
 *  typed (as every note), and the words save themselves (23 Oct, Alex: no Cancel or Save). */
function PrepNotes({ value, onSave, auto, name, label = "Prep notes" }: { value: string; onSave: (v: string) => void; auto: Autosave; name: string; /** "Prep notes" or "Meeting notes": both the coach's own. */ label?: string }) {
  const f = useAutoText(value, (v) => onSave(v.trim()), auto, name);
  return (
    <div className="rt-note">
      <textarea className={`rt-note-text${f.typed ? " typed" : ""}`} {...f.bind} placeholder="What to cover, what to ask, what changed since last time…" aria-label={label} />
    </div>
  );
}

/** To focus on (23 Oct, Alex), three lines, Phase goals' look: a dot and a clean line each (bullet points, nothing for the
 *  client to tick); typed in place, saved by itself as the list is left. The live list on the past call that holds it: it
 *  is news on the client's Home and phone, and half a goal shouldn't be. A call still to come drafts the next list with it. */
function FocusLines({ goals, onSave, auto: { hold, onWaiting }, name, samples = true }: { goals: FocusGoalView[]; onSave: (lines: string[]) => void; auto: Autosave; name: string; /** Sample goals in the empty lines; off beside last time's list, which is the grey one (2 Nov). */ samples?: boolean }) {
  const saved = goals.map((g) => g.text);
  const savedKey = saved.join("\n");
  const [rows, setRows] = useState(() => fillFocus(saved));
  const [focused, setFocused] = useState(false);
  // The saved list comes in by content (never on a refresh's new objects), and only while the list is left and nothing is
  // on its way, so a line being typed never jumps.
  const [seen, setSeen] = useState(savedKey);
  if (seen !== savedKey && !focused && !hold) {
    setSeen(savedKey);
    if (rows.join("\n") !== fillFocus(saved).join("\n")) setRows(fillFocus(saved));
  }
  const now = useRef(rows);
  const savedNow = useRef(savedKey);
  const send = useRef(onSave);
  const wait = useRef(onWaiting);
  useEffect(() => {
    now.current = rows;
    savedNow.current = savedKey;
    send.current = onSave;
    wait.current = onWaiting;
  });
  const dirty = useRef(false);
  /** The list is left, closed, or Enter on its last line: the lines go then, never on a pause. */
  const flush = () => {
    if (!dirty.current) return;
    const lines = focusLines(now.current);
    dirty.current = false;
    wait.current(name, false);
    if (lines.join("\n") !== savedNow.current) send.current(lines);
  };
  useEffect(
    () => () => flush(),
    // Unmount only; the refs hold what is current.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const change = (i: number, v: string) => {
    const next = now.current.map((x, j) => (j === i ? v : x));
    setRows(next);
    now.current = next;
    dirty.current = true;
    wait.current(name, true);
  };
  return (
    <div className="rt-focus">
      <ul
        className="rt-focus-list"
        aria-label="To focus on"
        onFocus={() => setFocused(true)}
        onBlur={(e) => {
          // The window losing focus (another app or browser tab) keeps the line focused: half a goal doesn't go.
          if (document.activeElement === e.target) return;
          // Moving between its lines is still in the list.
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setFocused(false);
          flush();
        }}
      >
        {rows.map((g, i) => {
          const typed = g.trim().replace(/\s+/g, " ") !== (saved[i] ?? "");
          return (
            <li key={i} className={g.trim() ? "" : "empty"}>
              <i className="rt-focus-dot" aria-hidden="true" />
              <input
                value={g}
                maxLength={FOCUS_CHARS}
                onChange={(e) => change(i, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  const next = e.currentTarget.closest("li")?.nextElementSibling?.querySelector("input") as HTMLInputElement | null;
                  if (next) next.focus();
                  else flush();
                }}
                className={typed ? "typed" : undefined}
                placeholder={samples ? FOCUS_SAMPLES[i] : undefined}
                aria-label={`Goal ${i + 1}`}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A call's summary for the client: under the next call the words alone; on a past call its one-line title over them.
 *  Both save themselves (23 Oct, Alex). */
function PastBody({ m, firstName, onSend, auto, bare, onAddEvent, focus }: { m: DraftMeeting; firstName: string; onSend: (f: { summary: string } | { summaryTitle: string }) => void; auto: Autosave; /** Under the next call: no label or title of its own. */ bare?: boolean; /** A saved line of the recap as an event on the client's plan (9 Oct). */ onAddEvent?: (line: string) => void; /** A past call's To focus on (23 Oct, Alex), under its summary: the live list on the call that holds it, else the list it set. */ focus?: React.ReactNode }) {
  const recap = useAutoText(m.summary, (v) => onSend({ summary: v.trim() }), auto, `summary${m.id}`);
  // The title starts as the call's name (the Meetings screen's subheading), unless the coach wrote one. Bare (a call still
  // to come) has no title field: it is never typed, so never sent.
  // Typed and put back as it was, nothing goes (the call's name would become a title of its own).
  const shownTitle = m.summaryTitle || m.topic || "Check-in call";
  const title = useAutoText(shownTitle, (v) => {
      if (v.trim() !== shownTitle.trim()) onSend({ summaryTitle: v.trim() });
    }, auto, `title${m.id}`);
  // The saved lines as events once the summary is left and saved, so typing never brings them in and out under it.
  const settled = !recap.focused && recap.text.trim() === m.summary.trim();
  return (
    <div className={`rt-past${bare ? " bare" : ""}`}>
      {!bare && <span className="rt-past-label">Summary for {firstName}</span>}
      {!bare && <input className="rt-recap-title" {...title.bind} maxLength={80} placeholder="A one-line title" aria-label="Recap title" />}
      <textarea className={`rt-note-text${recap.typed ? " typed" : ""}${bare ? "" : " short"}`} {...recap.bind} placeholder={`What you covered and what ${firstName} agreed to…`} aria-label={`Summary for ${firstName}`} />
      {/* The saved lines, each one an event on the client's plan in a click (9 Oct): a trip they mentioned, a supplement to start. */}
      {onAddEvent && settled && !agreedPoints(m.summary).prose && agreedPoints(m.summary).points.length > 0 && (
        <ul className="rt-lines" aria-label="Agreed points">
          {agreedPoints(m.summary).points.map((line, i) => (
            <li key={i} className="dlh-line">
              <span>{line}</span>
              <button type="button" className="rt-addev" onClick={() => onAddEvent(line)}>
                <PlusIcon /> Add as event
              </button>
            </li>
          ))}
        </ul>
      )}
      {focus && (
        <>
          <span className="rt-past-label rt-focus-label">To focus on</span>
          {focus}
        </>
      )}
    </div>
  );
}

/** The list an older call set (23 Oct, Alex), read only: a dot and its words each, as the call holding the list draws it
 *  (bullet points, nothing ticked; the stored ticks stay unused). */
function FocusRecord({ goals }: { goals: FocusSet }) {
  return (
    <ul className="rt-focus-list read" aria-label="To focus on">
      {goals.map((g, i) => (
        <li key={i}>
          <i className="rt-focus-dot" aria-hidden="true" />
          <span className="rt-focus-words">{g.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** The month at a glance: this client's calls, everyone else's, and the picked day's bookings under it. The phase pop-up's
 *  calendar (MonthRange, 21 Oct, Alex: one calendar, a week per wheel step), the picked day in ink, the calls as dots. */
function MiniCalendar({ today, selected, dots, onPick, series = [], moving = null }: { today: string; selected: string; dots: DraftDot[]; onPick: (d: string) => void; /** A repeating call's later days, lit on the month (11 Nov, Alex). */ series?: string[]; /** Rescheduling (11 Nov, Alex: A of docs/boards/reschedule-which-call-mockup.html): the call being moved, its day now and where it goes. */ moving?: { id: number; from: string; time: string; durationMinutes: number; label: string } | null }) {
  const later = new Set(series);
  const [cursor, setCursor] = useState(() => (selected || today).slice(0, 7));
  // A day typed into the Date field brings its month up (a click on the month leaves the weeks where they are).
  const [shown, setShown] = useState(selected);
  if (shown !== selected) {
    setShown(selected);
    if (/^\d{4}-\d{2}-\d{2}$/.test(selected)) setCursor(selected.slice(0, 7));
  }
  const byDate = new Map<string, DraftDot[]>();
  dots.forEach((d) => byDate.set(d.date, [...(byDate.get(d.date) ?? []), d]));
  // The call being moved is drawn where it lands, lit, never as well where it was.
  const isMoving = (d: DraftDot) => moving != null && (d.id === moving.id || (d.id == null && d.mine && d.date === moving.from && d.time === moving.time));
  const movingRow: (DraftDot & { moving?: boolean }) | null = moving ? { date: selected, time: moving.time, durationMinutes: moving.durationMinutes, name: "", topic: moving.label, mine: true, completed: false, moving: true } : null;
  const onDay: (DraftDot & { moving?: boolean })[] = [...(byDate.get(selected) ?? []).filter((d) => !isMoving(d)), ...(movingRow ? [movingRow] : [])].sort((a, b) => (a.time < b.time ? -1 : 1));
  return (
    <div className="rt-cal">
      <MonthRange
        from={selected}
        to={selected}
        onPick={onPick}
        planned={[]}
        cursor={cursor}
        setCursor={setCursor}
        today={today}
        plain
        legend={null}
        marks={(d) => {
          const list = byDate.get(d);
          const lit = later.has(d) && d !== selected;
          const from = moving != null && d === moving.from && d !== selected;
          const dotsOn = list?.length ? (
            <span className="rt-cal-dots">
              {list.slice(0, 3).map((x, j) => (
                <i key={j} className={x.mine ? "mine" : ""} />
              ))}
            </span>
          ) : null;
          return lit || from ? (
            <>
              <span className={lit ? "rt-cal-next" : "rt-cal-from"} />
              {dotsOn}
            </>
          ) : (
            dotsOn
          );
        }}
      />
      <div className="rt-day">
        <div className="rt-day-head">
          <span>{dayHead(selected)}</span>
        </div>
        <div className="rt-day-list">
          {onDay.length === 0 ? (
            <p className="rt-empty" style={{ padding: 0 }}>
              None
            </p>
          ) : (
            onDay.map((e, i) => (
              <div key={i} className={`rt-day-row${e.mine ? " mine" : ""}${e.moving ? " moving" : ""}`}>
                <b>{e.time ? `${e.time} – ${endTime(e.time, e.durationMinutes)}` : "no time"}</b>
                <span>{e.moving ? e.topic : <SepJoin parts={[e.name, e.topic, e.completed ? "done" : null]} />}</span>
              </div>
            ))
          )}
        </div>
      </div>
      <div className="rt-legend">
        <span>
          <i className="mine" /> this client
        </span>
        <span>
          <i /> others
        </span>
      </div>
    </div>
  );
}

/** Booking a call, or moving one: the day, a 24-hour time, how long, what about, the way in. The event pop-up's pattern
 *  (21 Oct): the kind as tiles, a clean line for the words, the month on the left with the fields on the right, Cancel and one black pill. */
function ScheduleDialog({ date: initialDate, reschedule, rest = null, onDelete, initialTopic = "", lastLink, rooms = false, coachTz, dots, today, onSave }: { date: string; reschedule: DraftMeeting | null; /** Rescheduling a call of a series: how many of it come after this one, its rhythm in weeks, and whether it is the first still to come. */ rest?: { count: number; every: number; first: boolean } | null; /** Rescheduling: Delete in red words on the footer's left, asking first. */ onDelete?: () => void; initialTopic?: string; lastLink: string | null; /** Rooms on for the client (3 Dec, Alex: docs/calls-plan.md): no link field, so every new call is a room; a call moved keeps the link it had. */ rooms?: boolean; coachTz: string | null; dots: DraftDot[]; today: string; onSave: (v: { date: string; time: string; tz: string; durationMinutes: number; topic: string; link: string | null; repeatWeeks: number; count: number; meetingType: MeetingTypeId; /** Rescheduling: this call alone, or it and the later ones of its series. */ scope: "one" | "rest" }) => void }) {
  const [date, setDate] = useState(reschedule?.date ?? initialDate);
  const [time, setTime] = useState(reschedule?.time ?? "");
  // The time is in the coach's own timezone unless they pick another; a
  // reschedule keeps the meeting's. The client sees it in theirs.
  const [tz, setTz] = useState(() => (reschedule ? reschedule.tz || SERVER_TZ : coachTz || Intl.DateTimeFormat().resolvedOptions().timeZone || SERVER_TZ));
  const [zones] = useState(() => {
    const list = allTimezones();
    return list.includes(tz) ? list : [tz, ...list];
  });
  const [duration, setDuration] = useState(reschedule?.durationMinutes ?? 30);
  // What kind of call (9 Oct): the client's Meetings screen colours it by this.
  const [mtype, setMtype] = useState<MeetingTypeId>(reschedule?.kind ?? "checkin");
  const [topic, setTopic] = useState(reschedule?.topic ?? initialTopic);
  const [link, setLink] = useState(reschedule?.link ?? "");
  // A new call can repeat: every 1, 2 or 4 weeks, this many times (0: once).
  const [repeatWeeks, setRepeatWeeks] = useState(0);
  const [count, setCount] = useState("6");
  // Rescheduling a call of a series (11 Nov, Alex: "the remaining calls are all going to be on Fridays at 9 am"): this
  // call alone, or it and every later one, on a weekday, at a time and a rhythm, from this call's week.
  const [scope, setScope] = useState<"one" | "rest">("one");
  const [every, setEvery] = useState(rest?.every ?? 1);
  const moving = !!reschedule && !!rest && scope === "rest";
  const calls = Math.min(26, Math.max(2, Number(count) || 2));
  // Repeating, it is set as it is thought (11 Nov, Alex: "every Tuesday at 9:00"): the weekday picked, the first call the
  // next one of it from today, every call of the series lit on the month and said back in words under it.
  const repeating = (!reschedule && repeatWeeks > 0) || moving;
  const weeks = moving ? every : repeatWeeks;
  const total = moving ? rest!.count + 1 : calls;
  const lastDate = date ? addDaysIso(date, (total - 1) * weeks * 7) : "";
  const weekdayOf = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? (parse(iso).getDay() + 6) % 7 : -1);
  const passedToday = (t: string) => {
    const now = new Date();
    return !!t && t <= `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  };
  const pickWeekday = (i: number) => {
    if (moving) {
      // Moving the rest: that weekday in this call's own week, else the next one still to come.
      const own = reschedule!.date;
      let d = addDaysIso(own, i - weekdayOf(own));
      while (d < today || (d === today && passedToday(tidyTime(time)))) d = addDaysIso(d, 7);
      setDate(d);
      return;
    }
    const ahead = (i - weekdayOf(today) + 7) % 7;
    setDate(addDaysIso(today, ahead === 0 && passedToday(tidyTime(time)) ? 7 : ahead));
  };
  // Repeating from today at a time already gone: the series starts on the same weekday a week on.
  if (repeating && date === today && passedToday(tidyTime(time))) setDate(addDaysIso(today, 7));
  const series = repeating && date ? Array.from({ length: total }, (_, i) => addDaysIso(date, i * weeks * 7)) : [];
  const dayLong = date ? parse(date).toLocaleDateString("en-GB", { weekday: "long" }) : "";
  const everyWords = weeks === 1 ? `Every ${dayLong}` : weeks === 2 ? `Every other ${dayLong}` : `Every 4 weeks on ${dayLong}`;
  // The call's day and time in words; struck as Now only once it has moved.
  const whenWords = (d: string, t: string, mins: number) => (
    <>
      {dayHead(d)}
      <Sep />
      {t ? `${t} – ${endTime(t, mins)}` : "no time"}
    </>
  );
  const movedAway = !!reschedule && (date !== reschedule.date || tidyTime(time) !== reschedule.time || duration !== reschedule.durationMinutes);
  const linkOk = link.trim() === "" || providerOf(link) != null;
  const kind = MEETING_TYPES.find((t) => t.id === mtype) ?? MEETING_TYPES[0];
  return (
    <DialogContent className="npd rt-npd" style={{ "--npd-c": kind.color, "--npd-rgb": kind.rgb } as React.CSSProperties}>
      <div className="npd-head">
        <PopupTitle className="npd-title">{reschedule ? `Reschedule ${reschedule.topic || "the call"}` : "Schedule a meeting"}</PopupTitle>
        <span className="npd-tools">
          <DialogClose className="npd-x" aria-label="Close">
            ✕
          </DialogClose>
        </span>
      </div>
      <DialogDescription className="sr-only">{reschedule ? "A new day and time for the call" : "The day, time and length of a new call"}</DialogDescription>
      {/* Which call is moving (11 Nov, Alex: A of docs/boards/reschedule-which-call-mockup.html): its kind, then where it is now
          struck grey and where it goes in its colour, as every move in the admin reads; a part that stays reads the same. */}
      {reschedule && (
        <div className="rt-moving">
          <span className="rt-kind" style={{ color: kind.color, background: `rgba(${kind.rgb}, 0.12)` }}>
            <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={kind.icon} />
            </svg>
            {kind.label}
          </span>
          {/* Unchanged, the call alone (11 Nov, Alex: "why are we triggering this part… when there's nothing to be changed");
              Now and New only once something has moved. */}
          {movedAway ? (
            <>
              <span className="rt-moving-at old">
                <small>Now</small>
                <span>{whenWords(reschedule.date, reschedule.time, reschedule.durationMinutes)}</span>
              </span>
              <svg className="rt-moving-arrow" viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 12h16M14 6l6 6-6 6" />
              </svg>
              <span className="rt-moving-at new">
                <small>New</small>
                {date ? whenWords(date, tidyTime(time), duration) : "Pick a day"}
              </span>
            </>
          ) : (
            <span className="rt-moving-at">{whenWords(reschedule.date, reschedule.time, reschedule.durationMinutes)}</span>
          )}
        </div>
      )}

      <div className="npd-field">
        <span className="npd-label">Kind of call</span>
        <div className="npd-tiles" role="radiogroup" aria-label="Kind of call">
          {MEETING_TYPES.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={mtype === t.id} className={`npd-tile${mtype === t.id ? " on" : ""}`} style={{ "--tc": t.color } as React.CSSProperties} onClick={() => setMtype(t.id)}>
              <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={t.icon} />
              </svg>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <label className="npd-field">
        <span className="npd-label">Topic</span>
        <input className="npd-line" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Week 6 check-in" maxLength={80} autoFocus={!reschedule} />
      </label>

      <div className="npd-cols">
        <MiniCalendar
          today={today}
          selected={date}
          dots={dots}
          onPick={setDate}
          series={series}
          moving={reschedule ? { id: reschedule.id, from: reschedule.date, time: tidyTime(time) || reschedule.time, durationMinutes: duration, label: kind.label } : null}
        />
        <div className="npd-side">
          {/* 11 Nov, Alex: Repeat and On side by side as dropdowns, On only once it repeats; under them the day and the
              time (Once) or the time and how many (repeating), so the rows are the same either way and nothing moves. */}
          {(!reschedule || rest) && (
            <div className="npd-dates rt-when">
              {/* The same row on a call of a series (11 Nov, Alex): which calls the change is for, then the weekday. */}
              {reschedule ? null : <BoxPick
                head="Repeat"
                value={String(repeatWeeks)}
                options={[
                  { value: "0", label: "Once" },
                  { value: "1", label: "Weekly" },
                  { value: "2", label: "Every 2 weeks" },
                  { value: "4", label: "Every 4 weeks" },
                ]}
                onChange={(v) => setRepeatWeeks(Number(v))}
              />}
              {reschedule && rest && (
                <BoxPick
                  head="Apply to"
                  value={scope}
                  options={[
                    { value: "one", label: "This call" },
                    // 11 Nov, Alex ("this and later is not a good name"): the calls it moves, counted.
                    { value: "rest", label: rest.first ? `All ${rest.count + 1} calls` : `The last ${rest.count + 1} calls` },
                  ]}
                  onChange={(v) => setScope(v === "rest" ? "rest" : "one")}
                />
              )}
              {/* 11 Nov, Alex: the first box takes the whole row until a repeat is picked, then On takes the other half. */}
              {repeating && <BoxPick head="On" value={String(weekdayOf(date))} options={WEEKDAYS.map((d, i) => ({ value: String(i), label: d }))} onChange={(v) => pickWeekday(Number(v))} />}
            </div>
          )}
          <div className="npd-dates">
            {!repeating && (
              <div className="npd-date arm">
                <span className="npd-date-head">Date</span>
                <DateText value={date} onChange={setDate} label="Date" />
              </div>
            )}
            {/* The shared time field (3 Nov, Alex: was a bare typed box headed Time | 24h); a typed time read by its own
                parseTime ("930", "1530", "3pm"), so 25:00 or 12:75 are never taken. */}
            <TimePick value={time} onPick={setTime} head={repeating ? "At" : "Time"} label="Time" />
            {moving && (
              <BoxPick
                head="Repeat"
                value={String(every)}
                options={[
                  { value: "1", label: "Weekly" },
                  { value: "2", label: "Every 2 weeks" },
                  { value: "4", label: "Every 4 weeks" },
                ]}
                onChange={(v) => setEvery(Number(v))}
              />
            )}
            {repeating && !moving && (
              <label className="npd-date rt-count">
                <span className="npd-date-head">How many</span>
                <span className="rt-count-v">
                  <input type="text" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 2))} onBlur={() => setCount(String(calls))} aria-label="How many calls" />
                  calls
                </span>
              </label>
            )}
          </div>
          <div className="npd-field">
            <span className="npd-label">Timezone</span>
            <TimezonePicker value={tz} zones={zones} onChange={setTz} />
          </div>
          <div className="npd-field">
            <span className="npd-label">Length</span>
            <div className="npd-seg" role="radiogroup" aria-label="Length">
              {[15, 30, 45, 60].map((d) => (
                <button key={d} type="button" role="radio" aria-checked={duration === d} className={duration === d ? "on" : ""} onClick={() => setDuration(d)}>
                  {d} min
                </button>
              ))}
            </div>
          </div>
          {!rooms && (
            <label className="npd-field">
              <span className="npd-label rt-label-row">
                Meeting link
                {lastLink && !link && (
                  <button type="button" className="npd-act" onClick={() => setLink(lastLink)}>
                    Reuse last
                  </button>
                )}
              </span>
              <input className="npd-line" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://meet.google.com/abc-defg-hij" />
            </label>
          )}
          {/* The series said back at the column's foot, beside the month, its room kept on Once so nothing moves. */}
          {(!reschedule || rest) && (
            <div className={`rt-series${repeating && date ? "" : " off"}`} aria-live="polite" aria-hidden={!(repeating && date)}>
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M17 3.5 20 6.5l-3 3M4 11.5v-1a4 4 0 0 1 4-4h12M7 20.5 4 17.5l3-3M20 12.5v1a4 4 0 0 1-4 4H4" />
              </svg>
              <span>
                <b>
                  {everyWords}
                  {time ? ` at ${tidyTime(time)}` : ""}
                </b>
                {date ? `, from ${dayMonth(date)} to ${dayMonth(lastDate)}, ${total} calls` : ""}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="npd-foot">
        {/* 11 Nov, Alex ("I should be able to also delete call by call"): every call, the ones Also scheduled doesn't list too. */}
        {reschedule && onDelete && (
          <button type="button" className="npd-delete" onClick={onDelete}>
            Delete
          </button>
        )}
        {link.trim() && !linkOk && <span className="rt-bad">Not a meeting link yet.</span>}
        <DialogClose className="npd-cancel">Cancel</DialogClose>
        <button type="button" className="npd-save" disabled={!date || !linkOk} onClick={() => onSave({ date, time: tidyTime(time), tz, durationMinutes: duration, topic: topic.trim(), link: link.trim() || null, repeatWeeks: moving ? every : repeatWeeks, count: moving ? total : repeatWeeks ? calls : 1, meetingType: mtype, scope: moving ? "rest" : "one" })}>
          {reschedule ? "Move" : "Schedule"}
        </button>
      </div>
    </DialogContent>
  );
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** A choice as one of the pop-up's boxes (the date's and the time's), its list floating under it as every list. */
function BoxPick({ head, value, options, onChange }: { head: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  const current = options.find((x) => x.value === value);
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className="npd-date rt-boxpick" aria-label={head}>
        <span className="npd-date-head">{head}</span>
        <b>{current?.label ?? "Choose"}</b>
        <ChevronDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6} className="pb-menu rd-picker-menu rt-boxpick-menu">
        {options.map((x) => (
          <DropdownMenuItem key={x.value} className={x.value === value ? "on" : ""} onSelect={() => onChange(x.value)}>
            {x.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The call's link, on its own so a long URL has room and the provider is read back before saving. */
function LinkDialog({ value, onSave }: { value: string; onSave: (link: string) => void }) {
  const [link, setLink] = useState(value);
  const provider = link.trim() ? providerOf(link) : null;
  const ok = link.trim() === "" || provider != null;
  return (
    <DialogContent className="dlh">
      <div className="dlh-head">
        <PopupTitle>Meeting link</PopupTitle>
        <DialogClose className="dlh-x" aria-label="Close">
          ✕
        </DialogClose>
      </div>
      <DialogDescription className="sr-only">The link the client joins the call with</DialogDescription>
      <input className="dlh-line" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://meet.google.com/abc-defg-hij" aria-label="Link" autoFocus onKeyDown={(e) => e.key === "Enter" && ok && onSave(link.trim())} />
      {link.trim() && !provider && <p className="dlh-error">Not a meeting link yet.</p>}
      {/* Remove of the link there already as red words on the footer's left, the ink Save always on the right (16 Nov,
          Alex: the audit; clearing the field swapped Save for Remove). */}
      <div className="dlh-foot">
        {value && (
          <button type="button" className="dlh-delete dlh-start" onClick={() => onSave("")}>
            Remove
          </button>
        )}
        <DialogClose className="dlh-cancel">Cancel</DialogClose>
        <button type="button" className="dlh-go" disabled={!ok || !link.trim() || link.trim() === value.trim()} onClick={() => onSave(link.trim())}>
          {value ? "Save" : "Add"}
        </button>
      </div>
    </DialogContent>
  );
}

/** Marking a call completed: the last chance to tell the client what came out of it, and what to focus on until the next. */
function CompleteDialog({ firstName, value, title: initialTitle, goals, focus = true, onComplete }: { firstName: string; value: string; title: string; /** The lines' first words: the call's draft, else the client's live list. */ goals: string[]; /** False for a call completed after a newer one: no To focus on (it stays as the newer call set it). */ focus?: boolean; onComplete: (summary: string, title: string, focus: string[]) => void }) {
  const [recap, setRecap] = useState(value);
  const [title, setTitle] = useState(initialTitle);
  const [rows, setRows] = useState(() => fillFocus(goals));
  const lines = focusLines(rows);
  return (
    <DialogContent className="dlh rt-complete">
      <div className="dlh-head">
        <PopupTitle>How did the call go?</PopupTitle>
        <DialogClose className="dlh-x" aria-label="Close">
          ✕
        </DialogClose>
      </div>
      <DialogDescription className="sr-only">A summary for {firstName}, on their Home</DialogDescription>
      {/* A title first (the one line on the client's Home), then what was agreed (opens under it). */}
      <label className="rt-field">
        <span className="dlh-label">Title</span>
        <input className="dlh-line" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Calories held, bench to 100 kg" autoFocus />
      </label>
      <label className="rt-field">
        <span className="dlh-label">Summary for {firstName}</span>
        <textarea className="dlh-line" rows={4} value={recap} onChange={(e) => setRecap(e.target.value)} placeholder="What you covered and what you agreed…" onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && recap.trim() && onComplete(recap.trim(), title.trim(), lines)} />
      </label>
      {/* To focus on (23 Oct, Alex): up to three goals until the next call, Phase goals' look (a dot and a clean line each). */}
      {focus && (
      <div className="rt-field">
        <span className="dlh-label" id="rt-focus-label">
          To focus on
        </span>
        <ul className="rt-goals" aria-labelledby="rt-focus-label">
          {rows.map((g, i) => (
            <li key={i} className={g.trim() ? "" : "empty"}>
              <i aria-hidden="true" />
              <input
                value={g}
                maxLength={FOCUS_CHARS}
                onChange={(e) => setRows((r) => r.map((x, j) => (j === i ? e.target.value : x)))}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  (e.currentTarget.closest("li")?.nextElementSibling?.querySelector("input") as HTMLInputElement | null)?.focus();
                }}
                placeholder={FOCUS_SAMPLES[i]}
                aria-label={`Goal ${i + 1}`}
              />
            </li>
          ))}
        </ul>
      </div>
      )}
      <div className="dlh-foot">
        {/* Cancel and Complete, as every .dlh card (16 Nov, Alex: the audit; was `Complete without one`): Complete runs with
            an empty summary too, the goals typed still going with it. */}
        <DialogClose className="dlh-cancel">Cancel</DialogClose>
        <button type="button" className="dlh-go" onClick={() => onComplete(recap.trim(), title.trim(), lines)}>
          Complete
        </button>
      </div>
    </DialogContent>
  );
}


/** "GMT+7": the timezone a meeting's time reads in, at that moment. */
function zoneOf(m: { date: string; time: string; tz: string | null }): string {
  const tz = m.tz || SERVER_TZ;
  return tzShort(tz, zonedToUtc(m.date, m.time, tz));
}
