"use client";

import { ConfirmChoice, ConfirmText, ConfirmThing, type ConfirmThingProps } from "../ConfirmParts";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import type React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PhaseDialog, phaseForm as planPhaseForm, type DraftPlan } from "../plan/PlanDraft";
import { addExerciseToLibraryAction, backToTargetAction, makeSwapMainAction, markProgramNoteSeenAction, markSeenAction, markVideoSeenAction, setRowDemoHiddenAction, addGymAction, addProgramWeekAction, addSessionAction, applyDayChangesAction, applyDayToLaterWeeksAction, addClientPhaseAction, cancelProgramScheduleAction, clearExerciseDemoAction, copyProgramDayAction, copyProgramWeekAction, deployProgramAction, removeGymAction, removeProgramWeekAction, deletePhaseAction, removeSessionAction, removeVideoRequestAction, renameProgramAction, reorderSessionsAction, requestExerciseVideoAction, scheduleProgramDeployAction, sendChatMessageAction, sendVideoReplyAction, setExerciseAlternativesAction, setCardioAlternativesAction, setExerciseDemoLinkAction, setHomeGymAction, updateClientPhaseAction, uploadExerciseVideoAction, type DayChangesPayload, saveProgramColumnsAction } from "../../../lib/actions";
import type { MessageLink } from "../../../lib/messageLinks";
import { uploadFirst } from "../../../lib/uploadFirst";
import { newOnceKey } from "../../../lib/onceKey";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "../../../components/ui/dropdown-menu";
import { Dialog, DialogClose, DialogContent, DialogDescription } from "../../../components/ui/dialog";
import { Popover, PopoverAnchor, PopoverContent } from "../../../components/ui/popover";
import { ApplyIcon, ArrowDownIcon, IntoIcon, CalendarIcon, ChatIcon, NoteIcon, ChevronDownIcon, ChevronRightIcon, ColumnsIcon, CompassIcon, CopyIcon, DumbbellIcon, MoreIcon, PlayIcon, PlusIcon, TrashIcon } from "../../../components/icons";
import { PhotoIcon, VideoIcon } from "../../VideoRequestButton";
import HelpTip from "../HelpTip";
import ClientNote from "./ClientNote";
import ApplyChangesDialog from "./ApplyChanges";
import { previewApplySessionAction, previewApplyWeekAction } from "./applyPreview";
import { changedWeeks, type ApplyPreview } from "./applyShape";
import MediaReviewModal, { reviewable, type MediaReview, type ThreadItem } from "../media-review/MediaReviewModal";
import PhaseDatesDialog from "../PhaseDatesDialog";
import PhaseSwitcher from "../PhaseSwitcher";
import { goToHash, useTodoHandlers } from "../TodoStrip";
import { landOn, landOnSoon } from "../../../lib/landOn";
import { pinOnScreen, putOnScreen } from "./pinOnScreen";
import { AfterWorkoutCheck, GoalsNotePills, GripIcon, WeekRail } from "./TrainingParts";
import "./trn.css";
import "./week-switch.css";
import { SortableItem, SortableList } from "../Sortable";
import { useOpenChat } from "../ChatPanel";
import Picker from "../Picker";
import AskVideoDialog from "./AskVideoDialog";
import SessionSubstitutesDialog from "./SessionSubstitutesDialog";
import { FEATURES } from "../../../lib/features";
import DemoVideoDialog, { type CoachClip } from "./DemoVideoDialog";
import ClientGymsDialog from "./ClientGymsDialog";
import DeleteSessionDialog from "./DeleteSessionDialog";
import ScheduleDialog from "./ScheduleDialog";
import { addDays } from "../phases/timeline";
import { stateTagStyle } from "../../phaseChrome";
import ExerciseProgressDialog, { type ProgressSession } from "./ExerciseProgressDialog";
import DatePick from "../DatePick";
import { dayMonth } from "../../../lib/dayMonth";
import { pic } from "../../../lib/pic";
import { Sep, SepJoin } from "../Sep";
import { SaveStatus } from "../SaveStatus";
import { useHoldRefresh } from "../holdRefresh";
import { weekDue, type DotTrail } from "../dots";
import { PopupTitle } from "../PopupWho";
import { CARDIO_FIELD_PRESETS, LEGACY_CARDIO_FIELDS, LEGACY_CARDIO_KEYS, MAX_CARDIO_FIELDS, MAX_EXERCISE_COLUMNS, cardioFigure, isLegacyCardioKey, isSafeCardioKey, ownCardioFieldKey, withCardioUnit, type CardioFieldDef, type ExerciseColumnKey, type OwnExerciseField, type ProgramColumns } from "../../../lib/cardioFields";
import CardioColumns, { AddFieldLine } from "./CardioColumns";

// The calmer builder, as a draft on real data. Nothing here saves: every
// action ends in a toast. What it settles, against the current builder:
//
// - One row an exercise: the name (note, and tempo / rest when their columns
//   are off, under it), the columns switched on, what the client did, and
//   the 7 / 30 day trends. A click on a trend opens every set the client
//   logged on it, week by week.
// - One status a session. Fewer borders. The week strip is plain chips with
//   one pill a session, filled once the client did it.
// - Every control is a shadcn part: menus, dialogs, tabs, toggles, toasts.
// - Edits queue on the session's own bar at its foot: cells typed into, rows
//   added, removed or dragged into a new order, the name. Apply lands them.

export type Gym = { id: number; name: string; home: boolean; /** The picker's colour and the gym's use (15 Oct), for the gyms pop-up. */ color: string; rgb: string; sessions8w: number; lastSessionAt: string | null; /** The picture the client gave it in their app (20 Oct), and whether it is a gym, home or hotel. */ logo?: string | null; kind?: "gym" | "home" | "hotel"; /** Trained at once (6 Nov, Alex): on its sessions and in the gyms pop-up, never planned for. */ once?: boolean };
export type Library = { slug: string; label: string; exercises: { id: number; name: string; /** Its muscle group and its demo (15 Oct): the substitutes and variation pop-ups. */ group?: string; video?: string | null; /** The coach's default cue (Library page): the note it starts with when added. */ cue?: string; /** Close grip, wide grip… (Library page): one can be picked per row; its own cue, if any, is the note the row starts with. */ variations?: PickedVariation[] }[] }[];
/** A variation as the picker hands it over with the exercise. */
export type PickedVariation = { id: number; name: string; cue?: string; /** Its own demo (15 Oct). */ video?: string | null };
/** A cardio movement from the coach's library, offered when a cardio is added, with its default cue. */
export type CardioMove = { name: string; cue: string };
export type DraftRow = {
  id: number;
  /** Sets of the coach's the client took off this session (10 Nov, Alex). */
  removed?: number;
  /** The library exercise behind the row: demos are set per exercise. */
  exerciseId: number;
  /** The exercise's variation asked for (close grip…); its name is already in `name`. */
  variationId?: number | null;
  name: string;
  sets: number;
  reps: string;
  kg: number | null;
  gymKg: { gym: string; kg: number | null }[];
  rpe: number | null;
  tempo: string | null;
  rest: number | null;
  /** The coach's own fields' figures by key (2 Dec, Alex: Columns' Add a field on Exercises). */
  own?: Record<string, string>;
  note: string | null;
  logged: { set: number; kg: number | null; reps: number | null; rpe: number | null; gym: string | null }[];
  video: { requestId: number; /** Ask every session (15 Oct). */ recurring?: boolean; state: "asked" | "in" | "replied"; note: string | null; reply: string | null; /** The file the client sent, and the one the coach sent back (9 Oct). */ src: string | null; replySrc: string | null; /** A photo or a video; sent unasked; about the swap; with the client's words (9 Oct). */ media: "video" | "photo"; fromClient: boolean; about: "swap" | null; clientNote: string | null; /** When it came in and when it was answered; a recorded review's length and drawings (12 Oct). */ sentAt?: string | null; repliedAt?: string | null; replyDurationMs?: number | null; replyAnnotations?: number | null } | null;
  /** The demo the client sees on this exercise: the library's, else one set on this row long ago. */
  demo: { url: string; source: "library" | "row" } | null;
  /** How many of the coach's clients have this exercise on a sheet. */
  demoClients?: number;
  /** The coach keeping that demo off this prescription for this client. */
  demoHidden: boolean;
  /** Every session of the exercise the 7 and 30 days cells count (23 Oct, Alex): any programme, any gym, by the calendar; the progress pop-up. */
  history: ProgressSession[];
  /** An assisted lift, by the exercise's name or its variation's (23 Oct). */
  assisted?: boolean;
  /** What the client did instead, when they swapped the exercise. */
  swap: string | null;
  /** The swap was made the main exercise already (5 Dec, makeSwapMain). */
  swapMain?: boolean;
  /** The swap in full: what, when, and the sets logged on it (kept out of this row's numbers). */
  /** The chat about this exercise, both sides, oldest first. */
  exerciseChat: { id: number; mine: boolean; text: string; when: string; at?: number; media?: { path: string; type: string } | null }[];
  /** A personal best in this session (24 Oct, Alex): the sets, the heaviest, the best before it (none for an assisted lift). */
  pb?: { sets: number[]; kg: number; prevKg: number | null; assisted: boolean } | null;
  swapInfo: { name: string; typed: boolean; when: string; sets: { set: number; kg: number | null; reps: number | null; rpe: number | null; gym: string | null }[] } | null;
  /** What the coach offers instead when the machine is taken, on this session. */
  alternatives: { exerciseId: number; name: string; note: string }[];
  /** The library's substitutes for the exercise (14 Oct), offered too unless libraryOff. */
  librarySubstitutes: { exerciseId: number; name: string; note: string }[];
  libraryOff: boolean;
  /** Library substitutes switched off on this session (15 Oct). */
  libraryHidden: number[];
  /** The client's last top set on each variation of this exercise (15 Oct), null being the standard exercise. */
  variationLast: { variationId: number | null; weight: number; reps: number; date: string }[];
  d7: number | null;
  d30: number | null;
  /** A lift newer than the window before: its change counts from its first day, this one (30 Oct, Alex). */
  d7Since: string | null;
  d30Since: string | null;
  /**
   * The weight rule raised this row's weight above the same session's the week before (24 Nov, Alex; docs/boards/
   * target-rule-mockup.html): from what, and the set behind it (its weight and reps, its week of the programme, the
   * range it sat in as words). Null for a weight the coach typed, one that stayed, or one the rule can't account for.
   */
  raisedFrom?: { from: number; kg: number; reps: number | null; week: number; in?: string | null; range: string | null } | null;
  /**
   * A figure not reached in 3 sessions in a row (24 Nov, Alex: B of docs/boards/target-rule-mockup.html): how many, the
   * figure asked, the best set inside the range in that run, what the ⋯ puts back (the coach's own when the rule raised
   * it, else that best) and the weeks of the programme still asking it. Null when it was reached or let go.
   */
  missed?: { sessions: number; fromKg: number; best: { kg: number; reps: number } | null; to: { kg: number; back: boolean } | null; weeks: number[] } | null;
};
/** swap: what the client did instead; alternatives: what the coach offers (names, with a note). */
export type DraftCardio = { id: number; name: string; time: string; pace: string; incline: string; distance: string; /** What it asks, in its order (2 Dec, Alex): a row from before, the four. */ fields: CardioFieldDef[]; /** The figures of fields past the four, by key. */ values: Record<string, string>; notes: string; done: boolean; swap?: string | null; alternatives?: { name: string; note: string }[] };
export type DraftSession = { /** Duplicates of it the client trained this week (9 Nov, Alex). */ copies?: number[]; /** A duplicate or a rogue session, drawn under the week's. */ extra?: "copy" | "rogue"; id: number; number: number; name: string; setsPlanned: number; setsLogged: number; gym: string | null; /** The gym it was trained at, for its face on the row (6 Nov, Alex). */ gymId?: number | null; skip: string | null; duration: number | null; ended: string | null; note: string | null; /** What the client answered on ending the session (the workout questionnaire): 1 to 10, a number, or words. */ answers?: { label: string; kind: "scale" | "number" | "text"; value: number | null; text: string | null; unit: string }[]; rows: DraftRow[]; cardio: DraftCardio[]; /** The later weeks (screen index) with this session's slot and nothing logged in it: what "Also delete it from" reaches. */ laterWeeks?: number[] };
/** A workout the client ended, with what they answered on ending it (the answers feed). */
export type DraftAnswered = { dayId: number; weekIdx: number; weekLabel: string; name: string; ended: string; duration: number | null; gym: string | null; note: string | null; answers: { label: string; kind: "scale" | "number" | "text"; value: number | null; text: string | null; unit: string }[] };
/** A rogue session as the coach sees it: when, how long, and what was logged. */
export type DraftProgram = {
  id: number;
  /** The plan behind the tab (10 Oct): today, this week, every phase and programme, for the New phase dialog the Plan tab has. */
  planCtx: Pick<DraftPlan, "today" | "thisWeek" | "phases" | "programs">;
  /** Every workout ended in this programme, newest first, with its answers. */
  answersFeed: DraftAnswered[];
  programs: { id: number; name: string; weeks: number; state: "live" | "past" | "scheduled" | "draft" }[];
  name: string;
  status: "live" | "past" | "scheduled" | "draft";
  totalWeeks: number;
  /** The programme's first week number in the client's calendar; a screen week index + this - 1 is the server's week. */
  startWeek: number;
  /** The training phase on the plan that carries its dates, if one does. */
  phaseId: number | null;
  /** What the client is asked as they end a workout in it: 1 to 10, a value, or words. */
  workoutQuestions: { id: string; label: string; kind?: "scale" | "number" | "text"; unit?: string }[];
  /** The coach's goals for the phase, up to three. */
  goals: string[];
  /** The coach's note to the client on this phase, top of their Training tab. */
  coachNote: string;
  startDate: string | null;
  endDate: string | null;
  weekIdx: number;
  /** No end (26 Oct): "Ongoing" and the week, no total. */
  openEnded?: boolean;
  liveIdx: number;
  /** trained: each session completed; missed: begun and left unfinished; skipped: the client said they couldn't do it. Neither: not started. */
  /** print: what a copy of the week would carry, so a week the same as another offers no copy of it. */
  weeks: { index: number; label: string; print: string; filled: number; trained: boolean[]; missed: boolean[]; skipped: boolean[]; /** Duplicates and rogue sessions the client trained that week. */ duplicates?: number; rogues?: number; state: "past" | "live" | "ahead" }[];
  sessions: DraftSession[];
  /**
   * What the applies would change, read for the week loaded (`week`, its index) as their confirms read it
   * (applyPreviewData.ts), in kg and in lbs: `rest`, the later weeks Apply to the rest would change; `sessions`, by
   * session id, whether its Apply to remaining weeks would change one. Null for a done week or the last.
   */
  apply?: { week: number; rest: { kg: number[]; lbs: number[]; /** The changes Apply would carry, each once (16 Nov). */ count?: { kg: number; lbs: number }; /** Its confirm's list (27 Nov), drawn at once. */ preview?: ApplyPreview }; sessions: Record<number, { kg: boolean; lbs: boolean; preview?: ApplyPreview }> } | null;
  /** The weeks whose copy would change the week on screen (25 Oct), as Apply to the rest reads a change. */
  copyIn?: { week: number; kg: number[]; lbs: number[] } | null;
  /** The client's rogue sessions (19 Oct), by week index: their own workouts off the plan, read only. */
  /** The week's duplicates, drawn as its sessions, read only (9 Nov, Alex). */
  copySessions?: DraftSession[];
  /** The week's rogue sessions, drawn the same way. */
  rogueSessions?: DraftSession[];
  /** The client's body weight now (latest reading, else their starting weight; 23 Oct): what an assisted lift really lifts is this less the help. */
  bodyKg: number | null;
  gyms: Gym[];
  /** Every gym, the ones trained at once too (6 Nov, Alex): the faces on the session rows and the gyms pop-up. */
  allGyms?: Gym[];
  /** What each of the coach's cardio asks, by its name in lower case (2 Dec, coachCardioFieldSets): a new row starts with it. */
  cardioFieldSets?: Record<string, CardioFieldDef[]>;
  /** The Columns menu as the coach left it for this programme (2 Dec, Alex): exercise columns and the cardio fields. */
  columns?: ProgramColumns | null;
  /** The client's note to the coach on this programme. */
  /** The client's note on it; seen: the coach has opened this version. */
  note: { text: string; when: string; seen: boolean } | null;
};
/** One week's own part of the draft (27 Nov; loadTrainingWeek, /api/admin/training-week): what a week switched to on screen swaps in. */
export type TrainingWeek = Pick<DraftProgram, "weekIdx" | "sessions" | "copySessions" | "rogueSessions" | "apply" | "copyIn"> & { programId: number };

// ---- Draft-only bits ---------------------------------------------------------
const savedToast = (what: string) => toast.success("Saved", { description: what });
const fd = (o: Record<string, string | number | null | undefined>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) if (v != null) f.set(k, String(v));
  return f;
};
const LB = 2.20462;
// Weights to the nearest half: a set logged in pounds is stored as kilos
// with long decimals (110 lb is 49.8952 kg), which read as noise.
const half = (x: number) => Math.round(x * 2) / 2;
const kgOf = (v: number | null, lbs: boolean) => (v == null ? "—" : `${half(lbs ? v * LB : v)}`);
/** The green arrow's words (24 Nov, Alex: "Up from 115: Alex did 120 × 6 in week 5, inside 4–6."), in the unit picked. */
const raisedWords = (r: Pick<DraftRow, "raisedFrom">, first: string, lbs: boolean) => {
  const x = r.raisedFrom;
  if (!x) return null;
  const set = x.reps != null ? `${kgOf(x.kg, lbs)} × ${x.reps}` : kgOf(x.kg, lbs);
  const range = x.range ? (/or more$/.test(x.range) ? `, at ${x.range}` : `, inside ${x.range}`) : "";
  return `Up from ${kgOf(x.from, lbs)}: ${first} did ${set} in week ${x.week}${x.in ? ` of ${x.in}` : ""}${range}.`;
};
/** A figure not reached, its words (24 Nov, Alex: "Not reached in 3 sessions | best 120 × 6"), in the unit picked. */
const missedWords = (m: NonNullable<DraftRow["missed"]>, lbs: boolean) => `Not reached in ${m.sessions} sessions${m.best ? ` | best ${kgOf(m.best.kg, lbs)} × ${m.best.reps}` : ""}`;
/** The ⋯'s and the strip's action for it: back to the coach's own, or to the run's best. */
const missedAction = (to: { kg: number; back: boolean }, lbs: boolean) => `${to.back ? "Back to" : "Set to"} ${kgOf(to.kg, lbs)} ${lbs ? "lbs" : "kg"}`;
const restOf = (s: number | null) => (s == null ? null : s >= 60 && s % 60 === 0 ? `${s / 60} min` : s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s}s`);
const MAX_SESSIONS = 7;
/** The clock, for autosave's pauses (kept out of render). */
const nowMs = () => Date.now();
/** The session a save was last made in, kept for the tab: opened again when the page loads anew right after it. */
const REOPEN_KEY = "trn-reopen";
const MAX_COLS = MAX_EXERCISE_COLUMNS;
/** A column of the coach's own as wide as its name in the heads' small caps (10.5px, .16em: about 8.2px a letter), so
    `SEAT HEIGHT` stays on one line; 84px at the least, 140 at the most. */
const ownColW = (f: { label: string }) => Math.min(140, Math.max(84, Math.ceil(f.label.length * 8.2 + 8)));
/** Weeks in as few words as they take: "week 5", "weeks 5–6", "weeks 4 and 6", "weeks 2, 4 and 6". */
const weeksWords = (indexes: number[]) => {
  const ws = [...indexes].sort((a, b) => a - b);
  if (ws.length === 0) return "";
  if (ws.length === 1) return `week ${ws[0]}`;
  if (ws.every((w, i) => i === 0 || w === ws[i - 1] + 1)) return `weeks ${ws[0]}–${ws[ws.length - 1]}`;
  return `weeks ${ws.slice(0, -1).join(", ")} and ${ws[ws.length - 1]}`;
};

type AddedExercise = { kind: "exercise"; exerciseId: number | null; /** The exercise's variation picked with it; its name is already in `name`. */ variationId?: number | null; name: string; sets: number | string; reps: string; kg: number | null; rpe?: string; tempo?: string; rest?: string; note?: string; /** The coach's own fields typed, by key (2 Dec). */ own?: Record<string, string> };
/** A cardio being added: its own fields (2 Dec, Alex: what the coach's latest cardio of the name asks, else Time and
 *  Distance) and their figures by key, as typed. */
type AddedCardio = { kind: "cardio"; name: string; note: string; fields: CardioFieldDef[]; figures: Record<string, string> };
type Added = { key: number } & (AddedExercise | AddedCardio);
type Edits = { name?: string; note?: string; sets?: string; reps?: string; kg?: number | null; gymKg?: Record<string, number | null>; rpe?: string; tempo?: string; rest?: string; /** The coach's own fields typed, by key (2 Dec), merged key by key. */ own?: Record<string, string> };
/** A cardio row's queued change: its name, note, its whole new list of fields (2 Dec) and figures by field key, as typed. */
type CardioEdit = { name?: string; notes?: string; fields?: CardioFieldDef[]; figures?: Record<string, string> };
/** Two queued changes on one cardio as one (the newer wins; figures key by key; a list never shared). */
const mergeCardioEdit = (a: CardioEdit | undefined, b: CardioEdit | undefined): CardioEdit => {
  const out: CardioEdit = { ...(a ?? {}), ...(b ?? {}) };
  const fields = b?.fields ?? a?.fields;
  if (fields) out.fields = fields.map((f) => ({ ...f }));
  if (a?.figures || b?.figures) out.figures = { ...(a?.figures ?? {}), ...(b?.figures ?? {}) };
  // A field taken off takes its typed figure with it.
  if (b?.fields && out.figures) out.figures = Object.fromEntries(Object.entries(out.figures).filter(([k]) => b.fields!.some((f) => f.key === k)));
  return out;
};
/** A figure set on a row as it shows: one of the four in its column, any other in values. */
const putCardioFigure = (c: DraftCardio, key: string, v: string) => {
  if (isLegacyCardioKey(key)) c[key] = v;
  else if (isSafeCardioKey(key)) c.values = { ...c.values, [key]: v };
};
/** A cardio row as it shows with its queued change on it: a field taken off takes its figure with it. */
const cardioView = (c: DraftCardio, e: CardioEdit | undefined): DraftCardio => {
  if (!e) return c;
  const out: DraftCardio = { ...c, values: { ...c.values }, fields: (e.fields ?? c.fields).map((f) => ({ ...f })) };
  if (e.name !== undefined) out.name = e.name;
  if (e.notes !== undefined) out.notes = e.notes;
  if (e.fields) {
    const keys = new Set(e.fields.map((f) => f.key));
    for (const k of LEGACY_CARDIO_KEYS) if (!keys.has(k)) out[k] = "";
    for (const k of Object.keys(out.values)) if (!keys.has(k)) delete out.values[k];
  }
  for (const [k, v] of Object.entries(e.figures ?? {})) putCardioFigure(out, k, v);
  return out;
};
/** A cardio's filled-in figures as facts, in its order (2 Dec): a figure with its unit as it reads (`20 min`), one
 *  without a unit named (`Damper 6`). */
const cardioFacts = (c: DraftCardio) =>
  c.fields
    .map((f) => [f, cardioFigure(c, f.key).trim()] as const)
    .filter(([, v]) => !!v)
    .map(([f, v]) => (f.unit ? v : `${f.label} ${v}`));
/** Typed figures for the server: a bare number gets its field's unit ("15" → "15 min", "8" → "8%"); anything else as typed. */
const cardioFiguresOut = (figures: Record<string, string> | undefined, fields: CardioFieldDef[]) =>
  Object.fromEntries(Object.entries(figures ?? {}).map(([k, v]) => [k, withCardioUnit(v, fields.find((f) => f.key === k)?.unit ?? CARDIO_FIELD_PRESETS.find((f) => f.key === k)?.unit ?? "")]));
type Pending = { added: Added[]; removed: number[]; cardioRemoved: number[]; edits: Record<number, Edits>; cardioEdits: Record<number, CardioEdit>; order: number[] | null; cardioOrder: number[] | null; renamed: string | null; alsoRemaining: boolean };
const emptyPending = (): Pending => ({ added: [], removed: [], cardioRemoved: [], edits: {}, cardioEdits: {}, order: null, cardioOrder: null, renamed: null, alsoRemaining: false });
/** A session's cardio in the order the coach dragged them into, else as saved; any not in that order follow. */
const cardioInOrder = <C extends { id: number }>(s: { cardio: C[] }, p: Pending): C[] =>
  p.cardioOrder ? [...p.cardioOrder.map((id) => s.cardio.find((c) => c.id === id)).filter((c): c is C => !!c), ...s.cardio.filter((c) => !p.cardioOrder!.includes(c.id))] : s.cardio;
const pendingCount = (p: Pending) => p.added.length + p.removed.length + p.cardioRemoved.length + Object.keys(p.edits).length + Object.keys(p.cardioEdits).length + (p.order ? 1 : 0) + (p.cardioOrder ? 1 : 0) + (p.renamed != null ? 1 : 0);

type Dlg =
  | { kind: "progress"; rowId: number; /** The cell clicked: the pop-up opens on its window. */ window?: "7" | "30" }
  | { kind: "editExercise"; sessionId: number; rowId: number }
  | { kind: "editCardio"; sessionId: number; cardioId: number }
  | { kind: "cardioAlternatives"; sessionId: number; cardioId: number }
  | { kind: "video"; rowId: number }
  | { kind: "demo"; rowId: number }
  | { kind: "alternatives"; rowId: number }
  | { kind: "newVariation"; rowId: number }
  | { kind: "message"; label: string; link?: MessageLink }
  | { kind: "copySession"; sessionId: number }
  | { kind: "applyLater"; sessionId: number }
  | { kind: "copyWeek"; from: number }
  | { kind: "copyForward" }
  | { kind: "deleteSession"; sessionId: number }
  | { kind: "removeRow"; sessionId: number; rowId: number }
  | { kind: "swapMain"; sessionId: number; rowId: number }
  | { kind: "removeCardio"; sessionId: number; cardioId: number }
  | { kind: "deploy" }
  | { kind: "liveNow" }
  | { kind: "backToDraft" }
  | { kind: "dates" }
  | { kind: "gyms"; focus?: number }
  | { kind: "newProgram" }
  | { kind: "note" }
  | { kind: "removeWeek" }
  | { kind: "deletePhase" }
  | null;

type TrainingProps = { clientId: number; firstName: string; /** Opens in lbs (Settings, Preferences, 27 Oct); KG/LBS still switches it. */ lbsFirst?: boolean; program: DraftProgram; library: Library; cardioMoves?: CardioMove[]; coachVideos?: CoachClip[]; /** The dot trail (dots.ts): the weeks and sessions with something the coach owes; an exercise's own is its video mark in rust. */ dots?: DotTrail };
function TrainingScreen({ clientId, firstName, lbsFirst = false, program, library, cardioMoves = [], coachVideos = [], dots, nav }: TrainingProps & { /** Another week swapped in place (27 Nov; TrainingDraft below). */ nav: WeekNav }) {
  // An exercise added from the library starts with its default cue as the note (5 Oct).
  const cueOf = (exerciseId: number | null) => (exerciseId == null ? "" : library.flatMap((g) => g.exercises).find((e) => e.id === exerciseId)?.cue ?? "");
  const router = useRouter();
  // Every read of the page again goes through here (27 Nov): the weeks read ahead are let go, since whatever was just
  // saved may have changed them, and the wrapper notes when it went, so a week switched to just after it reads the page
  // again too (a read still on its way when the address moves is dropped by Next).
  const refresh = useCallback(() => {
    nav.forget();
    router.refresh();
  }, [nav, router]);
  const [lbs, setLbs] = useState(lbsFirst);
  const unit = lbs ? "lbs" : "kg";
  // The product's six columns, six at a time; what the client did and the
  // two trends are always there. A cardio row has its own fields (2 Dec), so Columns is the exercises' alone.
  // Kept with the programme (2 Dec, Alex): what the coach turned on or off is there after a reload.
  const savedEx = program.columns?.exercise ?? {};
  const [picked, setCols] = useState({ sets: true, reps: true, weight: true, rpe: true, tempo: false, rest: false, ...savedEx });
  // The columns the coach has turned on or off themselves: their choice wins over "in use".
  const [touched, setTouched] = useState<Partial<Record<keyof typeof picked, boolean>>>(() => Object.fromEntries(Object.keys(savedEx).map((k) => [k, true])));
  // The cardio fields every cardio of this programme asks (2 Dec, Alex: "that should be built into columns in the cardio
  // section"): as saved, else the four, with any field a row already has after them.
  // Columns shows one part at a time (2 Dec, Alex: "a toggle between exercise and cardio, so it's not this super long list").
  const [colTab, setColTab] = useState<"exercise" | "cardio">("exercise");
  const [ccols, setCcols] = useState<CardioFieldDef[]>(() => {
    if (program.columns?.cardio?.length) return program.columns.cardio.map((x) => ({ ...x }));
    const out = LEGACY_CARDIO_FIELDS.map((x) => ({ ...x }));
    for (const s of program.sessions) for (const c of s.cardio) for (const x of c.fields) if (!out.some((o) => o.key === x.key) && out.length < MAX_CARDIO_FIELDS) out.push({ ...x });
    return out;
  });
  // The coach's own exercise fields (2 Dec, Alex: "Add a field" on Exercises, as on Cardio), kept with the programme; a
  // column each while ticked on.
  const [eown, setEown] = useState<OwnExerciseField[]>(() => (program.columns?.exerciseOwn ?? []).map((f) => ({ ...f })));
  const ownOn = eown.filter((f) => !f.hidden);
  // Saved at once, as the after-workout check; the screen never waits on it.
  const exSaved = useRef<Partial<Record<ExerciseColumnKey, boolean>>>({ ...savedEx });
  const ownSaved = useRef<OwnExerciseField[]>(eown);
  const saveColumns = (next: { exercise?: Partial<Record<ExerciseColumnKey, boolean>>; cardio?: CardioFieldDef[]; exerciseOwn?: OwnExerciseField[] }) => {
    if (next.exercise) exSaved.current = next.exercise;
    if (next.exerciseOwn) ownSaved.current = next.exerciseOwn;
    void saveProgramColumnsAction(program.id, { exercise: exSaved.current, cardio: next.cardio ?? ccols, exerciseOwn: ownSaved.current }).catch(() => toast.error("Columns not saved"));
  };
  const [sessions, setSessions] = useState<DraftSession[]>(program.sessions);
  const [, startTransition] = useTransition();
  // Every save goes to the server, then the page re-reads; what is on screen
  // follows the server's answer (derived-state resets below).
  // A demo turned on or off for the client on its play button, shown at once (25 Oct, Alex).
  const [demoOff, setDemoOff] = useState<Record<number, boolean>>({});
  // No Saved toast (16 Nov, Alex: the audit): the tab's own status says All changes saved; only a failure pops up.
  // `said` stays on the calls as their note of what each save is.
  const act = (fn: () => Promise<unknown>, said?: string) =>
    startTransition(async () => {
      void said;
      const r = await fn();
      refresh();
      if (r && typeof r === "object" && "ok" in r && (r as { ok: boolean }).ok === false) toast.error((r as { error?: string }).error ?? "Something went wrong");
      else if (typeof r === "string" && r) toast.error(r);
    });
  // Compared by content: every refresh hands in new objects with the same
  // values, and resetting on those collapsed panels and threw work away.
  // Worked out again only when the server hands in other lists (27 Nov: every render stringified every row's history).
  const sessionsKey = useMemo(() => JSON.stringify([program.sessions, program.copySessions ?? [], program.rogueSessions ?? []]), [program.sessions, program.copySessions, program.rogueSessions]);
  const [seenProgram, setSeenProgram] = useState(sessionsKey);
  // Sessions being added: shown at once (20 Oct, Alex: Add session waited for the save and the page's read), until the read brings the real ones.
  const [incoming, setIncoming] = useState(0);
  if (seenProgram !== sessionsKey) {
    setSeenProgram(sessionsKey);
    setSessions(program.sessions);
    setIncoming(0);
  }
  const inUse = {
    rpe: sessions.some((x) => x.rows.some((r) => r.rpe != null)),
    tempo: sessions.some((x) => x.rows.some((r) => !!r.tempo)),
    rest: sessions.some((x) => x.rows.some((r) => r.rest != null)),
  };
  // RPE, Tempo and Rest show by themselves while in use, until the coach turns one off: then it stays off, as Sets,
  // Weight and Reps do (23 Oct, Alex: "I can toggle the others, I can't for RPE"). The values stay; only the table hides.
  const cols = {
    ...picked,
    rpe: touched.rpe ? picked.rpe : picked.rpe || inUse.rpe,
    tempo: touched.tempo ? picked.tempo : picked.tempo || inUse.tempo,
    rest: touched.rest ? picked.rest : picked.rest || inUse.rest,
  };
  // The coach's own count too: eight columns at most, so the table still fits a laptop.
  const onCount = Object.values(cols).filter(Boolean).length + ownOn.length;
  const [gyms, setGyms] = useState<Gym[]>(program.gyms);
  const gymsKey = useMemo(() => JSON.stringify(program.gyms), [program.gyms]);
  const [seenGyms, setSeenGyms] = useState(gymsKey);
  if (seenGyms !== gymsKey) {
    setSeenGyms(gymsKey);
    setGyms(program.gyms);
  }
  const multiGym = gyms.length > 1;

  // The week's sessions, and the weeks, live in state so delete, reorder and
  // add can show what they would do.
  const [weeks, setWeeks] = useState(program.weeks);
  const weeksKey = useMemo(() => JSON.stringify(program.weeks), [program.weeks]);
  const [seenWeeks, setSeenWeeks] = useState(weeksKey);
  if (seenWeeks !== weeksKey) {
    setSeenWeeks(weeksKey);
    setWeeks(program.weeks);
  }
  /** The server's week number for a week index on screen. */
  const weekNo = (index: number) => program.startWeek + index - 1;
  // The week on screen. The server loads one week's sessions; weeks added here
  // live only on this screen, their sessions kept by index while another week
  // shows, and the loaded week joins them the moment the coach leaves it.
  const [viewIdx, setViewIdx] = useState(program.weekIdx);
  const week = weeks[viewIdx - 1] ?? weeks[0];
  // A done week is locked (23 Oct, Alex): its dates are over, or the whole programme has ended. Everything in it can be
  // looked at (sessions open, what the client did, their videos and notes, replies to them); nothing that changes the
  // plan is offered: no adding, removing, reordering, renaming or copying, and its figures and notes read, not typed.
  const weekLocked = program.status === "past" || week.state === "past";
  // Room for the figures: the name and the log stretch with the screen, the
  // figure columns keep a set width, so on a wide screen they get more air.
  const GAP = 24;
  const exWidths = [cols.sets && 72, cols.weight && 92, cols.reps && 88, cols.rpe && 68, cols.tempo && 88, cols.rest && 84, ...ownOn.map(ownColW)].filter((w): w is number => typeof w === "number");
  // The row's last column: its marks and ⋯ (112px), and the room its tools take on hover (16 Nov, Alex: B of
  // docs/boards/training-tools-mockup.html), kept always so nothing moves when they come: the video, the swap (not on a
  // done week) and the chat (live only), 30px each, 2px apart, 6px before the marks. The cardio table's matches it.
  const rowToolsN = 1 + (weekLocked ? 0 : 1) + (program.status === "live" ? 1 : 0);
  const MORE_W = 112 + rowToolsN * 30 + (rowToolsN - 1) * 2 + 6;
  // The name, Note and "did" columns' least (24 Oct, Alex: a table a few px too wide for the card scrolled by a few px):
  // 200 / 160 / 220, so a laptop's full screen holds every column without scrolling. The tools' room comes out of
  // those three (16 Nov), so the table's least width stays what it was and a laptop still holds every column.
  const toolsW = MORE_W - 112;
  const nameMin = 200 - Math.round(toolsW * 0.36);
  const noteMin = 160 - Math.round(toolsW * 0.32);
  const didMin = 220 - (toolsW - (200 - nameMin) - (160 - noteMin));
  const gridCols = `20px minmax(${nameMin}px, 1.5fr)${exWidths.map((w) => ` ${w}px`).join("")} minmax(${noteMin}px, 1fr) minmax(${didMin}px, 1.3fr) 80px 80px ${MORE_W}px`;
  const colStyle = { gridTemplateColumns: gridCols, columnGap: GAP } as const;
  // The narrowest the table can be (every column at its minimum, the gaps and
  // the row's padding): every row takes at least this, so on a narrow window
  // they scroll sideways together inside the card and stay lined up.
  const tableMinW = 20 + nameMin + exWidths.reduce((t, w) => t + w, 0) + noteMin + didMin + 80 + 80 + MORE_W + (exWidths.length + 7) * GAP + 14;
  // The band the exercise figures take up, gaps included: a cardio row's own fields share it (2 Dec, Alex: A of
  // docs/boards/cardio-fields-mockup.html), wrapping inside it when there are many, so the name, note, "did" and ⋯
  // columns line up across both tables. Never narrower than four fields and + Field.
  const bandW = exWidths.reduce((t, w) => t + w, 0) + Math.max(0, exWidths.length - 1) * GAP;
  // One column per field the programme's cardio asks (2 Dec, Alex: the cardio fields are Columns'), each at least 72px.
  const cardioBandW = Math.max(bandW, ccols.length * 72 + Math.max(0, ccols.length - 1) * GAP);
  const cardioFigGrid = { display: "grid", gridTemplateColumns: `repeat(${Math.max(1, ccols.length)}, minmax(0, 1fr))`, columnGap: GAP } as const;
  const cardioStyle = {
    grid: { gridTemplateColumns: `20px minmax(${nameMin}px, 1.5fr) ${cardioBandW}px minmax(${noteMin}px, 1fr) minmax(${didMin}px, 1.3fr) 80px 80px ${MORE_W}px`, columnGap: GAP } as const,
  };
  // The fields the coach has made their own on any cardio (2 Dec): offered in every row's + Field list.
  const ownCardioFields = useMemo(() => {
    const out: CardioFieldDef[] = [];
    for (const list of Object.values(program.cardioFieldSets ?? {})) for (const f of list) if (!CARDIO_FIELD_PRESETS.some((p) => p.key === f.key) && !out.some((o) => o.key === f.key)) out.push({ ...f });
    return out;
  }, [program.cardioFieldSets]);
  /** A row's fields with this column's on them (a figure typed in a column the row didn't ask yet), else null. */
  const withColumn = (fields: CardioFieldDef[], key: string): CardioFieldDef[] | null => {
    if (fields.some((x) => x.key === key)) return null;
    const def = ccols.find((x) => x.key === key);
    return def ? [...fields.map((x) => ({ ...x })), { ...def }] : null;
  };
  // The loaded week's duplicates (a week added on this screen has none).
  // Kept per week as the server sends them, so a week come back to on this screen still has its own.
  const extrasSeen = useRef<Record<string, { copies: DraftSession[]; rogues: DraftSession[] }>>({});
  extrasSeen.current[`${program.id}:${program.weekIdx}`] = { copies: program.copySessions ?? [], rogues: program.rogueSessions ?? [] };
  const extras = extrasSeen.current[`${program.id}:${viewIdx}`];
  const copySessions = extras?.copies ?? [];
  const rogueSessions = extras?.rogues ?? [];
  // Every week of the programme switches in place (27 Nov; showWeek below), the address following.
  const isLocal = () => true;
  // The rail, kept where it is on screen while the week under it changes height (pinOnScreen).
  const railRef = useRef<HTMLDivElement | null>(null);
  const [pending, setPending] = useState<Record<number, Pending>>({});
  const pend = (id: number) => pending[id] ?? emptyPending();
  // When each session last changed: autosave waits for a pause (20 Oct).
  const changedAt = useRef<Record<number, number>>({});
  const patch = (id: number, f: (p: Pending) => Pending) => {
    changedAt.current[id] = nowMs();
    setPending((prev) => ({ ...prev, [id]: f(prev[id] ?? emptyPending()) }));
  };
  // What is being added, and where. A cardio being typed is already a pending
  // change (key: its row in the session's queue), so the bar shows at once.
  const [adding, setAdding] = useState<{ session: number; kind: "exercise" | "cardio"; key?: number } | null>(null);
  const restSeconds = (v: string): number | null => {
    const m = v.trim().match(/^(\d+)(?::(\d{2}))?\s*(s|sec|min|m)?$/i);
    if (!m) return null;
    const a = Number(m[1]);
    if (m[2]) return a * 60 + Number(m[2]);
    return /^m/i.test(m[3] ?? "") ? a * 60 : a;
  };
  /** The coach's own figures typed, by key, as the server takes them: each with its field (label and unit). */
  const ownFiguresOut = (typed: Record<string, string>) =>
    Object.entries(typed)
      .map(([k, value]) => {
        const f = eown.find((x) => x.key === k);
        return f ? { label: f.label, unit: f.unit, value } : null;
      })
      .filter((x): x is { label: string; unit: string; value: string } => !!x);
  /** A row's own figures as they show with what was typed on them: a bare number its unit, an emptied one gone. */
  const ownView = (was: Record<string, string> | undefined, typed: Record<string, string> | undefined) => {
    const out = { ...(was ?? {}) };
    for (const [k, v] of Object.entries(typed ?? {})) {
      const shown = withCardioUnit(v.trim(), eown.find((x) => x.key === k)?.unit ?? "");
      if (shown) out[k] = shown;
      else delete out[k];
    }
    return out;
  };
  /** The queued changes on a session, in the shape the server applies. */
  const payloadOf = (s: DraftSession, p: Pending): DayChangesPayload => {
    const str = (v: number | null | undefined) => (v == null ? "" : String(v));
    const fields: DayChangesPayload["fields"] = {};
    const gymsOut: NonNullable<DayChangesPayload["gyms"]> = {};
    const own: NonNullable<DayChangesPayload["own"]> = {};
    for (const [id, e] of Object.entries(p.edits)) {
      const f: DayChangesPayload["fields"][string] = {};
      if (e.sets !== undefined) f.sets = e.sets;
      if (e.reps !== undefined) f.reps = e.reps;
      if (e.kg !== undefined) f.targetWeight = str(e.kg);
      if (e.rpe !== undefined) f.rpe = e.rpe;
      if (e.tempo !== undefined) f.tempo = e.tempo;
      if (e.rest !== undefined) f.rest = e.rest;
      if (e.note !== undefined) f.notes = e.note;
      if (Object.keys(f).length) fields[id] = f;
      if (e.own) {
        const figs = ownFiguresOut(e.own);
        if (figs.length) own[id] = figs;
      }
      if (e.gymKg) {
        const byGym: Record<string, string> = {};
        for (const [gymName, kg] of Object.entries(e.gymKg)) {
          const g = gyms.find((x) => x.name === gymName);
          if (g && !g.home) byGym[String(g.id)] = str(kg);
        }
        if (Object.keys(byGym).length) gymsOut[id] = byGym;
      }
    }
    return {
      programDayId: s.id,
      alsoRemaining: p.alsoRemaining,
      label: p.renamed,
      rest: null,
      fields,
      custom: {},
      gyms: gymsOut,
      own,
      cardio: {
        // A row's change (2 Dec): its name and note, its whole new list of fields when it changed, its figures by
        // field key with their units (the row's own list as it is now, for a row whose list didn't change).
        fields: Object.fromEntries(
          Object.entries(p.cardioEdits).map(([id, e]) => {
            const list = e.fields ?? sessions.find((x) => x.id === s.id)?.cardio.find((c) => c.id === Number(id))?.fields ?? [];
            const figures = cardioFiguresOut(e.figures, list);
            return [id, { ...(e.name !== undefined ? { name: e.name } : {}), ...(e.notes !== undefined ? { notes: e.notes } : {}), ...(e.fields ? { fieldDefs: e.fields.map((f) => ({ ...f })) } : {}), ...(Object.keys(figures).length ? { figures } : {}) }];
          }),
        ),
        removed: p.cardioRemoved,
        // Typed without a name (the activity), it goes out as plain "Cardio".
        added: p.added
          .filter((a): a is Added & AddedCardio => a.kind === "cardio")
          .map((a) => ({ name: a.name.trim() || "Cardio", notes: a.note.trim(), fieldDefs: a.fields.map((f) => ({ ...f })), figures: cardioFiguresOut(a.figures, a.fields) })),
        order: p.cardioOrder,
      },
      removed: p.removed,
      added: p.added
        .filter((a): a is Added & AddedExercise => a.kind === "exercise" && a.exerciseId != null)
        .map((a) => ({ exerciseId: a.exerciseId!, variationId: a.variationId ?? null, fields: { sets: String(a.sets).trim() || "3", reps: a.reps, targetWeight: str(a.kg), rpe: a.rpe ?? "", tempo: a.tempo ?? "", rest: a.rest ?? "", notes: a.note ?? "" }, own: ownFiguresOut(a.own ?? {}) })),
      order: p.order,
      // An exercise replaced in its Edit dialog (by name, from the library): the row keeps its place and figures.
      swap: Object.fromEntries(
        Object.entries(p.edits)
          .map(([id, e]) => [id, e.name ? (library.flatMap((g) => g.exercises).find((x) => x.name.toLowerCase() === e.name!.toLowerCase())?.id ?? null) : null] as const)
          .filter((x): x is readonly [string, number] => x[1] != null),
      ),
    };
  };
  const applyPending = (sessionId: number) => {
    const p = pend(sessionId);
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s;
        const kept = (p.order ?? s.rows.map((r) => r.id)).map((id) => s.rows.find((r) => r.id === id)!).filter((r) => r && !p.removed.includes(r.id));
        const rows = kept.map((r) => {
          const e = p.edits[r.id];
          if (!e) return r;
          return {
            ...r,
            name: e.name ?? r.name,
            note: e.note !== undefined ? e.note.trim() || null : r.note,
            sets: e.sets !== undefined ? Math.max(1, parseInt(e.sets, 10) || r.sets) : r.sets,
            reps: e.reps !== undefined ? e.reps : r.reps,
            kg: e.kg !== undefined ? e.kg : r.kg,
            rpe: e.rpe !== undefined ? (e.rpe.trim() === "" ? null : Number(e.rpe) || r.rpe) : r.rpe,
            tempo: e.tempo !== undefined ? e.tempo.trim() || null : r.tempo,
            rest: e.rest !== undefined ? (e.rest.trim() === "" ? null : restSeconds(e.rest) ?? r.rest) : r.rest,
            own: e.own ? ownView(r.own, e.own) : r.own,
          };
        });
        const addedRows: DraftRow[] = p.added
          .filter((a): a is Added & AddedExercise => a.kind === "exercise")
          .map((a, i) => ({ id: -(Date.now() + i + 1), exerciseId: a.exerciseId ?? 0, name: a.name, sets: Math.max(1, parseInt(String(a.sets), 10) || 3), reps: a.reps, kg: a.kg, gymKg: gyms.map((g) => ({ gym: g.name, kg: a.kg })), rpe: Number(a.rpe) || null, tempo: a.tempo?.trim() || null, rest: restSeconds(a.rest ?? ""), own: ownView({}, a.own), note: a.note?.trim() || null, logged: [], video: null, demo: null, demoHidden: false, history: [], swap: null, swapInfo: null, exerciseChat: [], alternatives: [], librarySubstitutes: [], libraryOff: false, libraryHidden: [], variationLast: [], d7: null, d30: null, d7Since: null, d30Since: null }));
        const addedCardio: DraftCardio[] = p.added
          .filter((a): a is Added & AddedCardio => a.kind === "cardio")
          .map((a, i) => {
            const fields = a.fields.map((f) => ({ ...f }));
            const shown = cardioFiguresOut(a.figures, fields);
            const c: DraftCardio = { id: -(Date.now() + 500 + i), name: a.name, time: "", pace: "", incline: "", distance: "", fields, values: {}, notes: a.note, done: false };
            for (const f of fields) if (shown[f.key]) putCardioFigure(c, f.key, shown[f.key]);
            return c;
          });
        const all = [...rows, ...addedRows];
        return {
          ...s,
          name: p.renamed ?? s.name,
          rows: all,
          cardio: [...cardioInOrder(s, p).filter((c) => !p.cardioRemoved.includes(c.id)).map((c) => cardioView(c, p.cardioEdits[c.id])), ...addedCardio],
          setsPlanned: all.reduce((t, r) => t + Math.max(1, r.sets - (r.removed ?? 0)), 0),
        };
      })
    );
    setPending((prev) => ({ ...prev, [sessionId]: emptyPending() }));
  };

  // ---- Autosave (20 Oct, Alex: no Apply bar). A session's changes save on
  // their own once the coach pauses: a second after the last change, never
  // while a box in that session is being typed in (or a cardio typed), never
  // while a removal's Undo is still on screen, and at once when the page is
  // hidden or left. One save at a time per session; a change made while one
  // is out goes right after. A save that fails keeps its changes queued and
  // the week's line says so, with Retry. One status for it all, on the
  // week's line (20 Oct, Alex: not per session).
  const [saving, setSaving] = useState<Record<number, boolean>>({});
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  const inFlight = useRef<Record<number, boolean>>({});
  const again = useRef<Record<number, boolean>>({});
  // A session's save that failed, with its one-time key (6 Nov, one-time key): it may in fact have landed and only its
  // answer been lost, so its retry goes with the same key and adds nothing twice.
  const lastFailed = useRef<Record<number, { key: string; payload: DayChangesPayload }>>({});
  const pendingRef = useRef(pending);
  const flushRef = useRef<(id: number) => void>(() => {});
  /** Two queues as one: what failed to save, under what came since (the newer wins). */
  const mergePending = (old: Pending, now: Pending): Pending => ({
    added: [...old.added, ...now.added],
    removed: [...new Set([...old.removed, ...now.removed])],
    cardioRemoved: [...new Set([...old.cardioRemoved, ...now.cardioRemoved])],
    edits: Object.fromEntries([...new Set([...Object.keys(old.edits), ...Object.keys(now.edits)])].map((k) => [k, { ...(old.edits[Number(k)] ?? {}), ...(now.edits[Number(k)] ?? {}) }])),
    cardioEdits: Object.fromEntries([...new Set([...Object.keys(old.cardioEdits), ...Object.keys(now.cardioEdits)])].map((k) => [k, mergeCardioEdit(old.cardioEdits[Number(k)], now.cardioEdits[Number(k)])])),
    order: now.order ?? old.order,
    cardioOrder: now.cardioOrder ?? old.cardioOrder,
    renamed: now.renamed ?? old.renamed,
    alsoRemaining: false,
  });
  // A save that lands on a newer build makes Next load the whole page again, and the page came back with every session
  // folded (18 Nov, Alex: "added a new exercise and the thing collapsed in itself"; a push had gone live that minute).
  // So each save notes the session it is in and where it sits on screen, and a page loaded within 20 seconds of one
  // opens that session again in the same place (the effect under the # arrival).
  const noteSaving = (sessionId: number) => {
    try {
      const top = document.getElementById(`session-${sessionId}`)?.getBoundingClientRect().top ?? null;
      sessionStorage.setItem(REOPEN_KEY, JSON.stringify({ program: program.id, session: sessionId, top, at: nowMs() }));
    } catch {}
  };
  const flush = (sessionId: number) => {
    const p = pend(sessionId);
    if (pendingCount(p) === 0) return;
    if (inFlight.current[sessionId]) {
      again.current[sessionId] = true;
      return;
    }
    const payload = payloadOf({ id: sessionId } as DraftSession, { ...p, alsoRemaining: false });
    applyPending(sessionId);
    // A cardio still open in its form is saved now: the form closes, so the next keystroke can't add it twice.
    if (adding?.session === sessionId && adding.kind === "cardio" && adding.key != null && p.added.some((x) => x.key === adding.key)) setAdding(null);
    inFlight.current[sessionId] = true;
    noteSaving(sessionId);
    setSaving((x) => ({ ...x, [sessionId]: true }));
    setFailed((x) => ({ ...x, [sessionId]: false }));
    // The save that failed before this goes again with its own key (6 Nov, one-time key): as it was, when nothing
    // changed since; else first, on its own, when its adds still lead the queue, and the rest after it with a new key.
    // So a save that in fact landed, its answer lost, adds nothing twice.
    const before = lastFailed.current[sessionId];
    delete lastFailed.current[sessionId];
    const json = (v: unknown) => JSON.stringify(v ?? []);
    let key = newOnceKey();
    let first: { key: string; payload: DayChangesPayload } | null = null;
    let send = payload;
    let rest = p;
    if (before && json(payload) === json(before.payload)) key = before.key;
    else if (before) {
      const exBefore = before.payload.added ?? [];
      const caBefore = before.payload.cardio?.added ?? [];
      const exNow = payload.added ?? [];
      const caNow = payload.cardio?.added ?? [];
      if ((exBefore.length || caBefore.length) && json(exNow.slice(0, exBefore.length)) === json(exBefore) && json(caNow.slice(0, caBefore.length)) === json(caBefore)) {
        first = before;
        send = { ...payload, added: exNow.slice(exBefore.length), cardio: { ...payload.cardio, added: caNow.slice(caBefore.length) } };
        const gone = new Set([
          ...p.added.filter((a) => a.kind === "exercise" && a.exerciseId != null).slice(0, exBefore.length).map((a) => a.key),
          ...p.added.filter((a) => a.kind === "cardio").slice(0, caBefore.length).map((a) => a.key),
        ]);
        rest = { ...p, added: p.added.filter((a) => !gone.has(a.key)) };
      }
    }
    let firstDone = false;
    const fail = (why: string) => {
      // Nothing of it was kept: the changes go back in the queue (under any made since) and the screen back to what is saved.
      // (The failed save before it, when it went first and landed, is not among them.)
      lastFailed.current[sessionId] = first && !firstDone ? first : { key, payload: send };
      setPending((prev) => ({ ...prev, [sessionId]: mergePending(firstDone ? rest : p, prev[sessionId] ?? emptyPending()) }));
      setSeenProgram("");
      setFailed((x) => ({ ...x, [sessionId]: true }));
      toast.error("Not saved", { description: why });
    };
    const sent = first
      ? applyDayChangesAction(first.payload, first.key).then((r) => {
          if (r && r.ok === false) return r;
          firstDone = true;
          return applyDayChangesAction(send, key);
        })
      : applyDayChangesAction(send, key);
    void sent
      .then((r) => {
        if (r && r.ok === false) fail(r.error ?? "Something went wrong");
      })
      .catch(() => fail("Check the connection, then Retry."))
      .finally(() => {
        inFlight.current[sessionId] = false;
        setSaving((x) => ({ ...x, [sessionId]: false }));
        noteSaving(sessionId);
        refresh();
        if (again.current[sessionId]) {
          again.current[sessionId] = false;
          flushRef.current(sessionId);
        }
      });
  };
  const blocked = (sessionId: number) => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || !el.closest(`#session-${sessionId}`)) return false;
    // A cardio being typed in its form, or any box in the session being typed in (not the exercise search).
    if (adding?.session === sessionId && adding.kind === "cardio" && el.closest(".rd-addrow")) return true;
    return el.matches("input, textarea") && !el.closest(".rd-addrow");
  };
  const tick = useRef<(force?: boolean) => void>(() => {});
  useEffect(() => {
    pendingRef.current = pending;
    flushRef.current = flush;
    tick.current = (force = false) => {
      const now = nowMs();
      for (const [key, p] of Object.entries(pending)) {
        const id = Number(key);
        if (pendingCount(p) === 0) continue;
        if (!force && (failed[id] || now - (changedAt.current[id] ?? 0) < 1000 || blocked(id))) continue;
        flush(id);
      }
    };
  });
  const anyPending = Object.values(pending).some((p) => pendingCount(p) > 0);
  useEffect(() => {
    if (!anyPending) return;
    const t = setInterval(() => tick.current(), 400);
    return () => clearInterval(t);
  }, [anyPending]);
  useEffect(() => {
    const now = () => tick.current(true);
    const hidden = () => document.visibilityState === "hidden" && now();
    // Closing or reloading with something not saved yet: the browser asks first.
    const ask = (e: BeforeUnloadEvent) => {
      const busy = Object.values(inFlight.current).some(Boolean) || Object.values(pendingRef.current).some((p) => pendingCount(p) > 0);
      if (!busy) return;
      now();
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("pagehide", now);
    window.addEventListener("beforeunload", ask);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", now);
      window.removeEventListener("beforeunload", ask);
      document.removeEventListener("visibilitychange", hidden);
      // Leaving the tab or the client: what is waiting goes now.
      now();
    };
  }, []);
  /** Before a copy (duplicate, apply to the weeks after, copy week): what these sessions still have waiting is saved first, so the copy has it. */
  const settle = async (ids: number[]) => {
    for (let i = 0; i < 25; i++) {
      for (const id of ids) flushRef.current(id);
      const busy = ids.some((id) => inFlight.current[id] || pendingCount(pendingRef.current[id] ?? emptyPending()) > 0);
      if (!busy) return;
      await new Promise((r) => setTimeout(r, 150));
    }
  };
  // A row just added waits (faded) for the page read that brings its real id.
  // That read can get lost (a dropped connection, a dev server rebuilding), and
  // the row stayed faded and locked (20 Oct, Alex). So while one waits: read
  // again every two seconds, three times, then fall back to what is saved.
  const landing = sessions.some((x) => x.rows.some((r) => r.id < 0) || x.cardio.some((c) => c.id < 0));
  const landingTries = useRef(0);
  useEffect(() => {
    if (!landing) {
      landingTries.current = 0;
      return;
    }
    const t = setInterval(() => {
      if (Object.values(inFlight.current).some(Boolean)) return;
      landingTries.current += 1;
      if (landingTries.current <= 3) refresh();
      else setSeenProgram("");
    }, 2000);
    return () => clearInterval(t);
  }, [landing, refresh]);
  // A Back to that didn't go, by row (24 Nov): Retry sends it again with its own one-time key, so one that did land after
  // all changes nothing more. Its own state, apart from the queue's (24 Nov, review): only backTo and Retry set or clear
  // it, so a session's later save never clears a Back to still unsent, nor a Back to the queue's failure.
  const [backFailed, setBackFailed] = useState<Record<number, { sessionId: number; fromKg: number; key: string }>>({});
  const [backBusy, setBackBusy] = useState<Record<number, boolean>>({});
  const weekFailed = Object.values(failed).some(Boolean) || Object.keys(backFailed).length > 0;
  const weekSaving = anyPending || Object.values(saving).some(Boolean) || Object.values(backBusy).some(Boolean);
  // Changes waiting, saving or failed: the page doesn't read itself again meanwhile (RefreshOnReturn).
  useHoldRefresh(weekSaving || weekFailed);
  const retry = () => {
    setFailed({});
    for (const [key, p] of Object.entries(pending)) if (pendingCount(p) > 0) flush(Number(key));
    for (const [rowId, b] of Object.entries(backFailed)) backTo(b.sessionId, Number(rowId), b.fromKg, b.key);
  };
  // Back to 120 kg (24 Nov, Alex: B of docs/boards/target-rule-mockup.html): from the row's ⋯ or the to-do strip, saved
  // at once through the tab's own status as the queue's saves are, no toast unless it fails. What the session still has
  // waiting goes first, so the figure lands on what is saved.
  const backTo = (sessionId: number, rowId: number, fromKg: number, key: string = newOnceKey()) => {
    noteSaving(sessionId);
    setBackBusy((x) => ({ ...x, [rowId]: true }));
    // Going again: the status says Saving, not Not saved, while it is out.
    setBackFailed((x) => {
      if (!(rowId in x)) return x;
      const next = { ...x };
      delete next[rowId];
      return next;
    });
    const fail = (why: string) => {
      setBackFailed((x) => ({ ...x, [rowId]: { sessionId, fromKg, key } }));
      toast.error("Not saved", { description: why });
    };
    void settle([sessionId])
      .then(() => backToTargetAction(rowId, fromKg, key))
      .then((r) => {
        if (r && r.ok === false) fail(r.error);
      })
      .catch(() => fail("Check the connection, then Retry."))
      .finally(() => {
        setBackBusy((x) => ({ ...x, [rowId]: false }));
        noteSaving(sessionId);
        refresh();
      });
  };
  // A demo set or taken off in this sitting, by row; a row not touched reads its own.
  const [demos, setDemos] = useState<Record<number, DraftRow["demo"]>>({});
  // Every session starts folded; the coach opens the one they want.
  const [open, setOpen] = useState<number | null>(null);
  // Opening a session with their note on it is reading it (the dot trail, dots.ts; 22 Oct): its notes are marked read
  // and the dot goes, the rail's number with it. A video waits for the reply, whatever is opened.
  const markRead = useRef<(id: number) => void>(() => {});
  useEffect(() => {
    markRead.current = (id) => {
      if (!dots?.training.days.includes(id)) return;
      startTransition(async () => {
        await markSeenAction(clientId, { dayId: id });
        refresh();
      });
    };
  });
  // The one folding shut, kept on the page until its fold has eased away (340ms, the shared fold).
  const [shut, setShut] = useState<number | null>(null);
  const shutTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (shutTimer.current) clearTimeout(shutTimer.current);
  }, []);
  // One open at a time, as it was; the row clicked stays where it is on screen while the one before folds away above
  // or below it and its own opens (16 Nov, Alex: "the whole screen jumps"; pinOnScreen). No scroll to it on a click.
  const openSession = (id: number | null) => {
    const anchor = id ?? open;
    pinOnScreen(anchor != null ? document.getElementById(`session-${anchor}`) : null);
    if (shutTimer.current) clearTimeout(shutTimer.current);
    const leaving = open != null && open !== id ? open : null;
    setShut(leaving);
    if (leaving != null) shutTimer.current = setTimeout(() => setShut((v) => (v === leaving ? null : v)), 360);
    setOpen(id);
    if (id != null) markRead.current(id);
  };
  // Another week loaded (a week card swapped in place, a link): the screen stays (units, columns, scroll), the week on it
  // changes and its sessions start folded, whichever way it came (27 Nov: one rule; the in-place way once opened the
  // first unfinished one).
  const [seenWeekIdx, setSeenWeekIdx] = useState(program.weekIdx);
  if (seenWeekIdx !== program.weekIdx) {
    setSeenWeekIdx(program.weekIdx);
    // The week on screen already (a page read brought its fresh rows): nothing folds. Another week: start folded.
    if (program.weekIdx !== viewIdx) {
      setViewIdx(program.weekIdx);
      setOpen(null);
      setShut(null);
    }
  }
  // The To do's Review or Read for a session on another week (2 Nov, the strip's then): once that week is here, its # is
  // arrived at.
  const landAfterWeek = useRef<string | null>(null);
  useEffect(() => {
    const hash = landAfterWeek.current;
    if (!hash || window.location.hash !== hash) return;
    landAfterWeek.current = null;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    // What no listener opens (#sessions, the Add session button) is landed on all the same.
    landOnSoon(() => document.getElementById(hash.slice(1)), "center", 240);
  }, [program.weekIdx]);
  // What the coach owes here, from the client's To do (24 Nov, Alex: "Build B"; was this tab's strip, 2 Nov): an empty
  // week, a video to review, a note to read, a target not reached. A session on the week showing opens in place; on
  // another week, that week comes and the session opens once it is here. Its weights in the unit picked.
  useTodoHandlers("training", {
    unit: () => (lbs ? "lbs" : "kg"),
    // Back to 120 kg (or Set to the best), done in place for every session of the lift asking that figure: each saved at
    // once through the tab's own status, the row's figure and the To do's row following.
    act: (item) => {
      if (item.kind !== "missed" || !item.missed) return false;
      for (const p of item.missed.parts) backTo(p.dayId, p.assignmentId, p.fromKg);
      return true;
    },
    // The To do's own weight and note (25 Nov, Alex: docs/boards/todo-popover-mockup.html): sent by the To do itself, one
    // action for every session and the note once; what those sessions still have waiting goes first, as Back to's does,
    // so no edit of the coach's still in the queue lands after the figure and writes the old one back over it.
    settle: (item) => {
      if (item.kind !== "missed" || !item.missed) return Promise.resolve();
      const ids = [...new Set(item.missed.parts.map((p) => p.dayId))];
      for (const id of ids) noteSaving(id);
      return settle(ids);
    },
    go: (item) => {
      const to = new URL(item.href, window.location.origin);
      // A session (Review, Read), or the week's Add session (a live phase with no sessions).
      if (!/^#session(-\d+|s$)/.test(to.hash)) return false;
      const toWeek = Number(to.searchParams.get("week"));
      if (Number(to.searchParams.get("program")) === program.id && toWeek === viewIdx) goToHash(to.hash);
      else if (Number(to.searchParams.get("program")) === program.id && Number.isInteger(toWeek) && toWeek >= 1 && toWeek <= weeks.length) {
        // Another week of this programme: swapped in place as a week card does, its # landed on once it is here.
        landAfterWeek.current = to.hash;
        showWeek(toWeek, to.hash);
      } else {
        landAfterWeek.current = to.hash;
        router.push(item.href);
      }
      return true;
    },
  });
  // Arriving from a link in a message (#session-ID, or #session-ID-ex-ROW for
  // an exercise): that session unfolds and comes into view; an exercise's row
  // is scrolled to and marked for a moment. After the first paint, so the
  // server's closed rows match. (The pattern read "d+" for a while, so no
  // link ever matched and the week opened folded.)
  // Rows whose swap is opened underneath them.
  const [openSwaps, setOpenSwaps] = useState<number[]>([]);
  const toggleSwap = (id: number) => setOpenSwaps((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  // A cardio's swap opens the same way (24 Oct, Alex: "treat cardio in the same logic"); its ids are another table's.
  const [openCardioSwaps, setOpenCardioSwaps] = useState<number[]>([]);
  const toggleCardioSwap = (id: number) => setOpenCardioSwaps((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  // A row's messages open in the chat panel (9 Oct), on the latest of them,
  // the reply already about the exercise. They used to unfold under the row.
  // Replying to what the client said slides the chat with them in from the
  // right (ChatPanel), the reply pointing at it; outside the shell, the
  // message dialog as before.
  const openChat = useOpenChat();
  const replyTo = (label: string, link: MessageLink, focus: number | null = null) => (openChat ? openChat({ area: "Training", label, link }, focus) : setDlg({ kind: "message", label, link }));
  // And on a later link that changes only the #part (21 Oct): a second
  // session of the same week from the chat left the page as it was.
  useEffect(() => {
    let frame = 0;
    const arrive = () => {
      const m = /^#session-(\d+)(?:-ex-(\d+))?$/.exec(window.location.hash);
      if (!m) return;
      const id = Number(m[1]);
      const row = m[2] ? Number(m[2]) : null;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setOpen(id);
        markRead.current(id);
        // Once it has unfolded (the fold takes 340ms), in the middle of the screen and lit, as every link lands (11 Nov,
        // Alex: it came in at the very top, "use the space. Have it nicely in the center").
        setTimeout(() => {
          const target = (row != null && document.getElementById(`row-${row}`)) || document.getElementById(`session-${id}`);
          // landOn lights it too, an exercise's row as the session: one tint, never the row's old flash on top of it.
          landOn(target, "center");
        }, 380);
      });
    };
    arrive();
    window.addEventListener("hashchange", arrive);
    return () => {
      window.removeEventListener("hashchange", arrive);
      cancelAnimationFrame(frame);
    };
  }, []);
  // The page loaded anew right after a save here (a newer build, noteSaving): its session opens again where it was.
  // Not over a link's own #session, and only this programme's.
  useEffect(() => {
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const was = JSON.parse(sessionStorage.getItem(REOPEN_KEY) ?? "null") as { program: number; session: number; top: number | null; at: number } | null;
      if (was && was.program === program.id && nowMs() - was.at < 20_000 && !/^#session-d+/.test(window.location.hash) && document.getElementById(`session-${was.session}`)) {
        frame = requestAnimationFrame(() => {
          sessionStorage.removeItem(REOPEN_KEY);
          setOpen(was.session);
          const put = () => typeof was.top === "number" && putOnScreen(document.getElementById(`session-${was.session}`), was.top);
          put();
          // Again once it has unfolded (the fold takes 340ms): a page too short to scroll before is long enough now.
          timer = setTimeout(put, 380);
        });
      }
    } catch {}
    return () => {
      cancelAnimationFrame(frame);
      if (timer) clearTimeout(timer);
    };
    // On arrival alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [videos, setVideos] = useState<Record<number, DraftRow["video"]>>(() => Object.fromEntries([...program.sessions, ...(program.copySessions ?? []), ...(program.rogueSessions ?? [])].flatMap((s) => s.rows.map((r) => [r.id, r.video]))));
  const [seenVideos, setSeenVideos] = useState(sessionsKey);
  if (seenVideos !== sessionsKey) {
    setSeenVideos(sessionsKey);
    setVideos(Object.fromEntries([...program.sessions, ...(program.copySessions ?? []), ...(program.rogueSessions ?? [])].flatMap((s) => s.rows.map((r) => [r.id, r.video]))));
    setDemos({});
  }
  // New until opened; opening it is saved, so it stays read until the client writes again (30 Sep).
  const noteKey = program.note ? `${program.id}:${program.note.when}:${program.note.text}` : "";
  const [openedNote, setOpenedNote] = useState<string | null>(null);
  const noteSeen = !program.note || program.note.seen || openedNote === noteKey;
  const [dlg, setDlg] = useState<Dlg>(null);
  // Renaming the phase in place (20 Oct, Alex): a click on the title makes it a line to type on; a click away or Enter saves, Esc leaves it.
  const [renaming, setRenaming] = useState<string | null>(null);
  // The new name stays up from the moment Enter is pressed (21 Oct, Alex: it went back to the old one until the save came back).
  const [named, setNamed] = useState<{ id: number; from: string; to: string } | null>(null);
  const shownName = named && named.id === program.id && program.name === named.from ? named.to : program.name;
  const commitRename = () => {
    if (renaming == null) return;
    const v = renaming.trim();
    setRenaming(null);
    if (!v || v === shownName) return;
    setNamed({ id: program.id, from: program.name, to: v });
    act(() => renameProgramAction(fd({ programId: program.id, name: v })), `Renamed to ${v}`);
  };
  const close = () => setDlg(null);
  const rowById = (id: number) => [...sessions, ...copySessions, ...rogueSessions].flatMap((s) => s.rows).find((r) => r.id === id) ?? null;
  // Taking a row or a cardio off, once the warning is confirmed (20 Oct, Alex).
  const takeOff = (sessionId: number, what: { row?: number; cardio?: number }) => {
    setDlg(null);
    patch(sessionId, (q) => ({ ...q, removed: what.row != null ? [...q.removed, what.row] : q.removed, cardioRemoved: what.cardio != null ? [...q.cardioRemoved, what.cardio] : q.cardioRemoved }));
  };
  // A programme on a pop-up's paper (22 Nov, C): its weeks and its dates.
  const programFacts = [`${weeks.length} ${weeks.length === 1 ? "week" : "weeks"}`, program.startDate && program.endDate ? `${fmtDate(program.startDate)} – ${fmtDate(program.endDate)}` : program.startDate ? `from ${fmtDate(program.startDate)}` : null];
  const removeRowCopy = (r: DraftRow) => ({
    title: `Remove ${r.name}?`,
    thing: { name: r.name, facts: [r.reps ? `${r.sets} × ${r.reps}` : `${r.sets} ${r.sets === 1 ? "set" : "sets"}`] },
    // Only what isn't obvious (11 Nov, Alex: A of docs/boards/popup-anatomy-mockup.html): the client's logged sets.
    text: r.logged.length ? `The ${r.logged.length} ${r.logged.length === 1 ? "set" : "sets"} ${firstName} logged on it ${r.logged.length === 1 ? "is" : "are"} deleted with it.` : null,
  });
  const removeCardioCopy = (c: DraftCardio) => ({ title: `Remove ${c.name}?`, thing: { name: c.name, facts: cardioFacts(c) }, text: c.done ? `What ${firstName} logged on it is deleted with it.` : null });
  const sessionById = (id: number) => sessions.find((s) => s.id === id) ?? null;

  // Drag to reorder: exercises inside a session (queued on its bar), and
  // sessions inside the week.
  // (SortableList / SortableItem; the order is saved on drop.)
  const orderOf = (s: DraftSession) => pend(s.id).order ?? s.rows.map((r) => r.id);

  const today = new Date().toISOString().slice(0, 10);
  /** A week's first day. The rail is a grid, so its cards keep the month's name ("19 Oct"); the add-week pop-up's fact line is day/month. */
  const weekStart = (index: number) => (program.startDate ? addDays(program.startDate, (index - 1) * 7) : null);
  const weekDate = (index: number) => {
    const d = weekStart(index);
    return d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : null;
  };
  const startHasCome = !!program.startDate && program.startDate <= today;
  // Another week, in place (27 Nov, Alex: "switching from week to week in the training section was a bit slow, glitched a
  // bit"): what the week being left still has waiting goes first, then the week comes from the weeks read ahead at once,
  // else the ring moves at once and the week follows when its read lands (TrainingDraft below). The address follows
  // (6 Oct), so a page read after any save hands back this same week.
  const showWeek = (index: number, hash?: string) => {
    if (index === (nav.going ?? viewIdx)) return;
    const dirty = weekSaving || weekFailed || incoming > 0;
    tick.current(true);
    nav.show(index, {
      dirty,
      // The week being left, as the server last read it, for coming back to: only with nothing of it waiting or saving.
      leaving: dirty || nav.going != null ? null : { programId: program.id, weekIdx: program.weekIdx, sessions: program.sessions, copySessions: program.copySessions, rogueSessions: program.rogueSessions, apply: program.apply, copyIn: program.copyIn },
      hash,
      // A link lands on its session itself, so nothing holds the page then.
      pin: () => {
        if (!hash) pinOnScreen(railRef.current);
      },
    });
  };
  // The weeks either side, and this calendar week, read ahead once the page is calm, so a click on one swaps at once:
  // once for each week come on screen, never again after a save (each would cost three more reads of the server for every
  // figure typed). After a save, a rest on a card reads its week ahead (onWarm on the rail).
  const warmedFor = useRef<string | null>(null);
  useEffect(() => {
    if (weekSaving || weekFailed || nav.going != null) return;
    const key = `${program.id}:${viewIdx}`;
    if (warmedFor.current === key) return;
    const t = setTimeout(() => {
      warmedFor.current = key;
      nav.warm(viewIdx - 1);
      nav.warm(viewIdx + 1);
      if (program.liveIdx) nav.warm(program.liveIdx);
    }, 700);
    return () => clearTimeout(t);
  }, [nav, viewIdx, program.id, program.liveIdx, weekSaving, weekFailed]);
  // Weeks are added and removed on the server (the dialogs below); the page then lands on the right one.
  // Weeks still to run: a week over is never written to, whichever week it is applied from.
  const later = weeks.filter((w) => w.index > viewIdx && w.state !== "past");
  const laterLabel = later.length === 0 ? "" : later.length === 1 ? `W${later[0].index}` : `W${later[0].index}–W${later[later.length - 1].index}`;
  // A copy that would change nothing isn't offered (20 Oct, Alex: Week 4 was Week 3 and still said "Copy week 3 here").
  const sameWeeks = (a: number, b: number) => weeks.find((w) => w.index === a)?.print === weeks.find((w) => w.index === b)?.print;
  // An empty week copies nothing (copyProgramWeek), so it is never offered as a source.
  // Read as Apply to the rest reads a change when the server has it (25 Oct, Alex: the progression's raised weights made
  // a Week 4 that was Week 3 still offer "Copy Week 3 here"); else the weeks' prints.
  const copyRead = program.copyIn && program.copyIn.week === viewIdx ? (lbs ? program.copyIn.lbs : program.copyIn.kg) : null;
  const copyable = (i: number) => (weeks.find((w) => w.index === i)?.trained.length ?? 0) > 0 && (copyRead ? copyRead.includes(i) : !sameWeeks(i, viewIdx));
  const copyFromChoices = weeks.filter((w) => w.index !== viewIdx && copyable(w.index));
  // Apply to the rest reaches only the later weeks it would really change (20 Oct, Alex: "Copy to weeks 4–6" when week 4
  // was already the same; 23 Oct: "once I apply and there are no other changes, the button disappears"). Read by the
  // page as its confirm reads them (program.apply): sessions with logged sets kept, a copied weight where the rule that
  // moves it on will leave it, a weight in the coach's unit; so after an apply it goes. A week switched to here and not
  // read yet goes by its print meanwhile. While the week's changes wait or save, the read is behind them: it offers
  // every later week then, as a session's does (its confirm reads afresh and reaches only the weeks that change).
  const applyRead = program.apply && program.apply.week === viewIdx ? program.apply : null;
  const forwardTo = weekSaving ? later : applyRead ? later.filter((w) => (lbs ? applyRead.rest.lbs : applyRead.rest.kg).includes(w.index)) : later.filter((w) => !sameWeeks(w.index, viewIdx));
  const forwardChanges = forwardTo.length > 0;
  const forwardLabel = weeksWords(forwardTo.map((w) => w.index));
  // A session's Apply to remaining weeks, only while it would change a later week (the same read); a session with
  // changes still waiting, or not read yet, offers it.
  const appliesLater = (id: number) => {
    const r = applyRead?.sessions[id];
    return !r || (lbs ? r.lbs : r.kg) || pendingCount(pend(id)) > 0 || !!saving[id];
  };
  // + Week's menu (20 Oct, Alex: the add-week pop-up was too black): Blank, or a copy of any week with something in it; added at once.
  // One week a pick, its own one-time key (6 Nov): a pick while one is still on its way is not taken.
  const addingWeek = useRef(false);
  const addWeek = (from: number | null) => {
    if (addingWeek.current) return;
    addingWeek.current = true;
    const n = weeks.length + 1;
    const onceKey = newOnceKey();
    startTransition(async () => {
      try {
        // The server's week number, not the week's place in this programme (a later programme starts past week 1).
        await addProgramWeekAction(fd({ clientId, programId: program.id, copyFrom: from == null ? null : weekNo(from), onceKey }));
      } finally {
        addingWeek.current = false;
      }
      savedToast(`Week ${n} added${from ? `, a copy of Week ${from}` : ""}`);
      router.push(`/clients/${clientId}/training?program=${program.id}&week=${n}`, { scroll: false });
    });
  };
  const lastWeek = weeks[weeks.length - 1];
  // Every week with something in it, the latest first, whichever week is on screen and whether it has started, run or ended
  // (10 Nov, Alex: it listed only the last week and the one on screen). An empty week copies nothing.
  const addFrom = [...weeks]
    .reverse()
    .filter((w) => w.filled > 0)
    .map((w) => ({ index: w.index, sessions: w.filled }));

  // An empty week that isn't over takes the last week before it with something in it, in one tap (10 Nov, Alex: "we need to
  // be able to copy"): nothing is on it to lose, so no pop-up. Never over a week with something on it (4 Nov, Alex).
  const weekEmpty = !week.filled && !weekSaving && sessions.every((s) => s.rows.length === 0 && s.cardio.length === 0);
  const copyHere = (source: number) => {
    const onceKey = newOnceKey();
    act(async () => {
      await copyProgramWeekAction(fd({ clientId, fromWeek: weekNo(source), toWeek: weekNo(viewIdx), onceKey }));
    }, `Week ${source} copied to ${week.label}`);
  };
  // The week line's two tools (16 Nov, Alex: B of docs/boards/training-tools-mockup.html): Copy and Apply, one capsule.
  // Copy's list holds every way to copy. Into this week: every other week with something in it that would change it
  // (any week, not only into Week 1), never into a done week; on an empty week a pick copies at once (nothing on it to
  // lose), on one with something on it the confirm asks first. To a new week: + Week's Copy, wherever + Week is offered.
  const intoChoices = weekLocked ? [] : copyFromChoices.filter((w) => w.filled > 0);
  const copyInto = (from: number) => (weekEmpty ? copyHere(from) : setDlg({ kind: "copyWeek", from }));
  const canNewWeek = program.status !== "past" && !program.openEnded && weeks.some((w) => w.state !== "past") && week.filled > 0;
  // What is still waiting on the week is saved first, so the new week has it.
  const copyToNewWeek = () => void settle(Object.keys(pendingRef.current).map(Number)).then(() => addWeek(viewIdx));
  const copyOn = intoChoices.length > 0 || canNewWeek;
  // Apply, greyed in place when it would change nothing; its count the changes it would carry, each once, never the weeks.
  const applyOn = program.status !== "past" && later.length > 0 && sessions.length > 0 && forwardChanges;
  // Only from a read that is current: while the week's changes wait or save, or a week switched to isn't read yet, the
  // badge's room stays empty rather than claim a number it hasn't read.
  const applyCount = applyOn && !weekSaving && applyRead?.rest.count ? (lbs ? applyRead.rest.count.lbs : applyRead.rest.count.kg) : 0;

  const allSessions = [...sessions, ...copySessions, ...rogueSessions];

  // Duplicates and rogue sessions (9 Nov, Alex): their title and icon on the page, then cards as the week's, read only.
  const extraSection = (list: DraftSession[], title: string, icon: React.ReactNode, tone: string) =>
    list.length === 0 ? null : (
      <section className="trn-rogue-sec" aria-label={title}>
        <div className="trn-rogue-head">
          <span className={`trn-rogue-ico ${tone}`} aria-hidden="true">
            {icon}
          </span>
          <h2>{title}</h2>
          <span className="trn-rogue-count">{list.length}</span>
        </div>
        <div className="rd-sessions trn-list">
          <SortableList ids={list.map((s) => s.id)} label="session" onMove={() => {}}>
            {list.map((s, i, all) => sessionCard(s, i, all, true))}
          </SortableList>
        </div>
      </section>
    );

  // One session's card (a duplicate's and a rogue session's too, read only: 9 Nov, Alex). `weekLocked` here is this card's.
  const sessionCard = (s: DraftSession, _i: number, all: DraftSession[], weekLocked: boolean) => {
          const p = pend(s.id);
          const isOpen = open === s.id;
          // Where it was trained (6 Nov, Alex): the gym's face after the state pill, its room kept on every row of a week
          // where one was, so the pills stay in one column.
          const gymFace = s.gymId != null ? (program.allGyms ?? gyms).find((g) => g.id === s.gymId) ?? null : null;
          const gymCol = all.some((x) => x.gymId != null);
          const name = p.renamed ?? s.name;
          // A rogue session has no plan to fall short of: done once ended.
          const complete = s.extra === "rogue" ? !!s.ended : s.setsPlanned > 0 && s.setsLogged >= s.setsPlanned && s.cardio.every((c) => c.done);
          // The states worth a word: done, skipped, or begun and left with
          // sets or cardio still to log (ended early, or partly logged), as
          // the client's app calls it too.
          // In progress while the client is in it (sets logged, not ended); Started once ended short, the ink pill, as the week
          // card's soft green bar and its legend say it (16 Nov, Alex: the audit; was a rust Unfinished).
          const status = s.skip ? { text: "Skipped", cls: "warn" } : complete ? { text: "Completed", cls: "good" } : s.ended ? { text: "Started", cls: "live" } : s.setsLogged > 0 || s.extra ? { text: "In progress", cls: "live" } : { text: "Not started", cls: "idle" };
          const rows = orderOf(s)
            .map((id) => s.rows.find((r) => r.id === id)!)
            .filter((r) => r && !p.removed.includes(r.id));
          // A column nobody filled in this session (2 Dec, Alex: C of docs/boards/empty-cells-mockup.html): its head fades,
          // since the client sees it on none of them. As typed, the rows being added too.
          const addedEx = p.added.filter((a): a is Added & AddedExercise => a.kind === "exercise");
          const has = (v: unknown) => (typeof v === "number" ? true : typeof v === "string" ? v.trim() !== "" : false);
          const exFilled = (k: "kg" | "reps" | "rpe" | "tempo" | "rest") =>
            rows.some((r) => {
              const e = p.edits[r.id] ?? {};
              return has(e[k] !== undefined ? e[k] : r[k]);
            }) || addedEx.some((a) => has(a[k]));
          const ownFilled = (key: string) => rows.some((r) => has(p.edits[r.id]?.own?.[key] ?? r.own?.[key])) || addedEx.some((a) => has(a.own?.[key]));
          const headOff = { weight: !exFilled("kg"), reps: !exFilled("reps"), rpe: !exFilled("rpe"), tempo: !exFilled("tempo"), rest: !exFilled("rest") };
          const cardioRows = cardioInOrder(s, p).filter((c0) => !p.cardioRemoved.includes(c0.id)).map((c0) => cardioView(c0, p.cardioEdits[c0.id]));
          const addedCa = p.added.filter((a): a is Added & AddedCardio => a.kind === "cardio");
          const cardioFilled = (key: string) => cardioRows.some((c) => has(cardioFigure(c, key))) || addedCa.some((a) => has(a.figures[key]));
          // The icon columns on the rows (30 Sep): one for each kind some row
          // in this session has, so a lone swap sits beside the chat with no
          // empty video slot between, and each kind still lines up down the rows.
          // A video on the row in any state, asked for too (21 Oct, Alex: an ask had no icon): asked a quiet grey ring
          // (waiting for the client), in rust (waiting for the coach), replied green.
          const videoIn = (id: number) => !!videos[id];
          const flagCols = {
            chat: rows.some((r) => r.exerciseChat.some((m) => !m.mine)),
            video: rows.some((r) => videoIn(r.id)),
            swap: rows.some((r) => r.swap),
            // Sets the client added beyond the prescription (12 Oct, "Add a set").
            extra: rows.some((r) => extraOf(r) > 0 || minusOf(r) > 0),
            pb: rows.some((r) => !!r.pb),
          };
          // The most marks one row of the session has, so every row's marks end at one edge (24 Oct, Alex).
          const flagWidth = (() => {
            const most = Math.max(0, ...rows.map((r) => [r.pb, extraOf(r) > 0 || minusOf(r) > 0, flagCols.chat && r.exerciseChat.some((m) => !m.mine), videoIn(r.id), r.swap].filter(Boolean).length));
            return most > 0 ? most * 22 + (most - 1) * 6 + 8 : 0;
          })();
          return (
            <SortableItem key={s.id} id={s.id} as="section" anchor={`session-${s.id}`} className={`rd-session${isOpen ? " open" : ""}`}>
              {(sessionGrip) => (
              <>
              <div
                className="rd-session-head trn-row"
                // A click anywhere on the row opens or folds the session, bar the
                // grip, the buttons and (open) the name, which renames.
                onClick={(ev) => {
                  if ((ev.target as HTMLElement).closest("input, textarea, select, button, a, [role=button], [role^=menuitem], .rd-grip")) return;
                  openSession(isOpen ? null : s.id);
                }}
              >
                {/* A done week's sessions keep their order: no grip, its room kept so the names sit where they do on every week. */}
                {weekLocked ? (
                  <span className="trn-grip-slot" aria-hidden="true" />
                ) : (
                  <span className="rd-grip trn-grip" {...sessionGrip}>
                    <GripIcon />
                  </span>
                )}
                <span className="trn-row-name">
                  {isOpen && !weekLocked ? <SessionName value={name} onChange={(v) => patch(s.id, (q) => ({ ...q, renamed: v === s.name ? null : v }))} /> : <b>{name}</b>}
                  <small>
                    {rows.length} {rows.length === 1 ? "exercise" : "exercises"}
                    {s.cardio.length ? (
                      <>
                        <Sep />
                        {s.cardio.length} cardio
                      </>
                    ) : null}
                  </small>
                  {/* The fold beside the title (20 Oct, Alex); the row's far end is the ··· menu. */}
                  <button type="button" className="trn-row-toggle" onClick={() => openSession(isOpen ? null : s.id)} aria-expanded={isOpen} aria-label={`${isOpen ? "Fold" : "Open"} ${name}${dots?.training.days.includes(s.id) ? ", needs you" : ""}`}>
                    <span className={`trn-chev${isOpen ? " open" : ""}`} aria-hidden="true">
                      <ChevronRightIcon />
                    </span>
                  </button>
                  {/* The dot trail (dots.ts): a video or photo to review in it, or their note to read. Beside the chevron, so the name, its facts and the fold stay put when it comes and goes. */}
                  {dots?.training.days.includes(s.id) && <i className="rd-due" role="img" aria-label="needs you" />}
                </span>
                {/* The session's tools, before its marks (16 Nov, Alex: B of docs/boards/training-tools-mockup.html), the week
                    line's two icons: copy (Duplicate session) and apply (into the same session of every later week, greyed
                    when it would change none), then the chat. Shown on the row's hover; always there, so the marks and the
                    state pills never move when they come. */}
                {(!weekLocked || program.status === "live") && (
                  <span className="trn-rowtools">
                    {!weekLocked && (
                      <>
                        {(() => {
                          const on = rows.length > 0 || s.cardio.length > 0;
                          return (
                            <button type="button" className="trn-rowtool" aria-disabled={on ? undefined : true} title={on ? "Copy session" : "Nothing to copy"} aria-label={on ? `Copy ${name}` : `Copy ${name}, nothing to copy`} onClick={on ? () => setDlg({ kind: "copySession", sessionId: s.id }) : undefined}>
                              <CopyIcon />
                            </button>
                          );
                        })()}
                        {(() => {
                          // This session into the same slot of every later week (12 Oct); greyed when it would change none (23 Oct).
                          const on = (rows.length > 0 || s.cardio.length > 0) && !!laterLabel && appliesLater(s.id);
                          return (
                            <button type="button" className="trn-rowtool" aria-disabled={on ? undefined : true} title={on ? `Apply ${name} to ${weeksWords(later.map((w) => w.index))}` : "Nothing to apply"} aria-label={on ? `Apply ${name} to the remaining weeks` : `Apply ${name}, nothing to apply`} onClick={on ? () => setDlg({ kind: "applyLater", sessionId: s.id }) : undefined}>
                              <ApplyIcon />
                            </button>
                          );
                        })()}
                      </>
                    )}
                    {/* Only once the programme is live: before that the client has nothing of it to talk about. */}
                    {program.status === "live" && (
                      <button type="button" className="trn-rowtool" title="Message about this session" aria-label={`Message ${firstName} about ${name}`} onClick={() => replyTo(`${name}, ${week.label}`, { kind: "session", dayId: s.id })}>
                        <ChatIcon />
                      </button>
                    )}
                  </span>
                )}
                {/* What wants the coach, in the exercise rows' order (24 Oct, Alex): from the right the swap, the video or photo,
                    their note, then extra sets and a personal best. */}
                <span className="trn-row-flags">
                  {(s.copies?.length ?? 0) > 0 && (
                    <button type="button" className="rd-copydot" title={`${firstName} did this session again this week`} aria-label={`${firstName} did this session again this week. Open`} onClick={(e) => { e.stopPropagation(); const h = `#session-${s.copies![0]}`; if (window.location.hash === h) window.dispatchEvent(new HashChangeEvent("hashchange")); else window.location.hash = h; }}>
                      <CopyIcon />
                    </button>
                  )}
                  {(() => {
                    const n = rows.filter((r) => r.pb).length;
                    return n > 0 ? (
                      <span className="rd-pbdot" title={`${n} personal best${n === 1 ? "" : "s"} in this session`} aria-label={`${n} personal best${n === 1 ? "" : "s"}`}>
                        PB{n > 1 ? ` ${n}` : ""}
                      </span>
                    ) : null;
                  })()}
                  {(() => {
                    const n = rows.reduce((t, r) => t + minusOf(r), 0);
                    return n > 0 ? (
                      <span className="rd-extradot minus static" title={`${firstName} took off ${n} set${n === 1 ? "" : "s"} in this session`} aria-label={`${n} set${n === 1 ? "" : "s"} taken off`}>
                        −{n}
                      </span>
                    ) : null;
                  })()}
                  {(() => {
                    const n = rows.reduce((t, r) => t + extraOf(r), 0);
                    return n > 0 ? (
                      <span className="rd-extradot static" title={`${firstName} added ${n} extra set${n === 1 ? "" : "s"} in this session`} aria-label={`${n} extra set${n === 1 ? "" : "s"}`}>
                        +{n}
                      </span>
                    ) : null;
                  })()}
                  {s.note && (
                    <span className="rd-tag note" title={`${firstName}'s note: ${s.note}`} aria-label={`${firstName} left a note: ${s.note}`}>
                      <NoteIcon />
                    </span>
                  )}
                  {(() => {
                    // The most pressing first: one in (waiting for the coach), then one asked for (waiting for the client), then replied.
                    const vs = rows.map((r) => videos[r.id] ?? null).filter((v): v is NonNullable<typeof v> => !!v);
                    if (vs.length === 0) return null;
                    const state = vs.some((v) => v.state === "in") ? "in" : vs.some((v) => v.state === "asked") ? "asked" : "replied";
                    const photo = state !== "asked" && vs.filter((v) => v.state === state).every((v) => v.media === "photo");
                    const word = photo ? "photo" : "video";
                    const title = state === "in" ? `${firstName} sent a ${word} · waiting for your reply` : state === "asked" ? `Video asked for · waiting for ${firstName}` : `Their ${word} · replied`;
                    return (
                      <span className={`rd-flag video ${state}`} title={title} aria-label={title}>
                        {photo ? <PhotoIcon /> : <VideoIcon />}
                      </span>
                    );
                  })()}
                  {(() => {
                    // Exercises and cardio alike (24 Oct, Alex).
                    const n = rows.filter((r) => r.swap).length + s.cardio.filter((c) => c.swap).length;
                    return n > 0 ? (
                      <span className="rd-swapdot static" title={`${firstName} swapped ${n} in this session`} aria-label={`${n} swapped`}>
                        <SwapIcon />
                        {n > 1 && <b>{n}</b>}
                      </span>
                    ) : null;
                  })()}
                </span>
                {/* "Not started" only where it can be: this week, or a past week left undone; a week still to come shows nothing (20 Oct, Alex). */}
                {!(status.cls === "idle" && week.state === "ahead") && <span className={`trn-state ${status.cls}`}>{status.text}</span>}
                {gymFace ? (
                  <button type="button" className="rd-gymface" title={gymFace.once ? `${gymFace.name}, once` : gymFace.name} aria-label={`Trained at ${gymFace.name}`} style={{ background: `rgba(${gymFace.rgb}, 0.14)`, color: gymFace.color }} onClick={() => setDlg({ kind: "gyms", focus: gymFace.id })}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- an upload under /uploads, sized by CSS */}
                    {gymFace.logo ? <img src={pic(gymFace.logo, 96)} alt="" draggable={false} /> : (gymFace.name.trim()[0] ?? "?").toUpperCase()}
                  </button>
                ) : gymCol ? (
                  <span className="rd-gymface-slot" aria-hidden="true" />
                ) : null}
                {/* A done week's ⋯ holds only the message; with nothing in it (an ended programme) its room stays, so the state pill doesn't move. */}
                {weekLocked && program.status !== "live" ? (
                  <span className="trn-row-more-slot" aria-hidden="true" />
                ) : (
                  <DropdownMenu modal={false}>
                    <DropdownMenuTrigger className="trn-row-more" aria-label={`More for ${name}`}>
                      <MoreIcon />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="pb-menu">
                      {/* Only once the programme is live, as on an exercise's menu. */}
                      {program.status === "live" && (
                        <DropdownMenuItem onSelect={() => replyTo(`${name}, ${week.label}`, { kind: "session", dayId: s.id })}>
                          <ChatIcon /> Message about this session
                        </DropdownMenuItem>
                      )}
                      {/* Copy and apply are the row's own icons now (16 Nov, Alex); the ⋯ keeps the message and Delete. */}
                      {!weekLocked && (
                        <>
                          {program.status === "live" && <DropdownMenuSeparator />}
                          <DropdownMenuItem variant="destructive" onSelect={() => setDlg({ kind: "deleteSession", sessionId: s.id })}>
                            <TrashIcon /> Delete session
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>

              {(isOpen || shut === s.id) && (
                // The shared fold (docs/DESIGN-RULES.md §7): eases open on arriving, eases shut before it leaves.
                <div className={`trn-sfold${isOpen ? "" : " shut"}`}>
                <div className="trn-sfold-in">
                <div className="rd-rows rd-rows-scroll" style={{ "--rd-minw": `${tableMinW}px` } as React.CSSProperties}>
                  {/* Their reason as their other words, flat (16 Nov, Alex: the audit; was a rust block). */}
                  {s.skip && <ClientNote who={`${firstName} couldn’t train`}>&ldquo;{s.skip}&rdquo;</ClientNote>}
                  {/* Answers in words only: the numbers are the head row's pills already. */}
                  {/* Their words in the hairline voice (23 Oct, Alex: the blue band and navy Reply were the old way): ClientNote. */}
                  {!!s.answers?.some((a) => a.text != null) && (
                    <ClientNote who={`${firstName} answered`}>
                      <SepJoin parts={s.answers.filter((a) => a.text != null).map((a) => `${a.label}: “${a.text}”`)} />
                    </ClientNote>
                  )}
                  {s.note && (
                    <ClientNote who={`${firstName} wrote`} onReply={() => replyTo(`${name}, ${week.label}`, { kind: "session", dayId: s.id })}>
                      &ldquo;{s.note}&rdquo;
                    </ClientNote>
                  )}
                  <div className="rd-cols" aria-hidden="true" style={colStyle}>
                    <span />
                    <span>Exercise</span>
                    {cols.sets && <span>Sets</span>}
                    {cols.weight && <span className={headOff.weight ? "rd-head-off" : undefined}>{unit}</span>}
                    {cols.reps && <span className={headOff.reps ? "rd-head-off" : undefined}>Reps</span>}
                    {cols.rpe && <span className={headOff.rpe ? "rd-head-off" : undefined}>RPE</span>}
                    {cols.tempo && <span className={headOff.tempo ? "rd-head-off" : undefined}>Tempo</span>}
                    {cols.rest && <span className={headOff.rest ? "rd-head-off" : undefined}>Rest</span>}
                    {ownOn.map((f) => (
                      <span key={f.key} className={ownFilled(f.key) ? undefined : "rd-head-off"} title={f.unit ? `${f.label} (${f.unit})` : f.label}>
                        {f.label}
                      </span>
                    ))}
                    <span>Note</span>
                    <span>{firstName} did</span>
                    {/* Centred over their cells on one line (4 Nov, Alex: 7 days renamed Last session, which outgrows its 80px). */}
                    <span className="rd-trendhead">Last session</span>
                    <span className="rd-trendhead">30 days</span>
                    <span />
                  </div>

                  <SortableList
                    ids={rows.map((r) => r.id)}
                    label="exercise"
                    onMove={(ids) => {
                      // Rows taken off the session stay at the end of the order, unseen.
                      const next = [...(ids as number[]), ...orderOf(s).filter((id) => !ids.includes(id))];
                      const same = next.every((id, i) => id === s.rows[i]?.id);
                      patch(s.id, (q) => ({ ...q, order: same ? null : next }));
                    }}
                  >
                  {rows.map((r) => {
                    const e = p.edits[r.id] ?? {};
                    const edit = (f: Edits) =>
                      patch(s.id, (q) => {
                        const was = q.edits[r.id] ?? {};
                        return { ...q, edits: { ...q.edits, [r.id]: { ...was, ...f, ...(f.own ? { own: { ...(was.own ?? {}), ...f.own } } : {}) } } };
                      });
                    const video = videos[r.id] ?? null;
                    const shownName = e.name ?? r.name;
                    const under = e.note !== undefined ? e.note : (r.note ?? "");
                    // A figure not reached (24 Nov): one condition for the rust figure and the ⋯'s Back to, a figure to
                    // offer on a saved row of a week still to run, the coach not typing one of their own.
                    const missed = r.missed?.to && e.kg === undefined && !weekLocked && r.id > 0 ? { ...r.missed, to: r.missed.to } : null;
                    return (
                      <SortableItem key={r.id} id={r.id} anchor={`row-${r.id}`} className={`rd-row${Object.keys(e).length ? " edited" : ""}${r.id < 0 ? " trn-landing" : ""}`}>
                        {(rowGrip) => (
                        <>
                        <div
                          className={`rd-row-main${r.exerciseChat.length ? " has-chat" : ""}`}
                          style={colStyle}
                          // A row with messages about it opens them underneath on a
                          // click anywhere that isn't a value or a button (1 Oct).
                          onClick={(ev) => {
                            if (!r.exerciseChat.length) return;
                            if ((ev.target as HTMLElement).closest("input, textarea, select, button, a, [role=button], [role=menuitem], .rd-grip")) return;
                            replyTo(`${r.name} · ${name}, ${week.label}`, { kind: "exercise", dayId: s.id, assignmentId: r.id }, r.exerciseChat[r.exerciseChat.length - 1]?.id ?? null);
                          }}
                        >
                          {weekLocked ? (
                            <span />
                          ) : (
                            <span className="rd-grip" {...rowGrip}>
                              ⋮⋮
                            </span>
                          )}
                          <span className="rd-ex">
                            <span className="rd-ex-name">
                              {weekLocked ? (
                                shownName
                              ) : (
                                <button type="button" className="rd-ex-btn" onClick={() => setDlg({ kind: "editExercise", sessionId: s.id, rowId: r.id })} title="Edit this exercise">
                                  {shownName}
                                </button>
                              )}
                            </span>
                            {/* The demo set on it, in the same spot on every row. The button is its switch for the client
                                (25 Oct, Alex: "if the exercise has a demo we deploy it automatically, but for some clients
                                you do not want to show all demos"): on, the light circle; off, grey; a click turns it. The
                                demo plays from ⋯. A done week only shows it. */}
                            <span className="rd-demo-slot">
                              {(() => {
                                const demo = demos[r.id] === undefined ? r.demo : demos[r.id];
                                if (!demo) return null;
                                const off = demoOff[r.id] ?? r.demoHidden;
                                // A switch, left and right, the play mark on its knob (25 Oct, Alex: "the toggle like this…
                                // that goes left right, with the demo icon"): ink and right while shown, grey and left while hidden.
                                const icon = (
                                  <i aria-hidden="true">
                                    <svg viewBox="0 0 24 24">
                                      <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
                                    </svg>
                                  </i>
                                );
                                return weekLocked || r.id <= 0 ? (
                                  <span className={`rd-demo-switch fixed${off ? " off" : ""}`} title={off ? `Demo hidden from ${firstName}` : `Demo shown to ${firstName}`} role="img" aria-label={off ? `Demo hidden from ${firstName}` : `Demo shown to ${firstName}`}>
                                    {icon}
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    role="switch"
                                    className={`rd-demo-switch${off ? " off" : ""}`}
                                    aria-checked={!off}
                                    title={off ? `Demo hidden from ${firstName} · click to show it` : `Demo shown to ${firstName} · click to hide it`}
                                    aria-label={`Demo for ${r.name}, ${off ? "hidden from" : "shown to"} ${firstName}`}
                                    onClick={() => {
                                      setDemoOff((m) => ({ ...m, [r.id]: !off }));
                                      act(() => setRowDemoHiddenAction(r.id, !off));
                                    }}
                                  >
                                    {icon}
                                  </button>
                                );
                              })()}
                            </span>
                          </span>
                          {/* On a done week the figures and the note read where they were typed (fixed). */}
                          {cols.sets && <Cell value={e.sets ?? String(r.sets)} onChange={(v) => edit({ sets: v })} label="Sets" width="sm" fixed={weekLocked} />}
                          {cols.weight && (
                            <span title={multiGym && r.gymKg.length > 1 ? r.gymKg.map((g) => `${g.gym}: ${kgOf(g.kg, lbs)} ${unit}`).join("\n") : undefined}>
                              <WeightCell
                                key={unit}
                                kg={e.kg !== undefined ? e.kg : r.kg}
                                lbs={lbs}
                                onChange={(v) => edit({ kg: v })}
                                fixed={weekLocked}
                                raised={e.kg === undefined ? raisedWords(r, firstName, lbs) : null}
                                // Gone the moment the coach types a figure of their own, as the arrow; the gyms after it on hover.
                                missed={missed ? [missedWords(missed, lbs), ...(multiGym && r.gymKg.length > 1 ? r.gymKg.map((g) => `${g.gym}: ${kgOf(g.kg, lbs)} ${unit}`) : [])].join("\n") : null}
                              />
                            </span>
                          )}
                          {cols.reps && <Cell value={e.reps ?? r.reps} onChange={(v) => edit({ reps: v })} label="Reps" fixed={weekLocked} />}
                          {cols.rpe && <Cell value={e.rpe ?? (r.rpe == null ? "" : String(r.rpe))} onChange={(v) => edit({ rpe: v })} label="RPE" width="sm" fixed={weekLocked} />}
                          {cols.tempo && <Cell value={e.tempo ?? (r.tempo ?? "")} onChange={(v) => edit({ tempo: v })} label="Tempo" fixed={weekLocked} />}
                          {cols.rest && <Cell value={e.rest ?? (restOf(r.rest) ?? "")} onChange={(v) => edit({ rest: v })} label="Rest" fixed={weekLocked} />}
                          {ownOn.map((f) => (
                            <Cell key={f.key} value={e.own?.[f.key] ?? r.own?.[f.key] ?? ""} onChange={(v) => edit({ own: { [f.key]: v } })} label={f.label} fixed={weekLocked} />
                          ))}
                          <span className="rd-cell rd-notecol">
                            {weekLocked ? <Fixed value={under} /> : <input className="rd-cell-box" value={under} onChange={(ev) => edit({ note: ev.target.value })} placeholder={EMPTY} aria-label={`Note on ${r.name}`} maxLength={300} />}
                          </span>
                          <span className="rd-did">
                            {r.logged.length === 0 ? (
                              <em>{week.state === "ahead" ? "" : "Not logged"}</em>
                            ) : (
                              r.logged.map((l) => {
                                const over = l.kg != null && r.kg != null ? l.kg - r.kg : 0;
                                return (
                                  <span key={l.set} className={`rd-set${over > 0 ? " up" : over < 0 ? " down" : ""}${l.set > r.sets ? " extra" : ""}${r.pb?.sets.includes(l.set) ? " rd-set-pb" : ""}`} title={l.set > r.sets ? `Extra set${l.gym ? ` · ${l.gym}` : ""}` : l.gym ?? undefined}>
                                    {kgOf(l.kg, lbs)}×{l.reps ?? "—"}
                                    {l.rpe != null && <small>@{l.rpe}</small>}
                                  </span>
                                );
                              })
                            )}
                          </span>
                          {[r.d7, r.d30].map((dv, i) => (
                            <button key={i} type="button" className={`rd-trendcell rd-keep${dv == null ? " none" : dv > 0 ? " up" : dv < 0 ? " down" : " same"}`} title={(i === 0 ? r.d7Since : r.d30Since) ? `${r.name}: since ${dayMonth((i === 0 ? r.d7Since : r.d30Since)!)}, the first time` : `${r.name}: every set ${firstName} logged`} onClick={() => setDlg({ kind: "progress", rowId: r.id, window: i === 0 ? "7" : "30" })}>
                              {dv == null ? "—" : dv === 0 ? "0.0%" : `${dv > 0 ? "+" : "−"}${Math.abs(dv).toFixed(1)}%`}
                            </button>
                          ))}
                          <span className="rd-row-more">
                            {/* The exercise's tools on the row's hover, before its marks (16 Nov, Alex: B of
                                docs/boards/training-tools-mockup.html): the video (ask for one, or theirs to watch and reply
                                to), the swap (Substitutes) and the chat (live only). Their room is the column's always, so
                                nothing moves when they come. A done week keeps what is about the client: their video, the chat. */}
                            <span className="trn-rowtools">
                              {(() => {
                                const inert = r.id <= 0;
                                const videoWords = (!video ? ["Ask for a video"] : video.state === "asked" ? ["Video asked for", "waiting", video.recurring && "every session"] : video.media === "photo" ? (video.state === "in" ? ["See their photo", "reply"] : ["Their photo", "replied"]) : video.state === "in" ? ["Watch their video", "reply"] : ["Their video", "replied"]).filter(Boolean).join(", ");
                                const subsN = r.alternatives.length || (FEATURES.librarySubstitutes ? r.librarySubstitutes.filter((x) => !r.libraryHidden.includes(x.exerciseId)).length : 0);
                                const subsWords = subsN ? `Substitutes, ${subsN}${r.alternatives.length > 0 ? " this session" : ""}` : "Substitutes";
                                return (
                                  <>
                                    {!weekLocked || (!!video && video.state !== "asked") ? (
                                      <button type="button" className="trn-rowtool" aria-disabled={inert || undefined} title={videoWords} aria-label={`${videoWords}: ${r.name}`} onClick={inert ? undefined : () => setDlg({ kind: "video", rowId: r.id })}>
                                        {video?.media === "photo" && video.state !== "asked" ? <PhotoIcon /> : <VideoIcon />}
                                      </button>
                                    ) : (
                                      <span className="trn-rowtool-slot" aria-hidden="true" />
                                    )}
                                    {!weekLocked && (
                                      <button type="button" className="trn-rowtool" aria-disabled={inert || undefined} title={subsWords} aria-label={`${subsWords}: ${r.name}`} onClick={inert ? undefined : () => setDlg({ kind: "alternatives", rowId: r.id })}>
                                        <SwapIcon />
                                      </button>
                                    )}
                                    {program.status === "live" && (
                                      <button type="button" className="trn-rowtool" aria-disabled={inert || undefined} title={`Message ${firstName} about it`} aria-label={`Message ${firstName} about ${r.name}`} onClick={inert ? undefined : () => replyTo(`${r.name} · ${name}, ${week.label}`, { kind: "exercise", dayId: s.id, assignmentId: r.id })}>
                                        <ChatIcon />
                                      </button>
                                    )}
                                  </>
                                );
                              })()}
                            </span>
                            {/* The marks packed against the right, in one order (24 Oct, Alex): from the right the swap, the
                                video or photo, their message, then extra sets and a personal best; whatever a row has
                                takes the places from the right, no gaps. One width a session, so they end at one edge. */}
                            {flagWidth > 0 && (
                            <span className="rd-flags" style={{ width: flagWidth }}>
                              {r.pb && (
                                <span className="rd-pbdot" title={r.pb.assisted ? `Personal best: less help than ever, reps on target` : `Personal best: ${kgOf(r.pb.kg, lbs)} ${unit}, reps on target (best before ${kgOf(r.pb.prevKg ?? 0, lbs)} ${unit})`} aria-label="Personal best">
                                  PB
                                </span>
                              )}
                              {minusOf(r) > 0 && (
                                  <span className="rd-extradot minus static" title={`${firstName} took off ${minusOf(r)} set${minusOf(r) === 1 ? "" : "s"}: ${r.sets} prescribed, ${r.sets - minusOf(r)} kept`} aria-label={`${minusOf(r)} set${minusOf(r) === 1 ? "" : "s"} taken off`}>
                                    −{minusOf(r)}
                                  </span>
                                )}
                              {extraOf(r) > 0 && (
                                  <span className="rd-extradot static" title={`${firstName} added ${extraOf(r)} extra set${extraOf(r) === 1 ? "" : "s"}: ${r.sets} prescribed, ${r.sets + extraOf(r)} done`} aria-label={`${extraOf(r)} extra set${extraOf(r) === 1 ? "" : "s"}`}>
                                    +{extraOf(r)}
                                  </span>
                                )}
                              {r.exerciseChat.some((m) => !m.mine) && (
                                  <button
                                    type="button"
                                    className="rd-flag chat"
                                    onClick={() => replyTo(`${r.name} · ${name}, ${week.label}`, { kind: "exercise", dayId: s.id, assignmentId: r.id }, r.exerciseChat[r.exerciseChat.length - 1]?.id ?? null)}
                                    title={`${firstName} wrote about ${r.name} · read and reply`}
                                    aria-label={`Read what ${firstName} wrote about ${r.name}, and reply`}
                                  >
                                    <ChatIcon />
                                  </button>
                                )}
                              {video && videoIn(r.id) && weekLocked && video.state === "asked" ? (
                                  // A done week's waiting ask is shown, not changed (23 Oct).
                                  <span className="rd-flag video asked" title={`Video asked for · waiting for ${firstName}${video.recurring ? " · every session" : ""}`} aria-label={`Video asked for, waiting for ${firstName}`} role="img">
                                    <VideoIcon />
                                  </span>
                                ) : video && videoIn(r.id) && (
                                  <button
                                    type="button"
                                    className={`rd-flag video ${video.state}`}
                                    onClick={() => setDlg({ kind: "video", rowId: r.id })}
                                    title={video.state === "asked" ? `Video asked for · waiting for ${firstName}${video.recurring ? " · every session" : ""}` : video.state === "in" ? `${firstName}'s ${video.media} is in · ${video.media === "photo" ? "look" : "watch"} and reply` : `Their ${video.media} · replied`}
                                    aria-label={video.state === "asked" ? `Video asked for, waiting for ${firstName}: edit the ask` : video.state === "in" ? `${video.media === "photo" ? "See" : "Watch"} ${firstName}'s ${video.media}` : `Their ${video.media}, replied`}
                                  >
                                    {video.media === "photo" && video.state !== "asked" ? <PhotoIcon /> : <VideoIcon />}
                                  </button>
                                )}
                              {r.swap && (
                                  <button
                                    type="button"
                                    className={`rd-swapdot${openSwaps.includes(r.id) ? " on" : ""}`}
                                    onClick={() => toggleSwap(r.id)}
                                    aria-expanded={openSwaps.includes(r.id)}
                                    title={`${firstName} did ${r.swap} instead`}
                                    aria-label={`Swapped for ${r.swap}: show what they did`}
                                  >
                                    <SwapIcon />
                                  </button>
                                )}
                            </span>
                            )}
                            {/* The ⋯ keeps the demo and Remove (16 Nov, Alex): the video, Substitutes and the message are the
                                row's own icons now. A done week has none of these, so its room stays. */}
                            {!weekLocked ? (
                            <DropdownMenu modal={false}>
                              <DropdownMenuTrigger className="trn-row-more" aria-label={`More for ${r.name}`}>
                                <MoreIcon />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="pb-menu">
                                {/* A figure not reached in 3 sessions (24 Nov, Alex: B of the board): first, the figure back,
                                    the weeks it reaches grey on the right; saved at once. */}
                                {missed && (
                                  <>
                                    <DropdownMenuItem onSelect={() => backTo(s.id, r.id, missed.fromKg)}>
                                      <ArrowDownIcon /> {missedAction(missed.to, lbs)}
                                      {missed.weeks.length > 0 && <small className="rd-menu-reach">{(() => { const w = weeksWords(missed.weeks); return w.charAt(0).toUpperCase() + w.slice(1); })()}</small>}
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                  </>
                                )}
                                {/* What the client did instead, made the main exercise (5 Dec, Alex: "changing the swapped exercise as
                                    the main one… the data from it transferred too"; docs/boards/swap-to-main-mockup.html). */}
                                {r.swap && r.id > 0 && !r.swapMain && (
                                  <>
                                    <DropdownMenuItem onSelect={() => setDlg({ kind: "swapMain", sessionId: s.id, rowId: r.id })}>
                                      <SwapIcon /> Make {r.swap} the main exercise
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                  </>
                                )}
                                <DropdownMenuItem onSelect={() => setDlg({ kind: "demo", rowId: r.id })}>
                                  <PlayIcon />{" "}
                                  {/* One word for what it does (25 Oct, Alex: "Demo video | change" → Change demo). */}
                                  {(demos[r.id] === undefined ? r.demo : demos[r.id]) ? (
                                    "Change demo"
                                  ) : (
                                    "Add demo"
                                  )}
                                </DropdownMenuItem>
                                {/* On or off for the client is the play button itself (25 Oct, Alex); here it plays. */}
                                {(demos[r.id] === undefined ? r.demo : demos[r.id]) && (
                                  <DropdownMenuItem onSelect={() => window.open((demos[r.id] === undefined ? r.demo : demos[r.id])!.url, "_blank", "noopener,noreferrer")}>
                                    <PlayIcon /> Play the demo
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuSeparator />
                                <DropdownMenuItem variant="destructive" onSelect={() => setDlg({ kind: "removeRow", sessionId: s.id, rowId: r.id })}>
                                  <TrashIcon /> Remove from session
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                            ) : (
                              <span className="rd-more-room" aria-hidden="true" />
                            )}
                          </span>
                        </div>
                        {/* What they did instead, opened from the orange circle: the
                            exercise, when, and the sets logged on it. Those sets are
                            the swap's, so they stay out of this row's numbers. */}
                        {r.swapInfo && (
                          <div className={`rd-swaprow${openSwaps.includes(r.id) ? " open" : ""}`} aria-hidden={!openSwaps.includes(r.id)}>
                            <div className="rd-swaprow-clip">
                              {/* On the row's own columns: the words under the name, the
                                  sets in the "did" column, in the swap's orange. */}
                              <div className="rd-swaprow-body" style={colStyle}>
                                <span />
                                <span className="rd-swaprow-text" style={{ gridColumn: `2 / ${4 + exWidths.length}` }}>
                                  <span className="rd-swapdot static" aria-hidden="true">
                                    <SwapIcon />
                                  </span>
                                  <b>
                                    {firstName} did {r.swapInfo.name} instead
                                  </b>
                                </span>
                                <span className="rd-did rd-swaprow-sets">
                                  {r.swapInfo.sets.length === 0 ? (
                                    <em>No sets logged on it yet</em>
                                  ) : (
                                    r.swapInfo.sets.map((l) => (
                                      <span key={l.set} className="rd-set swap" title={l.gym ?? undefined}>
                                        {kgOf(l.kg, lbs)}×{l.reps ?? "—"}
                                        {l.rpe != null && <small>@{l.rpe}</small>}
                                      </span>
                                    ))
                                  )}
                                </span>
                              </div>
                            </div>
                          </div>
                        )}
                        {/* The messages about this exercise, opened under it. */}
                        </>
                        )}
                      </SortableItem>
                    );
                  })}
                  </SortableList>

                  {/* Exercises added but not applied yet: under the others, where Apply puts them, above the cardio. */}
                  {p.added.filter((r): r is Added & AddedExercise => r.kind === "exercise").map((r) => {
                    // A new row is edited in place before Apply, like any other.
                    const editAdded = (f: Partial<AddedExercise>) =>
                      patch(s.id, (q) => ({ ...q, added: q.added.map((x) => (x.key === r.key && x.kind === "exercise" ? { ...x, ...f } : x)) }));
                    return (
                    <div key={r.key} className="rd-row new">
                      <div className="rd-row-main" style={colStyle}>
                        <span />
                        <span className="rd-ex">
                          <span className="rd-ex-name">{r.name}</span>
                          <small>New</small>
                        </span>
                        {cols.sets && <Cell value={String(r.sets)} onChange={(v) => editAdded({ sets: v })} label="Sets" width="sm" />}
                        {cols.weight && <WeightCell key={unit} kg={r.kg} lbs={lbs} onChange={(v) => editAdded({ kg: v })} />}
                        {cols.reps && <Cell value={r.reps} onChange={(v) => editAdded({ reps: v })} label="Reps" />}
                        {cols.rpe && <Cell value={r.rpe ?? ""} onChange={(v) => editAdded({ rpe: v })} label="RPE" width="sm" />}
                        {cols.tempo && <Cell value={r.tempo ?? ""} onChange={(v) => editAdded({ tempo: v })} label="Tempo" />}
                        {cols.rest && <Cell value={r.rest ?? ""} onChange={(v) => editAdded({ rest: v })} label="Rest" />}
                        {ownOn.map((f) => (
                          <Cell key={f.key} value={r.own?.[f.key] ?? ""} onChange={(v) => editAdded({ own: { ...(r.own ?? {}), [f.key]: v } })} label={f.label} />
                        ))}
                        <span className="rd-cell rd-notecol">
                          <input className="rd-cell-box" value={r.note ?? ""} onChange={(ev) => editAdded({ note: ev.target.value })} placeholder={EMPTY} aria-label={`Note on ${r.name}`} maxLength={300} />
                        </span>
                        <span className="rd-did">
                          <em />
                        </span>
                        <span />
                        <span />
                        <span className="rd-row-more">
                          <AddedRowMore name={r.name} onRemove={() => patch(s.id, (q) => ({ ...q, added: q.added.filter((x) => x.key !== r.key) }))} />
                        </span>
                      </div>
                    </div>
                    );
                  })}

                  {(s.cardio.some((c) => !p.cardioRemoved.includes(c.id)) || p.added.some((r) => r.kind === "cardio")) && (() => {
                    // A cardio row is a row like an exercise's (21 Oct, Alex): its own fields typed in place on clean lines
                    // (2 Dec, Alex: A of docs/boards/cardio-fields-mockup.html), each under its small caps name, + Field
                    // after them, its note under Note. No form, no boxes, no sample figures.
                    const editCardio = (id: number, v: CardioEdit) => patch(s.id, (q) => ({ ...q, cardioEdits: { ...q.cardioEdits, [id]: mergeCardioEdit(q.cardioEdits[id], v) } }));
                    const editNew = (key: number, v: Partial<AddedCardio>) => patch(s.id, (q) => ({ ...q, added: q.added.map((x) => (x.key === key && x.kind === "cardio" ? { ...x, ...v } : x)) }));
                    // Enter puts the row down (it saves once the typing stops); Esc on one just added takes it off again.
                    const keys = (key?: number) => (ev: React.KeyboardEvent) => {
                      if (ev.key === "Enter") {
                        ev.preventDefault();
                        (ev.target as HTMLElement).blur();
                        if (adding?.session === s.id && adding.kind === "cardio") setAdding(null);
                      } else if (ev.key === "Escape" && key != null && adding?.key === key) {
                        patch(s.id, (q) => ({ ...q, added: q.added.filter((x) => x.key !== key) }));
                        setAdding(null);
                      }
                    };
                    return (
                    <div className="rd-cardio">
                      {/* The programme's cardio fields head their columns (2 Dec, Alex: set in Columns). */}
                      <div className="rd-cols" aria-hidden="true" style={cardioStyle.grid}>
                        <span />
                        <span>Cardio</span>
                        <span style={cardioFigGrid}>
                          {ccols.map((x) => (
                            <span key={x.key} className={cardioFilled(x.key) ? undefined : "rd-head-off"}>
                              {x.label}
                            </span>
                          ))}
                        </span>
                        <span>Note</span>
                        <span>{firstName} did</span>
                        <span />
                        <span />
                        <span />
                      </div>
                      {/* Dragged into another order by the grip as the exercises are (5 Dec, Alex: "change the order of the cardio
                          exercises"), queued with the session's other changes; a done week keeps its order. */}
                      <SortableList
                        ids={cardioRows.map((c) => c.id)}
                        label="cardio"
                        onMove={(ids) => {
                          // Cardio taken off the session stay at the end of the order, unseen.
                          const next = [...(ids as number[]), ...cardioInOrder(s, p).map((c) => c.id).filter((id) => !ids.includes(id))];
                          const same = next.every((id, i) => id === s.cardio[i]?.id);
                          patch(s.id, (q) => ({ ...q, cardioOrder: same ? null : next }));
                        }}
                      >
                      {cardioRows
                        .map((c) => (
                          // A row still landing (its real id not read yet) is faded and locked, as an exercise's: a
                          // field or figure set on it would go under an id the server never had.
                          <SortableItem key={c.id} id={c.id} anchor={`cardio-${c.id}`} className={`rd-row cardio${p.cardioEdits[c.id] ? " edited" : ""}${c.id < 0 ? " trn-landing" : ""}`}>
                            {(cardioGrip) => (
                            <>
                            <div className="rd-row-main static" style={cardioStyle.grid} onKeyDown={keys()}>
                              {weekLocked || c.id < 0 ? (
                                <span />
                              ) : (
                                <span className="rd-grip" {...cardioGrip}>
                                  ⋮⋮
                                </span>
                              )}
                              <span className="rd-ex">
                                <span className="rd-ex-name">
                                  {weekLocked ? (
                                    c.name
                                  ) : (
                                    <button type="button" className="rd-ex-btn" onClick={() => setDlg({ kind: "editCardio", sessionId: s.id, cardioId: c.id })} title="Rename">
                                      {c.name}
                                    </button>
                                  )}
                                </span>
                              </span>
                              <span style={cardioFigGrid}>
                                {ccols.map((x) => {
                                  const v = cardioFigure(c, x.key);
                                  return (
                                    <span key={x.key} className="rd-cell">
                                      {weekLocked ? (
                                        <Fixed value={v} />
                                      ) : (
                                        <input
                                          className="rd-cell-box"
                                          value={v}
                                          onChange={(ev) => {
                                            const nf = withColumn(c.fields, x.key);
                                            editCardio(c.id, { figures: { [x.key]: ev.target.value }, ...(nf ? { fields: nf } : {}) });
                                          }}
                                          placeholder={EMPTY}
                                          aria-label={`${x.label} of ${c.name}`}
                                          maxLength={40}
                                        />
                                      )}
                                    </span>
                                  );
                                })}
                              </span>
                              <span className="rd-cell rd-notecol">
                                {weekLocked ? <Fixed value={c.notes} /> : <input className="rd-cell-box" value={c.notes} onChange={(ev) => editCardio(c.id, { notes: ev.target.value })} placeholder={EMPTY} aria-label={`Note on ${c.name}`} maxLength={300} />}
                              </span>
                              <span className="rd-did">{c.done ? <span className="trn-state good">Done</span> : <em>{week.state === "ahead" ? "" : "Not done"}</em>}</span>
                              <span />
                              <span />
                              <span className="rd-row-more">
                                {/* The client did something else instead (the bike was taken): the swap's amber ring, as an
                                    exercise's, opening what they did under the row (24 Oct, Alex). */}
                                {s.cardio.some((x) => x.swap) && (
                                  <span className="rd-flags" style={{ width: 32 }}>
                                    <>
                                      {c.swap && (
                                        <button
                                          type="button"
                                          className={`rd-swapdot${openCardioSwaps.includes(c.id) ? " on" : ""}`}
                                          onClick={() => toggleCardioSwap(c.id)}
                                          aria-expanded={openCardioSwaps.includes(c.id)}
                                          title={`${firstName} did ${c.swap} instead`}
                                          aria-label={`Swapped for ${c.swap}: show what they did`}
                                        >
                                          <SwapIcon />
                                        </button>
                                      )}
                                    </>
                                  </span>
                                )}
                                {/* A cardio with alternatives keeps its count at rest, a mark that something is there (admin rules §8). */}
                                {!weekLocked && c.alternatives?.length ? (
                                  <button type="button" className="rd-btn ghost sm rd-cardio-alt" onClick={() => setDlg({ kind: "cardioAlternatives", sessionId: s.id, cardioId: c.id })} title={`Alternatives | ${c.alternatives.length}`} aria-label={`Alternatives for ${c.name}`}>
                                    <DumbbellIcon />
                                    <b>{c.alternatives.length}</b>
                                  </button>
                                ) : null}
                                {/* The one round ⋯ every row ends in (16 Nov, Alex: the audit; was a dumbbell and a bin). */}
                                {!weekLocked ? (
                                  <DropdownMenu modal={false}>
                                    <DropdownMenuTrigger className="trn-row-more" aria-label={`More for ${c.name}`}>
                                      <MoreIcon />
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="pb-menu">
                                      {/* What the client can do instead when the machine is taken. */}
                                      <DropdownMenuItem onSelect={() => setDlg({ kind: "cardioAlternatives", sessionId: s.id, cardioId: c.id })}>
                                        <DumbbellIcon /> {c.alternatives?.length ? "Alternatives" : "Add alternative"}
                                        {c.alternatives?.length ? <small className="rd-menu-inuse">{c.alternatives.length}</small> : null}
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem variant="destructive" onSelect={() => setDlg({ kind: "removeCardio", sessionId: s.id, cardioId: c.id })}>
                                        <TrashIcon /> Remove from session
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                ) : (
                                  <span className="rd-more-room" aria-hidden="true" />
                                )}
                              </span>
                            </div>
                            {c.swap && (
                              <div className={`rd-swaprow${openCardioSwaps.includes(c.id) ? " open" : ""}`} aria-hidden={!openCardioSwaps.includes(c.id)}>
                                <div className="rd-swaprow-clip">
                                  <div className="rd-swaprow-body" style={cardioStyle.grid}>
                                    <span />
                                    <span className="rd-swaprow-text" style={{ gridColumn: "2 / -1" }}>
                                      <span className="rd-swapdot static" aria-hidden="true">
                                        <SwapIcon />
                                      </span>
                                      <b>
                                        {firstName} did {c.swap} instead
                                      </b>
                                    </span>
                                  </div>
                                </div>
                              </div>
                            )}
                            </>
                            )}
                          </SortableItem>
                        ))}
                      </SortableList>
                      {p.added
                        .filter((r): r is Added & AddedCardio => r.kind === "cardio")
                        .map((r) => (
                          <div key={r.key} className="rd-row cardio new" data-cardio-key={r.key}>
                            <div className="rd-row-main static" style={cardioStyle.grid} onKeyDown={keys(r.key)}>
                              <span />
                              <span className="rd-ex">
                                <span className="rd-ex-name">{r.name}</span>
                                <small>New</small>
                              </span>
                              <span style={cardioFigGrid}>
                                {ccols.map((x) => (
                                  <span key={x.key} className="rd-cell">
                                    <input
                                      className="rd-cell-box"
                                      value={r.figures[x.key] ?? ""}
                                      onChange={(ev) =>
                                        patch(s.id, (q) => ({
                                          ...q,
                                          added: q.added.map((y) => (y.key === r.key && y.kind === "cardio" ? { ...y, fields: withColumn(y.fields, x.key) ?? y.fields, figures: { ...y.figures, [x.key]: ev.target.value } } : y)),
                                        }))
                                      }
                                      placeholder={EMPTY}
                                      aria-label={`${x.label} of ${r.name}`}
                                      maxLength={40}
                                    />
                                  </span>
                                ))}
                              </span>
                              <span className="rd-cell rd-notecol">
                                <input className="rd-cell-box" value={r.note} onChange={(ev) => editNew(r.key, { note: ev.target.value })} placeholder={EMPTY} aria-label={`Note on ${r.name}`} maxLength={300} />
                              </span>
                              <span className="rd-did">
                                <em />
                              </span>
                              <span />
                              <span />
                              <span className="rd-row-more">
                                <AddedRowMore name={r.name} onRemove={() => patch(s.id, (q) => ({ ...q, added: q.added.filter((x) => x.key !== r.key) }))} />
                              </span>
                            </div>
                          </div>
                        ))}
                    </div>
                    );
                  })()}

                  {/* Nothing is added to a done week. */}
                  {weekLocked ? null : adding?.session === s.id && (adding.kind === "exercise" || adding.key == null) ? (
                    adding.kind === "exercise" ? (
                      <AddExerciseRow library={library} onPick={(nm, exerciseId) => patch(s.id, (q) => ({ ...q, added: [...q.added, { key: Date.now() + Math.random(), kind: "exercise", exerciseId, name: nm, sets: "", reps: "", kg: null, ...(cueOf(exerciseId) ? { note: cueOf(exerciseId) } : {}) }] }))} onClose={() => setAdding(null)} />
                    ) : (
                      <AddCardioRow
                        moves={cardioMoves}
                        onPick={(name, cue) => {
                          // The activity picked, the cardio is a row in the table at once, its time ready to type in.
                          const key = Date.now() + Math.random();
                          setAdding({ session: s.id, kind: "cardio", key });
                          // It asks the programme's cardio fields (2 Dec, Alex: set in Columns).
                          patch(s.id, (q) => ({ ...q, added: [...q.added, { key, kind: "cardio", name, note: cue, fields: ccols.map((x) => ({ ...x })), figures: {} }] }));
                          setTimeout(() => document.querySelector<HTMLInputElement>(`[data-cardio-key="${key}"] input`)?.focus(), 0);
                        }}
                        onClose={() => setAdding(null)}
                      />
                    )
                  ) : (
                    <div className="rd-add">
                      {!complete && (
                        <button type="button" className="rd-btn ghost wide" onClick={() => setAdding({ session: s.id, kind: "exercise" })}>
                          <PlusIcon /> Exercise
                        </button>
                      )}
                      <button type="button" className="rd-btn ghost wide" onClick={() => setAdding({ session: s.id, kind: "cardio" })}>
                        <PlusIcon /> Cardio
                      </button>
                    </div>
                  )}

                </div>
                </div>
                </div>
              )}
              </>
              )}
            </SortableItem>
          );
  };

  return (
    // An ended programme is every week done (weekLocked), not a page where every control sleeps (23 Oct, Alex): its
    // sessions open and its videos play. The header's Ended tag says it; no note under it.
    <div className={`rd trn${nav.going != null ? " trn-going" : ""}`} aria-busy={nav.going != null || undefined}>
      {/* ---- Header (19 Oct restructure): the programme's name, its switcher (▾) and state, its weeks and dates; on the right the goals and note pills, the unit and the menu. */}
      <header className="trn-head">
        <div className="trn-head-main">
          <span className="trn-eyebrow">Training</span>
          <div className="trn-name-row">
            <h1 className="trn-name">
              {renaming != null ? (
                <input
                  className="trn-name-input"
                  value={renaming}
                  autoFocus
                  maxLength={60}
                  size={Math.max(8, renaming.length + 1)}
                  onChange={(e) => setRenaming(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitRename();
                    if (e.key === "Escape") setRenaming(null);
                  }}
                  onBlur={commitRename}
                  aria-label="Phase name"
                />
              ) : (
                <>
                  {/* Click the name to type it (20 Oct, Alex); the ▾ beside it switches programme. */}
                  {/* An ended programme is read, not changed (23 Oct, Alex): its name is words. */}
                  {program.status === "past" ? (
                    <span className="trn-name-btn ro">{shownName}</span>
                  ) : (
                    <button type="button" className="trn-name-btn" onClick={() => setRenaming(shownName)} title="Rename">
                      {shownName}
                    </button>
                  )}
                  <PhaseSwitcher name="" currentId={program.id} items={program.programs} hrefFor={(id) => `/clients/${clientId}/training?program=${id}`} dueIds={Object.keys(dots?.training.weeks ?? {}).map(Number)} label="Switch programme" newLabel="New programme" onNew={() => setDlg({ kind: "newProgram" })} />
                </>
              )}
            </h1>
            {/* The state is where its actions live (20 Oct, Alex): a draft or a scheduled programme's tag opens what can be done with it. */}
            {program.status === "draft" || program.status === "scheduled" ? (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger className={`trn-status trn-status-btn ${program.status}`} style={stateTagStyle(program.status)} aria-label={`${stateLabel(program.status)}: change`}>
                  {stateLabel(program.status)}
                  <ChevronDownIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="pb-menu">
                  {program.status === "draft" ? (
                    startHasCome ? (
                      <DropdownMenuItem onSelect={() => setDlg({ kind: "deploy" })}>Make it live</DropdownMenuItem>
                    ) : (
                      // A draft starting later: on its start, or this week instead (20 Oct, Alex).
                      <>
                        <DropdownMenuItem onSelect={() => setDlg({ kind: "deploy" })}>Schedule it</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setDlg({ kind: "liveNow" })}>Make it live now</DropdownMenuItem>
                      </>
                    )
                  ) : (
                    <>
                      <DropdownMenuItem onSelect={() => setDlg({ kind: "deploy" })}>Make it live now</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setDlg({ kind: "backToDraft" })}>Back to draft</DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <span className={`trn-status ${program.status}`} style={stateTagStyle(program.status)}>{program.status === "past" ? "Ended" : stateLabel(program.status)}</span>
            )}
            {/* Every change saves itself (20 Oct); the status sits beside the title and its tag (21 Oct, Alex), as on Lifestyle and Nutrition. */}
            {/* The shared SaveStatus, as Nutrition's (6 Nov, Alex: admin audit); the same look, written once. */}
            <SaveStatus busy={weekSaving} failed={weekFailed} onRetry={retry} />
          </div>
          {/* The facts parted by a short upright line, not a dot (21 Oct, Alex); the dates last. */}
          <span className="trn-meta">
            <span>{program.openEnded ? "Indefinite" : `${weeks.length} ${weeks.length === 1 ? "week" : "weeks"}`}</span>
            {program.startDate && (
              <span className="trn-meta-part">
                {program.openEnded ? `from ${fmtDate(program.startDate)}` : fmtDate(program.startDate)}
                {program.endDate && !program.openEnded && ` – ${fmtDate(program.endDate)}`}
              </span>
            )}
          </span>
        </div>
        <div className="trn-head-actions">
          {/* The client's note on the programme sits with the header's actions, so the week strip has the whole row. */}
          {program.note && (
            // One of the header's own pills (3 Nov, Alex: the audit; it was a 34px box at 700): the chat icon and `Note from
            // Paula`, its day grey after it, the shared 6px rust dot while unread.
            <button type="button" className="trn-pill rd-note" onClick={() => {
              setDlg({ kind: "note" });
              // Opened is read: the dot goes, and stays gone until the client writes again.
              if (!noteSeen) {
                setOpenedNote(noteKey);
                void markProgramNoteSeenAction(program.id);
              }
            }} title={`${firstName}'s note on this programme`}>
              <NoteIcon />
              Note from {firstName}
              <small>{program.note.when}</small>
              {!noteSeen && <span className="rd-due" aria-label="Not read yet" />}
            </button>
          )}
          {/* The goals and note as pills (they were two full-width bars), one pop-over under them. */}
          {program.phaseId != null && <GoalsNotePills firstName={firstName} phaseId={program.phaseId} goals={program.goals} note={program.coachNote} locked={program.status === "past"} />}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger className="trn-more" aria-label="More for the programme">
              <MoreIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="pb-menu">
              {/* Message first, as Lifestyle's and Nutrition's ⋯ (20 Nov, Alex: Training's was missing it). A programme has no
                  link of its own, so the chat opens on an empty bar, about nothing in particular. */}
              <DropdownMenuItem onSelect={() => (openChat ? openChat(null) : setDlg({ kind: "message", label: "Training" }))}>
                <ChatIcon /> Message {firstName}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDlg({ kind: "gyms" })}>
                <DumbbellIcon /> Client gyms
              </DropdownMenuItem>
              {program.status !== "past" && (
                <DropdownMenuItem onSelect={() => setDlg({ kind: "dates" })}>
                  <CalendarIcon /> Edit dates
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setDlg({ kind: "newProgram" })}>
                <PlusIcon /> New programme
              </DropdownMenuItem>
              {/* Deleting the phase from here too (20 Oct, Alex), not only from Plan. */}
              {program.phaseId != null && (
                <DropdownMenuItem variant="destructive" onSelect={() => setDlg({ kind: "deletePhase" })}>
                  <TrashIcon /> Delete phase
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* ---- The weeks: a card each, one bar a session, NOW on this calendar week. Its ? (27 Oct, Alex) at the top right,
          on the fact line's level, says what the bars mean. */}
      <div className="trn-rail-wrap" ref={railRef}>
        <span className="trn-rail-help">
          <HelpTip title="What the bars on a week mean" wide untitled>
            <WeeksLegend />
          </HelpTip>
        </span>
      <WeekRail
        weeks={weeks}
        // The ring moves at once to a week still on its way (27 Nov); the week under it follows when it lands.
        viewIdx={nav.going ?? viewIdx}
        dateOf={weekDate}
        hrefFor={(index) => `/clients/${clientId}/training?program=${program.id}&week=${index}`}
        isLocal={isLocal}
        onShow={(index) => showWeek(index)}
        onWarm={nav.warm}
        onAdd={addWeek}
        // No new week once every week is done: an ended programme, or a live one whose weeks have run out (a week added
        // there would come back done, and locked empty).
        canAdd={program.status !== "past" && weeks.some((w) => w.state !== "past")}
        indefinite={!!program.openEnded && program.status !== "past"}
        addFrom={addFrom}
        due={(index) => weekDue(dots, program.id, index)}
      />
      </div>

      {/* ---- The week's sessions. */}
      <div className="trn-weekhead">
        <div>
          <h2>Week {week.index}</h2>
          <span>
            {/* No date here (20 Oct, Alex): the week rail above already dates every week. */}
            {week.trained.filter(Boolean).length} of {week.trained.length} sessions done
          </span>
        </div>
        <div className="trn-weekhead-actions">
          {/* Any week with nothing logged can go (20 Oct, Alex: it was only the last); a live programme's only from the weeks still to come. The ones after move up. */}
          {/* A done week (weekLocked) offers none of the week's own actions, no remove and no copy here; Apply stays while weeks are still to run (it changes those, never this one). */}
          {!weekLocked && weeks.length > 1 && (program.status !== "live" || week.state === "ahead") && !week.trained.some(Boolean) && !week.missed.some(Boolean) && sessions.every((x) => x.setsLogged === 0) && (
            // The bin alone (23 Oct, Alex); its words in the tooltip and for a screen reader. It asks first.
            <button type="button" className="trn-btn ghost trn-iconbtn" onClick={() => setDlg({ kind: "removeWeek" })} aria-label="Remove week" title="Remove week">
              <TrashIcon />
            </button>
          )}
          {/* Copy | Apply, one white capsule (16 Nov, Alex: B of docs/boards/training-tools-mockup.html; was "Apply to weeks
              3–4", "Copy Week 2 here" and Week 1's Copy from…). Both stay in place, greyed when they have nothing to do,
              so nothing on the line moves. The weeks Apply reaches are in its tooltip and confirm, never on it. */}
          {program.status !== "past" && (
            <div className="trn-tools" role="group" aria-label={`${week.label}: copy and apply`}>
              {copyOn ? (
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger className="trn-tools-btn" title={`Copy into or from ${week.label}`}>
                    <CopyIcon /> Copy
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="pb-menu trn-tools-menu">
                    {intoChoices.length > 0 && (
                      <>
                        <div className="trn-menu-head" role="presentation">
                          Into {week.label}
                        </div>
                        {intoChoices.map((w) => (
                          <DropdownMenuItem key={w.index} onSelect={() => copyInto(w.index)}>
                            <IntoIcon /> From Week {w.index}
                            <small className="trn-menu-count">
                              {w.trained.length} {w.trained.length === 1 ? "session" : "sessions"}
                            </small>
                          </DropdownMenuItem>
                        ))}
                      </>
                    )}
                    {intoChoices.length > 0 && canNewWeek && <DropdownMenuSeparator />}
                    {canNewWeek && (
                      <>
                        <div className="trn-menu-head" role="presentation">
                          {week.label} to
                        </div>
                        <DropdownMenuItem onSelect={copyToNewWeek}>
                          <CopyIcon /> A new week
                          <small className="trn-menu-count">Week {weeks.length + 1}</small>
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <button type="button" className="trn-tools-btn" aria-disabled="true" title="Nothing to copy">
                  <CopyIcon /> Copy
                </button>
              )}
              <i className="trn-tools-sep" aria-hidden="true" />
              <button
                type="button"
                className="trn-tools-btn"
                aria-disabled={applyOn ? undefined : true}
                onClick={applyOn ? () => setDlg({ kind: "copyForward" }) : undefined}
                title={applyOn ? `Apply ${week.label} to ${forwardLabel || "the later weeks"}` : "Nothing to apply"}
                aria-label={applyOn ? `Apply ${week.label} to ${forwardLabel || "the later weeks"}${applyCount ? `, ${applyCount} ${applyCount === 1 ? "change" : "changes"}` : ""}` : "Apply, nothing to apply"}
              >
                <ApplyIcon /> Apply
                {/* Its room always kept, so the capsule is one width whether Apply counts, waits or is greyed. */}
                <b className={`trn-tools-n${applyCount > 0 ? "" : " off"}`} aria-hidden="true">
                  {applyCount > 0 ? applyCount : ""}
                </b>
              </button>
            </div>
          )}
          {/* Which columns the week's tables show, beside KG/LBS (21 Oct, Alex: it was in the programme's ··· menu). */}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger className="trn-btn" aria-label="Columns shown">
              <ColumnsIcon /> Columns
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="pb-menu rd-colmenu">
                  {/* Kept with the programme (2 Dec, Alex); Exercises | Cardio, one part at a time. */}
                  <div className="rd-coltabs" role="radiogroup" aria-label="Columns of">
                    {(
                      [
                        ["exercise", "Exercises"],
                        ["cardio", "Cardio"],
                      ] as const
                    ).map(([k, label]) => (
                      <button key={k} type="button" role="radio" aria-checked={colTab === k} className={colTab === k ? "on" : ""} onClick={() => setColTab(k)}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className={`rd-colmenu-body ${colTab}`}>
                  {colTab === "exercise" ? (
                  <>
                  <div className="rd-colmenu-grid" style={{ gridTemplateRows: `repeat(${Math.ceil((6 + eown.length) / 2)}, auto)` }}>
                  {(
                    [
                      ["sets", "Sets"],
                      ["weight", "Weight"],
                      ["reps", "Reps"],
                      ["rpe", "RPE"],
                      ["tempo", "Tempo"],
                      ["rest", "Rest"],
                    ] as const
                  ).map(([k, label]) => (
                    <DropdownMenuCheckboxItem
                      key={k}
                      checked={cols[k]}
                      disabled={!cols[k] && onCount >= MAX_COLS}
                      onCheckedChange={(v) => {
                        setCols((c) => ({ ...c, [k]: !!v }));
                        setTouched((t) => ({ ...t, [k]: true }));
                        saveColumns({ exercise: { ...exSaved.current, [k]: !!v } });
                      }}
                      onSelect={(e) => e.preventDefault()}
                    >
                      {label}
                    </DropdownMenuCheckboxItem>
                  ))}
                  {/* The coach's own (2 Dec, Alex: Add a field on Exercises too), ticked off to hide, nothing deleted. */}
                  {eown.map((f) => (
                    <DropdownMenuCheckboxItem
                      key={f.key}
                      checked={!f.hidden}
                      disabled={!!f.hidden && onCount >= MAX_COLS}
                      onCheckedChange={(v) => {
                        const next = eown.map((x) => (x.key === f.key ? { key: x.key, label: x.label, unit: x.unit, ...(v ? {} : { hidden: true }) } : x));
                        setEown(next);
                        saveColumns({ exerciseOwn: next });
                      }}
                      onSelect={(e) => e.preventDefault()}
                    >
                      {f.label}
                      {f.unit && <small className="rd-colmenu-unit">{f.unit}</small>}
                    </DropdownMenuCheckboxItem>
                  ))}
                  </div>
                  <AddFieldLine
                    full={onCount >= MAX_COLS}
                    label="Add an exercise field of your own"
                    onAdd={(label, unit) => {
                      const key = ownCardioFieldKey(label);
                      // A built-in by its name is that column turned on; one of theirs again, shown again.
                      const builtin = (["sets", "weight", "reps", "rpe", "tempo", "rest"] as const).find((k) => k === label.trim().toLowerCase());
                      if (builtin) {
                        setCols((c) => ({ ...c, [builtin]: true }));
                        setTouched((t) => ({ ...t, [builtin]: true }));
                        saveColumns({ exercise: { ...exSaved.current, [builtin]: true } });
                        return;
                      }
                      const next = eown.some((x) => x.key === key) ? eown.map((x) => (x.key === key ? { key, label: x.label, unit: x.unit } : x)) : [...eown, { key, label, unit }];
                      setEown(next);
                      saveColumns({ exerciseOwn: next });
                    }}
                  />
                  </>
                  ) : (
                  <CardioColumns
                    cols={ccols}
                    own={ownCardioFields}
                    onChange={(next) => {
                      setCcols(next);
                      saveColumns({ cardio: next });
                    }}
                  />
                  )}
                  </div>
            </DropdownMenuContent>
          </DropdownMenu>
          {/* KG / LBS beside the sessions it changes (20 Oct, Alex: it was in the programme's header); the shared
              capsule, .rd-btn-group (29 Oct, Alex). */}
          <div className="rd-btn-group" role="radiogroup" aria-label="Unit">
            {(["kg", "lbs"] as const).map((u) => (
              <button key={u} type="button" role="radio" aria-checked={unit === u} className={unit === u ? "on" : ""} onClick={() => setLbs(u === "lbs")}>
                {u.toUpperCase()}
              </button>
            ))}
          </div>
          {/* What the marks and the colours in a session mean (25 Oct, Alex: "a legend… inside a question mark", on the
              right of KG / LBS, no title over it). */}
          <HelpTip title="What the marks and colours in a session mean" wide untitled>
            <TrainingLegend />
          </HelpTip>
        </div>
      </div>

      {/* One card, a 60px row a session; the row opens the session's table under it. */}
      <div className="rd-sessions trn-list">
        <SortableList
          ids={sessions.map((s) => s.id)}
          label="session"
          onMove={(ids) => {
            setSessions(ids.map((id) => sessions.find((x) => x.id === id)!));
            act(() => reorderSessionsAction(clientId, weekNo(viewIdx), ids as number[]), "Session order changed");
          }}
        >
        {sessions.map((s, i, all) => sessionCard(s, i, all, weekLocked))}
        </SortableList>
        {Array.from({ length: incoming }, (_, i) => (
          <section key={`incoming-${i}`} className="rd-session trn-incoming" aria-busy="true">
            <div className="rd-session-head trn-row">
              <span className="rd-grip trn-grip" aria-hidden="true">
                <GripIcon />
              </span>
              <span className="trn-row-name">
                <b>Session {sessions.length + i + 1}</b>
                <small>0 exercises</small>
              </span>
            </div>
          </section>
        ))}
        {/* A done week with nothing in it says so in a word (23 Oct), in the one empty box (9 Nov, Alex). */}
        {weekLocked ? (sessions.length === 0 ? <div className="rls-card"><p className="rls-none">None</p></div> : null) : sessions.length + incoming < MAX_SESSIONS ? (
          <button
            // Where the strip's Add sessions lands (2 Nov: a live phase with no sessions).
            id="sessions"
            type="button"
            className="trn-add"
            onClick={() => {
              const n = sessions.length + incoming + 1;
              setIncoming((k) => k + 1);
              // Each tap is a session of its own, shown at once, with its own one-time key (6 Nov).
              const onceKey = newOnceKey();
              act(async () => {
                try {
                  const r: unknown = await addSessionAction(fd({ clientId, week: weekNo(viewIdx), onceKey }));
                  // Refused: the placeholder goes; act says why.
                  if ((r && typeof r === "object" && "ok" in r && (r as { ok: boolean }).ok === false) || (typeof r === "string" && r)) setIncoming(0);
                  return r;
                } catch (e) {
                  setIncoming(0);
                  throw e;
                }
              }, `Session ${n} added`);
            }}
          >
            + Add session
          </button>
        ) : (
          // A fact, not a sentence (6 Nov, Alex: admin audit; was "7 sessions is the most a week can hold.").
          <p className="rd-full trn-full">Week full</p>
        )}
      </div>

      {extraSection(copySessions, "Duplicates", <CopyIcon />, "copy")}
      {extraSection(rogueSessions, "Rogue sessions", <CompassIcon size={18} />, "rogue")}

      {/* ---- What the client rates as a workout ends, and what they answered (was the workout questionnaire). */}
      <AfterWorkoutCheck
        programId={program.id}
        firstName={firstName}
        // An ended programme asks nothing more: its questions and answers read, none added or taken off.
        locked={program.status === "past"}
        questions={program.workoutQuestions}
        answers={program.answersFeed}
        href={(it) => `/clients/${clientId}/training?program=${program.id}&week=${it.weekIdx}#session-${it.dayId}`}
      />

      {/* ---- Dialogs. One open at a time. */}
      <Dialog open={dlg != null} onOpenChange={(o) => !o && close()}>
        {dlg?.kind === "progress" && rowById(dlg.rowId) && (
          (() => {
            const row = rowById(dlg.rowId)!;
            const session = allSessions.find((x) => x.rows.some((r) => r.id === row.id));
            return (
              <ExerciseProgressDialog
                exerciseName={row.name}
                firstName={firstName}
                targets={{ sets: row.sets, reps: row.reps, kg: row.kg, rpe: row.rpe }}
                gyms={[...gyms].sort((a, b) => Number(b.home) - Number(a.home)).map((g) => g.name)}
                sessions={row.history}
                // The server's day, as the cells count it; the cell clicked and its figures.
                today={program.planCtx.today}
                window={dlg.window}
                trend={{ d7: row.d7, d30: row.d30, d7Since: row.d7Since, d30Since: row.d30Since }}
                lbs={lbs}
                assisted={row.assisted}
                bodyKg={program.bodyKg}
                onMessage={() => {
                  close();
                  replyTo(`${row.name} · ${session?.name ?? "Session"}, ${week.label}`, { kind: "exercise", dayId: session?.id ?? 0, assignmentId: row.id });
                }}
                onClose={close}
              />
            );
          })()
        )}

        {dlg?.kind === "editExercise" && rowById(dlg.rowId) && (
          <EditExerciseDialog
            row={rowById(dlg.rowId)!}
            current={pend(dlg.sessionId).edits[dlg.rowId] ?? {}}
            library={library}
            onSave={(v) => {
              const { sessionId, rowId } = dlg;
              patch(sessionId, (q) => ({ ...q, edits: { ...q.edits, [rowId]: { ...(q.edits[rowId] ?? {}), ...v } } }));
              close();
            }}
          />
        )}

        {dlg?.kind === "editCardio" && sessionById(dlg.sessionId)?.cardio.find((c) => c.id === dlg.cardioId) && (
          <EditCardioDialog
            cardio={cardioView(sessionById(dlg.sessionId)!.cardio.find((c) => c.id === dlg.cardioId)!, pend(dlg.sessionId).cardioEdits[dlg.cardioId])}
            onSave={(v) => {
              const { sessionId, cardioId } = dlg;
              patch(sessionId, (q) => ({ ...q, cardioEdits: { ...q.cardioEdits, [cardioId]: mergeCardioEdit(q.cardioEdits[cardioId], v) } }));
              close();
            }}
          />
        )}

        {dlg?.kind === "cardioAlternatives" && sessionById(dlg.sessionId)?.cardio.find((c) => c.id === dlg.cardioId) && (
          <CardioAlternativesDialog
            cardio={sessionById(dlg.sessionId)!.cardio.find((c) => c.id === dlg.cardioId)!}
            firstName={firstName}
            onSave={(list) => {
              const c = sessionById(dlg.sessionId)!.cardio.find((x) => x.id === dlg.cardioId)!;
              close();
              act(() => setCardioAlternativesAction(c.id, list), list.length ? `${list.length} alternative${list.length === 1 ? "" : "s"} for ${c.name}` : `Alternatives taken off ${c.name}`);
            }}
          />
        )}

        {dlg?.kind === "alternatives" && rowById(dlg.rowId) && (
          <SessionSubstitutesDialog
            row={rowById(dlg.rowId)!}
            firstName={firstName}
            session={allSessions.find((s) => s.rows.some((r) => r.id === dlg.rowId))?.name ?? "Session"}
            library={library}
            onSave={async (list, hidden) => {
              const row = rowById(dlg.rowId)!;
              const session = allSessions.find((s) => s.rows.some((r) => r.id === row.id))?.name ?? "this session";
              // A session's own picks replace the library's (15 Oct); an empty list means the library's are offered.
              await setExerciseAlternativesAction(row.id, list.map((x) => ({ exerciseId: x.exerciseId, note: x.note })), list.length > 0, hidden);
              close();
              refresh();
              toast.success(`Substitutes saved for ${session}`);
            }}
            onClose={close}
          />
        )}

        {dlg?.kind === "demo" && rowById(dlg.rowId) && (
          <DemoVideoDialog
            exerciseName={rowById(dlg.rowId)!.name}
            clientsUsing={rowById(dlg.rowId)!.demoClients ?? 1}
            current={demos[dlg.rowId] === undefined ? rowById(dlg.rowId)!.demo : demos[dlg.rowId]}
            videos={coachVideos}
            onClose={close}
            onLink={async (url) => {
              const row = rowById(dlg.rowId)!;
              // Refused (not a link, gone): say so, and keep the dialog open (it used to say "Demo updated" anyway).
              const refused = await setExerciseDemoLinkAction(fd({ exerciseId: row.exerciseId, variationId: row.variationId ?? null, demoUrl: url }));
              if (refused) throw new Error(refused);
              setDemos((d) => ({ ...d, [row.id]: { url, source: "library" } }));
              close();
              toast.success(`Demo updated${(row.demoClients ?? 1) > 1 ? ` for ${row.demoClients} clients` : ""}`);
              refresh();
            }}
            onUpload={async (file) => {
              const row = rowById(dlg.rowId)!;
              const f = new FormData();
              f.set("exerciseId", String(row.exerciseId));
              if (row.variationId != null) f.set("variationId", String(row.variationId));
              f.set("file", file);
              // The clip goes ahead to the server's disk; the action takes its handle (4 Nov, Alex: memory). A refusal
              // (over 128 MB) shows in the dialog as its reason.
              const refused = await uploadFirst(f, "video");
              if (refused) throw new Error(refused);
              await uploadExerciseVideoAction(f);
              close();
              toast.success(`Demo updated${(row.demoClients ?? 1) > 1 ? ` for ${row.demoClients} clients` : ""}`);
              refresh();
            }}
            onRemove={async () => {
              const row = rowById(dlg.rowId)!;
              await clearExerciseDemoAction(fd({ exerciseId: row.exerciseId, variationId: row.variationId ?? null }));
              setDemos((d) => ({ ...d, [row.id]: null }));
              refresh();
            }}
          />
        )}

        {/* A photo or video that came in: the media review (12 Oct), one modal for all of them. */}
        {dlg?.kind === "video" && rowById(dlg.rowId) && reviewable(videos[dlg.rowId]) && (
          <MediaReviewModal
            key={`${dlg.rowId}-${videos[dlg.rowId]!.requestId}`}
            review={reviewOf(rowById(dlg.rowId)!, videos[dlg.rowId]!, [...sessions, ...copySessions, ...rogueSessions].find((s) => s.rows.some((r) => r.id === dlg.rowId)) ?? null, viewIdx, firstName, (kg) => `${kgOf(kg, lbs)} ${unit}`)}
            onClose={close}
          />
        )}
        {/* Asking for a video, or editing the ask (15 Oct, AskVideoDialog): no request yet, or one still unanswered that the coach made. */}
        {dlg?.kind === "video" && rowById(dlg.rowId) && (!videos[dlg.rowId] || (videos[dlg.rowId]!.state === "asked" && !videos[dlg.rowId]!.fromClient)) && (
          <AskVideoDialog
            firstName={firstName}
            exerciseName={rowById(dlg.rowId)!.swap ?? rowById(dlg.rowId)!.name}
            existing={videos[dlg.rowId] ? { note: videos[dlg.rowId]!.note ?? "", recurring: !!videos[dlg.rowId]!.recurring } : null}
            onAsk={async (note, recurring) => {
              const rowId = dlg.rowId;
              const session = allSessions.find((s) => s.rows.some((r) => r.id === rowId))?.name ?? "Session";
              await requestExerciseVideoAction(rowId, note, recurring, newOnceKey());
              close();
              refresh();
              toast.success(recurring ? `Asked ${firstName} for a video, every ${session} session` : `Asked ${firstName} for a video`);
            }}
            onWithdraw={
              videos[dlg.rowId]
                ? () => {
                    const v = videos[dlg.rowId]!;
                    close();
                    act(() => removeVideoRequestAction(v.requestId), "Request withdrawn");
                  }
                : undefined
            }
            onClose={close}
          />
        )}
        {dlg?.kind === "video" && rowById(dlg.rowId) && videos[dlg.rowId] && !(videos[dlg.rowId]!.state === "asked" && !videos[dlg.rowId]!.fromClient) && !reviewable(videos[dlg.rowId]) && (
          <VideoDialog
            row={rowById(dlg.rowId)!}
            video={videos[dlg.rowId] ?? null}
            firstName={firstName}
            where={`${allSessions.find((s) => s.rows.some((r) => r.id === dlg.rowId))?.name ?? "Session"}, ${week.label}`}
            onAsk={(note) => {
              const rowId = dlg.rowId;
              const onceKey = newOnceKey();
              close();
              act(() => requestExerciseVideoAction(rowId, note, undefined, onceKey), "Video asked for"); // (3 Nov, Alex: the words mockup, no sentence after it)
            }}
            onCancel={() => {
              const v = videos[dlg.rowId];
              close();
              if (v) act(() => removeVideoRequestAction(v.requestId), "Request withdrawn");
            }}
            onReply={(reply) => {
              const v = videos[dlg.rowId];
              close();
              if (v) act(() => sendVideoReplyAction(v.requestId, reply), `Reply sent. ${firstName} gets a notification.`);
            }}
          />
        )}

        {dlg?.kind === "message" && (
          <MessageDialog
            firstName={firstName}
            label={dlg.label}
            onSend={(text) => {
              const link = dlg.link;
              close();
              const f = fd({ clientId, text, nonce: newOnceKey() });
              if (link) f.set("link", JSON.stringify(link));
              act(() => sendChatMessageAction(f), link ? `Message sent. It's on ${firstName}'s Home, linked to this.` : `Message sent to ${firstName}.`);
            }}
          />
        )}

        {dlg?.kind === "copySession" && sessionById(dlg.sessionId) && (
          <CopySessionDialog
            source={sessionById(dlg.sessionId)!}
            others={sessions.filter((x) => x.id !== dlg.sessionId)}
            canAdd={sessions.length < MAX_SESSIONS}
            nextNumber={sessions.length + 1}
            laterLabel={laterLabel}
            onCopy={(to, also) => {
              const src = sessionById(dlg.sessionId)!;
              const n = sessions.length + 1;
              const target = to === "new" ? null : sessionById(to);
              const onceKey = newOnceKey();
              close();
              act(async () => (await settle([src.id]), copyProgramDayAction(fd({ fromDayId: src.id, toDayId: to === "new" ? "new" : to, applyToRemainingWeeks: also ? "1" : null, onceKey }))), to === "new" ? `Added as Session ${n}${also && laterLabel ? `, and in ${laterLabel}` : ""}` : `Replaced ${target?.name ?? "session"}${also && laterLabel ? `, and in ${laterLabel}` : ""}`);
            }}
          />
        )}

        {/* Both Apply confirms list what changes in the later weeks (23 Oct, Alex), read as the action would do it (applyPreview.ts). */}
        {dlg?.kind === "applyLater" && sessionById(dlg.sessionId) && (
          <ApplyChangesDialog
            key={`applyLater-${dlg.sessionId}`}
            // One plain title (27 Nov, Alex: "take away the title and just say something generic").
            title={`Apply ${sessionById(dlg.sessionId)!.name} to the rest of the programme`}
            // The page's own read, when nothing on the session waits to be saved: on screen at once.
            initial={pendingCount(pend(dlg.sessionId)) === 0 && !saving[dlg.sessionId] ? (applyRead?.sessions[dlg.sessionId]?.preview ?? null) : null}
            description={`${sessionById(dlg.sessionId)!.name} in each of those weeks becomes what it is in ${week.label}: its ${sessionById(dlg.sessionId)!.rows.length} ${sessionById(dlg.sessionId)!.rows.length === 1 ? "exercise" : "exercises"}${sessionById(dlg.sessionId)!.cardio.length ? " and cardio" : ""}. Anything the client logged on those sessions goes with them.`}
            confirm="Apply"
            startDate={program.startDate}
            lbs={lbs}
            load={async () => {
              // What is still waiting on it is saved first, as the action does, so the list reads what will be copied.
              const id = dlg.sessionId;
              await settle([id]);
              return previewApplySessionAction(id);
            }}
            onConfirm={(read) => {
              const src = sessionById(dlg.sessionId)!;
              const reach = read ? changedWeeks(read, lbs) : null;
              close();
              // Its list said No changes: nothing to apply. Else the toast names the weeks it listed.
              if (reach && !reach.length) return;
              act(async () => (await settle([src.id]), applyDayToLaterWeeksAction(src.id)), `${src.name} applied to ${reach ? weeksWords(reach) : laterLabel}`);
            }}
          />
        )}

        {/* Open on later weeks, not on forwardTo: opened while saving, the read behind the save can be empty a moment before the page reads again. */}
        {dlg?.kind === "copyForward" && later.length > 0 && (
          <ApplyChangesDialog
            key={`copyForward-${viewIdx}`}
            // One plain title (27 Nov, Alex: "take away the title and just say something generic. Like Apply changes to the
            // rest of the program").
            title="Apply changes to the rest of the programme"
            // The page's own read of the later weeks, when nothing waits to be saved: on screen at once, the server's
            // read after the save taking its place.
            initial={!weekSaving && applyRead?.rest.preview ? { weeks: applyRead.rest.preview.weeks.filter((w) => later.some((l) => l.index === w.index)) } : null}
            // Said plainly (20 Oct, Alex: "what does this mean?"), the weeks it reaches named.
            description={`${forwardTo.length ? `${forwardLabel.charAt(0).toUpperCase()}${forwardLabel.slice(1)} ${forwardTo.length === 1 ? "becomes" : "become"}` : "The later weeks become"} ${week.label}, cardio included. Sessions with logged sets stay as they are.`}
            confirm="Apply"
            startDate={program.startDate}
            lbs={lbs}
            load={async () => {
              // Every later week, read after what is waiting is saved: the list then names the weeks that change, a
              // change saved just now included, and the apply reaches those (onConfirm).
              const from = weekNo(viewIdx);
              const targets = later.map((w) => weekNo(w.index));
              await settle(Object.keys(pendingRef.current).map(Number));
              return previewApplyWeekAction(clientId, from, targets);
            }}
            onConfirm={(read) => {
              const from = weekNo(viewIdx);
              const reach = read ? changedWeeks(read, lbs) : forwardTo.map((w) => w.index);
              const targets = reach.map(weekNo);
              const label = week.label;
              const toWords = weeksWords(reach);
              close();
              // Its list said No changes: nothing to apply.
              if (!targets.length) return;
              // A one-time key a week reached (6 Nov), made with the tap.
              const keys = targets.map(() => newOnceKey());
              act(async () => {
                await settle(Object.keys(pendingRef.current).map(Number));
                for (const [i, to] of targets.entries()) await copyProgramWeekAction(fd({ clientId, fromWeek: from, toWeek: to, onceKey: keys[i] }));
              }, `${label} applied to ${toWords}`);
            }}
          />
        )}
        {dlg?.kind === "copyWeek" && (
          <ConfirmDialog
            thing={{ name: week.label, facts: [`${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}`] }}
            title={`Copy Week ${dlg.from} to ${week.label}?`}
            description={`${week.label} becomes a copy of it, cardio included. Sessions ${firstName} has already logged stay as they are.`}
            confirm="Copy"
            tick={laterLabel ? "Also copy it over the weeks after" : null}
            tickSub={laterLabel ? (() => { const w = weeksWords(later.map((x) => x.index)); return w.charAt(0).toUpperCase() + w.slice(1); })() : undefined}
            onConfirm={(also) => {
              const from = weekNo(dlg.from);
              const targets = also ? weeks.filter((w) => w.index >= viewIdx).map((w) => weekNo(w.index)) : [weekNo(viewIdx)];
              const keys = targets.map(() => newOnceKey());
              close();
              act(async () => {
                await settle(Object.keys(pendingRef.current).map(Number));
                for (const [i, to] of targets.entries()) await copyProgramWeekAction(fd({ clientId, fromWeek: from, toWeek: to, onceKey: keys[i] }));
              }, `Week ${dlg.from} copied to ${week.label}${also ? ` and ${laterLabel}` : ""}`);
            }}
          />
        )}

        {/* The swap made the main exercise asks first (5 Dec, Alex), in the confirm anatomy. */}
        {dlg?.kind === "swapMain" && rowById(dlg.rowId)?.swap && (() => {
          const r = rowById(dlg.rowId)!;
          const swapName = r.swap!;
          const kgs = (r.swapInfo?.sets ?? []).map((x) => x.kg).filter((x): x is number => typeof x === "number" && x > 0);
          const top = kgs.length ? Math.max(...kgs) : null;
          const reach = weeks.filter((w) => w.state !== "past").map((w) => w.index);
          const reachWords = reach.length ? (() => { const w = weeksWords(reach); return w.charAt(0).toUpperCase() + w.slice(1); })() : null;
          return (
              <ConfirmDialog
                title={`Make ${swapName} the main exercise?`}
                thing={{ name: `${r.name} → ${swapName}`, facts: [sessionById(dlg.sessionId)?.name, reachWords, top != null ? `${kgOf(top, lbs)} ${unit} from ${firstName}'s last ${swapName}` : null] }}
                description={`${firstName}'s ${swapName} sets count as its history. The weeks already done keep showing ${r.name} with what ${firstName} did instead.`}
                confirm="Switch"
                onConfirm={() => {
                  close();
                  noteSaving(dlg.sessionId);
                  void settle([dlg.sessionId])
                    .then(() => makeSwapMainAction(dlg.rowId))
                    .then((res) => {
                      if (res.ok === false) toast.error("Not switched", { description: res.error });
                      refresh();
                    })
                    .catch(() => toast.error("Not switched", { description: "Check the connection, then try again." }));
                }}
              />
          );
        })()}
        {/* Taking an exercise or a cardio off a session asks first (20 Oct, Alex), in the delete pop-up's style. */}
        {dlg?.kind === "removeRow" && rowById(dlg.rowId) && <RemoveDialog {...removeRowCopy(rowById(dlg.rowId)!)} onRemove={() => takeOff(dlg.sessionId, { row: dlg.rowId })} onClose={close} />}
        {dlg?.kind === "removeCardio" && sessionById(dlg.sessionId)?.cardio.find((c) => c.id === dlg.cardioId) && (
          <RemoveDialog {...removeCardioCopy(sessionById(dlg.sessionId)!.cardio.find((c) => c.id === dlg.cardioId)!)} onRemove={() => takeOff(dlg.sessionId, { cardio: dlg.cardioId })} onClose={close} />
        )}
        {dlg?.kind === "deleteSession" && sessionById(dlg.sessionId) && (
          (() => {
            const gone = sessionById(dlg.sessionId)!;
            return (
              <DeleteSessionDialog
                number={gone.number}
                name={/^Session \d+$/.test(gone.name) ? null : gone.name}
                programme={program.name}
                firstName={firstName}
                exercises={gone.rows.length}
                cardioBlocks={gone.cardio.length}
                loggedSets={gone.setsLogged}
                lastLoggedAt={gone.ended}
                hasUploads={gone.rows.some((r) => !!r.video?.src)}
                sessionsAfter={sessions.filter((x) => x.number > gone.number).map((x) => x.number)}
                // Only the later weeks that have this session, unlogged (20 Oct, Alex); none, and there is no tick.
                laterLabel={weeksWords(gone.laterWeeks ?? [])}
                onDelete={async (alsoLater) => {
                  const more = await removeSessionAction(fd({ programDayId: gone.id, alsoLater: alsoLater ? 1 : null }));
                  close();
                  refresh();
                  toast.success(`${gone.name} deleted${more ? ` here and from ${more} later ${more === 1 ? "week" : "weeks"}` : ""}`);
                }}
                onClose={close}
              />
            );
          })()
        )}

        {dlg?.kind === "removeWeek" && (
          <ConfirmDialog
            thing={{ name: week.label, facts: [`${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}`] }}
            title={`Remove ${week.label}?`}
            description={`Its sessions are deleted with it, and the weeks after it move up one. This can’t be undone.`}
            confirm="Remove"
            danger
            onConfirm={() => {
              const idx = viewIdx;
              const label = week.label;
              close();
              startTransition(async () => {
                await removeProgramWeekAction(fd({ clientId, programId: program.id, week: idx }));
                savedToast(`${label} removed`);
                router.push(`/clients/${clientId}/training?program=${program.id}&week=${Math.max(1, idx - 1)}`, { scroll: false });
              });
            }}
          />
        )}

        {dlg?.kind === "deletePhase" && program.phaseId != null && (
          (() => {
            // The phase is its programme (20 Oct, Alex): both go. Sessions the client trained go too, so that needs a tick.
            const logged = weeks.reduce((t, w) => t + w.trained.filter(Boolean).length + w.missed.filter(Boolean).length, 0);
            return (
              <DeletePhaseDialog
                name={program.name}
                facts={programFacts}
                logged={logged}
                firstName={firstName}
                onDelete={() => {
                  const id = program.phaseId!;
                  close();
                  startTransition(async () => {
                    await deletePhaseAction(id);
                    savedToast(`${program.name} deleted`);
                    router.push(`/clients/${clientId}/training`, { scroll: false });
                  });
                }}
                onClose={close}
              />
            );
          })()
        )}

        {/* Scheduling is not editing dates (20 Oct, Alex): the week it starts and the time it goes live; the length stays as built. */}
        {dlg?.kind === "deploy" && program.status === "draft" && !startHasCome && (
          <ScheduleDialog
            name={program.name}
            weeks={weeks.length}
            start={program.startDate}
            today={program.planCtx.today}
            others={program.planCtx.phases.filter((p) => p.track === "training" && p.id !== program.phaseId && !p.draft && p.program?.status !== "draft").map((p) => ({ name: p.name, from: p.start_week, to: addDays(p.end_week, 6) }))}
            onClose={close}
            onSchedule={(v) => {
              close();
              act(async () => {
                if (program.phaseId) await updateClientPhaseAction(fd({ id: program.phaseId, track: "training", name: program.name, start: v.start, end: v.end }));
                await scheduleProgramDeployAction(fd({ programId: program.id, date: v.start, time: v.time }));
              }, `${program.name} goes live ${fmtDate(v.start)} at ${v.time}`);
            }}
          />
        )}
        {dlg?.kind === "deploy" && !(program.status === "draft" && !startHasCome) && (
          <ConfirmDialog
            thing={{ name: program.name, facts: programFacts }}
            title={program.status === "scheduled" ? `Make “${program.name}” live now?` : startHasCome ? `Make “${program.name}” live?` : `Schedule “${program.name}”?`}
            description={
              program.status === "scheduled"
                ? `${firstName} gets it this week instead of ${program.startDate ? `on ${fmtDate(program.startDate)}` : "on its start"}.`
                : startHasCome
                  ? `${firstName} gets it this week.`
                  : `${firstName} gets it on ${program.startDate ? fmtDate(program.startDate) : "its start date"}.`
            }
            confirm={program.status === "scheduled" || startHasCome ? "Make it live" : "Schedule it"}
            onConfirm={() => {
              const now = program.status === "scheduled" || startHasCome;
              close();
              act(() => (now ? deployProgramAction(fd({ programId: program.id })) : scheduleProgramDeployAction(fd({ programId: program.id, date: program.startDate, time: "09:00" }))), now ? `${program.name} is live` : `${program.name} scheduled`);
            }}
          />
        )}

        {/* A draft that starts later, out this week instead of on its start (20 Oct, Alex). */}
        {dlg?.kind === "liveNow" && program.status === "draft" && (
          <ConfirmDialog
            thing={{ name: program.name, facts: programFacts }}
            title={`Make “${program.name}” live now?`}
            description={`${firstName} gets it this week instead of ${program.startDate ? `on ${fmtDate(program.startDate)}` : "on its start"}.`}
            confirm="Make it live"
            onConfirm={() => {
              close();
              act(() => deployProgramAction(fd({ programId: program.id })), `${program.name} is live`);
            }}
          />
        )}

        {dlg?.kind === "backToDraft" && (
          <ConfirmDialog
            thing={{ name: program.name, facts: programFacts }}
            title={`Move “${program.name}” back to draft?`}
            description={`It becomes a draft again, and ${firstName} won’t get it${program.startDate ? ` on ${fmtDate(program.startDate)}` : ""}.`}
            confirm="Back to draft"
            onConfirm={() => {
              close();
              act(() => cancelProgramScheduleAction(fd({ programId: program.id })), `${program.name} is a draft again`);
            }}
          />
        )}

        {dlg?.kind === "dates" && (
          <PhaseDatesDialog
            track="training"
            title="Dates"
            name={program.name}
            weeks={weeks.length}
            start={program.startDate}
            end={program.endDate}
            firstName={firstName}
            what="the programme"
            confirm="Save dates"
            onConfirm={(v) => {
              close();
              act(async () => {
                if (v.name && v.name !== program.name) await renameProgramAction(fd({ programId: program.id, name: v.name }));
                // A new end (typed, or + 1 week) is a new length: the programme gains or loses weeks.
                if (program.phaseId) await updateClientPhaseAction(fd({ id: program.phaseId, track: "training", name: v.name || program.name, start: v.start, end: v.end, adjustProgram: v.weeks !== weeks.length ? "1" : null }));
              }, `${v.name || program.name}: ${fmtDate(v.start)} – ${fmtDate(v.end)}`);
            }}
          />
        )}

        {dlg?.kind === "gyms" && (
          <ClientGymsDialog
            firstName={firstName}
            // The gyms trained at once too (6 Nov, Alex), and the one a session's face was clicked on lit.
            gyms={program.allGyms ?? gyms}
            focus={dlg.focus ?? null}
            today={today}
            onAdd={async (nm) => {
              const made = await addGymAction(clientId, nm, newOnceKey());
              refresh();
              return made ? { id: made.id, name: made.name, home: gyms.length === 0, color: "#1d3466", rgb: "29,52,102", sessions8w: 0, lastSessionAt: null } : null;
            }}
            onHome={async (id) => {
              await setHomeGymAction(id);
              refresh();
            }}
            onRemove={async (id) => {
              await removeGymAction(id);
              refresh();
            }}
            onClose={close}
          />
        )}

        {/* The Plan tab's New phase dialog, here too (10 Oct): a training phase with its programme, new or one waiting. */}
        {dlg?.kind === "newProgram" && (
          <PhaseDialog
            clientId={clientId}
            firstName={firstName}
            today={program.planCtx.today}
            thisWeek={program.planCtx.thisWeek}
            phase={null}
            track="training"
            lockTrack
            others={program.planCtx.phases}
            programs={program.planCtx.programs}
            onSave={(v) => {
              const f = planPhaseForm({ clientId, ...v });
              f.set("onceKey", newOnceKey());
              close();
              startTransition(async () => {
                const made = await addClientPhaseAction(f);
                savedToast(`${v.name} drafted: ${v.programId ? "on its programme" : "a new programme"}`);
                if (made?.programId) router.push(`/clients/${clientId}/training?program=${made.programId}&week=1`, { scroll: false });
                else refresh();
              });
            }}
            onSend={() => {}}
          />
        )}

        {dlg?.kind === "note" && program.note && (
          <NoteDialog
            firstName={firstName}
            note={program.note}
            onSeen={() => {
              close();
            }}
          />
        )}
      </Dialog>

    </div>
  );
}

// ---- Another week, in place (27 Nov) ------------------------------------------
// Alex, from a demo for a coach: "switching from week to week in the training section was a bit slow, glitched a bit".
// A week card used to read the whole page again, every tab, and nothing moved until it was all in. Now a week is its own
// small read (/api/admin/training-week), read ahead on a rest on its card and for the weeks either side once the page is
// calm, and swapped in at once; the address follows by the browser's own replaceState, which Next takes as its own URL,
// so the next page read (any save's) asks the server for this same week. Every page read that brings something new, and
// every save's, lets go of what was read ahead: whatever was saved may have changed another week too.

/** How another week of the programme comes on screen in place: the ring at once, the week from what is read ahead. */
type WeekNav = {
  /** A week asked for whose read is still on its way: the ring is on it already, the week on screen until it lands. */
  going: number | null;
  show: (index: number, o: { dirty: boolean; leaving: TrainingWeek | null; hash?: string; pin: () => void }) => void;
  warm: (index: number) => void;
  /** A read of the page again is on its way: what was read ahead goes. */
  forget: () => void;
};

/** How long a week read ahead swaps in as it is; older, it is read again first. */
const WEEK_FRESH_MS = 30_000;
/** The week the address asks for, as the browser has it now. */
const addressWeek = () => Number(new URL(window.location.href).searchParams.get("week")) || null;

export default function TrainingDraft(props: TrainingProps) {
  const served = props.program;
  const { clientId } = props;
  const router = useRouter();
  // The week on screen when it isn't the server's page: one swapped in, kept on screen (faded) while the next one's read
  // is on its way, so the screen never falls back to an older week in between. `base` is the page it was swapped in over:
  // over that page it always wins (it is newer, or the server's own week read again), and once a newer page comes with
  // that same week, the page wins.
  const [shown, setShown] = useState<{ week: TrainingWeek; at: number; base: DraftProgram } | null>(null);
  const [going, setGoing] = useState<number | null>(null);
  const over = shown && shown.week.programId === served.id && (shown.base === served || shown.week.weekIdx !== served.weekIdx) ? shown : null;
  const program = useMemo<DraftProgram>(
    () => (over ? { ...served, weekIdx: over.week.weekIdx, sessions: over.week.sessions, copySessions: over.week.copySessions, rogueSessions: over.week.rogueSessions, apply: over.week.apply, copyIn: over.week.copyIn } : served),
    [served, over]
  );
  const goingNow = going != null && program.weekIdx !== going ? going : null;

  const cache = useRef(new Map<number, { week: TrainingWeek; at: number }>());
  const reading = useRef(new Map<number, Promise<TrainingWeek | null>>());
  const gen = useRef(0);
  const wantedRef = useRef<number | null>(null);
  const servedRef = useRef(served);
  const onScreen = useRef<{ program: DraftProgram; at: number }>({ program, at: 0 });
  // When the server's page came: the week it holds is as fresh as that, for coming back to it.
  const servedAt = useRef(0);
  // The page read again because a week's own read failed: whatever week it brings is where the screen goes.
  const fellBack = useRef(false);
  // A new page read: what was read ahead goes, and the server's week is shown again once it is the one asked for.
  const seenServed = useRef(served);
  useLayoutEffect(() => {
    if (!servedAt.current) servedAt.current = nowMs();
    servedRef.current = served;
    onScreen.current = { program, at: over ? over.at : servedAt.current };
    if (seenServed.current === served) return;
    seenServed.current = served;
    servedAt.current = nowMs();
    onScreen.current = { program, at: over ? over.at : servedAt.current };
    gen.current += 1;
    cache.current.clear();
    reading.current.clear();
    const here = addressWeek();
    // The week asked for: done once the page holds it, the address has moved on (a link, + Week), or the page was read
    // again in its place and brought another (the week gone meanwhile; the address then says the week on screen).
    const w = wantedRef.current;
    if (w != null && (served.weekIdx === w || here !== w || fellBack.current)) {
      if (fellBack.current && served.weekIdx !== w && here === w) {
        const url = new URL(window.location.href);
        url.searchParams.set("week", String(served.weekIdx));
        window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
      }
      fellBack.current = false;
      wantedRef.current = null;
      setGoing(null);
      setShown(null);
      return;
    }
    // A week swapped in goes once the page has that week itself (newer), another programme, or the address moved on.
    if (shown && (shown.week.programId !== served.id || served.weekIdx === shown.week.weekIdx || (here != null && here !== shown.week.weekIdx && w == null))) setShown(null);
  }, [served, program, over, shown]);

  // Made once: they read what changes through the refs above.
  const [fns] = useState<Omit<WeekNav, "going">>(() => {
    // When the page was last asked to read itself again (the screen's refresh).
    let refreshedAt = 0;
    const forget = () => {
      refreshedAt = nowMs();
      gen.current += 1;
      cache.current.clear();
      reading.current.clear();
    };
    /** A week's read, one at a time a week; kept only while nothing was saved meanwhile. */
    const fetchWeek = (n: number) => {
      const had = reading.current.get(n);
      if (had) return had;
      const p = servedRef.current;
      const g = gen.current;
      const read: Promise<TrainingWeek | null> = fetch(`/api/admin/training-week?client=${clientId}&program=${p.id}&week=${n}`, { cache: "no-store", credentials: "same-origin" })
        .then((r) => (r.ok ? (r.json() as Promise<TrainingWeek>) : null))
        .then((w) => {
          const ok = !!w && w.programId === p.id && w.weekIdx === n;
          if (ok && g === gen.current) cache.current.set(n, { week: w!, at: nowMs() });
          return ok ? w : null;
        })
        .catch(() => null)
        .finally(() => {
          if (reading.current.get(n) === read) reading.current.delete(n);
        });
      reading.current.set(n, read);
      return read;
    };
    const warm = (n: number) => {
      const p = servedRef.current;
      if (!Number.isInteger(n) || n < 1 || n > p.weeks.length || n === onScreen.current.program.weekIdx) return;
      const c = cache.current.get(n);
      if (c && nowMs() - c.at < WEEK_FRESH_MS) return;
      void fetchWeek(n);
    };
    const show: WeekNav["show"] = (n, o) => {
      const p = servedRef.current;
      if (!Number.isInteger(n) || n < 1 || n > p.weeks.length) return;
      // The week being left, as last read, for coming back to it at once.
      if (o.leaving && !o.dirty) cache.current.set(o.leaving.weekIdx, { week: o.leaving, at: onScreen.current.at });
      wantedRef.current = n;
      fellBack.current = false;
      const url = new URL(window.location.href);
      url.searchParams.set("program", String(p.id));
      url.searchParams.set("week", String(n));
      url.hash = o.hash ?? "";
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
      // A page read still on its way when the address moves is dropped by Next: one just sent is sent again, for this week.
      // With something being saved, its own read comes after the save.
      if (!o.dirty && nowMs() - refreshedAt < 4000) router.refresh();
      // Back to the week the server's page holds, while that page is fresh: the page itself, at once.
      if (n === p.weekIdx && nowMs() - servedAt.current < WEEK_FRESH_MS) {
        o.pin();
        setShown(null);
        setGoing(null);
        return;
      }
      // Read ahead and fresh, and newer than the page when it is the page's own week: at once.
      const c = cache.current.get(n);
      if (c && nowMs() - c.at < WEEK_FRESH_MS && (n !== p.weekIdx || c.at > servedAt.current)) {
        o.pin();
        setShown({ ...c, base: p });
        setGoing(null);
        return;
      }
      // Else the ring moves at once and the week on screen stays, faded, until the read lands.
      setGoing(n);
      const attempt = async (tries: number) => {
        const g = gen.current;
        const w = await fetchWeek(n);
        if (wantedRef.current !== n) return;
        // Something was saved while it was read: read it again, once.
        if (w && g !== gen.current && tries > 0) return attempt(tries - 1);
        if (!w || g !== gen.current) {
          // The old way: the page read again, for the week the address now asks; whatever week it brings, the screen goes.
          fellBack.current = true;
          router.refresh();
          return;
        }
        o.pin();
        setShown({ week: w, at: nowMs(), base: servedRef.current });
        setGoing(null);
      };
      void attempt(1);
    };
    return { show, warm, forget };
  });
  const weekNav = useMemo<WeekNav>(() => ({ ...fns, going: goingNow }), [fns, goingNow]);
  return <TrainingScreen {...props} program={program} nav={weekNav} />;
}

// ---- Small parts -------------------------------------------------------------

/** The word on a session's state pill, for sizing its column: "" when it has none. */

export const stateLabel = (s: string) => (s === "live" ? "Live" : s === "past" ? "Past" : s === "scheduled" ? "Scheduled" : "Draft");
/** A date in words is day/month (20 Oct, Alex: "starts 9/11", not "9 Nov"); a year only when it isn't this one. Training, Nutrition and Lifestyle headers share it. */
export const fmtDate = (iso: string) => dayMonth(iso.slice(0, 10));

/** The session's name, typed into in place; Enter or blur keeps it, Esc puts it back. */
function SessionName({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  if (!editing)
    return (
      <button
        type="button"
        className="rd-session-name"
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
        title="Rename"
      >
        {value}
      </button>
    );
  return (
    <input
      className="rd-session-name-box"
      value={draft}
      autoFocus
      maxLength={40}
      // As wide as the name, so what follows it doesn't move while it is typed (20 Oct, Alex).
      size={Math.max(draft.length, 6)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        setEditing(false);
        if (draft.trim() && draft.trim() !== value) onChange(draft.trim());
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setDraft(value);
          setEditing(false);
        }
      }}
      aria-label="Session name"
    />
  );
}

/** Deleting a phase and its programme: what goes, and a tick when the client's logged sessions go with it. */
export function DeletePhaseDialog({ name, facts, logged, firstName, onDelete, onClose }: { name: string; /** Its weeks and dates, grey under its name (22 Nov, C). */ facts?: React.ReactNode[]; logged: number; firstName: string; onDelete: () => void; onClose: () => void }) {
  const [agreed, setAgreed] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <DialogContent
      className="dlh"
      role="alertdialog"
      onOpenAutoFocus={(ev) => {
        ev.preventDefault();
        setTimeout(() => cancel.current?.focus(), 60);
      }}
    >
      <div className="dlh-head">
        <PopupTitle>Delete the phase &ldquo;{name}&rdquo;?</PopupTitle>
        <button type="button" className="dlh-x" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <ConfirmThing name={name} facts={facts} />
      {/* What goes with it, and that it is for good (11 Nov, Alex: A of docs/boards/popup-anatomy-mockup.html). */}
      <ConfirmText>Everything planned in it is deleted with it. This can&rsquo;t be undone.</ConfirmText>
      {/* A gate: Delete wakes once it is ticked. */}
      {logged > 0 && <ConfirmChoice checked={agreed} onChange={setAgreed} title={`I understand ${firstName}’s logged sessions are deleted`} />}
      <div className="dlh-foot">
        <button ref={cancel} type="button" className="dlh-cancel" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="dlh-danger" disabled={logged > 0 && !agreed} onClick={onDelete}>
          Delete
        </button>
      </div>
    </DialogContent>
  );
}

/** Taking a row off a session, as every confirm (ConfirmParts.tsx): the title, a sentence only when the client's logged
 *  sets go with it, Cancel and the red Remove. Cancel holds the focus. */
function RemoveDialog({ title, thing, text, onRemove, onClose }: { title: string; thing?: ConfirmThingProps; text: string | null; onRemove: () => void; onClose: () => void }) {
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <DialogContent
      className="dlh"
      role="alertdialog"
      {...(text && !thing ? {} : { "aria-describedby": undefined })}
      onOpenAutoFocus={(ev) => {
        ev.preventDefault();
        setTimeout(() => cancel.current?.focus(), 60);
      }}
    >
      <div className="dlh-head">
        <PopupTitle>{title}</PopupTitle>
        <button type="button" className="dlh-x" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      {thing ? <ConfirmThing {...thing} lose={text} /> : text && <ConfirmText>{text}</ConfirmText>}
      <div className="dlh-foot">
        <button ref={cancel} type="button" className="dlh-cancel" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="dlh-danger" onClick={onRemove}>
          Remove
        </button>
      </div>
    </DialogContent>
  );
}

/** A figure or a note on a done week (23 Oct, Alex): the words where the field was, as they read filled in; no line,
 *  no caret, nothing to type. A dash where there is none. Cut at its column, the whole of it in the tooltip. */
function Fixed({ value, sm }: { value: string; sm?: boolean }) {
  const v = value.trim();
  return (
    <span className={`rd-cell-box rd-cell-ro${sm ? " sm" : ""}${v ? "" : " none"}`} title={v.length > 12 ? v : undefined}>
      {v || "—"}
    </span>
  );
}

/** One editable cell: reads as a figure, types like a box. fixed: a done week's, read only. */
/** An empty cell's one mark (2 Dec, Alex: "there should never be a placeholder"; C of docs/boards/empty-cells-mockup.html):
    a faint dash, never a sample such as `kg` or `8-10`, so it reads as nothing the client will see. */
const EMPTY = "—";

function Cell({ value, onChange, label, width, fixed }: { value: string; onChange: (v: string) => void; label: string; width?: "sm"; fixed?: boolean }) {
  return (
    <span className="rd-cell">
      {fixed ? <Fixed value={value} sm={width === "sm"} /> : <input className={`rd-cell-box${width === "sm" ? " sm" : ""}`} value={value} onChange={(e) => onChange(e.target.value)} placeholder={EMPTY} aria-label={label} />}
    </span>
  );
}

/** A weight cell: kept in kg, typed and shown in the unit picked. Keyed by
 *  unit where it is used, so a flip re-reads the figure. */
function WeightCell({ kg, lbs, label, onChange, fixed, raised, missed }: { kg: number | null; lbs: boolean; label?: string; onChange: (kg: number | null) => void; /** A done week's: the figure read, in the unit picked. */ fixed?: boolean; /** The weight rule raised it (24 Nov, Alex): the arrow's words, else none. */ raised?: string | null; /** Not reached in 3 sessions (24 Nov, Alex): its words, else none. It wins over the arrow. */ missed?: string | null }) {
  const show = (v: number | null) => (v == null ? "" : String(half(lbs ? v * LB : v)));
  const [text, setText] = useState(show(kg));
  // A new saved figure (a page read after a save) shows, unless the box is being typed in.
  const [seenKg, setSeenKg] = useState(kg);
  const [focused, setFocused] = useState(false);
  if (kg !== seenKg && !focused) {
    setSeenKg(kg);
    setText(show(kg));
  }
  // A raised weight wears a green arrow up right after its figure, in the cell's own room (24 Nov, Alex:
  // docs/boards/target-rule-mockup.html), so no other cell moves. The wrapper is always there (no box of its own
  // without the arrow), so the arrow going as the coach types never remounts the field under the caret.
  // A figure not reached in 3 sessions (24 Nov, Alex: B of the board) is rust at 600 with the shared 6px dot right after
  // it, in the same room; it wins over the arrow. Its words on hover, over the figure as over the dot.
  const on = !!(raised || missed);
  const fig = (box: React.ReactNode, editable = false) => (
    <span className={`rd-kgfig${on ? " on" : ""}${on && editable ? " box" : ""}${missed ? " miss" : ""}`} title={missed ?? undefined}>
      {box}
      {missed ? (
        <i className="rd-due" role="img" aria-label={missed} />
      ) : raised && (
        <span className="rd-raised" title={raised} role="img" aria-label={raised}>
          <RaisedIcon />
        </span>
      )}
    </span>
  );
  if (fixed)
    return (
      <span className="rd-cell">
        {label && <small>{label}</small>}
        {fig(<Fixed value={show(kg)} />)}
      </span>
    );
  return (
    <span className="rd-cell">
      {label && <small>{label}</small>}
      {fig(
        <input
          className="rd-cell-box"
          // While a mark is on, the field is as wide as its figure (24 Nov), so the mark sits right after the text as on a
          // done week's figure, not at the cell's edge: the digits are tabular, one ch each; the box's own left room and
          // edges (13px: 9px in, 3px out, the 1px edge) on top. The cell's track is the column's, so nothing else moves.
          style={on ? { width: `calc(${Math.max(text.length, 2)}ch + 13px)` } : undefined}
          value={text}
          placeholder={EMPTY}
          aria-label={label ? `Weight at ${label}` : "Weight"}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            setText(e.target.value);
            const n = parseFloat(e.target.value.replace(",", "."));
            onChange(Number.isFinite(n) ? Math.round((lbs ? n / LB : n) * 10000) / 10000 : null);
          }}
        />,
        true,
      )}
    </span>
  );
}

/** A weight the rule raised (24 Nov, Alex): an arrow up, on the 12 grid at 1.6. */
function RaisedIcon() {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 10V2.5" />
      <path d="M2.8 5.6 6 2.4l3.2 3.2" />
    </svg>
  );
}

// Shared by the two add rows: the click that opened the row must not also
// close it, so the outside-click listener goes on after that click, once.
export function useClickAway(wrap: React.RefObject<HTMLDivElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  // On click, not mousedown: closing on the press collapsed the row before
  // the release, so a button further down (Apply, say) slid out from under
  // the pointer and the click was lost. Now the button gets its click first.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const t = e.target as Element | null;
      // A menu the row opened (a Picker, a dropdown) floats outside the row
      // in a layer of its own; a click in it is not a click away.
      if (t && typeof t.closest === "function" && t.closest("[data-slot='dropdown-menu-content'], [data-radix-popper-content-wrapper], .pb-menu")) return;
      // A button the click itself took off the page (a group opening, the
      // list turning into the create form) is no longer inside anything, so
      // it looked like a click away and shut the row: it was a click in it.
      if (t && !t.isConnected) return;
      if (!wrap.current?.contains(e.target as Node)) close.current();
    };
    const t = setTimeout(() => document.addEventListener("click", onClick), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener("click", onClick);
    };
  }, [wrap]);
}

/** The add-exercise row: one search bar. Type for matches; the chevron opens
 *  the groups, a group its exercises. A pick becomes a row and the bar stays
 *  for the next one. Esc, the ×, or a click away closes it. */
function AddExerciseRow({ library, onPick, onClose }: { library: Library; onPick: (name: string, exerciseId: number) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [browse, setBrowse] = useState(false);
  const [group, setGroup] = useState<string | null>(null);
  const [cursor, setCursor] = useState(0);
  const [creating, setCreating] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  useClickAway(wrap, onClose);
  useEffect(() => {
    box.current?.focus();
  }, []);
  const needle = q.trim().toLowerCase();
  // What the list shows: matches while typing; else the picked group's
  // exercises; else, with the chevron open, the groups.
  const matches = needle ? library.flatMap((g) => g.exercises.filter((e) => e.name.toLowerCase().includes(needle)).map((e) => ({ id: e.id, name: e.name, group: g.label }))) : [];
  const inGroup = !needle && group ? (library.find((g) => g.slug === group)?.exercises ?? []).map((e) => ({ id: e.id, name: e.name, group: "" })) : [];
  const list = needle ? matches : inGroup;
  const showGroups = !needle && browse && !group;
  const idOf = (name: string) => library.flatMap((g) => g.exercises).find((e) => e.name.toLowerCase() === name.toLowerCase())?.id ?? null;
  const pick = (name: string, id: number | null = idOf(name)) => {
    if (id == null) {
      setCreating(true);
      return;
    }
    onPick(name, id);
    setQ("");
    setCursor(0);
    setGroup(null);
    setBrowse(false);
    box.current?.focus();
  };
  // The list floats over the page under the bar (20 Oct, Alex): it no longer
  // stretches the session, six rows show and the rest scroll, and Create
  // stays pinned at its foot. In a layer of its own, so the session's
  // sideways-scrolling table can't clip it.
  // Creating one floats in the same panel (21 Oct, Alex): the session never stretches for it either.
  const open = creating || showGroups || (!!group && !needle) || !!needle;
  const pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    pop.current?.querySelector(".rd-addrow-item.on")?.scrollIntoView({ block: "nearest" });
  }, [cursor, open]);
  return (
    <div ref={wrap} className="rd-addrow">
      <Popover open={open} onOpenChange={() => {}}>
        <PopoverAnchor asChild>
          <div className={`rd-addrow-bar${open ? " open" : ""}`}>
            <input
              ref={box}
              className="rd-addrow-search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setCursor(0);
                setGroup(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  if (group) setGroup(null);
                  else if (browse) setBrowse(false);
                  else onClose();
                }
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  if (!needle && !browse) setBrowse(true);
                  setCursor((c) => Math.min(c + 1, Math.max(0, list.length - 1)));
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setCursor((c) => Math.max(c - 1, 0));
                }
                if (e.key === "Enter") {
                  if (list[cursor]) pick(list[cursor].name);
                  else if (needle) pick(q.trim());
                }
              }}
              placeholder={group ? `${library.find((g) => g.slug === group)?.label ?? ""} · type to narrow` : "Search exercises"}
              aria-label="Search exercises"
            />
            <button
              type="button"
              className={`rd-addrow-chev${browse ? " open" : ""}`}
              onClick={() => {
                setBrowse((o) => !o);
                setGroup(null);
                box.current?.focus();
              }}
              aria-label={browse ? "Hide groups" : "Browse by group"}
              aria-expanded={browse}
            >
              <ChevronDownIcon />
            </button>
            <button type="button" className="rd-addrow-x" onClick={onClose} aria-label="Close">
              ×
            </button>
          </div>
        </PopoverAnchor>
        <PopoverContent
          ref={pop}
          className="rd-addpop"
          align="start"
          sideOffset={6}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => e.preventDefault()}
          // The bar is outside the panel; a click in it is not a click away.
          onInteractOutside={(e) => {
            if (wrap.current?.contains(e.target as Node)) e.preventDefault();
          }}
        >
          {creating && (
            <CreateExercise
              library={library}
              initial={q.trim()}
              onCreate={async (name, group) => {
                setCreating(false);
                const f = new FormData();
                f.set("name", name);
                f.set("muscleGroup", group);
                f.set("onceKey", newOnceKey());
                const made = await addExerciseToLibraryAction(f);
                if (made) pick(made.name, made.id);
              }}
              onCancel={() => {
                setCreating(false);
                box.current?.focus();
              }}
            />
          )}
          {!creating && showGroups && (
            <>
              <div className="rd-addpop-scroll" role="listbox" aria-label="Groups">
                {library.map((g) => (
                  <button key={g.slug} type="button" role="option" aria-selected={false} className="rd-addrow-item" onClick={() => setGroup(g.slug)}>
                    {g.label}
                    <small>{g.exercises.length}</small>
                  </button>
                ))}
              </div>
              <button type="button" className="rd-addrow-item create" onClick={() => setCreating(true)}>
                <PlusIcon /> Create your own exercise
              </button>
            </>
          )}
          {!creating && group && !needle && (
            <>
              <button type="button" className="rd-addrow-back" onClick={() => setGroup(null)}>
                ‹ All groups
              </button>
              <div className="rd-addpop-scroll" role="listbox" aria-label={library.find((g) => g.slug === group)?.label}>
                {list.map((m, i) => (
                  <button key={m.id} type="button" role="option" aria-selected={i === cursor} className={`rd-addrow-item${i === cursor ? " on" : ""}`} onMouseEnter={() => setCursor(i)} onClick={() => pick(m.name)}>
                    {m.name}
                  </button>
                ))}
              </div>
            </>
          )}
          {!creating && needle && (
            <>
              {list.length > 0 && (
                <div className="rd-addpop-scroll" role="listbox" aria-label="Exercises">
                  {list.map((m, i) => (
                    <button key={m.id} type="button" role="option" aria-selected={i === cursor} className={`rd-addrow-item${i === cursor ? " on" : ""}`} onMouseEnter={() => setCursor(i)} onClick={() => pick(m.name)}>
                      {m.name}
                      {m.group && <small>{m.group}</small>}
                    </button>
                  ))}
                </div>
              )}
              <button type="button" className={`rd-addrow-item create${list.length === 0 ? " on solo" : ""}`} onClick={() => setCreating(true)}>
                <PlusIcon /> Create &ldquo;{q.trim()}&rdquo; as your own exercise
              </button>
            </>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** Creating an exercise of your own, in the search's floating panel (21 Oct, Alex: it stretched the session):
 *  a name and its group on clean lines, Cancel and Add. It goes to the library (yours) and onto the session. */
function CreateExercise({ library, initial, onCreate, onCancel }: { library: Library; initial: string; onCreate: (name: string, group: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(initial);
  const [group, setGroup] = useState(library[0]?.slug ?? "other");
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, []);
  const ok = name.trim().length > 0;
  return (
    <div className="rd-addpop-create" onKeyDown={(e) => (e.key === "Escape" ? onCancel() : e.key === "Enter" && ok ? onCreate(name.trim(), group) : null)}>
      <span className="rd-addpop-label">New exercise</span>
      <div className="rd-addpop-row">
        <input ref={first} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" maxLength={60} aria-label="Exercise name" />
        <Picker value={group} onChange={setGroup} label="Muscle group" options={library.map((g) => ({ value: g.slug, label: g.label, hint: `${g.exercises.length}` }))} />
      </div>
      <div className="rd-addpop-foot">
        <button type="button" className="rd-addpop-cancel" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="rd-addpop-go" disabled={!ok} onClick={() => onCreate(name.trim(), group)}>
          Add
        </button>
      </div>
    </div>
  );
}

/** Editing an exercise row: replace the exercise from the library (search, or
 *  the chevron to browse group by group, or create your own).
 *  "Replace", not "swap": a swap is the client doing something else for a session. */
function EditExerciseDialog({ row, current, library, onSave }: { row: DraftRow; current: Edits; library: Library; onSave: (v: { name?: string }) => void }) {
  const [name, setName] = useState(current.name ?? row.name);
  const [replacing, setReplacing] = useState(true);
  // The .dlh card (22 Oct, Alex: it was the old pop-up): the title, the exercise on its line with Replace in words, the
  // search under it while replacing, Cancel and the ink Save; nothing explained.
  return (
    <DialogContent className="dlh dlh-wide">
      <div className="dlh-head">
        <PopupTitle>Edit {row.name}</PopupTitle>
        <DialogClose className="dlh-x" aria-label="Close">
          ✕
        </DialogClose>
      </div>
      <DialogDescription className="sr-only">
        Replace {row.name} in the programme{row.logged.length ? "; what the client logged stays" : ""}
      </DialogDescription>
      <div className="dlh-field">
        <span className="dlh-label">Exercise</span>
        <div className="dlh-valrow">
          <span className="dlh-value">{name}</span>
          {!replacing && (
            <button type="button" className="dlh-act" onClick={() => setReplacing(true)}>
              Replace
            </button>
          )}
        </div>
      </div>
      {replacing && (
        <div className="dlh-field">
          <span className="dlh-label">Replace with</span>
          <AddExerciseRow library={library} onPick={(n) => setName(n)} onClose={() => setReplacing(false)} />
        </div>
      )}
      <div className="dlh-foot">
        <DialogClose className="dlh-cancel">Cancel</DialogClose>
        <button type="button" className="dlh-go" onClick={() => onSave(name !== row.name ? { name } : {})}>
          Save
        </button>
      </div>
    </DialogContent>
  );
}

/** What the client can do instead when the machine is taken: exercises from
 *  the library (the add-exercise search), each with an optional note. Saved
 *  on this session for the rest of the programme. */
/**
 * What the client answered on ending each workout, one row a workout, newest
 * first, laid out like the Measurements check-in log: the day, the session,
 * the answers in a line, the time it took; open a row for the answers as
 * tiles and the client's note, and a link to that session in its week.
 */
/** Alternatives for a cardio: names (cardio is typed, not picked from the library), each with an optional note. */
function CardioAlternativesDialog({ cardio, firstName, onSave }: { cardio: DraftCardio; firstName: string; onSave: (list: { name: string; note: string }[]) => void }) {
  const [list, setList] = useState(cardio.alternatives ?? []);
  const [draft, setDraft] = useState("");
  const add = () => {
    const name = draft.trim();
    if (name && name.toLowerCase() !== cardio.name.trim().toLowerCase() && !list.some((x) => x.name.toLowerCase() === name.toLowerCase())) setList((l) => [...l, { name, note: "" }]);
    setDraft("");
  };
  // The .dlh card (22 Oct, Alex: it was the old pop-up): the title, the alternatives a row each with their note on a clean
  // line, a line for the next one, Cancel and the ink Save; nothing explained.
  return (
    <DialogContent className="dlh dlh-alts">
      <div className="dlh-head">
        <PopupTitle>Alternatives for {cardio.name}</PopupTitle>
        <DialogClose className="dlh-x" aria-label="Close">
          ✕
        </DialogClose>
      </div>
      <DialogDescription className="sr-only">
        What {firstName} can do instead of {cardio.name}, each with a note
      </DialogDescription>
      {list.length > 0 && (
        <ul className="dlh-alt-list">
          {list.map((x, i) => (
            <li key={x.name} className="dlh-alt-row">
              <span className="dlh-alt-name">{x.name}</span>
              <input className="dlh-line" value={x.note} onChange={(e) => setList((l) => l.map((y, j) => (j === i ? { ...y, note: e.target.value } : y)))} placeholder="Note" maxLength={200} aria-label={`Note on ${x.name}`} />
              <button type="button" className="dlh-alt-x" onClick={() => setList((l) => l.filter((_, j) => j !== i))} aria-label={`Remove ${x.name}`} title="Remove">
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length < 8 && (
        <div className="dlh-alt-add">
          <input
            className="dlh-line"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            placeholder={list.length ? "Another alternative" : "An alternative"}
            maxLength={60}
            autoFocus
            aria-label="An alternative"
          />
          {draft.trim() && (
            <button type="button" className="dlh-alt-addbtn" onClick={add}>
              <PlusIcon /> Add
            </button>
          )}
        </div>
      )}
      <div className="dlh-foot">
        <DialogClose className="dlh-cancel">Cancel</DialogClose>
        <button type="button" className="dlh-go" onClick={() => onSave(list)}>
          Save
        </button>
      </div>
    </DialogContent>
  );
}

/** Renaming a cardio row: its figures and note are typed in the row itself (21 Oct, Alex), so this is the name alone, on a clean line. */
function EditCardioDialog({ cardio, onSave }: { cardio: DraftCardio; onSave: (v: CardioEdit) => void }) {
  const [name, setName] = useState(cardio.name);
  const ok = !!name.trim() && name.trim() !== cardio.name;
  return (
    <DialogContent className="dlh">
      <div className="dlh-head">
        <PopupTitle>Rename {cardio.name}</PopupTitle>
        <DialogClose className="dlh-x" aria-label="Close">
          ✕
        </DialogClose>
      </div>
      <DialogDescription className="sr-only">The activity&rsquo;s name on this session</DialogDescription>
      <input className="dlh-line" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Activity" autoFocus onKeyDown={(e) => e.key === "Enter" && ok && onSave({ name: name.trim() })} />
      <div className="dlh-foot">
        <DialogClose className="dlh-cancel">Cancel</DialogClose>
        <button type="button" className="dlh-go" disabled={!ok} onClick={() => onSave({ name: name.trim() })}>
          Save
        </button>
      </div>
    </DialogContent>
  );
}

/** + Cardio: the activity, picked the way an exercise is (19 Oct, Alex): the search bar over the Library's cardio, the
 *  list floating under it; a name not in it is used as typed. The pick becomes a row in the cardio table, where its
 *  figures are typed in place (21 Oct, Alex: no form under it). */
function AddCardioRow({ moves = [], onPick, onClose }: { /** The coach's cardio movements (Library), offered as the activity is typed. */ moves?: CardioMove[]; /** The activity, and the library's default cue for it as the row's note. */ onPick: (name: string, cue: string) => void; onClose: () => void }) {
  const first = useRef<HTMLInputElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  useClickAway(wrap, onClose);
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const needle = q.trim().toLowerCase();
  const list = needle ? moves.filter((m) => m.name.toLowerCase().includes(needle)) : moves;
  useEffect(() => {
    first.current?.focus();
  }, []);
  const choose = (name: string) => {
    const nm = name.trim();
    if (!nm) return;
    const move = moves.find((m) => m.name.toLowerCase() === nm.toLowerCase());
    onPick(move?.name ?? nm, move?.cue ?? "");
  };
  // The list floats over the page under the bar, as the exercise search's does (20 Oct, Alex).
  const showList = list.length > 0 || !!needle;
  const pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    pop.current?.querySelector(".rd-addrow-item.on")?.scrollIntoView({ block: "nearest" });
  }, [cursor]);
  return (
    <div ref={wrap} className="rd-addrow">
      <Popover open={showList} onOpenChange={() => {}}>
        <PopoverAnchor asChild>
          <div className={`rd-addrow-bar${showList ? " open" : ""}`}>
            <input
              ref={first}
              className="rd-addrow-search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setCursor(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") onClose();
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setCursor((i) => Math.min(i + 1, Math.max(0, list.length - 1)));
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setCursor((i) => Math.max(i - 1, 0));
                }
                if (e.key === "Enter") choose(list[cursor]?.name ?? q);
              }}
              placeholder="Search cardio"
              aria-label="Search cardio"
            />
            <button type="button" className="rd-addrow-x" onClick={onClose} aria-label="Close">
              ×
            </button>
          </div>
        </PopoverAnchor>
        <PopoverContent
          ref={pop}
          className="rd-addpop"
          align="start"
          sideOffset={6}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => e.preventDefault()}
          onInteractOutside={(e) => {
            if (wrap.current?.contains(e.target as Node)) e.preventDefault();
          }}
        >
          {list.length > 0 && (
            <div className="rd-addpop-scroll" role="listbox" aria-label="Cardio">
              {list.map((m, i) => (
                <button key={m.name} type="button" role="option" aria-selected={i === cursor} className={`rd-addrow-item${i === cursor ? " on" : ""}`} onMouseEnter={() => setCursor(i)} onClick={() => choose(m.name)}>
                  {m.name}
                </button>
              ))}
            </div>
          )}
          {needle && !moves.some((m) => m.name.toLowerCase() === needle) && (
            <button type="button" className={`rd-addrow-item create${list.length === 0 ? " solo" : ""}`} onClick={() => choose(q)}>
              <PlusIcon /> Use &ldquo;{q.trim()}&rdquo;
            </button>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}


// ---- Dialogs ------------------------------------------------------------------

/** Words typed in a .dlh pop-up (a message, a reply, an ask): no box, a clean line under them that grows with the
 *  words up to 160px, ink while typing (design rules 4). */
function NoteLine({ value, onChange, ...rest }: Omit<React.ComponentProps<"textarea">, "value" | "onChange" | "rows" | "className"> & { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(160, el.scrollHeight + 1)}px`;
  }, [value]);
  return <textarea ref={ref} rows={1} className="dlh-line dlh-grow" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />;
}

function reviewOf(row: DraftRow, video: NonNullable<DraftRow["video"]>, session: DraftSession | null, weekNo: number, firstName: string, weight: (kg: number | null) => string): MediaReview {
  const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0);
  const thread: ThreadItem[] = [];
  // What was said about the exercise in the chat; the review's own copy there is the review below.
  for (const m of row.exerciseChat) {
    if (m.media && m.media.path === video.replySrc) continue;
    const words = m.text || (m.media ? (m.media.type === "image" ? "A photo" : m.media.type === "video" ? "A video" : "A file") : "");
    if (!words) continue;
    thread.push({ id: `c${m.id}`, kind: "text", mine: m.mine, text: words, at: m.at ?? 0 });
  }
  if (video.replySrc) {
    thread.push({ id: `r${video.requestId}`, kind: "review", url: video.replySrc, durationMs: video.replyDurationMs ?? null, annotations: video.replyAnnotations ?? null, message: video.reply, at: ms(video.repliedAt) });
  } else if (video.reply && !row.exerciseChat.some((m) => m.mine && m.text === video.reply)) {
    // A written reply from before the chat carried them.
    thread.push({ id: `n${video.requestId}`, kind: "text", mine: true, text: video.reply, at: ms(video.repliedAt) });
  }
  return {
    requestId: video.requestId,
    unseen: video.state === "in",
    client: { firstName, name: firstName, avatarPath: null },
    exercise: { name: row.name, session: session?.name ?? "Session", week: weekNo, day: session ? session.number : 1 },
    requested: !video.fromClient,
    media: [{ kind: video.media, url: video.src! }],
    sentAt: video.sentAt ?? null,
    sets: row.logged.map((l) => ({ n: l.set, label: `${weight(l.kg)} × ${l.reps ?? "—"}` })),
    clientMessage: video.clientNote ? { text: video.clientNote, at: video.sentAt ?? null } : null,
    askNote: !video.fromClient && video.note?.trim() ? video.note.trim() : null,
    thread: thread.sort((a, b) => a.at - b.at),
  };
}

function VideoDialog({ row, video, firstName, where, onAsk, onCancel, onReply }: { row: DraftRow; video: DraftRow["video"]; firstName: string; where: string; onAsk: (note: string) => void; onCancel: () => void; onReply: (reply: string) => void }) {
  const [note, setNote] = useState("");
  const [reply, setReply] = useState("");
  // Opened with the client's video in it: seen, so it stops being news (9 Oct).
  const seenId = video?.state === "in" && video.src ? video.requestId : null;
  useEffect(() => {
    if (seenId != null) void markVideoSeenAction(seenId);
  }, [seenId]);
  // A photo or video that came in opens the media review instead (12 Oct, MediaReviewModal); this dialog asks for one, waits, or says it is not here yet.
  // The .dlh card (22 Oct, Alex: it was the old pop-up): the title and one fact line (the ask names the exercise alone,
  // design rules 8), the words on clean lines, Cancel or Close in words and one ink pill; nothing explained.
  return (
    <DialogContent className="dlh dlh-video">
      <div className="dlh-head">
        {/* A swap's media names the swap (3 Nov, Alex: "Paula's photo of Hack Squat", not "of the substitute"). */}
        <PopupTitle>{!video ? "Ask for a video" : video.state === "asked" ? "Video asked for" : `${firstName}'s ${video.media}${video.about === "swap" && (row.swap ?? row.swapInfo?.name) ? ` of ${row.swap ?? row.swapInfo?.name}` : ""}`}</PopupTitle>
        <DialogClose className="dlh-x" aria-label="Close">
          ✕
        </DialogClose>
      </div>
      <DialogDescription className="dlh-what">{!video ? row.name : <SepJoin parts={[row.name, where, video.state !== "asked" && video.fromClient && "sent unasked"]} />}</DialogDescription>
      {!video && (
        <>
          <NoteLine value={note} onChange={setNote} placeholder="What you want to see" aria-label="What you want to see" autoFocus />
          <div className="dlh-foot">
            <DialogClose className="dlh-cancel">Cancel</DialogClose>
            <button type="button" className="dlh-go" onClick={() => onAsk(note.trim())}>
              Ask
            </button>
          </div>
        </>
      )}
      {video?.state === "asked" && (
        <>
          <p className="dlh-note">Waiting for {firstName}</p>
          {video.note && <p className="dlh-words">&ldquo;{video.note}&rdquo;</p>}
          <div className="dlh-foot">
            <button type="button" className="dlh-delete dlh-start" onClick={onCancel}>
              Withdraw
            </button>
            <DialogClose className="dlh-cancel">Close</DialogClose>
          </div>
        </>
      )}
      {(video?.state === "in" || video?.state === "replied") && (
        <>
          {/* The video itself (9 Oct): the stub with a fixed "0:42" stood here, and the coach could not watch what the client sent. */}
          {video.src && video.media === "photo" ? (
            <img className="dlh-media" src={video.src} alt={`${firstName}'s photo`} />
          ) : video.src ? (
            <video className="dlh-media" src={video.src} controls playsInline preload="metadata" aria-label={`${firstName}'s video`} />
          ) : (
            <div className="rd-video-stub" role="img" aria-label={`${firstName}'s video`}>
              <PlayIcon />
              <span>{firstName}&rsquo;s video is not here yet</span>
            </div>
          )}
          {video.clientNote && (
            <div className="dlh-field">
              <span className="dlh-label">{firstName}</span>
              <p className="dlh-words">{video.clientNote}</p>
            </div>
          )}
          {/* A written reply on a photo is the photo sent back (16 Nov): a picture, never played. */}
          {video.state === "replied" && video.replySrc &&
            (/\.(jpe?g|png|webp|gif)(\?|$)/i.test(video.replySrc) ? (
              // eslint-disable-next-line @next/next/no-img-element -- the reply's own upload, served by the app
              <img className="dlh-media" src={video.replySrc} alt="Your reply" />
            ) : (
              <video className="dlh-media" src={video.replySrc} controls playsInline preload="metadata" aria-label="Your reply video" />
            ))}
          {video.state === "replied" ? (
            <div className="dlh-field">
              <span className="dlh-label">Your reply</span>
              <p className="dlh-words">{video.reply}</p>
            </div>
          ) : (
            <NoteLine value={reply} onChange={setReply} placeholder="Your reply" aria-label="Your reply" autoFocus />
          )}
          <div className="dlh-foot">
            <DialogClose className="dlh-cancel">{video.state === "in" ? "Cancel" : "Close"}</DialogClose>
            {video.state === "in" && (
              <button type="button" className="dlh-go" disabled={!reply.trim()} onClick={() => onReply(reply.trim())}>
                Send
              </button>
            )}
          </div>
        </>
      )}
    </DialogContent>
  );
}

export function MessageDialog({ firstName, label, onSend }: { firstName: string; label: string; onSend: (text: string) => void }) {
  const [text, setText] = useState("");
  // The .dlh card (22 Oct, Alex: it was the old pop-up): the title, what it is about as the one fact line (its parts
  // parted by the drawn bar, the label itself kept as written), the message on a clean line, Cancel and the ink Send.
  return (
    <DialogContent className="dlh dlh-wide">
      <div className="dlh-head">
        <PopupTitle>Message {firstName}</PopupTitle>
        <DialogClose className="dlh-x" aria-label="Close">
          ✕
        </DialogClose>
      </div>
      <DialogDescription className="dlh-what">
        <SepJoin parts={label.split(" · ")} />
      </DialogDescription>
      <NoteLine value={text} onChange={setText} placeholder="Message" aria-label="Message" autoFocus onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && text.trim() && onSend(text.trim())} />
      <div className="dlh-foot">
        <DialogClose className="dlh-cancel">Cancel</DialogClose>
        <button type="button" className="dlh-go" disabled={!text.trim()} onClick={() => onSend(text.trim())}>
          Send
        </button>
      </div>
    </DialogContent>
  );
}

function CopySessionDialog({ source, others, canAdd, nextNumber, laterLabel, onCopy }: { source: DraftSession; others: DraftSession[]; canAdd: boolean; nextNumber: number; laterLabel: string; onCopy: (to: "new" | number, also: boolean) => void }) {
  const [to, setTo] = useState<"new" | number>(canAdd ? "new" : (others[0]?.id ?? "new"));
  const [also, setAlso] = useState(false);
  const count = contents(source);
  const exercises = (n: number) => `${n} ${n === 1 ? "exercise" : "exercises"}`;
  // Where it goes, as the Picker (no radio cards): a new session, or one of the others, its exercises as the hint.
  const options = [...(canAdd ? [{ value: "new", label: "New session", hint: `Session ${nextNumber}` }] : []), ...others.map((o) => ({ value: String(o.id), label: o.name, hint: contents(o) }))];
  // What a session holds, its cardio too: copying onto it replaces both (23 Oct; a cardio-only one read Empty).
  function contents(o: { rows: unknown[]; cardio: unknown[] }) {
    return [o.rows.length ? exercises(o.rows.length) : null, o.cardio.length ? `${o.cardio.length} cardio` : null].filter(Boolean).join(" and ") || "Empty";
  }
  const target = to === "new" ? null : others.find((o) => o.id === to);
  // The .dlh card (22 Oct, Alex: it was the old pop-up): the title, what is copied as the one fact line, To as a picker,
  // the later weeks as a tick, Cancel and the ink Copy.
  return (
    <DialogContent className="dlh">
      <div className="dlh-head">
        <PopupTitle>Copy {source.name}</PopupTitle>
        <DialogClose className="dlh-x" aria-label="Close">
          ✕
        </DialogClose>
      </div>
      <DialogDescription className="dlh-what">{count}</DialogDescription>
      <div className="dlh-field">
        <span className="dlh-label">To</span>
        <Picker value={String(to)} onChange={(v) => setTo(v === "new" ? "new" : Number(v))} label="Copy to" options={options} className="dlh-pick" />
      </div>
      {target && (target.rows.length > 0 || target.cardio.length > 0) && <p className="dlh-note">Replaces its {contents(target)}.</p>}
      {laterLabel && (
        <button type="button" role="checkbox" aria-checked={also} className="dlh-ack" onClick={() => setAlso((x) => !x)}>
          <span className={`dlh-box ink${also ? " on" : ""}`} aria-hidden="true">
            {also ? "✓" : ""}
          </span>
          {/* 20 Nov, Alex: "just say Apply to the rest of the programme" (was "Also in W8–W13"). */}
          Apply to the rest of the programme
        </button>
      )}
      <div className="dlh-foot">
        <DialogClose className="dlh-cancel">Cancel</DialogClose>
        <button type="button" className="dlh-go" onClick={() => onCopy(to, also)}>
          Copy
        </button>
      </div>
    </DialogContent>
  );
}

/** A yes-or-no (11 Nov, Alex: A of docs/boards/popup-anatomy-mockup.html; ConfirmParts.tsx): the title, one or two plain
 *  sentences, an optional choice in its grey well with its facts under it, Cancel and the verb alone as a pill (red when it
 *  takes something away, else ink). */
export function ConfirmDialog({ title, thing, description, confirm, danger, tick, tickSub, onConfirm }: { title: string; /** The thing itself, on the paper under the dark (22 Nov, C). */ thing?: ConfirmThingProps; description?: React.ReactNode; confirm: string; danger?: boolean; tick?: React.ReactNode | null; /** The choice's facts, grey under it. */ tickSub?: React.ReactNode; onConfirm: (also: boolean) => void }) {
  const [also, setAlso] = useState(false);
  return (
    <DialogContent className="dlh" {...(description ? {} : { "aria-describedby": undefined })}>
      <div className="dlh-head">
        <PopupTitle>{title}</PopupTitle>
        <DialogClose className="dlh-x" aria-label="Close">
          ✕
        </DialogClose>
      </div>
      {thing && <ConfirmThing {...thing} />}
      {description && <ConfirmText>{description}</ConfirmText>}
      {tick && <ConfirmChoice checked={also} onChange={setAlso} title={tick} sub={tickSub} />}
      <div className="dlh-foot">
        <DialogClose className="dlh-cancel">Cancel</DialogClose>
        <button type="button" className={danger ? "dlh-danger" : "dlh-go"} onClick={() => onConfirm(also)} autoFocus>
          {confirm}
        </button>
      </div>
    </DialogContent>
  );
}

export function NewProgramDialog({ onCreate }: { onCreate: (v: { name: string; weeks: number; start: string }) => void }) {
  const [name, setName] = useState("");
  // Typed, not picked: any whole number of weeks from 1 to 52.
  const [weeksText, setWeeksText] = useState("8");
  const weeks = Math.round(Number(weeksText));
  const weeksOk = Number.isFinite(weeks) && weeks >= 1 && weeks <= 52;
  const [start, setStart] = useState("");
  // The .dlh card (22 Oct, Alex: the old pop-up was left behind Training's empty screen): the title, clean lines, no explanation.
  return (
    <DialogContent className="dlh" aria-describedby={undefined}>
      <div className="dlh-head">
        <PopupTitle>New programme</PopupTitle>
        <DialogClose className="dlh-x" aria-label="Close">
          ✕
        </DialogClose>
      </div>
      <label className="dlh-field">
        <span className="dlh-label">Name</span>
        <input className="dlh-line" value={name} onChange={(e) => setName(e.target.value)} placeholder="Strength Block" maxLength={60} autoFocus />
      </label>
      <div className="dlh-pair">
        <label className="dlh-field">
          <span className="dlh-label">Length</span>
          <span className="dlh-suffixed">
            <input className="dlh-line" type="text" inputMode="numeric" value={weeksText} onChange={(e) => setWeeksText(e.target.value.replace(/\D/g, "").slice(0, 2))} aria-label="Length in weeks" />
            <small>{weeksOk && weeks === 1 ? "week" : "weeks"}</small>
          </span>
        </label>
        <div className="dlh-field">
          <span className="dlh-label">Starts</span>
          <DatePick value={start} onChange={setStart} label="Starts" className="dlh-daypick" />
        </div>
      </div>
      <div className="dlh-foot">
        <DialogClose className="dlh-cancel">Cancel</DialogClose>
        <button type="button" className="dlh-go" disabled={!weeksOk} onClick={() => onCreate({ name: name.trim(), weeks, start })}>
          Create
        </button>
      </div>
    </DialogContent>
  );
}

function NoteDialog({ firstName, note, onSeen }: { firstName: string; note: { text: string; when: string }; onSeen: () => void }) {
  // The .dlh card (22 Oct, Alex: it was the old pop-up): the title, the note's date as the one fact line, the words,
  // and the ink Seen (opening it already marked it read).
  return (
    <DialogContent className="dlh dlh-wide">
      <div className="dlh-head">
        <PopupTitle>Note from {firstName}</PopupTitle>
        <DialogClose className="dlh-x" aria-label="Close">
          ✕
        </DialogClose>
      </div>
      <DialogDescription className="dlh-what">{note.when}</DialogDescription>
      <p className="dlh-words">{note.text}</p>
      <div className="dlh-foot">
        <button type="button" className="dlh-go" onClick={onSeen}>
          Seen
        </button>
      </div>
    </DialogContent>
  );
}


/** A row just added ends in the same round ⋯ as every row (16 Nov, Alex: the audit; was a bare bin): Remove takes it off. */
function AddedRowMore({ name, onRemove }: { name: string; onRemove: () => void }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className="trn-row-more" aria-label={`More for ${name}`}>
        <MoreIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="pb-menu">
        <DropdownMenuItem variant="destructive" onSelect={onRemove}>
          <TrashIcon /> Remove
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Sets the client logged beyond the prescription ("Add a set", 12 Oct). A swapped row's sets are the swap's. */
const extraOf = (r: { sets: number; swap: string | null; logged: { set: number }[] }) => (r.swap ? 0 : r.logged.filter((l) => l.set > r.sets).length);
/** Sets of the prescription the client took off this session (`− Remove a set`, 10 Nov, Alex). A swapped row is the swap's. */
const minusOf = (r: { swap: string | null; removed?: number }) => (r.swap ? 0 : r.removed ?? 0);

/** The legend behind the ? by KG / LBS (25 Oct, Alex): each mark and colour drawn as the session draws it, with a few
    words; in the marks' own order. Classes `.rd-legend` (draft.css). */
/** The week cards' bars (27 Oct, Alex: "a legend… under a question mark", as the sessions' one): a bar a session. */
function WeeksLegend() {
  const row = (state: string, words: React.ReactNode) => (
    <div className="rd-legend-row">
      <span className="rd-legend-mark">
        <i className={`trn-legend-bar ${state}`} />
      </span>
      <span>{words}</span>
    </div>
  );
  return (
    <div className="rd-legend">
      <div className="rd-legend-head">Sessions</div>
      {row("on", <><b>Completed</b>.</>)}
      {row("part", <><b>Started</b>, not finished.</>)}
      {row("skipped", <><b>Skipped</b>: they said they couldn&rsquo;t do it.</>)}
      {row("none", <><b>Not completed</b>: never started, and the week is over.</>)}
      {row("", <><b>To do</b>: not started yet, the week still on or to come.</>)}
      {row("dup", <><b>Duplicate</b>: a session they did again.</>)}
      {row("rogue", <><b>Rogue session</b>: their own workout, off the plan.</>)}
    </div>
  );
}

function TrainingLegend() {
  const row = (mark: React.ReactNode, words: React.ReactNode) => (
    <div className="rd-legend-row">
      <span className="rd-legend-mark">{mark}</span>
      <span>{words}</span>
    </div>
  );
  return (
    <div className="rd-legend">
      <div className="rd-legend-head">Marks</div>
      {row(<span className="rd-swapdot static"><SwapIcon /></span>, <><b>Swapped</b>: they did a substitute; click it to see what.</>)}
      {row(<span className="rd-flag video in"><VideoIcon /></span>, <><b>Video or photo in</b>: waiting for your reply.</>)}
      {row(<span className="rd-flag video asked"><VideoIcon /></span>, <><b>Asked for</b>: waiting for them to send it.</>)}
      {row(<span className="rd-flag video replied"><VideoIcon /></span>, <><b>Replied</b>.</>)}
      {row(<span className="rd-flag chat"><ChatIcon /></span>, <><b>They wrote</b> about it in the chat.</>)}
      {row(<span className="rd-tag note"><NoteIcon /></span>, <><b>Their note</b> on the session.</>)}
      {row(<span className="rd-extradot static">+2</span>, <><b>Extra sets</b> beyond what you set.</>)}
      {row(<span className="rd-extradot minus static">−1</span>, <><b>Sets taken off</b> what you set.</>)}
      {row(<span className="rd-pbdot">PB</span>, <><b>Personal best</b>: heavier than ever, reps on target.</>)}
      {/* The weight's own two marks (24 Nov, Alex: docs/boards/target-rule-mockup.html), drawn as the KG cell draws them. */}
      {row(<span className="rd-raised"><RaisedIcon /></span>, <><b>Raised</b>: by the weight rule, after a set above it.</>)}
      {row(<span className="rd-kg-miss">120<i className="rd-due" /></span>, <><b>Not reached</b>: 3 sessions in a row under it.</>)}
      {row(<span className="rd-copydot static"><CopyIcon /></span>, <><b>Duplicated</b>: they did this session again this week.</>)}
      {row(<i className="rd-due" />, <><b>Needs you</b>: something here waits for you.</>)}
      <div className="rd-legend-head">What they did</div>
      {/* The colours alone, one size (25 Oct, Alex: "the boxes with colors but without the numbers… same size"). */}
      {row(<span className="rd-set rd-legend-swatch up" />, <>Heavier than your weight.</>)}
      {row(<span className="rd-set rd-legend-swatch" />, <>At your weight.</>)}
      {row(<span className="rd-set rd-legend-swatch down" />, <>Lighter than your weight.</>)}
      {row(<span className="rd-set rd-legend-swatch extra" />, <>An extra set (dashed).</>)}
      {row(<span className="rd-set rd-legend-swatch rd-set-pb" />, <>The set that was a personal best.</>)}
      {row(<span className="rd-set rd-legend-swatch swap" />, <>A set on the substitute.</>)}
    </div>
  );
}

// Two arrows passing each other: a swap.
function SwapIcon() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 4 3 8l4 4" />
      <path d="M3 8h13" />
      <path d="m17 20 4-4-4-4" />
      <path d="M21 16H8" />
    </svg>
  );
}
