"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { enqueueWorkout } from "../components/workoutOutbox";
import SwapExerciseDialog from "./workout/SwapExerciseDialog";
import ExerciseCoachNote from "./ExerciseCoachNote";
import type { VideoAsk } from "./VideoAskSheet";
import type { GymOption } from "./GymPickerDialog";
import { Bar, Bars } from "./Bars";
import { fmtWeight, planToDisplay, unitLabel } from "../lib/units";
import { dayWords } from "../lib/clientDates";
import type { PbBar } from "../lib/repTarget";
import { LEGACY_CARDIO_KEYS, cardioFigure, cardioLineParts, cardioTargetFigures, type CardioFieldDef } from "../lib/cardioFields";

// What the client's Training tab, a session's overview and the workout all
// share: the shapes the server page hands over, the unit rules, and the
// small pieces (cardio card, skip reason) that appear on more than one
// screen. The server actions are the same as before; nothing stored changes
// shape except what the session itself adds (begun, ended, note, swap).

export type SessionSet = { id: number; setNumber: number; weight: number | null; reps: number | null; rpe: number | null };
/** swap: what the client did instead (the bike was taken); alternatives: what the coach offers. */
/** fields: what it asks, in its order (2 Dec, app/lib/cardioFields.ts; a row from before the four), the four's figures in
    their own columns as before and any other field's in `values` by its key. */
export type SessionCardio = { id: number; name: string; time: string; pace: string; incline: string; distance: string; fields: CardioFieldDef[]; values: Record<string, string>; notes: string; done: boolean; swap: string | null; alternatives: { name: string; note: string | null }[] };
export type LastSet = { setNumber: number; weight: number | null; reps: number | null; rpe: number | null };
export type HistoryEntry = { date: string; gym: string | null; sets: LastSet[] };

export type SessionExercise = {
  id: number;
  /** The prescribed exercise. */
  name: string;
  /** What the client did instead, when they swapped. */
  swap: { libraryExerciseId: number | null; name: string } | null;
  /** What the coach offers instead when the machine is taken. */
  alternatives: { id: number; name: string; note: string | null; /** The substitute's demo (14 Oct), for the thumb on the swap pop-up. */ video: string | null }[];
  /** The exercise's muscle group (14 Oct): the swap pop-up's colour. */
  group: string;
  sets: number;
  /** The coach's count, when the client took sets off (`sets` is what the row asks now, 10 Nov, Alex). */
  coachSets?: number;
  reps: string;
  targetWeight: number | null;
  /** Kg or lbs, as this exercise was last logged; null when no set says. */
  unit?: WeightUnit | null;
  targetRpe: number | null;
  tempo: string | null;
  /** Prescribed rest between sets, in seconds. */
  rest: number | null;
  distance: string | null;
  time: string | null;
  /** The coach's own fields filled in on it, label and figure, in their order (2 Dec, Alex: Add a field on Exercises). */
  own?: [string, string][];
  videoUrl: string | null;
  logs: SessionSet[];
  /** The coach's note on this prescription. */
  note: { text: string | null; dateLabel: string; unread: boolean };
  /** The client's own note on this exercise: settings, cues. */
  myNote: string;
  /** Warm-up sets the client added, in kg. Optional, never counted. */
  warmups: { weight: number | null; reps: number | null }[];
  /** The warm-up from the last time the client had this exercise. */
  lastWarmups: { weight: number | null; reps: number | null }[];
  /** The coach asked for a video of this exercise in this session. */
  videoRequest: VideoAsk | null;
  /** The set numbers that were a personal best (13 Nov, Alex: marked on a finished session, as the coach's rows). */
  pbSets?: number[];
  /** The workout sheet's PB bar (15 Nov, Alex): the heaviest earlier set inside the rep target in another session, as
   *  lifted kg, so the PB ring shows offline (isPbNow in lib/repTarget.ts). null: no PB possible; undefined: not sent
   *  (the pager, a rogue session). */
  pbBar?: PbBar | null;
  /** With gyms: the weight target and "My notes" at each gym, by gym id. */
  gymTargets?: Record<number, number | null>;
  gymNotes?: Record<number, string>;
  /** The sets from the last time the client did this exercise. */
  lastSets: { date: string; sets: LastSet[] } | null;
  /** Last time at each gym (9 Nov, Alex): the gym you are at first, so a switch of gym shows its numbers at once. */
  lastSetsAt?: Record<number, { date: string; sets: LastSet[] } | null>;
  /** An assisted lift (its library exercise or variation says so): more weight is more help. */
  assisted?: boolean;
  /** The last few sessions of it, most recent first. */
  history: HistoryEntry[];
};

export type SessionDay = {
  key: number;
  /** Its place in the week, from 1. */
  index: number;
  week: number;
  title: string;
  exercises: SessionExercise[];
  cardio: SessionCardio[];
  skipReason: string;
  startedAt: string | null;
  endedAt: string | null;
  /** Continue workout (2 Dec, Alex): the time it sat ended before being continued, in ms; its clock leaves it out. */
  pausedMs?: number;
  sessionNote: string;
  /** What the coach asks before ending (the workout questionnaire): 1 to 10, a number, or words. */
  questions: { id: string; label: string; kind?: "scale" | "number" | "text"; unit?: string }[];
  /** What was answered, by question id: a number, or the words. */
  answers: Record<string, number | string>;
  gyms: GymOption[];
  gymId: number | null;
  /** The client's own session off the plan (19 Oct): no targets, exercises added as they go. */
  free?: boolean;
  /** A duplicate of a planned session (9 Nov, Alex): trained as one, gone if left unstarted or discarded. */
  copy?: boolean;
};

/** The coach's library as a free session offers it: what can be added. */
export type LibraryPick = { id: number; name: string; group: string };

/** The exercise as it reads to the client: the swap's name when there is one. */
export const shownName = (ex: SessionExercise) => ex.swap?.name ?? ex.name;
/** Last time as read at the gym the session is at now (9 Nov, Alex). */
export const lastSetsHere = (ex: SessionExercise, gymId: number | null) => (gymId != null && ex.lastSetsAt && gymId in ex.lastSetsAt ? ex.lastSetsAt[gymId] : ex.lastSets);

/** Your note at the gym the session is at now, that gym's own (4 Dec, Alex: changing gyms carried another gym's note,
 *  "should not be the case"); a client with no gyms has the one. */
export const noteHere = (ex: SessionExercise, gymId: number | null) => (gymId != null && ex.gymNotes ? ex.gymNotes[gymId] ?? "" : ex.myNote);

/** A session as a discard leaves it (discardSession in queries.ts): not started, nothing logged, no swaps or warm-ups. */
export const fresh = (d: SessionDay): SessionDay => ({
  ...d,
  startedAt: null,
  endedAt: null,
  pausedMs: 0,
  sessionNote: "",
  answers: {},
  exercises: d.exercises.map((e) => ({ ...e, sets: e.coachSets ?? e.sets, logs: [], warmups: [], swap: null })),
  cardio: d.cardio.map((c) => ({ ...c, done: false, swap: null })),
});

// ---- Units. Weights are stored in kg; a machine marked in lbs is one tap
// away. An exercise opens in what it was last logged in (kept with the
// sets, so it holds week to week and on any phone); until a set says, in
// what this phone remembers for it.
export type WeightUnit = "kg" | "lb";
const KG_PER_LB = 0.45359237;
export const roundTo = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;
// Shown weights always round up: kg to the next quarter, lbs to the next
// half. Tidied to two decimals first, so the ten-thousandths a figure saved
// from lbs carries don't tip it to the next step.
const ceilTo = (n: number, step: number) => roundTo(Math.ceil(roundTo(n, 2) / step - 1e-9) * step, 2);
export const kgToUnit = (kg: number, unit: WeightUnit) => (unit === "kg" ? ceilTo(kg, 0.25) : ceilTo(kg / KG_PER_LB, 0.5));
// Four decimals in kg, so a figure typed in lbs reads back as the same figure.
export const unitToKg = (value: number, unit: WeightUnit) => (unit === "kg" ? value : roundTo(value * KG_PER_LB, 4));
const unitStorageKey = (exerciseName: string) => `ironline:weight-unit:${exerciseName.trim().toLowerCase()}`;

export function useWeightUnit(exerciseName: string, logged: WeightUnit | null = null): [WeightUnit, (unit: WeightUnit) => void] {
  const [unit, setUnit] = useState<WeightUnit>(logged ?? "kg");
  useEffect(() => {
    if (logged) return;
    // Read after mount: the server render has no storage, and kg is the default.
    const t = setTimeout(() => {
      try {
        if (localStorage.getItem(unitStorageKey(exerciseName)) === "lb") setUnit("lb");
      } catch {}
    }, 0);
    return () => clearTimeout(t);
  }, [exerciseName, logged]);
  const choose = (next: WeightUnit) => {
    setUnit(next);
    try {
      if (next === "lb") localStorage.setItem(unitStorageKey(exerciseName), "lb");
      else localStorage.removeItem(unitStorageKey(exerciseName));
    } catch {}
  };
  return [unit, choose];
}

/** A phone-only setting, remembered in localStorage. */
export function useLocalFlag(key: string, initial: boolean): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(initial);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const v = localStorage.getItem(key);
        if (v === "1") setOn(true);
        else if (v === "0") setOn(false);
      } catch {}
    }, 0);
    return () => clearTimeout(t);
  }, [key]);
  const set = (v: boolean) => {
    setOn(v);
    try {
      localStorage.setItem(key, v ? "1" : "0");
    } catch {}
  };
  return [on, set];
}

// Digits and one dot; a typed comma becomes the dot.
export function tidyDecimal(e: React.FormEvent<HTMLInputElement>) {
  const el = e.currentTarget;
  let out = "";
  let seenDot = false;
  for (const ch of el.value) {
    if (ch >= "0" && ch <= "9") out += ch;
    else if ((ch === "." || ch === ",") && !seenDot) {
      out += ".";
      seenDot = true;
    }
  }
  if (out !== el.value) el.value = out;
}

// ---- Progress.
export const hasSet = (ex: SessionExercise, n: number) => ex.logs.some((l) => l.setNumber === n);
export const loggedCount = (ex: SessionExercise) => Array.from({ length: ex.sets }, (_, i) => i + 1).filter((n) => hasSet(ex, n)).length;
export const isDone = (ex: SessionExercise) => ex.sets > 0 && loggedCount(ex) >= ex.sets;
export const plannedSets = (day: SessionDay) => day.exercises.reduce((s, ex) => s + ex.sets, 0);
export const loggedSets = (day: SessionDay) => day.exercises.reduce((s, ex) => s + loggedCount(ex), 0);
/** Σ kg × reps over the logged working sets. */
export const volumeKg = (day: SessionDay) => day.exercises.reduce((s, ex) => s + ex.logs.reduce((t, l) => t + (l.weight ?? 0) * (l.reps ?? 0), 0), 0);
export const volumeLabel = (kg: number) => (kg >= 1000 ? `${roundTo(kg / 1000, 1)} t` : `${Math.round(kg)} kg`);
export const allLogged = (day: SessionDay) =>
  day.exercises.length + day.cardio.length > 0 && day.exercises.every(isDone) && day.cardio.every((c) => c.done);
/** A rough length for a session not yet done: sets × (rest + a set), to 5 minutes. */
export const estimateMinutes = (day: SessionDay) => {
  const s = day.exercises.reduce((t, ex) => t + ex.sets * ((ex.rest ?? 90) + 45), 0);
  return Math.max(5, Math.round(s / 60 / 5) * 5);
};

export type SessionStatus = "done" | "unfinished" | "live" | "skipped" | "missed" | "upcoming";
/** Derived, never stored. A day logged before sessions were begun on the app
    counts as done once every set is in. */
export function sessionStatus(day: SessionDay, pastWeek: boolean): SessionStatus {
  // Ended with sets or cardio still to do: unfinished, as the coach sees it
  // (the admin says Complete only when every set is in).
  if (day.endedAt) return allLogged(day) ? "done" : "unfinished";
  if (day.startedAt) return "live";
  if (day.skipReason) return "skipped";
  if (allLogged(day)) return "done";
  if (pastWeek && loggedSets(day) === 0) return "missed";
  return "upcoming";
}

// ---- Time.
export function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}
/** The day a finished session was trained: its end, or for one continued (2 Dec, Alex) its start, as the server dates it. */
export const trainedDay = (day: { startedAt: string | null; endedAt: string | null; pausedMs?: number }) =>
  (day.pausedMs ?? 0) > 0 && day.startedAt ? day.startedAt : day.endedAt ?? day.startedAt ?? "";
export const durationMinutes = (day: { startedAt: string | null; endedAt: string | null; pausedMs?: number }) =>
  day.startedAt && day.endedAt ? Math.round(elapsedMs(day.startedAt, day.endedAt, null, day.pausedMs) / 60000) : null;
export const shortDate = (iso: string) => dayWords(iso, { weekday: "short" });

/** A once-a-second tick while `active`; recomputed when the app comes back
    to the front, so a backgrounded phone catches up at once. */
export function useTicker(active: boolean) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active]);
  return now;
}
/** The session's clock, ticking on its own (23 Nov, Alex: the app lagged mid-workout): a ticker at the workout's root drew
 *  every exercise again once a second; here only these few figures are drawn again. */
export function ElapsedClock({ startedAt, endedAt, pausedMs = 0 }: { startedAt: string | null; endedAt: string | null; pausedMs?: number }) {
  const now = useTicker(endedAt == null);
  return <>{clock(elapsedMs(startedAt, endedAt, now, pausedMs))}</>;
}
/** The time trained (2 Dec, Alex: Continue workout picks the clock up where it stopped): the end, or now while it goes,
 *  less the start, less the time it sat ended before being continued. As the server's sessionActiveMs. */
export const elapsedMs = (startedAt: string | null, endedAt: string | null, now: number | null, pausedMs = 0) => {
  if (!startedAt) return 0;
  const start = Date.parse(startedAt);
  const paused = Math.max(0, pausedMs);
  const end = endedAt ? Date.parse(endedAt) : now ?? start + paused;
  return Math.max(0, end - start - paused);
};

// ---- Pieces shared by the overview and the workout.

/** The coach's note on an exercise, with the read tracking it always had. */
export function CoachNote({ assignmentId, note }: { assignmentId: number | null; note: SessionExercise["note"] }) {
  return <ExerciseCoachNote assignmentId={assignmentId} dateLabel={note.dateLabel} text={note.text} unread={note.unread} />;
}

// Cardio: the targets as tiles, the coach's note, one button to tick it
// off, a second tap to undo. Bike taken: Swap says what was done instead
// (the coach's alternatives, or typed), which ticks it off too (28 Sep).
export function CardioCard({ cardio, index, session, readOnly = false, coachName = "Coach", sessionLabel = null, position = null, free = false, nextName = null, request = null, onNext }: { /** The ⋯ menu asking for the substitute (9 Nov, Alex: Mark as done alone on the page). */ request?: { n: number } | null; cardio: SessionCardio; index: number; /** The session it is in, as the screen knows it: its saves are kept on the phone until sent (7 Nov, workoutOutbox.ts). */ session: { dayId: number; startedAt: string | null }; readOnly?: boolean; coachName?: string; /** The workout's eyebrow (19 Oct): the session, and which cardio of how many. */ sessionLabel?: React.ReactNode; position?: { n: number; total: number } | null; /** A free session's cardio (19 Oct): no targets; the client fills in what they did. */ free?: boolean; /** What comes after it, for the line on the way there. */ nextName?: string | null; /** On to what's next, as an exercise moves on once its last set is in (23 Oct, Alex: Done on a cardio stayed put). */ onNext?: (line?: string) => void }) {
  // Done, the swap and the figures as the outbox has them: shown at once, sent behind (7 Nov), so nothing waits on the signal.
  const save = (c: { kind: "cardioDone"; done: boolean } | { kind: "cardioSwap"; name: string | null } | { kind: "cardioFigure"; field: string; value: string }) =>
    enqueueWorkout({ ...c, cardioId: cardio.id, dayId: session.dayId, startedAt: session.startedAt });
  // Marked done: 1.4s, as an exercise's last set, then on to the next; taking it back in that time stays here.
  const nextTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestNext = useRef({ onNext, line: nextName ? `${cardio.swap ?? cardio.name} done, on to ${nextName}` : undefined });
  useEffect(() => {
    latestNext.current = { onNext, line: nextName ? `${cardio.swap ?? cardio.name} done, on to ${nextName}` : undefined };
  });
  useEffect(
    () => () => {
      if (nextTimer.current) clearTimeout(nextTimer.current);
    },
    []
  );
  const toggleDone = () => {
    const marking = !cardio.done;
    if (nextTimer.current) clearTimeout(nextTimer.current);
    nextTimer.current = null;
    save({ kind: "cardioDone", done: marking });
    if (marking && latestNext.current.onNext) {
      nextTimer.current = setTimeout(() => {
        nextTimer.current = null;
        latestNext.current.onNext?.(latestNext.current.line);
      }, 1400);
    }
  };
  // What was done, typed in (a free session): kept here, a box a field the row asks, saved as each box is left.
  const [did, setDid] = useState(() => cardioInputFigures(cardio));
  const saveDid = (k: string) => {
    const v = did[k] ?? "";
    if (v !== cardioFigure(cardio, k)) save({ kind: "cardioFigure", field: k, value: v });
  };
  const [swapOpen, setSwapOpen] = useState(false);
  const [seenRequest, setSeenRequest] = useState(request?.n ?? 0);
  if (request && request.n !== seenRequest) {
    setSeenRequest(request.n);
    setSwapOpen(true);
  }
  const done = cardio.done;
  // Drawn like an exercise page (19 Oct, Alex: the cardio was still the old boxed card): the eyebrow,
  // the name large, the targets as the exercise page's table (3 Nov, Alex), the coach's note, then Mark as done.
  return (
    <div className={`wo-cardio${done ? " done" : ""}`} data-index={index}>
      <div className="wo-ex-head">
        <EyebrowFacts session={sessionLabel} count={position ? `Cardio ${position.n} of ${position.total}` : "Cardio"} />
        <div className="wo-ex-top">
          <h2 className="wo-ex-name">{cardio.swap ?? cardio.name}</h2>
        </div>
      </div>
      {cardio.swap && (
        <div className="wo-swap-banner">
          <span>
            Instead of <b>{cardio.name}</b>
          </span>
          {!readOnly && (
            <button type="button" onClick={() => save({ kind: "cardioSwap", name: null })}>
              Undo
            </button>
          )}
        </div>
      )}
      {free && (
        <div className="wo-cardio-did">
          {cardioInputs(cardio).map(({ key: k, label, inputMode }) => (
            <label key={k} className="wo-cardio-field">
              <input value={did[k] ?? ""} onChange={(e) => setDid((d) => ({ ...d, [k]: e.target.value }))} onBlur={() => saveDid(k)} inputMode={inputMode} placeholder="–" aria-label={label} disabled={readOnly} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      )}
      {/* Swapped, a naked sheet (4 Nov, Alex: "when we swap an exercise, it should just be a naked sheet"): the targets were the replaced cardio's. */}
      {!free && !cardio.swap && <TargetTable cols={cardioColumns(cardio)} />}
      {/* Swapped, the coach's note on the cardio it replaced goes, their note on the substitute shows, as an exercise's (17 Oct, Alex; 4 Nov, review). */}
      <ExerciseCoachNote assignmentId={null} dateLabel="" text={(cardio.swap ? cardio.alternatives.find((a) => a.name === cardio.swap)?.note?.trim() : cardio.notes) || null} unread={false} />
      {!readOnly && (
        <button
          type="button"
          className={`wo-cardio-done${done ? " is-done" : ""}`}
          onClick={toggleDone}
        >
          {/* Just Done (21 Oct, Alex: no "tap to undo"); a tap on it still takes it back. */}
          {done ? "Done" : "Mark as done"}
        </button>
      )}
      {swapOpen && (
        <SwapExerciseDialog
          exercise={{ name: cardio.name, group: "cardio" }}
          cardioLine={cardioLineParts(cardio)}
          suggestions={cardio.alternatives.map((a, i) => ({ id: i, name: a.name, note: a.note, video: null }))}
          current={cardio.swap ? { libraryExerciseId: (() => { const i = cardio.alternatives.findIndex((a) => a.name === cardio.swap); return i >= 0 ? i : null; })(), name: cardio.swap } : null}
          coach={{ firstName: coachName, photo: null }}
          onSwap={(choice) => {
            setSwapOpen(false);
            // A library pick names itself; a suggestion is its place in the alternatives.
            const name = choice.customName ?? (choice.libraryExerciseId != null ? cardio.alternatives[choice.libraryExerciseId]?.name : null);
            if (name) save({ kind: "cardioSwap", name });
          }}
          onClose={() => setSwapOpen(false)}
        />
      )}
    </div>
  );
}

// The client telling the coach why they could not do a session. A quiet
// text button until tapped, then a field to say why.
export function SkipReason({ dayId, text, onSaved }: { dayId: number; text: string; onSaved?: () => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  const cancel = () => {
    setDraft(text);
    setEditing(false);
  };
  const save = (value: string) => {
    const next = value.trim();
    setEditing(false);
    setDraft(next);
    if (next === text.trim()) return;
    // Kept on the phone until sent (7 Nov, workoutOutbox.ts); the day was never begun.
    enqueueWorkout({ kind: "skip", text: next, dayId, startedAt: null });
    if (next) onSaved?.();
  };
  if (editing) {
    return (
      <div className="ts-skip editing">
        <span className="ts-skip-label">Reason</span>
        <textarea
          className="ts-skip-input"
          value={draft}
          autoFocus
          rows={2}
          maxLength={300}
          placeholder="Holiday, work trip, sick, injured, no time…"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") cancel();
          }}
        />
        <div className="ts-mynote-foot">
          {text && (
            <button type="button" className="ts-skip-clear" onClick={() => save("")}>
              Remove
            </button>
          )}
          <span className="ts-mynote-btns">
            <button type="button" className="ts-mynote-cancel" onClick={cancel}>
              Cancel
            </button>
            <button type="button" className="ts-skip-save" onClick={() => save(draft)} disabled={!draft.trim()}>
              Save
            </button>
          </span>
        </div>
      </div>
    );
  }
  return text ? (
    <button type="button" className="ts-skip said" onClick={() => setEditing(true)}>
      <span className="ts-skip-label"><Bars parts={["Couldn’t train"]} /></span>
      <span className="ts-skip-text">{text}</span>
    </button>
  ) : (
    <button type="button" className="ts-skip-open" onClick={() => setEditing(true)}>
      Couldn&rsquo;t train
    </button>
  );
}

// The coach's targets as columns, one order everywhere (3 Nov, Alex: 1 of docs/boards/drawn-several-ways-mockup.html):
// Sets, Reps (an en dash, 8–10), kg or lbs in the exercise's unit, RPE, Tempo, Rest (90s, or 2 min from 120s); a
// cardio's Time, Pace, Incline, Distance. Only what the coach filled in. Then the coach's own fields, each by its name
// (2 Dec, Alex: Add a field on Exercises), only those filled in on the exercise.
export function targetColumns(t: { sets?: number | null; reps?: string | null; weightKg?: number | null; unit?: WeightUnit | null; rpe?: number | string | null; tempo?: string | null; rest?: number | null; time?: string | null; pace?: string | null; incline?: string | null; distance?: string | null; own?: [string, string][] | null }): [string, string][] {
  const unit = t.unit ?? "kg";
  const reps = (t.reps ?? "").trim().replace(/\s*(?:-|–|to)\s*/i, "–");
  const rest = t.rest != null && t.rest > 0 ? (t.rest % 60 === 0 && t.rest >= 120 ? `${t.rest / 60} min` : `${t.rest}s`) : null;
  const text = (v: string | null | undefined) => v?.trim() || null;
  return (
    [
      t.sets != null && t.sets > 0 ? ["Sets", String(t.sets)] : null,
      reps ? ["Reps", reps] : null,
      t.weightKg != null ? [unitLabel(unit), fmtWeight(planToDisplay(t.weightKg, unit))] : null,
      t.rpe != null && String(t.rpe).trim() ? ["RPE", String(t.rpe)] : null,
      text(t.tempo) ? ["Tempo", text(t.tempo)!] : null,
      rest ? ["Rest", rest] : null,
      text(t.time) ? ["Time", text(t.time)!] : null,
      text(t.pace) ? ["Pace", text(t.pace)!] : null,
      text(t.incline) ? ["Incline", text(t.incline)!] : null,
      text(t.distance) ? ["Distance", text(t.distance)!] : null,
      ...(t.own ?? []).filter(([k, v]) => !!k.trim() && !!v.trim()),
    ] as ([string, string] | null)[]
  ).filter((c): c is [string, string] => !!c);
}
/** A cardio's targets as the band's columns (2 Dec, app/lib/cardioFields.ts): each field it asks, in its order, by its
    label, only those filled in. A row from before asks Time, Pace, Incline, Distance, the columns it always had. */
export const cardioColumns = (c: SessionCardio): [string, string][] => cardioTargetFigures(c);

/** A row asking just the four, as every row from before: drawn as it always was. */
export const asksTheFour = (c: SessionCardio) => c.fields.length === LEGACY_CARDIO_KEYS.length && c.fields.every((f, i) => f.key === LEGACY_CARDIO_KEYS[i]);

/** What the client types on a rogue session's cardio: a box a field. The four keep the words and the order they had
    (Minutes, Km, Km/h, Incline %); a row of its own fields its labels, with the unit after where it has one. */
export function cardioInputs(c: SessionCardio): { key: string; label: string; inputMode: "decimal" | "text" }[] {
  if (asksTheFour(c))
    return [
      { key: "time", label: "Minutes", inputMode: "decimal" },
      { key: "distance", label: "Km", inputMode: "decimal" },
      { key: "pace", label: "Km/h", inputMode: "decimal" },
      { key: "incline", label: "Incline %", inputMode: "decimal" },
    ];
  // A field with a unit is a number; one without may be words (`8 × 500 m`), so the full keyboard.
  return c.fields.map((f) => ({ key: f.key, label: f.unit ? `${f.label} ${f.unit}` : f.label, inputMode: f.unit ? "decimal" : "text" }));
}
/** Those boxes' figures as the row has them. */
export const cardioInputFigures = (c: SessionCardio): Record<string, string> => Object.fromEntries(cardioInputs(c).map((i) => [i.key, cardioFigure(c, i.key)]));

// The figures sized to the room they have (12 Nov, review of the band): the largest size up to 24px at which every
// figure and its word fit their column, never cut and never hidden. The columns share the width evenly while that keeps
// the figures at 16px or more; past that each column is as wide as it needs (`minmax(min-content, 1fr)`), down to
// 14px, and only when even that won't go on one line do they take two rows (20px at most), then three and on, as
// many as it takes (2 Dec: a cardio's own fields, up to eight). A figure keeps 6px free on
// its right (`.lw-target-v`), so two never run together (`3-1-1-0 2 min`). Measured from the figures as drawn, so a
// coach's own words for a pace or a tempo fit as well as `10–12`.
const FIG_MAX = 24;
const FIG_EVEN = 16;
const FIG_MIN = 14;
const FIG_AIR = 6;
const FIG_TWO_ROWS = 20;
type TargetFit = { size: number; per: number };
export function fitTargetGrid(grid: HTMLElement): TargetFit | null {
  const width = grid.clientWidth;
  const cols = Array.from(grid.children) as HTMLElement[];
  if (!width || !cols.length) return null;
  // Read in the page's own pixels, whatever transform the screen is under.
  const scale = grid.offsetWidth ? grid.getBoundingClientRect().width / grid.offsetWidth || 1 : 1;
  const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
  const items = cols.map((col) => {
    const v = col.querySelector<HTMLElement>(".lw-target-v");
    const h = col.querySelector<HTMLElement>(".lw-target-h");
    const style = v ? getComputedStyle(v) : null;
    const at = style ? parseFloat(style.fontSize) || FIG_MAX : FIG_MAX;
    const pad = style ? (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0) : 0;
    // A figure's width for each pixel of its size (its type alone, not its air), and its word's width, which stays put.
    return { em: v ? Math.max(0, v.getBoundingClientRect().width / scale - pad) / at : 0, word: h ? h.getBoundingClientRect().width / scale : 0 };
  });
  const widest = Math.max(...items.map((i) => i.em)) || 1;
  // One row, then two, then as many as it takes (2 Dec: a cardio may ask eight fields), each row `ceil(n / rows)` wide.
  const rows: number[] = [];
  for (let r = 1; r <= items.length; r++) {
    const per = Math.ceil(items.length / r);
    if (!rows.includes(per)) rows.push(per);
  }
  for (const per of rows) {
    const room = width - (per - 1) * gap - 0.5;
    const needs = (size: number) => {
      let sum = 0;
      for (let c = 0; c < per; c++) {
        let w = 0;
        for (let i = c; i < items.length; i += per) w = Math.max(w, items[i].em * size + FIG_AIR, items[i].word);
        sum += w;
      }
      return sum;
    };
    // Two rows or more are a taller band already, so their figures stop at 20px.
    const top = per === items.length ? FIG_MAX : FIG_TWO_ROWS;
    let size = Math.min(top, Math.max(FIG_EVEN, Math.floor(room / per / widest)));
    while (size >= FIG_MIN && needs(size) > room) size--;
    if (size >= FIG_MIN) return { size, per };
  }
  // Not even a figure a row fits at 14px: a figure a row, as small as it goes.
  return { size: FIG_MIN, per: 1 };
}
function useTargetFit(sig: string) {
  const grid = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<TargetFit | null>(null);
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    let live = true;
    let frame = 0;
    const run = () => {
      if (!live) return;
      const f = fitTargetGrid(el);
      if (f) setFit((p) => (p && p.size === f.size && p.per === f.per ? p : f));
    };
    run();
    // Again when the room changes (a fold opening, the phone turned) and once the type has loaded; a frame later, so a
    // new size is never set inside the observer's own pass.
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(run);
    });
    ro?.observe(el);
    document.fonts?.ready.then(run);
    return () => {
      live = false;
      ro?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [sig]);
  return [grid, fit] as const;
}

// The targets, one drawing on the exercise page, the session overview and the cardio page (3 Nov, Alex): the purple
// band since 12 Nov (Alex: C of docs/boards/workout-a2-mockup.html), a soft training-purple tint with a 2px purple line
// on its left, TARGET in purple, then a column for each figure, the figure in ink over its word in small grey caps, the
// columns sharing the width evenly, the figures sized to fit (`fitTargetGrid`; `.lw-target`, `dense` from five).
export function TargetTable({ cols }: { cols: [string, string][] }) {
  const [grid, fit] = useTargetFit(cols.map((c) => c.join("\u0001")).join("\u0002"));
  if (!cols.length) return null;
  const n = cols.length;
  // Before the first measure (and without one): a size that fits the usual figures at that many columns.
  const guess = n <= 3 ? FIG_MAX : n === 4 ? 20 : n === 5 ? 18 : FIG_EVEN;
  return (
    <div className="lw-target">
      <span className="lw-target-label">Target</span>
      <div ref={grid} className={`lw-target-grid${n >= 5 ? " dense" : ""}`} style={{ "--tv": `${fit?.size ?? guess}px`, "--per": fit?.per ?? n } as CSSProperties}>
        {cols.map(([name, v]) => (
          <span key={name} className="lw-target-col">
            <b className="lw-target-v">{v}</b>
            <span className="lw-target-h">{name}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

// The workout's eyebrow, `Push | Exercise 3 of 6` (12 Nov, review of A2): the count always whole, the session's name
// before it cut with an ellipsis when the line is short, and gone with its bar once not even a few letters of it fit,
// so nothing is cut off unseen and no bar is left on its own (`.wo-eyebrow.fit`). On the exercise page and the cardio.
export function EyebrowFacts({ session, count }: { session?: ReactNode; count: ReactNode }) {
  return (
    <div className="wo-eyebrow fit">
      {session ? (
        <span className="wo-eyebrow-lead">
          <span className="wo-eyebrow-session">{session}</span>
          <Bar />
        </span>
      ) : null}
      <span className="wo-eyebrow-count">{count}</span>
    </div>
  );
}
