import fs from "fs";
import { sortReasons, type AttentionReason } from "./attentionReasons";
import path from "path";
import { chatChanged } from "./chatBus";
import { CHAT_TABLE, chatFileLacksLook, chatShowsFile, deleteClientChat, deleteRow, editText, insertChatRow, setLink, setLook, setPinned, setReaction, swapPath, type ChatCoachView, type ChatDockView, type ChatThread } from "./chat/rows";
import { chatNeedOf, dockLineOf, HOME_EVENTS, HOME_NEW_DAYS } from "./chat/pick";
import type { ChatWritePath } from "./chat/paths";
import { CHAT_PG } from "./chat/mode";
import { NOTES_PG, NOTES_TABLE } from "./notes/mode";
import { deleteClientNotes, fetchChatNote, fetchReminderState, fetchUnreadReminderClients, pruneReadReminders, writeNote, writeReminderTick, type ClientNotes, type ReminderPair } from "./notes/rows";
import type { NoteOp } from "./notes/apply";
import type { ClientNotification } from "./notes/pick";
import { noteTakenKey } from "./onceKeep";
import { groupOfNotification } from "./notifGroups";
import { healthStoreName, healthWorkoutFacts, healthWorkoutWords } from "./healthWorkouts";
import { allocId, DATA_DIR, DAY_NAMES_FULL, getData, persist, persistNow, mergeDuplicateMetricDefinitions, CardioEntry } from "./db";
import type { CalorieLog, CheckInNote, CustomFood, FoodDay, FoodEntry, FoodMealSlot, OffFood, SavedDay, SavedMeal, ClientEvent, ClientGym, ClientPhase, CoachProfile, CoachBusiness, CoachNotify, CoachInvoicing, CoachPayments, CoachSettings, Data, EventCategory, InvoiceEvery, InvoiceLine, InvoiceParty, InvoicePayMethod, InvoicePays, InvoiceRecipient, InvoiceRepeat, InvoiceTemplate, KeptActivity, MetricAskAt, PhaseTrack, SessionAnswer, VideoRequest, WorkoutQuestion, MeetingRequest } from "./db";
import type { CoachProfileFields, CoachProfileView } from "./coachProfileView";
import { getCatalogFood, searchCatalog, type CatalogFood } from "./foods/catalog";
import type { OffProduct } from "./foods/openfoodfacts";
import type { LinkView, MessageLink } from "./messageLinks";
import { coachIdOfClient } from "./tenancy";
import { cardioFieldsOf, cleanCardioFields, cleanProgramColumns, type ProgramColumns, isLegacyCardioKey, isSafeCardioKey, LEGACY_CARDIO_KEYS, MAX_CARDIO_FIGURE, ownExerciseFigure, withCardioUnit, type CardioFieldDef } from "./cardioFields";
import { addInvoiceEvent, chargeTodosOf } from "./invoiceEvents";
import { isStockCover, liveCover, PHASE_COVERS } from "./phaseCovers";
import { coachCardOfClient, dropUnusedCoachCards, isCoachCardPicture } from "./coachCards";
import { inViewZone, viewZone } from "./viewZone";
import { isTimezone, SERVER_TZ, zonedToUtc } from "./timezones";
import { meetingTypeOf } from "./meetingTypes";
import { callLink, isClientCall, takesClient } from "./calendarKinds";
import { dayMonth } from "./dayMonth";
import { clock, dayWords, monthWords } from "./clientDates";
import { countryOf, invoicingFor } from "./countries";
import { addressLine } from "./address";
import { LOCK_MS, type LockScope } from "./loginLockout";
import { endWeekFor, phaseCovers, phaseDays, phaseLastDay, phaseWeekIndex, phaseWeeks } from "./phases";
import { metricAskAt } from "./metricAskAt";
import { metricSummary, type MetricSummary } from "./metricSummary";
import { DEFAULT_WORKOUT_QUESTIONS, EARLIER_DEFAULT_QUESTIONS, MAX_QUESTION_LENGTH, MAX_WORKOUT_QUESTIONS } from "./workoutQuestions";
import { colourOfGroup, groupColour } from "./categoryColors";
import { PHASE_OBJECTIVE_CHARS, PHASE_OBJECTIVES_MAX } from "./phaseCovers";
import { cleanRepeat, openEnd, type EventRepeat } from "./eventRepeat";
import { deleteUpload, trashFile } from "./storage";
import { FOOD_PG } from "./food/mode";
import { deleteClientFood, noFoodRows, setFoodLook, type FoodBox, type FoodRows, type FoodSpan } from "./food/rows";
import { CHECKINS_PG } from "./checkins/mode";
import { deleteClientCheckIns, fetchDueCheckIns, removeMetricWithReadings, sweepClientCheckIns, whileNoFigures, writeCheckIns, type CheckInBox, type CheckInRows, type CheckInSpan } from "./checkins/rows";
import { setsDue } from "./setsDue";
import { SETS_PG } from "./sets/mode";
import { deleteClientSets, dropSetsOfRows, dropTicksOfEntries, fetchSetOwner, fetchSetsForClients, pinSetGyms, setHomeSetWeek, setSessionNewsCounter, sweepClientSets, writeSets, type SetBox, type SetRows } from "./sets/rows";
import { assistedRow, beforeStop, coachKg, copiedWeights, freshLane, isReset, laneKg, laneOfGym, lanesOf, laneTypedAt, laterSlot, moveHome, repWindow, ruleProgram, setLane, stopAfter, stopsOf, underSwap, type Lane, type Source } from "./targetRule";
import { FEATURES } from "./features";
import { daysBetween, weightGoalViews, type WeightGoalView } from "./weightGoal";
import { healthKindOf, WEIGHT_NAME } from "./healthKind";
import type { HealthWorkout, WeightGoal } from "./db";

// "Today" (or any Date) as a local YYYY-MM-DD calendar-date string. This is
// deliberately NOT `date.toISOString().slice(0, 10)` — toISOString always
// converts to UTC first, which silently shifts the date backward by one day
// for anyone in a positive UTC-offset timezone (most of Asia/Oceania) during
// part of their local day. That bug used to be scattered across this file
// and several components (each with its own toISOString-based todayStr()),
// producing wrong week-bucket labels and off-by-one check-in/meeting dates.
// Use this everywhere a *calendar date* (not a precise instant) is needed.
/** "YYYY-MM-DD HH:MM:SS" in server-local time, matching localDateStr(). */
export function localStamp(d: Date = new Date()): string {
  const t = (n: number) => String(n).padStart(2, "0");
  return `${localDateStr(d)} ${t(d.getHours())}:${t(d.getMinutes())}:${t(d.getSeconds())}`;
}

/** A stamp the phone sent (a Date or an ISO string) as a Date; none or unreadable, now. */
function stampDate(at: Date | string | null | undefined): Date {
  const t = at instanceof Date ? at.getTime() : typeof at === "string" ? Date.parse(at) : NaN;
  return Number.isFinite(t) ? new Date(t) : new Date();
}

export function localDateStr(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// The local day a stored deploy or schedule stamp falls on. The stamps are
// UTC, so their first ten characters are the day before for anything in the
// first hour or two of a day here: a programme going live at 00:30 on a
// Monday would count from the week before.
export function localDayOf(stamp: string): string {
  const d = new Date(stamp);
  return Number.isNaN(d.getTime()) ? stamp.slice(0, 10) : localDateStr(d);
}

export type ExerciseVariation = { id: number; name: string; video_url: string | null; cue?: string | null };
export type Exercise = { id: number; name: string; muscle_tags: string | null; video_url: string | null; coach_id?: number; cue?: string | null; archived?: boolean; variations?: ExerciseVariation[]; substitutes?: { exercise_id: number; note: string | null; variation_id?: number | null }[] };
export type ProgramDay = {
  id: number;
  client_id: number;
  week_number: number;
  day_of_week: number;
  label: string | null;
  status: "draft" | "published";
  is_rest?: boolean;
  skip_reason?: string;
  skip_reason_at?: string;
  session_started_at?: string;
  session_ended_at?: string;
  /** Continue workout (2 Dec, Alex): the time it sat ended, in ms, and when it was last continued (db.ts). */
  session_paused_ms?: number;
  session_resumed_at?: string;
  session_note?: string;
  session_enjoyment?: number;
  session_adherence?: number;
  session_answers?: SessionAnswer[];
  /** A free session (19 Oct): one the client made to train off the plan, not one the coach planned. Left out of every week's plan (getWeek, getPublishedWeek); see createFreeSession. */
  free?: boolean;
  copy_of?: number;
  gym_id?: number;
};
export type WorkoutAssignment = {
  id: number;
  program_day_id: number;
  exercise_id: number;
  order_index: number;
  sets: number;
  /** Sets the client took off this session (setsDue). */
  sets_removed?: number;
  reps: string;
  target_weight_kg: number | null;
  rpe_target: number | null;
  rest_seconds: number | null;
  tempo: string | null;
  distance?: string | null;
  time?: string | null;
  /** The coach's own fields with a figure on this row, and their figures by key (2 Dec; db.ts). */
  own_fields?: CardioFieldDef[];
  own_values?: Record<string, string>;
  notes: string | null;
  demo_url: string | null;
  note_kind: ExerciseNoteKind | null;
  note_at: string | null;
  note_read: boolean;
  target_set_at?: string | null;
  /** The coach's own weight beside one the rule raised (see db.ts, lib/targetRule.ts). */
  coach_kg?: number | null;
  gym_targets?: Record<string, { kg: number | null; set_at?: string | null; coach_kg?: number | null }>;
  warmup_sets?: { weight_kg: number | null; reps: number | null }[];
  swap?: { library_exercise_id: number | null; custom_name: string | null; at: string };
  /** The coach made this swap the main exercise later on (makeSwapMain). */
  swap_made_main?: boolean;
  /** The sets logged while a swap was on the row (see db.ts): the substitute's, after the swap is taken back too. */
  swap_set_ids?: number[];
  /** In a free session, an exercise the client named that is not in the library (exercise_id 0). */
  custom_name?: string | null;
  /** The coach's alternatives (see db.ts). */
  alternatives?: { exercise_id: number; note: string | null }[];
  /** The library's substitutes for this exercise kept off this session (14 Oct); absent, they are offered along with the alternatives above. */
  library_substitutes_off?: boolean;
  library_substitutes_hidden?: number[];
  /** The exercise's variation asked for (see db.ts). */
  variation_id?: number | null;
  /** The demo kept off this prescription (see db.ts). */
  demo_hidden?: boolean;
  exercise_name?: string;
  exercise_video_url?: string | null;
};

// What a coach's note on an exercise is *about*. Shown as the panel's header
// on the client so a load instruction doesn't read like a technique
// correction. Kept to three because the coach picks one every time they
// write a note — a longer list would just slow that down.
export type ExerciseNoteKind = "form" | "load" | "tempo";

export const EXERCISE_NOTE_KINDS: { value: ExerciseNoteKind; label: string; hint: string }[] = [
  { value: "form", label: "Form", hint: "Technique or posture, usually off a video" },
  { value: "load", label: "Load", hint: "Weight or intensity instruction" },
  { value: "tempo", label: "Tempo", hint: "Speed of the rep" },
];
export type SetLog = {
  id: number;
  workout_assignment_id: number;
  set_number: number;
  weight_kg: number | null;
  reps: number | null;
  rpe_actual: number | null;
  logged_at: string;
  gym_id?: number | null;
  unit?: "kg" | "lb";
};

export type MealMacros = { protein: number | null; fats: number | null; carbs: number | null };
export type NutritionPlan = {
  client_id: number;
  name?: string | null;
  maintenance_kcal: number | null;
  ebf: number | null;
  training_day_meals: MealMacros[];
  rest_day_meals: MealMacros[];
  vitamins: Record<string, { quantity: string; timing: string }>;
  other: Record<string, { amount: string; timing: string }>;
  supplements: Record<string, { quantity: string; timing: string }>;
  coach_notes: string;

  // ---- Day-level targets (the current model) ----
  // The coach sets one set of macros per day type and the kcal is derived,
  // rather than filling in six meals. The meal arrays above are kept so
  // existing plans still read, but nothing writes them any more; the summary
  // prefers these whenever they're set.
  day_targets?: {
    training: { protein: number | null; carbs: number | null; fats: number | null };
    rest: { protein: number | null; carbs: number | null; fats: number | null };
  } | null;
  // A stated goal, not a tracker — deliberately just a number.
  water_l?: number | null;
  // A reference list, not a checklist: no state, no ticking.
  supplement_rows?: { id: number; name: string; quantity: string; timing: string; notes: string }[];
};

// Fixed lists straight from the coach's original "Voeding en supplementen" tab.
export const VITAMIN_ITEMS = [
  "Vitamin A",
  "Vitamin B",
  "Vitamin C",
  "Vitamin D",
  "Vitamin E",
  "Vitamin K",
  "Magnesium",
  "Zinc",
  "Omega-3",
];
export const OTHER_ITEMS = ["Fiber", "Vegetables", "Fluid intake", "Caffeine", "Other"];
export const SUPPLEMENT_ITEMS = [
  "Creatine",
  "Magnesium",
  "Zinc",
  "Omega-3",
  "Vitamin D",
  "Other",
];

export function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "_");
}

function emptyMeals(): MealMacros[] {
  return Array.from({ length: 6 }, () => ({ protein: null, fats: null, carbs: null }));
}

function emptyKeyedMap<T extends string>(items: string[], fields: T[]): Record<string, Record<T, string>> {
  const map: Record<string, Record<T, string>> = {};
  items.forEach((item) => {
    const entry = {} as Record<T, string>;
    fields.forEach((f) => (entry[f] = ""));
    map[slugify(item)] = entry;
  });
  return map;
}

export function getClient(id: number) {
  return getData().clients.find((c) => c.id === id);
}

// A coach account has an email but no name. The client's app calls them by
// the first word of it ("finlay.smith@…" → "Finlay"), as the coach rail does.
// What the client sees the coach called. The display name from the coach's
// profile ("Finlay Chedd") when they have set one; otherwise a name read off
// the login email, which is all a coach account carries.
export function getCoachDisplayName(clientId: number): string {
  const coachId = coachIdOfClient(clientId);
  const set = getData().coach_profiles.find((p) => p.coach_id === coachId)?.display_name?.trim();
  if (set) return set;
  const email = getData().users.find((u) => u.id === coachId && u.role === "coach")?.email ?? "";
  const words = (email.split("@")[0] ?? "").split(/[._-]+/).filter(Boolean);
  return words.length ? words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ") : "Coach";
}

/** The first word of that: "Finlay", for lines like "A notification when Finlay sends you one". */
export function getCoachFirstName(clientId: number): string {
  return getCoachDisplayName(clientId).split(/\s+/)[0] || "Coach";
}

/** The coach's profile picture, if they have set one; shown beside their notes and messages. */
export function getCoachAvatarPath(clientId: number): string | null {
  const coachId = coachIdOfClient(clientId);
  return getData().coach_profiles.find((p) => p.coach_id === coachId)?.avatar_path ?? null;
}

/** The coach's login email: where the client's Help row writes to. */
export function getCoachEmail(clientId: number): string {
  const coachId = coachIdOfClient(clientId);
  return getData().users.find((u) => u.id === coachId && u.role === "coach")?.email ?? "";
}

/** One coach's clients, by name. Coaches never see each other's. */
export function listClients(coachId: number) {
  return getData()
    .clients.filter((c) => c.coach_id === coachId)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// coachId is always set from the app. Seed scripts on a fresh store pass null
// when no coach exists yet; the first coach account claims those clients.
export function createClient(name: string, coachId: number | null) {
  const data = getData();
  const client = { id: allocId("clients"), name, ...(coachId != null ? { coach_id: coachId } : {}) };
  data.clients.push(client);
  persist();
  return client;
}

// Deletes a client and everything that hangs off them: programmes, logged
// sets, check-ins, measurements, photos, invoices, meetings, notes, reports,
// notifications, preferences and their login. Coach-level things (the
// exercise library, template packs, report templates) are untouched.
// Uploaded photo/video files stay on disk; nothing references them after this.
/**
 * Deletes a client and every row of theirs from the store: the rows that hang
 * off another row (a set log off its exercise, an entry off its metric) by
 * following those links, then every collection's rows carrying their
 * client_id, so a collection added later is covered without touching this.
 * `keepInvoices` keeps their invoices, labelled with their name (see
 * Invoice.client_name). Files and push devices are the caller's: see
 * eraseClient in lib/erase.ts.
 */
export async function removeClient(clientId: number, opts: { keepInvoices?: boolean } = {}) {
  const data = getData();
  const client = data.clients.find((c) => c.id === clientId);
  if (!client) return;
  // With CHAT_STORE=pg their chat goes first, in Postgres: a DELETE that fails stops the erase here, before anything in
  // memory changes, so it never reports done with their messages left behind (eraseClient says it failed; again is safe).
  if (CHAT_PG) await deleteClientChat(clientId, "w.client.delete");
  // With NOTES_STORE=pg their notifications the same (quest 7): a DELETE that fails stops the erase before anything changes.
  if (NOTES_PG) await deleteClientNotes(clientId, "w.client.delete");
  // With FOOD_STORE=pg their food diary the same (quest 8 part 1): one transaction under their lock, before anything changes.
  if (FOOD_PG) await deleteClientFood(clientId, "w.client.delete");
  // With CHECKINS_STORE=pg their check-in figures and notes the same (quest 9): one transaction under their lock, the
  // figures by their metrics (a figure has no client of its own), before anything in memory changes.
  const checkInDefs = data.metric_definitions.filter((m) => m.client_id === clientId).map((m) => m.id);
  if (CHECKINS_PG) await deleteClientCheckIns(clientId, checkInDefs, "w.client.delete");
  // With SETS_STORE=pg their logged sets the same (quest 10): one transaction under their lock, by their client and their
  // rows, before anything in memory changes.
  if (SETS_PG) await deleteClientSets(clientId, "w.client.delete");
  // A Personal block that still has them saved is the coach's own: it stays.
  detachStrayEntryClients();

  const dayIds =new Set(data.program_days.filter((pd) => pd.client_id === clientId).map((pd) => pd.id));
  const assignmentIds = new Set(
    data.workout_assignments.filter((wa) => dayIds.has(wa.program_day_id)).map((wa) => wa.id)
  );
  const metricIds = new Set(data.metric_definitions.filter((m) => m.client_id === clientId).map((m) => m.id));
  const fieldIds = new Set(data.measurement_fields.filter((f) => f.client_id === clientId).map((f) => f.id));
  const slotIds = new Set(data.photo_slots.filter((s) => s.client_id === clientId).map((s) => s.id));
  const meetingIds = new Set(data.meetings.filter((m) => m.client_id === clientId).map((m) => m.id));

  // Memory mode: their sets out of the store's list, here and at once (the body runs before the call returns).
  if (!SETS_PG) void writeSets("w.client.delete", clientId, () => [], (box) => void (box.logs = box.logs.filter((sl) => !assignmentIds.has(sl.workout_assignment_id))));
  data.assignment_custom_values = data.assignment_custom_values.filter((v) => !assignmentIds.has(v.workout_assignment_id));
  data.workout_assignments = data.workout_assignments.filter((wa) => !assignmentIds.has(wa.id));
  // Their cardio rows too (22 Nov, Alex: "rest yes" to fixing it): they hang on the days by program_day_id alone, so the
  // client_id sweep below never took them and they stayed behind as orphans. Their ticks (cardio_logs) carry client_id
  // (memory: that sweep; SETS_STORE=pg: deleteClientSets above, and sweepClientSets after, by client and these entries).
  const cardioIds = (data.cardio_entries ?? []).filter((c) => dayIds.has(c.program_day_id)).map((c) => c.id);
  data.cardio_entries = (data.cardio_entries ?? []).filter((c) => !dayIds.has(c.program_day_id));
  data.program_days = data.program_days.filter((pd) => !dayIds.has(pd.id));
  data.training_programs = data.training_programs.filter((p) => p.client_id !== clientId);
  data.training_columns = data.training_columns.filter((c) => c.client_id !== clientId);

  // Memory mode: their figures out of the store's list, here and at once (the body runs before the call returns).
  if (!CHECKINS_PG) void writeCheckIns("w.client.delete", clientId, () => ({ defIds: [...metricIds], span: "all" }), (box) => void (box.entries = box.entries.filter((e) => !metricIds.has(e.metric_definition_id))));
  data.metric_definitions = data.metric_definitions.filter((m) => m.client_id !== clientId);
  data.measurement_values = data.measurement_values.filter((v) => !fieldIds.has(v.field_id) && v.client_id !== clientId);
  data.measurement_fields = data.measurement_fields.filter((f) => f.client_id !== clientId);
  data.skinfold_entries = data.skinfold_entries.filter((s) => s.client_id !== clientId);

  data.photo_uploads = data.photo_uploads.filter((u) => !slotIds.has(u.slot_id));
  data.photo_slots = data.photo_slots.filter((s) => s.client_id !== clientId);
  data.photo_settings = data.photo_settings.filter((s) => s.client_id !== clientId);
  data.photo_period_notes = data.photo_period_notes.filter((n) => n.client_id !== clientId);

  data.meeting_notes = data.meeting_notes.filter((n) => !meetingIds.has(n.meeting_id));

  if (opts.keepInvoices) {
    for (const inv of data.invoices) {
      if (inv.client_id !== clientId) continue;
      inv.client_name = client.name;
      inv.coach_id = client.coach_id ?? null;
    }
  }

  // Their login, and the record of its lockouts (which carry the email).
  const emails = new Set(data.users.filter((u) => u.role === "client" && u.client_id === clientId).map((u) => u.email));
  data.users = data.users.filter((u) => !(u.role === "client" && u.client_id === clientId));
  if (data.login_lock_events) data.login_lock_events = data.login_lock_events.filter((e) => !emails.has(e.email));

  // Everything else of theirs: every collection's rows with their client_id. Their chat through its door (memory at
  // once; after the cut-over its DELETE), awaited once the rest is done.
  // (With CHAT_STORE=pg it went first, above.)
  const chatGone = (() => {
    if (CHAT_PG) return Promise.resolve(0);
    return deleteClientChat(clientId, "w.client.delete");
  })();
  const store = data as unknown as Record<string, unknown>;
  // chat-door: chat rows go through deleteClientChat. food-door: the food lists by the same filter (pg: deleteClientFood above)
  // notes-door: the notifications go through deleteClientNotes, in their turn among the collections (memory: at once, the
  // same filter; with NOTES_STORE=pg they went first, above)
  for (const [name, value] of Object.entries(store)) { // checkins-door: the check-in notes by this filter in memory (pg: deleteClientCheckIns above); sets-door: the sets went by writeSets above (no client_id, so this filter keeps them; pg: deleteClientSets), the cardio ticks by this filter in memory (pg: deleteClientSets)
    if (name === NOTES_TABLE) {
      if (!NOTES_PG) void deleteClientNotes(clientId, "w.client.delete");
      continue;
    }
    if (!Array.isArray(value) || name === "users" || name === "account_deletions" || name === "client_departures" || name === CHAT_TABLE) continue;
    if (name === "invoices" && opts.keepInvoices) continue;
    store[name] = value.filter((row) => !(row && typeof row === "object" && (row as { client_id?: unknown }).client_id === clientId));
  }
  data.clients = data.clients.filter((c) => c.id !== clientId);
  persist();
  await chatGone;
  // With CHAT_STORE=pg once more, now the client is gone from memory: a send already past its checks when the first
  // DELETE ran commits after it (nothing new can start for a client no longer here). The same statement, safe to repeat;
  // a failure here leaves at most that row, which the boot's orphan report names.
  if (CHAT_PG) {
    try {
      await deleteClientChat(clientId, "w.client.delete");
    } catch (error) {
      console.error(`[chat] the second sweep of client ${clientId}'s chat failed; the boot's orphan report will name what is left:`, error instanceof Error ? error.message : error);
    }
  }
  // The notifications the same (NOTES_STORE=pg): a job (the reminders, a recurring invoice) may have queued one between.
  if (NOTES_PG) {
    try {
      await deleteClientNotes(clientId, "w.client.delete");
    } catch (error) {
      console.error(`[notes] the second sweep of client ${clientId}'s notifications failed; the boot's orphan report will name what is left:`, error instanceof Error ? error.message : error);
    }
  }
  // The food diary the same (FOOD_STORE=pg): a write already queued on the client's chain when the first DELETE ran
  // (a phone sync, an upload) is refused once the client is gone from memory (writeFood), and this sweep takes what any
  // committed between.
  if (FOOD_PG) {
    try {
      await deleteClientFood(clientId, "w.client.delete");
    } catch (error) {
      console.error(`[food] the second sweep of client ${clientId}'s food diary failed; the preflight's orphan count will name what is left:`, error instanceof Error ? error.message : error);
    }
  }
  // The check-in figures the same (CHECKINS_STORE=pg): a check-in or a phone sync queued behind the first DELETE is refused
  // once the client is gone from memory (writeCheckIns), and this sweep takes what any committed between.
  if (CHECKINS_PG) {
    try {
      await sweepClientCheckIns(clientId, checkInDefs);
    } catch (error) {
      console.error(`[checkins] the second sweep of client ${clientId}'s check-ins failed; the boot's orphan count will name what is left:`, error instanceof Error ? error.message : error);
    }
  }
  // The logged sets the same (SETS_STORE=pg): a set queued behind the first DELETE is refused once the client is gone
  // from memory (writeSets), and this sweep takes what any committed between, by the client and the rows they had.
  if (SETS_PG) {
    try {
      await sweepClientSets(clientId, [...assignmentIds], cardioIds);
    } catch (error) {
      console.error(`[sets] the second sweep of client ${clientId}'s sets failed; the boot's orphan count will name what is left:`, error instanceof Error ? error.message : error);
    }
  }
}

export function renameClient(id: number, name: string) {
  const data = getData();
  const client = data.clients.find((c) => c.id === id);
  if (!client) return;
  client.name = name;
  persist();
}

// Write only the keys given, over whatever is already stored.
//
// The older saveClientProfile replaces the whole row, which is right for a
// form that renders every field and wrong for anything that doesn't: a partial
// form posting through it silently blanks the fields it never showed.
export function patchClientProfile(clientId: number, patch: Partial<ClientProfile>) {
  const current = getClientProfile(clientId);
  saveClientProfile({ ...current, ...patch, client_id: clientId });
}

/** One coach's own exercise library. */
export function listExercises(coachId: number): Exercise[] {
  return getData()
    .exercises.filter((e) => e.coach_id === coachId)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Muscle-group catalog for the exercise picker — coaches browse by group
// first, then pick (or add) an exercise, instead of scanning one long list.
// Broad groups, the way a coach thinks about a session, rather than one
// per muscle. Shoulders are a group of their own since 4 Dec (Alex: "do we have
// shoulders as a muscle group to add an exercise to"; they sat under Arms until
// then, and db.ts prepareStore moved each library's shoulder movements over once).
// "Other" is a catch-all for anything tagged outside these and is only shown
// when it has something in it.
export const MUSCLE_GROUPS = [
  { slug: "back", label: "Back" },
  { slug: "chest", label: "Chest" },
  { slug: "legs", label: "Legs" },
  { slug: "shoulders", label: "Shoulders" },
  { slug: "arms", label: "Arms" },
  { slug: "abs", label: "Abs" },
  { slug: "cardio", label: "Cardio" },
  { slug: "other", label: "Other" },
] as const;

// Older exercises were tagged per muscle ("quads,glutes", "lats"). Fold those
// into the six groups so the existing library files itself correctly.
const TAG_TO_GROUP: Record<string, string> = {
  back: "back",
  lats: "back",
  traps: "back",
  "rear delts": "back",
  chest: "chest",
  pecs: "chest",
  legs: "legs",
  quads: "legs",
  hamstrings: "legs",
  glutes: "legs",
  calves: "legs",
  adductors: "legs",
  abductors: "legs",
  arms: "arms",
  biceps: "arms",
  triceps: "arms",
  forearms: "arms",
  shoulders: "shoulders",
  delts: "shoulders",
  "front delts": "shoulders",
  "side delts": "shoulders",
  abs: "abs",
  core: "abs",
  obliques: "abs",
  cardio: "cardio",
  conditioning: "cardio",
};

/** The coach's groups (14 Oct): the built-in ones, renamed where the coach did, then their own, Other last. */
export function coachGroups(coachId: number | null | undefined): { slug: string; label: string }[] {
  const own = (coachId != null ? getData().users.find((u) => u.id === coachId)?.library_groups : null) ?? [];
  const labelOf = (slug: string, fallback: string) => own.find((o) => o.slug === slug)?.label ?? fallback;
  const base = MUSCLE_GROUPS.filter((g) => g.slug !== "other").map((g) => ({ slug: g.slug, label: labelOf(g.slug, g.label) }));
  const custom = own.filter((o) => !MUSCLE_GROUPS.some((g) => g.slug === o.slug)).map((o) => ({ slug: o.slug, label: o.label }));
  return [...base, ...custom, { slug: "other", label: labelOf("other", "Other") }];
}
const isGroupOf = (coachId: number | null | undefined, slug: string) => coachGroups(coachId).some((g) => g.slug === slug);

/** A built-in group under the coach's own name, or one of theirs renamed. */
export function renameCoachGroup(coachId: number, slug: string, label: string) {
  const u = getData().users.find((x) => x.id === coachId);
  const clean = label.trim().slice(0, 30);
  if (!u || !clean || !isGroupOf(coachId, slug)) return;
  const own = (u.library_groups ?? []).filter((o) => o.slug !== slug);
  u.library_groups = [...own, { slug, label: clean }];
  persist();
}

/** A group of the coach's own; its slug is made from the label. Null when the name is empty or taken. */
export function addCoachGroup(coachId: number, label: string): { slug: string; label: string } | null {
  const u = getData().users.find((x) => x.id === coachId);
  const clean = label.trim().slice(0, 30);
  if (!u || !clean) return null;
  if (coachGroups(coachId).some((g) => g.label.toLowerCase() === clean.toLowerCase())) return null;
  const slug = `g-${clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || Date.now()}`;
  if (isGroupOf(coachId, slug)) return null;
  u.library_groups = [...(u.library_groups ?? []), { slug, label: clean }];
  persist();
  return { slug, label: clean };
}

function primaryGroup(exercise: Exercise): string {
  const first = (exercise.muscle_tags ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  return TAG_TO_GROUP[first] ?? (MUSCLE_GROUPS.some((g) => g.slug === first) || (first.startsWith("g-") && isGroupOf(exercise.coach_id, first)) ? first : "other");
}
/** The group an exercise is filed under (back, chest, … cardio, other). */
export const exerciseGroup = primaryGroup;

/** The pickers' library: an exercise taken out of it (archived) is not offered any more. */
export function listExercisesByGroup(coachId: number): Record<string, Exercise[]> {
  const all = listExercises(coachId).filter((e) => !e.archived);
  const byGroup: Record<string, Exercise[]> = {};
  coachGroups(coachId).forEach((g) => (byGroup[g.slug] = []));
  byGroup.cardio = byGroup.cardio ?? [];
  all.forEach((e) => byGroup[primaryGroup(e)].push(e));
  return byGroup;
}

export function addExercise(coachId: number, name: string, muscleGroup: string, videoUrl: string | null): Exercise {
  const data = getData();
  const group = isGroupOf(coachId, muscleGroup) || muscleGroup === "cardio" ? muscleGroup : "other";
  const exercise: Exercise = {
    id: allocId("exercises"),
    name,
    muscle_tags: group,
    video_url: videoUrl && videoUrl.trim() ? videoUrl.trim() : null,
    coach_id: coachId,
  };
  data.exercises.push(exercise);
  persist();
  return exercise;
}

// ---- The coach's Library page (5 Oct) ----

/** Renames, refiles, or sets the default cue on one of the coach's exercises. */
export function updateExercise(exerciseId: number, patch: { name?: string; group?: string; cue?: string | null }) {
  const e = getData().exercises.find((x) => x.id === exerciseId);
  if (!e) return;
  if (patch.name !== undefined && patch.name.trim()) {
    e.name = patch.name.trim().slice(0, 60);
    // Its name says whether it is assisted (runProgressPass).
    markProgressAll();
  }
  if (patch.group !== undefined) e.muscle_tags = isGroupOf(e.coach_id, patch.group) || patch.group === "cardio" ? patch.group : "other";
  if (patch.cue !== undefined) {
    const cue = (patch.cue ?? "").trim().slice(0, 300);
    if (cue) e.cue = cue;
    else delete e.cue;
  }
  persist();
}

/**
 * Takes an exercise out of the library, or puts it back. Not a delete:
 * programmes, swaps and alternatives that use it keep working; it just
 * stops being offered in the pickers.
 */
export function setExerciseArchived(exerciseId: number, archived: boolean) {
  const e = getData().exercises.find((x) => x.id === exerciseId);
  if (!e) return;
  if (archived) e.archived = true;
  else delete e.archived;
  persist();
}

// ---- The coach's own video library (Library page, 5 Oct) ----
// Videos uploaded in bulk (a session's worth from the gym), kept whether or
// not an exercise uses them yet, and handed to exercises as their demo. The
// list lives on the coach's own row; the files under
// uploads/coaches/<coachId>/videos/, which the coach and their clients may
// watch (the uploads route's "coaches" rule).
export type CoachVideo = { id: number; path: string; name: string; at: string; bytes?: number };

export function listCoachVideos(coachId: number): CoachVideo[] {
  const u = getData().users.find((x) => x.id === coachId);
  const list = u?.video_library ?? [];
  // Clips from before the size was kept (6 Oct): read it off the file once,
  // where the file is still on this disk, and keep it.
  let filled = false;
  for (const v of list) {
    if (v.bytes != null) continue;
    try {
      v.bytes = fs.statSync(path.join(DATA_DIR, v.path)).size;
      filled = true;
    } catch {
      // Not on this disk (only in the bucket): nothing to show for it.
    }
  }
  if (filled) persist();
  return [...list].sort((a, b) => (a.at < b.at ? 1 : -1));
}

/** Writes an uploaded clip to disk and lists it; returns it (the caller copies it to the bucket). */
export function addCoachVideo(coachId: number, buffer: Buffer, mimeType: string, name: string): CoachVideo | null {
  const data = getData();
  const u = data.users.find((x) => x.id === coachId);
  if (!u) return null;
  const ext = (mimeType.split("/")[1] || "mp4").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "mp4";
  const list = u.video_library ?? [];
  const id = Math.max(Date.now(), ...list.map((v) => v.id + 1));
  const dir = path.join(DATA_DIR, "uploads", "coaches", String(coachId), "videos");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.${ext}`), buffer);
  const video: CoachVideo = { id, path: `/uploads/coaches/${coachId}/videos/${id}.${ext}`, name: name.trim().slice(0, 120) || `Video ${list.length + 1}`, at: new Date().toISOString(), bytes: buffer.length };
  u.video_library = [...list, video];
  persist();
  return video;
}

/**
 * Takes a video out of the coach's library, and off any exercise that had it
 * as its demo. Returns its path (for the bucket), or null.
 */
/** A clip's name in the coach's video library. */
export function renameCoachVideo(coachId: number, videoId: number, name: string): boolean {
  const u = getData().users.find((x) => x.id === coachId);
  const video = u?.video_library?.find((v) => v.id === videoId);
  const clean = name.trim().slice(0, 120);
  if (!video || !clean) return false;
  video.name = clean;
  persist();
  return true;
}

export function removeCoachVideo(coachId: number, videoId: number): string | null {
  const data = getData();
  const u = data.users.find((x) => x.id === coachId);
  const video = u?.video_library?.find((v) => v.id === videoId);
  if (!u || !video) return null;
  u.video_library = (u.video_library ?? []).filter((v) => v.id !== videoId);
  for (const e of data.exercises) if (e.coach_id === coachId && e.video_url === video.path) e.video_url = null;
  trashFile(path.join(DATA_DIR, video.path.replace(/^\/+/, "")));
  persist();
  return video.path;
}

/** For each of the coach's exercises, how many of their clients have it in a programme. */
export function exerciseClientCounts(coachId: number): Map<number, number> {
  const data = getData();
  const mine = new Set(data.clients.filter((c) => c.coach_id === coachId).map((c) => c.id));
  const dayClient = new Map(data.program_days.filter((d) => mine.has(d.client_id)).map((d) => [d.id, d.client_id] as const));
  const seen = new Map<number, Set<number>>();
  for (const a of data.workout_assignments) {
    const client = dayClient.get(a.program_day_id);
    if (client == null) continue;
    let set = seen.get(a.exercise_id);
    if (!set) seen.set(a.exercise_id, (set = new Set()));
    set.add(client);
  }
  return new Map([...seen].map(([id, s]) => [id, s.size] as const));
}

// ---- Sessions -----------------------------------------------------------
// A programme week is a list of sessions, not seven weekdays: the coach adds
// as many as the week needs and the client does them in any order on any
// day. A session's place in its week is day_of_week (1, 2, 3 …), always
// numbered without gaps.

/** A week holds seven sessions at most: one a day is the ceiling. */
export const MAX_SESSIONS_PER_WEEK = 7;

/**
 * Adds a session at the end of a week; it goes out at once if the programme
 * is live. Null when the week already has MAX_SESSIONS_PER_WEEK.
 */
export function addSession(clientId: number, week: number, save = true): ProgramDay | null {
  const data = getData();
  const existing = getWeek(clientId, week);
  if (existing.length >= MAX_SESSIONS_PER_WEEK) return null;
  const program = getProgramForWeek(clientId, week);
  const day: ProgramDay = {
    id: allocId("program_days"),
    client_id: clientId,
    week_number: week,
    day_of_week: existing.reduce((max, d) => Math.max(max, d.day_of_week), 0) + 1,
    label: null,
    status: program?.status === "deployed" ? "published" : "draft",
  };
  data.program_days.push(day);
  if (save) persist();
  return day;
}

/**
 * Session N of a week. With `create`, a week with fewer sessions grows to
 * N first, so copying or mirroring session 3 onto a later week always has
 * somewhere to land.
 */
export function sessionAt(clientId: number, week: number, position: number, create = false): ProgramDay | null {
  for (;;) {
    const days = getWeek(clientId, week);
    const hit = days.find((d) => d.day_of_week === position);
    if (hit) return hit;
    if (!create || days.some((d) => d.day_of_week > position)) return null;
    if (!addSession(clientId, week, false)) return null;
  }
}

/**
 * Deletes a session with everything on it: exercises, cardio, and what the
 * client logged against them. The sessions after it move up one.
 */
export function removeSession(sr: SetRows, programDayId: number) {
  const data = getData();
  const day = data.program_days.find((pd) => pd.id === programDayId);
  if (!day) return;
  const assignmentIds = new Set(data.workout_assignments.filter((wa) => wa.program_day_id === day.id).map((wa) => wa.id));
  const cardioIds = new Set((data.cardio_entries ?? []).filter((c) => c.program_day_id === day.id).map((c) => c.id));
  keepSessions(sr, [day.id]);
  // The rows' sets through the door (sets/rows.ts dropSetsOfRows): memory as before; pg a tombstone, the DELETE after the save.
  dropSetsOfRows("w.remove.session", day.client_id, assignmentIds);
  data.assignment_custom_values = data.assignment_custom_values.filter((v) => !assignmentIds.has(v.workout_assignment_id));
  data.workout_assignments = data.workout_assignments.filter((wa) => !assignmentIds.has(wa.id));
  // Its cardio ticks through the sets' door (dropTicksOfEntries): memory as before; pg a tombstone, the DELETE after the save.
  dropTicksOfEntries("w.remove.session", day.client_id, cardioIds);
  data.cardio_entries = (data.cardio_entries ?? []).filter((c) => !cardioIds.has(c.id));
  data.program_days = data.program_days.filter((pd) => pd.id !== day.id);
  getWeek(day.client_id, day.week_number).forEach((d, i) => (d.day_of_week = i + 1));
  persist();
}

/**
 * One-time move from seven weekday slots to sessions (Sept 2026). Days with
 * nothing on them (unbuilt days, rest days) go; the rest keep their order
 * and become Session 1, 2, 3 … of their week. Their exercises, cardio and
 * logged sets stay attached, since the rows themselves stay.
 */
export function migrateDaysToSessions() {
  const data = getData();
  if (data.sessions_migrated) return;
  const withContent = new Set([
    ...data.workout_assignments.map((wa) => wa.program_day_id),
    ...(data.cardio_entries ?? []).map((c) => c.program_day_id),
  ]);
  data.program_days = data.program_days.filter((pd) => withContent.has(pd.id));
  const weeks = new Map<string, ProgramDay[]>();
  for (const pd of data.program_days) {
    const key = `${pd.client_id}:${pd.week_number}`;
    weeks.set(key, [...(weeks.get(key) ?? []), pd]);
  }
  for (const days of weeks.values()) {
    days.sort((a, b) => a.day_of_week - b.day_of_week).forEach((d, i) => (d.day_of_week = i + 1));
  }
  data.sessions_migrated = new Date().toISOString();
  persist();
}

/** Dates (YYYY-MM-DD) the client logged at least one set on: their training days. */
export function trainingDates(sr: SetRows, clientId: number): Set<string> {
  const data = getData();
  sr.need("trainingDates", clientId);
  const dayIds = new Set(data.program_days.filter((pd) => pd.client_id === clientId).map((pd) => pd.id));
  const assignmentIds = new Set(data.workout_assignments.filter((wa) => dayIds.has(wa.program_day_id)).map((wa) => wa.id));
  return new Set(sr.logs.filter((sl) => assignmentIds.has(sl.workout_assignment_id)).map((sl) => sl.logged_at.slice(0, 10)));
}

export function getWeek(clientId: number, week: number): ProgramDay[] {
  // The plan only: a free session the client made is not one of the week's sessions (19 Oct).
  return getData()
    .program_days.filter((pd) => pd.client_id === clientId && pd.week_number === week && !pd.free)
    .sort((a, b) => a.day_of_week - b.day_of_week);
}

// Every week_number this client has, ascending: each week a programme
// spans (a week may have no sessions yet) and any week with sessions.
export function listWeekNumbers(clientId: number): number[] {
  const data = getData();
  const weeks = new Set(data.program_days.filter((pd) => pd.client_id === clientId).map((pd) => pd.week_number));
  for (const p of data.training_programs) {
    if (p.client_id !== clientId) continue;
    for (let i = 0; i < p.total_weeks; i++) weeks.add(p.start_week + i);
  }
  return [...weeks].sort((a, b) => a - b);
}

// A week is published when its sessions are, or, with no sessions yet, when
// its programme is live.
function isWeekPublished(clientId: number, week: number): boolean {
  const days = getWeek(clientId, week);
  if (days.length > 0) return days.every((d) => d.status === "published");
  return getProgramForWeek(clientId, week)?.status === "deployed";
}

// Which week a client is currently looking at by default: the highest
// week_number the coach has actually published. Deliberately NOT tied to
// the calendar — a coach can build (and rebuild) week N+1 as a draft for as
// long as they like while the client keeps seeing week N, and the instant
// they hit deploy, the client's default view flips to the new week. No
// waiting for a date to roll over, no separate "make it live" step.
export function getCurrentWeekNumber(clientId: number): number {
  const deployed = getDeployedProgram(clientId);
  if (deployed) return deployed.start_week + getProgramCurrentWeekIndex(deployed) - 1;
  const weeks = listWeekNumbers(clientId);
  if (weeks.length === 0) return 1;
  const publishedWeeks = weeks.filter((w) => isWeekPublished(clientId, w));
  return publishedWeeks.length > 0 ? Math.max(...publishedWeeks) : weeks[0];
}

// Every week_number the client has that's actually published — unlike
// listWeekNumbers, this excludes a draft program's pre-created (empty,
// unpublished) weeks, which would otherwise show up as a wall of empty
// tabs in the client's own week switcher the moment a coach picks e.g. an
// 8-week program length, well before deploying anything.
export function listPublishedWeekNumbers(clientId: number): number[] {
  return listWeekNumbers(clientId).filter((w) => isWeekPublished(clientId, w));
}

// ---- Training programs: a coach-named, fixed-length (total_weeks) block of
// weeks — see the TrainingProgram doc comment in db.ts for the model. One
// draft at a time per client (matches the admin UI, which only ever offers
// "start a new program" when there isn't one already); any number of past
// deployed programs can accumulate as a client progresses through them. ----

export type TrainingProgram = {
  id: number;
  client_id: number;
  name: string | null;
  start_week: number;
  total_weeks: number;
  status: "draft" | "deployed";
  deployed_at: string | null;
  scheduled_at: string | null;
  phase_removed?: boolean;
  workout_questions?: WorkoutQuestion[];
  /** The Training tab's Columns (2 Dec, Alex; db.ts). */
  table_columns?: ProgramColumns;
};

export function listPrograms(clientId: number): TrainingProgram[] {
  return getData()
    .training_programs.filter((p) => p.client_id === clientId)
    .sort((a, b) => a.start_week - b.start_week);
}

export function findProgramById(programId: number): TrainingProgram | null {
  return getData().training_programs.find((p) => p.id === programId) ?? null;
}

// The programme the client is on now: the latest deployed one that has
// started. A deployed programme whose start was moved into a later week is
// not it (applyDueProgramDeployments turns those back into schedules); the
// latest-start rule alone picked it, so the running programme was listed as
// past and the future one as live.
export function getDeployedProgram(clientId: number): TrainingProgram | null {
  const thisWeek = weekStart(localDateStr());
  const deployed = listPrograms(clientId).filter((p) => p.status === "deployed" && (!p.deployed_at || weekStart(localDayOf(p.deployed_at)) <= thisWeek));
  if (deployed.length === 0) return null;
  return deployed.reduce((latest, p) => (p.start_week > latest.start_week ? p : latest));
}

// ---- What the client can see right now ------------------------------------
// A coach's change is only news to the client if it lands somewhere they
// can see. Editing a draft or a scheduled programme or phase must not
// notify them: the notification for those comes when it goes live.

/** A training week of the programme the client is on now. */
export function clientSeesTrainingWeek(clientId: number, weekNumber: number): boolean {
  const program = getDeployedProgram(clientId);
  return !!program && weekNumber >= program.start_week && weekNumber < program.start_week + program.total_weeks;
}

/** A published session in the programme the client is on now. */
export function clientSeesProgramDay(programDayId: number): boolean {
  const day = getData().program_days.find((pd) => pd.id === programDayId);
  return !!day && day.status === "published" && clientSeesTrainingWeek(day.client_id, day.week_number);
}

export function clientSeesAssignment(assignmentId: number): boolean {
  const assignment = getData().workout_assignments.find((wa) => wa.id === assignmentId);
  return !!assignment && clientSeesProgramDay(assignment.program_day_id);
}

/** A phase that is out (not a draft) and running today. */
export function clientSeesPhase(phaseId: number): boolean {
  const phase = getData().client_phases.find((p) => p.id === phaseId);
  if (!phase || phase.draft) return false;
  const today = localDateStr();
  const d = new Date(`${phase.end_week}T00:00:00`);
  d.setDate(d.getDate() + 6);
  return phase.start_week <= today && localDateStr(d) >= today;
}

export function getDraftProgram(clientId: number): TrainingProgram | null {
  return listPrograms(clientId).find((p) => p.status === "draft") ?? null;
}

// A program's total_weeks internal position (1..total_weeks) that "now"
// falls into, by real calendar weeks elapsed since it was deployed —
// clamped to the program's actual length so it never points past the last
// week (a program that's run its full course just stays parked on its
// final week) or before the first.
export function getProgramCurrentWeekIndex(program: TrainingProgram): number {
  return Math.min(Math.max(programWeekNow(program), 1), program.total_weeks);
}

/** The same, unclamped: the programme's week this calendar week falls in, above total_weeks once its weeks have run
    out (21 Oct, Alex: the coach's week rail puts NOW only on a week that really is this one). 1 when not deployed. */
export function programWeekNow(program: TrainingProgram): number {
  if (!program.deployed_at) return 1;
  const start = weekStart(localDayOf(program.deployed_at));
  const now = weekStart(localDateStr());
  const diffDays = Math.round((new Date(`${now}T00:00:00`).getTime() - new Date(`${start}T00:00:00`).getTime()) / 86400000);
  return Math.floor(diffDays / 7) + 1;
}

// The label shown for one of this program's weeks — always "Week N" where N
// is the position WITHIN the program (1..total_weeks), never the underlying
// global week_number, so a client's second program starts back at "Week 1".
// ---- Links in coach messages ----------------------------------------------
// A message can point at one thing in the client's app (messageLinks.ts).
// Only what the client can actually open is offered: the live programme's
// weeks up to this one (later weeks are locked in their app), food diary
// days they logged recently, the check-ins they are asked for, their
// progress pictures.

const sessionTitle = (day: ProgramDay) => day.label?.trim() || `Session ${day.day_of_week}`;
const shortDay = (iso: string) => dayWords(iso, { weekday: "short" });

/** The weeks of the live programme the client can open: its first up to this one. */
function linkableWeeks(clientId: number): { program: TrainingProgram; weeks: number[] } | null {
  const program = getDeployedProgram(clientId);
  if (!program) return null;
  const upTo = program.start_week + getProgramCurrentWeekIndex(program) - 1;
  const weeks: number[] = [];
  for (let w = program.start_week; w <= upTo; w++) weeks.push(w);
  return { program, weeks };
}

export type LinkTargets = {
  /** Newest week first. */
  training: { week: number; label: string; sessions: { dayId: number; title: string; exercises: { assignmentId: number; name: string }[] }[] }[];
  /** The days with food logged in the last two weeks, newest first. */
  foodDays: { date: string; label: string }[];
  nutrition: boolean;
  checkins: ("daily" | "weekly" | "monthly")[];
  photos: boolean;
};

export function listMessageLinkTargets(food: FoodRows, clientId: number): LinkTargets {
  const data = getData();
  const span = linkableWeeks(clientId);
  const training = span
    ? span.weeks
        .map((week) => ({
          week,
          label: programWeekLabel(span.program, week),
          sessions: getWeek(clientId, week).map((day) => ({
            dayId: day.id,
            title: sessionTitle(day),
            exercises: getAssignmentsForDay(day.id).map((a) => ({ assignmentId: a.id, name: a.exercise_name ?? "Exercise" })),
          })),
        }))
        .filter((w) => w.sessions.length > 0)
        .reverse()
    : [];
  const today = localDateStr();
  const from = (() => {
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() - 14);
    return localDateStr(d);
  })();
  food.need("listMessageLinkTargets", clientId, { from, to: today }, ["entries"]);
  const foodDays = [...new Set(food.entries.filter((e) => e.client_id === clientId && e.date >= from && e.date <= today).map((e) => e.date))]
    .sort()
    .reverse()
    .map((date) => ({ date, label: shortDay(date) }));
  const checkins: ("daily" | "weekly" | "monthly")[] = [];
  if (listMetricDefinitions(clientId, "daily").filter(deployedToClient).length) checkins.push("daily");
  if (listMetricDefinitions(clientId, "weekly").filter(deployedToClient).length) checkins.push("weekly");
  if (listMonthlyMetricsAsked(clientId).length) checkins.push("monthly");
  return {
    training,
    foodDays,
    nutrition: !!getNutritionGoalsSummary(clientId).trainingKcal,
    checkins,
    photos: listPhotoSlots(clientId).length > 0,
  };
}

/**
 * A link in words, and whether the client can still open it. Worked out when
 * shown, not when sent: a renamed session reads its new name, and a deleted
 * exercise says it is gone rather than leading nowhere.
 */
export function describeMessageLink(food: FoodRows, clientId: number, link: MessageLink): LinkView {
  const data = getData();
  const view = (area: LinkView["area"], label: string, week: number | null = null, gone = false, removed = false): LinkView => ({ link, area, label, week, gone, removed });
  switch (link.kind) {
    case "session":
    case "exercise": {
      const day = data.program_days.find((d) => d.id === link.dayId && d.client_id === clientId);
      if (!day) return view("Training", link.kind === "exercise" ? "An exercise that has since been removed" : "A session that has since been removed", null, true, true);
      const span = linkableWeeks(clientId);
      const open = !!span && span.weeks.includes(day.week_number);
      const weekLabel = span && span.program.start_week <= day.week_number ? programWeekLabel(span.program, day.week_number) : `Week ${day.week_number}`;
      const where = `${sessionTitle(day)}, ${weekLabel}`;
      if (link.kind === "session") return view("Training", where, day.week_number, !open);
      const a = data.workout_assignments.find((w) => w.id === link.assignmentId && w.program_day_id === day.id);
      if (!a) return view("Training", `An exercise in ${where}, since removed`, day.week_number, true, true);
      const name = data.exercises.find((e) => e.id === a.exercise_id)?.name ?? a.custom_name ?? "Exercise";
      return view("Training", `${name} · ${where}`, day.week_number, !open);
    }
    case "nutrition":
      return view("Nutrition", "Nutrition targets");
    case "food": {
      if (!link.meal) return view("Nutrition", `Food diary · ${shortDay(link.date)}`);
      const meal = listFoodMeals(food, clientId, link.date).find((m) => m.id === link.meal);
      return view("Nutrition", `${meal?.label ?? "A meal"} · ${shortDay(link.date)}`);
    }
    case "checkin": {
      const what = link.section === "daily" ? "Daily check-in" : link.section === "monthly" ? "Monthly check-in" : "Weekly check-in";
      if (!link.period) return view("Lifestyle", what);
      if (link.section === "monthly") return view("Lifestyle", `${what} · ${monthWords(link.period)}`);
      return view("Lifestyle", link.section === "daily" ? `${what} · ${shortDay(link.period)}` : `${what} · week of ${shortDay(link.period)}`);
    }
    case "photos":
      return view("Lifestyle", link.period ? `Shape update · ${shortDay(link.period)}` : "Shape update");
  }
}

/**
 * The exact thing a coach's notification is about, as a message link, when it is one (24 Oct, Alex: a link lands on
 * its thing, notifications too): a training change on a session (its key `training:{day}`), a video asked for on an
 * exercise (`video-ask:{row}`). A note about a programme or a phase (a week added, a new plan, a phase note) is no
 * session: null, and its tab opens as before. The key says which, never the ref alone: ids are counted per table, so a
 * programme's id can be a session's too.
 */
export function notificationLink(clientId: number, n: { action_tab: string | null; action_ref: number | null; dedupe_key: string | null }): LinkView | null {
  if (n.action_tab !== "training" || n.action_ref == null || !n.dedupe_key) return null;
  const ask = /^video-ask:(\d+):/.exec(n.dedupe_key);
  // A training link: no food read (describeMessageLink reads food only for a food link).
  if (ask) return describeMessageLink(noFoodRows("page.client"), clientId, { kind: "exercise", dayId: n.action_ref, assignmentId: Number(ask[1]) });
  if (/^training:\d+:/.test(n.dedupe_key)) return describeMessageLink(noFoodRows("page.client"), clientId, { kind: "session", dayId: n.action_ref });
  return null;
}

export function programWeekLabel(program: TrainingProgram, weekNumber: number): string {
  return `Week ${weekNumber - program.start_week + 1}`;
}

export function createProgram(clientId: number, name: string, totalWeeks: number, startWeek: number): TrainingProgram {
  const data = getData();
  const program: TrainingProgram = {
    id: allocId("training_programs"),
    client_id: clientId,
    name: name.trim() || null,
    start_week: startWeek,
    total_weeks: totalWeeks,
    status: "draft",
    deployed_at: null,
    scheduled_at: null,
  };
  data.training_programs.push(program);
  persist();
  return program;
}

export function renameProgram(sr: SetRows, programId: number, name: string) {
  const data = getData();
  const program = data.training_programs.find((p) => p.id === programId);
  if (!program) return;
  program.name = name.trim() || null;
  persist();
  syncProgramPhase(sr, programId, false);
}

export function deployProgram(sr: SetRows, programId: number) {
  const data = getData();
  const program = data.training_programs.find((p) => p.id === programId);
  if (!program) return;
  program.status = "deployed";
  program.deployed_at = new Date().toISOString();
  program.scheduled_at = null;
  for (let i = 0; i < program.total_weeks; i++) publishWeek(program.client_id, program.start_week + i);
  persist();
  syncProgramPhase(sr, programId);
  logCoachActivity(program.client_id, `Your coach published a new plan${program.name ? `: ${program.name}` : ""}. Check it out`, {
    kind: "programme",
    actionTab: "training",
    actionLabel: "See the week",
    actionRef: program.id,
  });
}

export function scheduleProgramDeploy(sr: SetRows, programId: number, scheduledAt: string | null) {
  const data = getData();
  const program = data.training_programs.find((p) => p.id === programId);
  if (!program) return;
  program.scheduled_at = scheduledAt;
  persist();
  syncProgramPhase(sr, programId);
}

// Deletes a draft program and every one of its (still-empty-or-not)
// program_days — mirrors the old removeWeek's append-only-history stance:
// only ever called on a draft, never a deployed program, so this can't
// leave a gap the client would ever have seen.
// Copies Week 1's day labels + exercise assignments into another week of
// the same program (which must already have its skeleton) — it's the same
// program, so every week starts as a copy of the template the coach
// already built rather than a blank slate they'd have to rebuild N times.
// Never copies set_logs, so the target week always starts unlogged. A
// one-time copy at the moment a week is added, not a live link — editing
// Week 1 afterward doesn't retroactively touch weeks already copied from it,
// so a deliberately different deload/taper week elsewhere is never
// silently overwritten.
function copyWeekOneInto(clientId: number, startWeek: number, toWeek: number) {
  const fromDays = getWeek(clientId, startWeek);
  fromDays.forEach((fromDay) => {
    const toDay = sessionAt(clientId, toWeek, fromDay.day_of_week, true);
    if (!toDay) return;
    if (fromDay.label) setDayLabel(toDay.id, fromDay.label);
    getAssignmentsForDay(fromDay.id).forEach((a) => {
      const row = addExerciseToDay(toDay.id, a.exercise_id, a.sets, a.reps, a.target_weight_kg, a.rpe_target, a.tempo, a.notes);
      // When the coach typed the weight and their own figure beside a raise come with it (24 Nov): without them a raised
      // figure on the copy reads as the coach's own, which the weight rule never takes back, and a set from before the
      // coach typed the weight can raise it.
      if (a.target_set_at) row.target_set_at = a.target_set_at;
      if (a.coach_kg !== undefined) row.coach_kg = a.coach_kg;
    });
  });
}

// Grows (never shrinks — nothing here ever deletes a built week's content)
// a draft program's length. Each newly-added week starts as a copy of
// Week 1 (see copyWeekOneInto) rather than blank, so setting a program to
// 12 weeks after building out Week 1 gives 12 working weeks to start
// adjusting from, not 11 empty ones. Requesting a number no bigger than
// the current length is just a no-op.
// New weeks start as copies of week 1 unless `seedFromWeekOne` is false, in
// which case they are bare: no sessions yet.
export function updateProgramTotalWeeks(sr: SetRows, programId: number, requestedTotal: number, seedFromWeekOne = true) {
  const data = getData();
  const program = data.training_programs.find((p) => p.id === programId);
  if (!program) return;
  const newTotal = Math.max(program.total_weeks, Math.max(1, Math.floor(requestedTotal) || 1));
  if (newTotal === program.total_weeks) return;
  // Weeks are numbered once per client, so the weeks this programme grows
  // into may already be another programme's. Everything after this one moves
  // up first; without that the two programmes shared those weeks' sessions,
  // and one showed the other's exercises, logged sets and skip reasons.
  const oldLast = program.start_week + program.total_weeks - 1;
  const newLast = program.start_week + newTotal - 1;
  const nextTaken = Math.min(
    ...data.training_programs.filter((p) => p.client_id === program.client_id && p.id !== program.id && p.start_week > oldLast).map((p) => p.start_week),
    ...data.program_days.filter((pd) => pd.client_id === program.client_id && pd.week_number > oldLast).map((pd) => pd.week_number),
    Infinity
  );
  if (nextTaken <= newLast) {
    const shift = newLast - nextTaken + 1;
    data.training_programs.forEach((p) => {
      if (p.client_id === program.client_id && p.id !== program.id && p.start_week > oldLast) p.start_week += shift;
    });
    data.program_days.forEach((pd) => {
      if (pd.client_id === program.client_id && pd.week_number > oldLast) pd.week_number += shift;
    });
    // Rows moved weeks: which is later than which is the weight rule's to read again (runProgressPass).
    markProgressClient(program.client_id);
  }
  for (let i = program.total_weeks; i < newTotal; i++) {
    const weekNumber = program.start_week + i;
    if (seedFromWeekOne && weekNumber !== program.start_week) copyWeekOneInto(program.client_id, program.start_week, weekNumber);
  }
  program.total_weeks = newTotal;
  persist();
  syncProgramPhase(sr, programId);
}

// Removes one week (1-based index within the programme) and closes the gap:
// every later week moves up one, so a six-week programme minus week 3 is a
// five-week programme whose old week 4 is now week 3. The week's days, their
// exercises, logged sets and custom values go with it. The last remaining
// week can't be removed; delete the programme for that.
export function removeProgramWeek(sr: SetRows, programId: number, weekIndex: number) {
  const data = getData();
  const program = data.training_programs.find((p) => p.id === programId);
  if (!program) return;
  if (program.total_weeks <= 1) return;
  if (weekIndex < 1 || weekIndex > program.total_weeks) return;
  const weekNumber = program.start_week + weekIndex - 1;
  const lastWeekNumber = program.start_week + program.total_weeks - 1;

  const dayIds = new Set(
    data.program_days.filter((pd) => pd.client_id === program.client_id && pd.week_number === weekNumber).map((pd) => pd.id)
  );
  const assignmentIds = new Set(
    data.workout_assignments.filter((wa) => dayIds.has(wa.program_day_id)).map((wa) => wa.id)
  );
  keepSessions(sr, dayIds);
  dropSetsOfRows("w.remove.programWeek", program.client_id, assignmentIds);
  data.assignment_custom_values = data.assignment_custom_values.filter((v) => !assignmentIds.has(v.workout_assignment_id));
  data.workout_assignments = data.workout_assignments.filter((wa) => !assignmentIds.has(wa.id));
  data.program_days = data.program_days.filter((pd) => !dayIds.has(pd.id));

  // Shift the weeks after it down by one so the programme stays contiguous.
  data.program_days.forEach((pd) => {
    if (pd.client_id === program.client_id && pd.week_number > weekNumber && pd.week_number <= lastWeekNumber) {
      pd.week_number -= 1;
    }
  });
  program.total_weeks -= 1;
  persist();
  syncProgramPhase(sr, programId);
}

export function removeProgram(sr: SetRows, programId: number) {
  const data = getData();
  const program = data.training_programs.find((p) => p.id === programId);
  if (!program) return;
  for (let i = 0; i < program.total_weeks; i++) removeWeek(sr, program.client_id, program.start_week + i);
  data.training_programs = data.training_programs.filter((p) => p.id !== programId);
  data.client_phases = data.client_phases.filter((ph) => ph.program_id !== programId);
  persist();
}

// Called once per request (from the root layout, so it runs regardless of
// which route loads next) — deploys any program whose scheduled time has
// passed, standing in for a push notification (via the coach_activity log
// deployProgram writes) without needing any background infrastructure.
/**
 * Programmes of one client that overlap on the same week numbers (from before
 * growing a programme moved the ones after it) are pulled apart: the earlier
 * one, the live one on a tie, keeps the weeks and their sessions; the later
 * one moves to free weeks and starts them empty. Nothing is deleted.
 */
function separateOverlappingPrograms() {
  const data = getData();
  let changed = false;
  const clientIds = [...new Set(data.training_programs.map((p) => p.client_id))];
  for (const clientId of clientIds) {
    const mine = data.training_programs
      .filter((p) => p.client_id === clientId)
      .sort((a, b) => a.start_week - b.start_week || (a.status === "deployed" ? -1 : 0) - (b.status === "deployed" ? -1 : 0) || a.id - b.id);
    let taken = 0;
    for (const p of mine) {
      if (p.start_week <= taken) {
        const dayWeeks = data.program_days.filter((pd) => pd.client_id === clientId).map((pd) => pd.week_number);
        const free = Math.max(taken, ...mine.map((q) => q.start_week + q.total_weeks - 1), ...dayWeeks) + 1;
        p.start_week = free;
        changed = true;
      }
      taken = Math.max(taken, p.start_week + p.total_weeks - 1);
    }
  }
  if (changed) persist();
}

/**
 * The sets applyDueProgramDeployments reads (quest 10, the fetch before it with SETS_STORE=pg): every set when the weight
 * rule's pass is a full one, else the clients of its rescheduling check, of every live session, of the rule's marks and
 * of the open phases taking on a week.
 */
export function dueSetScope(): { all: boolean; clients: number[] } {
  // Memory mode reads the store whole either way (setsForDueJobNow): no clients to name on a full pass.
  if (!SETS_PG && progressPassFullNow()) return { all: true, clients: [] };
  const pass = progressPassScope();
  // With SETS_STORE=pg the clients are named on a full pass too: the job falls back to them when every set can't be read.
  const data = getData();
  const clients = new Set<number>(pass.clients);
  const thisWeek = weekStart(localDateStr());
  for (const p of data.training_programs) if (p.status === "deployed" && p.deployed_at && weekStart(localDayOf(p.deployed_at)) > thisWeek) clients.add(p.client_id);
  // A programme going live now (deployProgram: its phase may end an open one before it, which copies weeks).
  const now = new Date().toISOString();
  for (const p of data.training_programs) if (p.status === "draft" && p.scheduled_at && p.scheduled_at <= now) clients.add(p.client_id);
  // A programme given its phase now (syncProgramPhase, the same).
  for (const p of data.training_programs) if ((p.status === "deployed" || p.scheduled_at) && !data.client_phases.some((ph) => ph.program_id === p.id)) clients.add(p.client_id);
  for (const d of data.program_days) if (d.session_started_at && !d.session_ended_at) clients.add(d.client_id);
  for (const c of openPhaseClients()) clients.add(c);
  return { all: pass.full, clients: [...clients] };
}

/**
 * `sr`: the sets it reads (dueSetScope); `covers`: the clients it holds whole when it is not every set (SETS_STORE=pg's
 * fetch of the named clients; the weight rule's pass then runs on those alone, runProgressPassPg). The promise is the
 * 12 h job's discards (pg mode; memory mode's are done at once).
 */
export function applyDueProgramDeployments(sr: SetRows, covers: ReadonlySet<number> | null = null): Promise<void> {
  migrateDaysToSessions();
  separateOverlappingPrograms();
  detachStrayEntryClients();
  const data = getData();
  const now = new Date().toISOString();
  // A deployed programme whose start was moved into a later week before
  // anything was logged in it is a schedule again: it goes live on that
  // week, like any other. (updateClientPhase does this from now on; this
  // mends the ones it did not.)
  const thisWeek = weekStart(localDateStr());
  let rescheduled = false;
  for (const p of data.training_programs) {
    if (p.status !== "deployed" || !p.deployed_at || weekStart(localDayOf(p.deployed_at)) <= thisWeek) continue;
    if (programLoggedWeekIndexes(sr, p.id).length > 0) continue;
    p.status = "draft";
    p.scheduled_at = p.deployed_at;
    p.deployed_at = null;
    rescheduled = true;
  }
  if (rescheduled) persist();
  const due = data.training_programs.filter((p) => p.status === "draft" && p.scheduled_at && p.scheduled_at <= now);
  due.forEach((program) => deployProgram(sr, program.id));
  const stale = endStaleSessions(sr);
  // Mends training phases whose draft flag and programme disagree (see
  // alignPhaseDraft); a no-op once they agree.
  let realigned = false;
  for (const phase of data.client_phases) {
    if (phase.track !== "training" || !phase.program_id) continue;
    const program = data.training_programs.find((p) => p.id === phase.program_id);
    if (program && alignPhaseDraft(phase, program)) realigned = true;
  }
  if (realigned) persist();

  // The resets' mends and every logged row's weight rule, on the exercises something touched since the last pass, and
  // in full at start and once a day (17 Nov, mission 2; runProgressPass).
  runProgressPass(sr, covers);

  // Programmes that went live or were scheduled before phases existed get
  // their Plan-tab phase now. syncProgramPhase is a no-op once it exists.
  data.training_programs
    .filter((p) => (p.status === "deployed" || p.scheduled_at) && !data.client_phases.some((ph) => ph.program_id === p.id))
    .forEach((p) => syncProgramPhase(sr, p.id));

  // Training phases drawn on the Plan tab before phases and programmes were
  // linked: give each upcoming one its draft, so it can be built. Past ones
  // are history and stay as they are.
  data.client_phases
    .filter((ph) => ph.track === "training" && !ph.program_id && ph.end_week >= thisWeek)
    .forEach((ph) => {
      const weeks = Math.max(
        1,
        Math.round((new Date(`${ph.end_week}T00:00:00`).getTime() - new Date(`${ph.start_week}T00:00:00`).getTime()) / (7 * 86400000)) + 1
      );
      const existingWeeks = listWeekNumbers(ph.client_id);
      const startWeek = (existingWeeks.length > 0 ? Math.max(...existingWeeks) : 0) + 1;
      ph.program_id = createProgram(ph.client_id, ph.name, weeks, startWeek).id;
      persist();
    });

  // Repair for weeks added to a deployed programme before addProgramWeekAction
  // published them: any draft day inside a deployed programme's range is
  // published. Idempotent and cheap, so it rides along on every request.
  let healed = false;
  data.training_programs
    .filter((p) => p.status === "deployed")
    .forEach((p) => {
      const last = p.start_week + p.total_weeks - 1;
      data.program_days.forEach((pd) => {
        if (pd.client_id === p.client_id && pd.week_number >= p.start_week && pd.week_number <= last && pd.status !== "published") {
          pd.status = "published";
          healed = true;
        }
      });
    });
  if (healed) persist();
  // Phases with no end take on this week (26 Oct).
  extendOpenPhases(sr);
  return stale;
}

/**
 * Phases with no end (26 Oct, Alex: "always adds a week once the current one finishes"): each Monday a running one
 * takes on the new week. Lifestyle and Nutrition just go on (their metrics and targets carry on). A training one's
 * programme gets the week as a copy of the week before ("week by week, the numbers depending on what was done the
 * previous week"): copyProgramWeek, then that week's logged lifts run through the weight rule (progressTargetFromLogs),
 * so each weight goes up to what was lifted or stays. A draft, or one not started, waits. Returns the weeks added.
 */
/** A phase one week longer: a training one's programme takes that week as a copy of its last, its weights moved on by
    what was lifted in it (the weight rule), and published when the programme is live. */
function extendPhaseOneWeek(sr: SetRows, ph: ClientPhase) {
  const data = getData();
  const before = ph.end_week;
  const program = ph.track === "training" && ph.program_id ? data.training_programs.find((p) => p.id === ph.program_id) : null;
  if (program) {
    const last = program.start_week + program.total_weeks - 1;
    updateProgramTotalWeeks(sr, program.id, program.total_weeks + 1, false);
    copyProgramWeek(sr, program.client_id, last, last + 1);
    if (program.status === "deployed") publishWeek(program.client_id, last + 1);
    const lastDays = new Set(data.program_days.filter((pd) => pd.client_id === program.client_id && pd.week_number === last).map((pd) => pd.id));
    sr.need("extendPhaseOneWeek", program.client_id);
    const logged = new Set(sr.logs.map((l) => l.workout_assignment_id));
    for (const wa of data.workout_assignments) if (lastDays.has(wa.program_day_id) && logged.has(wa.id)) progressTargetFromLogs(sr, wa.id);
    // The programme's phase follows its weeks (syncProgramPhase); one it did not move goes on by hand.
    if (ph.end_week === before) ph.end_week = addDaysIso(before, 7);
  } else {
    ph.end_week = addDaysIso(before, 7);
  }
}

/** The clients extendOpenPhases would take on a week for now (its own test, for the fetch before it). */
export function openPhaseClients(): number[] {
  const thisMonday = weekStart(localDateStr());
  return [...new Set(getData().client_phases.filter((ph) => ph.open_ended && !ph.draft && ph.start_week <= thisMonday && ph.end_week < thisMonday).map((ph) => ph.client_id))];
}

export function extendOpenPhases(sr: SetRows): number {
  const data = getData();
  const thisMonday = weekStart(localDateStr());
  let added = 0;
  for (const ph of data.client_phases) {
    if (!ph.open_ended || ph.draft || ph.start_week > thisMonday) continue;
    for (let guard = 0; ph.end_week < thisMonday && guard < 104; guard++) {
      extendPhaseOneWeek(sr, ph);
      added++;
    }
  }
  if (added) persist();
  return added;
}

/** A phase with no end, or back to its dates (26 Oct). Ending it keeps the weeks it has run so far. */
export async function setPhaseOpenEnded(phaseId: number, open: boolean) {
  const ph = getData().client_phases.find((p) => p.id === phaseId);
  if (!ph || !!ph.open_ended === open) return;
  if (open) ph.open_ended = true;
  else delete ph.open_ended;
  persist();
  // The sets of every client whose open phase takes on a week now, fetched first (quest 10).
  if (open) extendOpenPhases(await fetchSetsForClients("action.training", openPhaseClients()));
}

/**
 * A new phase on a track whose open-ended phase is running (26 Oct): that one ends the week before the new one starts,
 * keeping its weeks, so the two never overlap. Returns the phase it ended, if any.
 */
export function endOpenPhaseBefore(sr: SetRows, clientId: number, track: PhaseTrack, newStart: string, exceptId?: number): ClientPhase | null {
  const data = getData();
  const monday = weekStart(newStart);
  const open = data.client_phases.find((p) => p.client_id === clientId && p.track === track && p.open_ended && p.id !== exceptId && p.start_week < monday);
  if (!open) return null;
  const lastWeek = addDaysIso(monday, -7);
  // Its weeks run on up to the new one at once (27 Oct, Alex: "we add 6 weeks automatically with the exercises and
  // all"): each a copy of the week before, as each Monday would have made it, so the programme is whole to its end.
  for (let guard = 0; open.end_week < lastWeek && guard < 104; guard++) extendPhaseOneWeek(sr, open);
  delete open.open_ended;
  if (open.end_week > lastWeek) open.end_week = lastWeek < open.start_week ? open.start_week : lastWeek;
  persist();
  return open;
}

// Same lazy-catch-up pattern as applyDueProgramDeployments (no background
// job runner in this app), but turns getDueItems() into reminder rows on the
// notification feed. dedupeKey is scoped to the due item's own period (day,
// week, or photo period) so it only fires once per rollover, not once per
// request — logCoachActivity no-ops if that key already exists.
//
// Since quest 7 it fetches the notes it reads first (the clients with an unread reminder, then those clients' keys and
// unread reminders), then works as before; it writes only the keys missing (memory mode did nothing for the others
// anyway), so with NOTES_STORE=pg a minute's tick queues no op for a reminder already there. One tick at a time: one
// still running when the next is due makes the next skip.
let remindersRunning = false;
export async function runClientReminders(): Promise<void> {
  if (remindersRunning) return;
  remindersRunning = true;
  try {
    await applyDueClientReminders();
  } finally {
    remindersRunning = false;
  }
}
async function applyDueClientReminders() {
  const data = getData();
  const today = localDateStr();
  const weekKey = weekStart(today);

  // Not driven off data.clients — a client can have tracker/measurement/photo
  // setup (and so due items) without a row there yet, same as every other
  // client-scoped read in this file that just takes a clientId. Instead,
  // scope to whichever client ids actually have coach-configured items to be
  // due in the first place — the same tables getDueItems() itself gates on.
  const clientIds = new Set<number>([
    ...data.metric_definitions.map((d) => d.client_id),
    ...data.measurement_fields.map((f) => f.client_id),
    ...data.photo_slots.map((s) => s.client_id),
  ]);

  // A reminder ticks itself off once it is no longer due: the check-in was
  // done, or its day, week or photo period has passed. So clients with an
  // unread reminder are looked at too, whatever they have set up now.
  for (const id of await fetchUnreadReminderClients("job.reminders.unread")) clientIds.add(id);
  // Never the example client (25 Nov, Alex; lib/exampleClient.ts): nobody is there to be reminded.
  for (const c of data.clients) if (c.example) clientIds.delete(c.id);

  // Each client's newest check-in periods fetched first (quest 9), then their due items and keys, worked out as before.
  const ck = await fetchDueCheckIns([...clientIds], "job.reminders", dueCheckInDefIds);
  const due = [...clientIds].map((clientId) => {
    const items = getDueItems(ck, clientId).map((item) => ({ item, dedupeKey: reminderKey(item.id, clientId, today, weekKey) }));
    return { clientId, items };
  });
  const state = await fetchReminderState(
    [...clientIds],
    due.flatMap((d) => d.items.map((i) => ({ clientId: d.clientId, key: i.dedupeKey }))),
    "job.reminders.state"
  );

  // Each client's reminders to add and those to tick off, worked out first, then written by the door (in memory mode
  // through logCoachActivity, client by client, as before; with NOTES_STORE=pg as a few statements, never the outbox).
  // Worked out before the writes: a new reminder's key is due, so it is never one of the tick-offs.
  const plans = due.map(({ clientId, items }) => {
    const dueKeys = new Set<string>();
    const add: { message: string; dedupeKey: string }[] = [];
    items.forEach(({ item, dedupeKey }) => {
      dueKeys.add(dedupeKey);
      if (!getClientPreferences(clientId).checkin_reminders) return;
      // A key there already, read or not: nothing to do (logCoachActivity's own duplicate check, asked first).
      if (state.exists(clientId, dedupeKey)) return;
      add.push({ message: `${item.label}: ${item.detail}`, dedupeKey });
    });
    const off = state.unread(clientId).filter((a) => !dueKeys.has(a.dedupe_key)).map((a) => a.id);
    return { clientId, add, off };
  });
  const cleared = await writeReminderTick(plans, (clientId, message, dedupeKey) => logCoachActivity(clientId, message, { kind: "reminder", dedupeKey }));
  if (cleared) persist();
}

/** A due item's reminder key: scoped to its day, week, month or photo period (the job's rule, one place since 19 Nov). */
function reminderKey(itemId: string, clientId: number, today: string, weekKey = weekStart(today)): string {
  const periodKey =
    itemId === "weekly"
      ? weekKey
      : itemId === "monthly"
      ? monthStart(today)
      : itemId === "photos"
      ? photoSheetFor(clientId, today) ?? today
      : today;
  return `reminder:${itemId}:${clientId}:${periodKey}`;
}

/** The reminder items, by the ids getDueItems gives them. */
const REMINDER_ITEMS = ["daily", "weekly", "monthly", "measurements", "photos"] as const;

/**
 * Every key the minute job still counts as its own (19 Nov, the nightly clean-up): for each client who could have
 * something due (the tables getDueItems gates on, and every client), the key of the period each item is in now, and
 * every due item's key, as the job works them out. The job sends a key again once no row holds it, read or not, so
 * none of these is ever pruned: a photo sheet open past 30 days, a monthly one near its month's end, a check-in done
 * and then taken back. A key of a period that is over is never asked again.
 */
function keysInPlayClients(): Set<number> {
  const data = getData();
  return new Set<number>([
    ...data.metric_definitions.map((d) => d.client_id),
    ...data.measurement_fields.map((f) => f.client_id),
    ...data.photo_slots.map((s) => s.client_id),
    ...data.clients.map((c) => c.id),
  ]);
}
function reminderKeysInPlay(ck: CheckInRows, clientIds: Set<number>): ReminderPair[] {
  const today = localDateStr();
  const weekKey = weekStart(today);
  const pairs: ReminderPair[] = [];
  for (const clientId of clientIds) {
    const keys = new Set<string>(REMINDER_ITEMS.map((id) => reminderKey(id, clientId, today, weekKey)));
    for (const item of getDueItems(ck, clientId)) keys.add(reminderKey(item.id, clientId, today, weekKey));
    for (const key of keys) pairs.push({ clientId, key });
  }
  return pairs;
}

/**
 * The day from which a photo reminder's key stays (19 Nov, the review): a new start date or rhythm hands the open sheet
 * back to the calendar (resetPhotoOpenSheet), which on any day from now opens one at most a sheet's length back (six
 * weeks, a month), so a key of that day or later could be the job's again.
 */
function photoKeysFrom(today: string): string {
  const days = Math.max(31, 7 * Math.max(...Object.values(PHOTO_WEEKS_PER_SHEET)));
  const [y, m, d] = today.split("-").map(Number);
  return localDateStr(new Date(y, m - 1, d - days));
}

/**
 * The nightly clean-up of old read reminders (19 Nov, Alex: "lets go with your suggestion"; notes/prune.ts): read and
 * over 30 days old, but never a key in play, nor a photo key the calendar could open again. Never beside a minute tick
 * (it waits up to a minute for one to end, and the ticks skip while it runs), so the keys it keeps are the ones the
 * next tick works from. The keys are worked out at once on the main thread (every client's due items: a few ms a
 * hundred clients, at 04:30). How many went, or null when it didn't run (a tick that wouldn't end, a clean-up already
 * running).
 */
// Once a local day (19 Nov proof): a second clean-up the same day, or one asked while another runs, does nothing.
let prunedOn: string | null = null;
export async function runReminderPrune(): Promise<number | null> {
  const day = localDateStr();
  if (prunedOn === day) return null;
  prunedOn = day;
  for (let i = 0; remindersRunning && i < 120; i++) await new Promise((r) => setTimeout(r, 500));
  if (remindersRunning) return null;
  remindersRunning = true;
  try {
    // The newest check-in periods fetched first (quest 9), then the keys worked out at once, as before.
    const clientIds = keysInPlayClients();
    const ck = await fetchDueCheckIns([...clientIds], "job.reminders.prune", dueCheckInDefIds);
    return await pruneReadReminders(reminderKeysInPlay(ck, clientIds), { photosFrom: photoKeysFrom(localDateStr()) });
  } finally {
    remindersRunning = false;
  }
}

// Deletes an entire week (days + assignments + their logs). Weeks are
// otherwise append-only — nothing else in this file ever removes one — so
// callers are expected to only allow this for the latest week while it's
// still a draft, to avoid leaving a gap in the sequence.
export function removeWeek(sr: SetRows, clientId: number, week: number) {
  const data = getData();
  // The plan's sessions only: the client's own rogue sessions that week are theirs and stay (20 Oct).
  const dayIds = new Set(
    data.program_days.filter((pd) => pd.client_id === clientId && pd.week_number === week && !pd.free).map((pd) => pd.id)
  );
  const assignmentIds = new Set(
    data.workout_assignments.filter((wa) => dayIds.has(wa.program_day_id)).map((wa) => wa.id)
  );
  const cardioIds = new Set((data.cardio_entries ?? []).filter((c) => dayIds.has(c.program_day_id)).map((c) => c.id));
  keepSessions(sr, dayIds);
  dropSetsOfRows("w.remove.week", clientId, assignmentIds);
  data.assignment_custom_values = data.assignment_custom_values.filter((v) => !assignmentIds.has(v.workout_assignment_id));
  data.workout_assignments = data.workout_assignments.filter((wa) => !assignmentIds.has(wa.id));
  dropTicksOfEntries("w.remove.week", clientId, cardioIds);
  data.cardio_entries = (data.cardio_entries ?? []).filter((c) => !cardioIds.has(c.id));
  data.program_days = data.program_days.filter((pd) => !dayIds.has(pd.id));
  persist();
}

export function getAssignmentsForDay(programDayId: number): WorkoutAssignment[] {
  const data = getData();
  return data.workout_assignments
    .filter((wa) => wa.program_day_id === programDayId)
    .sort((a, b) => a.order_index - b.order_index)
    .map((wa) => assignmentView(wa, data.exercises.find((e) => e.id === wa.exercise_id)));
}

/** A prescription as getAssignmentsForDay hands it out: its exercise's (or variation's) name and demo with it. */
function assignmentView(wa: WorkoutAssignment, exercise: Exercise | undefined): WorkoutAssignment {
  // A variation asked for: its name after the exercise's, its demo first.
  const variation = wa.variation_id != null ? exercise?.variations?.find((v) => v.id === wa.variation_id) ?? null : null;
  return {
    ...wa,
    // Rows written before the note fields existed have them undefined —
    // getData()'s schema patch back-fills missing tables, not missing
    // columns — so they're defaulted on the way out.
    demo_url: wa.demo_url ?? null,
    note_kind: wa.note_kind ?? null,
    note_at: wa.note_at ?? null,
    note_read: wa.note_read ?? false,
    exercise_name: wa.custom_name?.trim() || (exercise ? (variation ? `${exercise.name} · ${variation.name}` : exercise.name) : "Unknown exercise"),
    exercise_video_url: variation ? variation.video_url ?? null : exercise?.video_url ?? null,
  };
}

// ---- One client's training, read once (23 Oct, speed) ------------------------------------------------------------
// The Training tab, Home and the calendar walk every session of a client, and getAssignmentsForDay,
// getLogsForAssignment, listCardioForDay, isCardioDone and getWeek each scan the whole store on every call: per row,
// per session, per week, which made a client's page 0.2–1 s live. trainingIndex groups a client's rows (or every
// client's on a list, for the rail) once, in the store's order, and the *In reads below give exactly what those scans
// give (the same rows, the same order, fresh arrays and objects). Built for one read and never kept, so it can't go
// stale: nothing writes training rows while a page reads. A session or row that isn't in it falls back to the scan.
export type TrainingIndex = {
  /** Each client's sessions, as stored. */
  daysOf: Map<number, ProgramDay[]>;
  dayById: Map<number, ProgramDay>;
  rowsByDay: Map<number, WorkoutAssignment[]>;
  rowIds: Set<number>;
  logsByRow: Map<number, SetLog[]>;
  /** The sets logged on each session, as stored. */
  logsByDay: Map<number, SetLog[]>;
  cardioByDay: Map<number, CardioEntry[]>;
  /** Each indexed cardio entry's session (the first of an id, as find reads it). */
  cardioDay: Map<number, number>;
  /** Every cardio entry with a tick in the view (a read says first whose session it reads: sr.needTicks). */
  ticked: Set<number>;
  /** The library by id, the first of an id as find reads it. */
  exercises: Map<number, Exercise>;
  /** The view its sets came from: each read of logsByRow or logsByDay says first what it reads (needRows). */
  sr: SetRows;
};

export function trainingIndex(sr: SetRows, clients: number | Iterable<number>): TrainingIndex {
  const data = getData();
  const daysOf = new Map<number, ProgramDay[]>();
  for (const id of typeof clients === "number" ? [clients] : clients) daysOf.set(id, []);
  // Its sets are read row by row through the index's readers (logsForAssignmentIn, sessionCompleteIn…), each saying what
  // it reads (sr.needRows), so a coach-wide view holds only the rows the rail reads (sets/rows.ts coachSpans).
  const dayById = new Map<number, ProgramDay>();
  for (const pd of data.program_days) {
    const days = daysOf.get(pd.client_id);
    if (!days) continue;
    days.push(pd);
    if (!dayById.has(pd.id)) dayById.set(pd.id, pd);
  }
  const rowsByDay = new Map<number, WorkoutAssignment[]>();
  const rowIds = new Set<number>();
  const dayOfRow = new Map<number, number>();
  for (const wa of data.workout_assignments) {
    if (!dayById.has(wa.program_day_id)) continue;
    rowIds.add(wa.id);
    if (!dayOfRow.has(wa.id)) dayOfRow.set(wa.id, wa.program_day_id);
    const list = rowsByDay.get(wa.program_day_id);
    if (list) list.push(wa);
    else rowsByDay.set(wa.program_day_id, [wa]);
  }
  const logsByRow = new Map<number, SetLog[]>();
  const logsByDay = new Map<number, SetLog[]>();
  for (const sl of sr.logs) {
    if (!rowIds.has(sl.workout_assignment_id)) continue;
    const list = logsByRow.get(sl.workout_assignment_id);
    if (list) list.push(sl);
    else logsByRow.set(sl.workout_assignment_id, [sl]);
    const day = dayOfRow.get(sl.workout_assignment_id)!;
    const ofDay = logsByDay.get(day);
    if (ofDay) ofDay.push(sl);
    else logsByDay.set(day, [sl]);
  }
  const cardioByDay = new Map<number, CardioEntry[]>();
  const cardioDay = new Map<number, number>();
  for (const c of data.cardio_entries ?? []) {
    if (!dayById.has(c.program_day_id)) continue;
    const list = cardioByDay.get(c.program_day_id);
    if (list) list.push(c);
    else cardioByDay.set(c.program_day_id, [c]);
    if (!cardioDay.has(c.id)) cardioDay.set(c.id, c.program_day_id);
  }
  // The ticks through the sets' door (quest 10, with the sets since 22 Nov): each read of `ticked` says first whose
  // session it reads (sr.needTicks), so a coach-wide view holds only the sessions the rail reads.
  const ticked = new Set(sr.ticks.map((l) => l.cardio_entry_id));
  const exercises = new Map<number, Exercise>();
  for (const e of data.exercises) if (!exercises.has(e.id)) exercises.set(e.id, e);
  return { daysOf, dayById, rowsByDay, rowIds, logsByRow, logsByDay, cardioByDay, cardioDay, ticked, exercises, sr };
}

/** getAssignmentsForDay, read from the index. */
export function assignmentsForDayIn(ix: TrainingIndex, programDayId: number): WorkoutAssignment[] {
  if (!ix.dayById.has(programDayId)) return getAssignmentsForDay(programDayId);
  return [...(ix.rowsByDay.get(programDayId) ?? [])].sort((a, b) => a.order_index - b.order_index).map((wa) => assignmentView(wa, ix.exercises.get(wa.exercise_id)));
}

/** getLogsForAssignment, read from the index. */
export function logsForAssignmentIn(ix: TrainingIndex, workoutAssignmentId: number): SetLog[] {
  if (!ix.rowIds.has(workoutAssignmentId)) return getLogsForAssignment(ix.sr, workoutAssignmentId);
  ix.sr.needRows("logsForAssignmentIn", [workoutAssignmentId]);
  return [...(ix.logsByRow.get(workoutAssignmentId) ?? [])].sort((a, b) => a.set_number - b.set_number);
}

/** listCardioForDay, read from the index. */
export function cardioForDayIn(ix: TrainingIndex, programDayId: number): CardioEntry[] {
  if (!ix.dayById.has(programDayId)) return listCardioForDay(programDayId);
  return [...(ix.cardioByDay.get(programDayId) ?? [])].sort((a, b) => a.order_index - b.order_index);
}

/** isCardioDone, read from the index. */
export function cardioDoneIn(ix: TrainingIndex, entryId: number): boolean {
  const day = ix.cardioDay.get(entryId);
  if (day == null) return isCardioDone(ix.sr, entryId);
  ix.sr.needTicks("cardioDoneIn", [day]);
  return ix.ticked.has(entryId);
}

/** getWeek, read from the index. */
export function weekIn(ix: TrainingIndex, clientId: number, week: number): ProgramDay[] {
  const days = ix.daysOf.get(clientId);
  if (!days) return getWeek(clientId, week);
  return days.filter((pd) => pd.week_number === week && !pd.free).sort((a, b) => a.day_of_week - b.day_of_week);
}

/** isSessionComplete, read from the index. */
export function sessionCompleteIn(ix: TrainingIndex, programDayId: number): boolean {
  if (!ix.dayById.has(programDayId)) return isSessionComplete(ix.sr, programDayId);
  // In the order the scans hand them out, so the checks run as they did.
  const assignments = [...(ix.rowsByDay.get(programDayId) ?? [])].sort((a, b) => a.order_index - b.order_index);
  ix.sr.needRows("sessionCompleteIn", assignments.map((a) => a.id));
  const cardio = cardioForDayIn(ix, programDayId);
  if (cardio.length) ix.sr.needTicks("sessionCompleteIn", [programDayId]);
  if (assignments.length === 0 && cardio.length === 0) return false;
  return (
    assignments.every((a) => {
      const logged = new Set((ix.logsByRow.get(a.id) ?? []).map((l) => l.set_number));
      return Array.from({ length: setsDue(a) }, (_, i) => i + 1).every((n) => logged.has(n));
    }) && cardio.every((c) => ix.ticked.has(c.id))
  );
}

/** getFreeSessions, read from the index. */
export function freeSessionsIn(ix: TrainingIndex, clientId: number, week: number): ProgramDay[] {
  const days = ix.daysOf.get(clientId);
  if (!days) return getFreeSessions(clientId, week);
  return days.filter((pd) => pd.week_number === week && pd.free).sort((a, b) => a.id - b.id);
}

/** laterSameSlotSessions, read from the index. */
export function laterSameSlotSessionsIn(ix: TrainingIndex, programDayId: number): number[] {
  const day = ix.dayById.get(programDayId);
  if (!day) return laterSameSlotSessions(ix.sr, programDayId);
  const program = listPrograms(day.client_id).find((p) => day.week_number >= p.start_week && day.week_number < p.start_week + p.total_weeks);
  if (!program) return [];
  const out: number[] = [];
  for (let week = day.week_number + 1; week < program.start_week + program.total_weeks; week++) {
    // sessionAt without create: the week's session in that place.
    const target = weekIn(ix, day.client_id, week).find((d) => d.day_of_week === day.day_of_week);
    if (!target) continue;
    ix.sr.needRows("laterSameSlotSessionsIn", (ix.rowsByDay.get(target.id) ?? []).map((wa) => wa.id));
    if ((ix.cardioByDay.get(target.id) ?? []).length) ix.sr.needTicks("laterSameSlotSessionsIn", [target.id]);
    const logged = (ix.logsByDay.get(target.id)?.length ?? 0) > 0 || (ix.cardioByDay.get(target.id) ?? []).some((c) => ix.ticked.has(c.id));
    if (!logged) out.push(target.id);
  }
  return out;
}

export function setDayLabel(programDayId: number, label: string) {
  const data = getData();
  const day = data.program_days.find((pd) => pd.id === programDayId);
  if (day) {
    day.label = label;
    persist();
  }
}

// Duplicates one week's programming onto another week of the same client —
// session names, every exercise and its targets. Copies plan only: logged
// sets belong to the week they were performed in. Session N lands on
// session N; the target week grows sessions to match. Skips silently if the
// source week has none.
export function copyProgramWeek(sr: SetRows, clientId: number, fromWeek: number, toWeek: number) {
  if (fromWeek === toWeek) return;
  const data = getData();
  const source = getWeek(clientId, fromWeek);
  if (source.length === 0) return;
  sr.needLogged("copyProgramWeek", clientId);

  for (const src of source) {
    const dest = sessionAt(clientId, toWeek, src.day_of_week, true);
    if (!dest) continue;
    // A session the client has logged on keeps what they did: replacing its rows would strand their sets (20 Oct).
    // Ticked cardio counts as logged too, now that cardio comes along.
    const destRows = new Set(data.workout_assignments.filter((wa) => wa.program_day_id === dest.id).map((wa) => wa.id));
    const destCardio = new Set((data.cardio_entries ?? []).filter((c) => c.program_day_id === dest.id).map((c) => c.id));
    if (sr.logs.some((l) => destRows.has(l.workout_assignment_id)) || sr.ticks.some((l) => destCardio.has(l.cardio_entry_id))) continue;
    dest.label = src.label;
    // Replace rather than append, so copying twice doesn't double the day.
    const replacedIds = [...destRows];
    data.workout_assignments = data.workout_assignments.filter((wa) => wa.program_day_id !== dest.id);
    data.assignment_custom_values = data.assignment_custom_values.filter(
      (v) => !replacedIds.includes(v.workout_assignment_id)
    );

    const srcAssignments = data.workout_assignments
      .filter((wa) => wa.program_day_id === src.id)
      .sort((a, b) => a.order_index - b.order_index);
    for (const wa of srcAssignments) {
      const id = allocId("workout_assignments");
      // The prescription only: what the client did (warm-ups, a swap) stays on the week they did it. The coach's weights
      // come with when they were typed, never a reset (copiedWeights, 23 Oct): what the client lifts from the reset on
      // moves the copies.
      data.workout_assignments.push({ ...copiedWeights(wa), sets_removed: undefined, warmup_sets: undefined, swap: undefined, swap_set_ids: undefined, id, program_day_id: dest.id });
      // Custom columns are part of the plan too, so they come along.
      for (const v of data.assignment_custom_values.filter((v) => v.workout_assignment_id === wa.id)) {
        data.assignment_custom_values.push({
          ...v,
          id: allocId("assignment_custom_values"),
          workout_assignment_id: id,
        });
      }
    }

    // Cardio is part of the session too (20 Oct, Alex: a week's copy left it behind): the target's own goes (nothing ticked,
    // checked above) and the source's prescription comes, without the client's swap.
    data.cardio_entries = (data.cardio_entries ?? []).filter((c) => c.program_day_id !== dest.id);
    for (const c of data.cardio_entries.filter((c) => c.program_day_id === src.id).sort((a, b) => a.order_index - b.order_index)) {
      data.cardio_entries.push({ ...c, ...cardioFieldsCopy(c), swap: undefined, id: allocId("cardio_entries"), program_day_id: dest.id });
    }
  }
  persist();
}

// The programme a given week belongs to, if any: the one whose week span
// covers it. Programmes don't overlap for one client, so at most one matches.
export function getProgramForWeek(clientId: number, week: number): TrainingProgram | null {
  return (
    getData().training_programs.find(
      (p) => p.client_id === clientId && week >= p.start_week && week < p.start_week + p.total_weeks
    ) ?? null
  );
}

// Adds the same prescription to the same session in every later week of the
// programme. A week with fewer sessions grows to that one; a week that
// already has this exercise in that session is left alone, so the coach
// can't double up by ticking the box twice. Returns how many weeks were
// touched.
export function addExerciseToRemainingWeeks(
  programDayId: number,
  exerciseId: number,
  sets: number,
  reps: string,
  targetWeight: number | null,
  rpeTarget: number | null = null,
  tempo: string | null = null,
  notes: string | null = null
): number {
  const data = getData();
  const day = data.program_days.find((pd) => pd.id === programDayId);
  if (!day) return 0;
  const program = getProgramForWeek(day.client_id, day.week_number);
  if (!program) return 0;
  const lastWeek = program.start_week + program.total_weeks - 1;
  let touched = 0;
  for (let week = day.week_number + 1; week <= lastWeek; week++) {
    const target = sessionAt(day.client_id, week, day.day_of_week, true);
    if (!target) continue;
    const already = getData().workout_assignments.some(
      (wa) => wa.program_day_id === target.id && wa.exercise_id === exerciseId
    );
    if (already) continue;
    addExerciseToDay(target.id, exerciseId, sets, reps, targetWeight, rpeTarget, tempo, notes);
    touched += 1;
  }
  return touched;
}

export function addExerciseToDay(
  programDayId: number,
  exerciseId: number,
  sets: number,
  reps: string,
  targetWeight: number | null,
  rpeTarget: number | null = null,
  tempo: string | null = null,
  notes: string | null = null
): StoredAssignment {
  const data = getData();
  const count = data.workout_assignments.filter((wa) => wa.program_day_id === programDayId).length;
  const row: StoredAssignment = {
    id: allocId("workout_assignments"),
    program_day_id: programDayId,
    exercise_id: exerciseId,
    order_index: count,
    sets,
    reps,
    target_weight_kg: targetWeight,
    rpe_target: rpeTarget,
    rest_seconds: null,
    tempo,
    notes,
    demo_url: null,
    note_kind: null,
    note_at: notes ? new Date().toISOString() : null,
    note_read: false,
  };
  data.workout_assignments.push(row);
  persist();
  return row;
}

/** How many sets an exercise has this session (10 Nov, Alex: `− Remove a set`, and Add a set putting one back): a value,
    so sent twice it lands once. Sets past it are deleted; a row under the coach's count remembers how many it is short,
    for their −1. A rogue session has no plan to fall short of: its count is simply this. */
/** `stillOn`: as logSet's (SETS_STORE=pg alone, looked at under the client's lock; false changes nothing). */
export async function setExerciseRows(assignmentId: number, rows: number, stillOn?: () => boolean): Promise<boolean> {
  const data = getData();
  const wa = data.workout_assignments.find((x) => x.id === assignmentId);
  // Nothing to change (answered as before: done).
  if (!wa) return true;
  const day = data.program_days.find((pd) => pd.id === wa.program_day_id);
  const left = Math.max(1, Math.floor(rows));
  const rowPart = () => {
    // Only ever down on a rogue: sets added are the page's until logged, as ever, so the count never jumps past them.
    if (day && isRogue(day)) wa.sets = Math.min(wa.sets, left);
    else if (left < wa.sets) wa.sets_removed = wa.sets - left;
    else delete wa.sets_removed;
  };
  // The sets through the door (quest 10): memory today's order exactly; pg the sets' DELETE first, then the row's count
  // and the rule after the commit (a crash between: the phone sends it again, a value, and it lands once).
  return writeSets(
    "w.set.rows",
    day?.client_id ?? 0,
    () => progressReach(wa),
    (box) => {
      if (SETS_PG && stillOn && !stillOn()) return false;
      if (!SETS_PG) rowPart();
      box.logs = box.logs.filter((sl) => sl.workout_assignment_id !== wa.id || sl.set_number <= left);
      box.persist();
      return true;
    },
    {
      afterCommit: (done, view) => {
        if (!done) return;
        if (SETS_PG) {
          rowPart();
          markProgressClient(day?.client_id ?? 0);
          persist();
        }
        progressTargetFromLogs(view, wa.id);
      },
    }
  );
}

export function removeAssignment(sr: SetRows, assignmentId: number) {
  const data = getData();
  const was = data.workout_assignments.find((wa) => wa.id === assignmentId);
  if (was) keepSessions(sr, [was.program_day_id]);
  dropSetsOfRows("w.remove.assignment", was ? (data.program_days.find((pd) => pd.id === was.program_day_id)?.client_id ?? 0) : 0, [assignmentId]);
  data.workout_assignments = data.workout_assignments.filter((wa) => wa.id !== assignmentId);
  persist();
}

// Edits an already-added assignment's targets in place, rather than forcing
// a delete-and-re-add — that was the only way to change sets/reps/weight
// once an exercise was on the sheet, which made adjusting a duplicated
// week's targets far more tedious than it needed to be.
export function updateAssignmentFields(
  sr: SetRows,
  assignmentId: number,
  fields: Partial<Pick<WorkoutAssignment, "sets" | "reps" | "target_weight_kg" | "rpe_target" | "tempo" | "rest_seconds" | "distance" | "time" | "notes">>
) {
  const data = getData();
  const assignment = data.workout_assignments.find((wa) => wa.id === assignmentId);
  if (!assignment) return;

  // Editing the note text re-dates it and marks it unread again, so the
  // client sees a dot for a correction that changed — otherwise a coach
  // rewriting a note the athlete had already opened would land silently.
  if ("notes" in fields && fields.notes !== assignment.notes) {
    const text = (fields.notes ?? "").trim();
    assignment.note_at = text ? new Date().toISOString() : null;
    assignment.note_read = false;
    if (!text) assignment.note_kind = null;
  }
  const weighed = "target_weight_kg" in fields && fields.target_weight_kg !== assignment.target_weight_kg;

  if (fields.sets != null && fields.sets !== assignment.sets) delete assignment.sets_removed;
  Object.assign(assignment, fields);
  // Its reps or weight may move what the rule carries (runProgressPass).
  markProgressRow(assignment.id);
  // A weight the coach types is theirs, and on a running plan a reset: see typeWeight.
  if (weighed) typeWeight(sr, assignment, null, assignment.target_weight_kg);
  persist();
}

/** Coach-side: attach (or clear) the demo video the client sees on this row. */
export function setAssignmentDemoUrl(assignmentId: number, url: string | null) {
  const data = getData();
  const assignment = data.workout_assignments.find((wa) => wa.id === assignmentId);
  if (!assignment) return;
  assignment.demo_url = url && url.trim() ? url.trim() : null;
  persist();
}

/** Coach-side: set which kind of note this is (technique / load / tempo). */
export function setExerciseNoteKind(assignmentId: number, kind: ExerciseNoteKind | null) {
  const data = getData();
  const assignment = data.workout_assignments.find((wa) => wa.id === assignmentId);
  if (!assignment) return;
  assignment.note_kind = kind;
  persist();
}

/**
 * Client-side: clears the unread dot the first time the athlete opens a note.
 * Idempotent, and a no-op on an assignment with no note.
 */
export function markExerciseNoteRead(assignmentId: number) {
  const data = getData();
  const assignment = data.workout_assignments.find((wa) => wa.id === assignmentId);
  if (!assignment || !assignment.notes || assignment.note_read) return;
  assignment.note_read = true;
  persist();
}

/**
 * The most recent week that actually has a split, which is what "copy" on
 * the add-week popover should clone. Sourcing from the trailing week would
 * make the option a no-op whenever the last week is still empty — which is
 * exactly when a coach reaches for it.
 */
export function lastBuiltWeek(clientId: number, weekNumbers: number[]): number | null {
  for (let i = weekNumbers.length - 1; i >= 0; i--) {
    const week = weekNumbers[i];
    const hasContent = getWeek(clientId, week).some((d) => getAssignmentsForDay(d.id).length > 0);
    if (hasContent) return week;
  }
  return null;
}

export type PreviousWeekAssignmentRef = {
  sets: number;
  reps: string;
  target_weight_kg: number | null;
  rpe_target: number | null;
  actualLogs: SetLog[];
};

// What this same exercise, on this same day, looked like one sheet ago —
// both the target the coach set and what the client actually logged against
// it. Surfaced while building the next week's sheet so the coach can set
// this week's numbers off real data instead of guessing or hunting through
// the log feed; `week` is the sheet number (not a calendar week), so this is
// "the previous sheet for this client", which is what a coach building week
// N+1 actually means by "last week".
export function getPreviousWeekAssignmentRef(
  sr: SetRows,
  clientId: number,
  week: number,
  dayOfWeek: number,
  exerciseId: number
): PreviousWeekAssignmentRef | null {
  if (week <= 1) return null;
  const data = getData();
  const prevDay = data.program_days.find(
    (pd) => pd.client_id === clientId && pd.week_number === week - 1 && pd.day_of_week === dayOfWeek
  );
  if (!prevDay) return null;
  const prevAssignment = data.workout_assignments.find(
    (wa) => wa.program_day_id === prevDay.id && wa.exercise_id === exerciseId
  );
  if (!prevAssignment) return null;
  return {
    sets: prevAssignment.sets,
    reps: prevAssignment.reps,
    target_weight_kg: prevAssignment.target_weight_kg,
    rpe_target: prevAssignment.rpe_target,
    actualLogs: getLogsForAssignment(sr, prevAssignment.id),
  };
}

export function publishWeek(clientId: number, week: number) {
  const data = getData();
  data.program_days
    .filter((pd) => pd.client_id === clientId && pd.week_number === week)
    .forEach((pd) => (pd.status = "published"));
  persist();
}

export function getPublishedWeek(clientId: number, week: number): ProgramDay[] {
  return getData()
    .program_days.filter(
      (pd) => pd.client_id === clientId && pd.week_number === week && pd.status === "published" && !pd.free
    )
    .sort((a, b) => a.day_of_week - b.day_of_week);
}

/** Kg or lbs for an exercise's logged sets in this session (21 Oct, Alex: the switch on the workout's finish list).
    The weights stay in kg; only the unit the sets read in changes, and the exercise opens in it next time. */
export async function setAssignmentUnit(workoutAssignmentId: number, unit: "kg" | "lb") {
  const clientId = getClientIdForAssignment(workoutAssignmentId) ?? 0;
  await writeSets("w.set.unit", clientId, () => [workoutAssignmentId], (box) => {
    let changed = false;
    for (const sl of box.logs) {
      if (sl.workout_assignment_id !== workoutAssignmentId || sl.unit === unit) continue;
      sl.unit = unit;
      changed = true;
    }
    if (changed) box.persist();
  });
}

export function logSet(
  workoutAssignmentId: number,
  setNumber: number,
  weightKg: number | null,
  reps: number | null,
  rpeActual: number | null,
  gymId: number | null = null,
  unit: "kg" | "lb" | null = null,
  /** When it was done, on the phone (7 Nov: a set kept offline arrives later); a new row only. */
  at: Date | string | null = null,
  /** SETS_STORE=pg: looked at again inside the transaction, under the client's lock (the outbox's "still the session it
   *  was logged in"): false writes nothing and answers false. Memory mode never calls it (the caller's own check and this
   *  write run in one go there). */
  stillOn?: () => boolean
): Promise<boolean> {
  // The hottest write (every set): one transaction in pg mode on the row and the rule's reach (quest 10, sets/rows.ts
  // writeSets), the weight rule after the commit on what the write left; memory mode today's lines in today's order.
  const wa = getData().workout_assignments.find((x) => x.id === workoutAssignmentId);
  const clientId = getClientIdForAssignment(workoutAssignmentId) ?? 0;
  // The set this write left (pg: the last try's, the one that committed), marked as the substitute's after the commit
  // while the row is swapped (markSwapSet).
  let wrote: number | null = null;
  return writeSets(
    "w.set.log",
    clientId,
    () => (wa ? progressReach(wa) : [workoutAssignmentId]),
    (box) => {
      if (!SETS_PG) {
        markSwapSet(workoutAssignmentId, logSetIn(box, workoutAssignmentId, setNumber, weightKg, reps, rpeActual, gymId, unit, at));
        progressTargetFromLogs(box, workoutAssignmentId);
        return true;
      }
      wrote = null;
      // A discard (or a start again) that committed while this waited on the client's chain: the set stays out.
      if (stillOn && !stillOn()) return false;
      // The coach took the row out while this waited on the client's chain (22 Nov, Alex: "Yes, fix it"): nothing to write,
      // and done, as the cardio tick on a gone cardio (setCardioDone), never a SetViewMiss the phone would resend forever.
      // Memory mode has no wait between the caller's look and this write, so it never meets a row gone in between.
      if (getClientIdForAssignment(workoutAssignmentId) !== clientId) return true;
      wrote = logSetIn(box, workoutAssignmentId, setNumber, weightKg, reps, rpeActual, gymId, unit, at);
      return true;
    },
    {
      afterCommit: (done, view) => {
        if (!SETS_PG || !done) return;
        markSwapSet(workoutAssignmentId, wrote);
        progressTargetFromLogs(view, workoutAssignmentId);
      },
    }
  );
}

/**
 * A set written while its row is swapped is the substitute's (24 Nov, Alex: Smith machine sets raised the chest press
 * once the swap was undone): its id is kept on the row (swap_set_ids), so taken back the swap still leaves it out
 * (underSwap). Marked here, as the server takes the set, so a set from the phone's outbox, which arrives after the swap
 * it was logged under and before its undo (the outbox sends in the order made), is marked whatever either clock says;
 * the online save and the outbox both come through logSet.
 */
function markSwapSet(workoutAssignmentId: number, setId: number | null) {
  if (setId == null) return;
  const wa = getData().workout_assignments.find((x) => x.id === workoutAssignmentId);
  if (!wa?.swap || wa.swap_set_ids?.includes(setId)) return;
  wa.swap_set_ids = [...(wa.swap_set_ids ?? []), setId];
  persist();
}

/** logSet's own lines on a box: memory the store, pg a copy of the reach (its rule run after the commit, above). The
    id of the set it wrote, new or corrected. */
function logSetIn(
  box: SetBox,
  workoutAssignmentId: number,
  setNumber: number,
  weightKg: number | null,
  reps: number | null,
  rpeActual: number | null,
  gymId: number | null,
  unit: "kg" | "lb" | null,
  at: Date | string | null
): number {
  // Its exercise is worked out again on the weight rule's next pass, as every pass used to (runProgressPass).
  markProgressRow(workoutAssignmentId);
  box.needRows("logSet", [workoutAssignmentId]);
  // Logging a set number that already has a row corrects that row rather
  // than adding a twin: a double tap or a retry must not count as two sets.
  const existing = box.logs.find((sl) => sl.workout_assignment_id === workoutAssignmentId && sl.set_number === setNumber);
  if (existing) {
    existing.weight_kg = weightKg;
    existing.reps = reps;
    existing.rpe_actual = rpeActual;
    if (unit) existing.unit = unit;
    box.persist();
    return existing.id;
  }
  const id = box.alloc();
  box.logs.push({
    id,
    workout_assignment_id: workoutAssignmentId,
    set_number: setNumber,
    weight_kg: weightKg,
    reps,
    rpe_actual: rpeActual,
    // Local server time, the same clock localDateStr() reads: an ISO/UTC stamp
    // put a 6am session on the previous day for anyone east of Greenwich.
    logged_at: localStamp(stampDate(at)),
    gym_id: gymId,
    ...(unit ? { unit } : {}),
  });
  box.persist();
  return id;
}

// The weight goal writes itself forward. When a client's best set of the
// week meets or beats the coach's target, next week's target for the same
// exercise on the same day becomes that weight (or stays higher if the
// coach already planned more). A week they fell short leaves next week's
// target exactly as the coach set it. Nothing moves once next week has
// logs of its own.
//
// A target the coach typed by hand after those sets were logged is left as
// they set it. This runs on every request (applyDueProgramDeployments), so
// without that a coach lowering next week's weight below a weight already
// logged (a typo like 1230, or a deliberate deload) saw it jump straight back.
//
// Each gym runs this on its own. The home gym moves target_weight_kg, as
// it always has; another gym moves its own entry in gym_targets. A gym with
// no entry yet has no target of its own to meet (the coach's weight was
// only a starting point on a different machine), so what the client lifted
// there becomes that gym's weight going forward.
//
// A weight the coach types while the client is logging the exercise is a
// reset point for its gym (23 Oct, Alex: "I want that weight to override any
// count the system was taking into account from previous weights"): lifts
// from before it never move a row after it, its number goes on to the rows
// after it (typeWeight → carryReset), and from it on the client's own lifts
// move them again. The rule itself is lib/targetRule.ts, which the Apply
// confirm reads too.
/** The client has logged this exercise on an earlier day of their programme:
    a target the coach types now is a change to a running plan, not the plan
    being written. */
function exerciseBeingLogged(sr: SetRows, wa: WorkoutAssignment): boolean {
  const data = getData();
  const day = data.program_days.find((pd) => pd.id === wa.program_day_id);
  if (!day) return false;
  sr.needLogged("exerciseBeingLogged", day.client_id);
  const earlier = new Set(
    data.program_days
      .filter((pd) => pd.client_id === day.client_id && (pd.week_number < day.week_number || (pd.week_number === day.week_number && pd.day_of_week < day.day_of_week)))
      .map((pd) => pd.id),
  );
  const rows = new Set(data.workout_assignments.filter((x) => x.exercise_id === wa.exercise_id && earlier.has(x.program_day_id)).map((x) => x.id));
  return sr.logs.some((sl) => rows.has(sl.workout_assignment_id));
}

type StoredAssignment = Data["workout_assignments"][number];
type StoredDay = Data["program_days"][number];

/** Every row of the exercise on the client's planned days (free sessions are not the plan), where it sits, logged or not. */
function exerciseOccurrences(clientId: number, exerciseId: number): { slot: StoredDay; row: StoredAssignment }[] {
  const data = getData();
  const days = new Map(data.program_days.filter((pd) => pd.client_id === clientId && !pd.free).map((pd) => [pd.id, pd] as const));
  const out: { slot: StoredDay; row: StoredAssignment }[] = [];
  for (const row of data.workout_assignments) {
    if (row.exercise_id !== exerciseId) continue;
    const slot = days.get(row.program_day_id);
    if (slot) out.push({ slot, row });
  }
  return out;
}

/**
 * Every row of the exercise whose sets the weight rule reads: the planned days and the duplicates of them (9 Nov, Alex:
 * a session done twice counts for the weight rule), never a rogue session's.
 */
function ruleRowsOf(clientId: number, exerciseId: number): { slot: StoredDay; row: StoredAssignment }[] {
  const data = getData();
  const days = new Map(data.program_days.filter((pd) => pd.client_id === clientId && !isRogue(pd)).map((pd) => [pd.id, pd] as const));
  const out: { slot: StoredDay; row: StoredAssignment }[] = [];
  for (const row of data.workout_assignments) {
    if (row.exercise_id !== exerciseId) continue;
    const slot = days.get(row.program_day_id);
    if (slot) out.push({ slot, row });
  }
  return out;
}

/** The programme whose weeks hold this week of the client's (as last time reads it, exerciseHistoryFor), or none. */
function programOverWeek(clientId: number, week: number, programs: readonly TrainingProgram[] = getData().training_programs): TrainingProgram | undefined {
  return programs.find((p) => p.client_id === clientId && week >= p.start_week && week < p.start_week + p.total_weeks);
}

/**
 * A done week (24 Nov): as the Training tab draws it past (loadTraining), so the rule never works out a week the coach
 * reads as over. A week of the live programme before this one, every week of one whose weeks have run out, and every
 * week of an earlier deployed programme. A draft's or a scheduled one's weeks are never done.
 */
function weekDoneIn(p: TrainingProgram | undefined, deployed: TrainingProgram | null, week: number): boolean {
  if (!p || p.status !== "deployed") return false;
  if (deployed && p.id !== deployed.id && p.start_week < deployed.start_week) return true;
  if (!deployed || p.id !== deployed.id) return false;
  return week - p.start_week + 1 < programWeekNow(p);
}

/**
 * A weight the coach types on a row (`kg`, in the lane: null the home gym's
 * Weight, else that gym's): theirs, stamped, so lifts logged before it never
 * move it. Typed while the client is logging the exercise it is pinned, a
 * reset point for its lane, and its number goes on to the rows after it
 * (carryReset). The same edit applied to the weeks after (`carried`, the old
 * builder's Apply to remaining weeks) lands as a reset's carry does, never as
 * a reset of its own. A gym's weight cleared follows the home gym's again.
 * The weight typed is the coach's own again, so the figure kept beside a
 * raised one goes (coach_kg, 4 Nov, Alex; a gym's entry is made afresh).
 */
function typeWeight(sr: SetRows, row: StoredAssignment, lane: Lane, kg: number | null, carried = false) {
  const at = new Date().toISOString();
  const reset = !carried && exerciseBeingLogged(sr, row);
  if (lane == null) {
    row.target_weight_kg = kg;
    row.target_set_at = at;
    row.target_pinned = reset;
    delete row.coach_kg;
  } else {
    const next = { ...(row.gym_targets ?? {}) };
    if (kg == null) delete next[lane];
    else next[lane] = { kg, set_at: at, ...(reset ? { pinned: true } : {}) };
    row.gym_targets = next;
  }
  if (reset && kg != null) carryReset(row, lane, kg, at, directLookup(sr));
  // The weight rule reads it again on its next pass (runProgressPass), the rows it was carried to with it.
  markProgressRow(row.id);
}

/**
 * A reset's number goes on (23 Oct, Alex): every later occurrence of the
 * exercise the client hasn't logged takes it in that lane, up to the next
 * reset (that one's number goes on from there), unless the coach typed one
 * there after this. Stored as a coach's weight is, stamped with the reset's
 * time, but never pinned: lifts from before the reset leave it, and what the
 * client lifts from the reset on moves it, as the weeks after always moved.
 * A row that already carries this reset's stamp is left as it is, so carrying
 * it again changes nothing. A cleared weight of the coach's (a reset with no
 * number) stays cleared. True when a row took it. The number carried is the
 * coach's own, so a figure kept beside an earlier raise goes (coach_kg, 4 Nov).
 */
function carryReset(reset: StoredAssignment, lane: Lane, kg: number, at: string, look: ProgressLookup): boolean {
  const day = look.day(reset.program_day_id);
  if (!day || day.free || reset.exercise_id === 0) return false;
  const rows = look.occurrences(day.client_id, reset.exercise_id);
  const stop = stopAfter(day, rows, lane);
  const logged = look.logged();
  const atMs = stampMs(at);
  let changed = false;
  for (const { slot, row } of rows) {
    if (row.id === reset.id || !laterSlot(slot, day) || !beforeStop(slot, stop) || logged.has(row.id) || isReset(row, lane)) continue;
    const typed = laneTypedAt(row, lane);
    if (typed && stampMs(typed) >= atMs) continue;
    if (lane == null) {
      row.target_weight_kg = kg;
      row.target_set_at = at;
      delete row.coach_kg;
    } else row.gym_targets = { ...(row.gym_targets ?? {}), [lane]: { kg, set_at: at } };
    changed = true;
  }
  return changed;
}

/**
 * Resets the coach typed before their number went on (15 Oct's pins): carry
 * each one's weight to the rows after it once, as a reset typed now would.
 * Idempotent: a row already carrying the reset's stamp is left alone.
 */
function carryEarlierResets(look: ProgressLookup, take?: (row: StoredAssignment) => boolean): boolean {
  let changed = false;
  for (const row of getData().workout_assignments) {
    // `take`: the rows of the pass's dirty exercises alone (runProgressPass); the others are carried already.
    if (row.target_pinned && row.target_weight_kg != null && row.target_set_at && (!take || take(row)) && carryReset(row, null, row.target_weight_kg, row.target_set_at, look)) changed = true;
  }
  return changed;
}

/**
 * Copies of a reset made before a copy dropped the pin (23 Oct) still carry
 * it, with the reset's own typed-at: the first of them in the plan is the
 * reset, the later ones its copies, and a copy is no reset (copiedWeights).
 * The same typed-at on the same day is two rows typed at once, not a copy.
 * Idempotent; nothing to do once mended.
 */
function unpinCopiedResets(): boolean {
  const data = getData();
  const pinned = data.workout_assignments.filter((wa) => wa.target_pinned && wa.target_set_at);
  if (pinned.length < 2) return false;
  const dayOf = new Map(data.program_days.map((pd) => [pd.id, pd] as const));
  const first = new Map<string, StoredDay>();
  const sited = pinned
    .map((row) => ({ row, slot: dayOf.get(row.program_day_id) }))
    .filter((o): o is { row: StoredAssignment; slot: StoredDay } => !!o.slot && !o.slot.free)
    .sort((a, b) => a.slot.week_number - b.slot.week_number || a.slot.day_of_week - b.slot.day_of_week);
  let changed = false;
  for (const { row, slot } of sited) {
    const key = `${slot.client_id}|${row.exercise_id}|${row.target_set_at}`;
    const seen = first.get(key);
    if (!seen) first.set(key, slot);
    else if (laterSlot(slot, seen)) {
      row.target_pinned = false;
      // Its exercise's weights are worked out again on this pass (runProgressPass), as every pass used to.
      markProgressRow(row.id);
      changed = true;
    }
  }
  return changed;
}

// ---- What the weight rule reads, once a pass (17 Nov, mission 2 of docs/database-plan.md) ----
//
// One run of the rule for a logged row reads the row, its day, its sets, which rows have sets, the exercise's rows on
// the client's planned days, the client's home gym and the exercise. A single run (a set logged) reads them as it always
// did, scanning the store (directLookup); the pass reads them from maps made once (progressIndex), so a pass is linear in
// the store instead of a scan per row. Both find the same things in the same order: the first row or day of an id (as
// find), the sets in the store's order (as filter), and a planned day of an id the client's last one (as
// exerciseOccurrences' Map). Nothing in a run adds or removes rows, sets or days, so the maps hold for the whole pass.
type ProgressOccurrence = { slot: StoredDay; row: StoredAssignment };
type ProgressLookup = {
  row(id: number): StoredAssignment | undefined;
  day(id: number): StoredDay | undefined;
  logs(workoutAssignmentId: number): SetLog[];
  /** The rows with a set logged. */
  logged(): Set<number>;
  occurrences(clientId: number, exerciseId: number): ProgressOccurrence[];
  /** The rows whose sets can raise the exercise's weights (ruleRowsOf): the planned days' and their duplicates'. */
  sources(clientId: number, exerciseId: number): ProgressOccurrence[];
  /** The programme whose weeks hold this week (programOverWeek) as the rule counts it (ruleProgram: a copy its original), or null. */
  program(clientId: number, week: number): number | null;
  /** The week is done (weekDoneIn): the rule leaves its rows as they are. */
  weekDone(clientId: number, week: number): boolean;
  home(clientId: number): number | null;
  exercise(id: number): Data["exercises"][number] | undefined;
};

/** The store as each read always scanned it: for one run of the rule. */
function directLookup(sr: SetRows): ProgressLookup {
  const data = getData();
  // One run reads every row of the exercise (24 Nov: progressExercise works the whole exercise out on each set saved),
  // so the sets go into a row → sets map on the first read and the programmes are read once a client and week, not a
  // scan of every set and every programme a row. Nothing in a run adds or removes a set or a programme.
  let logsOf: Map<number, SetLog[]> | null = null;
  let logged: Set<number> | null = null;
  const programs = new Map<string, TrainingProgram | undefined>();
  const deployed = new Map<number, TrainingProgram | null>();
  const programAt = (clientId: number, week: number) => {
    const key = `${clientId}|${week}`;
    if (!programs.has(key)) programs.set(key, programOverWeek(clientId, week));
    return programs.get(key);
  };
  const deployedOf = (clientId: number) => {
    if (!deployed.has(clientId)) deployed.set(clientId, getDeployedProgram(clientId));
    return deployed.get(clientId) ?? null;
  };
  return {
    row: (id) => data.workout_assignments.find((x) => x.id === id),
    day: (id) => data.program_days.find((pd) => pd.id === id),
    logs: (id) => {
      sr.needRows("directLookup", [id]);
      if (!logsOf) {
        logsOf = new Map();
        for (const sl of sr.logs) {
          const list = logsOf.get(sl.workout_assignment_id);
          if (list) list.push(sl);
          else logsOf.set(sl.workout_assignment_id, [sl]);
        }
      }
      return logsOf.get(id) ?? [];
    },
    logged: () => (logged ??= new Set(sr.logs.map((sl) => sl.workout_assignment_id))),
    occurrences: exerciseOccurrences,
    sources: ruleRowsOf,
    program: (clientId, week) => ruleProgram(programAt(clientId, week), data.training_programs),
    weekDone: (clientId, week) => weekDoneIn(programAt(clientId, week), deployedOf(clientId), week),
    home: homeGymId,
    exercise: (id) => data.exercises.find((e) => e.id === id),
  };
}

/** The same reads from maps made once, for a pass. `groups`: every client and exercise on the plan (exercise 0, a
    rogue session's names, left out), in the order their first row was stored: what a pass works out. */
function progressIndex(sr: SetRows): ProgressLookup & { groups(): [number, number][] } {
  const data = getData();
  const rows = new Map<number, StoredAssignment>();
  for (const wa of data.workout_assignments) if (!rows.has(wa.id)) rows.set(wa.id, wa);
  const days = new Map<number, StoredDay>();
  for (const pd of data.program_days) if (!days.has(pd.id)) days.set(pd.id, pd);
  const logsOf = new Map<number, SetLog[]>();
  for (const sl of sr.logs) {
    const list = logsOf.get(sl.workout_assignment_id);
    if (list) list.push(sl);
    else logsOf.set(sl.workout_assignment_id, [sl]);
  }
  const logged = new Set(logsOf.keys());
  // exerciseOccurrences: a row on one of the client's planned (not free) days, that day the client's last of its id.
  const planned = new Map<number, Map<number, StoredDay>>();
  for (const pd of data.program_days) {
    if (pd.free) continue;
    let byClient = planned.get(pd.id);
    if (!byClient) planned.set(pd.id, (byClient = new Map()));
    byClient.set(pd.client_id, pd);
  }
  // ruleRowsOf: the same, on the planned days and their duplicates (every day but a rogue session).
  const ruled = new Map<number, Map<number, StoredDay>>();
  for (const pd of data.program_days) {
    if (isRogue(pd)) continue;
    let byClient = ruled.get(pd.id);
    if (!byClient) ruled.set(pd.id, (byClient = new Map()));
    byClient.set(pd.client_id, pd);
  }
  const occ = new Map<string, ProgressOccurrence[]>();
  const src = new Map<string, ProgressOccurrence[]>();
  const put = (into: Map<string, ProgressOccurrence[]>, key: string, o: ProgressOccurrence) => {
    const list = into.get(key);
    if (list) list.push(o);
    else into.set(key, [o]);
  };
  for (const row of data.workout_assignments) {
    for (const [clientId, slot] of planned.get(row.program_day_id) ?? []) put(occ, `${clientId}|${row.exercise_id}`, { slot, row });
    for (const [clientId, slot] of ruled.get(row.program_day_id) ?? []) put(src, `${clientId}|${row.exercise_id}`, { slot, row });
  }
  const groups: [number, number][] = [];
  for (const key of occ.keys()) {
    const [c, e] = key.split("|").map(Number);
    if (e !== 0) groups.push([c, e]);
  }
  // The client's programmes and the one deployed now, read once a client.
  const programsOf = new Map<number, TrainingProgram[]>();
  const deployedOf = new Map<number, TrainingProgram | null>();
  const programs = (clientId: number) => {
    let list = programsOf.get(clientId);
    if (!list) programsOf.set(clientId, (list = data.training_programs.filter((p) => p.client_id === clientId)));
    return list;
  };
  const deployed = (clientId: number) => {
    if (!deployedOf.has(clientId)) deployedOf.set(clientId, getDeployedProgram(clientId));
    return deployedOf.get(clientId) ?? null;
  };
  const homes = new Map<number, number | null>();
  const exercises = new Map<number, Data["exercises"][number]>();
  for (const e of data.exercises) if (!exercises.has(e.id)) exercises.set(e.id, e);
  return {
    groups: () => groups,
    row: (id) => rows.get(id),
    day: (id) => days.get(id),
    logs: (id) => logsOf.get(id) ?? [],
    logged: () => logged,
    occurrences: (clientId, exerciseId) => occ.get(`${clientId}|${exerciseId}`) ?? [],
    sources: (clientId, exerciseId) => src.get(`${clientId}|${exerciseId}`) ?? [],
    program: (clientId, week) => ruleProgram(programOverWeek(clientId, week, programs(clientId)), programs(clientId)),
    weekDone: (clientId, week) => weekDoneIn(programOverWeek(clientId, week, programs(clientId)), deployed(clientId), week),
    home: (clientId) => {
      if (!homes.has(clientId)) homes.set(clientId, homeGymId(clientId));
      return homes.get(clientId) ?? null;
    },
    exercise: (id) => exercises.get(id),
  };
}

export function progressTargetFromLogs(sr: SetRows, workoutAssignmentId: number) {
  const look = directLookup(sr);
  const wa = look.row(workoutAssignmentId);
  const day = wa ? look.day(wa.program_day_id) : undefined;
  // A free session's exercises (19 Oct) are names, all exercise 0: 88 kg logged on one became the target of every free
  // exercise after it.
  if (!wa || !day || isRogue(day) || wa.exercise_id === 0) return;
  // A view that doesn't hold every row of the exercise (pg: a write's reach, and a coach added or retargeted a row of it
  // meanwhile) runs nothing now: the row is marked, and the minute's pass runs it on the client whole.
  if (SETS_PG && !sr.holdsRows(progressReach(wa))) {
    markProgressRow(wa.id);
    return;
  }
  if (progressExercise(day.client_id, wa.exercise_id, look)) persist();
}

/**
 * The programme week whose sets getClientHomeActions reads (its missed sessions: the live programme's last week while
 * it is inside the programme's weeks), or null. One rule for that reader and the coach-wide fetch (sets/rows.ts).
 */
export function homeSetWeek(clientId: number): number | null {
  const deployed = getDeployedProgram(clientId);
  const recent = deployed && programWeekNow(deployed) <= deployed.total_weeks + 1 ? deployed : null;
  if (!recent) return null;
  const lastWeek = recent.start_week + Math.max(1, programWeekNow(recent)) - 2;
  return lastWeek >= recent.start_week ? lastWeek : null;
}
setHomeSetWeek(homeSetWeek);

/**
 * How many sessions of these days are news at or after T, by client (activityFeeds' own rule, sessionNews, on these sets):
 * what the coach-wide fetches count while they look for a coach's newest n (sets/rows.ts topDays).
 */
setSessionNewsCounter((dayIds, sets, cardioTicks, t) => {
  const data = getData();
  const rowDay = new Map<number, number>();
  const rowsOf = new Map<number, StoredAssignment[]>();
  for (const wa of data.workout_assignments) {
    if (!dayIds.has(wa.program_day_id)) continue;
    rowDay.set(wa.id, wa.program_day_id);
    rowsOf.set(wa.program_day_id, [...(rowsOf.get(wa.program_day_id) ?? []), wa]);
  }
  const logsOf = new Map<number, SetLog[]>();
  for (const s of sets) {
    const d = rowDay.get(s.workout_assignment_id);
    if (d != null) logsOf.set(d, [...(logsOf.get(d) ?? []), s]);
  }
  // The ticks the resolve read for these days' entries (the door's source: the store's, or SQL).
  const tickOf = new Map(cardioTicks.map((l) => [l.cardio_entry_id, l] as const));
  const out = new Map<number, number>();
  for (const day of data.program_days) {
    if (!dayIds.has(day.id)) continue;
    const logs = logsOf.get(day.id) ?? [];
    const cardio = (data.cardio_entries ?? []).filter((c) => c.program_day_id === day.id);
    const ticks = cardio.flatMap((c) => tickOf.get(c.id) ?? []);
    if (logs.length === 0 && ticks.length === 0 && !day.session_ended_at) continue;
    const news = sessionNews(day, rowsOf.get(day.id) ?? [], logs, cardio, ticks);
    if (news && news.at >= t) out.set(day.client_id, (out.get(day.client_id) ?? 0) + 1);
  }
  return out;
});

/** The rows the weight rule reads for one row (progressExercise): the row and every row of its exercise whose sets it
    reads or whose weights it works out (ruleRowsOf: the plan's and its duplicates'). */
function progressReach(wa: StoredAssignment): number[] {
  const day = getData().program_days.find((pd) => pd.id === wa.program_day_id);
  return [wa.id, ...(day ? ruleRowsOf(day.client_id, wa.exercise_id).map((o) => o.row.id) : [])];
}

/**
 * One exercise of one client worked out by the weight rule (24 Nov, Alex: lib/targetRule.ts freshLane): every later
 * row they haven't logged, in a week that isn't done, from the coach's own figure and the sets that are there now, so a
 * set corrected, removed or discarded, or a swap set after the sets went in, takes its raise with it. A row swapped
 * with nothing logged yet is left as it is. How many rows it changed; `record`, when given, gets each lane it changed
 * (the first fresh pass's record, noteTargetsRecomputed).
 */
function progressExercise(clientId: number, exerciseId: number, look: ProgressLookup, record?: TargetChange[]): number {
  // A free session's exercises (19 Oct) are names, all exercise 0.
  if (exerciseId === 0) return 0;
  const rows = look.occurrences(clientId, exerciseId);
  if (rows.length === 0) return 0;
  const home = look.home(clientId);
  const logged = look.logged();
  const ex = look.exercise(exerciseId);
  // The sets that can raise: every logged row of the plan's and its duplicates', never a swapped one's (14 Oct: sets on
  // a substitute say nothing about the prescribed exercise's weight) nor those logged under a swap since undone. The
  // warm-ups are never sets (warmup_sets, db.ts).
  const sources: Source[] = [];
  for (const o of look.sources(clientId, exerciseId)) {
    if (o.row.swap) continue;
    const logs = look.logs(o.row.id);
    if (logs.length === 0) continue;
    sources.push({
      slot: o.slot,
      row: o.row,
      program: look.program(clientId, o.slot.week_number),
      variation: o.row.variation_id ?? null,
      reps: o.row.reps,
      sets: logs.filter((s) => !underSwap(o.row, s.id)).map((s) => ({ weight_kg: s.weight_kg, reps: s.reps, logged_at: s.logged_at, lane: laneOfGym(s.gym_id, home) })),
    });
  }
  const stopOf = stopsOf(rows);
  // A deleted gym's weights are left as they were (24 Nov, the dry run on the live snapshot: a gym once home held copies
  // of the home lane, and working them out again moved 62 lanes of a gym nobody trains at). Brought back, it is worked
  // out again then (restoreClientGym marks the client).
  const gone = new Set(getData().client_gyms.filter((g) => g.client_id === clientId && g.archived).map((g) => g.id));
  let changed = 0;
  for (const o of rows) {
    if (logged.has(o.row.id) || o.row.swap || look.weekDone(clientId, o.slot.week_number)) continue;
    const dest = { slot: o.slot, row: o.row, program: look.program(clientId, o.slot.week_number), variation: o.row.variation_id ?? null, reps: o.row.reps };
    // An assisted lift (23 Oct, Alex): its kg is help, so its best is the least and the target moves down to it.
    const assisted = assistedRow(ex, o.row.variation_id);
    let moved = false;
    for (const lane of lanesOf(o.row, sources)) {
      if (lane != null && gone.has(lane)) continue;
      const best = freshLane(dest, lane, sources, rows, assisted, stopOf);
      if (best === undefined) continue;
      const before = record ? { kg: laneKg(o.row, lane), coach: storedCoachKg(o.row, lane) } : null;
      if (!setLane(o.row, lane, best)) continue;
      moved = true;
      if (record && before) record.push({ rowId: o.row.id, lane, before: before.kg, after: laneKg(o.row, lane), ...(before.coach !== undefined ? { coach_kg_before: before.coach } : {}) });
    }
    if (moved) changed++;
  }
  return changed;
}

/** The coach's own figure kept beside a lane's raise as stored (absent: the lane's weight was theirs). */
function storedCoachKg(row: StoredAssignment, lane: Lane): number | null | undefined {
  return lane == null ? row.coach_kg : row.gym_targets?.[lane]?.coach_kg;
}

/** A lane the first fresh pass changed (noteTargetsRecomputed): its weight before and after, and the coach's own
    figure kept beside it before (absent when there was none), so any of it can be put back by hand. */
type TargetChange = { rowId: number; lane: Lane; before: number | null; after: number | null; coach_kg_before?: number | null };

// ---- The weight rule's pass, on what changed (17 Nov, mission 2 of docs/database-plan.md) ----
//
// The pass (applyDueProgramDeployments, at most once a minute) ran the rule for every row with sets: a scan of the
// store per row, so it grew with the square of the sets. Now it runs on what changed since it last ran, and in full
// once at start and once a day (the first pass after midnight) to mend anything a write did not mark.
//
// Why that is the same: what a run of the rule moves, and everything it reads, is one exercise of one client (its rows
// on the client's planned days, their sets, the client's home gym, the exercise's name and variations; never the time
// of day but a week becoming done, which only stops a row changing), and a pass leaves each exercise as a second pass
// would (24 Nov: each row is worked out from the coach's own figure and the sets there, never from what it reads now,
// and keeps when it was typed). So an exercise nothing touched since the last pass would come out of a full pass as it
// went in, and running only the touched ones, in the order a full pass takes them, ends the same. The pass goes by
// exercise, not by logged row, so an exercise whose last set went still has its raise taken back.
//
// What touches one: a set stored, changed or taken off (markProgressRow), the coach's weight, reps, swap or variation
// on a row, a gym's weights or the home gym moving, sessions renumbered or weeks shifted (markProgressClient), an
// exercise renamed or its variations changed (markProgressAll). Rows, days, gyms or exercises added or removed, and
// sets removed, change those lists themselves (progressShape), which runs the pass in full. The day's full pass says
// in the log when it moved a weight, which would mean a write that marks nothing.

type ProgressState = {
  /** Rows whose exercise is worked out again on the next pass. */
  rows: Set<number>;
  /** Clients whose every exercise is. */
  clients: Set<number>;
  /** The next pass is a full one (at start, after an exercise changed). */
  all: boolean;
  /** The day of the last full pass, server time. */
  fullOn: string | null;
  /** The store's lists as the last pass left them (progressShape). */
  shape: unknown[] | null;
  /** SETS_STORE=pg: who each row, day and gym belonged to as the last pass left them (progressSnap), so a list that
   *  changed names its clients instead of making the pass a full one (a full pass reads every set from Postgres). */
  snap?: ProgressSnap | null;
};
// On globalThis: every bundle that writes sets (a page's, an action's) marks the one record the pass reads.
const progressG = globalThis as unknown as { _ironlineProgress?: ProgressState };
const progressState = (): ProgressState => (progressG._ironlineProgress ??= { rows: new Set(), clients: new Set(), all: true, fullOn: null, shape: null });
// The record outlives a reload of this module (a dev hot reload, a route bundle loading late): its next pass is a full
// one, so a change to the rule itself is applied to every row, as the pass every minute used to.
progressState().all = true;

/**
 * The first full pass with the fresh rule (24 Nov, Alex: Flat Chest Press weeks 8–13 back from 150 to 120). The pass
 * itself is the normal full pass, idempotent as every pass is, run at start as always: the flag changes nothing it does.
 * It only gates the record and the log line, once: every lane that first pass changed (its weight before and after, the
 * coach's own figure kept beside it before), so what the fresh rule took back can be read and put back by hand, kept on
 * the store under the flag (targets_recomputed_v1: when, how many, the first TARGET_RECORD_CAP of them). A full pass
 * deferred in pg mode (its view not every set) is no full pass, so it leaves the record for the next one.
 */
const TARGET_RECORD_CAP = 1000;

/** The record to fill on this pass: only on a full pass with no record kept yet. */
function targetRecordFor(full: boolean): TargetChange[] | undefined {
  return full && !getData().targets_recomputed_v1 ? [] : undefined;
}

function noteTargetsRecomputed(record: TargetChange[] | undefined, moved: number) {
  if (!record) return;
  const data = getData();
  data.targets_recomputed_v1 = { at: new Date().toISOString(), rows: moved, lanes: record.length, changes: record.slice(0, TARGET_RECORD_CAP) };
  persist();
  console.log(`[progress] every target worked out afresh once (24 Nov): ${moved} row${moved === 1 ? "" : "s"} changed, ${record.length} lane${record.length === 1 ? "" : "s"} recorded${record.length > TARGET_RECORD_CAP ? ` (the first ${TARGET_RECORD_CAP} kept)` : ""}`);
}

/** A row's sets or weights changed: its exercise's weights are worked out again on the next pass. */
export function markProgressRow(workoutAssignmentId: number) {
  progressState().rows.add(workoutAssignmentId);
}
/** Something of the client's that every exercise reads changed (their gyms, their weeks). */
export function markProgressClient(clientId: number) {
  progressState().clients.add(clientId);
}
/** Something every client's rows may read changed (an exercise's name or variations): the next pass is a full one. */
export function markProgressAll() {
  progressState().all = true;
}

// ---- A target not reached (24 Nov, Alex: B of docs/boards/target-rule-mockup.html) ----------------------------------
// The live programme's rows from this week on that still ask one figure the client hasn't reached in the last
// MISSED_SESSIONS sessions of the lift in a row: the KG figure in rust with its dot, the row's ⋯ offering the figure back,
// a row of Training's to-do strip and its dot trail (loaders.ts). Counted back from their latest session of the exercise
// and variation, session by session, until one reached it (a set at the weight or more, less help on an assisted lift,
// with reps at the bottom of the row's range or more), never further back than when the coach typed the weight nor than
// the first week that session asked this figure. Only a session that is over counts (ended, or from a day before today):
// one still being trained can reach it, never miss it. A swap, a rogue session, a session they couldn't train and one
// without the lift neither count nor break the run; so does a set at a gym with a weight of its own, which answers
// another figure. Only a figure with something to offer shows (a figure back, or a best to set it to): one condition for
// the cell, the ⋯, the strip and the dots. Never the Feed, never the rail's count.

/** Sessions in a row under the figure before it shows (24 Nov, Alex: "3 sessions"). */
export const MISSED_SESSIONS = 3;

/** A figure not reached, and the rows that ask it. */
export type MissedTarget = {
  /**
   * The to-do strip's id: the lift, the session it sits in, the figure, the coach's own figure, and where the run began
   * (the session that last reached it, else the floor), so a new figure, or the same one missed in a new run, is a new
   * one and a run let go stays let go only while it lasts.
   */
  key: string;
  exerciseId: number;
  variationId: number | null;
  name: string;
  /** The figure asked, in kg (help, on an assisted lift). */
  fromKg: number;
  /** Sessions in a row under it. */
  sessions: number;
  /** The heaviest set inside the range in that run (the least help, on an assisted lift). */
  best: { kg: number; reps: number } | null;
  /** The run itself, newest first (25 Nov, Alex: "as a coach, ideally, I have to see the data of all of those
   *  sessions"): each session's day and every set of the lift in it, so the coach sees why it wasn't reached. */
  run: { date: string; sets: { kg: number; reps: number }[] }[];
  /** The row's rep range, a single figure being that many or more (`max` Infinity). */
  range: { min: number; max: number };
  /** What the ⋯ offers: the coach's own figure back when the rule raised it, else the run's best. */
  to: { kg: number; back: boolean };
  /** The rows asking it, the earliest first, and their weeks of the programme. */
  rows: number[];
  weeks: number[];
  programId: number;
  first: { rowId: number; dayId: number; dayName: string; weekIdx: number };
  /**
   * Where the dots and the strip's link go (24 Nov, review): the row asking it in this calendar week, the week the coach
   * opens on, else the first; one week for the week card's dot, the session's dot and the link, so they never part.
   */
  at: { rowId: number; dayId: number; dayName: string; weekIdx: number };
};

const missedMemo = new WeakMap<SetRows, Map<number, MissedTarget[]>>();

/** The client's figures not reached, read once a request (loadTraining and loadDots share it). */
export function missedTargets(sr: SetRows, clientId: number): MissedTarget[] {
  let byClient = missedMemo.get(sr);
  if (!byClient) missedMemo.set(sr, (byClient = new Map()));
  let got = byClient.get(clientId);
  if (!got) byClient.set(clientId, (got = missedTargetsOf(sr, clientId)));
  return got;
}

function missedTargetsOf(sr: SetRows, clientId: number): MissedTarget[] {
  const p = getDeployedProgram(clientId);
  if (!p) return [];
  const nowIdx = programWeekNow(p);
  if (nowIdx > p.total_weeks) return [];
  sr.need("missedTargets", clientId);
  const data = getData();
  const end = p.start_week + p.total_weeks;
  const nowWeek = p.start_week + Math.max(nowIdx, 1) - 1;
  const home = homeGymId(clientId);
  const days = new Map<number, StoredDay>();
  for (const pd of data.program_days) if (pd.client_id === clientId && pd.week_number >= p.start_week && pd.week_number < end && !days.has(pd.id)) days.set(pd.id, pd);
  const rows = data.workout_assignments.filter((wa) => wa.exercise_id > 0 && days.has(wa.program_day_id));
  const rowIds = new Set(rows.map((wa) => wa.id));
  const logsOf = new Map<number, SetLog[]>();
  for (const sl of sr.logs) {
    if (!rowIds.has(sl.workout_assignment_id)) continue;
    const list = logsOf.get(sl.workout_assignment_id);
    if (list) list.push(sl);
    else logsOf.set(sl.workout_assignment_id, [sl]);
  }
  const liftOf = (wa: StoredAssignment) => `${wa.exercise_id}:${wa.variation_id ?? ""}`;
  const today = localDateStr();
  // Each lift's sessions, by the session: when it went in (its latest set), whether it is over, and its sets that answer
  // the home figure.
  type Session = { dayId: number; ms: number; over: boolean; sets: { kg: number; reps: number; order: number }[] };
  const sessionsOf = new Map<string, Map<number, Session>>();
  for (const wa of rows) {
    const day = days.get(wa.program_day_id)!;
    if (isRogue(day) || day.skip_reason || wa.swap) continue;
    for (const s of logsOf.get(wa.id) ?? []) {
      if (s.weight_kg == null || s.reps == null || underSwap(wa, s.id)) continue;
      const lane = laneOfGym(s.gym_id, home);
      if (lane != null && wa.gym_targets?.[lane]?.kg != null) continue;
      let byDay = sessionsOf.get(liftOf(wa));
      if (!byDay) sessionsOf.set(liftOf(wa), (byDay = new Map()));
      const at = byDay.get(day.id) ?? { dayId: day.id, ms: -Infinity, over: !!day.session_ended_at, sets: [] };
      at.ms = Math.max(at.ms, stampMs(s.logged_at));
      // In the order they were done (the row's place in the session, then the set's number), for the To do's run.
      at.sets.push({ kg: s.weight_kg, reps: s.reps, order: (wa.order_index ?? 0) * 1000 + s.set_number });
      byDay.set(day.id, at);
    }
  }
  for (const byDay of sessionsOf.values()) for (const s of byDay.values()) if (!s.over && Number.isFinite(s.ms) && localDateStr(new Date(s.ms)) < today) s.over = true;
  // Each planned session's row of a lift, by its week (the session is its day of the week in the programme), for the
  // first week it asked a figure.
  const slotRow = new Map<string, StoredAssignment>();
  for (const wa of rows) {
    const day = days.get(wa.program_day_id)!;
    if (day.free) continue;
    const at = `${liftOf(wa)}|${day.day_of_week}|${day.week_number}`;
    if (!slotRow.has(at)) slotRow.set(at, wa);
  }
  // When a programme week begins (its Monday, as programWeekNow counts the weeks).
  const startMs = p.deployed_at ? stampMs(`${weekStart(localDayOf(p.deployed_at))} 00:00:00`) : NaN;
  const weekFrom = (week: number) => (Number.isFinite(startMs) ? startMs + (week - p.start_week) * 7 * 86400000 : -Infinity);
  // The coach's own figure on a row (coach_kg beside a raise, else the weight).
  const coachFig = (wa: StoredAssignment) => (wa.coach_kg !== undefined ? wa.coach_kg : wa.target_weight_kg);
  // The rows still asking: this week on, on the plan, nothing logged, not swapped, a figure and a range to reach. One
  // group a lift, a session of the programme, a figure and a coach's own figure (24 Nov), so Back to and Set to only
  // ever touch rows that ask the same thing in the same place.
  const groups = new Map<string, StoredAssignment[]>();
  for (const wa of rows) {
    const day = days.get(wa.program_day_id)!;
    if (day.free || day.week_number < nowWeek || wa.swap || wa.target_weight_kg == null || logsOf.has(wa.id) || !repWindow(wa.reps)) continue;
    const key = `missed-${wa.exercise_id}-${wa.variation_id ?? 0}-s${day.day_of_week}-${wa.target_weight_kg}-c${coachFig(wa) ?? "none"}`;
    const list = groups.get(key);
    if (list) list.push(wa);
    else groups.set(key, [wa]);
  }
  const out: MissedTarget[] = [];
  for (const [group, list] of groups) {
    list.sort((a, b) => {
      const x = days.get(a.program_day_id)!;
      const y = days.get(b.program_day_id)!;
      return x.week_number - y.week_number || x.day_of_week - y.day_of_week || a.order_index - b.order_index;
    });
    const first = list[0];
    const day = days.get(first.program_day_id)!;
    const kg = first.target_weight_kg!;
    const range = repWindow(first.reps)!;
    const ex = data.exercises.find((e) => e.id === first.exercise_id);
    const assisted = assistedRow(ex, first.variation_id);
    // Never further back than the coach typing the weight, nor than the first week this session asked it (24 Nov: a
    // figure the rule raised in week 6 is no figure missed in week 3, and a row typed before stamps existed has no stamp).
    let askedFrom = day.week_number;
    while (slotRow.get(`${liftOf(first)}|${day.day_of_week}|${askedFrom - 1}`)?.target_weight_kg === kg) askedFrom--;
    const typed = laneTypedAt(first, null);
    const floor = Math.max(typed ? stampMs(typed) : -Infinity, weekFrom(askedFrom));
    const sessions = [...(sessionsOf.get(liftOf(first))?.values() ?? [])].sort((a, b) => b.ms - a.ms);
    let n = 0;
    let best: { kg: number; reps: number } | null = null;
    const run: MissedTarget["run"] = [];
    // Where the run began: the session that last reached it, else the floor.
    let runFrom = Number.isFinite(floor) ? `t${Math.round(floor / 1000)}` : "t0";
    for (const s of sessions) {
      if (s.ms <= floor) break;
      if (s.sets.some((x) => (assisted ? x.kg <= kg : x.kg >= kg) && x.reps >= range.min)) {
        runFrom = `d${s.dayId}`;
        break;
      }
      if (!s.over) continue;
      n++;
      run.push({ date: localDateStr(new Date(s.ms)), sets: [...s.sets].sort((a, b) => a.order - b.order).map((x) => ({ kg: x.kg, reps: x.reps })) });
      for (const x of s.sets) {
        if (x.reps < range.min || x.reps > range.max) continue;
        if (!best || (assisted ? x.kg < best.kg : x.kg > best.kg) || (x.kg === best.kg && x.reps > best.reps)) best = x;
      }
    }
    if (n < MISSED_SESSIONS) continue;
    const coach = first.coach_kg;
    const to = typeof coach === "number" && coach !== kg ? { kg: coach, back: true } : best && best.kg !== kg ? { kg: best.kg, back: false } : null;
    // Nothing to offer is nothing to show (24 Nov): no rust figure, no ⋯ item, no strip row and no dot.
    if (!to) continue;
    const placeOf = (wa: StoredAssignment) => {
      const d = days.get(wa.program_day_id)!;
      const ofWeek = [...days.values()].filter((x) => !x.free && x.week_number === d.week_number).sort((a, b) => a.day_of_week - b.day_of_week);
      return { rowId: wa.id, dayId: d.id, dayName: d.label?.trim() || `Session ${ofWeek.findIndex((x) => x.id === d.id) + 1}`, weekIdx: d.week_number - p.start_week + 1 };
    };
    const nowRow = list.find((wa) => days.get(wa.program_day_id)!.week_number === nowWeek);
    out.push({
      key: `${group}-${runFrom}`,
      exerciseId: first.exercise_id,
      variationId: first.variation_id ?? null,
      name: assignmentView(first, ex).exercise_name ?? "Exercise",
      fromKg: kg,
      sessions: n,
      best,
      run,
      range: { min: range.min, max: range.max },
      to,
      rows: list.map((wa) => wa.id),
      weeks: [...new Set(list.map((wa) => days.get(wa.program_day_id)!.week_number - p.start_week + 1))],
      programId: p.id,
      first: placeOf(first),
      at: placeOf(nowRow ?? first),
    });
  }
  return out;
}

/**
 * The ⋯'s "Back to 120 kg" (24 Nov, Alex): the figure not reached goes to the coach's own (or the run's best) on every
 * row of the live programme still asking it, as the coach's typed weight (stamped now, so the sets before it can't
 * raise it again; the figure kept beside a raise goes; never a reset). Back to puts each row's own figure back (its
 * coach_kg); Set to puts the run's best only on rows whose range is the one that best sat in. Worked out afresh here, so
 * a screen that is out of date changes nothing: null when the row asks no missed figure, or another than `fromKg`.
 */
export function setTargetFromNow(sr: SetRows, assignmentId: number, fromKg: number): { changed: number } | null {
  const data = getData();
  const wa = data.workout_assignments.find((x) => x.id === assignmentId);
  const day = wa && data.program_days.find((pd) => pd.id === wa.program_day_id);
  if (!wa || !day) return null;
  const m = missedTargetsOf(sr, day.client_id).find((x) => x.rows.includes(assignmentId));
  if (!m || m.fromKg !== fromKg) return null;
  const range = repWindow(data.workout_assignments.find((x) => x.id === m.first.rowId)?.reps);
  let changed = 0;
  for (const id of m.rows) {
    const row = data.workout_assignments.find((x) => x.id === id);
    if (!row || row.target_weight_kg !== fromKg) continue;
    let kg: number;
    if (m.to.back) {
      if (typeof row.coach_kg !== "number") continue;
      kg = row.coach_kg;
    } else {
      const own = repWindow(row.reps);
      if (!range || !own || own.min !== range.min || own.max !== range.max) continue;
      kg = m.to.kg;
    }
    typeWeight(sr, row, null, kg, true);
    changed++;
  }
  if (changed) persist();
  return { changed };
}

/**
 * The To do's own weight (25 Nov, Alex: docs/boards/todo-popover-mockup.html, "Set to" and a figure to type): `kg` on
 * every row of the live programme still asking the missed figure `fromKg`, as the coach's typed weight, as
 * setTargetFromNow types it (stamped now, the figure kept beside a raise gone). Worked out afresh here, so a screen out
 * of date changes nothing: null when the row asks no missed figure, or another than `fromKg`.
 */
export function setTargetToNow(sr: SetRows, assignmentId: number, fromKg: number, kg: number): { changed: number } | null {
  const data = getData();
  const wa = data.workout_assignments.find((x) => x.id === assignmentId);
  const day = wa && data.program_days.find((pd) => pd.id === wa.program_day_id);
  if (!wa || !day || !Number.isFinite(kg) || kg <= 0) return null;
  const m = missedTargetsOf(sr, day.client_id).find((x) => x.rows.includes(assignmentId));
  if (!m || m.fromKg !== fromKg) return null;
  let changed = 0;
  for (const id of m.rows) {
    const row = data.workout_assignments.find((x) => x.id === id);
    if (!row || row.target_weight_kg !== fromKg) continue;
    typeWeight(sr, row, null, kg, true);
    changed++;
  }
  if (changed) persist();
  return { changed };
}

/**
 * The swap made the main exercise (5 Dec, Alex: "the option of changing the swapped exercise as the main one. if the client
 * does it many times in a program… we can have that switched easily and the data from it transferred too"; the row's ⋯,
 * docs/boards/swap-to-main-mockup.html). From the row's swap, in the client's programme holding it:
 *  - a name the client typed, not in the library, is added to the coach's library first, in the lift's group;
 *  - every row of the lift swapped to it, in any week, is marked (swap_made_main), so its swapped sets are the new
 *    exercise's history: last time reads them (exerciseHistoryFor); the trends already read a swap's sets as its own;
 *  - every row of the lift in the same session, this calendar week on, that nothing is logged on yet, asks the new
 *    exercise, its variation gone, its sets, reps, rest, tempo and note kept, its weight the heaviest set of the client's
 *    latest session of it, as the coach's typed weight (typeWeight: stamped now, so older sets never raise it again), each
 *    gym's own weight and the demo for the old lift gone.
 * Weeks already over, and rows already logged, stay as they were. Null when the row has no swap.
 */
export function makeSwapMain(sr: SetRows, assignmentId: number): { name: string; changed: number } | null {
  const data = getData();
  const wa = data.workout_assignments.find((x) => x.id === assignmentId);
  const day = wa && data.program_days.find((pd) => pd.id === wa.program_day_id);
  if (!wa?.swap || !day || wa.exercise_id <= 0) return null;
  const client = getClient(day.client_id);
  const program = data.training_programs.find((p) => p.client_id === day.client_id && day.week_number >= p.start_week && day.week_number < p.start_week + p.total_weeks);
  if (!client || !program) return null;
  const inProgram = (pd: { client_id: number; week_number: number }) => pd.client_id === day.client_id && pd.week_number >= program.start_week && pd.week_number < program.start_week + program.total_weeks;
  const days = new Map(data.program_days.filter(inProgram).map((pd) => [pd.id, pd] as const));
  const fromId = wa.exercise_id;
  const fromVar = wa.variation_id ?? null;
  const sameLift = (r: StoredAssignment) => r.exercise_id === fromId && (r.variation_id ?? null) === fromVar && days.has(r.program_day_id);
  // What it was swapped to: a library exercise, else the typed name, added to the library now.
  let toId = wa.swap.library_exercise_id;
  const typed = wa.swap.custom_name?.trim() || null;
  if (toId == null) {
    if (!typed || client.coach_id == null) return null;
    const lift = data.exercises.find((e) => e.id === fromId);
    const known = data.exercises.find((e) => e.coach_id === client.coach_id && !e.archived && e.name.trim().toLowerCase() === typed.toLowerCase());
    toId = known ? known.id : addExercise(client.coach_id, typed, lift?.muscle_tags ?? "Other", null).id;
  }
  const to = data.exercises.find((e) => e.id === toId);
  if (!to) return null;
  const sameSwap = (r: StoredAssignment) =>
    !!r.swap && (r.swap.library_exercise_id === toId || (r.swap.library_exercise_id == null && !!typed && r.swap.custom_name?.trim().toLowerCase() === typed.toLowerCase()));
  // Every row of the lift swapped to it: its sets count as the new exercise's from now on.
  const swapped = data.workout_assignments.filter((r) => sameLift(r) && sameSwap(r));
  for (const r of swapped) {
    if (r.swap && r.swap.library_exercise_id == null) r.swap = { ...r.swap, library_exercise_id: toId };
    r.swap_made_main = true;
  }
  // The heaviest set of the latest session of it, as kg.
  let latest: { ms: number; kg: number } | null = null;
  for (const r of swapped) {
    const sets = sr.logs.filter((sl) => sl.workout_assignment_id === r.id && underSwap(r, sl.id) && typeof sl.weight_kg === "number" && sl.weight_kg > 0);
    if (!sets.length) continue;
    const ms = Math.max(...sets.map((s) => stampMs(s.logged_at)));
    const kg = Math.max(...sets.map((s) => s.weight_kg as number));
    if (!latest || ms > latest.ms) latest = { ms, kg };
  }
  // The rows that ask the new exercise: this session, this calendar week on, nothing logged.
  const thisWeek = getCurrentWeekNumber(day.client_id);
  const logged = new Set(sr.logs.map((sl) => sl.workout_assignment_id));
  let changed = 0;
  for (const r of data.workout_assignments) {
    if (!sameLift(r) || logged.has(r.id)) continue;
    const pd = days.get(r.program_day_id)!;
    if (pd.free || pd.copy_of != null || pd.day_of_week !== day.day_of_week || pd.week_number < thisWeek) continue;
    r.exercise_id = toId;
    r.variation_id = null;
    delete r.swap;
    delete r.swap_set_ids;
    delete r.gym_targets;
    r.demo_url = null;
    if (r.alternatives?.length) r.alternatives = r.alternatives.filter((a) => a.exercise_id !== toId);
    if (latest) typeWeight(sr, r, null, latest.kg, true);
    changed++;
  }
  persist();
  return { name: to.name, changed };
}

/** The lists the rule reads, and their lengths: a row, day, gym or exercise added or removed, or sets removed (every
    removal makes a new list), shows as a change, so no write has to mark it. A set added is marked by logSet instead,
    so a client training doesn't make every pass a full one. */
function progressShape(sr: SetRows | null): unknown[] {
  const data = getData();
  return [
    data.workout_assignments,
    data.workout_assignments.length,
    data.program_days,
    data.program_days.length,
    data.client_gyms,
    data.client_gyms?.length,
    data.exercises,
    data.exercises.length,
    // The store's own list in memory mode (a removal makes a new one). With SETS_STORE=pg sets removed without their rows
    // mark their client (setExerciseRows, a discard), rows removed with their sets show in the lists (progressSnapDiff),
    // and the day's full pass is the net.
    ...(SETS_PG ? [] : [sr?.logs]),
  ];
}
const shapeMoved = (before: unknown[] | null, shape: unknown[]) => !before || shape.length !== before.length || shape.some((x, i) => x !== before[i]);

/**
 * SETS_STORE=pg (quest 10): each row's day and exercise, each day's client and place, each gym's client, every exercise,
 * as a pass leaves them. A list that changed since (a row, day or gym added, removed or moved) names the clients it
 * touched (progressSnapDiff), so a coach's edit is worked out on that client alone rather than reading every set; an
 * exercise gone makes the next pass a full one, as every list change does in memory mode.
 */
type ProgressSnap = { rows: Map<number, string>; days: Map<number, { client: number; sig: string }>; gyms: Map<number, number>; exercises: Set<number> };
function progressSnap(): ProgressSnap {
  const data = getData();
  const days = new Map<number, { client: number; sig: string }>();
  for (const pd of data.program_days) if (!days.has(pd.id)) days.set(pd.id, { client: pd.client_id, sig: `${pd.client_id}|${pd.week_number}|${pd.day_of_week}|${pd.free ? 1 : 0}|${pd.copy_of ?? ""}` });
  const rows = new Map<number, string>();
  for (const wa of data.workout_assignments) if (!rows.has(wa.id)) rows.set(wa.id, `${wa.program_day_id}|${wa.exercise_id}`);
  const gyms = new Map<number, number>();
  for (const g of data.client_gyms ?? []) if (!gyms.has(g.id)) gyms.set(g.id, g.client_id);
  return { rows, days, gyms, exercises: new Set(data.exercises.map((e) => e.id)) };
}
function progressSnapDiff(before: ProgressSnap, now: ProgressSnap): { all: boolean; clients: Set<number> } {
  const clients = new Set<number>();
  const dayClient = (snap: ProgressSnap, sig: string | undefined) => (sig == null ? undefined : snap.days.get(Number(sig.split("|")[0]))?.client);
  for (const id of before.exercises) if (!now.exercises.has(id)) return { all: true, clients };
  for (const [id, d] of before.days) {
    const n = now.days.get(id);
    if (!n || n.sig !== d.sig) {
      clients.add(d.client);
      if (n) clients.add(n.client);
    }
  }
  for (const [id, n] of now.days) if (!before.days.has(id)) clients.add(n.client);
  for (const [id, sig] of before.rows) {
    const n = now.rows.get(id);
    if (n === sig) continue;
    const a = dayClient(before, sig);
    const b = dayClient(now, n);
    if (a != null) clients.add(a);
    if (b != null) clients.add(b);
  }
  for (const [id, sig] of now.rows) {
    if (before.rows.has(id)) continue;
    const c = dayClient(now, sig);
    if (c != null) clients.add(c);
  }
  for (const [id, c] of before.gyms) if (now.gyms.get(id) !== c) clients.add(c);
  for (const [id, c] of now.gyms) if (!before.gyms.has(id)) clients.add(c);
  return { all: false, clients };
}

/** The clients of these marked rows (their days' clients, from memory). */
function clientsOfMarkedRows(rows: Iterable<number>): Set<number> {
  const data = getData();
  const out = new Set<number>();
  for (const id of rows) {
    const wa = data.workout_assignments.find((x) => x.id === id);
    const day = wa && data.program_days.find((pd) => pd.id === wa.program_day_id);
    if (day) out.add(day.client_id);
  }
  return out;
}

/**
 * What the next runProgressPass reads (quest 10: the fetch before it, in pg mode): every client (a full pass: at start,
 * on the first pass of a day, or asked; in memory mode also after a list changed), and the clients of the marked rows
 * and clients (with SETS_STORE=pg also those a changed list names), named even with a full pass (the minute job's fetch
 * falls back to them when reading every set fails).
 */
/** Memory mode's own test, as before quest 10's fetch: a full pass at start, asked, on the day's first or after a list changed. */
function progressPassFullNow(): boolean {
  const st = progressState();
  return st.all || st.fullOn !== localDateStr() || shapeMoved(st.shape, progressShape(null));
}
export function progressPassScope(): { full: boolean; clients: number[] } {
  const st = progressState();
  const shape = progressShape(null);
  const reshaped = shapeMoved(st.shape, shape);
  const clients = new Set(st.clients);
  for (const c of clientsOfMarkedRows(st.rows)) clients.add(c);
  let full = st.all || st.fullOn !== localDateStr();
  if (reshaped) {
    if (!SETS_PG || !st.snap) full = true;
    else {
      const d = progressSnapDiff(st.snap, progressSnap());
      if (d.all) full = true;
      for (const c of d.clients) clients.add(c);
    }
  }
  return { full, clients: [...clients] };
}

/**
 * The weight rule's mends and its pass, as applyDueProgramDeployments has always run them, on what changed. `covers`:
 * the clients the view holds whole, or null for every set (memory mode always: the store's own list).
 */
function runProgressPass(sr: SetRows, covers: ReadonlySet<number> | null = null) {
  if (SETS_PG) return runProgressPassPg(sr, covers);
  const st = progressState();
  const today = localDateStr();
  const before = st.shape;
  const shape = progressShape(sr);
  const reshaped = !before || shape.length !== before.length || shape.some((x, i) => x !== before[i]);
  const nightly = st.fullOn !== today;
  const asked = st.all;
  const full = asked || nightly || reshaped;

  // A reset's copies made before copies dropped the pin are copies, not
  // resets of their own (see unpinCopiedResets), before the pass reads them.
  // It marks what it mends, so those exercises are in this pass.
  if (unpinCopiedResets()) persist();

  const rowsMarked = st.rows;
  const clientsMarked = st.clients;
  st.rows = new Set();
  st.clients = new Set();
  st.all = false;
  if (!full && rowsMarked.size === 0 && clientsMarked.size === 0) {
    st.shape = progressShape(sr);
    return;
  }

  try {
    const look = progressIndex(sr);
    // The exercises to work out again: a client's every one, a marked row's own.
    let take: ((row: StoredAssignment) => boolean) | undefined;
    let takeGroup: ((client: number, exercise: number) => boolean) | undefined;
    if (!full) {
      const groupOf = (row: StoredAssignment | undefined) => {
        const day = row && look.day(row.program_day_id);
        return row && day ? { client: day.client_id, key: `${day.client_id}|${row.exercise_id}` } : null;
      };
      const groups = new Set<string>();
      for (const id of rowsMarked) {
        const g = groupOf(look.row(id));
        if (g) groups.add(g.key);
      }
      takeGroup = (client, exercise) => clientsMarked.has(client) || groups.has(`${client}|${exercise}`);
      take = (row) => {
        const g = groupOf(row);
        return !!g && takeGroup!(g.client, row.exercise_id);
      };
    }

    // A reset pinned before its number went on carries it now (once; see
    // carryEarlierResets), before the lifts from it on move the rows again.
    const carried = carryEarlierResets(look, take);
    if (carried) persist();
    // Every exercise on the plan is worked out (24 Nov): one with no set left takes back a raise as well.
    let moved = 0;
    const record = targetRecordFor(full);
    for (const [c, e] of look.groups()) {
      if (takeGroup && !takeGroup(c, e)) continue;
      moved += progressExercise(c, e, look, record);
    }
    if (moved) persist();
    noteTargetsRecomputed(record, moved);

    if (full) st.fullOn = today;
    // Only the day's own full pass, with nothing marked waiting, can say a write marked nothing: at start, after a list
    // changed, or with marks pending, moving a weight is the pass's job.
    if (full && nightly && before && !reshaped && !asked && rowsMarked.size === 0 && clientsMarked.size === 0 && (carried || moved)) {
      console.warn(`[progress] the day's full pass moved weights on ${moved} row${moved === 1 ? "" : "s"}${carried ? " and carried a reset" : ""}: a write did not mark them (markProgressRow)`);
    }
    st.shape = progressShape(sr);
  } catch (e) {
    // A pass that failed leaves its marks for the next one (the pass is idempotent), as the minute's full pass retried
    // every row before, so nothing waits for the night.
    for (const id of rowsMarked) st.rows.add(id);
    for (const c of clientsMarked) st.clients.add(c);
    if (asked) st.all = true;
    throw e;
  }
}

/**
 * runProgressPass with SETS_STORE=pg (quest 10). The same rule on the same exercises, with two differences forced by the
 * sets being read before it (dueJobs.ts): a list that changed names the clients it touched (progressSnapDiff) rather
 * than making the pass a full one, and the pass runs only on what its view holds (`covers`). What it decides is decided
 * here, from the state as the pass runs (never from the scope the fetch was cut by, which may be older): a full pass
 * wanted (at start, the day's first, asked, an exercise gone) on a view that is not every set runs the clients it holds
 * and leaves the full pass for the next tick, its day not marked done; a marked client or row the view doesn't hold is
 * put back for the next tick, never consumed with no sets.
 */
function runProgressPassPg(sr: SetRows, covers: ReadonlySet<number> | null) {
  const st = progressState();
  const today = localDateStr();
  const before = st.shape;
  const shape = progressShape(sr);
  const reshaped = shapeMoved(before, shape);
  const nightly = st.fullOn !== today;
  const asked = st.all;
  const snapNow = reshaped || !st.snap ? progressSnap() : st.snap;
  const diff = !st.snap ? { all: true, clients: new Set<number>() } : reshaped ? progressSnapDiff(st.snap, snapNow) : { all: false, clients: new Set<number>() };
  const fullWanted = asked || nightly || diff.all;
  const full = fullWanted && covers == null;

  // As in memory mode: the reset copies mended first; it marks what it mends.
  if (unpinCopiedResets()) persist();

  const rowsMarked = st.rows;
  const clientsMarked = new Set([...st.clients, ...diff.clients]);
  st.rows = new Set();
  st.clients = new Set();
  st.all = false;
  const putBack = (rows: Iterable<number>, clients: Iterable<number>) => {
    for (const id of rows) st.rows.add(id);
    for (const c of clients) st.clients.add(c);
  };
  // Left for the next tick: the full pass (its day not marked), and every mark of a client the view doesn't hold.
  if (fullWanted && !full) st.all = true;
  const held = (c: number) => covers == null || covers.has(c);
  const done = () => {
    st.shape = shape;
    st.snap = snapNow;
  };
  if (!full && rowsMarked.size === 0 && clientsMarked.size === 0) {
    done();
    return;
  }

  try {
    const look = progressIndex(sr);
    let take: ((row: StoredAssignment) => boolean) | undefined;
    let takeGroup: ((client: number, exercise: number) => boolean) | undefined;
    if (!full) {
      const groupOf = (row: StoredAssignment | undefined) => {
        const day = row && look.day(row.program_day_id);
        return row && day ? { client: day.client_id, key: `${day.client_id}|${row.exercise_id}` } : null;
      };
      const groups = new Set<string>();
      const rowsOut: number[] = [];
      for (const id of rowsMarked) {
        const g = groupOf(look.row(id));
        if (!g) continue;
        if (held(g.client)) groups.add(g.key);
        else rowsOut.push(id);
      }
      putBack(rowsOut, [...clientsMarked].filter((c) => !held(c)));
      const takenClients = new Set([...clientsMarked].filter(held));
      if (covers) sr.need("runProgressPass", [...new Set([...takenClients, ...[...groups].map((k) => Number(k.split("|")[0]))])]);
      takeGroup = (client, exercise) => held(client) && (takenClients.has(client) || groups.has(`${client}|${exercise}`));
      take = (row) => {
        const g = groupOf(row);
        return !!g && takeGroup!(g.client, row.exercise_id);
      };
    }
    const carried = carryEarlierResets(look, take);
    if (carried) persist();
    let moved = 0;
    const record = targetRecordFor(full);
    for (const [c, e] of look.groups()) {
      if (takeGroup && !takeGroup(c, e)) continue;
      moved += progressExercise(c, e, look, record);
    }
    if (moved) persist();
    noteTargetsRecomputed(record, moved);
    if (full) st.fullOn = today;
    if (full && nightly && before && !reshaped && !asked && rowsMarked.size === 0 && clientsMarked.size === 0 && (carried || moved)) {
      console.warn(`[progress] the day's full pass moved weights on ${moved} row${moved === 1 ? "" : "s"}${carried ? " and carried a reset" : ""}: a write did not mark them (markProgressRow)`);
    }
    done();
  } catch (e) {
    putBack(rowsMarked, clientsMarked);
    if (asked || (fullWanted && !full)) st.all = true;
    throw e;
  }
}

// ---- Ownership lookups, used only for authorization ----
//
// Some client-callable actions identify their target by a nested id (a
// workout assignment, a photo slot) rather than by client id. These resolve
// that id back to the owning client so the action can check the caller is
// actually allowed to touch it, instead of trusting the form.

export function getClientIdForAssignment(assignmentId: number): number | null {
  const data = getData();
  const assignment = data.workout_assignments.find((wa) => wa.id === assignmentId);
  if (!assignment) return null;
  const day = data.program_days.find((pd) => pd.id === assignment.program_day_id);
  return day?.client_id ?? null;
}

export function getExerciseIdForAssignment(assignmentId: number): number | null {
  return getData().workout_assignments.find((wa) => wa.id === assignmentId)?.exercise_id ?? null;
}

export function getClientIdForPhotoSlot(slotId: number): number | null {
  return getData().photo_slots.find((s) => s.id === slotId)?.client_id ?? null;
}


export function getLogsForAssignment(sr: SetRows, workoutAssignmentId: number): SetLog[] {
  sr.needRows("getLogsForAssignment", [workoutAssignmentId]);
  return sr.logs.filter((sl) => sl.workout_assignment_id === workoutAssignmentId).sort((a, b) => a.set_number - b.set_number);
}

// Who owns a logged set, via its assignment — so the client-side edit action
// can check the caller before touching it (sets/rows.ts fetchSetOwner: one primary-key read in pg mode).
export async function getClientIdForSetLog(setLogId: number): Promise<number | null> {
  const owner = await fetchSetOwner(setLogId);
  return owner ? getClientIdForAssignment(owner.rowId) : null;
}

// A set typed wrong gets corrected in place: same row, same set number,
// new figures. logged_at keeps the original time, since that is when the
// set was actually done.
export async function updateSetLog(setLogId: number, weightKg: number | null, reps: number | null, rpeActual: number | null) {
  const owner = await fetchSetOwner(setLogId);
  if (!owner) return;
  const wa = getData().workout_assignments.find((x) => x.id === owner.rowId);
  await writeSets(
    "w.set.update",
    owner.clientId,
    () => (wa ? progressReach(wa) : [owner.rowId]),
    (box) => {
      const log = box.logs.find((sl) => sl.id === setLogId);
      if (!log) return null;
      log.weight_kg = weightKg;
      log.reps = reps;
      log.rpe_actual = rpeActual;
      markProgressRow(log.workout_assignment_id);
      box.persist();
      return log.workout_assignment_id;
    },
    { afterCommit: (rowId, view) => void (rowId != null && progressTargetFromLogs(view, rowId)) }
  );
}

export type WeekLogGroup = { weekStart: string; logs: SetLog[] };

// The program itself is a single deployed template (one assignment per
// exercise per day), but the client logs against it every real week they
// train — so a coach comparing "week 1 vs week 2" is really asking to group
// the same assignment's logs by the calendar week they were logged in. Most
// recent week first, so scrolling down goes further back in time.
export function getLogsForAssignmentByWeek(sr: SetRows, workoutAssignmentId: number): WeekLogGroup[] {
  sr.needRows("getLogsForAssignmentByWeek", [workoutAssignmentId]);
  const logs = sr.logs.filter((sl) => sl.workout_assignment_id === workoutAssignmentId);
  const byWeek = new Map<string, SetLog[]>();
  logs.forEach((l) => {
    const week = weekStart(l.logged_at.slice(0, 10));
    if (!byWeek.has(week)) byWeek.set(week, []);
    byWeek.get(week)!.push(l);
  });
  return Array.from(byWeek.entries())
    .map(([ws, weekLogs]) => ({
      weekStart: ws,
      logs: weekLogs.sort((a, b) => a.set_number - b.set_number || (a.logged_at < b.logged_at ? -1 : 1)),
    }))
    .sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1));
}

// ---- Training table columns: coach-configurable, same pattern as
// Measurements/Trackers. "Exercise", "Logged by client", and remove stay
// fixed/structural; everything else (Sets, Reps, Weight goal, RPE, Tempo,
// Notes, plus any custom columns the coach adds) can be hidden, renamed, or
// added to per client. ----

export type TrainingColumn = {
  id: number;
  client_id: number;
  key: string;
  label: string;
  kind: "builtin" | "custom";
  visible: boolean;
  order_index: number;
};
export type AssignmentCustomValue = { id: number; workout_assignment_id: number; column_id: number; value: string };

// Every prescription column the coach can switch on, in the order they're
// offered. Notes is deliberately NOT here: it is always rendered on every
// row, so it is neither toggleable nor counted against the cap — a note is
// how a coach talks to the client about a movement, not an optional metric.
export const AVAILABLE_TRAINING_COLUMNS: { key: string; label: string; placeholder: string }[] = [
  { key: "sets", label: "Sets", placeholder: "3" },
  { key: "reps", label: "Reps", placeholder: "8-10" },
  { key: "weight_goal", label: "Weight", placeholder: "kg" },
  { key: "rpe", label: "RPE", placeholder: "8" },
  { key: "tempo", label: "Tempo", placeholder: "2-0-2" },
  { key: "rest", label: "Rest", placeholder: "90s" },
];

// Distance and Time were exercise columns too, from before cardio had a
// table of its own. They belong to cardio (CARDIO_COLUMNS), so they are no
// longer offered for exercises, and a client who had one switched on simply
// stops seeing it. What was typed in them stays on the exercise; it is only
// not shown.
const RETIRED_EXERCISE_KEYS = new Set(["distance", "time"]);

// Six at once. Past that the grid stops fitting a 1440 canvas beside the
// logged-sets panel, which is the column that actually matters.
export const MAX_TRAINING_COLUMNS = 6;

const DEFAULT_TRAINING_COLUMNS: { key: string; label: string }[] = [
  { key: "sets", label: "Sets" },
  { key: "reps", label: "Reps" },
  { key: "weight_goal", label: "Weight" },
  { key: "rpe", label: "RPE" },
  { key: "tempo", label: "Tempo" },
  { key: "notes", label: "Notes" },
];

// Cardio asks for different things than a lift does, so it has its own
// columns rather than borrowing the exercise ones. They live in the same
// table under their own keys, so one mapping still loads and saves them.
export const CARDIO_COLUMNS: { key: string; field: "time" | "pace" | "incline" | "distance"; label: string }[] = [
  { key: "cardio_time", field: "time", label: "Time" },
  { key: "cardio_pace", field: "pace", label: "Pace" },
  { key: "cardio_incline", field: "incline", label: "Incline" },
  { key: "cardio_distance", field: "distance", label: "Distance" },
];
const isCardioKey = (key: string) => CARDIO_COLUMNS.some((c) => c.key === key);

/** The cardio columns and whether each is on. All four start on. */
export function listCardioColumns(clientId: number) {
  const data = getData();
  const rows = data.training_columns.filter((c) => c.client_id === clientId && isCardioKey(c.key));
  return CARDIO_COLUMNS.map((def) => {
    const row = rows.find((r) => r.key === def.key);
    return { key: def.key, field: def.field, label: row?.label ?? def.label, visible: row ? row.visible : true };
  });
}

export function setCardioColumnVisible(clientId: number, key: string, visible: boolean) {
  if (!isCardioKey(key)) return;
  const data = getData();
  const row = data.training_columns.find((c) => c.client_id === clientId && c.key === key);
  if (row) row.visible = visible;
  else
    data.training_columns.push({
      id: allocId("training_columns"),
      client_id: clientId,
      key,
      label: CARDIO_COLUMNS.find((c) => c.key === key)!.label,
      kind: "builtin",
      visible,
      order_index: 100 + CARDIO_COLUMNS.findIndex((c) => c.key === key),
    });
  persist();
}

export function listTrainingColumns(clientId: number): TrainingColumn[] {
  const data = getData();
  const existing = data.training_columns.filter((c) => c.client_id === clientId && !isCardioKey(c.key));
  if (existing.length === 0) {
    DEFAULT_TRAINING_COLUMNS.forEach((def, i) => {
      data.training_columns.push({
        id: allocId("training_columns"),
        client_id: clientId,
        key: def.key,
        label: def.label,
        kind: "builtin",
        visible: true,
        order_index: i,
      });
    });
    persist();
    return data.training_columns.filter((c) => c.client_id === clientId && !isCardioKey(c.key)).sort(columnOrder);
  }
  return existing.filter((c) => !isCardioKey(c.key) && !RETIRED_EXERCISE_KEYS.has(c.key)).sort(columnOrder);
}

// Notes is prose and reads last whatever order the other columns were
// switched on in; a column added later would otherwise land after it.
function columnOrder(a: TrainingColumn, b: TrainingColumn) {
  const an = a.key === "notes" ? 1 : 0;
  const bn = b.key === "notes" ? 1 : 0;
  return an - bn || a.order_index - b.order_index;
}

/** "90s", "1:30", "2 min", "120" → seconds; blank → null. */
export function parseRestSeconds(raw: string): number | null {
  const t = raw.trim().toLowerCase().replace(",", ".");
  if (!t) return null;
  const mmss = t.match(/^(\d+):(\d{1,2})$/);
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
  const m = t.match(/^(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds?|m|min|mins|minutes?)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2] ?? "s";
  return Math.round(unit.startsWith("m") ? n * 60 : n);
}

/** Seconds → "90s" or "2:30" for the coach's cell; "" for none. */
export function formatRestSeconds(seconds: number | null | undefined): string {
  if (seconds == null) return "";
  if (seconds < 60 || seconds % 30 !== 0) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return sec ? `${m}:${String(sec).padStart(2, "0")}` : `${m} min`;
}

/**
 * The columns actually rendered as prescription inputs, in order — Notes
 * excluded, since it's rendered separately and always.
 */
export function listPrescriptionColumns(clientId: number): TrainingColumn[] {
  return listTrainingColumns(clientId).filter((c) => c.key !== "notes" && c.visible);
}

/**
 * Every column the coach can pick from: the ones already on this client
 * (whatever their visibility) plus any builtin they haven't added yet, so
 * the chip row shows all six from the start rather than only what exists.
 * Notes is filtered out — it isn't a choice.
 */
export function listColumnChoices(clientId: number) {
  const existing = listTrainingColumns(clientId).filter((c) => c.key !== "notes");
  const byKey = new Map(existing.map((c) => [c.key, c]));
  const builtins = AVAILABLE_TRAINING_COLUMNS.map((def) => {
    const row = byKey.get(def.key);
    return {
      id: row?.id ?? null,
      key: def.key,
      label: row?.label ?? def.label,
      kind: "builtin" as const,
      visible: row?.visible ?? false,
    };
  });
  const customs = existing
    .filter((c) => c.kind === "custom")
    .map((c) => ({ id: c.id, key: c.key, label: c.label, kind: "custom" as const, visible: c.visible }));
  return [...builtins, ...customs];
}

/**
 * Switch a builtin column on or off, creating the row the first time it's
 * used. Refuses to exceed MAX_TRAINING_COLUMNS rather than silently
 * dropping one — the UI greys the remaining chips at the cap, so hitting
 * this is a race, not a normal path.
 */
export function setBuiltinColumnVisible(clientId: number, key: string, visible: boolean) {
  const data = getData();
  const all = listTrainingColumns(clientId);
  if (visible && all.filter((c) => c.key !== "notes" && c.visible).length >= MAX_TRAINING_COLUMNS) return;

  const existing = all.find((c) => c.client_id === clientId && c.key === key);
  if (existing) {
    existing.visible = visible;
    persist();
    return;
  }
  const def = AVAILABLE_TRAINING_COLUMNS.find((d) => d.key === key);
  if (!def) return;
  data.training_columns.push({
    id: allocId("training_columns"),
    client_id: clientId,
    key: def.key,
    label: def.label,
    kind: "builtin",
    visible,
    order_index: AVAILABLE_TRAINING_COLUMNS.findIndex((d) => d.key === key),
  });
  persist();
}

export function updateTrainingColumn(id: number, label: string) {
  const data = getData();
  const col = data.training_columns.find((c) => c.id === id);
  if (col) {
    col.label = label;
    persist();
  }
}

export function setTrainingColumnVisible(id: number, visible: boolean) {
  const data = getData();
  const col = data.training_columns.find((c) => c.id === id);
  if (col) {
    col.visible = visible;
    persist();
  }
}

export function addCustomTrainingColumn(clientId: number, label: string) {
  const data = getData();
  const maxOrder = Math.max(0, ...data.training_columns.filter((c) => c.client_id === clientId).map((c) => c.order_index));
  const id = allocId("training_columns");
  data.training_columns.push({
    id,
    client_id: clientId,
    key: `custom_${id}`,
    label,
    kind: "custom",
    visible: true,
    order_index: maxOrder + 1,
  });
  persist();
}

export function removeCustomTrainingColumn(id: number) {
  const data = getData();
  data.training_columns = data.training_columns.filter((c) => c.id !== id);
  data.assignment_custom_values = data.assignment_custom_values.filter((v) => v.column_id !== id);
  persist();
}

export function getCustomValues(columnIds: number[]): AssignmentCustomValue[] {
  return getData().assignment_custom_values.filter((v) => columnIds.includes(v.column_id));
}

export function setAssignmentCustomValue(workoutAssignmentId: number, columnId: number, value: string) {
  const data = getData();
  const existing = data.assignment_custom_values.find(
    (v) => v.workout_assignment_id === workoutAssignmentId && v.column_id === columnId
  );
  if (existing) {
    existing.value = value;
  } else {
    data.assignment_custom_values.push({
      id: allocId("assignment_custom_values"),
      workout_assignment_id: workoutAssignmentId,
      column_id: columnId,
      value,
    });
  }
  persist();
}

export type CompletedDay = {
  dayId: number;
  dayOfWeek: number;
  label: string | null;
  weekNumber: number;
  completedAt: string;
};

// Percent change in logged weight for one exercise, earliest log through
// the given program week — a fast "is this number trending up" signal for
// the coach next to the last-week target/actual reference, rather than
// needing to open the full Strength Progress chart to eyeball a direction.
// Scoped to logs from weeks <= throughWeekNumber so the badge reflects how
// far the client has come AS OF the week being viewed, instead of a single
// whole-history number that reads the same on every week.
//
// With gyms, pass the gym: another gym's machine is a different weight, so
// mixing the two would read a gym switch as a drop. undefined is every set.
export function getExerciseWeightTrendPct(
  sr: SetRows,
  clientId: number,
  exerciseId: number,
  throughWeekNumber: number,
  gymId?: number | null
): number | null {
  const data = getData();
  sr.need("getExerciseWeightTrendPct", clientId);
  const home = homeGymId(clientId);
  const atGym = (l: SetLog) => gymId === undefined || home == null || (l.gym_id ?? home) === (gymId ?? home);
  const assignmentIds = new Set(
    data.workout_assignments
      .filter((wa) => {
        if (wa.exercise_id !== exerciseId) return false;
        const day = data.program_days.find((pd) => pd.id === wa.program_day_id);
        return day?.client_id === clientId && day.week_number <= throughWeekNumber;
      })
      .map((wa) => wa.id)
  );
  const logs = sr.logs
    .filter((l) => assignmentIds.has(l.workout_assignment_id) && l.weight_kg != null && atGym(l))
    .sort((a, b) => (a.logged_at < b.logged_at ? -1 : 1));
  if (logs.length < 2) return null;
  const first = logs[0].weight_kg as number;
  const last = logs[logs.length - 1].weight_kg as number;
  if (first === 0) return null;
  return ((last - first) / first) * 100;
}

// ---- Admin panel: client summary + invoices + the trend graph ----

export type Invoice = Data["invoices"][number];

export function listInvoices(clientId: number): Invoice[] {
  return getData()
    .invoices.filter((inv) => inv.client_id === clientId)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

export function addInvoice(
  clientId: number,
  description: string,
  amount: number,
  status: Invoice["status"]
) {
  const data = getData();
  const now = new Date().toISOString().replace("T", " ").slice(0, 19);
  data.invoices.push({
    id: allocId("invoices"),
    client_id: clientId,
    description,
    amount,
    status,
    created_at: now,
    updated_at: now,
  });
  persist();
}

export function setInvoiceStatus(invoiceId: number, status: Invoice["status"]) {
  const data = getData();
  const inv = data.invoices.find((i) => i.id === invoiceId);
  if (inv) {
    inv.status = status;
    inv.updated_at = new Date().toISOString().replace("T", " ").slice(0, 19);
    persist();
  }
}

// A quick client summary for the admin panel header row.
/**
 * Everything the right-hand client overview panel shows, assembled in one
 * pass. Built as a single query rather than a dozen calls from the component
 * because the panel is on screen for every client, on every tab — the cost of
 * walking the store repeatedly is paid on every single admin render.
 */
export type OverviewInfoRow = { label: string; value: string; field?: string; tone?: "good" };

export type OverviewPanel = {
  name: string;
  initial: string;
  avatarPath: string | null;
  clientSince: string | null;
  phase: string | null;
  /** value is the figure; suffix is the unit or qualifier beside it, set
   *  in a lighter weight so the number reads first. */
  snapshot: { label: string; value: string; suffix?: string; attention?: boolean }[];
  /** The phase running on each track, and how far through it they are. */
  tags: { label: string; track: "training" | "nutrition" | "lifestyle"; weekNow: number; weeks: number }[];
  /** Age · client since · city · email, for the line under the name. */
  meta: { age: string | null; since: string | null; city: string | null; email: string | null };
  coachNote: { text: string; savedLabel: string | null };
  goals: ClientGoal[];
  /** value is "" when empty; field names the card field that edits it, absent
   *  on rows derived from elsewhere (plan, current week, weight). */
  memberInfo: OverviewInfoRow[];
  coachingInfo: OverviewInfoRow[];
  /** recent: logged this week. */
  activity: { id: string; when: string; text: string; recent: boolean }[];
  /** The raw, editable values behind the two info blocks.
   *
   * The blocks above are formatted for reading ("178 cm", "—"); an edit form
   * needs what's actually stored, or saving an untouched field would write
   * the em dash back into the record. Plan, current week and current weight
   * are deliberately absent: they are derived from the live programme and the
   * client's own logs, and typing over them would be a lie. */
  card: {
    name: string;
    birthdate: string;
    gender: string;
    height_cm: string;
    email: string;
    phone_code: string;
    phone: string;
    /** The street and number; the rest of the address in parts (23 Oct, lib/address.ts). */
    address: string;
    postcode: string;
    city: string;
    region: string;
    country_code: string;
    country: string;
    coaching_start_date: string;
    goal_phase: string;
    goal_phase_from_plan: string | null;
    goal_date: string;
    check_in_day: string;
    starting_weight_kg: string;
  };
};

/** feedOf: the coach's feed, when the caller reads it too (loadHome): asked for here at the same moment, built once. */
export function getOverviewPanel(clientId: number, feedOf: () => FeedEvent[], ck: CheckInRows, sr: SetRows): OverviewPanel {
  const client = getClient(clientId);
  const profile = getClientProfile(clientId);
  const nutrition = getNutritionGoalsSummary(clientId);
  const weight = getLatestWeight(ck, clientId);
  const invoices = listInvoices(clientId);
  const today = localDateStr();

  const text =(v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));
  // Weight now against the starting weight, with a true minus sign.
  const weightChange = (() => {
    if (weight == null || profile.starting_weight_kg == null) return "";
    const delta = Math.round((weight - profile.starting_weight_kg) * 10) / 10;
    const abs = Number.isInteger(delta) ? String(Math.abs(delta)) : Math.abs(delta).toFixed(1);
    return `${delta < 0 ? "−" : delta > 0 ? "+" : ""}${abs} kg`;
  })();

  const nextMeeting = listMeetings(clientId)
    .filter((m) => m.status === "scheduled" && m.date >= today)
    .sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)))[0];

  const unpaid = invoices.filter((i) => i.status !== "paid").length;
  const dailyMetrics = listMetricDefinitions(clientId, "daily").length;
  const weeklyMetrics = listMetricDefinitions(clientId, "weekly").length;
  const metricCount = dailyMetrics + weeklyMetrics + listMonthlyMetricsAsked(clientId).length;

  // Weight now against where it was when the block began, not against a
  // figure from six months ago: inside a cut, "−0.8 kg this phase" is the
  // number a coach acts on, and "+1.6 kg since the start" is history.
  const weightPhase =
    getCurrentPhase(clientId, "nutrition") ?? getCurrentPhase(clientId, "training") ?? getCurrentPhase(clientId, "lifestyle");
  const weightMove = (() => {
    if (weight == null) return "";
    const series = getWeightSeriesAll(ck, clientId);
    let base: number | null = null;
    let when = "since the start";
    if (weightPhase && series.length > 0) {
      // What they weighed going in: whichever reading sits nearest the day
      // the phase began, either side of it. Taking the last one BEFORE it
      // reached back months when a client had stopped logging, and taking
      // the first one INSIDE it missed the start when they logged late.
      const start = new Date(`${weightPhase.start_week}T00:00:00`).getTime();
      const nearest = series.reduce((best, s) =>
        Math.abs(new Date(`${s.date}T00:00:00`).getTime() - start) < Math.abs(new Date(`${best.date}T00:00:00`).getTime() - start) ? s : best
      );
      // A reading more than a month either side of the start is not what
      // they weighed at the start; fall back to the coaching figure.
      if (Math.abs(new Date(`${nearest.date}T00:00:00`).getTime() - start) <= 31 * 86400000) {
        base = nearest.value;
        when = "this phase";
      }
    }
    if (base == null) base = profile.starting_weight_kg ?? null;
    if (base == null) return "";
    const delta = Math.round((weight - base) * 10) / 10;
    if (delta === 0) return `level ${when}`;
    const abs = Number.isInteger(delta) ? String(Math.abs(delta)) : Math.abs(delta).toFixed(1);
    return `${delta < 0 ? "−" : "+"}${abs} kg ${when}`;
  })();

  // Workouts done this week against what's owed — the figure a coach glances
  // at first, so it leads the snapshot.
  const liveProgram = getDeployedProgram(clientId);
  const liveWeek = liveProgram ? liveProgram.start_week + getProgramCurrentWeekIndex(liveProgram) - 1 : null;
  let trained = 0;
  let planned = 0;
  if (liveWeek != null) {
    // Their rows read once, not the whole store per row (23 Oct, speed).
    const ix = trainingIndex(sr, clientId);
    weekIn(ix, clientId, liveWeek).forEach((d) => {
      const assignments = assignmentsForDayIn(ix, d.id);
      if (assignments.length === 0) return;
      planned++;
      if (assignments.some((a) => logsForAssignmentIn(ix, a.id).length > 0)) trained++;
    });
  }

  const fmtDate = (iso: string | null | undefined) =>
    iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" }).replace("Sept", "Sep") : "-";

  return {
    name: client?.name ?? "Unknown",
    initial: (client?.name ?? "?").slice(0, 1).toUpperCase(),
    avatarPath: client?.avatar_path ?? null,
    clientSince: profile.coaching_start_date ? `Client since ${fmtDate(profile.coaching_start_date)}` : null,
    phase: effectiveGoalPhase(clientId, profile.goal_phase) || null,
    tags: (["training", "nutrition", "lifestyle"] as const)
      .map((track) => {
        const ph = getCurrentPhase(clientId, track);
        if (!ph) return null;
        // Weeks counted from the phase's first day, which need not be a Monday.
        return { track, label: ph.name, weekNow: phaseWeekIndex(ph.start_week, ph.end_week, today), weeks: phaseWeeks(ph.start_week, ph.end_week) };
      })
      .filter((t): t is { track: "training" | "nutrition" | "lifestyle"; label: string; weekNow: number; weeks: number } => !!t),
    meta: {
      age: profile.birthdate ? `${Math.floor((Date.now() - new Date(`${profile.birthdate}T00:00:00`).getTime()) / 31557600000)}` : null,
      since: profile.coaching_start_date ? fmtDate(profile.coaching_start_date) : null,
      // The town, which is all the header needs: its own part, or on an address typed as one line, its last part.
      city: profile.city || (profile.postcode || profile.country_code || profile.country ? null : ((profile.address ?? "").split(",").map((p) => p.trim()).filter(Boolean).pop() ?? null)),
      email: profile.email || null,
    },
    coachNote: {
      text: client?.coach_note ?? "",
      savedLabel: client?.coach_note_at ? dayMonth(client.coach_note_at) : null,
    },
    snapshot: [
      {
        // No "done this week" under it and no amber on the figure: the label
        // says what it is, and a week that has only just started is not a
        // problem to be coloured.
        label: "Training",
        value: planned ? `${trained} of ${planned}` : "-",
        suffix: planned ? "sessions this week" : undefined,
      },
      {
        label: "Next meeting",
        value: nextMeeting ? dayMonth(nextMeeting.date) : "None booked",
        suffix: nextMeeting ? nextMeeting.time : undefined,
        attention: !nextMeeting,
      },
      {
        // The figure and, under it, what it is made of — a coach reading
        // "2,929" wants to know whether that is 200g of protein or 120.
        label: "Nutrition goal",
        value: nutrition.trainingKcal ? `${nutrition.trainingKcal.toLocaleString("en-US")} kcal` : "-",
        suffix: nutrition.trainingKcal
          ? `P ${nutrition.trainingProtein} · C ${nutrition.trainingCarbs} · F ${nutrition.trainingFats}`
          : undefined,
      },
      { label: "Weight", value: weight != null ? `${weight} kg` : "-", suffix: weightMove || undefined },
      { label: "Metrics tracked", value: String(metricCount), suffix: `${dailyMetrics} daily · ${weeklyMetrics} weekly` },
      { label: "Invoices", value: unpaid ? String(unpaid) : "0", suffix: "outstanding", attention: unpaid > 0 },
    ],
    goals: listClientGoals(clientId),
    // Empty is "", not a dash: the panel shows an Add link there instead.
    memberInfo: [
      { label: "Birthdate", value: text(profile.birthdate), field: "birthdate" },
      { label: "Gender", value: text(profile.gender), field: "gender" },
      { label: "Height", value: profile.height_cm ? `${profile.height_cm} cm` : "", field: "height_cm" },
      { label: "Email", value: text(profile.email), field: "email" },
      // Code and number joined for show: "+31 6 45787628".
      { label: "Phone", value: profile.phone ? [profile.phone_code, profile.phone].filter(Boolean).join(" ") : "", field: "phone" },
      // The parts on one line: the street, the postcode and city, the country (23 Oct).
      { label: "Address", value: addressLine(profile), field: "address" },
    ],
    // The goal / phase is the pill under the name, so it isn't repeated here.
    coachingInfo: [
      { label: "Plan", value: liveProgram?.name || "" },
      // The two dates sit together: the block a client is in reads as a span.
      { label: "Start date", value: text(profile.coaching_start_date), field: "coaching_start_date" },
      { label: "Goal date", value: text(profile.goal_date), field: "goal_date" },
      { label: "Current week", value: liveWeek != null ? `Week ${liveWeek}` : "" },
      { label: "Check-in day", value: text(profile.check_in_day), field: "check_in_day" },
      { label: "Starting weight", value: profile.starting_weight_kg ? `${profile.starting_weight_kg} kg` : "", field: "starting_weight_kg" },
      { label: "Current weight", value: weight != null ? `${weight} kg` : "" },
      { label: "Change", value: weightChange, tone: "good" },
    ],
    activity: feedOf()
      .filter((e) => e.clientId === clientId)
      .slice(0, 8)
      .map((e) => ({
        id: e.id,
        when: feedTimeLabel(e.at, e.timeKnown),
        text: e.text.charAt(0).toUpperCase() + e.text.slice(1),
        recent: e.at >= new Date(`${weekStart(today)}T00:00:00`).getTime(),
      })),
    card: {
      name: client?.name ?? "",
      birthdate: profile.birthdate ?? "",
      gender: profile.gender ?? "",
      height_cm: profile.height_cm != null ? String(profile.height_cm) : "",
      email: profile.email ?? "",
      phone_code: profile.phone_code ?? "",
      phone: profile.phone ?? "",
      address: profile.address ?? "",
      postcode: profile.postcode ?? "",
      city: profile.city ?? "",
      region: profile.region ?? "",
      country_code: profile.country_code ?? "",
      country: profile.country ?? "",
      coaching_start_date: profile.coaching_start_date ?? "",
      goal_phase: profile.goal_phase ?? "",
      // When the Plan tab has a phase running this week, that is the goal /
      // phase: the card shows it read-only and points at the plan.
      goal_phase_from_plan: getCurrentPhase(clientId, "nutrition")?.name ?? null,
      goal_date: profile.goal_date ?? "",
      check_in_day: profile.check_in_day ?? "",
      starting_weight_kg:
        profile.starting_weight_kg != null ? String(profile.starting_weight_kg) : "",
    },
  };
}

// ---- Cross-client activity feed ----
// Every event here is sourced from real, timestamped writes elsewhere in the
// store — nothing here is synthesized. When a new kind of client logging is
// built, add a branch here rather than faking events in the UI.

export type FeedCategory = "training" | "nutrition" | "measurements" | "notes" | "billing" | "messages";

export type FeedEvent = {
  id: string;
  category: FeedCategory;
  clientId: number;
  clientName: string;
  /** Epoch ms, so every kind of stamp orders and groups together. */
  at: number;
  /** False for check-in values saved before they carried a time: the day
      is known, the hour is not. */
  timeKnown: boolean;
  /** The admin tab the row opens on. */
  tab: string;
  /** The training session the event is about, so its card can carry the dot. */
  dayId?: number;
  /** Exactly what the row is about, for a link that lands on it (the redesign's
      feedHref): a session in its week, a food day, a programme, an invoice. */
  target?: { kind: "session"; dayId: number; week: number; /** An exercise in it (a video), landed on (24 Oct). */ rowId?: number } | { kind: "checkin"; section: string; period: string } | { kind: "sheet"; period: string } | { kind: "food"; date: string } | { kind: "program"; programId: number } | { kind: "invoice"; invoiceId: number } | { kind: "gone" } | { kind: "chat"; messageId: number; link: MessageLink | null };
  /** What happened, written to follow the client's name. */
  text: string;
  /** What happened for the coach's logs (Home's and the Feed's Activity; 23 Oct, Alex: "the rest is irrelevant on an
      overall feed"): the thing alone, capitalised, no facts after it. "Completed Session 3", "Did the daily check-in",
      "Logged food for 15/10" (the day only when it isn't the row's own). */
  thing: string;
  /** The client's own words, when the event carries them. A note here also waits to be read on Home (getClientHome). */
  note: string | null;
  /** The client's own words the logs quote after the thing when they are not `note`: a session's note (its copy in the
      chat is what waits for a reply), what a call they asked for is about, a video's words. The logs read activityWords. */
  quote?: string | null;
  /** An event the client added: its kind (an EventTypeId, or a coach's own category), for its icon on the logs. */
  eventKind?: string | null;
  /** A session's row: how it stands (sessionNews), so the Since lines count what the logs show, once a session. */
  session?: SessionState;
  /** Words another row already quotes (a session's note, which the app also sends to the chat): the logs leave it out. */
  echo?: boolean;
  /** A workout from the phone's health store (16 Nov): the coach's logs alone, never a session, a dot or news. */
  health?: boolean;
  /** Progress picture thumbnails. */
  thumbs: string[];
};

/** The client's own words a log row quotes after its thing, or none. */
export const activityWords = (e: Pick<FeedEvent, "quote" | "note">): string | null => (e.quote ?? e.note)?.trim() || null;

/** A session as the coach's logs tell it. */
export type SessionState = "completed" | "ended" | "part";

/**
 * A session as the coach's logs tell it (23 Oct, Alex: one entry a session, its cardio inside it, never a row of its
 * own). Completed: every planned set and every cardio in (as isSessionComplete counts it), at the moment the last of
 * them came in. Else ended (the client pressed End, or endStaleSessions did) with something logged or a note: at its
 * end. Else, still open with a cardio ticked or every set in: done in part, at its latest set or tick. Else nothing to
 * tell: a half-done session is not news. A free session's sets are as many as were logged, so it completes as before.
 */
export function sessionNews(
  day: { session_ended_at?: string; session_note?: string },
  assignments: { id: number; sets: number }[],
  logs: { workout_assignment_id: number; logged_at: string }[],
  cardio: { id: number }[],
  ticks: { cardio_entry_id: number; done_at: string }[]
): { state: SessionState; at: number } | null {
  const ids = new Set(cardio.map((c) => c.id));
  const moments = [
    ...logs.map((l) => ({ ms: stampMs(l.logged_at), set: l.workout_assignment_id, cardio: null as number | null })),
    ...ticks.filter((t) => ids.has(t.cardio_entry_id)).map((t) => ({ ms: stampMs(t.done_at), set: null as number | null, cardio: t.cardio_entry_id })),
  ]
    .filter((m) => Number.isFinite(m.ms))
    .sort((a, b) => a.ms - b.ms);
  const seen = new Map<number, number>();
  const ticked = new Set<number>();
  const setsIn = () => assignments.every((a) => (seen.get(a.id) ?? 0) >= setsDue(a));
  if (assignments.length > 0 || cardio.length > 0) {
    for (const m of moments) {
      if (m.set != null) seen.set(m.set, (seen.get(m.set) ?? 0) + 1);
      if (m.cardio != null) ticked.add(m.cardio);
      if (setsIn() && ticked.size >= ids.size) return { state: "completed", at: m.ms };
    }
  }
  if (day.session_ended_at && (moments.length > 0 || day.session_note?.trim())) {
    const at = stampMs(day.session_ended_at);
    if (Number.isFinite(at)) return { state: "ended", at };
  }
  if (moments.length > 0 && (ticked.size > 0 || (assignments.length > 0 && setsIn()))) return { state: "part", at: moments[moments.length - 1].ms };
  return null;
}

// Stamps come in two shapes: ISO instants, and "YYYY-MM-DD HH:MM:SS" in
// server-local time (set logs, cardio; see localStamp). Reading the second
// as UTC put every workout two hours late in Amsterdam.
function stampMs(at: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(at);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
  return new Date(at).getTime();
}
// A day with no time: midday, so it files under its own day.
const middayMs = (day: string) => stampMs(`${day} 12:00:00`);
const latestOf = (a: string | null, b: string | undefined) => (b && (!a || stampMs(b) > stampMs(a)) ? b : a);

/** The coach's feed dates its words day/month (20 Oct, Alex). */
const feedDay = dayMonth;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const feedValue = (v: number) => String(Math.round(v * 10) / 10);

/**
 * What a feed's caller reads of it (21 Nov, the bounded slices of docs/database-plan.md): its clients (every client of
 * the coach by default, or these alone: an action about one client) and how far back, which the food and check-in views
 * are asked for (`need`): every event (`all`: the old admin, a client's own Activity), the events at or after an instant
 * and each client's newest (`feedFrom`: the rail, Needs you, the marks), or each coach's newest n (`coachTop`: Coaches).
 * Each event is built from its own client's rows alone, so a feed of fewer clients gives each of them what the coach's
 * whole feed gives them; events older than what was asked may be missing or partial, and no caller reads them.
 */
export type FeedWant = { clients?: readonly number[]; span: "all" | { feedFrom: number } | { coachTop: number } };

/** Everything one coach's clients logged, newest first, as far back as `want` (the Feed page filters and pages it). */
export function getActivityFeed(coachId: number, chat: ChatCoachView, food: FoodRows, ck: CheckInRows, sr: SetRows, want: FeedWant): FeedEvent[] {
  return activityFeeds([coachId], chat, food, ck, sr, want).get(coachId) ?? [];
}

/**
 * Every listed coach's activity feed in one walk of the store (17 Nov, mission 2: the owner's Coaches list built the
 * whole feed once per coach). Each coach's list is exactly what getActivityFeed always gave them: their clients' events
 * in the order the walk finds them, sorted the same way. The store's rows are filtered to the coaches' clients before
 * they are grouped, so a coach's feed no longer maps every other coach's sets, food, check-ins and chat.
 */
function activityFeeds(coachIds: readonly number[], chat: ChatCoachView, food: FoodRows, ck: CheckInRows, sr: SetRows, want: FeedWant): Map<number, FeedEvent[]> {
  const data = getData();
  chat.covers("activityFeeds", coachIds);
  const feeds = new Map<number, FeedEvent[]>(coachIds.map((id) => [id, []]));
  // Only these coaches' clients: an event for anyone else is dropped in add(), and their rows are left out before that.
  // A caller about some of them alone (want.clients) has only theirs built.
  const only = want.clients ? new Set(want.clients) : null;
  const clientsById = new Map(data.clients.filter((c) => c.coach_id != null && feeds.has(c.coach_id) && (!only || only.has(c.id))).map((c) => [c.id, c] as const));
  // What the food and check-in views are asked for (food/rows.ts FoodSpan, checkins/rows.ts CheckInSpan).
  const foodSpan: FoodSpan = want.span === "all" ? "all" : want.span;
  const ckSpan: CheckInSpan = want.span === "all" ? "all" : "coachTop" in want.span ? { coachTop: want.span.coachTop, of: "all" } : want.span;
  const assignmentsById = new Map(data.workout_assignments.map((wa) => [wa.id, wa] as const));
  // The sessions read below: the clients' own days.
  const ownDays = new Set<number>();
  for (const day of data.program_days) if (clientsById.has(day.client_id)) ownDays.add(day.id);

  const add = (
    clientId: number,
    e: Pick<FeedEvent, "id" | "category" | "at" | "tab" | "text" | "thing"> & Partial<Pick<FeedEvent, "note" | "quote" | "eventKind" | "session" | "echo" | "thumbs" | "timeKnown" | "dayId" | "target" | "health">>
  ) => {
    const client = clientsById.get(clientId);
    if (!client || !Number.isFinite(e.at)) return;
    feeds.get(client.coach_id as number)!.push({ note: null, thumbs: [], timeKnown: true, ...e, clientId, clientName: client.name });
  };

  // "Session 2 · Push A (Week 3)", with the week counted inside its programme.
  const dayTitle = (day: { client_id: number; week_number: number; day_of_week: number; label: string | null; free?: boolean; copy_of?: number }) => {
    const program = data.training_programs.find(
      (p) => p.client_id === day.client_id && day.week_number >= p.start_week && day.week_number < p.start_week + p.total_weeks
    );
    const week = program ? programWeekLabel(program, day.week_number) : `Week ${day.week_number}`;
    if (isRogue(day)) return `Rogue session (${week})`;
    if (day.copy_of != null) return `Duplicate of ${day.label ?? "a session"} (${week})`;
    return `Session ${day.day_of_week}${day.label ? ` · ${day.label}` : ""} (${week})`;
  };
  /** " for 15/10" when the day a row is about isn't the day it is dated (a check-in sent late); nothing on its own day
      (say a thing once: the row's date already says it). */
  const forDayOf = (day: string, at: number) =>
    /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(at) && day !== localDateStr(new Date(at)) ? ` for ${feedDay(day)}` : "";

  // ---- Training ----
  // One row a session (23 Oct, Alex: "they are in the same session, should only be 1 notification"): its sets and its
  // cardio together, as sessionNews tells it. Completed at the moment the last set or cardio came in; ended at its end;
  // still open with a cardio ticked (or every set in and cardio left), done in part at its latest. A cardio tick is
  // never a row of its own. The same id whatever it is, so a session finished later is the one row.
  // Grouped for the clients' own days alone: only those are read (the loops below skip every other client's).
  // The sets a view holds of them (sets/rows.ts: every session whose news may be in the span, whole).
  sr.needFeed("activityFeeds", clientsById.keys(), want.span);
  const logsByDay = new Map<number, SetLog[]>();
  sr.logs.forEach((sl) => {
    const wa = assignmentsById.get(sl.workout_assignment_id);
    if (!wa || !ownDays.has(wa.program_day_id)) return;
    const list = logsByDay.get(wa.program_day_id) ?? [];
    list.push(sl);
    logsByDay.set(wa.program_day_id, list);
  });
  const assignmentsByDay = new Map<number, typeof data.workout_assignments>();
  for (const wa of data.workout_assignments) {
    if (!ownDays.has(wa.program_day_id)) continue;
    const list = assignmentsByDay.get(wa.program_day_id);
    if (list) list.push(wa);
    else assignmentsByDay.set(wa.program_day_id, [wa]);
  }
  const cardioByDay = new Map<number, CardioEntry[]>();
  for (const c of data.cardio_entries ?? []) {
    if (!ownDays.has(c.program_day_id)) continue;
    const list = cardioByDay.get(c.program_day_id);
    if (list) list.push(c);
    else cardioByDay.set(c.program_day_id, [c]);
  }
  // The ticks through the sets' door (with the sets since 22 Nov): the sessions the feed's asks resolved to (needFeed above).
  const tickOf = new Map(sr.ticks.map((l) => [l.cardio_entry_id, l] as const));
  // Its note is the client's words on the row; the copy the app sends to the chat is left out of the logs (echo).
  const sessionNotes = new Map<number, string>();
  for (const day of data.program_days) {
    if (!clientsById.has(day.client_id)) continue;
    const logs = logsByDay.get(day.id) ?? [];
    const cardio = cardioByDay.get(day.id) ?? [];
    const ticks = cardio.flatMap((c) => tickOf.get(c.id) ?? []);
    if (logs.length === 0 && ticks.length === 0 && !day.session_ended_at) continue;
    const assignments = assignmentsByDay.get(day.id) ?? [];
    const news = sessionNews(day, assignments, logs, cardio, ticks);
    if (!news) continue;
    const verb = news.state === "completed" ? "completed" : news.state === "ended" ? "ended" : "did part of";
    const note = day.session_note?.trim() || null;
    if (note) sessionNotes.set(day.id, note);
    const done = assignments.filter((wa) => logs.filter((l) => l.workout_assignment_id === wa.id).length >= setsDue(wa)).length;
    const facts = [
      assignments.length ? (news.state === "completed" ? plural(assignments.length, "exercise") : `${done} of ${plural(assignments.length, "exercise")}`) : null,
      logs.length ? plural(logs.length, "set") : null,
      cardio.length ? `${ticks.length} of ${cardio.length} cardio` : null,
    ].filter(Boolean);
    add(day.client_id, {
      id: `workout-${day.id}`,
      category: "training",
      at: news.at,
      tab: "training",
      dayId: day.id,
      target: { kind: "session", dayId: day.id, week: day.week_number },
      text: `${verb} ${dayTitle(day)}${facts.length ? ` · ${facts.join(", ")}` : ""}`,
      thing: `${verb.charAt(0).toUpperCase()}${verb.slice(1)} ${sessionWords(day)}`,
      quote: note,
      session: news.state,
    });
  }

  // ---- Workouts from the phone's health store (16 Nov, Alex) ----
  // One row a workout the client recorded in Apple Health / Health Connect (a run, a class), under Training, at its end:
  // "Running from Apple Health", the thing alone as every overall feed's row (DESIGN-RULES-ADMIN §9b, 23 Oct: no facts).
  // One they trained in Norcoach as well (a session whose time covers more than half of it) is that session's row alone,
  // and one two apps both wrote (a watch and Strava) is one row: the richer (a distance or kcal, else the longer).
  // Never a session: no Since count, dot, Consistency or week bar.
  const rich = (w: HealthWorkout) => (w.meters != null ? 2 : 0) + (w.kcal != null ? 1 : 0);
  const healthRows = (data.health_workouts ?? [])
    .filter((w) => clientsById.has(w.client_id))
    .sort((a, b) => rich(b) - rich(a) || b.seconds - a.seconds);
  if (healthRows.length) {
    const spans = new Map<number, [number, number][]>();
    for (const day of data.program_days) {
      if (!clientsById.has(day.client_id)) continue;
      const logs = (logsByDay.get(day.id) ?? []).map((l) => stampMs(l.logged_at)).filter(Number.isFinite);
      const from = day.session_started_at ? stampMs(day.session_started_at) : logs.length ? Math.min(...logs) : NaN;
      const to = day.session_ended_at ? stampMs(day.session_ended_at) : logs.length ? Math.max(...logs) : NaN;
      if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) continue;
      const list = spans.get(day.client_id) ?? [];
      // Continued (2 Dec, Alex): the time it sat ended is no training, so a phone workout then still shows. Before the
      // last Continue it ran from its start for its time before it; from the Continue to its end after it.
      const resumed = day.session_resumed_at ? stampMs(day.session_resumed_at) : NaN;
      const paused = Math.max(0, day.session_paused_ms ?? 0);
      if (Number.isFinite(resumed) && paused > 0 && resumed > from && resumed < to) {
        const before = resumed - paused;
        if (before > from) list.push([from, before]);
        list.push([resumed, to]);
      } else list.push([from, to]);
      spans.set(day.client_id, list);
    }
    const shown = new Map<number, [number, number][]>();
    for (const w of healthRows) {
      const start = Date.parse(w.start);
      const end = Date.parse(w.end);
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
      const length = Math.max(1, end - start);
      const overlap = (a: number, b: number) => Math.max(0, Math.min(end, b) - Math.max(start, a));
      const shared = (spans.get(w.client_id) ?? []).reduce((sum, [a, b]) => sum + overlap(a, b), 0);
      if (shared > length / 2) continue;
      const mine = shown.get(w.client_id) ?? [];
      if (mine.some(([a, b]) => overlap(a, b) > Math.min(length, Math.max(1, b - a)) / 2)) continue;
      mine.push([start, end]);
      shown.set(w.client_id, mine);
      const what = `${healthWorkoutWords(w.type)} from ${healthStoreName(w.store)}`;
      const facts = healthWorkoutFacts(w);
      add(w.client_id, {
        id: `health-${w.id}`,
        category: "training",
        at: end,
        tab: "training",
        text: `recorded ${what}${facts.length ? ` · ${facts.join(", ")}` : ""}`,
        thing: what,
        health: true,
      });
    }
  }

  // A session the client said they could not do, in their words.
  for (const day of data.program_days) {
    if (!day.skip_reason || !day.skip_reason_at) continue;
    add(day.client_id, {
      id: `skip-${day.id}`,
      category: "training",
      at: stampMs(day.skip_reason_at),
      tab: "training",
      dayId: day.id,
      target: { kind: "session", dayId: day.id, week: day.week_number },
      text: `couldn't do ${dayTitle(day)}`,
      thing: `Couldn't do ${sessionWords(day)}`,
      note: day.skip_reason,
    });
  }

  // ---- Nutrition ----
  // A row a food day (23 Oct, Alex: one thing, one row): the diary's entries (21 Oct, the Feed) and the day's calorie log
  // (the diary's total pushed to it, or a figure typed) together, at the latest of them, the client's note on the day as
  // its words. A typed day with no diary is its own row, as before.
  const diary = new Map<string, { clientId: number; date: string; kcal: number; items: number; latest: string | null; note: string | null }>();
  food.need("activityFeeds", [...clientsById.keys()], foodSpan, ["entries", "calories"]);
  for (const f of food.entries) {
    if (!clientsById.has(f.client_id)) continue;
    const key = `${f.client_id}:${f.date}`;
    const d = diary.get(key) ?? { clientId: f.client_id, date: f.date, kcal: 0, items: 0, latest: null, note: null };
    d.kcal += Number(f.kcal) || 0;
    d.items++;
    d.latest = latestOf(d.latest, f.logged_at);
    diary.set(key, d);
  }
  // A figure the phone filled (Apple Health / Health Connect, 17 Nov) is no row of the client's doing: the coach reads it as the
  // day's calories elsewhere, never as "Logged food" in Activity.
  for (const c of food.calories) {
    if (c.source === "health" || !clientsById.has(c.client_id)) continue;
    const d = diary.get(`${c.client_id}:${c.date}`);
    if (d) {
      d.note = c.note?.trim() || d.note;
      d.latest = latestOf(d.latest, c.logged_at);
      continue;
    }
    // Entries saved before timestamps existed fall back to their day.
    const at = c.logged_at ? stampMs(c.logged_at) : middayMs(c.date);
    add(c.client_id, {
      id: `calories-${c.id}`,
      category: "nutrition",
      at,
      timeKnown: !!c.logged_at,
      tab: "nutrition",
      target: { kind: "food", date: c.date },
      text: `logged ${c.kcal.toLocaleString("en-GB")} kcal for ${feedDay(c.date)}`,
      thing: `Logged food${forDayOf(c.date, at)}`,
      note: c.note?.trim() || null,
    });
  }
  diary.forEach((d) => {
    const at = d.latest ? stampMs(d.latest) : middayMs(d.date);
    add(d.clientId, {
      id: `food-${d.clientId}-${d.date}`,
      category: "nutrition",
      at,
      timeKnown: !!d.latest,
      tab: "nutrition",
      target: { kind: "food", date: d.date },
      text: `logged food for ${feedDay(d.date)} · ${Math.round(d.kcal).toLocaleString("en-GB")} kcal, ${plural(d.items, "item")}`,
      thing: `Logged food${forDayOf(d.date, at)}`,
      note: d.note,
    });
  });

  // ---- Measurements: check-ins, measurements, progress pictures ----
  // One row per check-in, not per number: the daily check-in for a day, the
  // weekly one for a week, the measurements for a date. The client's note on
  // that check-in rides on the same row.
  type CheckIn = {
    clientId: number;
    kind: "daily" | "weekly" | "monthly" | "measurements";
    period: string;
    count: number;
    values: { order: number; text: string }[];
    latest: string | null;
    note: string | null;
  };
  const checkIns = new Map<string, CheckIn>();
  const checkIn = (clientId: number, kind: CheckIn["kind"], period: string) => {
    const key = `${clientId}:${kind}:${period}`;
    let c = checkIns.get(key);
    if (!c) {
      c = { clientId, kind, period, count: 0, values: [], latest: null, note: null };
      checkIns.set(key, c);
    }
    return c;
  };

  const metricDefs = new Map(data.metric_definitions.map((d) => [d.id, d] as const));
  // The check-ins through their door (quest 9): every figure and note of these coaches' clients.
  ck.need("activityFeeds", [...clientsById.keys()], ckSpan);
  for (const e of ck.entries) {
    const def = metricDefs.get(e.metric_definition_id);
    // Steps the phone filled in are no check-in the client did (13 Nov, Alex).
    if (!def || e.value == null || e.source === "health" || !clientsById.has(def.client_id)) continue;
    const c = checkIn(def.client_id, def.frequency, e.period);
    c.count++;
    c.latest = latestOf(c.latest, e.logged_at);
  }
  const fields = new Map(data.measurement_fields.map((f) => [f.id, f] as const));
  for (const v of data.measurement_values) {
    const field = fields.get(v.field_id);
    if (!field || v.value == null || !clientsById.has(field.client_id)) continue;
    const c = checkIn(field.client_id, "measurements", v.date);
    c.count++;
    c.values.push({ order: field.order_index, text: `${field.name} ${feedValue(v.value)}${field.unit ? ` ${field.unit}` : ""}` });
    c.latest = latestOf(c.latest, v.logged_at);
  }
  for (const n of ck.notes) {
    if (!clientsById.has(n.client_id)) continue;
    const c = checkIn(n.client_id, n.kind, n.period);
    c.note = n.text;
    c.latest = latestOf(c.latest, n.created_at);
  }

  checkIns.forEach((c) => {
    const when =
      c.kind === "weekly" ? `the week of ${feedDay(c.period)}` : c.kind === "monthly" ? c.period.slice(0, 7) : feedDay(c.period);
    const name = c.kind === "measurements" ? "measurements" : `${c.kind} check-in`;
    let text: string;
    if (c.count === 0) text = `left a note on the ${name} for ${when}`;
    else if (c.kind === "measurements")
      text = `logged measurements for ${when}: ${c.values.sort((a, b) => a.order - b.order).map((v) => v.text).join(", ")}`;
    else text = `did the ${name} for ${when} · ${plural(c.count, "metric")}`;
    const at = c.latest ? stampMs(c.latest) : middayMs(c.period);
    // A day's check-in or measurements say the day only when it isn't the row's own; a week's or a month's never.
    const on = c.kind === "daily" || c.kind === "measurements" ? forDayOf(c.period.slice(0, 10), at) : "";
    add(c.clientId, {
      id: `checkin-${c.clientId}-${c.kind}-${c.period}`,
      // A note with no numbers is a note, first and foremost.
      category: c.count === 0 ? "notes" : "measurements",
      at,
      timeKnown: !!c.latest,
      tab: "measurements",
      text,
      thing: c.count === 0 ? `Left a note on the ${name}${on}` : c.kind === "measurements" ? `Logged measurements${on}` : `Did the ${name}${on}`,
      note: c.note,
      // That entry on Lifestyle, not the tab's top (24 Oct, Alex: a row lands on its thing).
      target: { kind: "checkin", section: c.kind, period: c.period },
    });
  });

  const slotsById = new Map(data.photo_slots.map((s) => [s.id, s] as const));
  // Every update's own row, on its first send's day: its on-time photos, else (all taken off since, 12 Nov) the late ones.
  const sheets = new Map<
    string,
    { clientId: number; period: string; photos: { order: number; src: string }[]; latePhotos: { order: number; src: string }[]; latest: string | null }
  >();
  // Photos added to or changed on an update after it closed (12 Nov, Alex): a row of their own a day, each told on its
  // own day (an added photo on the day it came, a change on the day it was made), the update's own row staying on its
  // day (a changed photo keeps its first send's time).
  const late = new Map<
    string,
    { clientId: number; period: string; photos: { order: number; src: string }[]; latest: string | null; added: number; changed: number }
  >();
  const periodsOf = new Map<number, Set<string>>();
  // When a closed update's last on-time photo came in, kept as it was first changed (freezePhotoSheetAngles).
  const sentAtOf = new Map(data.photo_settings.map((s) => [s.client_id, s.photo_sheet_sent_at ?? {}] as const));
  for (const u of data.photo_uploads) {
    const slot = slotsById.get(u.slot_id);
    if (!slot || !clientsById.has(slot.client_id)) continue;
    const mine = periodsOf.get(slot.client_id) ?? new Set<string>();
    mine.add(u.period);
    periodsOf.set(slot.client_id, mine);
    const lateRow = (stamp: string) => {
      const day = localDateStr(new Date(stampMs(stamp)));
      const lkey = `${slot.client_id}:${u.period}:${day}`;
      const row = late.get(lkey) ?? { clientId: slot.client_id, period: u.period, photos: [], latest: null, added: 0, changed: 0 };
      if (!row.photos.some((p) => p.src === u.file_path)) row.photos.push({ order: slot.order_index, src: u.file_path });
      row.latest = latestOf(row.latest, stamp);
      late.set(lkey, row);
      return { row, day };
    };
    let addedDay: string | null = null;
    if (u.late_at) {
      const { row, day } = lateRow(u.late_at);
      row.added++;
      addedDay = day;
    }
    if (u.replaced_at) {
      // A late photo retaken the day it was added is still just added that day.
      const { row, day } = lateRow(u.replaced_at);
      if (day !== addedDay) row.changed++;
    }
    const key = `${slot.client_id}:${u.period}`;
    const sheet = sheets.get(key) ?? { clientId: slot.client_id, period: u.period, photos: [], latePhotos: [], latest: null };
    if (u.late_at) sheet.latePhotos.push({ order: slot.order_index, src: u.file_path });
    else {
      sheet.photos.push({ order: slot.order_index, src: u.file_path });
      sheet.latest = latestOf(sheet.latest, u.uploaded_at);
    }
    sheets.set(key, sheet);
  }
  sheets.forEach((s) => {
    const sentAt = sentAtOf.get(s.clientId)?.[s.period] ?? s.latest;
    const photos = s.photos.length > 0 ? s.photos : s.latePhotos;
    add(s.clientId, {
      id: `photos-${s.clientId}-${s.period}`,
      category: "measurements",
      at: sentAt ? stampMs(sentAt) : middayMs(s.period),
      tab: "photos",
      text: `sent ${plural(photos.length, "photo")} for the shape update of ${feedDay(s.period)}`,
      thing: "Sent a shape update",
      thumbs: photos.sort((a, b) => a.order - b.order).map((p) => p.src),
      // That sheet, opened (24 Oct, Alex).
      target: { kind: "sheet", period: s.period },
    });
  });
  late.forEach((s, key) => {
    // Shape update 1, 2, 3 in the order they opened, as the tab counts them.
    const number = [...(periodsOf.get(s.clientId) ?? [])].sort().indexOf(s.period) + 1;
    const name = `Shape update ${number}`;
    add(s.clientId, {
      id: `photos-late-${s.clientId}-${s.period}-${key.split(":")[2]}`,
      category: "measurements",
      at: s.latest ? stampMs(s.latest) : middayMs(s.period),
      tab: "photos",
      text:
        s.added > 0
          ? `added ${plural(s.added, "photo")} to ${name.toLowerCase()}${s.changed > 0 ? ` and changed ${plural(s.changed, "photo")}` : ""}`
          : `changed ${plural(s.changed, "photo")} on ${name.toLowerCase()}`,
      thing: s.added > 0 ? `Added to ${name}` : `Changed ${s.changed === 1 ? "a photo" : `${s.changed} photos`} on ${name}`,
      thumbs: s.photos.sort((a, b) => a.order - b.order).map((p) => p.src),
      target: { kind: "sheet", period: s.period },
    });
  });

  // ---- Videos the coach asked for ----
  for (const v of data.video_requests ?? []) {
    if (!v.file_path || !v.submitted_at || !clientsById.has(v.client_id)) continue;
    const a = data.workout_assignments.find((w) => w.id === v.assignment_id);
    const day = a ? data.program_days.find((d) => d.id === a.program_day_id) : undefined;
    if (!a || !day) continue;
    const name = data.exercises.find((e) => e.id === a.exercise_id)?.name ?? a.custom_name ?? "an exercise";
    add(v.client_id, {
      id: `video-${v.id}-${v.submitted_at}`,
      category: "training",
      at: stampMs(v.submitted_at),
      tab: "training",
      dayId: day.id,
      // The exercise it is of, not just its session (24 Oct, Alex: Review landed on the session).
      target: { kind: "session", dayId: day.id, week: day.week_number, rowId: a.id },
      text: v.from_client ? `sent a ${v.media === "photo" ? "photo" : "video"}${v.about === "swap" ? " of what they used instead of" : " of"} ${name}, ${day.label || `Session ${day.day_of_week}`}` : `sent the video you asked for: ${name}, ${day.label || `Session ${day.day_of_week}`}`,
      // The exercise is what it is of; the session it sat in is a fact the row opens on.
      thing: v.from_client
        ? `Sent a ${v.media === "photo" ? "photo" : "video"} of ${v.about === "swap" ? `what they used instead of ${name}` : name}`
        : `Sent the ${v.media === "photo" ? "photo" : "video"} of ${name} you asked for`,
      quote: v.client_note?.trim() || null,
    });
  }

  // ---- Notes the client writes outside a check-in ----
  for (const n of data.client_program_notes ?? []) {
    if (!clientsById.has(n.client_id) || !n.text.trim()) continue;
    const program = data.training_programs.find((p) => p.id === n.program_id);
    add(n.client_id, {
      id: `program-note-${n.id}`,
      category: "notes",
      at: stampMs(n.updated_at),
      tab: "training",
      target: n.program_id != null ? { kind: "program", programId: n.program_id } : undefined,
      text: `wrote a note on ${program?.name || "their programme"}`,
      thing: "Wrote a note on their programme",
      note: n.text,
    });
  }
  // Not the client's "My notes" on an exercise (client_exercise_notes): those
  // are their own reminders, private to them, and never shown to the coach.

  // ---- Messages the client sent in the chat ----
  // Their words ride along as the note, so Home lists an unread one under
  // "Needs you" and the rail's dot says why.
  for (const m of chat.clientSent(clientsById.keys())) {
    if (m.sender !== "client" || !clientsById.has(m.client_id)) continue;
    const words = m.text.trim();
    if (!words && !m.media_path) continue;
    add(m.client_id, {
      id: `chat-${m.id}`,
      category: "messages",
      at: stampMs(m.created_at),
      tab: "messages",
      // Opens the chat on this message, over what it is about (2 Oct).
      target: { kind: "chat", messageId: m.id, link: m.link ?? null },
      text: words ? "sent you a message" : `sent you ${mediaWords(m.media_type)}`,
      thing: words ? "Sent you a message" : `Sent you ${mediaWords(m.media_type)}`,
      note: words || null,
      // A session's note, which the app sends to the chat as well: its session's row quotes it already.
      echo: !!words && m.link?.kind === "session" && sessionNotes.get(m.link.dayId) === words,
    });
  }

  // ---- Calls the client asked for (9 Oct) ----
  for (const r of data.meeting_requests ?? []) {
    if (r.status !== "open") continue;
    add(r.client_id, {
      id: `meeting-request-${r.id}`,
      category: "notes",
      at: stampMs(r.created_at),
      tab: "meetings",
      text: `asked for a call: “${r.about}”${r.when_suits ? ` · ${r.when_suits}` : ""}`,
      thing: "Asked for a call",
      quote: r.about?.trim() || null,
    });
  }

  // ---- Events the client added from their Home (7 Oct) ----
  // A trip, an injury, the day they started something: on the Plan tab's
  // Events grid at once, and here so the coach hears of it.
  for (const e of data.client_events) {
    if (e.added_by !== "client") continue;
    const when = e.start_date === e.end_date ? feedDay(e.start_date) : `${feedDay(e.start_date)} – ${feedDay(e.end_date)}`;
    add(e.client_id, {
      id: `event-${e.id}`,
      category: "notes",
      at: stampMs(e.created_at),
      tab: "plan",
      text: `added an event: “${e.title}” · ${when}`,
      // Its name and days are on the Plan the row opens; the logs quote only a note they left on it.
      thing: "Added an event",
      note: e.note || null,
      // Its type's icon and colour on the logs (activityMarkOf).
      eventKind: e.kind,
    });
  }

  // ---- Billing ----
  for (const inv of data.invoices) {
    add(inv.client_id, {
      id: `invoice-${inv.id}-${inv.updated_at}`,
      category: "billing",
      at: stampMs(inv.updated_at),
      tab: "plan",
      target: { kind: "invoice", invoiceId: inv.id },
      text: `had their invoice “${inv.description}” marked ${inv.status}`,
      // As the Invoices tab names the states; what it is for is the coach's words, not theirs.
      thing: `Invoice marked ${inv.status === "unpaid" ? "not sent" : inv.status === "due" ? "overdue" : inv.status}`,
    });
  }

  // ---- Accounts ----
  // A client who deleted their own account: not in clientsById any more,
  // so added directly. Their row opens the coach's default client.
  for (const d of data.account_deletions ?? []) {
    const at = stampMs(d.at);
    const events = d.coach_id == null ? undefined : feeds.get(d.coach_id);
    if (!events || !Number.isFinite(at)) continue;
    events.push({
      id: `account-deleted-${d.id}`,
      category: "notes",
      clientId: d.client_id,
      clientName: d.name,
      at,
      timeKnown: true,
      tab: "home",
      target: { kind: "gone" },
      text: "deleted their account and all their data",
      thing: "Deleted their account",
      note: null,
      thumbs: [],
    });
  }

  for (const events of feeds.values()) events.sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1));
  return feeds;
}

// ---- Sign-in lockouts -----------------------------------------------------
// The locks themselves live in memory (lib/loginLockout.ts); this is the
// record of each one starting, so a coach and the owner can see it happened.

export type LoginLockEvent = { id: number; at: string; email: string; ip: string; scope: LockScope; cleared?: boolean };

/** Writes down a sign-in lock that just started. */
export function recordLoginLock(email: string, ip: string, scope: LockScope) {
  const data = getData();
  const list = [
    ...(data.login_lock_events ?? []),
    { id: allocId("login_lock_events"), at: new Date().toISOString(), email: email.trim().toLowerCase(), ip, scope },
  ];
  data.login_lock_events = list.slice(-200);
  persist();
}

export type LoginLockView = LoginLockEvent & {
  /** "Sam Rivera", "Your account", "Coach x@y", or no account at all. */
  who: string;
  clientId: number | null;
  /** Still locked: within its 15 minutes and not ended by a reset or a sign-in. */
  active: boolean;
};

/**
 * The locks a coach should see from the last `days` days, newest first: their
 * own account and their clients' logins. The owner sees every lock, other
 * coaches' and emails with no account included.
 */
export function listLoginLocks(coach: { id: number; email: string }, owner: boolean, days = 7): LoginLockView[] {
  const data = getData();
  const now = Date.now();
  const since = now - days * 86400000;
  const coachEmail = coach.email.toLowerCase();
  const out: LoginLockView[] = [];
  for (const e of data.login_lock_events ?? []) {
    const at = new Date(e.at).getTime();
    if (at < since) continue;
    const user = data.users.find((u) => u.email === e.email);
    const client = user?.role === "client" && user.client_id != null ? data.clients.find((c) => c.id === user.client_id) : undefined;
    const mine = e.email === coachEmail || client?.coach_id === coach.id;
    if (!mine && !owner) continue;
    const who = client
      ? client.name
      : user?.role === "coach"
      ? e.email === coachEmail
        ? "Your account"
        : `Coach ${e.email}`
      : "An email with no account";
    out.push({ ...e, who, clientId: client?.id ?? null, active: !e.cleared && at + LOCK_MS > now });
  }
  return out.reverse();
}

/** Whether a client's login is locked right now. */
export function clientLockedOut(clientId: number): boolean {
  const data = getData();
  const user = data.users.find((u) => u.role === "client" && u.client_id === clientId);
  if (!user) return false;
  const now = Date.now();
  return (data.login_lock_events ?? []).some((e) => e.email === user.email && !e.cleared && new Date(e.at).getTime() + LOCK_MS > now);
}

/** "14:05" in the coach's clock. One formatter for every call (23 Oct, speed: making one per call, 60 µs, was most of
    the rail's Needs you): the same text toLocaleTimeString gives, which an invalid date still goes to. */
const FEED_CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
export function feedClock(at: number): string {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : FEED_CLOCK.format(d);
}

/** A call that is over, as the coach's logs say it (23 Oct, Alex): what happened and the kind of call, never its title
    (the coach's words). A past call nobody marked held or missed is the kind of call alone (26 Oct, Alex: "Booked a
    check-in call" read as the client booking one). */
export function callThing(m: { status: string; meeting_type?: string | null }): string {
  const kind = m.meeting_type === "review" ? "review call" : m.meeting_type === "other" ? "call" : "check-in call";
  if (m.status === "completed") return `Had a ${kind}`;
  if (m.status === "no-show") return `Missed a ${kind}`;
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

/** "3/9 · 14:05", or just "3/9" when the time was never recorded (day/month, 20 Oct, Alex). */
export function feedTimeLabel(at: number, timeKnown = true): string {
  const date = dayMonth(new Date(at));
  return timeKnown ? `${date} · ${feedClock(at)}` : date;
}

/**
 * Every coach account, for the owner's Coaches page: the email, how many
 * clients the coach has and when one of them last logged something. Nothing
 * about the clients themselves.
 */
export function listCoachAccounts(chat: ChatCoachView, food: FoodRows, ck: CheckInRows, sr: SetRows) {
  const data = getData();
  const coaches = data.users.filter((u) => u.role === "coach").sort((a, b) => a.id - b.id);
  // Every coach's feed in one walk (17 Nov, mission 2: it was built once per coach), each the list getActivityFeed gives.
  // Only its newest event is read: each client's newest message is in the view (Step 5).
  chat.need("clientTop", 1);
  // Each coach's newest food and check-in event (21 Nov, the owner's aggregate): the views hold those, not every row.
  const feeds = activityFeeds(coaches.map((u) => u.id), chat, food, ck, sr, { span: { coachTop: 1 } });
  return coaches
    .map((u) => {
      const latest = feeds.get(u.id)?.[0];
      return {
        id: u.id,
        email: u.email,
        // Their example client is no client (25 Nov), nor what he "did".
        clients: data.clients.filter((c) => c.coach_id === u.id && !c.example).length,
        lastActivity: latest && !data.clients.find((c) => c.id === latest.clientId)?.example ? feedTimeLabel(latest.at, latest.timeKnown) : null,
        mustChangePassword: u.must_change_password,
      };
    });
}

/** Every coach account's id and email, in listCoachAccounts' order (the owner's "Whose profile"): no feed built for it. */
export function listCoachEmails(): { id: number; email: string }[] {
  return getData()
    .users.filter((u) => u.role === "coach")
    .sort((a, b) => a.id - b.id)
    .map((u) => ({ id: u.id, email: u.email }));
}

// ---- Nutrition plan: coach's macro/vitamin/supplement targets for a client ----
// Mirrors the "Voeding en supplementen" tab from the original sheet. This is
// the coach's target plan, not a food diary — actual meal-by-meal logging by
// the client is a separate, not-yet-built feature.

// The client-level plan as stored: what writers edit. Reads go through
// getNutritionPlan, which lays the running nutrition phase's targets on top.
export function getStoredNutritionPlan(clientId: number): NutritionPlan {
  const existing = getData().nutrition_plans.find((p) => p.client_id === clientId);
  if (existing) return existing;
  return {
    client_id: clientId,
    name: null,
    maintenance_kcal: null,
    ebf: null,
    training_day_meals: emptyMeals(),
    rest_day_meals: emptyMeals(),
    vitamins: emptyKeyedMap(VITAMIN_ITEMS, ["quantity", "timing"]),
    other: emptyKeyedMap(OTHER_ITEMS, ["amount", "timing"]),
    supplements: emptyKeyedMap(SUPPLEMENT_ITEMS, ["quantity", "timing"]),
    coach_notes: "",
  };
}

// What the client is on right now: the stored plan, with the targets and
// note of the nutrition phase running this week laid over it when that
// phase has its own. Water and supplements stay client-level.
export function getNutritionPlan(clientId: number): NutritionPlan {
  const stored = getStoredNutritionPlan(clientId);
  const phase = getCurrentPhase(clientId, "nutrition");
  if (!phase?.nutrition) return stored;
  return { ...stored, name: phase.name, day_targets: phase.nutrition.day_targets, coach_notes: phase.nutrition.coach_notes };
}

// Nutrition phases the coach can still set numbers for: the running one and
// everything ahead, plus last week's for context. Oldest first.
export function listNutritionPhases(clientId: number): (ClientPhase & { status: "past" | "now" | "next" | "draft" })[] {
  const today = localDateStr();
  const d = new Date(`${weekStart(today)}T00:00:00`);
  d.setDate(d.getDate() - 7);
  const lastWeek = localDateStr(d);
  return listClientPhases(clientId)
    .filter((p) => p.track === "nutrition" && phaseLastDay(p.end_week) >= lastWeek)
    .map((p) => ({ ...p, status: p.draft ? "draft" : phaseLastDay(p.end_week) < today ? "past" : p.start_week > today ? "next" : "now" }));
}

/** The lifestyle phases, with the same states the nutrition rail uses. */
export function listLifestylePhases(clientId: number): (ClientPhase & { status: "past" | "now" | "next" | "draft" })[] {
  const today = localDateStr();
  const d = new Date(`${weekStart(today)}T00:00:00`);
  d.setDate(d.getDate() - 7);
  const lastWeek = localDateStr(d);
  return listClientPhases(clientId)
    .filter((p) => p.track === "lifestyle" && phaseLastDay(p.end_week) >= lastWeek)
    .map((p) => ({ ...p, status: p.draft ? "draft" : phaseLastDay(p.end_week) < today ? "past" : p.start_week > today ? "next" : "now" }));
}

function nutritionPhaseFor(clientId: number, phaseId: number): ClientPhase | null {
  const phase = getData().client_phases.find((p) => p.id === phaseId);
  return phase && phase.client_id === clientId && phase.track === "nutrition" ? phase : null;
}

// Deploys a draft nutrition phase (its dates then make it scheduled or live),
// or takes a scheduled one back to draft. A phase the client is already in,
// or that has ended, can't go back: they have seen it.
// Returns true when a draft was deployed.
export function setNutritionPhaseDraft(phaseId: number, draft: boolean): boolean {
  const phase = getData().client_phases.find((p) => p.id === phaseId);
  if (!phase || phase.track !== "nutrition" || !!phase.draft === draft) return false;
  if (draft) {
    if (phase.start_week <= localDateStr()) return false;
    phase.draft = true;
  } else {
    delete phase.draft;
  }
  persist();
  // Going live now tells the client, as a deployed programme does. A
  // scheduled phase stays quiet: its targets are not theirs to see yet.
  if (!draft && phase.start_week <= localDateStr()) {
    logCoachActivity(phase.client_id, `Your coach set new nutrition targets${phase.name ? `: ${phase.name}` : ""}. Check them out`, {
      kind: "programme",
      actionTab: "nutrition",
      actionLabel: "See your targets",
      actionRef: phase.id,
    });
  }
  return !draft;
}

// The note under the targets: on a phase when one is named, else client-level.
export function setNutritionNote(clientId: number, note: string, phaseId: number | null = null) {
  const phase = phaseId ? nutritionPhaseFor(clientId, phaseId) : null;
  if (phase) {
    const current = phase.nutrition ?? { day_targets: getStoredNutritionPlan(clientId).day_targets ?? emptyDayTargets(), coach_notes: "" };
    phase.nutrition = { ...current, coach_notes: note };
    persist();
    return;
  }
  const plan = getStoredNutritionPlan(clientId);
  plan.coach_notes = note;
  saveNutritionPlan(plan);
}

function emptyDayTargets() {
  return { training: { protein: null, carbs: null, fats: null }, rest: { protein: null, carbs: null, fats: null } };
}

export function saveNutritionPlan(plan: NutritionPlan) {
  const data = getData();
  const idx = data.nutrition_plans.findIndex((p) => p.client_id === plan.client_id);
  if (idx >= 0) data.nutrition_plans[idx] = plan;
  else data.nutrition_plans.push(plan);
  persist();
}

// How many days of week 1 actually have exercises built — used to project a
// weekly kcal total from the training-day / rest-day kcal targets.
export function getTrainingDaysBuiltCount(clientId: number, week = 1): number {
  return getWeek(clientId, week).filter((d) => getAssignmentsForDay(d.id).length > 0).length;
}

// ---- Measurements: the coach's "Metingen" tab ----
// Coach-defined check-in columns — the coach decides what the client is
// asked to log at each check-in (defaults to Weight/kg and Waist/cm) and can
// rename, add, or remove columns any time. The client is the only one who
// fills in values (see actions.ts / the /client check-in form); the coach's
// panel here only manages the column definitions and can remove a bad row.
// Values are keyed by field + date, so removing/renaming one column never
// touches the data for the others.

export type MeasurementFieldDef = {
  id: number;
  client_id: number;
  name: string;
  unit: string;
  order_index: number;
  // Deployed to the client's check-in screen; see deployedToClient().
  visible_to_client?: boolean;
  // One of the six figures pinned to the coach's rail; see togglePinMeasurementField.
  pinned?: boolean;
};
export type MeasurementValue = {
  id: number;
  client_id: number;
  field_id: number;
  date: string;
  value: number | null;
  /** When the client saved it (ISO); missing on older rows. */
  logged_at?: string;
};
export type SkinfoldEntry = {
  id: number;
  client_id: number;
  date: string;
  site: string;
  reading_mm: number | null;
};

export const SKINFOLD_SITES = ["Suprailiac", "Umbilical", "Thigh"];

// Measurement fields are the legacy check-in columns (Weight/Waist). They
// used to be auto-seeded for every client on first open, which meant every
// new client came with two figures the coach never chose and could not
// remove. New clients now start empty and get Weight, Waist and the rest
// from the metric library like every other column; clients who already had
// the seeded fields keep them and their history.
export function listMeasurementFields(clientId: number): MeasurementFieldDef[] {
  return getData()
    .measurement_fields.filter((f) => f.client_id === clientId)
    .sort((a, b) => a.order_index - b.order_index);
}

/** A body weight's name (23 Oct, Alex): "Weight", "Body weight", "Bodyweight (AM)"; a lift's weight never. Kept with the
 *  phone's kinds (healthKind.ts), which read it too. */
export { WEIGHT_NAME };
// lbs, lb, pounds (24 Nov: a Weight metric in pounds took the phone's kg as they were, healthKindOf accepting it).
const LB_UNIT = /^(lbs?|pounds?)\.?$/i;
const KG_PER_LB = 0.45359237;
const DAY_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** One weigh-in: the day it is for, the value and unit as typed, that in kg, and when it was saved. */
export type BodyWeightReading = { date: string; value: number; unit: string; kg: number; at: string | null };

/** A weight in another unit: as typed when both are kg or both lbs, else converted. */
export function weightInUnit(value: number, from: string, to: string): number {
  const toLb = LB_UNIT.test(to.trim());
  if (toLb === LB_UNIT.test(from.trim())) return value;
  return Math.round((toLb ? value / KG_PER_LB : value * KG_PER_LB) * 100) / 100;
}
/** A reading in a unit (the one the client is asked in): as typed when it is the same. */
export const weightIn = (r: BodyWeightReading, unit: string): number => weightInUnit(r.value, r.unit, unit);

// Every body weight the client has logged, wherever they logged it (23 Oct, Alex: every weight shown is linked to
// their latest log): each Weight metric's readings, any phase and any rhythm, and the legacy Weight measurement field's.
// A daily reading is for its day; a weekly or monthly one for the day it was sent (its period with no stamp). Two on
// one day: the one saved last. lbs are kg here once. Nothing is stored: every reader follows the next log.
export function bodyWeightReadings(ck: CheckInRows, clientId: number): BodyWeightReading[] {
  const data = getData();
  ck.need("bodyWeightReadings", clientId, "all", ["entries"]);
  const byDay = new Map<string, BodyWeightReading>();
  const savedMs = (at: string | null) => {
    const t = at ? Date.parse(at) : NaN;
    return Number.isFinite(t) ? t : -Infinity;
  };
  const add = (date: string, value: number | null, unit: string, at: string | null | undefined) => {
    if (!DAY_ISO.test(date) || value == null || !Number.isFinite(value)) return;
    const r: BodyWeightReading = { date, value, unit, kg: weightInUnit(value, unit, "kg"), at: at ?? null };
    const was = byDay.get(date);
    if (!was || savedMs(r.at) >= savedMs(was.at)) byDay.set(date, r);
  };
  for (const f of data.measurement_fields) {
    if (f.client_id !== clientId || !WEIGHT_NAME.test(f.name.trim())) continue;
    for (const v of data.measurement_values) if (v.field_id === f.id) add(String(v.date).slice(0, 10), v.value, f.unit, v.logged_at);
  }
  const defs = new Map(data.metric_definitions.filter((m) => m.client_id === clientId && WEIGHT_NAME.test(m.name.trim())).map((m) => [m.id, m] as const));
  for (const e of ck.entries) {
    const def = defs.get(e.metric_definition_id);
    if (!def) continue;
    const period = String(e.period ?? "");
    const day = def.frequency === "daily" || !e.logged_at ? (/^\d{4}-\d{2}$/.test(period) ? `${period}-01` : period.slice(0, 10)) : localDateStr(new Date(e.logged_at));
    add(day, e.value, def.unit, e.logged_at);
  }
  return [...byDay.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

// The client's weight, in kg, a day each, oldest first: their readings from every place they log it
// (bodyWeightReadings). Everything that shows "the client's weight" reads through here.
export function getWeightSeriesAll(ck: CheckInRows, clientId: number): { date: string; value: number }[] {
  return bodyWeightReadings(ck, clientId).map((r) => ({ date: r.date, value: r.kg }));
}

/** The client's body weight on a day (23 Oct): the reading nearest on or before it, else the first after, else the
    starting weight on their card; a set with no day weighs the latest. For an assisted lift's sets, each by its day. */
export function bodyWeightOn(ck: CheckInRows, clientId: number): (day: string | null | undefined) => number | null {
  const readings = bodyWeightReadings(ck, clientId).filter((r) => r.kg > 0);
  const start = getData().client_profiles.find((p) => p.client_id === clientId)?.starting_weight_kg;
  const fallback = typeof start === "number" && start > 0 ? start : null;
  return (day) => {
    if (!readings.length) return fallback;
    if (!day || !DAY_ISO.test(day.slice(0, 10))) return readings[readings.length - 1].kg;
    const d = day.slice(0, 10);
    let on: BodyWeightReading | null = null;
    for (const r of readings) {
      if (r.date > d) break;
      on = r;
    }
    return (on ?? readings[0]).kg;
  };
}

/** The client's body weight now (23 Oct): their latest weight reading, else the starting weight on their card; null
    with neither. What an assisted lift really lifts is this less the help (progressRules.liftedKg). */
export function bodyWeightKg(ck: CheckInRows, clientId: number): number | null {
  let latest: { date: string; value: number } | null = null;
  for (const p of getWeightSeriesAll(ck, clientId)) {
    const value = Number(p.value);
    if (!(Number.isFinite(value) && value > 0)) continue;
    if (!latest || String(p.date) > latest.date) latest = { date: String(p.date), value };
  }
  if (latest) return latest.value;
  const start = getData().client_profiles.find((p) => p.client_id === clientId)?.starting_weight_kg;
  return typeof start === "number" && start > 0 ? start : null;
}

export function addMeasurementField(clientId: number, name: string, unit: string) {
  const data = getData();
  const count = data.measurement_fields.filter((f) => f.client_id === clientId).length;
  data.measurement_fields.push({
    id: allocId("measurement_fields"),
    client_id: clientId,
    name,
    unit,
    order_index: count,
  });
  persist();
}

export function updateMeasurementField(id: number, name: string, unit: string) {
  const data = getData();
  const field = data.measurement_fields.find((f) => f.id === id);
  if (field) {
    field.name = name;
    field.unit = unit;
    persist();
  }
}

export function removeMeasurementField(id: number) {
  const data = getData();
  keepMeasurements(data.measurement_values.filter((v) => v.field_id === id));
  data.measurement_fields = data.measurement_fields.filter((f) => f.id !== id);
  data.measurement_values = data.measurement_values.filter((v) => v.field_id !== id);
  persist();
}

export function getMeasurementValues(fieldIds: number[]): MeasurementValue[] {
  const idSet = new Set(fieldIds);
  return getData().measurement_values.filter((v) => idSet.has(v.field_id));
}

// Upsert: logging the same field for the same date again overwrites the
// value rather than creating a duplicate row.
// loggedAt is passed by the client's check-in, so the coach's feed knows when.
export function setMeasurementValue(fieldId: number, date: string, value: number | null, loggedAt?: string) {
  const data = getData();
  const existing = data.measurement_values.find(
    (v) => v.field_id === fieldId && v.date === date
  );
  if (existing) {
    existing.value = value;
    if (loggedAt) existing.logged_at = loggedAt;
  } else {
    data.measurement_values.push({
      id: allocId("measurement_values"),
      client_id: data.measurement_fields.find((f) => f.id === fieldId)?.client_id ?? 0,
      field_id: fieldId,
      date,
      value,
      ...(loggedAt ? { logged_at: loggedAt } : {}),
    });
  }
  persist();
}

/**
 * The client's measurement field with this name, created when missing. For
 * the seed scripts: the load-time tidy in db.ts drops seeded Weight/Waist
 * fields that have no values yet, so a script can't assume they exist.
 */
export function ensureMeasurementField(clientId: number, name: string, unit: string) {
  const find = () => listMeasurementFields(clientId).find((f) => f.name.toLowerCase() === name.toLowerCase());
  if (!find()) addMeasurementField(clientId, name, unit);
  return find()!;
}

// All distinct check-in dates across a client's fields, oldest first — one
// table row per date, matching the running-log layout in the admin panel.
export function listMeasurementDates(clientId: number): string[] {
  const dates = [
    ...new Set(getData().measurement_values.filter((v) => v.client_id === clientId).map((v) => v.date)),
  ];
  return dates.sort((a, b) => (a < b ? -1 : 1));
}

export function removeMeasurementCheckIn(clientId: number, date: string) {
  const data = getData();
  keepMeasurements(data.measurement_values.filter((v) => v.client_id === clientId && v.date === date));
  data.measurement_values = data.measurement_values.filter(
    (v) => !(v.client_id === clientId && v.date === date)
  );
  persist();
}

export type MeasurementChange = {
  first: number;
  last: number;
  firstDate: string;
  lastDate: string;
  delta: number;
  pct: number | null;
};

// First-to-latest change for each field, computed from the earliest and most
// recent dated value that field actually has (a gap in one column doesn't
// break the trend for the others).
export function getMeasurementChangeSummary(clientId: number): Record<number, MeasurementChange> {
  const fields = listMeasurementFields(clientId);
  const values = getMeasurementValues(fields.map((f) => f.id));

  const result: Record<number, MeasurementChange> = {};
  fields.forEach((field) => {
    const withValue = values
      .filter((v) => v.field_id === field.id && v.value != null)
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    if (withValue.length < 2) return;
    const firstEntry = withValue[0];
    const lastEntry = withValue[withValue.length - 1];
    const first = firstEntry.value as number;
    const last = lastEntry.value as number;
    const delta = Math.round((last - first) * 100) / 100;
    const pct = first !== 0 ? Math.round((delta / first) * 1000) / 10 : null;
    result[field.id] = { first, last, firstDate: firstEntry.date, lastDate: lastEntry.date, delta, pct };
  });
  return result;
}

export type WeeklyMeasurementSummary = {
  weekStart: string;
  averages: Record<number, number | null>;
  entryCount: number;
};

// Weekly average per field, grouped Mon–Sun, computed live from whatever
// dates are actually entered rather than assuming every week gets filled in.
export function getWeeklyMeasurementSummary(clientId: number): WeeklyMeasurementSummary[] {
  const fields = listMeasurementFields(clientId);
  const values = getMeasurementValues(fields.map((f) => f.id));
  const dateSet = new Set(values.map((v) => v.date));

  const byWeek = new Map<string, { sums: Record<number, number>; counts: Record<number, number>; dates: Set<string> }>();

  values.forEach((v) => {
    if (v.value == null) return;
    const wk = weekStart(v.date);
    const bucket = byWeek.get(wk) ?? { sums: {}, counts: {}, dates: new Set() };
    bucket.sums[v.field_id] = (bucket.sums[v.field_id] ?? 0) + v.value;
    bucket.counts[v.field_id] = (bucket.counts[v.field_id] ?? 0) + 1;
    bucket.dates.add(v.date);
    byWeek.set(wk, bucket);
  });

  // Also register weeks that have dates but only null values, so entry
  // counts stay accurate even if every field was left blank that week.
  dateSet.forEach((d) => {
    const wk = weekStart(d);
    if (!byWeek.has(wk)) byWeek.set(wk, { sums: {}, counts: {}, dates: new Set([d]) });
    else byWeek.get(wk)!.dates.add(d);
  });

  return [...byWeek.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([start, b]) => {
      const averages: Record<number, number | null> = {};
      fields.forEach((f) => {
        averages[f.id] = b.counts[f.id] ? Math.round((b.sums[f.id] / b.counts[f.id]) * 10) / 10 : null;
      });
      return { weekStart: start, averages, entryCount: b.dates.size };
    });
}

export function listSkinfoldEntries(clientId: number): SkinfoldEntry[] {
  return getData()
    .skinfold_entries.filter((s) => s.client_id === clientId)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function addSkinfoldEntry(
  clientId: number,
  date: string,
  site: string,
  readingMm: number | null
) {
  const data = getData();
  data.skinfold_entries.push({
    id: allocId("skinfold_entries"),
    client_id: clientId,
    date,
    site,
    reading_mm: readingMm,
  });
  persist();
}

export function removeSkinfoldEntry(id: number) {
  const data = getData();
  data.skinfold_entries = data.skinfold_entries.filter((s) => s.id !== id);
  persist();
}

// Monday of the week containing this date, as YYYY-MM-DD.
export function weekStart(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return localDateStr(d);
}

// ---- Trackers: coach-defined daily/weekly check-in metrics ----
// Deliberately not a fixed question list — the coach builds whatever set of
// metrics is relevant for this specific client (sleep hours, water in
// liters, steps, a 1-5 energy rating, anything), each with its own unit.
// Daily Tracker and Weekly Tracker are the same mechanism at a different
// frequency, distinguished only by which metrics a coach put in each.

export type MetricDefinition = {
  id: number;
  client_id: number;
  category: string;
  name: string;
  unit: string;
  /** Taken off the check-in with what was logged kept (25 Oct, Alex: "why can I not remove this thing if I don't want
      to delete the whole data"): out of every list and every ask, its entries untouched; adding it again brings it back. */
  retired_at?: string | null;
  // The rhythm the client is asked for this on. "monthly" is what the
  // old separate measurements sheet became: cadence is a property of a
  // metric, which is why Daily Tracker and Weekly Tracker stopped being
  // their own screens.
  frequency: MetricCadence;
  // Which way this metric is meant to move, for the Change row.
  good_direction?: "up" | "down" | "none";
  /** The coach's target for it, if set: the dashed line on the client's Progress chart. */
  target?: number | null;
  /** The lifestyle phase that asks for it; absent means the standing set. */
  phase_id?: number | null;
  order_index: number;
  pinned?: boolean;
  // Deployed to the client's check-in screen; see deployedToClient().
  visible_to_client?: boolean;
};
export type MetricEntry = {
  id: number;
  metric_definition_id: number;
  period: string;
  value: number | null;
  /** When the client saved it (ISO); missing on older rows. */
  logged_at?: string;
  /** "health": filled from the phone, not typed (13 Nov): never a check-in on Activity. */
  source?: "health";
};

export type MetricCadence = "daily" | "weekly" | "monthly";

// The groups a metric can belong to, in the order they appear on the coach's
// own spreadsheets. Group is a first-class property: it drives the band rows
// above the history tables and the order of the columns beneath them, so
// three nutrition metrics always sit together under one NUTRITION band.
// The tints carry the category on a pill and a key, so they have to be seen
// at a glance: pale enough for the label to read on, strong enough to tell
// two categories apart across a list.
// The tints (and the strong colours the charts use) live in lib/categoryColors.ts.
export const METRIC_GROUPS = [
  { key: "body", label: "Body", tint: groupColour("body").tint },
  { key: "sleep", label: "Sleep", tint: groupColour("sleep").tint },
  { key: "activity", label: "Activity", tint: groupColour("activity").tint },
  { key: "fatigue", label: "Fatigue", tint: groupColour("fatigue").tint },
  { key: "lifestyle", label: "Lifestyle", tint: groupColour("lifestyle").tint },
  { key: "stress", label: "Stress", tint: groupColour("stress").tint },
  { key: "nutrition", label: "Nutrition", tint: groupColour("nutrition").tint },
  { key: "training", label: "Training", tint: groupColour("training").tint },
  { key: "wellbeing", label: "General wellbeing", tint: groupColour("wellbeing").tint },
  { key: "measurements", label: "Measurements", tint: groupColour("measurements").tint },
  { key: "optional", label: "Optional", tint: groupColour("optional").tint },
  { key: "other", label: "Other", tint: groupColour("other").tint },
] as const;

export function metricGroup(key: string): { key: string; label: string; tint: string } {
  const found = METRIC_GROUPS.find((g) => g.key === key);
  if (found) return found;

  // Metrics created before groups were a fixed set carry free-text categories
  // ("Recovery", "Wellbeing"). Match them by label so existing clients band
  // correctly instead of every column reading "Other", and fall back to a
  // couple of known synonyms from the older seeds.
  const lower = (key ?? "").trim().toLowerCase();
  const byLabel = METRIC_GROUPS.find((g) => g.label.toLowerCase() === lower);
  if (byLabel) return byLabel;

  const synonyms: Record<string, string> = {
    recovery: "sleep",
    wellbeing: "wellbeing",
    "general wellbeing": "wellbeing",
    mood: "wellbeing",
    measurement: "measurements",
  };
  const mapped = synonyms[lower];
  const bySynonym = mapped ? METRIC_GROUPS.find((g) => g.key === mapped) : undefined;
  return bySynonym ?? METRIC_GROUPS[METRIC_GROUPS.length - 1];
}

/**
 * The metric library: the coach's existing spreadsheets, section for section,
 * so setting a client up is ticking boxes rather than retyping forty rows.
 * Translated from the Dutch originals.
 */
export type LibraryPack = {
  id: string;
  label: string;
  group: string;
  cadence: MetricCadence;
  items: { name: string; unit: string }[];
};

export const METRIC_LIBRARY: LibraryPack[] = [
  // ---- Daily sheet ----
  { id: "d_body", label: "Body", group: "body", cadence: "daily",
    items: [{ name: "Weight", unit: "kg" }, { name: "Resting HR", unit: "bpm" }] },
  { id: "d_sleep", label: "Sleep", group: "sleep", cadence: "daily",
    items: [{ name: "Hours of sleep", unit: "h" }, { name: "Morning energy", unit: "/10" }] },
  { id: "d_activity", label: "Activity", group: "activity", cadence: "daily",
    items: [{ name: "Steps", unit: "" }, { name: "Screen time", unit: "h" }] },
  { id: "d_fatigue", label: "Fatigue", group: "fatigue", cadence: "daily",
    items: [{ name: "Afternoon", unit: "/10" }, { name: "Early evening", unit: "/10" }] },
  { id: "d_lifestyle", label: "Lifestyle", group: "lifestyle", cadence: "daily",
    items: [{ name: "Fluid intake", unit: "L" }, { name: "Daylight", unit: "min" }] },

  // ---- Week tracker (all /10) ----
  { id: "w_stress", label: "Stress", group: "stress", cadence: "weekly",
    items: [
      { name: "Stress factors of the last week", unit: "/10" },
      { name: "Work", unit: "/10" },
      { name: "Private", unit: "/10" },
      { name: "Social", unit: "/10" },
      { name: "Stress factors getting in the way of goals", unit: "/10" },
      { name: "Managing stress", unit: "/10" },
    ] },
  { id: "w_nutrition", label: "Nutrition", group: "nutrition", cadence: "weekly",
    items: [
      { name: "Consistency of meal timing", unit: "/10" },
      { name: "Quality of nutrition", unit: "/10" },
      { name: "Bloatedness", unit: "/10" },
      { name: "Stool", unit: "/10" },
      { name: "Enjoyment of eating", unit: "/10" },
      { name: "Cravings", unit: "/10" },
      { name: "Hunger", unit: "/10" },
    ] },
  { id: "w_training", label: "Training", group: "training", cadence: "weekly",
    items: [
      { name: "Enjoyment of training", unit: "/10" },
      { name: "Recovery", unit: "/10" },
      { name: "Adherence to programme", unit: "/10" },
      { name: "Fatigue during training", unit: "/10" },
    ] },
  { id: "w_wellbeing", label: "General wellbeing", group: "wellbeing", cadence: "weekly",
    items: [
      { name: "Happiness", unit: "/10" },
      { name: "Development", unit: "/10" },
      { name: "Contribution to goals", unit: "/10" },
      { name: "Motivation", unit: "/10" },
      { name: "Habit development", unit: "/10" },
      { name: "Satisfaction with the week", unit: "/10" },
    ] },
  { id: "w_optional", label: "Optional", group: "optional", cadence: "weekly",
    items: [{ name: "Menstruation", unit: "/10" }] },

  // ---- Monthly ----
  { id: "m_measure", label: "Measurements", group: "measurements", cadence: "monthly",
    items: [
      { name: "Waist", unit: "cm" },
      { name: "Hips", unit: "cm" },
      { name: "Chest", unit: "cm" },
      { name: "Thigh", unit: "cm" },
      { name: "Arm", unit: "cm" },
      { name: "Neck", unit: "cm" },
      { name: "Body fat", unit: "%" },
    ] },
];

/** Every metric on this client, sorted by cadence then group then order. */
export function listAllMetrics(clientId: number): MetricDefinition[] {
  // Grouped by category in METRIC_GROUPS order, which puts "Other" last;
  // within a group, the order they were added. Cadence no longer sorts,
  // since it is a toggle on the row and a column can change rhythm without
  // jumping around the list.
  // Once the coach has put them in an order of their own, that order.
  const groupRank = new Map<string, number>(METRIC_GROUPS.map((g, i) => [g.key as string, i]));
  const custom = !!getData().clients.find((c) => c.id === clientId)?.metrics_custom_order;
  return getData()
    .metric_definitions.filter((m) => m.client_id === clientId && !m.retired_at)
    .sort((a, b) => {
      const g = custom ? 0 : (groupRank.get(metricGroup(a.category).key) ?? 99) - (groupRank.get(metricGroup(b.category).key) ?? 99);
      if (g !== 0) return g;
      return a.order_index - b.order_index;
    });
}

/** Whether the coach has put this client's metrics in an order of their own (else they run group by group). */
export function metricsInCustomOrder(clientId: number): boolean {
  return !!getData().clients.find((c) => c.id === clientId)?.metrics_custom_order;
}

/**
 * The coach dragged the metrics on screen (one phase's, or the standing set)
 * into this order. Every metric of the client is numbered again, the ones on
 * screen in the new order and the rest where they were, and the client's
 * list follows that order from now on (metrics_custom_order).
 */
export function setMetricOrder(clientId: number, ids: number[]) {
  const data = getData();
  const all = listAllMetrics(clientId);
  const queue = ids.filter((id) => all.some((m) => m.id === id));
  const onScreen = new Set(queue);
  const next = all.map((m) => (onScreen.has(m.id) ? queue.shift()! : m.id));
  next.forEach((id, i) => {
    const m = data.metric_definitions.find((x) => x.id === id);
    if (m) m.order_index = i;
  });
  const client = data.clients.find((c) => c.id === clientId);
  if (client) client.metrics_custom_order = true;
  persist();
}

/** Adds every ticked library item that isn't already on this client. */
export function addMetricsFromLibraryPhased(
  clientId: number,
  picks: { name: string; unit: string; group: string; cadence: MetricCadence }[],
  phaseId: number | null
) {
  for (const p of picks) addMetricDefinition(clientId, p.group, p.name, p.unit, p.cadence, phaseId);
}

export function addMetricsFromLibrary(
  clientId: number,
  picks: { name: string; unit: string; group: string; cadence: MetricCadence }[]
) {
  const data = getData();
  const existing = new Set(
    data.metric_definitions
      .filter((m) => m.client_id === clientId)
      .map((m) => `${m.frequency}|${m.name.toLowerCase()}`)
  );
  let added = 0;
  picks.forEach((pick) => {
    const key = `${pick.cadence}|${pick.name.toLowerCase()}`;
    if (existing.has(key)) return;
    existing.add(key);
    data.metric_definitions.push({
      id: allocId("metric_definitions"),
      client_id: clientId,
      category: pick.group,
      name: pick.name,
      unit: pick.unit,
      frequency: pick.cadence,
      order_index: data.metric_definitions.filter((m) => m.client_id === clientId).length,
      visible_to_client: true,
    });
    added++;
  });
  if (added) persist();
  return added;
}

/**
 * What the client is asked for now: the running lifestyle phase's metrics,
 * plus any standing ones when no phase is running. A draft or scheduled
 * phase's metrics wait for their phase, so setting one up never reaches the
 * client early.
 */
export function listMetricDefinitions(
  clientId: number,
  frequency: MetricCadence
): MetricDefinition[] {
  const running = runningLifestylePhaseId(clientId);
  // Phase by phase (2 Nov, Alex: "of course not, it should be phase by phase"): only the live lifestyle phase's own
  // metrics are asked. With none live, nothing is (no check-in, nothing due, nothing saved outside a phase). A metric
  // with no phase (a list from before phases) is no standard (2 Nov, Alex: "get rid of those 4 metrics to be the
  // standard"): never asked, never carried into a phase; its readings stay, body weight still reads them.
  if (running == null) return [];
  return getData()
    .metric_definitions.filter((m) => m.client_id === clientId && !m.retired_at && m.frequency === frequency && m.phase_id === running)
    .sort((a, b) => a.order_index - b.order_index);
}

/** The lifestyle phase the client is in this week, if any. */
function runningLifestylePhaseId(clientId: number): number | null {
  return (
    listClientPhases(clientId).find((p) => p.track === "lifestyle" && !p.draft && phaseCovers(p.start_week, p.end_week, localDateStr()))?.id ?? null
  );
}

// Metrics from before phases owned them (no phase_id) used to be carried into the phase that went live, which made an
// old list the standard for every new phase (2 Nov, Alex: "get rid of those 4 metrics to be the standard"). No more:
// a phase starts with only what the coach adds to it; a metric with no phase is neither asked nor shown.

export function addMetricDefinition(
  clientId: number,
  category: string,
  name: string,
  unit: string,
  frequency: MetricCadence,
  /** The lifestyle phase being set up, when one is. */
  phaseId: number | null = null
) {
  const data = getData();
  // After every metric the client has (21 Oct): last in its group, or last of
  // all in the coach's own order, where the coach's screen already put it. A
  // count per rhythm tied with metrics further down and it jumped.
  const count = Math.max(-1, ...data.metric_definitions.filter((m) => m.client_id === clientId).map((m) => m.order_index)) + 1;
  data.metric_definitions.push({
    id: allocId("metric_definitions"),
    client_id: clientId,
    category: category || "General",
    name,
    unit,
    frequency,
    // No phase named (an older path, a template): the live phase's, so it is asked; none live, it waits with no phase.
    ...((phaseId ?? runningLifestylePhaseId(clientId)) != null ? { phase_id: (phaseId ?? runningLifestylePhaseId(clientId))! } : {}),
    order_index: count,
  });
  persist();
}

/**
 * The metrics a phase asks for: its own alone (2 Nov, Alex: no standing list carried in from before phases, which made
 * an old list the standard). A new phase starts blank. `isLive` is kept for the callers; it no longer changes the list.
 */
export function listMetricsForPhase(clientId: number, phaseId: number | null, _isLive: boolean): MetricDefinition[] {
  if (phaseId == null) return [];
  return listAllMetrics(clientId).filter((m) => m.phase_id === phaseId);
}

/**
 * Everything one phase asks for, copied onto another; the source keeps its
 * own. From the standing set (no phase) the metrics move instead, history
 * and all: the phase takes them over when it goes live anyway, and copying
 * them first left every one in there twice.
 */
export async function copyPhaseMetrics(fromPhaseId: number | null, toPhaseId: number, clientId: number, fromIsLive: boolean): Promise<void> {
  const data = getData();
  const source = listMetricsForPhase(clientId, fromPhaseId, fromIsLive);
  const already = new Set(
    data.metric_definitions.filter((m) => m.client_id === clientId && m.phase_id === toPhaseId && !m.retired_at).map((m) => m.name.toLowerCase())
  );
  for (const m of source) {
    if (already.has(m.name.toLowerCase())) continue;
    if (m.phase_id == null) {
      m.phase_id = toPhaseId;
      continue;
    }
    data.metric_definitions.push({
      ...m,
      id: allocId("metric_definitions"),
      phase_id: toPhaseId,
    });
  }
  // The twins merged with their figures (quest 9): in memory as before; with CHECKINS_STORE=pg in one transaction on the
  // client's figures, the definitions it merged away taken out of memory after its commit.
  if (CHECKINS_PG) {
    persist();
    // The copy is made and saved: a merge that fails (the database away a moment) is left to the next pg boot, which
    // merges twin metrics on their figures, never thrown, so the coach's action never reads as failed and is never sent
    // again (a duplicated phase sent again after an error would be made twice).
    await mergeClientMetricTwins(clientId, "w.def.merge").catch((error) => console.error("[checkins] the twin metrics' merge after a copy failed (the next pg boot merges them):", error instanceof Error ? error.message.split("\n")[0] : error));
    return;
  }
  await writeCheckIns("w.def.merge", clientId, () => ({ defIds: [], span: "all" }), (box) => mergeDuplicateMetricDefinitions(data, box));
  persist();
}

/**
 * A client's twin metrics merged with their figures in Postgres (CHECKINS_STORE=pg): db.ts's merge, its body unchanged, on
 * a copy of the client's definitions and their figures read under the client's lock; after the commit the definitions it
 * merged away go from memory, and the store is saved. The keeper is never a metric just added (more figures, else the
 * lower id). A crash between leaves zero-figure twins, which the next boot merges.
 */
async function mergeClientMetricTwins(clientId: number, path: "w.def.merge"): Promise<void> {
  await writeCheckIns(
    path,
    clientId,
    () => ({ defIds: getData().metric_definitions.filter((m) => m.client_id === clientId).map((m) => m.id), span: "all" }),
    (box) => {
      const defs = { metric_definitions: getData().metric_definitions.filter((m) => m.client_id === clientId) };
      const was = new Set(defs.metric_definitions.map((m) => m.id));
      mergeDuplicateMetricDefinitions(defs, box);
      const kept = new Set(defs.metric_definitions.map((m) => m.id));
      return [...was].filter((id) => !kept.has(id));
    },
    {
      afterCommit: (gone) => {
        const ids = new Set(gone as number[]);
        if (!ids.size) return;
        const data = getData();
        data.metric_definitions = data.metric_definitions.filter((m) => !ids.has(m.id));
        persist();
      },
    }
  );
}

export function updateMetricDefinition(id: number, category: string, name: string, unit: string) {
  const data = getData();
  const def = data.metric_definitions.find((m) => m.id === id);
  if (def) {
    def.category = category || "General";
    def.name = name;
    def.unit = unit;
    persist();
  }
}

// Change how often a column is asked for. Existing entries keep their period
// keys (a date for daily, the week's Monday for weekly), so history is never
// touched; only what the client is asked from now on changes.
export function setMetricCadence(id: number, frequency: MetricCadence) {
  const data = getData();
  const def = data.metric_definitions.find((m) => m.id === id);
  if (!def || def.frequency === frequency) return;
  def.frequency = frequency;
  persist();
}

/** Off the check-in, everything logged for it kept (25 Oct, Alex). */
export function retireMetricDefinition(id: number) {
  const def = getData().metric_definitions.find((m) => m.id === id);
  if (!def || def.retired_at) return;
  def.retired_at = new Date().toISOString();
  def.pinned = false;
  persist();
}

/** Whether a metric is on a phase's own list (its Lifestyle tab's rows): the phase's own, and the standing set only on the
 *  standing list (no phase) or the phase running now, which takes it over (listMetricsForPhase). Never the standing set on a
 *  draft or a phase to come (1 Nov, Alex: adding Weight to a draft was skipped as a twin of the standing Weight, so the
 *  draft stayed empty and couldn't go live). */
export function metricOnPhase(m: MetricDefinition, phaseId: number | null): boolean {
  if (m.phase_id != null) return m.phase_id === phaseId;
  return phaseId == null || phaseId === runningLifestylePhaseId(m.client_id);
}

/** A retired metric of this name brought back for the phase (or the standing set), history and all; its id, or null. */
export function unretireMetricDefinition(clientId: number, name: string, phaseId: number | null): number | null {
  const key = name.trim().toLowerCase();
  const def = getData()
    .metric_definitions.filter((m) => m.client_id === clientId && !!m.retired_at && m.name.trim().toLowerCase() === key && metricOnPhase(m, phaseId))
    .sort((a, b) => (b.retired_at ?? "").localeCompare(a.retired_at ?? ""))[0];
  if (!def) return null;
  def.retired_at = null;
  persist();
  return def.id;
}

/**
 * A metric gone with everything logged for it (the days it was checked in kept on the client). Through the door (quest 9):
 * in memory as before; with CHECKINS_STORE=pg memory first with a tombstone, then the figures' DELETE (checkins/rows.ts
 * removeMetricWithReadings).
 */
export async function removeMetricDefinition(id: number): Promise<void> {
  await removeMetricWithReadings(id, (box) => removeMetricInMemory(box, id));
}

/** Today's removal, on a box (the store's own lists in memory mode; the figures read from Postgres otherwise). */
function removeMetricInMemory(box: CheckInBox, id: number) {
  const data = getData();
  keepMetricReadings(box, id);
  data.metric_definitions = data.metric_definitions.filter((m) => m.id !== id);
  box.entries = box.entries.filter((e) => e.metric_definition_id !== id);
  persist();
}

// Pinning surfaces a figure on the coach's rail beside whatever tab they're
// working in, and at the top of the client's Start Page. Any daily metric,
// weekly metric or measurement field qualifies, and the cap is shared across
// all three — the coach picks six things total, not six of each. Six is what
// fits the rail's three-column grid in two clean rows.
export const PINNED_METRIC_LIMIT = 4;

export function countPinned(clientId: number): number {
  const data = getData();
  return (
    data.metric_definitions.filter((m) => m.client_id === clientId && m.pinned && !m.retired_at).length +
    data.measurement_fields.filter((f) => f.client_id === clientId && f.pinned).length
  );
}

const PIN_FULL_REASON = `Only ${PINNED_METRIC_LIMIT} can be pinned at once. Unpin one first.`;

export function togglePinMetric(id: number): { ok: boolean; reason?: string } {
  const data = getData();
  const def = data.metric_definitions.find((m) => m.id === id);
  if (!def) return { ok: false, reason: "Metric not found." };
  if (!def.pinned && countPinned(def.client_id) >= PINNED_METRIC_LIMIT) {
    return { ok: false, reason: PIN_FULL_REASON };
  }
  def.pinned = !def.pinned;
  persist();
  return { ok: true };
}

export function togglePinMeasurementField(id: number): { ok: boolean; reason?: string } {
  const data = getData();
  const field = data.measurement_fields.find((f) => f.id === id);
  if (!field) return { ok: false, reason: "Measurement not found." };
  if (!field.pinned && countPinned(field.client_id) >= PINNED_METRIC_LIMIT) {
    return { ok: false, reason: PIN_FULL_REASON };
  }
  field.pinned = !field.pinned;
  persist();
  return { ok: true };
}

export type PinnedMetricSummary = {
  def: MetricDefinition;
  latest: number | null;
  latestPeriod: string | null;
  average: number | null;
  entryCount: number;
};

// ---- Client graphs: which of this client's figures are charted on their
// Home screen. The coach picks up to PINNED_METRIC_LIMIT (4) across BOTH
// tracker metrics and measurement fields (Weight lives in the latter), and
// each pick is one slide of the client's trend carousel. "pinned" is the
// stored flag; this layer turns it into one flat, ordered list so the admin
// picker and the client page agree on what is graphed and in what order. ----

export type GraphChoice = {
  key: string; // "field-<id>" | "metric-<id>", unique across both tables
  kind: "field" | "metric";
  id: number;
  name: string;
  unit: string;
  cadenceLabel: string;
  pinned: boolean;
  pointCount: number;
};

export function getMeasurementSeries(fieldId: number): { date: string; value: number }[] {
  return getMeasurementValues([fieldId])
    .filter((v) => v.value != null)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((v) => ({ date: v.date, value: v.value as number }));
}

// Every figure the coach could graph for this client, measurements first
// (Weight leads) then tracker metrics in their usual display order.
export function listGraphChoices(ck: CheckInRows, clientId: number): GraphChoice[] {
  const fields: GraphChoice[] = listMeasurementFields(clientId).map((f) => ({
    key: `field-${f.id}`,
    kind: "field",
    id: f.id,
    name: f.name,
    unit: f.unit,
    cadenceLabel: "Check-in",
    pinned: !!f.pinned,
    pointCount: getMeasurementSeries(f.id).length,
  }));
  const cadence: Record<string, string> = { daily: "Daily", weekly: "Weekly", monthly: "Monthly" };
  const metrics: GraphChoice[] = listAllMetrics(clientId).map((m) => ({
    key: `metric-${m.id}`,
    kind: "metric",
    id: m.id,
    name: m.name,
    unit: m.unit,
    cadenceLabel: cadence[m.frequency] ?? m.frequency,
    pinned: !!m.pinned,
    pointCount: getMetricSeries(ck, m.id).length,
  }));
  return [...fields, ...metrics];
}

// Full logged history for one metric, oldest first, ready to hand straight
// to <LineChart> — used by the per-metric trend view in the Tracker tabs.
/**
 * One history table: the client's own entries, newest first, as a grid of
 * period rows against metric columns.
 *
 * Columns arrive already sorted by group (see listAllMetrics), so consecutive
 * same-group columns can be collapsed into one spanning band above the names
 * — the same visual logic as the coloured section headers on the coach's
 * spreadsheet.
 */
export type HistoryColumn = { id: number; name: string; unit: string; group: string };
export type HistoryBand = { group: string; label: string; tint: string; span: number };
export type HistoryRow = { period: string; label: string; values: (number | null)[]; note: string | null };
export type HistoryChange = { delta: number | null; pct: number | null; label: string }[];

export type MetricHistory = {
  columns: HistoryColumn[];
  bands: HistoryBand[];
  rows: HistoryRow[];
  change: HistoryChange;
};

export function getMetricSeries(ck: CheckInRows, metricDefinitionId: number): { date: string; value: number }[] {
  ck.need("getMetricSeries", metricClients([metricDefinitionId]), "all", ["entries"]);
  return ck.entries
    .filter((e) => e.metric_definition_id === metricDefinitionId && e.value != null)
    .map((e) => ({ date: e.period, value: e.value as number }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

// Distinct category/name values already in use across ONE COACH'S clients
// (plus that coach's template categories/items), so the "Add a metric" form
// can offer a dropdown of things already set up elsewhere instead of the
// coach retyping "Sleep" or "Stress" from scratch for every new client. The
// coach can still type a brand-new value — this only supplies suggestions.
function coachClientIds(coachId: number): Set<number> {
  return new Set(getData().clients.filter((c) => c.coach_id === coachId).map((c) => c.id));
}

export function listDistinctMetricCategories(coachId: number, frequency: "daily" | "weekly"): string[] {
  const data = getData();
  const mine = coachClientIds(coachId);
  const fromDefs = data.metric_definitions.filter((d) => mine.has(d.client_id) && d.frequency === frequency).map((d) => d.category);
  const fromTemplates = data.metric_template_categories.filter((t) => t.coach_id === coachId && t.frequency === frequency).map((t) => t.name);
  return [...new Set([...fromDefs, ...fromTemplates])].filter(Boolean).sort((a, b) => a.localeCompare(b));
}

export function listDistinctMetricNames(coachId: number, frequency: "daily" | "weekly"): { name: string; unit: string }[] {
  const data = getData();
  const mine = coachClientIds(coachId);
  const seen = new Map<string, string>();
  data.metric_definitions
    .filter((d) => mine.has(d.client_id) && d.frequency === frequency)
    .forEach((d) => {
      if (!seen.has(d.name)) seen.set(d.name, d.unit);
    });
  data.metric_template_items.forEach((item) => {
    const cat = data.metric_template_categories.find((c) => c.id === item.template_category_id);
    if (cat && cat.coach_id === coachId && cat.frequency === frequency && !seen.has(item.name)) seen.set(item.name, item.unit);
  });
  return [...seen.entries()]
    .map(([name, unit]) => ({ name, unit }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Same idea for Measurement check-in columns (Weight, Waist, Body fat %,
// etc.) — these don't have a "category", just a name + unit, so one
// dropdown of names already used across every client is enough.
export function listDistinctMeasurementFieldNames(coachId: number): { name: string; unit: string }[] {
  const data = getData();
  const mine = coachClientIds(coachId);
  const seen = new Map<string, string>();
  data.measurement_fields.forEach((f) => {
    if (mine.has(f.client_id) && !seen.has(f.name)) seen.set(f.name, f.unit);
  });
  return [...seen.entries()]
    .map(([name, unit]) => ({ name, unit }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---- Tracker metric templates ----
// Coach-level presets, not tied to any one client: build a category + its
// metrics once (e.g. "Stress": Work stress, Private stress, Social stress),
// then apply the whole bundle to a client's Daily/Weekly Tracker in one
// click instead of retyping the same set from zero for every new client.

export type MetricTemplateCategory = {
  id: number;
  name: string;
  // The rhythm the client is asked for this on. "monthly" is what the
  // old separate measurements sheet became: cadence is a property of a
  // metric, which is why Daily Tracker and Weekly Tracker stopped being
  // their own screens.
  frequency: MetricCadence;
  order_index: number;
  coach_id?: number;
};
export type MetricTemplateItem = {
  id: number;
  template_category_id: number;
  name: string;
  unit: string;
  order_index: number;
};

export function listMetricTemplateCategories(coachId: number, frequency?: "daily" | "weekly"): MetricTemplateCategory[] {
  return getData()
    .metric_template_categories.filter((t) => t.coach_id === coachId && (!frequency || t.frequency === frequency))
    .sort((a, b) => a.order_index - b.order_index);
}

export function listMetricTemplateItems(templateCategoryId: number): MetricTemplateItem[] {
  return getData()
    .metric_template_items.filter((i) => i.template_category_id === templateCategoryId)
    .sort((a, b) => a.order_index - b.order_index);
}

// coachId null only from a seed script on a store with no coach yet (see createClient).
export function addMetricTemplateCategory(coachId: number | null, name: string, frequency: "daily" | "weekly") {
  const data = getData();
  const count = data.metric_template_categories.filter((t) => t.coach_id === (coachId ?? undefined) && t.frequency === frequency).length;
  const id = allocId("metric_template_categories");
  data.metric_template_categories.push({ id, name, frequency, order_index: count, ...(coachId != null ? { coach_id: coachId } : {}) });
  persist();
  return id;
}

export function removeMetricTemplateCategory(id: number) {
  const data = getData();
  data.metric_template_categories = data.metric_template_categories.filter((t) => t.id !== id);
  data.metric_template_items = data.metric_template_items.filter((i) => i.template_category_id !== id);
  persist();
}

export function addMetricTemplateItem(templateCategoryId: number, name: string, unit: string) {
  const data = getData();
  const count = data.metric_template_items.filter((i) => i.template_category_id === templateCategoryId).length;
  data.metric_template_items.push({
    id: allocId("metric_template_items"),
    template_category_id: templateCategoryId,
    name,
    unit,
    order_index: count,
  });
  persist();
}

export function removeMetricTemplateItem(id: number) {
  const data = getData();
  data.metric_template_items = data.metric_template_items.filter((i) => i.id !== id);
  persist();
}

// Applies every item in a template category to one client at once — adds
// each as a real MetricDefinition under that same category name, skipping
// any metric the client already has by (category, name) so re-applying a
// template (e.g. after adding one more item to it) doesn't create dupes.
export function applyMetricTemplateToClient(clientId: number, templateCategoryId: number) {
  const data = getData();
  const template = data.metric_template_categories.find((t) => t.id === templateCategoryId);
  // A template only applies to a client of the coach who owns it.
  if (!template || template.coach_id !== coachIdOfClient(clientId)) return;
  const items = listMetricTemplateItems(templateCategoryId);
  const existing = listMetricDefinitions(clientId, template.frequency);
  items.forEach((item) => {
    const already = existing.some(
      (d) => d.category === template.name && d.name === item.name
    );
    if (already) return;
    addMetricDefinition(clientId, template.name, item.name, item.unit, template.frequency);
  });
}

// Upsert: logging the same metric for the same period again overwrites the
// value rather than creating a duplicate row.
export function setMetricEntry(
  box: CheckInBox,
  metricDefinitionId: number,
  period: string,
  value: number | null,
  loggedAt?: string,
  source?: "health",
  /** The phone's reading carries its own moment (a weigh-in): it takes it even over an older one's (16 Nov). */
  restamp?: boolean
): boolean {
  // Inside what the write loaded (quest 9): a figure outside it could otherwise be added a second time.
  box.inReach(metricDefinitionId, period);
  const existing = box.entries.find(
    (e) => e.metric_definition_id === metricDefinitionId && e.period === period
  );
  if (existing) {
    // The same figure saved again is no new reading (13 Nov, Alex: a save re-dated old days on Activity): it keeps its time.
    // A weigh-in of the same figure at a later moment still takes that moment (restamp).
    const newMoment = !!(restamp && loggedAt && loggedAt !== existing.logged_at);
    if (existing.value === value && existing.source === source && !newMoment) return false;
    existing.value = value;
    // The phone's count growing on a day already in keeps that day's time; a typed one takes the save's.
    if (loggedAt && (restamp || !(source === "health" && existing.logged_at))) existing.logged_at = loggedAt;
    if (source) existing.source = source;
    else delete existing.source;
  } else {
    box.entries.push({
      id: box.alloc("entries"),
      metric_definition_id: metricDefinitionId,
      period,
      value,
      ...(loggedAt ? { logged_at: loggedAt } : {}),
      ...(source ? { source } : {}),
    });
  }
  box.persist();
  return true;
}

/** The clients these metrics belong to (a figure is its client's through its metric): what a reader of them needs. */
function metricClients(metricDefinitionIds: readonly number[]): number[] {
  const ids = new Set(metricDefinitionIds);
  return [...new Set(getData().metric_definitions.filter((m) => ids.has(m.id)).map((m) => m.client_id))];
}

/** Every figure of these metrics in the view; `span` is what the reader reads of them (its need). */
export function getMetricEntries(ck: CheckInRows, metricDefinitionIds: number[], span: CheckInSpan = "all"): MetricEntry[] {
  const idSet = new Set(metricDefinitionIds);
  if (idSet.size) ck.need("getMetricEntries", metricClients(metricDefinitionIds), span, ["entries"], metricDefinitionIds);
  return ck.entries.filter((e) => idSet.has(e.metric_definition_id));
}

// All distinct periods logged across a set of metrics, most recent first.
// Oldest-first (left-to-right chronological) so the Overview table reads
// like a spreadsheet the coach scrolls forward through, with the metric
// names frozen on the left as more weeks/days accumulate — the whole point
// of that frozen column is to not have to cap history at a handful of
// periods, so this returns everything by default.
export function listMetricPeriods(ck: CheckInRows, metricDefinitionIds: number[], limit = 500): string[] {
  // The newest period alone (limit 1) is what the minute job asks: the `latest` view holds it (checkins/rows.ts).
  const entries = getMetricEntries(ck, metricDefinitionIds, limit === 1 ? "latest" : "all");
  const periods = [...new Set(entries.map((e) => e.period))];
  return periods.sort((a, b) => (a < b ? -1 : 1)).slice(-limit);
}

// ---- Progress pictures: coach-defined photo slots ----
// The coach names whatever angles/shots they want (Front, Back, Side, Profile
// 1, anything) — not a fixed set. The client uploads one photo per slot per
// week; uploading again the same week replaces that week's photo.

export type PhotoSlot = { id: number; client_id: number; label: string; order_index: number; paused?: boolean; /** How to take it, shown to the client as they add it (21 Oct). */ hint?: string; /** When it was first asked for (6 Nov); absent on older angles. */ added_at?: string };
export type PhotoUpload = {
  id: number;
  slot_id: number;
  period: string;
  file_path: string;
  uploaded_at: string;
  /** Added to the update after it closed (12 Nov, Alex): when. */
  late_at?: string;
  /** A closed update's photo changed (12 Nov): when; uploaded_at keeps the original send. */
  replaced_at?: string;
};

export type PhotoCadence = "weekly" | "biweekly" | "monthly" | "sixweekly";

export const PHOTO_CADENCE_LABELS: Record<PhotoCadence, string> = {
  weekly: "Every week",
  biweekly: "Every 2 weeks",
  monthly: "Every month",
  sixweekly: "Every 6 weeks",
};

// Weeks per sheet for the week-based cadences. Monthly is calendar-based.
const PHOTO_WEEKS_PER_SHEET: Record<Exclude<PhotoCadence, "monthly">, number> = {
  weekly: 1,
  biweekly: 2,
  sixweekly: 6,
};

// A fixed reference Monday, used only to keep biweekly bucket boundaries
// stable and consistent for every client — otherwise "every 2 weeks" would
// depend on which week a given client's data happened to start on.
const PHOTO_BIWEEKLY_EPOCH = "2024-01-01";

export function getPhotoCadence(clientId: number): PhotoCadence {
  return getData().photo_settings.find((s) => s.client_id === clientId)?.cadence ?? "weekly";
}

export function setPhotoCadence(clientId: number, cadence: PhotoCadence) {
  const data = getData();
  const existing = data.photo_settings.find((s) => s.client_id === clientId);
  if (existing) existing.cadence = cadence;
  else data.photo_settings.push({ client_id: clientId, cadence });
  persist();
}

// Which "sheet" a given calendar date belongs to, based on the cadence the
// coach picked for this client. Weekly = the same Monday-bucket the rest of
// the app already uses. Monthly = the 1st of the month. Biweekly pairs ISO
// weeks two at a time against a fixed epoch Monday, using local-midnight
// Date math the same way weekStart()/getTimeToGoal() already do elsewhere
// in this file — deliberately not UTC, to avoid the exact date-shifting bug
// localDateStr() was introduced to fix.
export function photoPeriodFor(dateStr: string, cadence: PhotoCadence): string {
  if (cadence === "monthly") return `${dateStr.slice(0, 7)}-01`;
  const monday = weekStart(dateStr);
  const span = PHOTO_WEEKS_PER_SHEET[cadence];
  if (span === 1) return monday;
  // Six-weekly buckets use the same fixed epoch as biweekly ones.
  const epoch = new Date(`${PHOTO_BIWEEKLY_EPOCH}T00:00:00`);
  const cur = new Date(`${monday}T00:00:00`);
  const weeksSinceEpoch = Math.round((cur.getTime() - epoch.getTime()) / (7 * 86400000));
  const bucketWeeks = weeksSinceEpoch - (((weeksSinceEpoch % span) + span) % span);
  const bucketDate = new Date(epoch.getTime() + bucketWeeks * 7 * 86400000);
  return localDateStr(bucketDate);
}

// The day the sheet after `period` opens, on the calendar buckets.
export function nextPhotoPeriodStart(period: string, cadence: PhotoCadence): string {
  const d = new Date(`${period}T00:00:00`);
  if (cadence === "monthly") return localDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 1));
  d.setDate(d.getDate() + 7 * PHOTO_WEEKS_PER_SHEET[cadence]);
  return localDateStr(d);
}

// ---- Sheet dates anchored on the coach's start date ----
// With a start date the first sheet opens on it and every later one a
// cadence step on (1 Oct + monthly gives 1 Nov, 1 Dec), whenever the cadence
// was picked. Without one, photoPeriodFor's calendar buckets still apply,
// which is also what sheets uploaded before the date existed are keyed on.

export function getPhotoStartDate(clientId: number): string | null {
  return getData().photo_settings.find((s) => s.client_id === clientId)?.photo_start_date ?? null;
}

export function setPhotoStartDate(clientId: number, date: string | null) {
  const data = getData();
  let row = data.photo_settings.find((s) => s.client_id === clientId);
  if (!row) {
    row = { client_id: clientId, cadence: "weekly" };
    data.photo_settings.push(row);
  }
  row.photo_start_date = date;
  persist();
}

// The coach's note on how to take the pictures; null when there is none.
export function getPhotoInstructions(clientId: number): string | null {
  return getData().photo_settings.find((s) => s.client_id === clientId)?.photo_instructions?.trim() || null;
}

export function setPhotoInstructions(clientId: number, text: string) {
  const data = getData();
  let row = data.photo_settings.find((s) => s.client_id === clientId);
  if (!row) {
    row = { client_id: clientId, cadence: "weekly" };
    data.photo_settings.push(row);
  }
  row.photo_instructions = text.trim() || null;
  persist();
}

// The day sheet n (0 = the first) opens. Monthly keeps the start's day of
// the month, clamped in shorter months: 31 Jan, 28 Feb, 31 Mar.
function photoSheetOpening(start: string, cadence: PhotoCadence, n: number): string {
  const [y, m, d] = start.split("-").map(Number);
  if (cadence === "monthly") {
    const daysInMonth = new Date(y, m + n, 0).getDate();
    return localDateStr(new Date(y, m - 1 + n, Math.min(d, daysInMonth)));
  }
  return localDateStr(new Date(y, m - 1, d + 7 * PHOTO_WEEKS_PER_SHEET[cadence] * n));
}

// Which sheet number a day falls in; negative before the start date.
function photoSheetNumber(start: string, cadence: PhotoCadence, day: string): number {
  if (cadence === "monthly") {
    const [sy, sm] = start.split("-").map(Number);
    const [y, m] = day.split("-").map(Number);
    const n = (y - sy) * 12 + (m - sm);
    return photoSheetOpening(start, cadence, n) > day ? n - 1 : n;
  }
  const days = Math.round((new Date(`${day}T00:00:00`).getTime() - new Date(`${start}T00:00:00`).getTime()) / 86400000);
  return Math.floor(days / (7 * PHOTO_WEEKS_PER_SHEET[cadence]));
}

// The calendar's sheet for a day, keyed by the day it opened. null before the
// coach's first sheet date: nothing is open yet.
function calendarPhotoSheet(clientId: number, day: string): string | null {
  const cadence = getPhotoCadence(clientId);
  const start = getPhotoStartDate(clientId);
  if (!start) return photoPeriodFor(day, cadence);
  if (day < start) return null;
  return photoSheetOpening(start, cadence, photoSheetNumber(start, cadence, day));
}

/** The day the sheet after `period` opens: a cadence step on from the start date, else the calendar's next bucket. */
export function photoSheetAfter(clientId: number, period: string): string {
  const cadence = getPhotoCadence(clientId);
  const start = getPhotoStartDate(clientId);
  if (!start) return nextPhotoPeriodStart(period, cadence);
  if (period < start) return start;
  return photoSheetOpening(start, cadence, photoSheetNumber(start, cadence, period) + 1);
}

/** Every angle asked for now has its photo on this sheet. */
function photoSheetComplete(clientId: number, period: string): boolean {
  const active = listActivePhotoSlots(clientId);
  if (active.length === 0) return false;
  const ups = listPhotoUploads(active.map((s) => s.id)).filter((u) => u.period === period);
  return active.every((s) => ups.some((u) => u.slot_id === s.id));
}

/** The sheet held open, if one has opened: kept on the photo settings row. */
export function getPhotoOpenPeriod(clientId: number): string | null {
  return getData().photo_settings.find((s) => s.client_id === clientId)?.photo_open_period ?? null;
}

function holdPhotoSheet(clientId: number, period: string | null) {
  const data = getData();
  let row = data.photo_settings.find((s) => s.client_id === clientId);
  if ((row?.photo_open_period ?? null) === period) return;
  if (!row) {
    row = { client_id: clientId, cadence: "weekly" };
    data.photo_settings.push(row);
  }
  row.photo_open_period = period;
  persist();
}

/** A new start date or rhythm: the calendar decides the open sheet again. */
export function clearPhotoOpenSheet(clientId: number) {
  holdPhotoSheet(clientId, null);
}

// The sheet open on a day (21 Oct, Alex): one stays open until every photo
// asked for is in; only then does the next one open, on its own day (at once
// when that day has passed, so none is skipped). Between a finished sheet and
// the next one's day, nothing is open: null. Before any sheet was held, the
// calendar's sheet for the day is the first one held. null before the coach's
// first sheet date.
export function photoSheetFor(clientId: number, day: string): string | null {
  // No angle asked for: no sheet, and nothing held, so the first one dates from when angles are asked for.
  if (listActivePhotoSlots(clientId).length === 0) return null;
  let held = getPhotoOpenPeriod(clientId);
  if (!held) {
    held = calendarPhotoSheet(clientId, day);
    if (!held) return null;
    holdPhotoSheet(clientId, held);
  }
  // The next sheet, waiting for its day: nothing is open (a finished sheet never opens again, even when an angle is
  // added for the next one).
  if (held > day) return null;
  if (!photoSheetComplete(clientId, held)) return held;
  // Finished: the next sheet opens on its own day. A late finish doesn't open the ones missed meanwhile (they would
  // all be due at once, back-dated): it waits for the next day a sheet opens, or opens today's when one opens today.
  let next = photoSheetAfter(clientId, held);
  if (next <= day) {
    const today = calendarPhotoSheet(clientId, day);
    next = today && today === day && today > held ? today : (upcomingPhotoSheets(clientId, day, 1)[0] ?? next);
  }
  holdPhotoSheet(clientId, next);
  return next > day ? null : next;
}

/** The sheet the client works on (21 Oct): the open one, else the one just finished, so a wrong photo can still be
 *  swapped, until the next one opens. The coach's tab and the reminders use photoSheetFor alone. */
export function photoSheetForClient(clientId: number, day: string): string | null {
  const open = photoSheetFor(clientId, day);
  if (open) return open;
  const held = getPhotoOpenPeriod(clientId);
  if (!held || held <= day) return null;
  const slots = listActivePhotoSlots(clientId);
  return listPhotoPeriods(slots.map((s) => s.id)).find((p) => p < held && p <= day) ?? null;
}

/** A shape update that has closed and holds a photo (12 Nov, Alex: a client adds to or changes a past one, to compare
 *  with now): never the open one, never the next one waiting for its day, never a period nothing was sent to (it would
 *  be a new update and renumber the rest). */
export function closedPhotoSheet(clientId: number, period: string, day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(period) || period > day) return false;
  if (period === photoSheetFor(clientId, day)) return false;
  return listPhotoPeriods(listPhotoSlots(clientId).map((s) => s.id)).includes(period);
}

/** The angles frozen on closed updates, by period (12 Nov); {} when none is. */
export function getPhotoSheetAngles(clientId: number): Record<string, number[]> {
  return getData().photo_settings.find((s) => s.client_id === clientId)?.photo_sheet_angles ?? {};
}

/** Before a closed update's first late change, its angles as they stand are kept (12 Nov), so a photo added or taken off
 *  never moves an angle on or off it, and when its last on-time photo came in, so its own Activity row keeps its day
 *  (photo_sheet_sent_at). Once frozen it stays. */
export function freezePhotoSheetAngles(clientId: number, period: string) {
  if (getPhotoSheetAngles(clientId)[period]) return;
  const slots = listPhotoSlots(clientId);
  const uploads = listPhotoUploads(slots.map((s) => s.id));
  const ids = photoSlotsOnSheet(slots, uploads, period, false).map((s) => s.id);
  const sentAt = uploads
    .filter((u) => u.period === period && !u.late_at)
    .reduce<string | null>((m, u) => (!m || u.uploaded_at > m ? u.uploaded_at : m), null);
  const data = getData();
  let row = data.photo_settings.find((s) => s.client_id === clientId);
  if (!row) {
    row = { client_id: clientId, cadence: "weekly" };
    data.photo_settings.push(row);
  }
  row.photo_sheet_angles = { ...(row.photo_sheet_angles ?? {}), [period]: ids };
  if (sentAt) row.photo_sheet_sent_at = { ...(row.photo_sheet_sent_at ?? {}), [period]: sentAt };
  persist();
}

/** The angles a shape update asks for (12 Nov): the open one, every angle asked now; a closed one (the one just
 *  finished too), the angles it asked for, frozen on it or as they stood (photoSlotsOnSheet). One read for Home's
 *  Today, the client's screen and the server, so the three never disagree. */
export function photoSheetSlots(clientId: number, period: string, open: boolean): PhotoSlot[] {
  if (open) return listActivePhotoSlots(clientId);
  const slots = listPhotoSlots(clientId);
  return photoSlotsOnSheet(slots, listPhotoUploads(slots.map((s) => s.id)), period, false, getPhotoSheetAngles(clientId)[period]);
}

/** A new start date or rhythm (21 Oct): a sheet waiting for its day waits for the new schedule's next day (so a
 *  finished one never opens again); otherwise the calendar decides the open sheet again. */
export function resetPhotoOpenSheet(clientId: number, day: string) {
  const held = getPhotoOpenPeriod(clientId);
  if (!held || held <= day) return holdPhotoSheet(clientId, null);
  // A new schedule whose sheet opens today opens it today, as a late finish does (4 Nov, Alex: Starts set to today
  // waited a week, so nothing showed in Today), unless that day's sheet already has photos: a finished one never
  // opens again.
  const opensToday = calendarPhotoSheet(clientId, day) === day;
  const takenToday = opensToday && listPhotoUploads(listPhotoSlots(clientId).map((s) => s.id)).some((u) => u.period === day);
  holdPhotoSheet(clientId, opensToday && !takenToday ? day : (upcomingPhotoSheets(clientId, day, 1)[0] ?? null));
}

/** The day the next sheet opens while none is open: the one waiting for its day, else the calendar's next. */
export function nextPhotoSheet(clientId: number, day: string): string | null {
  const held = getPhotoOpenPeriod(clientId);
  if (held && held > day) return held;
  return upcomingPhotoSheets(clientId, day, 1)[0] ?? null;
}

// The next `count` days a sheet opens after `day`, starting with the first
// sheet itself while `day` is still before it.
export function upcomingPhotoSheets(clientId: number, day: string, count: number): string[] {
  const cadence = getPhotoCadence(clientId);
  const start = getPhotoStartDate(clientId);
  const out: string[] = [];
  if (!start) {
    let next = nextPhotoPeriodStart(photoPeriodFor(day, cadence), cadence);
    while (out.length < count) {
      out.push(next);
      next = nextPhotoPeriodStart(next, cadence);
    }
    return out;
  }
  const first = day < start ? 0 : photoSheetNumber(start, cadence, day) + 1;
  for (let n = first; out.length < count; n++) out.push(photoSheetOpening(start, cadence, n));
  return out;
}

export function listPhotoSlots(clientId: number): PhotoSlot[] {
  return getData()
    .photo_slots.filter((s) => s.client_id === clientId)
    .sort((a, b) => a.order_index - b.order_index);
}

/**
 * The angles a shape update shows (6 Nov, Alex: two angles added on the fourth showed as missing on the three before):
 * an open or coming one, every angle asked now; one that is done, the angles it holds a photo for, and those that were
 * already asked when its last photo came in (from the day an angle was added; an older angle, from its first photo).
 * A paused angle only where it has a photo. The coach's tab and the client's screen alike. One changed after it closed
 * (12 Nov) keeps the angles frozen on it then (`frozen`, getPhotoSheetAngles), whatever photos come or go.
 */
export function photoSlotsOnSheet<S extends Pick<PhotoSlot, "id" | "paused" | "added_at">>(
  slots: S[],
  uploads: Pick<PhotoUpload, "slot_id" | "period" | "uploaded_at" | "late_at">[],
  period: string,
  open: boolean,
  frozen?: number[] | null
): S[] {
  const here = uploads.filter((u) => u.period === period);
  const has = (s: S) => here.some((u) => u.slot_id === s.id);
  if (open) return slots.filter((s) => !s.paused || has(s));
  if (frozen) return slots.filter((s) => has(s) || frozen.includes(s.id));
  const lastIn = here.reduce<string | null>((m, u) => (!m || u.uploaded_at > m ? u.uploaded_at : m), null);
  // A photo added late to an old update (12 Nov) says nothing about when its angle was first asked.
  const askedFrom = (s: S) =>
    s.added_at ??
    uploads.filter((u) => u.slot_id === s.id && !u.late_at).reduce<string | null>((m, u) => (!m || u.uploaded_at < m ? u.uploaded_at : m), null);
  return slots.filter((s) => {
    if (has(s)) return true;
    if (s.paused) return false;
    const from = askedFrom(s);
    return !!from && !!lastIn && from <= lastIn;
  });
}

export function addPhotoSlot(clientId: number, label: string, hint?: string): number {
  const data = getData();
  // After the last one, whatever removals left gaps in the numbers.
  const mine = data.photo_slots.filter((s) => s.client_id === clientId);
  const id = allocId("photo_slots");
  data.photo_slots.push({
    id,
    client_id: clientId,
    label,
    order_index: Math.max(-1, ...mine.map((s) => s.order_index)) + 1,
    ...(hint?.trim() ? { hint: hint.trim() } : {}),
    added_at: new Date().toISOString(),
  });
  persist();
  return id;
}

/** An angle's name, and its instruction when one is given (empty takes it off). */
export function updatePhotoSlot(id: number, label: string, hint?: string) {
  const data = getData();
  const slot = data.photo_slots.find((s) => s.id === id);
  if (slot) {
    slot.label = label;
    if (hint !== undefined) {
      if (hint.trim()) slot.hint = hint.trim();
      else delete slot.hint;
    }
    persist();
  }
}

export function removePhotoSlot(id: number) {
  const data = getData();
  data.photo_slots = data.photo_slots.filter((s) => s.id !== id);
  data.photo_uploads = data.photo_uploads.filter((u) => u.slot_id !== id);
  persist();
}

export function listPhotoUploads(slotIds: number[]): PhotoUpload[] {
  const idSet = new Set(slotIds);
  return getData().photo_uploads.filter((u) => idSet.has(u.slot_id));
}

// Newest-first, uncapped by default — like the Tracker Overview and
// Measurements check-ins tables, there's no reason to hide history once
// there's more than a handful of periods. Each period now renders as its
// own collapsed row, so a long history costs almost no vertical space until
// the coach actually opens one.
export function listPhotoPeriods(slotIds: number[], limit = 500): string[] {
  const periods = [...new Set(listPhotoUploads(slotIds).map((u) => u.period))];
  return periods.sort((a, b) => (a < b ? 1 : -1)).slice(0, limit);
}

// 1-based position of each period in chronological order (oldest = 1), for
// labeling rows "Week 1", "Week 2", etc. regardless of which slice of
// history is currently being displayed.
export function photoPeriodIndex(slotIds: number[]): Record<string, number> {
  const periods = [...new Set(listPhotoUploads(slotIds).map((u) => u.period))].sort((a, b) =>
    a < b ? -1 : 1
  );
  const index: Record<string, number> = {};
  periods.forEach((p, i) => {
    index[p] = i + 1;
  });
  return index;
}

export type PhotoPeriodNote = {
  client_id: number;
  period: string;
  shape: string;
  strengths: string;
  improvements: string;
  next_steps: string;
  saved_at?: string | null;
};

export function getPhotoPeriodNote(clientId: number, period: string): PhotoPeriodNote {
  const existing = getData().photo_period_notes.find((n) => n.client_id === clientId && n.period === period);
  if (existing) return existing;
  return { client_id: clientId, period, shape: "", strengths: "", improvements: "", next_steps: "" };
}

export function savePhotoPeriodNote(note: PhotoPeriodNote) {
  const data = getData();
  const idx = data.photo_period_notes.findIndex(
    (n) => n.client_id === note.client_id && n.period === note.period
  );
  if (idx >= 0) data.photo_period_notes[idx] = note;
  else data.photo_period_notes.push(note);
  persist();
}

// The angles new sheets ask for. Paused ones stay in listPhotoSlots so the
// sheets they were already on still show them.
export function listActivePhotoSlots(clientId: number): PhotoSlot[] {
  return listPhotoSlots(clientId).filter((s) => !s.paused);
}

export function setPhotoSlotPaused(id: number, paused: boolean) {
  const data = getData();
  const slot = data.photo_slots.find((s) => s.id === id);
  if (!slot) return;
  slot.paused = paused;
  persist();
}

export function reorderPhotoSlots(clientId: number, orderedIds: number[]) {
  const data = getData();
  const mine = data.photo_slots.filter((s) => s.client_id === clientId);
  const rest = mine.filter((s) => !orderedIds.includes(s.id)).sort((a, b) => a.order_index - b.order_index);
  const sequence = [...orderedIds.map((id) => mine.find((s) => s.id === id)).filter((s): s is PhotoSlot => !!s), ...rest];
  sequence.forEach((s, i) => (s.order_index = i));
  persist();
}

// Writes the uploaded file under DATA_DIR/uploads and records it — this is
// the only place in the app that touches the filesystem outside db.ts, since
// it deals with actual image bytes rather than JSON data. Served back out by
// the app/uploads/[...path] route handler rather than Next's static /public
// serving, since DATA_DIR (a mounted volume in production) lives outside it.
// A demo video the coach uploaded from their own computer, for one
// prescription. Stored under DATA_DIR like the progress photos — /public
// is baked into the build, so anything written there vanishes on the next
// deploy — and served back through the /uploads route.
//
// Named by assignment id, so re-uploading replaces rather than accumulating
// dead files nothing points at.
export function saveDemoVideoUpload(
  clientId: number,
  assignmentId: number,
  buffer: Buffer,
  mimeType: string
): string {
  const ext = (mimeType.split("/")[1] || "mp4").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "mp4";
  const dir = path.join(DATA_DIR, "uploads", "demos", String(clientId));
  fs.mkdirSync(dir, { recursive: true });

  // Drop any previous upload for this assignment whatever its extension —
  // otherwise switching from .mov to .mp4 leaves the old file orphaned.
  for (const existing of fs.readdirSync(dir)) {
    if (existing.startsWith(`${assignmentId}.`)) trashFile(path.join(dir, existing));
  }

  const filename = `${assignmentId}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return `/uploads/demos/${clientId}/${filename}`;
}

/**
 * Files one angle's photo on a shape update: the period given (a closed one the caller checked, closedPhotoSheet), else
 * the open one or the one just finished. On a closed update (12 Nov, Alex) a new photo is marked late and a changed
 * one keeps its first send's time, the change stamped beside it. Back with the photo's path ("" with no update to file
 * it in) and the file it replaced when that had another name (another extension), for the caller to take off the bucket.
 */
export function savePhotoUpload(
  clientId: number,
  slotId: number,
  buffer: Buffer,
  mimeType: string,
  period: string | null = null,
  closed = false
): { path: string; gone: string | null } {
  // The open sheet, or the one just finished (a wrong photo swapped) until the next one opens.
  const sheet = period ?? photoSheetForClient(clientId, localDateStr());
  // Before the coach's first sheet date there is no sheet to file it in.
  if (!sheet || !/^\d{4}-\d{2}-\d{2}$/.test(sheet)) return { path: "", gone: null };
  const ext = (mimeType.split("/")[1] || "jpg").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "") || "jpg";
  const dir = path.join(DATA_DIR, "uploads", "progress", String(clientId), String(slotId));
  fs.mkdirSync(dir, { recursive: true });
  const filename = `${sheet}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  // ?v= (17 Oct): a replaced photo keeps its file name, and without it the phone kept showing the old one from its cache.
  const base = `/uploads/progress/${clientId}/${slotId}/${filename}`;
  const publicPath = `${base}?v=${Date.now()}`;

  const data = getData();
  const now = new Date().toISOString();
  const existing = data.photo_uploads.find((u) => u.slot_id === slotId && u.period === sheet);
  let gone: string | null = null;
  if (existing) {
    // Another extension leaves the old file under its own name: it goes, so nothing is left that nothing shows.
    if (existing.file_path.split("?")[0] !== base) {
      gone = existing.file_path;
      try {
        trashFile(path.join(DATA_DIR, gone.split("?")[0].replace(/^\//, "")));
      } catch {
        /* not on the disk */
      }
    }
    existing.file_path = publicPath;
    if (closed) existing.replaced_at = now;
    else existing.uploaded_at = now;
  } else {
    data.photo_uploads.push({
      id: allocId("photo_uploads"),
      slot_id: slotId,
      period: sheet,
      file_path: publicPath,
      uploaded_at: now,
      ...(closed ? { late_at: now } : {}),
    });
  }
  persist();
  return { path: publicPath, gone };
}

/** Takes one angle's photo off a shape update (17 Oct): the period given (a closed one the caller checked; 12 Nov), else
 *  the open one or the one just finished. Back with its file, to delete; null when there was none. */
export function removePhotoUpload(clientId: number, slotId: number, period: string | null = null): string | null {
  const sheet = period ?? photoSheetForClient(clientId, localDateStr());
  if (!sheet) return null;
  const data = getData();
  const i = data.photo_uploads.findIndex((u) => u.slot_id === slotId && u.period === sheet);
  if (i < 0) return null;
  const [gone] = data.photo_uploads.splice(i, 1);
  persist();
  try {
    trashFile(path.join(DATA_DIR, gone.file_path.split("?")[0].replace(/^\//, "")));
  } catch {
    /* not on the disk */
  }
  return gone.file_path;
}




// ---- Client Settings preferences ----

export type ClientPreferences = {
  client_id: number;
  coach_notes: boolean;
  checkin_reminders: boolean;
  weekly_digest: boolean;
  units: "metric" | "imperial";
  /** Settings · Notifications (19 Nov, Alex): a group's push switched off; a group missing is on (app/lib/notifPrefs.ts). */
  push_groups?: Partial<Record<import("./notifGroups").NotifGroup, boolean>>;
  /** Quiet hours, in the phone's own zone (`tz`, IANA): pushes held until they end. */
  quiet?: { on: boolean; from: string; to: string; tz: string };
};

const DEFAULT_CLIENT_PREFERENCES: Omit<ClientPreferences, "client_id"> = {
  coach_notes: true,
  checkin_reminders: true,
  weekly_digest: false,
  units: "metric",
};

export function getClientPreferences(clientId: number): ClientPreferences {
  const existing = getData().client_preferences.find((p) => p.client_id === clientId);
  return existing ?? { client_id: clientId, ...DEFAULT_CLIENT_PREFERENCES };
}

function upsertClientPreferences(clientId: number): ClientPreferences {
  const data = getData();
  let row = data.client_preferences.find((p) => p.client_id === clientId);
  if (!row) {
    row = { client_id: clientId, ...DEFAULT_CLIENT_PREFERENCES };
    data.client_preferences.push(row);
  }
  return row;
}

export function setClientPreference(
  clientId: number,
  key: "coach_notes" | "checkin_reminders" | "weekly_digest",
  value: boolean
) {
  const row = upsertClientPreferences(clientId);
  row[key] = value;
  persist();
}

// Not yet wired to any display — every kg/cm value in the app still shows
// the units it's stored in. Saved now so the preference survives once
// each display surface adds the actual conversion, same as how a coach's
// water_goal free text is a stated target before this app can track it.
export function setClientUnits(clientId: number, units: "metric" | "imperial") {
  const row = upsertClientPreferences(clientId);
  row.units = units;
  persist();
}

// ---- Start Page: the coach's "Startpagina" tab ----
// Member info, coaching info, and short/long-term goals. Nutrition goals and
// activity goals live here too, but nutrition figures are pulled live from
// the real Nutrition tab rather than duplicated as separate editable fields
// (the original spreadsheet had a broken cross-tab formula there — this
// avoids that class of bug entirely by computing from the same source).

export type ClientProfile = {
  client_id: number;
  birthdate: string | null;
  // Optional so the profile rows written before these existed still satisfy
  // the type — getData()'s schema patch back-fills missing tables, not
  // missing columns. Read them with ?? null.
  gender?: string | null;
  email?: string | null;
  phone?: string | null;
  /** The dial code for `phone` ("+31"); absent on phones typed before the split. */
  phone_code?: string | null;
  /** The street and number (older rows: the whole address as typed); the rest in parts (23 Oct, lib/address.ts). */
  address?: string | null;
  postcode?: string | null;
  city?: string | null;
  region?: string | null;
  country_code?: string | null;
  country?: string | null;
  height_cm: number | null;
  starting_weight_kg: number | null;
  coaching_start_date: string | null;
  current_week: string;
  goal_phase: string;
  goal_phase_start_date: string | null;
  goal_date: string | null;
  main_goal?: string | null;
  main_goal_saved_at?: string | null;
  check_in_day: string | null;
  monthly_check_in_day?: number | null;
  steps_goal: string;
  cardio_goal: string;
  training_goal: string;
  water_goal: string;
  workout_questions?: WorkoutQuestion[];
};

export const CHECK_IN_DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export function getClientProfile(clientId: number): ClientProfile {
  const existing = getData().client_profiles.find((p) => p.client_id === clientId);
  if (existing) return existing;
  return {
    client_id: clientId,
    birthdate: null,
    height_cm: null,
    starting_weight_kg: null,
    coaching_start_date: null,
    current_week: "",
    goal_phase: "",
    goal_phase_start_date: null,
    goal_date: null,
    check_in_day: null,
    steps_goal: "",
    cardio_goal: "",
    training_goal: "",
    water_goal: "",
  };
}

export function saveClientProfile(profile: ClientProfile) {
  const data = getData();
  const idx = data.client_profiles.findIndex((p) => p.client_id === profile.client_id);
  // The card form doesn't carry main_goal (it's set from the Plan tab), so a
  // card save keeps whatever is already stored.
  const main_goal =
    profile.main_goal !== undefined ? profile.main_goal : idx >= 0 ? (data.client_profiles[idx].main_goal ?? null) : null;
  const main_goal_saved_at =
    profile.main_goal_saved_at !== undefined
      ? profile.main_goal_saved_at
      : idx >= 0
      ? (data.client_profiles[idx].main_goal_saved_at ?? null)
      : null;
  // Nor the workout questions (set on Measurements): kept unless given.
  const workout_questions = profile.workout_questions !== undefined ? profile.workout_questions : idx >= 0 ? data.client_profiles[idx].workout_questions : undefined;
  // Nor the monthly check-in's day (also Measurements).
  const monthly_check_in_day = profile.monthly_check_in_day !== undefined ? profile.monthly_check_in_day : idx >= 0 ? data.client_profiles[idx].monthly_check_in_day : undefined;
  const next = { ...profile, main_goal, main_goal_saved_at, ...(workout_questions ? { workout_questions } : {}), ...(monthly_check_in_day != null ? { monthly_check_in_day } : {}) };
  if (idx >= 0) data.client_profiles[idx] = next;
  else data.client_profiles.push(next);
  persist();
  syncClientLoginEmail(profile.client_id);
}

/**
 * One email a client: the one on their card. Their login follows it, here
 * whenever the card is saved and whenever App access is read (logins made
 * before this could carry another address). A card address another
 * account already uses is left alone.
 */
export function syncClientLoginEmail(clientId: number): void {
  const data = getData();
  const email = (getClientProfile(clientId).email ?? "").trim().toLowerCase();
  const user = data.users.find((u) => u.role === "client" && u.client_id === clientId);
  if (!email || !user || user.email === email) return;
  if (data.users.some((u) => u.email === email)) return;
  user.email = email;
  persist();
}

/** The coach's headline goal for the client; empty clears it. */
export function setClientMainGoal(clientId: number, text: string) {
  const profile = getClientProfile(clientId);
  saveClientProfile({ ...profile, main_goal: text.trim() || null, main_goal_saved_at: new Date().toISOString() });
}

// Days between today and the profile's goal date — computed live rather than
// a manually-typed field, so it can't go stale.
export function getTimeToGoal(profile: ClientProfile): string | null {
  if (!profile.goal_date) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const goal = new Date(`${profile.goal_date}T00:00:00`);
  const days = Math.round((goal.getTime() - today.getTime()) / 86400000);
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} overdue`;
  if (days === 0) return "Today";
  const weeks = Math.floor(days / 7);
  const remDays = days % 7;
  if (weeks === 0) return `${days} day${days === 1 ? "" : "s"}`;
  return `${weeks} week${weeks === 1 ? "" : "s"}${remDays ? ` ${remDays}d` : ""}`;
}

// The client's most recent logged weight from Measurements, so "current
// weight" on the Start Page always matches what they've actually checked in.
export function getLatestWeight(ck: CheckInRows, clientId: number): number | null {
  // A 0 is no weigh-in (23 Oct), as bodyWeightKg reads it.
  const latest = getWeightSeriesAll(ck, clientId).filter((p) => p.value > 0).at(-1)?.value ?? null;
  // Round away float noise (e.g. 71.2 - 0.4 === 70.79999999999999) so the UI
  // never shows a raw binary-floating-point artifact.
  return latest != null ? Math.round(latest * 10) / 10 : null;
}

export type ClientGoal = {
  id: number;
  client_id: number;
  term: "short" | "long";
  text: string;
  done: boolean;
  order_index: number;
  created_at?: string;
  tracked_by?: GoalTracking | null;
  meeting_id?: number | null;
};

// One list of goals per client. The stored `term` field is a leftover of
// the short/long split the old Start Page drew; nothing reads it now.
export function listClientGoals(clientId: number): ClientGoal[] {
  return getData()
    .client_goals.filter((g) => g.client_id === clientId)
    .sort((a, b) => a.order_index - b.order_index);
}

export function setClientGoalDone(id: number, done: boolean) {
  const data = getData();
  const goal = data.client_goals.find((g) => g.id === id);
  if (goal) {
    goal.done = done;
    persist();
  }
}

export function removeClientGoal(id: number) {
  const data = getData();
  data.client_goals = data.client_goals.filter((g) => g.id !== id);
  persist();
}

// Live nutrition-goal figures, pulled straight from the real Nutrition plan
// rather than a separately-entered value.
export type NutritionGoalsSummary = {
  trainingKcal: number;
  restKcal: number;
  trainingProtein: number;
  trainingCarbs: number;
  trainingFats: number;
  restProtein: number;
  restCarbs: number;
  restFats: number;
};

export function macroKcal(protein: number | null, carbs: number | null, fats: number | null): number {
  return (protein ?? 0) * 4 + (carbs ?? 0) * 4 + (fats ?? 0) * 9;
}

// With a phase id the targets belong to that nutrition phase; without one
// they are the client-level plan.
export function setNutritionDayTargets(
  clientId: number,
  training: { protein: number | null; carbs: number | null; fats: number | null },
  rest: { protein: number | null; carbs: number | null; fats: number | null },
  phaseId: number | null = null
) {
  const phase = phaseId ? nutritionPhaseFor(clientId, phaseId) : null;
  if (phase) {
    // A phase saved for the first time starts as a copy of the client-level
    // plan, note included, so what the coach saw in the box is what sticks.
    phase.nutrition = { day_targets: { training, rest }, coach_notes: phase.nutrition?.coach_notes ?? getStoredNutritionPlan(clientId).coach_notes ?? "" };
    persist();
    return;
  }
  const plan = getStoredNutritionPlan(clientId);
  plan.day_targets = { training, rest };
  saveNutritionPlan(plan);
}

export function setNutritionWater(clientId: number, litres: number | null) {
  const plan = getStoredNutritionPlan(clientId);
  plan.water_l = litres;
  saveNutritionPlan(plan);
}

export type SupplementChanges = {
  added: { name: string; quantity: string; timing: string; notes: string }[];
  updated: { id: number; name: string; quantity: string; timing: string; notes: string }[];
  removedIds: number[];
  /** Existing ids in the order the coach dragged them into; new rows follow. */
  order?: number[];
};

/** Everything the coach queued on the supplements sheet, landed at once. */
export function applySupplementChanges(clientId: number, changes: SupplementChanges) {
  const plan = getStoredNutritionPlan(clientId);
  let rows = plan.supplement_rows ?? [];
  rows = rows.filter((r) => !changes.removedIds.includes(r.id));
  for (const u of changes.updated) {
    const row = rows.find((r) => r.id === u.id);
    if (row) Object.assign(row, { name: u.name.trim(), quantity: u.quantity.trim(), timing: u.timing.trim(), notes: u.notes.trim() });
  }
  for (const a of changes.added) {
    if (!a.name.trim()) continue;
    rows.push({ id: allocId("supplement_rows"), name: a.name.trim(), quantity: a.quantity.trim(), timing: a.timing.trim(), notes: a.notes.trim() });
  }
  if (changes.order) {
    const pos = new Map(changes.order.map((id, i) => [id, i]));
    rows = rows
      .map((r, i) => ({ r, key: pos.has(r.id) ? pos.get(r.id)! : changes.order!.length + i }))
      .sort((a, b) => a.key - b.key)
      .map((x) => x.r);
  }
  plan.supplement_rows = rows;
  saveNutritionPlan(plan);
}

export function addSupplementRow(clientId: number, name = "") {
  const plan = getStoredNutritionPlan(clientId);
  const rows = plan.supplement_rows ?? [];
  rows.push({ id: allocId("supplement_rows"), name: name.trim(), quantity: "", timing: "", notes: "" });
  plan.supplement_rows = rows;
  saveNutritionPlan(plan);
}

export function updateSupplementRow(
  clientId: number,
  rowId: number,
  field: "name" | "quantity" | "timing" | "notes",
  value: string
) {
  const plan = getStoredNutritionPlan(clientId);
  const row = (plan.supplement_rows ?? []).find((r) => r.id === rowId);
  if (!row) return;
  row[field] = value;
  saveNutritionPlan(plan);
}

export function removeSupplementRow(clientId: number, rowId: number) {
  const plan = getStoredNutritionPlan(clientId);
  plan.supplement_rows = (plan.supplement_rows ?? []).filter((r) => r.id !== rowId);
  saveNutritionPlan(plan);
}

export function getNutritionGoalsSummary(clientId: number): NutritionGoalsSummary {
  const plan = getNutritionPlan(clientId);
  const kcal = (m: MealMacros) => (m.protein ?? 0) * 4 + (m.carbs ?? 0) * 4 + (m.fats ?? 0) * 9;
  const sum = (meals: MealMacros[], field: keyof MealMacros) =>
    meals.reduce((s, m) => s + (m[field] ?? 0), 0);

  // Day-level targets win when the coach has set them. The six-meal arrays
  // are the older model and stay readable, so a plan built before this still
  // shows the right numbers on the client's Nutrition screen.
  const t = plan.day_targets;
  if (t) {
    return {
      trainingKcal: macroKcal(t.training.protein, t.training.carbs, t.training.fats),
      restKcal: macroKcal(t.rest.protein, t.rest.carbs, t.rest.fats),
      trainingProtein: t.training.protein ?? 0,
      trainingCarbs: t.training.carbs ?? 0,
      trainingFats: t.training.fats ?? 0,
      restProtein: t.rest.protein ?? 0,
      restCarbs: t.rest.carbs ?? 0,
      restFats: t.rest.fats ?? 0,
    };
  }

  return {
    trainingKcal: plan.training_day_meals.reduce((s, m) => s + kcal(m), 0),
    restKcal: plan.rest_day_meals.reduce((s, m) => s + kcal(m), 0),
    trainingProtein: sum(plan.training_day_meals, "protein"),
    trainingCarbs: sum(plan.training_day_meals, "carbs"),
    trainingFats: sum(plan.training_day_meals, "fats"),
    restProtein: sum(plan.rest_day_meals, "protein"),
    restCarbs: sum(plan.rest_day_meals, "carbs"),
    restFats: sum(plan.rest_day_meals, "fats"),
  };
}

// ---- Meetings: coach-scheduled check-in calls ----
// Each meeting has its own running notes log, added to over time rather than
// a single notes field, so a coach can jot something down before, during,
// and after the call without overwriting what was there.

export type Meeting = {
  id: number;
  // null for the coach's own calendar blocks (see addCalendarEventAction).
  client_id: number | null;
  date: string;
  time: string;
  /** The timezone date and time are in (IANA). Absent: the server's, Europe/Amsterdam. */
  tz?: string | null;
  duration_minutes: number;
  topic: string;
  status: "scheduled" | "completed" | "no-show" | "cancelled";
  link?: string | null;
  /** Coach-only. Never sent to the client. */
  prep_notes?: string | null;
  /** Coach-only, typed during the call. Never sent to the client. */
  meeting_notes?: string | null;
  /** The coach's recap of the call, written for the client. */
  summary?: string | null;
  /** Its one-line title, over the body on the client's Home. */
  summary_title?: string | null;
  /** The Calendar's colour: a preset id or a coach's own ("c12"). */
  category?: string | null;
  /** The whole day, no time. */
  all_day?: boolean;
  /** A repeating call: every meeting scheduled together shares the first one's id. */
  series_id?: number | null;
  /** What kind of call, for the client's Meetings screen (9 Oct); absent: a check-in. */
  meeting_type?: "checkin" | "review" | "other" | null;
  /** To focus on (23 Oct, Alex; lib/focus.ts): a call still to come, the next list as drafted (never sent). */
  focus_draft?: string[] | null;
  /** A completed call: the list it set, with the client's ticks as they stood when the next call replaced it. */
  focus_goals?: { text: string; done: boolean }[] | null;
};
export type MeetingNote = {
  id: number;
  meeting_id: number;
  text: string;
  created_at: string;
};

export const DEFAULT_MEETING_DURATION = 60;

// ---- Calls the client asks for (9 Oct) --------------------------------------

export type MeetingRequestView = { id: number; about: string; whenSuits: string | null; createdAt: string };

const requestView = (r: MeetingRequest): MeetingRequestView => ({ id: r.id, about: r.about, whenSuits: r.when_suits, createdAt: r.created_at });

/** The client's open request, if any: one at a time. */
export function openMeetingRequest(clientId: number): MeetingRequestView | null {
  const r = (getData().meeting_requests ?? []).filter((x) => x.client_id === clientId && x.status === "open").sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
  return r ? requestView(r) : null;
}

/** The client asks for a call. A second ask replaces an open one. */
export function requestMeeting(clientId: number, about: string, whenSuits: string | null): MeetingRequestView {
  const data = getData();
  data.meeting_requests ??= [];
  const now = new Date().toISOString();
  for (const r of data.meeting_requests) if (r.client_id === clientId && r.status === "open") (r.status = "withdrawn"), (r.settled_at = now);
  const row: MeetingRequest = { id: allocId("meeting_requests"), client_id: clientId, about: about.trim(), when_suits: whenSuits?.trim() || null, created_at: now, status: "open" };
  data.meeting_requests.push(row);
  persist();
  return requestView(row);
}

/** The request is done with: booked (with the call), dismissed by the coach, or withdrawn by the client. */
export function settleMeetingRequest(clientId: number, id: number, status: "booked" | "dismissed" | "withdrawn", meetingId: number | null = null) {
  const r = (getData().meeting_requests ?? []).find((x) => x.id === id && x.client_id === clientId);
  if (!r || r.status !== "open") return false;
  r.status = status;
  r.meeting_id = meetingId;
  r.settled_at = new Date().toISOString();
  persist();
  return true;
}

/** The coach booked a call: the client's open request, if any, is answered by it. */
export function settleOpenMeetingRequest(clientId: number, meetingId: number) {
  const r = openMeetingRequest(clientId);
  if (r) settleMeetingRequest(clientId, r.id, "booked", meetingId);
}

/** A client's calls: what their screens and the coach's screens for them show and count. A Calendar entry of another
 *  kind (a training session, or an older Personal one with a client on it) is the coach's Calendar alone (23 Oct, Alex). */
export function listMeetings(clientId: number): Meeting[] {
  return getData()
    .meetings.filter((m) => m.client_id === clientId && isClientCall(m.category))
    // On the coach's screens: in the timezone of whoever is looking (viewZone.ts).
    .map((m) => inViewZone({ ...m, duration_minutes: m.duration_minutes || DEFAULT_MEETING_DURATION }))
    .sort((a, b) => (a.date === b.date ? (a.time < b.time ? 1 : -1) : a.date < b.date ? 1 : -1));
}

/** How long a call that is over stays owed until it is marked completed (2 Nov, Alex: the rail said Meetings and
 *  nothing there said what): a week, then it is let go and sits in Past calls as Not completed. */
const CALL_DUE_MS = 7 * 86400000;
/** When a call ends: its time plus its length in its own zone; one with no time (or all day) at its day's end where the
 *  coach is looking from (an all-day entry is kept with no zone), else the server's. */
export function callEndsAt(m: Pick<Meeting, "date" | "time" | "tz" | "all_day" | "duration_minutes">): number {
  const time = m.all_day ? "" : (m.time ?? "").trim();
  const tz = (time ? m.tz : null) || (time ? null : viewZone()) || m.tz || SERVER_TZ;
  if (!time) {
    const [y, mo, d] = m.date.split("-").map(Number);
    const next = new Date(Date.UTC(y, mo - 1, d + 1)).toISOString().slice(0, 10);
    return zonedToUtc(next, "00:00", tz).getTime();
  }
  return zonedToUtc(m.date, time, tz).getTime() + (m.duration_minutes || DEFAULT_MEETING_DURATION) * 60000;
}
/** A call that is over and still waits to be marked completed, for a week after it ends (CALL_DUE_MS). */
export function callToComplete(m: Pick<Meeting, "status" | "date" | "time" | "tz" | "all_day" | "duration_minutes">, now = Date.now()): boolean {
  if (m.status !== "scheduled") return false;
  const end = callEndsAt(m);
  return Number.isFinite(end) && end <= now && now - end < CALL_DUE_MS;
}
/** A call that is over and was never marked: completed, missed or let go, it is no longer to come. */
export function callOver(m: Pick<Meeting, "status" | "date" | "time" | "tz" | "all_day" | "duration_minutes">, now = Date.now()): boolean {
  if (m.status !== "scheduled") return false;
  const end = callEndsAt(m);
  return Number.isFinite(end) && end <= now;
}

export function addMeeting(
  clientId: number | null,
  date: string,
  time: string,
  topic: string,
  durationMinutes: number = DEFAULT_MEETING_DURATION,
  link: string | null = null,
  /** The coach whose calendar a personal block (no client) goes on. */
  blockCoachId: number | null = null,
  /** The timezone date and time are in; null: the server's. */
  tz: string | null = null,
  meetingType: "checkin" | "review" | "other" | null = null
) {
  const data = getData();
  data.meetings.push({
    id: allocId("meetings"),
    client_id: clientId,
    coach_id: clientId == null ? blockCoachId : null,
    date,
    time,
    ...(tz ? { tz } : {}),
    ...(meetingType ? { meeting_type: meetingType } : {}),
    duration_minutes: durationMinutes || DEFAULT_MEETING_DURATION,
    topic,
    status: "scheduled",
    link: link || null,
    prep_notes: null,
  });
  persist();
}

/** A repeating call: count meetings, every repeatWeeks weeks from date, as one series. */
export function addMeetingSeries(clientId: number, date: string, repeatWeeks: number, count: number, time: string, topic: string, durationMinutes: number = DEFAULT_MEETING_DURATION, link: string | null = null, tz: string | null = null, meetingType: "checkin" | "review" | "other" | null = null) {
  const data = getData();
  let seriesId = 0;
  for (let i = 0; i < count; i++) {
    const id = allocId("meetings");
    if (i === 0) seriesId = id;
    data.meetings.push({
      id,
      client_id: clientId,
      coach_id: null,
      date: addDaysIso(date, i * repeatWeeks * 7),
      time,
      ...(tz ? { tz } : {}),
      duration_minutes: durationMinutes || DEFAULT_MEETING_DURATION,
      topic,
      status: "scheduled",
      link: link || null,
      prep_notes: null,
      series_id: seriesId,
      ...(meetingType ? { meeting_type: meetingType } : {}),
    });
  }
  persist();
}

/** The calls still to come after this one in its series. */
export function laterInSeries(id: number): number[] {
  const m = getData().meetings.find((x) => x.id === id);
  if (!m?.series_id) return [];
  return getData()
    .meetings.filter((x) => x.series_id === m.series_id && x.id !== id && x.client_id === m.client_id && isClientCall(x.category) && x.status === "scheduled" && (x.date > m.date || (x.date === m.date && x.time > m.time)))
    .map((x) => x.id);
}

/**
 * A call and the later ones of its series moved together (11 Nov, Alex: "the remaining calls are all going to be on
 * Fridays at 9 am"): in their order, the first on `date` and each after it `repeatWeeks` weeks on, all at the one time,
 * zone, length and kind. A topic or link changed on the call moved goes to the later calls that had its old one; one
 * given its own keeps it. Returns the ids moved, in order.
 */
export function moveMeetingSeriesFrom(
  id: number,
  move: { date: string; time: string; tz: string | null; durationMinutes: number; repeatWeeks: number; topic: string; link: string | null; meetingType: "checkin" | "review" | "other" | null }
): number[] {
  const data = getData();
  const first = data.meetings.find((x) => x.id === id);
  if (!first) return [];
  const oldTopic = first.topic;
  const oldLink = first.link ?? null;
  const later = laterInSeries(id).map((x) => data.meetings.find((m) => m.id === x)!);
  later.sort((a, b) => (a.date === b.date ? (a.time ?? "").localeCompare(b.time ?? "") : a.date.localeCompare(b.date)));
  const rows = [first, ...later];
  const weeks = [1, 2, 4].includes(move.repeatWeeks) ? move.repeatWeeks : 1;
  rows.forEach((m, i) => {
    m.date = addDaysIso(move.date, i * weeks * 7);
    m.time = move.time;
    if (move.tz) m.tz = move.tz;
    else delete m.tz;
    m.duration_minutes = move.durationMinutes || DEFAULT_MEETING_DURATION;
    if (i === 0 || (m.link ?? null) === oldLink) m.link = move.link || null;
    if (move.meetingType) Object.assign(m, { meeting_type: move.meetingType });
    if (i === 0 || m.topic === oldTopic) m.topic = move.topic;
  });
  persist();
  return rows.map((m) => m.id);
}

export function setMeetingStatus(id: number, status: Meeting["status"]) {
  const data = getData();
  const meeting = data.meetings.find((m) => m.id === id);
  if (meeting) {
    meeting.status = status;
    persist();
  }
}

export function removeMeeting(id: number) {
  const data = getData();
  data.meetings = data.meetings.filter((m) => m.id !== id);
  data.meeting_notes = data.meeting_notes.filter((n) => n.meeting_id !== id);
  // Goals set in the meeting stay; they just stop pointing at it.
  data.client_goals.forEach((g) => {
    if (g.meeting_id === id) g.meeting_id = null;
  });
  persist();
}

/** One entry as the Calendar's dialog writes it. note is the coach-only prep_notes. */
export type CalendarEntryInput = { date: string; time: string; /** The timezone the time was typed in; absent: the server's. */ tz?: string | null; durationMinutes: number; allDay: boolean; topic: string; clientId: number | null; category: string | null; note: string; /** The call's link (the phone's sheet); absent: left as it is, as the laptop's pop-up has none. */ link?: string | null };

const cleanEntry = (v: CalendarEntryInput) => {
  const allDay = !!v.allDay;
  return {
    date: String(v.date).slice(0, 10),
    time: allDay ? "" : /^\d{2}:\d{2}$/.test(String(v.time)) ? String(v.time) : "",
    tz: !allDay && v.tz && isTimezone(String(v.tz)) ? String(v.tz) : null,
    duration_minutes: allDay ? DEFAULT_MEETING_DURATION : Math.max(5, Math.min(24 * 60, Math.round(Number(v.durationMinutes) || DEFAULT_MEETING_DURATION))),
    all_day: allDay,
    topic: String(v.topic ?? "").trim().slice(0, 120),
    category: v.category ? String(v.category).slice(0, 24) : null,
    prep_notes: String(v.note ?? "").trim().slice(0, 2000) || null,
  };
};
const entryOk = (c: ReturnType<typeof cleanEntry>) => /^\d{4}-\d{2}-\d{2}$/.test(c.date) && (c.all_day || !!c.time);

/** The entry's client: none unless its category takes one (a Client call or Training; calendarKinds.ts). */
const entryClient = (v: CalendarEntryInput, c: ReturnType<typeof cleanEntry>) => (v.clientId == null || !takesClient(c.category) ? null : v.clientId);
/** The entry's link: only a call has one (the Meetings tab's Join); undefined when none was sent, so the laptop's pop-up leaves it be. */
const entryLink = (v: CalendarEntryInput, c: ReturnType<typeof cleanEntry>) => (v.link === undefined ? undefined : isClientCall(c.category) ? callLink(v.link) : null);

/** A new Calendar entry: a client's meeting, or the coach's own block when clientId is null. */
export function addCalendarEntry(coachId: number, v: CalendarEntryInput): number | null {
  const c = cleanEntry(v);
  if (!entryOk(c)) return null;
  const id = allocId("meetings");
  const clientId = entryClient(v, c);
  getData().meetings.push({ id, client_id: clientId, coach_id: clientId == null ? coachId : null, ...c, status: "scheduled", link: entryLink(v, c) ?? null });
  persist();
  return id;
}

export function getCalendarEntry(id: number): Meeting | null {
  return getData().meetings.find((m) => m.id === id) ?? null;
}

/** Changes an entry in place; the caller has checked the coach owns it and the client. */
export function updateCalendarEntry(coachId: number, id: number, v: CalendarEntryInput) {
  const row = getData().meetings.find((m) => m.id === id);
  const c = cleanEntry(v);
  if (!row || !entryOk(c)) return;
  const clientId = entryClient(v, c);
  Object.assign(row, c, { client_id: clientId, coach_id: clientId == null ? coachId : null });
  const link = entryLink(v, c);
  if (link !== undefined) row.link = link;
  persist();
}

/** Entries saved with a client before 23 Oct whose category takes none (a Personal block with Anna on it) become the
 *  coach's own, so removing that client no longer takes them along. Idempotent and cheap: rides on every request. */
export function detachStrayEntryClients() {
  let changed = false;
  for (const m of getData().meetings) {
    if (m.client_id == null || takesClient(m.category)) continue;
    m.coach_id = coachIdOfClient(m.client_id);
    m.client_id = null;
    changed = true;
  }
  if (changed) persist();
}

export function listMeetingNotes(meetingId: number): MeetingNote[] {
  return getData()
    .meeting_notes.filter((n) => n.meeting_id === meetingId)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

export function addMeetingNote(meetingId: number, text: string) {
  const data = getData();
  data.meeting_notes.push({
    id: allocId("meeting_notes"),
    meeting_id: meetingId,
    text,
    created_at: new Date().toISOString().replace("T", " ").slice(0, 16),
  });
  persist();
}

export function removeMeetingNote(id: number) {
  const data = getData();
  data.meeting_notes = data.meeting_notes.filter((n) => n.id !== id);
  persist();
}

// ---- Calendar: every client's meetings in one place, plus overlap checks ----
// The calendar never stores anything of its own — it's a read of the same
// `meetings` records the Meetings tab writes, joined with client names and
// checked against each other for double-bookings.

export type MeetingWithClient = Meeting & { clientName: string };

/** One coach's calendar: their clients' meetings and their own blocks. */
export function listAllMeetings(coachId: number): MeetingWithClient[] {
  const data = getData();
  const mine = coachClientIds(coachId);
  return data.meetings
    .filter((m) => (m.client_id != null ? mine.has(m.client_id) : m.coach_id === coachId))
    .map((m) => {
      // An entry whose category takes no client (one saved with one before 23 Oct) is drawn as the coach's own.
      const clientId = m.client_id != null && takesClient(m.category) ? m.client_id : null;
      const client = clientId == null ? null : data.clients.find((c) => c.id === clientId);
      return inViewZone({
        ...m,
        client_id: clientId,
        coach_id: clientId == null ? coachId : m.coach_id,
        duration_minutes: m.duration_minutes || DEFAULT_MEETING_DURATION,
        clientName: clientId == null ? "Just you" : client?.name ?? "Unknown client",
      });
    })
    .sort((a, b) => (a.date === b.date ? (a.time < b.time ? -1 : 1) : a.date < b.date ? -1 : 1));
}

// One day's entries for the calendar's day panel, in time order.
export function getCalendarDay(coachId: number, dateStr: string): MeetingWithClient[] {
  return listAllMeetings(coachId).filter((m) => m.date === dateStr && m.status !== "cancelled");
}

function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map((n) => Number(n) || 0);
  return h * 60 + m;
}

export type MeetingConflict = { a: MeetingWithClient; b: MeetingWithClient };

// Two scheduled meetings for two *different* clients conflict when their
// [time, time+duration) windows overlap on the same date. This is
// recomputed live off the real data every time it's read, so the coach
// always sees current conflicts — schedule, edit, or cancel a meeting and
// the warning appears or clears automatically, no separate notification
// state to keep in sync.
export function getMeetingConflicts(coachId: number): MeetingConflict[] {
  // The example client's calls never clash (25 Nov, Alex; lib/exampleClient.ts): nobody is double-booked by him.
  const example = new Set(getData().clients.filter((c) => c.example && c.coach_id === coachId).map((c) => c.id));
  const meetings = listAllMeetings(coachId).filter((m) => m.status === "scheduled" && m.time && !(m.client_id != null && example.has(m.client_id)));
  const conflicts: MeetingConflict[] = [];
  for (let i = 0; i < meetings.length; i++) {
    for (let j = i + 1; j < meetings.length; j++) {
      const a = meetings[i];
      const b = meetings[j];
      // Two entries for the same client are one conversation, not a clash;
      // two of the coach's own blocks can overlap without anyone double-booked.
      if (a.date !== b.date || (a.client_id != null && a.client_id === b.client_id) || (a.client_id == null && b.client_id == null)) continue;
      const aStart = timeToMinutes(a.time);
      const aEnd = aStart + a.duration_minutes;
      const bStart = timeToMinutes(b.time);
      const bEnd = bStart + b.duration_minutes;
      if (aStart < bEnd && bStart < aEnd) conflicts.push({ a, b });
    }
  }
  return conflicts;
}

export function getConflictsForClient(clientId: number): MeetingConflict[] {
  const coachId = coachIdOfClient(clientId);
  if (coachId == null) return [];
  return getMeetingConflicts(coachId).filter((c) => c.a.client_id === clientId || c.b.client_id === clientId);
}

export type CalendarDay = { date: string; meetings: MeetingWithClient[] };

// Groups every upcoming (and recently past, for context) meeting by date so
// the calendar can render a simple day-by-day agenda without a full month
// grid — this is a coaching schedule, not a general calendar app, so an
// agenda list reads better than a grid full of empty days.
export function getUpcomingCalendarDays(coachId: number, daysBack = 7, daysForward = 60): CalendarDay[] {
  const all = listAllMeetings(coachId).filter((m) => m.status !== "cancelled");
  const today = new Date();
  const start = new Date(today);
  start.setDate(start.getDate() - daysBack);
  const end = new Date(today);
  end.setDate(end.getDate() + daysForward);
  const startStr = localDateStr(start);
  const endStr = localDateStr(end);

  const byDate = new Map<string, MeetingWithClient[]>();
  all.forEach((m) => {
    if (m.date < startStr || m.date > endStr) return;
    if (!byDate.has(m.date)) byDate.set(m.date, []);
    byDate.get(m.date)!.push(m);
  });

  return Array.from(byDate.entries())
    .map(([date, meetings]) => ({
      date,
      meetings: meetings.sort((a, b) => (a.time < b.time ? -1 : 1)),
    }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

export type CalendarCell = { date: string; inMonth: boolean; isToday: boolean; meetings: MeetingWithClient[] };
export type CalendarMonth = {
  monthStr: string; // "YYYY-MM"
  label: string; // "August 2026"
  prevMonth: string;
  nextMonth: string;
  weeks: CalendarCell[][];
};

// Full month grid (Monday-start, matching the ISO-week convention the rest
// of the app already uses via weekStart()) — six rows of seven days so every
// month lays out the same height, with padding days from the neighboring
// months included (but dimmed) so the grid never has ragged edges.
export function getCalendarMonth(coachId: number, monthStr?: string): CalendarMonth {
  const now = new Date();
  const valid = monthStr && /^\d{4}-\d{2}$/.test(monthStr);
  const year = valid ? Number(monthStr!.slice(0, 4)) : now.getFullYear();
  const month = valid ? Number(monthStr!.slice(5, 7)) - 1 : now.getMonth();

  const first = new Date(year, month, 1);
  const label = first.toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  // Monday-start offset: getDay() is 0=Sun..6=Sat, we want 0=Mon..6=Sun.
  const firstWeekday = (first.getDay() + 6) % 7;
  const gridStart = new Date(year, month, 1 - firstWeekday);

  const todayStr = localDateStr(now);
  const meetingsByDate = new Map<string, MeetingWithClient[]>();
  listAllMeetings(coachId)
    .filter((m) => m.status !== "cancelled")
    .forEach((m) => {
      if (!meetingsByDate.has(m.date)) meetingsByDate.set(m.date, []);
      meetingsByDate.get(m.date)!.push(m);
    });

  const weeks: CalendarCell[][] = [];
  const cursor = new Date(gridStart);
  for (let w = 0; w < 6; w++) {
    const week: CalendarCell[] = [];
    for (let d = 0; d < 7; d++) {
      const dateStr = localDateStr(cursor);
      week.push({
        date: dateStr,
        inMonth: cursor.getMonth() === month,
        isToday: dateStr === todayStr,
        meetings: (meetingsByDate.get(dateStr) ?? []).sort((a, b) => (a.time < b.time ? -1 : 1)),
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }

  const prev = new Date(year, month - 1, 1);
  const next = new Date(year, month + 1, 1);
  const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

  return { monthStr: fmt(first), label, prevMonth: fmt(prev), nextMonth: fmt(next), weeks };
}

// ---- Start Page snapshot ----
// A one-glance pull from every other tab, so the Start Page works as a real
// dashboard rather than just a profile form. Each field is read straight
// from that tab's own data — nothing here is tracked separately, so it can
// never drift out of sync with the tab it summarizes.

export type ClientSnapshot = {
  training: { daysBuilt: number; published: boolean; totalSetsLogged: number; lastActive: string | null };
  nutrition: { trainingKcal: number; restKcal: number; maintenanceKcal: number | null };
  measurements: { currentWeight: number | null; weightChange: MeasurementChange | null };
  photos: { uploadedThisWeek: number; totalSlots: number };
  dailyTracker: { metricCount: number; lastLogged: string | null };
  weeklyTracker: { metricCount: number; lastLogged: string | null };
  meetings: { next: Meeting | null };
  invoices: { outstanding: number; openCount: number };
};

// ---- Chat: a plain message thread between one client and their coach ----

export type ChatMessage = {
  id: number;
  client_id: number;
  sender: "client" | "coach";
  text: string;
  media_path: string | null;
  /** A picture, a video, a voice message, or any other file. */
  media_type: ChatMediaType | null;
  /** The file's own name, kept for a "file" so the download reads right. */
  media_name?: string | null;
  /** A picture's or video's look before it loads (25 Oct, Alex: "as WhatsApp"): a tiny blurry preview as a data URI,
      and its width and height, so the bubble has its size and a picture at once. Made with its small copies. */
  media_thumb?: string | null;
  media_w?: number | null;
  media_h?: number | null;
  created_at: string;
  /** What in the client's app the message is about, when the coach linked it. */
  link?: MessageLink | null;
  /** One emoji from each side, on any message: a thumbs up on what the other wrote. */
  reactions?: { coach?: string; client?: string };
  /** Kept at the top of the chat by the coach. */
  pinned?: boolean;
  /** When the coach last reworded it. */
  edited_at?: string | null;
  /** The message this one answers (a WhatsApp-style reply): its id. */
  reply_to?: number | null;
};

export type ChatMediaType = "image" | "video" | "audio" | "file";
export type ChatMedia = { path: string; type: ChatMediaType; name?: string | null; thumb?: string | null; w?: number | null; h?: number | null };
export type MediaLook = { thumb: string | null; w: number | null; h: number | null };

/** The look of a chat file, onto every message that shows it (25 Oct). */
export async function setChatMediaLook(path: string, look: MediaLook) {
  let n = 0;
  for (const clientId of await setLook(path, look, "w.look")) {
    n++;
    chatChanged(clientId);
  }
  // A meal's picture too (10 Nov, Alex: as the chat's), on the day's photo and on any saved meal showing the same file
  // (the food diary's door: in memory the store's rows changed in place, saved below; with FOOD_STORE=pg its own write).
  n += await setFoodLook(path, look.thumb);
  if (n) persist();
}
/** A chat file some message shows with no look yet. */
export const chatMediaLacksLook = (path: string) => chatFileLacksLook(path, "media.lacksLook");

/** The reactions a message can take: a short row, the same on both sides. */
export const MESSAGE_REACTIONS = ["👍", "❤️", "💪", "🔥", "👏", "😂"] as const;

/**
 * The conversation with the coach as the client's Messages screen shows it,
 * oldest first with its day and time labels. The page draws it, and the
 * screen asks chatThreadAction for it again while it is open, so a new
 * message never needs the whole page drawn again.
 */
export type ChatThreadView = {
  id: number;
  /** The client's own message. */
  mine: boolean;
  text: string;
  media: { path: string; type: "image" | "video" | "audio" | "file"; name: string | null } | null;
  reactions: { coach: string | null; client: string | null };
  pinned: boolean;
  edited: boolean;
  seen: boolean;
  dateIso: string;
  dayLabel: string;
  timeLabel: string;
  link: LinkView | null;
  /** The message this one answers, quoted: fromMe, the client's own. */
  replyTo: { id: number; fromMe: boolean; text: string } | null;
};
/** Seen (27 Oct, Alex): whether the side that did not send a message has had the chat open since. */
export function chatSeenTest(clientId: number): (m: ChatMessage) => boolean {
  const c = getData().clients.find((x) => x.id === clientId);
  const coachAt = c?.chat_seen_by_coach_at ? stampMs(c.chat_seen_by_coach_at) : 0;
  const clientAt = c?.chat_seen_by_client_at ? stampMs(c.chat_seen_by_client_at) : 0;
  return (m) => stampMs(m.created_at) <= (m.sender === "client" ? coachAt : clientAt);
}

export function chatThreadViews(thread: ChatThread, food: FoodRows): ChatThreadView[] {
  const clientId = thread.clientId;
  const all = thread.inTextOrder(clientId);
  // Each reply's quote from this chat's own messages, looked up once (17 Nov).
  const byId = thread.byId(clientId);
  const seen = chatSeenTest(clientId);
  // A picture or video with no look yet gets one behind this read (25 Oct).
  const lacking = all.filter((m) => m.media_path && !m.media_thumb && (m.media_type === "image" || m.media_type === "video"));
  if (lacking.length) void import("./storage").then((s) => s.fillChatLooks(lacking.map((m) => ({ path: m.media_path!, type: m.media_type! })))).catch(() => {});
  return all
    .filter((m) => m.text.trim() || m.media_path)
    .map((m) => {
      const d = new Date(m.created_at);
      return {
        id: m.id,
        mine: m.sender === "client",
        text: m.text,
        media: m.media_path ? { path: m.media_path, type: m.media_type ?? ("image" as const), name: m.media_name ?? null, thumb: m.media_thumb ?? null, w: m.media_w ?? null, h: m.media_h ?? null } : null,
        reactions: { coach: m.reactions?.coach ?? null, client: m.reactions?.client ?? null },
        pinned: !!m.pinned,
        edited: !!m.edited_at,
        seen: seen(m),
        dateIso: m.created_at.slice(0, 10),
        dayLabel: dayWords(d, { weekday: "long", long: true }),
        timeLabel: clock(d),
        link: m.link ? describeMessageLink(food, clientId, m.link) : null,
        replyTo: (() => {
          const q = m.reply_to == null ? null : chatQuoteOf(byId.get(m.reply_to));
          return q ? { id: q.id, fromMe: q.sender === "client", text: q.text } : null;
        })(),
      };
    });
}

/**
 * What a reply quotes: who wrote the message it answers, and its words (or what was sent, for a picture or a voice
 * message). Null when it answers nothing, or the message has since been deleted. Of a message already found (17 Nov: a
 * thread looks its replies up once, not the whole store per reply).
 */
export function chatQuoteOf(m: ChatMessage | null | undefined): { id: number; sender: "client" | "coach"; text: string } | null {
  if (!m) return null;
  const words = m.text.trim() || (m.media_type === "image" ? "📷 Photo" : m.media_type === "video" ? "🎥 Video" : m.media_type === "audio" ? "🎤 Voice message" : m.media_path ? `📄 ${m.media_name ?? "File"}` : "");
  return { id: m.id, sender: m.sender, text: words.slice(0, 160) };
}

/**
 * A message into the chat. Through the door (app/lib/chat/rows.ts): the row is in memory before this yields, then the
 * notification, the save and the live stream, as always. `opts.path` names the caller for the shadow's counts; the
 * once key and meal guard are for the shadow to run the cut-over's statement with them (memory takes them as before).
 */
export async function sendChatMessage(
  clientId: number,
  sender: "client" | "coach",
  text: string,
  media?: ChatMedia,
  link?: MessageLink | null,
  /** The message it answers, one in this chat. */
  replyTo?: number | null,
  opts: { createdAt?: string; onceKey?: { key: string; at: number; result?: unknown } | null; mealGuard?: { date: string; meal: string } | null; path?: ChatWritePath; /** No buzz of its own: the review's reply, whose "replied to your video" buzzed already (19 Nov, Alex: two pushes for one reply). */ silent?: boolean } = {}
): Promise<boolean> {
  const row = await insertChatRow(
    { clientId, sender, text, media: media ? { path: media.path, type: media.type, name: media.name ?? null } : null, link, replyTo, createdAt: opts.createdAt, onceKey: opts.onceKey, mealGuard: opts.mealGuard },
    opts.path ?? "w.insert.send"
  );
  // With CHAT_STORE=pg, none: its once key was taken already, or the meal has its comment. Nothing was written.
  if (!row) return false;
  // The key as the insert committed it, into the store's list too, so its kv copy carries it and once.ts prunes it.
  if (CHAT_PG && opts.onceKey) noteTakenKey(opts.onceKey.key, opts.onceKey.at, opts.onceKey.result);
  persist();
  chatChanged(clientId);
  if (sender === "coach") {
    // The row is the message's unread mark (the Chat tab's dot, Home's count;
    // the bell leaves coach_note out), so it is written whatever the client
    // chose (21 Oct: with "Messages from your coach" off, a new message never
    // showed as unread). The setting decides the buzz on the lock screen.
    // The note carries the message's id in every mode (19 Nov, Alex: "it should change"), so an edit or a delete finds it
    // by that: a photo-only message's "sent you a photo" too, one logged late, and a past-stamped message's (the demo
    // client's). Notes from before keep the words-and-5-s match (notes/pick.ts chatNoteOf).
    logCoachActivity(clientId, text || `Your coach sent you ${mediaWords(media?.type ?? null)}`, { kind: "coach_note", push: !opts.silent && getClientPreferences(clientId).coach_notes, messageId: row.id });
  }
  return true;
}

/** One side's reaction on a message: set it, swap it, or take it off (null). Only a known emoji sticks. */
export async function setChatReaction(clientId: number, messageId: number, who: "client" | "coach", emoji: string | null) {
  if (emoji && !(MESSAGE_REACTIONS as readonly string[]).includes(emoji)) return;
  if (!(await setReaction(clientId, messageId, who, emoji, "w.react"))) return;
  persist();
  chatChanged(clientId);
}

/**
 * The notification a coach message was logged with: by the message's id whatever its words (every new note carries it
 * since 19 Nov, in every mode), else, for a note from before ids, in the same breath (5 s) with the same words. Through
 * the notes' door since quest 7 (notes/pick.ts chatNoteOf holds the rule); then the note reworded or removed by its id.
 */
async function chatNoteFollows(msg:{ id: number; client_id: number; text: string | null; created_at: string | null; unknown?: true }, path: "action.chatNote.edit" | "action.chatNote.delete" | "action.chatNote.mealEdit" | "action.chatNote.mealRemove", to: { reword: string } | "delete") {
  const note = await fetchChatNote(msg, path);
  if (!note) return;
  const op: NoteOp = to === "delete" ? { op: "delete", clientId: msg.client_id, id: note.id } : { op: "reword", clientId: msg.client_id, id: note.id, text: to.reword };
  // The caller persists, as it did.
  writeNote(op, { persist: false });
}

/**
 * Rewords a coach message, and the notification that carried it. Quietly: a
 * fixed typo is not news, so nothing new is sent; the client sees "edited".
 */
export async function editChatMessage(clientId: number, messageId: number, text: string) {
  const clean = text.trim();
  if (!clean) return;
  // Only the coach's own message (the door matches the sender), the chat first, then the notification it carried.
  const was = await editText(clientId, messageId, { sender: "coach", text: clean, editedAt: new Date().toISOString() }, "w.edit.coach");
  if (!was) return;
  await chatNoteFollows({ id: messageId, client_id: clientId, text: was.was_text, created_at: was.was_at, unknown: was.unknown }, "action.chatNote.edit", { reword: clean });
  persist();
  chatChanged(clientId);
}

/** Takes a coach message back: from the chat, the client's Home and their notifications. Returns its file to delete from the bucket, when nothing else shows it (chatFileLeft). */
export async function deleteChatMessage(clientId: number, messageId: number): Promise<string | null> {
  const gone = await deleteRow(clientId, messageId, { sender: "coach" }, "w.delete.coach");
  if (!gone) return null;
  await chatNoteFollows({ id: messageId, client_id: clientId, text: gone.text, created_at: gone.created_at, unknown: gone.unknown }, "action.chatNote.delete", "delete");
  persist();
  chatChanged(clientId);
  return chatFileLeft(gone.media_path);
}

/**
 * A deleted message's photo, video or file (21 Oct: it stayed at its address
 * after "Delete for both of you"): off the disk here, and its path back for
 * the caller to take out of the bucket. Null while another message or a form
 * review on an exercise still shows it.
 */
async function chatFileLeft(mediaPath: string | null): Promise<string | null> {
  if (!mediaPath) return null;
  // A check that fails keeps the file (Step 5: after the cut-over this asks Postgres, after the delete committed).
  try {
    if (await chatShowsFile(mediaPath, "media.deleteCheck")) return null;
  } catch {
    return null;
  }
  const data = getData();
  if (data.video_requests.some((r) => r.file_path === mediaPath || r.reply_file_path === mediaPath)) return null;
  const clean = mediaPath.split("?")[0];
  if (!clean.startsWith("/uploads/")) return null;
  trashFile(path.join(DATA_DIR, clean.replace(/^\//, "")));
  return mediaPath;
}

/** The client rewords one of their own messages (never the coach's). */
export async function editClientChatMessage(clientId: number, messageId: number, text: string) {
  const clean = text.trim();
  if (!clean) return;
  if (!(await editText(clientId, messageId, { sender: "client", text: clean, editedAt: new Date().toISOString() }, "w.edit.client"))) return;
  persist();
  chatChanged(clientId);
}

/** The client takes back one of their own messages (never the coach's). Returns its file to delete, as deleteChatMessage. */
export async function deleteClientChatMessage(clientId: number, messageId: number): Promise<string | null> {
  const gone = await deleteRow(clientId, messageId, { sender: "client" }, "w.delete.client");
  if (!gone) return null;
  persist();
  chatChanged(clientId);
  return chatFileLeft(gone.media_path);
}

/** Points a sent message (the coach's own) at one thing in the client's app, or takes the link off (null). */
export async function setChatMessageLink(clientId: number, messageId: number, link: MessageLink | null) {
  if (!(await setLink(clientId, messageId, link, "w.link"))) return;
  persist();
  chatChanged(clientId);
}

/** Keeps a message (either side's) at the top of the chat, or lets it go. */
export async function setChatMessagePinned(clientId: number, messageId: number, pinned: boolean) {
  if (!(await setPinned(clientId, messageId, pinned, "w.pin"))) return;
  persist();
  chatChanged(clientId);
}

// ---- Events on the plan ------------------------------------------------------
// What happens in the client's life that the plan has to live with, on the
// Plan tab's week grid beside the phases. See ClientEvent in db.ts.

const EVENT_COLORS = ["blue", "orange", "purple", "navy", "green", "amber", "rose", "teal"] as const;
/** The four categories every coach starts with; their own come from event_categories. */
export const EVENT_PRESETS: { id: string; label: string; color: string }[] = [
  { id: "trip", label: "Trip", color: "blue" },
  { id: "health", label: "Health", color: "orange" },
  { id: "family", label: "Family", color: "purple" },
  { id: "work", label: "Work", color: "navy" },
  // The client's sheet has these two as well (9 Oct); Family stays the coach's and reads as Other to the client.
  { id: "supplement", label: "Supplement", color: "green" },
  { id: "training", label: "Training", color: "navy" },
  { id: "sports", label: "Sports", color: "rose" },
];

export function listClientEvents(clientId: number): ClientEvent[] {
  const today = localDateStr();
  return getData()
    .client_events.filter((e) => e.client_id === clientId)
    // A repeating event with no end keeps a year ahead of today (19 Oct).
    .map((e) => (e.repeat && !e.repeat.until && e.end_date < openEnd(e.start_date, today) ? { ...e, end_date: openEnd(e.start_date, today) } : e))
    .sort((a, b) => (a.start_date < b.start_date ? -1 : a.start_date > b.start_date ? 1 : a.id - b.id));
}

type EventFields = { kind?: string | null; title: string; start: string; end?: string | null; note?: string | null; meetingId?: number | null; repeat?: EventRepeat | null };
const cleanEvent = (v: EventFields) => {
  const start = String(v.start).slice(0, 10);
  // Repeating (19 Oct): it runs to its until, or with no end a year out.
  const repeat = cleanRepeat(v.repeat);
  const until = repeat?.until && repeat.until < start ? start : repeat?.until ?? null;
  const endRaw = repeat ? until ?? openEnd(start, localDateStr()) : String(v.end ?? start).slice(0, 10);
  return { kind: v.kind?.trim() || null, title: v.title.trim().slice(0, 80), start, end: endRaw < start ? start : endRaw, note: (v.note ?? "").trim().slice(0, 500), repeat: repeat ? { ...repeat, until } : null };
};

export function addClientEvent(clientId: number, v: EventFields, by: "client" | null = null): ClientEvent | null {
  const c = cleanEvent(v);
  if (!c.title || !/^\d{4}-\d{2}-\d{2}$/.test(c.start)) return null;
  const data = getData();
  const row: ClientEvent = { id: allocId("client_events"), client_id: clientId, kind: c.kind, title: c.title, start_date: c.start, end_date: c.end, note: c.note, created_at: new Date().toISOString(), ...(by ? { added_by: by } : {}), ...(v.meetingId ? { meeting_id: v.meetingId } : {}), ...(c.repeat ? { repeat: c.repeat } : {}) };
  data.client_events.push(row);
  persist();
  return row;
}

export function updateClientEvent(clientId: number, eventId: number, v: EventFields) {
  const row = getData().client_events.find((e) => e.id === eventId && e.client_id === clientId);
  // A change that doesn't speak of repeating (a drag on the Plan tab) keeps the event's own.
  const c = cleanEvent("repeat" in v ? v : { ...v, repeat: row?.repeat ?? null });
  if (!row || !c.title || !/^\d{4}-\d{2}-\d{2}$/.test(c.start)) return;
  row.kind = c.kind;
  row.title = c.title;
  row.start_date = c.start;
  row.end_date = c.end;
  row.note = c.note;
  if (c.repeat) row.repeat = c.repeat;
  else delete row.repeat;
  persist();
}

/** Whether the client added this event themselves: only those they can change or remove. */
export function clientOwnsEvent(clientId: number, eventId: number): boolean {
  return getData().client_events.some((e) => e.id === eventId && e.client_id === clientId && e.added_by === "client");
}

export function deleteClientEvent(clientId: number, eventId: number) {
  const data = getData();
  const before = data.client_events.length;
  data.client_events = data.client_events.filter((e) => !(e.id === eventId && e.client_id === clientId));
  if (data.client_events.length !== before) persist();
}

/** The coach's categories: the built-in four, then their own, oldest first. */
export function listEventCategories(coachId: number): { id: string; label: string; color: string; custom: boolean }[] {
  const own = getData()
    .event_categories.filter((c) => c.coach_id === coachId && !c.scope)
    .sort((a, b) => a.id - b.id)
    .map((c) => ({ id: `c${c.id}`, label: c.label, color: c.color, custom: true }));
  return [...EVENT_PRESETS.map((p) => ({ ...p, custom: false })), ...own];
}

/** The Calendar's six to start with (Other is grey); the coach's own are event_categories rows with scope "calendar". */
export const CALENDAR_PRESETS: { id: string; label: string; color: string }[] = [
  { id: "call", label: "Client call", color: "blue" },
  { id: "training", label: "Training", color: "purple" },
  { id: "admin", label: "Admin", color: "amber" },
  { id: "personal", label: "Personal", color: "rose" },
  { id: "content", label: "Content", color: "orange" },
  { id: "other", label: "Other", color: "grey" },
];

export function listCalendarCategories(coachId: number): { id: string; label: string; color: string; custom: boolean }[] {
  const own = getData()
    .event_categories.filter((c) => c.coach_id === coachId && c.scope === "calendar")
    .sort((a, b) => a.id - b.id)
    .map((c) => ({ id: `c${c.id}`, label: c.label, color: c.color, custom: true }));
  return [...CALENDAR_PRESETS.map((p) => ({ ...p, custom: false })), ...own];
}

const eventColor = (color: string) => ((EVENT_COLORS as readonly string[]).includes(color) ? color : "blue");

export function addEventCategory(coachId: number, label: string, color: string, scope: "calendar" | null = null): EventCategory | null {
  const clean = label.trim().slice(0, 24);
  if (!clean) return null;
  const data = getData();
  const row: EventCategory = { id: allocId("event_categories"), coach_id: coachId, label: clean, color: eventColor(color), created_at: new Date().toISOString(), ...(scope ? { scope } : {}) };
  data.event_categories.push(row);
  persist();
  return row;
}

export function updateEventCategory(coachId: number, id: number, label: string, color: string) {
  const row = getData().event_categories.find((c) => c.id === id && c.coach_id === coachId);
  const clean = label.trim().slice(0, 24);
  if (!row || !clean) return;
  row.label = clean;
  row.color = eventColor(color);
  persist();
}

/** Removes a category of the coach's; its events keep their words and lose the colour. */
export function deleteEventCategory(coachId: number, id: number) {
  const data = getData();
  const row = data.event_categories.find((c) => c.id === id && c.coach_id === coachId);
  if (!row) return;
  data.event_categories = data.event_categories.filter((c) => c !== row);
  const key = `c${id}`;
  for (const e of data.client_events) if (e.kind === key) e.kind = null;
  // A Calendar entry goes grey as Other, not to none: none reads as a client call (calendarKinds.ts).
  for (const m of data.meetings) if (m.category === key) m.category = "other";
  persist();
}

// ---- "Today" due items: was the Check-ins tab, folded into Home. Shared by
// HomeHub's due list and applyDueClientReminders() (the notification feed's
// reminder entries), so the two never drift apart on what counts as due. ----

const PHOTO_PERIOD_UNIT: Record<PhotoCadence, string> = {
  weekly: "Week",
  biweekly: "Check-in",
  monthly: "Month",
  sixweekly: "Block",
};

export type DueItem = { id: string; label: string; detail: string; targetTab: string };


// The weekday the coach and client agreed on for the weekly check-in, read
// from the profile's free-text check_in_day ("Sunday", "sun", …). null when
// unset or unrecognised, which means "open from Monday" — the behaviour
// before the day was honoured. Monday = 0 … Sunday = 6 to match weekStart.
export function weeklyCheckInWeekday(clientId: number): number | null {
  const raw = phaseCheckInDays(clientId, runningLifestylePhaseId(clientId)).weekly?.trim().toLowerCase();
  if (!raw) return null;
  const idx = DAY_NAMES_FULL.findIndex((d) => d.toLowerCase().startsWith(raw.slice(0, 3)));
  return idx >= 0 ? idx : null;
}

// Whether the weekly check-in window is open today: on or after the agreed
// day within the current Mon–Sun week. Storage is unchanged (weekly entries
// are still keyed by the week's Monday), so only WHEN the reminder appears
// moves — a Sunday check-in shows up on Sunday, not all week.
export function weeklyCheckInOpen(clientId: number, dateStr = localDateStr()): boolean {
  const weekday = weeklyCheckInWeekday(clientId);
  if (weekday == null) return true;
  const jsDay = new Date(`${dateStr}T00:00:00`).getDay(); // 0 = Sunday
  const monBased = (jsDay + 6) % 7;
  return monBased >= weekday;
}

/** The 1st of the month containing this date: a monthly entry's period. */
export function monthStart(dateStr: string): string {
  return `${dateStr.slice(0, 7)}-01`;
}

// A lifestyle phase's check-in days: its own, or, for a phase from before
// they were (and with no phase at all), the client's profile days. phaseId
// null: no phase, the profile's.
export function phaseCheckInDays(clientId: number, phaseId: number | null): { weekly: string | null; monthly: number | null } {
  const phase = phaseId == null ? null : getData().client_phases.find((p) => p.id === phaseId && p.client_id === clientId) ?? null;
  const profile = getClientProfile(clientId);
  const weekly = phase && phase.check_in_day !== undefined ? phase.check_in_day : profile.check_in_day;
  const monthly = phase && phase.monthly_check_in_day !== undefined ? phase.monthly_check_in_day : profile.monthly_check_in_day;
  return { weekly: weekly?.trim() || null, monthly: typeof monthly === "number" && monthly >= 1 && monthly <= 28 ? monthly : null };
}

/** Sets a lifestyle phase's own check-in days; with no phase, the client's profile. */
export function setPhaseCheckInDays(clientId: number, phaseId: number | null, patch: { weekly?: string | null; monthly?: number | null }) {
  const phase = phaseId == null ? null : getData().client_phases.find((p) => p.id === phaseId && p.client_id === clientId && p.track === "lifestyle") ?? null;
  if (phase) {
    if (patch.weekly !== undefined) phase.check_in_day = patch.weekly;
    if (patch.monthly !== undefined) phase.monthly_check_in_day = patch.monthly;
    persist();
    return;
  }
  if (phaseId != null) return;
  const profile = getClientProfile(clientId);
  saveClientProfile({ ...profile, ...(patch.weekly !== undefined ? { check_in_day: patch.weekly } : {}), ...(patch.monthly !== undefined ? { monthly_check_in_day: patch.monthly } : {}) });
}

/** Whether a phase is the one the client is in now (or there are no phases): a change to it reaches them today. */
export function isRunningLifestylePhase(clientId: number, phaseId: number | null): boolean {
  return phaseId == null || runningLifestylePhaseId(clientId) === phaseId;
}

// The day of the month the monthly check-in opens (1 to 28), picked on the
// coach's Measurements tab (1 Oct), the running phase's. null: no monthly
// check-in now, so monthly metrics from before (the old measurements sheet)
// stay off their app until the coach sets one up.
// No monthly check-ins any more (26 Nov, Alex: "take monthly out"): always null, so no client is asked a monthly
// metric, sees a monthly group, is reminded of one or has one filled from their phone; what was logged stays stored.
// The day the coach once picked stays on the phase, unused.
export function monthlyCheckInDay(clientId: number): number | null {
  void clientId;
  return null;
}

/** Open from its day to the end of the month, like the weekly one within its week. */
export function monthlyCheckInOpen(clientId: number, dateStr = localDateStr()): boolean {
  const day = monthlyCheckInDay(clientId);
  return day != null && Number(dateStr.slice(8, 10)) >= day;
}

// Whether the week's (or month's) lines belong on TODAY's check-in (17 Oct,
// Alex): on the agreed day, and after it only while still owed. Once all are
// filled they stop riding along every day after, which also stops the ring
// starting each day with that chunk already full. Filled today, they stay
// for the rest of today so what was just saved can be seen and edited.
function periodAskedToday(ck: CheckInRows, section: CheckInSection | undefined, period: string, isTheDay: boolean, dateStr: string): boolean {
  if (isTheDay || !section?.metrics.length) return true;
  if (section.metrics.some((m) => m.value === "")) return true;
  return getMetricEntries(ck, section.metrics.map((m) => Number(m.id))).some((e) => e.period === period && e.logged_at?.slice(0, 10) === dateStr);
}

export function weeklyCheckInAskedToday(ck: CheckInRows, clientId: number, sections: CheckInSection[], dateStr = localDateStr()): boolean {
  if (!weeklyCheckInOpen(clientId, dateStr)) return false;
  const monBased = (new Date(`${dateStr}T00:00:00`).getDay() + 6) % 7;
  return periodAskedToday(ck, sections.find((s) => s.id === "weekly"), weekStart(dateStr), monBased === (weeklyCheckInWeekday(clientId) ?? 0), dateStr);
}

export function monthlyCheckInAskedToday(ck: CheckInRows, clientId: number, sections: CheckInSection[], dateStr = localDateStr()): boolean {
  if (!monthlyCheckInOpen(clientId, dateStr)) return false;
  return periodAskedToday(ck, sections.find((s) => s.id === "monthly"), monthStart(dateStr), Number(dateStr.slice(8, 10)) === monthlyCheckInDay(clientId), dateStr);
}

/** The monthly metrics the client is asked for: none until the coach has picked the day. */
export function listMonthlyMetricsAsked(clientId: number): MetricDefinition[] {
  return monthlyCheckInDay(clientId) == null ? [] : listMetricDefinitions(clientId, "monthly").filter(deployedToClient);
}

/** The metrics a client is asked for on one rhythm. */
function metricsAsked(clientId: number, cadence: MetricCadence): MetricDefinition[] {
  return cadence === "monthly" ? listMonthlyMetricsAsked(clientId) : listMetricDefinitions(clientId, cadence).filter(deployedToClient);
}

/** The Measure form's fields the client is asked for (23 Oct, Alex): while a Weight metric is asked on any rhythm, the
    old Weight box is not. Its readings stay and are read everywhere (bodyWeightReadings); the coach's screens keep it.
    Every client-facing path reads the Measure form, and what is due on it, through here. */
export function measureFieldsAskedOf(clientId: number): MeasurementFieldDef[] {
  const fields = listMeasurementFields(clientId).filter(deployedToClient);
  const weightAsked = (["daily", "weekly", "monthly"] as const).some((c) => metricsAsked(clientId, c).some((m) => WEIGHT_NAME.test(m.name.trim())));
  return weightAsked ? fields.filter((f) => !WEIGHT_NAME.test(f.name.trim())) : fields;
}

// ---- Weight goals (2 Nov, Alex: a weight by a date, set by the coach or the client; the rule is lib/weightGoal.ts).
const goalRows = (): WeightGoal[] => {
  const d = getData();
  if (!d.weight_goals) d.weight_goals = [];
  return d.weight_goals;
};

export function listWeightGoals(clientId: number): WeightGoal[] {
  return goalRows()
    .filter((g) => g.client_id === clientId)
    .sort((a, b) => (a.by_date < b.by_date ? -1 : a.by_date > b.by_date ? 1 : a.id - b.id));
}

/** The unit the client is asked their weight in: the Weight metric they are asked, else the old Weight field's, else the
    newest Weight metric's, else kg: as their check-in's Weight chart reads it (getCheckInHistory), so a goal reads one
    unit everywhere. */
export function askedWeightUnit(clientId: number): "kg" | "lbs" {
  for (const c of ["daily", "weekly", "monthly"] as const) {
    const m = metricsAsked(clientId, c).find((d) => WEIGHT_NAME.test(d.name.trim()));
    if (m) return LB_UNIT.test((m.unit ?? "").trim()) ? "lbs" : "kg";
  }
  const f = listMeasurementFields(clientId).find((x) => WEIGHT_NAME.test(x.name.trim()));
  if (f) return LB_UNIT.test((f.unit ?? "").trim()) ? "lbs" : "kg";
  const newest = listAllMetrics(clientId)
    .filter((m) => WEIGHT_NAME.test(m.name.trim()))
    .sort((a, b) => b.id - a.id)[0];
  return newest && LB_UNIT.test((newest.unit ?? "").trim()) ? "lbs" : "kg";
}

/** Every goal of the client, read against every weigh-in they logged. */
export function getWeightGoalViews(ck: CheckInRows, clientId: number, today: string = localDateStr()): WeightGoalView[] {
  return weightGoalViews(listWeightGoals(clientId), bodyWeightReadings(ck, clientId).filter((r) => r.kg > 0).map((r) => ({ date: r.date, kg: r.kg })), today);
}

/** Where a new goal starts (3 Nov, Alex: "from now and the current weight… this line is straight… always stay where it
    is"): the client's latest weigh-in, else the starting weight on their card; null with none. Stored on the goal, so
    the line never moves while it runs. */
export function goalStartKg(ck: CheckInRows, clientId: number): number | null {
  const last = bodyWeightReadings(ck, clientId).filter((r) => r.kg > 0).at(-1);
  if (last) return Math.round(last.kg * 100) / 100;
  const s = getData().client_profiles.find((p) => p.client_id === clientId)?.starting_weight_kg;
  return typeof s === "number" && s > 0 ? s : null;
}

export type WeightGoalFields = { targetKg: number; unit: "kg" | "lbs"; byDate: string; note?: string | null };
/** Why a goal could not be saved, said by the screen. `running`: one goal at a time (2 Nov, Alex). */
export type WeightGoalRefusal = "no-weight" | "too-soon" | "taken" | "invalid" | "running";

/** Adds a goal, or changes one. One at a time (2 Nov, Alex: "once there is a goal take out the option of adding another
    one, but give the option of editing"): a new one only once the last is reached or missed. It starts where the client
    is now (their latest weigh-in, today); its start never moves after, an edit changing only the goal and its date. */
export function saveWeightGoal(ck: CheckInRows, clientId: number, v: WeightGoalFields, by: { who: "coach" | "client"; userId: number | null }, goalId?: number): WeightGoal | WeightGoalRefusal {
  const target = Number(v.targetKg);
  const byDate = String(v.byDate ?? "").slice(0, 10);
  const unit = v.unit === "lbs" ? "lbs" : "kg";
  if (!Number.isFinite(target) || target < 20 || target > 400 || !DAY_ISO.test(byDate)) return "invalid";
  const today = localDateStr();
  const mine = listWeightGoals(clientId);
  if (mine.some((g) => g.by_date === byDate && g.id !== goalId)) return "taken";
  const note = (v.note ?? "").trim().slice(0, 500);
  const now = new Date().toISOString();
  if (goalId != null) {
    const row = goalRows().find((g) => g.id === goalId && g.client_id === clientId);
    if (!row) return "invalid";
    if (daysBetween(row.start_date, byDate) < 7) return "too-soon";
    Object.assign(row, { target_kg: target, unit, by_date: byDate, note, updated_at: now });
    persist();
    return row;
  }
  if (getWeightGoalViews(ck, clientId, today).some((g) => !g.settled)) return "running";
  const startKg = goalStartKg(ck, clientId);
  const startDate = today;
  if (startKg == null) return "no-weight";
  if (daysBetween(startDate, byDate) < 7) return "too-soon";
  const row: WeightGoal = { id: allocId("weight_goals"), client_id: clientId, target_kg: target, unit, by_date: byDate, start_kg: startKg, start_date: startDate, added_by: by.who, added_by_id: by.userId, note, created_at: now, updated_at: now };
  goalRows().push(row);
  persist();
  return row;
}

export function removeWeightGoal(clientId: number, goalId: number): WeightGoal | null {
  const d = getData();
  const row = goalRows().find((g) => g.id === goalId && g.client_id === clientId) ?? null;
  if (!row) return null;
  d.weight_goals = goalRows().filter((g) => g !== row);
  persist();
  return row;
}

/** Something on the Measure form is in for the day: a reading of a field the client is asked for. */
function measuredOn(fields: MeasurementFieldDef[], date: string): boolean {
  return getMeasurementValues(fields.map((f) => f.id)).some((v) => v.date === date);
}

/** The metrics getDueItems reads the newest period of, each rhythm's (the minute job fetches these alone, quest 9). */
function dueCheckInDefs(clientId: number) {
  return {
    dailyDefs: listMetricDefinitions(clientId, "daily").filter(deployedToClient),
    weeklyDefs: listMetricDefinitions(clientId, "weekly").filter(deployedToClient),
    monthlyDefs: listMonthlyMetricsAsked(clientId),
  };
}
/** Their ids, for fetchDueCheckIns. */
export function dueCheckInDefIds(clientId: number): number[] {
  const { dailyDefs, weeklyDefs, monthlyDefs } = dueCheckInDefs(clientId);
  return [...dailyDefs, ...weeklyDefs, ...monthlyDefs].map((d) => d.id);
}

export function getDueItems(ck: CheckInRows, clientId: number): DueItem[] {
  const today = localDateStr();
  const currentWeekStart = weekStart(today);

  const { dailyDefs, weeklyDefs, monthlyDefs } = dueCheckInDefs(clientId);
  const dailyLoggedToday = listMetricPeriods(ck, dailyDefs.map((d) => d.id), 1)[0] === today;
  const weeklyLoggedThisWeek = listMetricPeriods(ck, weeklyDefs.map((d) => d.id), 1)[0] === currentWeekStart;
  const monthlyLoggedThisMonth = listMetricPeriods(ck, monthlyDefs.map((d) => d.id), 1)[0] === monthStart(today);

  const measurementFields = measureFieldsAskedOf(clientId);
  const measurementLoggedToday = measuredOn(measurementFields, today);

  const photoSlots = listActivePhotoSlots(clientId);
  const cadence = getPhotoCadence(clientId);
  const currentPeriod = photoSheetFor(clientId, today);
  const photoUploads = listPhotoUploads(photoSlots.map((s) => s.id));
  const uploadedThisPeriod = photoUploads.filter((u) => u.period === currentPeriod).length;

  const items: DueItem[] = [];
  if (dailyDefs.length > 0 && !dailyLoggedToday) {
    items.push({
      id: "daily",
      label: "Daily check-in",
      detail: `${dailyDefs.length} metric${dailyDefs.length === 1 ? "" : "s"} to log for today`,
      targetTab: "daily",
    });
  }
  if (weeklyDefs.length > 0 && !weeklyLoggedThisWeek && weeklyCheckInOpen(clientId, today)) {
    items.push({
      id: "weekly",
      label: "Weekly check-in",
      detail: `${weeklyDefs.length} metric${weeklyDefs.length === 1 ? "" : "s"} to log for this week`,
      targetTab: "weekly",
    });
  }
  if (monthlyDefs.length > 0 && !monthlyLoggedThisMonth && monthlyCheckInOpen(clientId, today)) {
    items.push({
      id: "monthly",
      label: "Monthly check-in",
      detail: `${monthlyDefs.length} metric${monthlyDefs.length === 1 ? "" : "s"} to log for this month`,
      targetTab: "monthly",
    });
  }
  if (measurementFields.length > 0 && !measurementLoggedToday) {
    items.push({
      id: "measurements",
      label: "Check-in measurements",
      detail: `Log ${measurementFields.map((f) => f.name).join(", ")}`,
      targetTab: "measurements",
    });
  }
  if (currentPeriod && photoSlots.length > 0 && uploadedThisPeriod < photoSlots.length) {
    items.push({
      id: "photos",
      label: "Shape update",
      detail: `${uploadedThisPeriod}/${photoSlots.length} uploaded for this ${PHOTO_PERIOD_UNIT[cadence].toLowerCase()}`,
      targetTab: "measurements",
    });
  }
  return items;
}

// Being configured IS being deployed: a column on the coach's check-in list
// is a column the client is asked for, full stop.
//
// There used to be a per-column visibility switch here, and it was a mistake —
// it created a second, invisible state ("configured but the client can't see
// it") that a coach had to hold in their head, and the only honest way to stop
// asking for a column is to remove it. The parameter stays so old rows
// carrying `visible_to_client: false` don't silently vanish from a client's
// check-in now that nothing can flip the flag back.
function deployedToClient(_x: { visible_to_client?: boolean }): boolean {
  return true;
}

export function setMetricVisibleToClient(id: number, visible: boolean) {
  const data = getData();
  const def = data.metric_definitions.find((m) => m.id === id);
  if (!def) return;
  def.visible_to_client = visible;
  persist();
}

export function setMeasurementFieldVisibleToClient(id: number, visible: boolean) {
  const data = getData();
  const field = data.measurement_fields.find((f) => f.id === id);
  if (!field) return;
  field.visible_to_client = visible;
  persist();
}

// Home reports check-in status as one line rather than enumerating each
// outstanding item, so it needs a count of check-in TYPES still open for
// their current period — daily (today), weekly (this week), measurements
// (this cycle). Progress pictures aren't a fourth type: they're submitted
// as part of the measurements check-in, so they don't get their own row.
export type CheckInStatus = {
  /** Which check-in types the client has at all. */
  configured: ("daily" | "weekly" | "monthly" | "measurements")[];
  // Zero when the coach hasn't configured any check-ins at all, which is
  // the signal to hide the section rather than claim everything's done.
  configuredCount: number;
  dueTypes: ("daily" | "weekly" | "monthly" | "measurements")[];
  // "Daily and weekly", "Measurements", ... — names what's outstanding.
  dueNames: string;
  // What opens next once nothing is due; depends on which types exist, so
  // a client with no daily tracker isn't promised a daily check-in.
  nextLabel: string;
};

// The most recent value the client logged for each thing the coach asked
// for — every deployed tracker metric plus every measurement field — with
// the date of the newest of them. Drives the program builder's "Latest
// check-in" rail, so the coach sees how the client is doing while writing
// next week's session rather than having to leave the tab.

// What the header carries beside the client's name: the two plans they're
// currently on. Both are read from what's actually deployed/saved, and a
// plan that doesn't exist yet says so rather than rendering a blank slot.
export type HeaderPlan = { id: string; label: string; value: string };

export function getClientHeaderPlans(clientId: number): HeaderPlan[] {
  const plans: HeaderPlan[] = [];

  // Both slots are about what the plan is CALLED. An unnamed plan has
  // nothing to say here, so the whole read-out is left out rather than
  // filled with "Untitled program" or a bare number — a fresh client's
  // header is just their name until the coach names something.
  const program = getDeployedProgram(clientId);
  if (program?.name) {
    const weekNumber = program.start_week + getProgramCurrentWeekIndex(program) - 1;
    plans.push({
      id: "workout",
      label: "Workout plan",
      value: `${program.name} · ${programWeekLabel(program, weekNumber)}`,
    });
  }

  // Nutrition is one plan per client, renamed as the phase changes; the
  // kcal targets ride along as supporting detail once it has a name.
  const nutrition = getNutritionPlan(clientId);
  if (nutrition.name) {
    const goals = getNutritionGoalsSummary(clientId);
    const hasKcal = goals.trainingKcal > 0 || goals.restKcal > 0;
    plans.push({
      id: "nutrition",
      label: "Nutrition plan",
      value: hasKcal
        ? `${nutrition.name} · ${Math.round(goals.trainingKcal)} / ${Math.round(goals.restKcal)} kcal`
        : nutrition.name,
    });
  }

  return plans;
}




// ---- A client's Home (coach side) ------------------------------------------
// What needs the coach, spelled out, and what the client has been doing, with
// the coach's own "seen it" kept per event so a dot can lead from the client,
// to the tab, to the session the news is about.

// How far back an event still counts as news (HOME_NEW_DAYS, 14 days): chat/pick.ts holds it, the chat's fetches read it too.

export type HomeAction = {
  id: string;
  /** "urgent": stops the client; "due": something is owed; "note": words to read. */
  tone: "urgent" | "due" | "note";
  /** What kind of move it asks of the coach (12 Oct, the Feed's buckets):
      "reply" someone is waiting on an answer; "check" the client is
      slipping; "setup" something on the coach's side needs fixing. */
  group: "reply" | "check" | "setup";
  title: string;
  detail: string;
  /** The admin tab that deals with it, if one does. */
  tab: string | null;
  /** Since when it has been waiting (epoch ms), for the Feed's queue; none for a standing state. */
  at?: number;
  /** The feed event it is about, so the Feed can land on it (feedHref). */
  eventId?: string;
  /** An exact place to open, when no event carries it (an invoice). */
  href?: string;
  /** The newest thing behind it (epoch ms), when newer than `at`: a later
      message in the same unanswered run. Marked as read before this, it comes back. */
  latest?: number;
  /** The detail is the client's own words (a message, a note), shown in quotes; otherwise it is the app's. */
  quote?: boolean;
};

/** Needs-you items that are a standing state rather than one thing: marked as
    read, they stay away a fortnight, then come back if still true. */
const STANDING_ACTIONS = new Set(["no-phase", "week", "program-ending", "quiet", "missed-sessions", "checkin-daily", "checkin-weekly", "checkin-monthly", "checkin-measurements", "locked"]);
const DISMISS_STANDING_MS = 14 * 86400000;

/** The coach marked a Needs-you item as read (12 Oct): it leaves Home, the Feed and the rail's dot. */
export function dismissHomeAction(clientId: number, actionId: string | string[], chat: ChatCoachView, food: FoodRows, ck: CheckInRows, sr: SetRows) {
  const client = getData().clients.find((c) => c.id === clientId);
  const ids = (Array.isArray(actionId) ? actionId : [actionId]).filter(Boolean);
  if (!client || !ids.length) return;
  // Kept small: only the items that still stand stay recorded. Every item, let go or not (2 Nov: the list after the
  // filter left out what was let go before, so each Done brought the one before it back).
  const standing = new Set(getClientHomeActions(clientId, chat, food, ck, sr).allActionIds);
  // A target not reached (24 Nov) is Training's strip alone, never a Needs-you item: kept while it still stands.
  for (const m of missedTargets(sr, clientId)) standing.add(m.key);
  // A failed automatic charge the coach was told of (26 Nov, Alex): the Invoices To do row, kept while it stands.
  for (const t of chargeTodosOf(clientId)) standing.add(t.key);
  const next: Record<string, number> = {};
  for (const [id, at] of Object.entries(client.coach_dismissed ?? {})) if (standing.has(id)) next[id] = at;
  const now = Date.now();
  for (const id of ids) next[id] = now;
  client.coach_dismissed = next;
  persist();
}

export type HomeEvent = FeedEvent & { when: string; unseen: boolean };

export type ClientHome = {
  actions: HomeAction[];
  events: HomeEvent[];
  /** Everything this client has ever logged, for "showing N of M". */
  eventTotal: number;
  unseenCount: number;
  /** Tabs with something new on them. */
  unseenTabs: string[];
  /** Training sessions with something new on them. */
  unseenDayIds: number[];
  /** Every Needs-you item that stands, the ones the coach let go too (dismissHomeAction keeps its record to these). */
  allActionIds: string[];
};

const isUnseen = (seen: Record<string, number> | undefined, e: FeedEvent, since: number) =>
  e.at >= since && (seen?.[e.id] ?? 0) < e.at;

/**
 * The rows getClientHome walks for each client (the videos and calls they asked for, their invoices), grouped once for
 * many clients (coachNeeds; 17 Nov, mission 2: every client's Home walked every one of them). Each list keeps the store's
 * order, so what getClientHome filters out of it is what it found walking the store. Their chat comes from the coach's
 * chat view (ChatCoachView.homeRows), grouped there the same way.
 */
export type ClientHomeRows = {
  videos: Map<number, VideoRequest[]>;
  callAsks: Map<number, MeetingRequest[]>;
  invoices: Map<number, Data["invoices"]>;
};
export function clientHomeRows(clientIds: readonly number[]): ClientHomeRows {
  const data = getData();
  const group = <T extends { client_id: number }>(list: readonly T[] | undefined): Map<number, T[]> => {
    const out = new Map<number, T[]>(clientIds.map((id) => [id, []]));
    for (const row of list ?? []) out.get(row.client_id)?.push(row);
    return out;
  };
  return { videos: group(data.video_requests), callAsks: group(data.meeting_requests), invoices: group(data.invoices) };
}

/**
 * One client's Home. `feed` lets a caller that needs several clients walk the
 * store once (the rail) rather than once per client; `ix` the same for their
 * training rows (trainingIndex over every client), and `own` for their
 * video and call asks and invoices (clientHomeRows). `chat`: the coach's chat
 * view this client is in (fetchCoachChat).
 */
export function getClientHome(clientId: number, chat: ChatCoachView, food: FoodRows, ck: CheckInRows, sr: SetRows, feed?: FeedEvent[], ix?: TrainingIndex, own?: ClientHomeRows): ClientHome {
  return clientHomeOf(true, clientId, chat, food, ck, sr, feed, ix, own);
}

/**
 * A client's Home as Needs you, the rail, the dots and the to-do strip read it (21 Nov, the bounded slices): its items,
 * the marks, nothing of the events list itself (`events`, `eventTotal`: the old admin's, which reads getClientHome on
 * views holding everything). Its feed is the window of the last HOME_NEW_DAYS and the client's newest event: what the
 * coach-wide views hold (food/rows.ts, checkins/rows.ts `feedFrom`), and all that any of these read.
 */
export type ClientHomeActions = Omit<ClientHome, "events" | "eventTotal">;
export function getClientHomeActions(clientId: number, chat: ChatCoachView, food: FoodRows, ck: CheckInRows, sr: SetRows, feed?: FeedEvent[], ix?: TrainingIndex, own?: ClientHomeRows): ClientHomeActions {
  const home: Partial<ClientHome> = clientHomeOf(false, clientId, chat, food, ck, sr, feed, ix, own);
  delete home.events;
  delete home.eventTotal;
  return home as ClientHomeActions;
}

function clientHomeOf(full: boolean, clientId: number, chat: ChatCoachView, food: FoodRows, ck: CheckInRows, sr: SetRows, feed?: FeedEvent[], ix?: TrainingIndex, own?: ClientHomeRows): ClientHome {
  const data = getData();
  // Their training rows, read once when a check below needs them (23 Oct, speed: it scanned the store per row).
  let tix = ix;
  const rows = () => (tix ??= trainingIndex(sr, clientId));
  const client = data.clients.find((c) => c.id === clientId);
  // A phone workout is the coach's logs alone (16 Nov): never news, a dot or a note to read here.
  // Its newest HOME_EVENTS: the chat's part of them in the view (Step 5: a coach view holds each client's newest).
  chat.need("clientTop", HOME_EVENTS, clientId);
  const since = Date.now() - HOME_NEW_DAYS * 86400000;
  // The food and check-ins read: everything (the events list), or the window and the newest (food/rows.ts FoodSpan).
  const span = full ? ("all" as const) : { feedFrom: since };
  food.need("getClientHome", clientId, span, ["entries", "calories"]);
  ck.need("getClientHome", clientId, span);
  const all = (feed ?? getActivityFeed(client?.coach_id ?? 0, chat, food, ck, sr, { clients: [clientId], span })).filter((e) => e.clientId === clientId && !e.health);
  const events = all.slice(0, HOME_EVENTS).map((e) => ({ ...e, when: feedTimeLabel(e.at, e.timeKnown), unseen: isUnseen(client?.coach_seen, e, since) }));
  const unseen = events.filter((e) => e.unseen);

  const actions: HomeAction[] = [];
  if (clientLockedOut(clientId)) {
    actions.push({ id: "locked", tone: "urgent", group: "setup", title: "Locked out of signing in", detail: "Too many wrong passwords. Clear the lock from their card, or it lifts by itself.", tab: null, at: Date.now() });
  }
  // ---- Waiting on the coach (12 Oct): things with a reply owed, which stay
  // until answered, not until looked at. The Feed's "Needs you" lane is these,
  // oldest first, across every client.
  // A message with no answer after it: the last word in the chat is theirs
  // (a reaction from the coach counts as an answer).
  // Opening the chat clears it too (25 Oct, Alex): only what came in after the coach last had the chat open.
  const readAt = client?.coach_chat_read_at ? stampMs(client.coach_chat_read_at) : 0;
  // chat/pick.ts chatNeedOf: their messages with words or a file newest first, the coach's last, theirs after it.
  const { unanswered } = chatNeedOf(chat.homeRows(clientId), clientId, readAt);
  if (unanswered.length) {
    const oldest = unanswered[unanswered.length - 1];
    const newest = unanswered[0];
    const words = oldest.text.trim();
    actions.push({
      id: `reply-${oldest.id}`,
      tone: "note",
      group: "reply",
      title: unanswered.length === 1 ? "A message waiting for your reply" : `${unanswered.length} messages waiting for your reply`,
      detail: words || `Sent ${mediaWords(oldest.media_type)}.`,
      quote: !!words,
      tab: "messages",
      at: stampMs(oldest.created_at),
      latest: stampMs(newest.created_at),
      eventId: `chat-${oldest.id}`,
    });
  }
  // A video or photo they sent, with no reply from the coach yet.
  for (const v of own?.videos.get(clientId) ?? data.video_requests ?? []) {
    if (v.client_id !== clientId || !v.file_path || !v.submitted_at || v.replied_at || v.closed_at) continue;
    const a = data.workout_assignments.find((w) => w.id === v.assignment_id);
    const name = a ? data.exercises.find((e) => e.id === a.exercise_id)?.name ?? a.custom_name ?? "an exercise" : "an exercise";
    actions.push({
      id: `reply-video-${v.id}`,
      tone: "due",
      group: "reply",
      title: `${v.media === "photo" ? "Photo" : "Video"} of ${name} waiting for your reply`,
      detail: v.from_client ? "They sent it on their own." : "The one you asked for.",
      tab: "training",
      at: stampMs(v.submitted_at),
      eventId: `video-${v.id}-${v.submitted_at}`,
    });
  }
  // A call they asked for, not yet booked or let go.
  for (const r of own?.callAsks.get(clientId) ?? data.meeting_requests ?? []) {
    if (r.client_id !== clientId || r.status !== "open") continue;
    actions.push({ id: `call-${r.id}`, tone: "due", group: "reply", title: "Asked for a call", detail: `“${r.about}”${r.when_suits ? ` · ${r.when_suits}` : ""}`, tab: "meetings", at: stampMs(r.created_at), eventId: `meeting-request-${r.id}` });
  }
  // A call that is over and not marked completed (2 Nov, Alex): owed until it is, for a week after it ends. A call still
  // to come is no task ("this is not the calendar", 25 Oct).
  for (const m of listMeetings(clientId)) {
    if (!callToComplete(m)) continue;
    const name = (m.summary_title ?? "").trim() || m.topic.trim() || `${meetingTypeOf(m.meeting_type ?? "checkin").label} call`;
    actions.push({ id: `complete-${m.id}`, tone: "due", group: "reply", title: "Call to complete", detail: name, tab: "meetings", at: callEndsAt(m), href: `/clients/${clientId}/meetings#call-${m.id}` });
  }
  // An invoice past its due date, still unpaid.
  const today = localDateStr();
  for (const inv of own?.invoices.get(clientId) ?? data.invoices) {
    if (inv.client_id !== clientId || inv.status === "paid" || !inv.due_date || inv.due_date >= today) continue;
    const days = Math.round((stampMs(`${today} 00:00:00`) - stampMs(`${inv.due_date} 00:00:00`)) / 86400000);
    actions.push({
      id: `invoice-${inv.id}`,
      tone: "due",
      group: "setup",
      title: `Invoice ${inv.number ?? ""} ${days === 1 ? "a day" : `${days} days`} overdue`.replace(/\s+/g, " "),
      detail: inv.description,
      tab: "invoices",
      at: stampMs(`${inv.due_date} 00:00:00`),
      href: `/invoices/${inv.id}`,
    });
  }
  // No phase live on training or nutrition (8 Oct): the client's Home says
  // "no phase running" until there is one; this is the nudge from this side.
  if (!getCurrentPhase(clientId, "training") && !getCurrentPhase(clientId, "nutrition")) {
    actions.push({ id: "no-phase", tone: "due", group: "setup", title: "No phase running", detail: "Their Home says so until a training or nutrition phase is live. Create or schedule one on Plan.", tab: "plan" });
  }
  // Each track, once the client has anything set up (2 Nov, Alex: a client with no lifestyle phase, a live nutrition phase
  // with no targets and a training phase still a draft showed nothing owed): a track with no live phase now (`track-…`;
  // its draft over today named), and a live phase with nothing in it (`empty-…`, the Plan's warning sign). Standing: let go,
  // they keep away a fortnight. A client with nothing set up yet is the Plan's own row (loadDots), not three of these.
  // Only for a client still being coached: a phase over today, ended in the last four weeks or ahead, a draft too (2 Nov,
  // Alex: a client with only a draft over today showed nothing; a former client whose phases all ended long ago owes nothing).
  const phasesNow = listClientPhases(clientId);
  const todayNow = localDateStr();
  const monthBack = (() => {
    const d = new Date(`${todayNow}T00:00:00`);
    d.setDate(d.getDate() - 28);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  })();
  const coached = phasesNow.some((p) => phaseCovers(p.start_week, p.end_week, todayNow) || p.start_week > todayNow || (p.end_week ?? "") >= monthBack);
  if (coached) {
    for (const track of ["lifestyle", "training", "nutrition"] as const) {
      const live = getCurrentPhase(clientId, track);
      if (!live) {
        // Eating to targets of their own with no phase behind them: nothing missing (phaseContentGap counts them too).
        if (track === "nutrition" && ((getNutritionGoalsSummary(clientId).trainingKcal ?? 0) > 0 || (getNutritionGoalsSummary(clientId).restKcal ?? 0) > 0)) continue;
        const draft = phasesNow.find((p) => p.draft && p.track === track && phaseCovers(p.start_week, p.end_week, todayNow));
        // One already scheduled ahead: named, so the coach opens it rather than making another.
        const next = draft ? null : phasesNow.filter((p) => !p.draft && p.track === track && p.start_week > todayNow).sort((a, b) => (a.start_week < b.start_week ? -1 : 1))[0];
        actions.push({ id: `track-${track}`, tone: "due", group: "setup", title: draft ? `${draft.name || "Its phase"} is still a draft` : next ? `No ${track} phase until ${dayMonth(next.start_week)}` : `No ${track} phase`, detail: draft ? "A draft is never what the client sees." : "Nothing live on this track.", tab: "plan" });
      } else if (track === "training" && getDeployedProgram(clientId)?.id === live.program_id) {
        // A live programme with nothing in it: the empty week already says so ("week"), once.
        continue;
      } else if (phaseContentGap(live.id)) {
        actions.push({ id: `empty-${live.id}`, tone: "due", group: "setup", title: `${live.name || "Its phase"} ${track === "training" ? "has no sessions" : track === "nutrition" ? "has no targets" : "asks no metrics"}`, detail: phaseContentGap(live.id) ?? "", tab: track === "lifestyle" ? "measurements" : track });
      }
    }
  }
  // A programme whose weeks have run out has no week they are in (22 Oct: the clamped index kept its last empty week
  // asking for sessions for good); the Training tab treats it as all over too.
  const deployed = getDeployedProgram(clientId);
  const program = deployed && programWeekNow(deployed) <= deployed.total_weeks ? deployed : null;
  if (program) {
    const index = getProgramCurrentWeekIndex(program);
    const liveWeek = program.start_week + index - 1;
    if (!weekIn(rows(), clientId, liveWeek).some((d) => assignmentsForDayIn(rows(), d.id).length > 0)) {
      actions.push({ id: "week", tone: "urgent", group: "setup", title: `${programWeekLabel(program, liveWeek)} has no sessions`, detail: "This is the week they are in, so they have nothing to train.", tab: "training" });
    }
    // The programme running out with nothing queued behind it.
    const left = program.total_weeks - index;
    const queued = data.training_programs.some((p) => p.client_id === clientId && p.status === "draft" && p.scheduled_at);
    if (left <= 1 && !queued) {
      actions.push({
        id: "program-ending",
        tone: "due",
        group: "setup",
        title: left <= 0 ? `${program.name || "Their programme"} ends this week` : `${program.name || "Their programme"} ends next week`,
        detail: "Nothing is scheduled to follow it.",
        tab: "training",
      });
    }
  }
  const due = getCheckInStatus(ck, clientId);
  const DUE = { weekly: "This week's weekly check-in", monthly: "This month's monthly check-in", measurements: "Today's measurements" };
  for (const t of due.dueTypes) {
    // Today's daily check-in not in yet is not a signal at nine in the
    // morning (12 Oct): the daily one counts once two days have gone by.
    if (t === "daily") continue;
    actions.push({ id: `checkin-${t}`, tone: "due", group: "check", title: `${DUE[t]} not logged`, detail: "They have not filled it in yet.", tab: "measurements", at: stampMs(`${today} 00:00:00`) });
  }
  const dailyDefs = listMetricDefinitions(clientId, "daily").filter(deployedToClient);
  if (dailyDefs.length) {
    const lastDaily = listMetricPeriods(ck, dailyDefs.map((d) => d.id), 1)[0] ?? null;
    const gap = lastDaily ? Math.floor((middayMs(today) - middayMs(lastDaily)) / 86400000) : null;
    // Three days (12 Oct; two lit up half the clients on any Monday).
    if (gap != null && gap >= 3) {
      actions.push({ id: "checkin-daily", tone: "due", group: "check", title: `No daily check-in for ${gap} days`, detail: `Last one ${feedTimeLabel(middayMs(lastDaily!), false)}.`, tab: "measurements", at: middayMs(lastDaily!) });
    }
  }
  // Last week's sessions not done (12 Oct): the week is over, so these are
  // missed, not pending. Only inside the programme's own weeks: the week after its last still looks back on its last,
  // then it stops (22 Oct: the clamped index re-reported its second-to-last week for good).
  const recent = deployed && programWeekNow(deployed) <= deployed.total_weeks + 1 ? deployed : null;
  if (recent) {
    // The week whose sets it reads (homeSetWeek: the coach-wide fetches take the same days, sets/rows.ts coachSpans).
    const lastWeek = homeSetWeek(clientId) ?? recent.start_week - 1;
    if (lastWeek >= recent.start_week) {
      const sessions = weekIn(rows(), clientId, lastWeek).filter((d) => assignmentsForDayIn(rows(), d.id).length > 0 || cardioForDayIn(rows(), d.id).length > 0);
      const missed = sessions.filter((d) => {
        const as = assignmentsForDayIn(rows(), d.id);
        const done = as.every((a) => logsForAssignmentIn(rows(), a.id).length >= setsDue(a)) && cardioForDayIn(rows(), d.id).every((c) => cardioDoneIn(rows(), c.id));
        return !done && !d.skip_reason;
      });
      // Two or more (12 Oct): one missed session in a week is life, not a signal.
      if (missed.length >= 2) {
        actions.push({
          id: "missed-sessions",
          tone: "due",
          group: "check",
          title: `Missed ${missed.length} of ${sessions.length} session${sessions.length === 1 ? "" : "s"} last week`,
          detail: missed.map((d) => d.label || `Session ${d.day_of_week}`).join(", "),
          tab: "training",
          at: stampMs(`${weekStart(today)} 00:00:00`),
        });
      }
    }
  }
  // Their own words waiting to be read: notes and reasons, not plain logging.
  // Not chat messages: those wait for a reply, above.
  for (const e of unseen) {
    // Nor a note on a check-in (12 Oct): those read in Activity and on
    // Measurements; in Start here they were most of the noise.
    if (!e.note || e.category === "messages" || e.category === "measurements") continue;
    // Nor a session they couldn't do, its reason included (4 Nov, Alex: "that is not something that needs me… I don't need
    // to do anything there"): it is Activity alone, so never on the Feed's Needs you, the rail, the dots or the to-do strip.
    if (e.id.startsWith("skip-")) continue;
    actions.push({ id: `read-${e.id}`, tone: "note", group: "check", title: e.text.charAt(0).toUpperCase() + e.text.slice(1), detail: e.note, quote: !!e.note, tab: e.tab, at: e.at, eventId: e.id });
  }
  // Gone quiet: nothing at all logged for a while.
  const last = all[0]?.at ?? null;
  if (last != null) {
    const days = Math.floor((Date.now() - last) / 86400000);
    if (days >= 5) actions.push({ id: "quiet", tone: "due", group: "check", title: `Nothing logged for ${days} days`, detail: `Last seen ${feedTimeLabel(last, false)}.`, tab: null, at: last });
  }

  // What the coach marked as read stays away until something newer stands
  // behind it; a standing state, for a fortnight.
  const dismissed = client?.coach_dismissed ?? {};
  const open = actions.filter((a) => {
    const at = dismissed[a.id];
    if (at == null) return true;
    if ((a.latest ?? a.at ?? 0) > at) return true;
    return (STANDING_ACTIONS.has(a.id) || /^(track|empty)-/.test(a.id)) && Date.now() - at > DISMISS_STANDING_MS;
  });

  return {
    actions: open,
    allActionIds: actions.map((a) => a.id),
    events,
    eventTotal: all.length,
    unseenCount: unseen.length,
    unseenTabs: [...new Set(unseen.map((e) => e.tab))],
    unseenDayIds: [...new Set(unseen.map((e) => e.dayId).filter((d): d is number => d != null))],
  };
}

// ---- How much of what was asked for the client actually does ----------
// One figure per thing the coach set up, and their average. Only what was
// actually asked for counts: a client with no photo sheets is not marked
// down for sending none, and a week the coach never built is not a week the
// client missed. Over the last four weeks, so one bad week does not read as
// a collapse and a good day does not hide a month of silence.
//
// Four figures, and each one is a distinct behaviour:
//   Sessions done      — did they train what was built for them
//   Check-ins          — did they answer what they were asked to log
//   Food logged        — did they write down what they ate
//   Progress pictures  — did the sheet come in
//
// Deliberately NOT here: sets logged, which cannot disagree with sessions
// done — the client's app will not complete a session until every set is in,
// so it was the same fact drawn twice. And measurements, which are fields
// inside the weekly check-in: counting them separately counted one Sunday
// evening as two things the client either did or did not do.

// One window, and it moves: the thirty days ending today. Tomorrow it is the
// thirty ending tomorrow. Nothing to choose between, and the figure always
// means the same span, so two readings a week apart are comparable.
export const ENGAGEMENT_DAYS = 30;

export type EngagementPart = {
  id: string;
  label: string;
  /** 0–100, already rounded. */
  pct: number;
  /** "4 of 8 sessions", in the client's own units. */
  detail: string;
  /** The second fact the behaviour carries, when it has one: a streak. */
  note?: string;
};

/** What Keeping up can count (12 Oct). The coach picks per client; the default is the first three. */
export const ENGAGEMENT_OPTIONS = [
  { id: "training", label: "Sessions done" },
  { id: "checkins", label: "Check-ins" },
  { id: "nutrition", label: "Food logged" },
  { id: "kcal", label: "Calories on target" },
  { id: "protein", label: "Protein on target" },
] as const;
export const ENGAGEMENT_DEFAULT = ["training", "checkins", "nutrition"];

export type ClientEngagement = {
  /** Every part, whether it can be counted for this client (and why not). */
  options: { id: string; label: string; available: boolean; why?: string }[];
  /** The parts the coach picked. */
  chosen: string[];
  /** The average across the parts that apply, or null when none do. */
  overall: number | null;
  /** The client's first day, when it falls inside the window: counting starts there. */
  since: string | null;
  /** The same average over the window before this one, for the trend. */
  previous: number | null;
  parts: EngagementPart[];
  days: number;
};

const plusDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  return localDateStr(d);
};

/**
 * The first day a client can be held to anything: the first day they logged
 * something (a daily check-in, food, a set), or, when they have logged
 * nothing yet, the day their login was made. Null when neither is known.
 *
 * The thirty-day window used to count from thirty days ago whatever: a
 * client eighteen days in, with every check-in done, read "18 of 33", 55%,
 * which says a client doing half of what they are asked. Days before they
 * started are not days they missed.
 */
export function clientStartDate(food: FoodRows, clientId: number, ck: CheckInRows, sr: SetRows): string | null {
  const data = getData();
  food.need("clientStartDate", clientId, "all", ["entries", "calories"]);
  ck.need("clientStartDate", clientId, "all", ["entries"]);
  sr.need("clientStartDate", clientId);
  let first: string | null = null;
  const see = (day: string | null | undefined) => {
    if (day && (first == null || day < first)) first = day;
  };
  // Daily check-ins only: a weekly one is filed under its Monday, which can
  // be days before the client actually began.
  const daily = new Set(data.metric_definitions.filter((m) => m.client_id === clientId && m.frequency === "daily").map((m) => m.id));
  for (const e of ck.entries) if (daily.has(e.metric_definition_id)) see(e.period);
  for (const e of food.entries) if (e.client_id === clientId) see(e.date);
  for (const c of food.calories) if (c.client_id === clientId && c.source !== "health") see(c.date);
  const dayIds = new Set(data.program_days.filter((pd) => pd.client_id === clientId).map((pd) => pd.id));
  const assignmentIds = new Set(data.workout_assignments.filter((wa) => dayIds.has(wa.program_day_id)).map((wa) => wa.id));
  for (const s of sr.logs) if (assignmentIds.has(s.workout_assignment_id)) see(s.logged_at?.slice(0, 10));
  if (first) return first;
  return data.users.find((u) => u.role === "client" && u.client_id === clientId)?.created_at?.slice(0, 10) ?? null;
}

// One window of it. `back` is how many windows ago — 0 is now, 1 is the one
// before it, which is all the trend needs.
//
// Each behaviour is scored as a rate (done ÷ asked) BEFORE anything is
// averaged, and the overall is the mean of those rates. Pooling the events
// instead would let the two daily habits drown the training: fifty-eight
// daily slots against eight sessions means a client could stop training
// altogether and lose eight points. Normalise first and the difference in
// rhythm stops mattering — which is the whole reason a daily thing and a
// weekly thing can sit in one score at all.
function engagementWindow(food: FoodRows, ck: CheckInRows, sr: SetRows, clientId: number, days: number, back: number, since: string | null): { parts: EngagementPart[]; all: EngagementPart[]; overall: number | null } {
  const data = getData();
  const today = localDateStr();
  const to = plusDays(today, -days * back);
  const windowFrom = plusDays(to, -(days - 1));
  // Nothing before the client's first day counts against them. A window
  // wholly before it (the one the trend compares with, for a new client)
  // has nothing in it and says nothing.
  const from = since && since > windowFrom ? since : windowFrom;
  if (from > to) return { parts: [], all: [], overall: null };
  const firstWeek = weekStart(from);
  const current = back === 0;
  const weeks = Math.max(1, Math.round(days / 7));

  const parts: EngagementPart[] = [];
  const add = (id: string, label: string, done: number, asked: number, unit: string, note?: string) => {
    if (asked <= 0) return;
    parts.push({
      id,
      label,
      pct: Math.max(0, Math.min(100, Math.round((done / asked) * 100))),
      detail: `${done} of ${asked} ${unit}${asked === 1 ? "" : "s"}`,
      note,
    });
  };

  // The days that could already have been filled in: today is not missed
  // until it is over. Shared by the daily check-in and the food diary, so
  // the two are counted out of the same number of days.
  const pastDays: string[] = [];
  for (let d = from; d <= to; d = plusDays(d, 1)) {
    if (current && d === today) continue;
    pastDays.push(d);
  }

  // The longest run ending now — the figure a client actually responds to.
  // Today counts when it is in; an empty today does not break yesterday's run.
  const streakTo = (has: (day: string) => boolean) => {
    if (!current) return 0;
    let n = 0;
    let d = has(today) ? today : plusDays(today, -1);
    while (has(d) && n < 400) {
      n += 1;
      d = plusDays(d, -1);
    }
    return n;
  };

  // ---- Training: the weeks of the live programme that fall in the window.
  // Every session that was on the plan inside the window, including one the
  // client gave a reason for missing. It used to drop out of the denominator
  // — telling the coach is the behaviour you want — but then the figure did
  // not match the sessions a coach can count on the builder, and "4 of 8"
  // has to be checkable against what is on screen there.
  const program = getDeployedProgram(clientId);
  let sessionsAsked = 0;
  let sessionsDone = 0;
  if (program?.deployed_at) {
    const firstMonday = weekStart(localDayOf(program.deployed_at));
    for (let i = 0; i < program.total_weeks; i++) {
      const monday = plusDays(firstMonday, i * 7);
      if (monday < firstWeek || monday < windowFrom || monday > to) continue;
      for (const day of getWeek(clientId, program.start_week + i)) {
        const assignments = getAssignmentsForDay(day.id);
        if (assignments.length === 0) continue;
        sessionsAsked += 1;
        if (assignments.some((a) => getLogsForAssignment(sr, a.id).length > 0)) sessionsDone += 1;
      }
    }
  }
  add("training", "Sessions done", sessionsDone, sessionsAsked, "session");

  // ---- Check-ins, as one figure. Daily and weekly are the same behaviour at
  // two rhythms — the client answering what they were asked.
  //
  // "Asked for" is read from listMetricDefinitions, which is what
  // getCheckInSections builds the client's own check-in screen from. Keep
  // these two reading the same query: measuring adherence against a set the
  // client was never shown is worse than not measuring it.
  let checkInsAsked = 0;
  let checkInsDone = 0;
  let dailyStreak = 0;

  const dailyDefs = listMetricDefinitions(clientId, "daily").filter(deployedToClient);
  if (dailyDefs.length > 0) {
    const logged = new Set(listMetricPeriods(ck, dailyDefs.map((d) => d.id)));
    checkInsAsked += pastDays.length;
    checkInsDone += pastDays.filter((d) => logged.has(d)).length;
    dailyStreak = streakTo((d) => logged.has(d));
  }
  const weeklyDefs = listMetricDefinitions(clientId, "weekly").filter(deployedToClient);
  if (weeklyDefs.length > 0) {
    const logged = new Set(listMetricPeriods(ck, weeklyDefs.map((d) => d.id)));
    // The weeks that have closed, plus this one once its check-in day has come.
    // Only the weeks since the client began.
    const mondays: string[] = [];
    for (let i = current && !weeklyCheckInOpen(clientId) ? 1 : 0; i < weeks; i++) {
      const monday = plusDays(weekStart(to), -i * 7);
      if (monday < firstWeek) break;
      mondays.push(monday);
    }
    checkInsAsked += mondays.length;
    checkInsDone += mondays.filter((w) => logged.has(w)).length;
  }
  add("checkins", "Check-ins", checkInsDone, checkInsAsked, "check-in", dailyStreak >= 2 ? `${dailyStreak}-day streak` : undefined);

  // ---- Nutrition: the days the client wrote down what they ate, against the
  // days they were given a target — over the same days the daily check-in is,
  // so today's blank does not count against either.
  if (getNutritionGoalsSummary(clientId).trainingKcal) {
    food.need("engagementWindow", clientId, "all", ["entries", "calories"]);
    const logged = new Set(listCalorieLogs(food, clientId, 400).map((c) => c.date));
    for (const e of food.entries) if (e.client_id === clientId) logged.add(e.date);
    const run = streakTo((d) => logged.has(d));
    add("nutrition", "Food logged", pastDays.filter((d) => logged.has(d)).length, pastDays.length, "day", run >= 2 ? `${run}-day streak` : undefined);

    // The day's totals, the diary and the quick calorie logs together.
    const goals = getNutritionGoalsSummary(clientId);
    const kcalOf = new Map<string, number>();
    const proteinOf = new Map<string, number>();
    for (const c of listCalorieLogs(food, clientId, 400)) kcalOf.set(c.date, (kcalOf.get(c.date) ?? 0) + (c.kcal ?? 0));
    for (const e of food.entries) {
      if (e.client_id !== clientId) continue;
      kcalOf.set(e.date, (kcalOf.get(e.date) ?? 0) + (e.kcal ?? 0));
      proteinOf.set(e.date, (proteinOf.get(e.date) ?? 0) + (e.protein ?? 0));
    }
    // On target: within 10% of the training-day or the rest-day calories, out
    // of the days they logged at all (an unlogged day counts against Food logged).
    const loggedDays = pastDays.filter((d) => logged.has(d));
    const near = (v: number, t: number) => t > 0 && Math.abs(v - t) <= t * 0.1;
    add("kcal", "Calories on target", loggedDays.filter((d) => near(kcalOf.get(d) ?? 0, goals.trainingKcal) || near(kcalOf.get(d) ?? 0, goals.restKcal)).length, loggedDays.length, "logged day");
    // Protein: at least 90% of the lower of the two targets, on the days the diary has it.
    const proteinTarget = Math.min(...[goals.trainingProtein, goals.restProtein].filter((x) => x > 0));
    if (Number.isFinite(proteinTarget)) {
      const withProtein = pastDays.filter((d) => proteinOf.has(d));
      add("protein", "Protein on target", withProtein.filter((d) => (proteinOf.get(d) ?? 0) >= proteinTarget * 0.9).length, withProtein.length, "logged day");
    }
  }

  // Progress pictures are deliberately NOT scored. A sheet is a thing the
  // coach asks for now and then, not a habit, and one missed sheet in a
  // month swung the whole figure by a quarter. The gallery says whether they
  // came in; this card is about what the client does day to day.

  // Only what the coach picked counts (12 Oct), in the order of the options.
  const chosen = new Set(getData().clients.find((c) => c.id === clientId)?.engagement_parts ?? ENGAGEMENT_DEFAULT);
  const order = ENGAGEMENT_OPTIONS.map((o) => o.id as string);
  const counted = parts.filter((p) => chosen.has(p.id)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return { parts: counted, all: parts, overall: counted.length ? Math.round(counted.reduce((s, p) => s + p.pct, 0) / counted.length) : null };
}

export function getClientEngagement(food: FoodRows, ck: CheckInRows, sr: SetRows, clientId: number, days: number = ENGAGEMENT_DAYS): ClientEngagement {
  const start = clientStartDate(food, clientId, ck, sr);
  const now = engagementWindow(food, ck, sr, clientId, days, 0, start);
  // The same thirty days before those thirty. Null until there is anything
  // in them, so a new client is not told they are down on a month that never
  // happened.
  const before = engagementWindow(food, ck, sr, clientId, days, 1, start);
  const windowFrom = plusDays(localDateStr(), -(days - 1));
  const can = new Set(now.all.map((p) => p.id));
  const hasNutrition = !!getNutritionGoalsSummary(clientId).trainingKcal;
  const why = (id: string) => (id === "training" ? "No live programme" : id === "checkins" ? "No check-ins set up" : hasNutrition ? "Nothing logged yet" : "No nutrition targets");
  const options = ENGAGEMENT_OPTIONS.map((o) => ({ id: o.id as string, label: o.label as string, available: can.has(o.id), why: can.has(o.id) ? undefined : why(o.id) }));
  const chosen = getData().clients.find((c) => c.id === clientId)?.engagement_parts ?? ENGAGEMENT_DEFAULT;
  return { overall: now.overall, previous: before.overall, parts: now.parts, days, since: start && start > windowFrom ? start : null, options, chosen };
}

/** The parts Keeping up counts for this client; at least one, only known ids. */
export function setEngagementParts(clientId: number, ids: string[]) {
  const client = getData().clients.find((c) => c.id === clientId);
  if (!client) return;
  const known = new Set(ENGAGEMENT_OPTIONS.map((o) => o.id as string));
  const clean = [...new Set(ids.filter((id) => known.has(id)))];
  if (clean.length === 0) return;
  client.engagement_parts = clean;
  persist();
}

/** The coach's own note about a client. Theirs alone; the client never sees it. */
export function setCoachNote(clientId: number, text: string) {
  const data = getData();
  const client = data.clients.find((c) => c.id === clientId);
  if (!client) return;
  const clean = text.trim().slice(0, 2000);
  if (clean) {
    client.coach_note = clean;
    client.coach_note_at = new Date().toISOString();
  } else {
    delete client.coach_note;
    delete client.coach_note_at;
  }
  persist();
}

/** The coach has looked: these events (all of them, one session's, or by id) stop being new. */
/** Something the client wrote in the chat lately that the coach hasn't opened the chat on. */
export function chatUnread(thread: ChatThread): boolean {
  return chatUnreadCount(thread) > 0;
}

/** The oldest of them (25 Oct, Alex: a chat opens on the first new message): the first in the store's (id) order. */
export function chatFirstUnread(thread: ChatThread): number | null {
  const clientId = thread.clientId;
  const data = getData();
  const seen = data.clients.find((c) => c.id === clientId)?.coach_seen ?? {};
  const since = Date.now() - HOME_NEW_DAYS * 86400000;
  const m = thread.rows(clientId).find((x) => x.client_id === clientId && x.sender === "client" && (x.text.trim() || x.media_path) && stampMs(x.created_at) >= since && !(`chat-${x.id}` in seen));
  return m?.id ?? null;
}

/**
 * The chat list's rows (loadChatDock; 17 Nov, mission 2): each client's last message with words or a file, in the
 * thread's order, and how many are unread as chatUnreadCount counts them (chat/pick.ts dockLineOf), from the dock's view.
 */
export function chatListRows(dock: ChatDockView, clientIds: readonly number[]): Map<number, { last: ChatMessage | null; unreadCount: number }> {
  const data = getData();
  const since = Date.now() - HOME_NEW_DAYS * 86400000;
  const out = new Map<number, { last: ChatMessage | null; unreadCount: number }>();
  for (const clientId of clientIds) {
    const seen = data.clients.find((c) => c.id === clientId)?.coach_seen ?? {};
    out.set(clientId, dockLineOf(dock.rowsOf(clientId), seen, since));
  }
  return out;
}

/** How many of them (the coach's phone, 21 Oct, shows the count). */
export function chatUnreadCount(thread: ChatThread): number {
  const clientId = thread.clientId;
  const data = getData();
  const seen = data.clients.find((c) => c.id === clientId)?.coach_seen ?? {};
  const since = Date.now() - HOME_NEW_DAYS * 86400000;
  return thread.rows(clientId).filter((m) => m.client_id === clientId && m.sender === "client" && (m.text.trim() || m.media_path) && stampMs(m.created_at) >= since && !(`chat-${m.id}` in seen)).length;
}

export function markClientEventsSeen(clientId: number, which: { all: true } | { dayId: number } | { ids: string[] } | { tab: string }, chat: ChatCoachView, food: FoodRows, ck: CheckInRows, sr: SetRows) {
  const data = getData();
  const client = data.clients.find((c) => c.id === clientId);
  if (!client) return;
  // The chat opened: its messages so far need the coach no more (25 Oct, Alex), answered or not.
  if (("tab" in which && which.tab === "messages") || "all" in which) {
    client.coach_chat_read_at = localStamp();
    // The chat itself open (not a "mark all"): what the client sent reads Seen (27 Oct).
    if ("tab" in which) client.chat_seen_by_coach_at = localStamp();
    persist();
  }
  const since = Date.now() - HOME_NEW_DAYS * 86400000;
  // The client's last 14 days of chat, whole: the marks are kept to them (Step 5).
  chat.need("recent", 0, clientId);
  const recent = getActivityFeed(client.coach_id ?? 0, chat, food, ck, sr, { clients: [clientId], span: { feedFrom: since } }).filter((e) => e.clientId === clientId && e.at >= since);
  // A tab clears what is on the tab itself; news about one session waits
  // for that session to be opened.
  const hit = recent.filter((e) =>
    "all" in which ? true : "dayId" in which ? e.dayId === which.dayId : "tab" in which ? e.tab === which.tab && e.dayId == null : which.ids.includes(e.id)
  );
  if (hit.length === 0) return;
  // Only what is still inside the window is kept, so this never grows.
  const live = new Set(recent.map((e) => e.id));
  const seen: Record<string, number> = {};
  for (const [id, at] of Object.entries(client.coach_seen ?? {})) if (live.has(id)) seen[id] = at;
  for (const e of hit) seen[e.id] = e.at;
  client.coach_seen = seen;
  persist();
}

/**
 * Why a client needs the coach's attention, or null when they don't.
 *
 * The rail shows this as a single amber dot with the reason in its title —
 * one dot, not a badge count, because the useful question at a glance is
 * "who needs me", not "how many things".
 */
/** The same, as the rail's reasons (14 Oct): one line a kind, in its colour, the most pressing first. */
export function clientReasons(clientId: number, chat: ChatCoachView, food: FoodRows, ck: CheckInRows, sr: SetRows, feed?: FeedEvent[]): AttentionReason[] {
  const out: AttentionReason[] = [];
  for (const a of getClientHomeActions(clientId, chat, food, ck, sr, feed).actions) {
    const since = a.at ?? 0;
    if (a.id.startsWith("reply-video-")) {
      const m = /^(Photo|Video) of (.+?) waiting/.exec(a.title);
      out.push({ type: "video", text: m ? `${m[2]} ${m[1].toLowerCase()} to review` : "Video to review", since, clearable: true, actionId: a.id });
    } else if (a.id.startsWith("reply-")) {
      const n = /^(\d+) messages/.exec(a.title);
      const quote = a.detail.startsWith("Sent ") ? null : a.detail.trim();
      out.push({ type: "message", text: n ? `${n[1]} new messages` : quote ? `“${quote.length > 40 ? `${quote.slice(0, 39).trimEnd()}…` : quote}”` : "New message", since, clearable: true, actionId: a.id });
    } else if (a.id.startsWith("call-")) {
      out.push({ type: "message", text: "Asked for a call", since, clearable: true, actionId: a.id });
    } else if (a.id.startsWith("invoice-")) {
      out.push({ type: "invoice", text: a.title, since, clearable: false, actionId: a.id });
    } else if (a.id.startsWith("checkin-")) {
      out.push({ type: "checkin", text: a.title, since, clearable: false, actionId: a.id });
    } else {
      out.push({ type: "phase", text: a.title, since, clearable: a.id === "program-ending", actionId: a.id });
    }
  }
  return sortReasons(out);
}

export function clientAttention(clientId: number, chat: ChatCoachView, food: FoodRows, ck: CheckInRows, sr: SetRows, feed?: FeedEvent[]): string | null {
  // The same list the client's Home spells out; the dot's title is the first
  // of them, and how many more there are.
  const actions = getClientHomeActions(clientId, chat, food, ck, sr, feed).actions;
  if (actions.length === 0) return null;
  return actions.length === 1 ? actions[0].title : `${actions[0].title} · and ${actions.length - 1} more`;
}

/** A client the coach has not set any check-in up for still gets somewhere
    to log: a daily Weight, which the coach can rename, add to or remove. */
export function ensureDefaultMetrics(clientId: number) {
  const data = getData();
  const any = data.metric_definitions.some((m) => m.client_id === clientId) || data.measurement_fields.some((f) => f.client_id === clientId);
  if (any) return;
  addMetricDefinition(clientId, "Body", "Weight", "kg", "daily");
}

// The Weight line the app used to add by itself to a client with no check-in
// lines (removed 17 Oct, Alex): it was filed under no phase, so the coach's
// Check-ins page never showed it and it could not be taken off. Dropped when it
// is still exactly that: the client's only line, Body · Weight · kg · daily,
// no phase, nothing logged, no measurement fields, no lifestyle phase. Anything a
// coach set up, or that has a reading, stays.
export function dropUnusedAutoWeight(ck: CheckInRows, clientId: number) {
  // With CHECKINS_STORE=pg the page awaited dropUnusedAutoWeightPg at its top instead (no transaction in a render).
  if (CHECKINS_PG) return;
  const m = unusedAutoWeightCandidate(clientId);
  if (!m) return;
  ck.need("dropUnusedAutoWeight", clientId, "all", ["entries"]);
  if (ck.entries.some((e) => e.metric_definition_id === m.id)) return;
  if (listClientPhases(clientId).some((p) => p.track === "lifestyle")) return;
  // At once (memory mode: the body runs before the call returns), as the render always did it.
  void writeCheckIns("w.def.dropUnused", clientId, () => ({ defIds: [m.id], span: "all" }), (box) => removeMetricInMemory(box, m.id));
}

/** The auto Weight line, while it is still exactly that (no figure looked at yet). */
function unusedAutoWeightCandidate(clientId: number): MetricDefinition | null {
  const data = getData();
  const mine = data.metric_definitions.filter((m) => m.client_id === clientId);
  if (mine.length !== 1) return null;
  const m = mine[0];
  if (m.name !== "Weight" || m.category !== "Body" || m.unit !== "kg" || m.frequency !== "daily" || m.phase_id != null) return null;
  if (data.measurement_fields.some((f) => f.client_id === clientId)) return null;
  return m;
}

/**
 * dropUnusedAutoWeight with CHECKINS_STORE=pg, awaited at the top of the client's page and the admin's client tabs (a
 * render can't wait for a transaction): under the client's lock, the line goes only when it holds no figure at all
 * (null and the phone's too), nothing to delete. Memory mode: nothing (the render does it, as before).
 */
export async function dropUnusedAutoWeightPg(clientId: number): Promise<void> {
  if (!CHECKINS_PG) return;
  const m = unusedAutoWeightCandidate(clientId);
  if (!m || listClientPhases(clientId).some((p) => p.track === "lifestyle")) return;
  await whileNoFigures(clientId, m.id, () => {
    const data = getData();
    data.metric_definitions = data.metric_definitions.filter((x) => x.id !== m.id);
  });
}

export function getCheckInStatus(ck: CheckInRows, clientId: number): CheckInStatus {
  const today = localDateStr();
  const thisWeek = weekStart(today);

  const dailyDefs = listMetricDefinitions(clientId, "daily").filter(deployedToClient);
  const weeklyDefs = listMetricDefinitions(clientId, "weekly").filter(deployedToClient);
  const fields = measureFieldsAskedOf(clientId);

  const dailyDue =
    dailyDefs.length > 0 && listMetricPeriods(ck, dailyDefs.map((d) => d.id), 1)[0] !== today;
  const weeklyDue =
    weeklyDefs.length > 0 &&
    listMetricPeriods(ck, weeklyDefs.map((d) => d.id), 1)[0] !== thisWeek &&
    weeklyCheckInOpen(clientId);
  const monthlyDefs = listMonthlyMetricsAsked(clientId);
  const monthlyDue = monthlyDefs.length > 0 && listMetricPeriods(ck, monthlyDefs.map((d) => d.id), 1)[0] !== monthStart(today) && monthlyCheckInOpen(clientId);
  const measurementsDue = fields.length > 0 && !measuredOn(fields, today);

  const dueTypes: ("daily" | "weekly" | "monthly" | "measurements")[] = [];
  if (dailyDue) dueTypes.push("daily");
  if (weeklyDue) dueTypes.push("weekly");
  if (monthlyDue) dueTypes.push("monthly");
  if (measurementsDue) dueTypes.push("measurements");

  const NAME = { daily: "Daily", weekly: "weekly", monthly: "monthly", measurements: "measurements" };
  const parts = dueTypes.map((t) => NAME[t]);
  const dueNames =
    parts.length === 0
      ? ""
      : parts.length === 1
      ? parts[0].charAt(0).toUpperCase() + parts[0].slice(1)
      : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

  return {
    configuredCount: [dailyDefs.length, weeklyDefs.length, monthlyDefs.length, fields.length].filter((n) => n > 0).length,
    configured: [dailyDefs.length > 0 ? "daily" : null, weeklyDefs.length > 0 ? "weekly" : null, monthlyDefs.length > 0 ? "monthly" : null, fields.length > 0 ? "measurements" : null].filter((t): t is "daily" | "weekly" | "monthly" | "measurements" => t != null),
    dueTypes,
    dueNames,
    nextLabel: dailyDefs.length
      ? "Next daily check-in opens tomorrow"
      : weeklyDefs.length
      ? "Next weekly check-in opens Monday"
      : "Nothing due right now",
  };
}

// ---- Check-in screen: the three logging sections (daily tracker, weekly
// tracker, measurements) as one screen, replacing what used to be three
// separate Home sub-views. Everything the client can fill in is here; what
// the coach configured decides which sections exist at all. ----

// A coach writing "/5" or "/10" as a metric's unit means "rate it out of N"
// — a convention already in the seed data (Energy /5, Stress /5, Soreness
// /5). Those render as a row of tap targets instead of a number pad; every
// other unit ("kg", "hrs", "steps") stays a plain numeric input.
function ratingScaleMax(unit: string): number | null {
  const match = /^\/(\d+)$/.exec(unit.trim());
  if (!match) return null;
  const max = Number(match[1]);
  return max >= 2 && max <= 10 ? max : null;
}

export type CheckInMetric = {
  id: string;
  name: string;
  unit: string;
  step: string;
  // Value already logged for the period being edited, so reopening the
  // screen shows what was sent rather than an empty form.
  value: string;
  // "84.4 kg yesterday" — the last thing logged BEFORE this period, so the
  // client has something to anchor against while typing.
  hint: string | null;
  scaleMax: number | null;
  // The same last reading as data, for the check-in's "Yesterday 2.5 L · tap
  // to copy": its value, and the day it was for (a weekly one's Monday).
  last: { value: number; period: string } | null;
  // When this period's reading was saved (ISO), if it was.
  loggedAt: string | null;
  // When in the day it is asked for (metricAskAt); measurements: the morning.
  askAt?: MetricAskAt;
  /** The metric's group (METRIC_GROUPS key), for its colour on the check-in pop-up (13 Oct). */
  category?: string;
  /** This period's figure came from the phone's health store: shown live, not typed in (16 Nov). */
  live?: boolean;
  /** One the phone's health store could fill (healthKindOf). */
  phone?: boolean;
  /** The phone has sent a figure for it in the last 30 days (25 Nov, Alex): only then does it sit in the phone's block. */
  fed?: boolean;
};

export type CheckInSection = {
  id: "daily" | "weekly" | "monthly" | "measurements";
  label: string;
  intro: string;
  note: string | null;
  metrics: CheckInMetric[];
};

export type CheckInDelta = { name: string; value: string; unit: string };

export type CheckInPhotoSlot = { id: number; label: string; src: string | null };

export type CheckInData = {
  sections: CheckInSection[];
  // Measurements-only extras, matching the design: how far each measurement
  // has moved since the current phase began, and this period's progress
  // pictures. Phase-to-date rather than since-last-check-in because a week
  // of measurements moves too little to be worth showing.
  phaseLabel: string | null;
  deltas: CheckInDelta[];
  photoSlots: CheckInPhotoSlot[];
  photoPeriodLabel: string;
  // A new set is only asked for while this period's slots aren't all
  // filled; once they are, the client has nothing to do until the next
  // period opens.
  photosDue: boolean;
  photosNextLabel: string;
};

// Every metric's readings, all of them, for the check-in's Progress charts,
// and the seven days before today for the feed under a sent check-in.
// Shaped for CheckInProgress.tsx, which mirrors these types (a client file
// can't import this one).
export type CheckInSeries = {
  key: string;
  name: string;
  unit: string;
  scaleMax: number | null;
  cadence: "daily" | "weekly" | "monthly" | "measurement";
  /** The admin group it belongs to (its label), and that group's colour for the chart. */
  category: string;
  colour: string;
  colourRgb: string;
  /** The coach's target, if any: the dashed line. */
  target: number | null;
  /** Which way is good (the metric's own), for the change's colour on Progress; none, toward the target. */
  goodDirection?: "up" | "down" | "none";
  /** Decimals to show: 0, 1 or 2 (the most any reading has). */
  precision: number;
  /** Oldest first: the day it is for (a weekly one's Monday), and when it was saved. */
  points: { date: string; value: number; at: string | null }[];
  /** The Weight chart's alone (empty with none): the client's weight goals, by date, every weight in the series' unit (2 Nov, Alex). */
  goals?: ClientGoalLine[];
  /** The Phase range's first day (3 Nov, Alex): the live lifestyle phase's; Weight's, the phase the coach's Weight card
      reads (nutrition, else training, else lifestyle). Null with none started. */
  phaseStart?: string | null;
};

/** A weight goal as the client's Weight chart draws it (2 Nov, Alex: the planned line from where they were to the goal,
    and where they stand on it). Weights in the chart's unit, to one decimal; setBy the coach's first name or "you". */
export type ClientGoalLine = {
  id: number;
  target: number;
  byDate: string;
  start: number;
  startDate: string;
  mine: boolean;
  setBy: string;
  /** The coach's picture, for their face on the goal as on an event they added. */
  byPhoto: string | null;
  active: boolean;
  settled: boolean;
  verdict: WeightGoalView["verdict"];
  toGo: number | null;
  reachedOn: string | null;
  missedBy: number | null;
};

function readingPrecision(values: number[]): number {
  let p = 0;
  for (const v of values) {
    const s = String(v);
    const dot = s.indexOf(".");
    if (dot >= 0) p = Math.max(p, Math.min(2, s.length - dot - 1));
    if (p === 2) break;
  }
  return p;
}
export type CheckInFeedDay = {
  date: string;
  items: { name: string; value: string }[];
  note: string | null;
  /** The day's own (daily) lines: how many there were and how many were logged. */
  dailyTotal: number;
  dailyDone: number;
  /**
   * The day's check-in as the form's sections, for changing it from the feed:
   * the daily lines, the weekly readings sent that day, and the measurements
   * when some were taken that day. A day with nothing logged gets its daily
   * lines, empty, to fill in; empty only without daily metrics.
   */
  edit: CheckInSection[];
};
export type CheckInHistory = { series: CheckInSeries[]; days: CheckInFeedDay[] };

// A client can change a check-in for today and for each of the seven days
// before it, the days the Check-in screen's feed lists. From the eighth day
// back it is locked (checkInLocked in actions.ts refuses it). Server-local
// days, like the rest of the check-in.
export const CHECK_IN_EDIT_DAYS = 7;
export function checkInEditable(date: string, today: string = localDateStr()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const first = new Date(`${today}T00:00:00`);
  first.setDate(first.getDate() - CHECK_IN_EDIT_DAYS);
  return date >= localDateStr(first) && date <= today;
}

export function getCheckInHistory(ck: CheckInRows, clientId: number): CheckInHistory {
  const today = localDateStr();
  const series: CheckInSeries[] = [];
  // One Weight chart, of every weigh-in wherever it was logged (23 Oct, Alex: bodyWeightReadings), each on its day, in
  // the unit the client is asked in; kept with no phase running. The legacy field's own Weight chart goes.
  const weighIns = bodyWeightReadings(ck, clientId).filter((r) => r.date <= today);
  let weightKey: string | null = null;
  let weightOwnDays = new Set<string>();
  const weightPoints = (unit: string) => weighIns.map((r) => ({ date: r.date, value: weightIn(r, unit), at: r.at }));
  for (const cadence of ["daily", "weekly", "monthly"] as const) {
    const defs = metricsAsked(clientId, cadence);
    const entries = getMetricEntries(ck, defs.map((d) => d.id));
    for (const def of defs) {
      const isWeight = WEIGHT_NAME.test(def.name.trim());
      if (isWeight && weightKey) continue;
      const scaleMax = ratingScaleMax(def.unit);
      const mine = entries.filter((e) => e.metric_definition_id === def.id && e.value != null && e.period <= today);
      const points = isWeight ? weightPoints(def.unit) : mine.map((e) => ({ date: e.period, value: e.value!, at: e.logged_at ?? null })).sort((a, b) => (a.date < b.date ? -1 : 1));
      if (isWeight) {
        weightKey = `${cadence}${def.id}`;
        weightOwnDays = new Set(mine.map((e) => e.period));
      }
      const group = metricGroup(def.category);
      const gc = groupColour(group.key);
      series.push({
        key: `${cadence}${def.id}`,
        name: def.name,
        unit: scaleMax ? "" : def.unit,
        scaleMax,
        cadence,
        category: group.label,
        colour: gc.hex,
        colourRgb: gc.rgb,
        target: def.target ?? null,
        goodDirection: def.good_direction ?? "none",
        precision: scaleMax ? 0 : readingPrecision(points.map((p) => p.value)),
        points,
      });
    }
  }
  const fields = listMeasurementFields(clientId).filter(deployedToClient);
  const values = getMeasurementValues(fields.map((f) => f.id));
  for (const f of fields) {
    const isWeight = WEIGHT_NAME.test(f.name.trim());
    if (isWeight && weightKey) continue;
    if (isWeight) weightKey = `measurement${f.id}`;
    const points = isWeight
      ? weightPoints(f.unit)
      : values
          .filter((v) => v.field_id === f.id && v.value != null && v.date <= today)
          .map((v) => ({ date: v.date, value: v.value!, at: v.logged_at ?? null }))
          .sort((a, b) => (a.date < b.date ? -1 : 1));
    series.push({
      key: `measurement${f.id}`,
      name: f.name,
      unit: f.unit,
      scaleMax: null,
      cadence: "measurement",
      category: "Measurements",
      // Weight in its own Body blue wherever it is logged (3 Nov, Alex: blue over the goal's beige).
      colour: groupColour(isWeight ? "body" : "measurements").hex,
      colourRgb: groupColour(isWeight ? "body" : "measurements").rgb,
      target: null,
      precision: readingPrecision(points.map((p) => p.value)),
      points,
    });
  }
  // Nothing asks for Weight now (no phase running): the chart stays, as the newest Weight metric had it.
  if (!weightKey && weighIns.length > 0) {
    const def = listAllMetrics(clientId)
      .filter((m) => WEIGHT_NAME.test(m.name.trim()))
      .sort((a, b) => b.id - a.id)[0];
    const group = metricGroup(def?.category ?? "body");
    const gc = groupColour(group.key);
    const unit = def?.unit ?? "kg";
    const points = weightPoints(unit);
    weightKey = `weight${def?.id ?? 0}`;
    series.push({
      key: weightKey,
      name: def?.name ?? "Weight",
      unit,
      scaleMax: null,
      cadence: "measurement",
      category: group.label,
      colour: gc.hex,
      colourRgb: gc.rgb,
      target: def?.target ?? null,
      goodDirection: def?.good_direction ?? "none",
      precision: readingPrecision(points.map((p) => p.value)),
      points,
    });
  }
  // The weight goals ride on the Weight chart, wherever its readings came from (2 Nov, Alex), in its unit; an empty list
  // when there are none, so the chart knows it is the Weight one and offers Set a goal. Never as `target`, which would
  // draw the flat Goal line beside the plan.
  const weightSeries = weightKey ? series.find((s) => s.key === weightKey) : undefined;
  if (weightSeries) {
    const goals = getWeightGoalViews(ck, clientId, today);
    weightSeries.goals = [];
    if (goals.length) {
      const u = weightSeries.unit || "kg";
      const inU = (kg: number) => Math.round(weightInUnit(kg, "kg", u) * 10) / 10;
      const coachFirst = getCoachFirstName(clientId);
      const coachPhoto = getCoachProfile(coachIdOfClient(clientId) ?? 0)?.avatar_path ?? null;
      weightSeries.goals = goals.map((g) => ({
        id: g.id,
        target: inU(g.targetKg),
        byDate: g.byDate,
        start: inU(g.startKg),
        startDate: g.startDate,
        mine: g.addedBy === "client",
        setBy: g.addedBy === "client" ? "you" : coachFirst,
        byPhoto: coachPhoto,
        active: g.active,
        settled: g.settled,
        verdict: g.verdict,
        toGo: g.toGoKg == null ? null : inU(g.toGoKg),
        reachedOn: g.reachedOn,
        missedBy: g.missedByKg == null ? null : inU(g.missedByKg),
      }));
    }
  }

  // The Phase range (3 Nov, Alex: "the toggles the same as everywhere else"): from the live phase's first day.
  const startedOn = (p: { start_week: string } | null) => (p && p.start_week <= today ? p.start_week : null);
  const lifestyleStart = startedOn(getCurrentPhase(clientId, "lifestyle"));
  const weightStart = startedOn(getCurrentPhase(clientId, "nutrition") ?? getCurrentPhase(clientId, "training") ?? getCurrentPhase(clientId, "lifestyle"));
  for (const s of series) s.phaseStart = s === weightSeries ? weightStart : lifestyleStart;

  // The seven days before today, newest first: what was logged on each (a
  // weekly reading on the day it was saved), and the day as the form, to
  // change it while it is still in the feed (checkInEditable).
  const shown = (s: CheckInSeries, v: number) => (s.scaleMax ? `${v}/${s.scaleMax}` : `${v}${s.unit ? ` ${s.unit}` : ""}`);
  const days: CheckInFeedDay[] = [];
  for (let i = 1; i <= CHECK_IN_EDIT_DAYS; i++) {
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() - i);
    const date = localDateStr(d);
    const items: { name: string; value: string }[] = [];
    for (const s of series) {
      // The Weight chart's points are already on the day they were for (or sent).
      const p = s.key !== weightKey && (s.cadence === "weekly" || s.cadence === "monthly") ? s.points.find((x) => x.at && localDateStr(new Date(x.at)) === date) : s.points.find((x) => x.date === date);
      if (p) items.push({ name: s.name, value: shown(s, p.value) });
    }
    const note = [getCheckInNote(ck, clientId, "daily", date), getCheckInNote(ck, clientId, "measurements", date)].filter((n): n is string => !!n?.trim()).join("\n") || null;
    const daily = series.filter((s) => s.cadence === "daily" && !workoutFed(clientId, s.name));
    const edit = [
      checkInTrackerSection(ck, clientId, "daily", date, "Daily", ""),
      checkInTrackerSection(ck, clientId, "weekly", weekStart(date), "Weekly", "", (e) => e?.value != null && !!e.logged_at && localDateStr(new Date(e.logged_at)) === date),
      checkInTrackerSection(ck, clientId, "monthly", monthStart(date), "Monthly", "", (e) => e?.value != null && !!e.logged_at && localDateStr(new Date(e.logged_at)) === date),
      checkInMeasureSection(ck, clientId, date, true),
    ].filter((s): s is CheckInSection => s !== null);
    // A daily line is done by its own reading: a weigh-in sent elsewhere that day still leaves the daily Weight to fill in.
    days.push({ date, items, note, dailyTotal: daily.length, dailyDone: daily.filter((s) => (s.key === weightKey ? weightOwnDays.has(date) : s.points.some((x) => x.date === date))).length, edit });
  }
  return { series, days };
}

const checkInFmtDate = (iso: string) => dayWords(iso);

// A tracker metric's row: what's logged for the period, plus the most recent
// entry from any earlier period as the hint. `only` narrows it to some of the
// metrics (a past day's weekly readings: the ones sent on that day).
function checkInTrackerSection(
  ck: CheckInRows,
  clientId: number,
  frequency: "daily" | "weekly" | "monthly",
  period: string,
  label: string,
  intro: string,
  only?: (current: MetricEntry | undefined) => boolean
): CheckInSection | null {
  // What a workout's wrap-up answers is not asked here (metricFromWorkout).
  const all = metricsAsked(clientId, frequency).filter((d) => !workoutFed(clientId, d.name));
  const entries = getMetricEntries(ck, all.map((d) => d.id));
  const currentOf = (id: number) => entries.find((e) => e.metric_definition_id === id && e.period === period);
  const defs = only ? all.filter((d) => only(currentOf(d.id))) : all;
  if (defs.length === 0) return null;
  // A Weight row's last reading is the client's last weigh-in from anywhere (23 Oct, Alex): a new phase's Weight said
  // "First time" over a reading logged the day before under the old one.
  const weights = defs.some((d) => WEIGHT_NAME.test(d.name.trim())) ? bodyWeightReadings(ck, clientId) : [];
  const fedSince = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  return {
    id: frequency,
    label,
    intro,
    note: getCheckInNote(ck, clientId, frequency, period),
    metrics: defs.map((def) => {
      const current = currentOf(def.id);
      const isWeight = WEIGHT_NAME.test(def.name.trim());
      const weighIn = isWeight ? weights.filter((r) => r.date < period).at(-1) : undefined;
      // A day weighed under an earlier phase's Weight opens with that reading, as the feed shows it (23 Oct, the review).
      const sameDay = isWeight && current?.value == null ? weights.find((r) => r.date === period) : undefined;
      const previous = weighIn
        ? { value: weightIn(weighIn, def.unit), period: weighIn.date }
        : entries
            .filter((e) => e.metric_definition_id === def.id && e.period < period && e.value != null)
            .sort((a, b) => (a.period < b.period ? 1 : -1))[0];
      const scaleMax = ratingScaleMax(def.unit);
      return {
        id: String(def.id),
        name: def.name,
        unit: def.unit,
        step: scaleMax ? "1" : "0.1",
        value: current?.value != null ? String(current.value) : sameDay ? String(weightIn(sameDay, def.unit)) : "",
        hint: previous
          ? `${previous.value}${def.unit && !scaleMax ? ` ${def.unit}` : scaleMax ? `/${scaleMax}` : ""} on ${checkInFmtDate(previous.period)}`
          : null,
        scaleMax,
        last: previous?.value != null ? { value: previous.value, period: previous.period } : null,
        loggedAt: current?.logged_at ?? null,
        askAt: metricAskAt(def),
        category: def.category,
        // Filled by the phone (Apple Health / Health Connect): drawn live and not typed in (16 Nov, Alex: A of
        // docs/boards/auto-metric-mockup.html).
        live: current?.source === "health" && current.value != null,
        // One the phone could fill once Apple Health or Health Connect is connected (17 Nov, Alex): the pop-up says when
        // it isn't yet.
        phone: !!healthKindOf(def),
        // The phone has sent one lately (25 Nov, Alex: "I only have the means of tracking steps… the weight I will keep
        // putting manually"): a phone with no scale or sleep tracking never fills them, so they stay the client's to type.
        fed: entries.some((e) => e.metric_definition_id === def.id && e.source === "health" && e.value != null && (e.logged_at ?? e.period) >= fedSince),
      };
    }),
  };
}

// The coach's measurements for one date, the last date before it as the
// hint. Null without fields, or (onlyIfLogged, a past day's) with nothing
// measured that date. The old Weight box only while no Weight metric is asked
// (measureFieldsAskedOf); a past day's weigh-in in it still shows in the feed.
function checkInMeasureSection(ck: CheckInRows, clientId: number, date: string, onlyIfLogged = false): CheckInSection | null {
  const fields = measureFieldsAskedOf(clientId);
  if (fields.length === 0) return null;
  const values = getMeasurementValues(fields.map((f) => f.id));
  const valueAt = (fieldId: number, d: string) => values.find((v) => v.field_id === fieldId && v.date === d)?.value ?? null;
  if (onlyIfLogged && !fields.some((f) => valueAt(f.id, date) != null)) return null;
  // Each field's own last reading before the date (23 Oct): a day with only the waist taken left Weight with none.
  const previousOf = (fieldId: number) =>
    values.filter((v) => v.field_id === fieldId && v.value != null && v.date < date).sort((a, b) => (a.date < b.date ? 1 : -1))[0] ?? null;
  return {
    id: "measurements",
    note: getCheckInNote(ck, clientId, "measurements", date),
    label: "Measure",
    intro: "Same spots, same time of day: first thing, before food.",
    metrics: fields.map((f) => {
      const current = valueAt(f.id, date);
      const prev = previousOf(f.id);
      const previous = prev?.value ?? null;
      const previousDate = prev?.date ?? null;
      return {
        id: String(f.id),
        name: f.name,
        unit: f.unit,
        step: "0.1",
        value: current != null ? String(current) : "",
        hint: previous != null ? `${previous}${f.unit ? ` ${f.unit}` : ""} on ${checkInFmtDate(previousDate!)}` : null,
        scaleMax: null,
        last: previous != null ? { value: previous, period: previousDate! } : null,
        loggedAt: values.find((v) => v.field_id === f.id && v.date === date)?.logged_at ?? null,
        category: "measurements",
      };
    }),
  };
}

export function getCheckInSections(ck: CheckInRows, clientId: number): CheckInData {
  const today = localDateStr();
  const thisWeek = weekStart(today);
  const fmtDate = checkInFmtDate;

  const sections: CheckInSection[] = [];
  const daily = checkInTrackerSection(
    ck,
    clientId,
    "daily",
    today,
    "Daily",
    "What your coach asked you to log every day. Takes about twenty seconds."
  );
  if (daily) sections.push(daily);

  const weekly = checkInTrackerSection(ck, clientId, "weekly", thisWeek, "Weekly", "One entry covers the whole week.");
  if (weekly) sections.push(weekly);

  const monthly = checkInTrackerSection(ck, clientId, "monthly", monthStart(today), "Monthly", "One entry covers the whole month.");
  if (monthly) sections.push(monthly);

  // ---- Measurements ----
  const measure = checkInMeasureSection(ck, clientId, today);
  if (measure) sections.push(measure);

  // For the deltas below.
  const fields = listMeasurementFields(clientId).filter(deployedToClient);
  const measurementValues = getMeasurementValues(fields.map((f) => f.id));
  const dates = listMeasurementDates(clientId);
  const valueAt = (fieldId: number, date: string) =>
    measurementValues.find((v) => v.field_id === fieldId && v.date === date)?.value ?? null;

  // How far each measurement has moved since the current phase began.
  // Phase-to-date, not since the last check-in: a week apart, most of these
  // barely move, and the number the client actually cares about is the one
  // for the block of work they're in. The phase start is the coach's
  // goal_phase_start_date, falling back to when coaching began.
  //
  // Which direction counts as "good" isn't knowable for a coach-named field
  // (is a bigger chest good? depends on the goal), so deltas render neutral
  // rather than guessing — only the number and its sign are shown.
  const profile = getClientProfile(clientId);
  const phaseStart = profile.goal_phase_start_date || profile.coaching_start_date;
  // The first check-in from the phase onwards is the baseline; anything
  // earlier belongs to the phase before this one.
  const baselineDate = phaseStart ? dates.filter((d) => d >= phaseStart && d < today).sort()[0] ?? null : null;
  const latestDate = dates.filter((d) => d <= today).sort((a, b) => (a < b ? 1 : -1))[0] ?? null;

  const deltas: CheckInDelta[] =
    baselineDate == null || latestDate == null || latestDate === baselineDate
      ? []
      : fields
          .map((f) => {
            const now = valueAt(f.id, latestDate);
            const before = valueAt(f.id, baselineDate);
            if (now == null || before == null) return null;
            const diff = Math.round((now - before) * 10) / 10;
            return {
              name: f.name,
              value: `${diff > 0 ? "+" : diff < 0 ? "−" : ""}${Math.abs(diff)}`,
              unit: f.unit,
            };
          })
          .filter((d): d is CheckInDelta => d !== null);

  // "Fat loss · from Jun 15" — whichever halves we actually have.
  const phaseLabel =
    deltas.length === 0
      ? null
      : [effectiveGoalPhase(clientId, profile.goal_phase), baselineDate ? `from ${fmtDate(baselineDate)}` : null]
          .filter(Boolean)
          .join(" · ") || null;

  const cadence = getPhotoCadence(clientId);
  const photoPeriod = photoSheetForClient(clientId, today);
  // The angles the screen shows and the server takes (12 Nov): the one just finished asks only the ones it asked for,
  // so an angle added since is never due on it.
  const slots = photoPeriod
    ? photoSheetSlots(clientId, photoPeriod, photoPeriod === photoSheetFor(clientId, today))
    : listActivePhotoSlots(clientId);
  const uploads = listPhotoUploads(slots.map((s) => s.id));

  const photoSlots = slots.map((s) => ({
    id: s.id,
    label: s.label,
    src: uploads.find((u) => u.slot_id === s.id && u.period === photoPeriod)?.file_path ?? null,
  }));
  const unit = PHOTO_PERIOD_UNIT[cadence];

  return {
    sections,
    phaseLabel,
    deltas,
    photoSlots,
    photoPeriodLabel: unit,
    // Nothing to upload before the coach's first sheet date.
    photosDue: photoPeriod != null && photoSlots.length > 0 && photoSlots.some((p) => !p.src),
    // A set stays open until every photo is in, then the next one waits for its day (21 Oct, Alex).
    photosNextLabel: photoPeriod || getPhotoOpenPeriod(clientId)
      ? `All ${photoSlots.length} taken. The next set opens ${fmtDate(nextPhotoSheet(clientId, today) ?? today)}.`
      : `The first set opens ${fmtDate(nextPhotoSheet(clientId, today) ?? today)}.`,
  };
}

// ---- Coach activity log: "last update from your coach" on client Home,
// and the backing store for the client's Chat and Notifications screen ----

export type CoachActivityKind = "coach_note" | "report" | "programme" | "reminder" | "general";
// Where a notification's action link should take the client — the four
// bottom-nav tabs, or "chat" to open the chat/notifications panel itself.
export type CoachActivityActionTab = "home" | "training" | "nutrition" | "settings" | "chat" | "video" | "invoices" | "checkin";

export type { ClientNotification };

/** A note taken back: what it said was undone the same day (a target put back where the day began). */
export function dropCoachActivity(clientId: number, dedupeKey: string) {
  writeNote({ op: "drop", clientId, key: dedupeKey });
}

/**
 * The locked app's own push wins (19 Nov, Alex): a client let in whose app is still locked (no app_opened_at once every
 * client from before was swept open, lib/appLock.ts), or whose app opened by a phase or by the coach in the last 15 min,
 * gets "Your app is ready" and no second buzz for the programme or phase behind it. Before the sweep has run, never.
 */
const APP_READY_WINDOW_MS = 15 * 60_000;
function appReadyHoldsTheBuzz(clientId: number): boolean {
  const data = getData();
  if (!data.app_lock_swept) return false;
  const c = data.clients.find((x) => x.id === clientId);
  if (!c) return false;
  if (!c.app_opened_at) return true;
  if (c.app_opened_by !== "phase" && c.app_opened_by !== "coach") return false;
  const at = Date.parse(c.app_opened_at);
  return Number.isFinite(at) && Date.now() - at < APP_READY_WINDOW_MS;
}

export function logCoachActivity(
  clientId: number,
  message: string,
  opts: {
    kind: CoachActivityKind;
    actionTab?: CoachActivityActionTab;
    actionLabel?: string;
    // Which row on that tab to open — see CoachActivity.action_ref in db.ts.
    actionRef?: number;
    // Set only by lazily-generated entries (see applyDueClientReminders) so
    // a still-due condition doesn't spawn a fresh row on every request.
    dedupeKey?: string;
    // Whether it also goes to the lock screen. By default only a message,
    // something going live and a report do; a "general" note says true when
    // it is a real moment (a video reply, a call booked or moved, an invoice).
    // A small edit (a weight, a supplement) stays in the app: a buzz for every
    // tweak would get the app muted.
    push?: boolean;
    /**
     * A change's words ("Added Squat to Lower (week 5)"). With a dedupe key
     * that already has a row today, the words join that row's instead of
     * being dropped: "Updated your training: Added Squat to Lower (week 5) ·
     * Removed Lunge from Push (week 5)", unread again, and pointing at the
     * latest change.
     */
    mergeDetail?: string;
    /** With a dedupe key that already has a row: that row says this instead, unread again (a day's targets, from how the day began to now). */
    replace?: boolean;
    /** A coach message's note: the message it carries (every mode since 19 Nov; edits and deletes find it by this; NOTES_STORE=pg's backfill sets it on old notes). */
    messageId?: number;
  }
) {
  // The duplicate check, replace, merge and insert are the notes' door's since quest 7 (notes/apply.ts, the code moved
  // verbatim): applied to the store at once (memory), or queued and written once the store's save has it (NOTES_STORE=pg).
  const mode = !opts.dedupeKey ? "plain" : opts.replace ? "replace" : opts.mergeDetail ? "merge" : "keep";
  // Once only (19 Nov, Alex: "yes once only key"): a note with no key of its own that says exactly what one just said
  // (the same client, kind, words and place to open) within 10 s is the same action run again (a double click, a retry
  // after a dropped connection), so neither the note nor its buzz comes twice. Not a coach message: two "ok"s a second
  // apart are two messages, and a resent one is stopped by the chat's own once key.
  if (mode === "plain" && opts.kind !== "coach_note" && !noteOnce(clientId, message, opts)) return;
  writeNote(
    {
      op: "insert",
      mode,
      ...(opts.mergeDetail ? { detail: opts.mergeDetail } : {}),
      row: {
        id: 0,
        client_id: clientId,
        message,
        created_at: "",
        kind: opts.kind,
        read: false,
        action_tab: opts.actionTab ?? null,
        action_label: opts.actionLabel ?? null,
        action_ref: opts.actionRef ?? null,
        dedupe_key: opts.dedupeKey ?? null,
        ...(opts.messageId != null ? { message_id: opts.messageId } : {}),
      },
    },
    {
      // To the lock screen too, when the client has notifications on, for the
      // moments that are worth it (see opts.push). Never reminders: those are
      // made whenever someone happens to load a page, so their timing means
      // nothing and they would arrive at random hours. Worked out only for a row that goes in.
      push: () => {
        const worthABuzz = opts.push ?? (opts.kind === "coach_note" || opts.kind === "programme" || opts.kind === "report");
        if (opts.kind === "reminder" || !worthABuzz) return null;
        // One push for one moment (19 Nov, Alex: "your app is ready is deffo the more important one"): while the app is
        // locked, and for 15 min after it opens, only the coach's messages buzz; the rest goes to the bell alone.
        if (opts.kind !== "coach_note" && appReadyHoldsTheBuzz(clientId)) return null;
        const user = getData().users.find((u) => u.role === "client" && u.client_id === clientId);
        if (!user) return null;
        // The phone shows "Norcoach" and the icon above this already, so the
        // title says what kind of news it is and the body what happened.
        const coach = getCoachDisplayName(clientId);
        const title =
          opts.actionTab === "video" ? `${coach} replied to your video`
          : opts.kind === "coach_note" ? `Message from ${coach}`
          : opts.kind === "report" ? `New progress report from ${coach}`
          : opts.kind === "programme" ? `New program from ${coach}`
          : `Update from ${coach}`;
        // Tapped, it opens where the news is: the chat for a message (21 Oct: it opened whatever tab was last), else this
        // notification's own thing, as a tap on it in the list does (24 Oct, Alex: a session, an exercise, an invoice…).
        // The coach by name on the lock screen too, never "Your coach" (3 Nov, Alex: as the app's list reads it).
        const body = message.replace(/\byour coach\b/gi, () => coach.split(" ")[0]);
        // url null: this notification's own (`/client?n=<its id>`), filled in once the id is known.
        // Its Settings · Notifications group (19 Nov, Alex): off there, no push; in quiet hours, held (lib/push.ts).
        const group = groupOfNotification({ kind: opts.kind, action_tab: opts.actionTab ?? null, message, dedupe_key: opts.dedupeKey ?? null }) ?? "always";
        return { userId: user.id, title, body, url: opts.kind === "coach_note" ? "/client?open=messages" : null, tag: opts.dedupeKey, group };
      },
    }
  );
}

/**
 * The last keyless note of each thing in the last 10 s (logCoachActivity's once-only check): by the client, kind, tab
 * and ref it points at, what it said. A repeat is dropped only while it is still that thing's latest note, so a call
 * moved Tue, Wed and back to Tue inside 10 s still tells the client Tuesday. One process holds them.
 */
const NOTE_ONCE_MS = 10_000;
const g_noteOnce = globalThis as unknown as { __norcoachNoteOnce?: Map<string, { said: string; at: number }> };
function noteOnce(clientId: number, message: string, opts: { kind: CoachActivityKind; actionTab?: CoachActivityActionTab; actionLabel?: string; actionRef?: number }): boolean {
  const last = (g_noteOnce.__norcoachNoteOnce ??= new Map());
  const now = Date.now();
  for (const [k, v] of last) if (now - v.at >= NOTE_ONCE_MS) last.delete(k);
  const thing = JSON.stringify([clientId, opts.kind, opts.actionTab ?? null, opts.actionRef ?? null]);
  const said = JSON.stringify([message, opts.actionLabel ?? null]);
  if (last.get(thing)?.said === said) return false;
  last.set(thing, { said, at: now });
  return true;
}

/** The client's newest notifications, from the view their page fetched (notes/rows.ts fetchClientNotes). */
export function getNotifications(view: ClientNotes, clientId: number, limit = 50): ClientNotification[] {
  return view.newest(clientId, limit);
}

/** A notification read, by its id and the client it belongs to (markNotificationReadAction checks the owner first). */
export function markNotificationRead(id: number, clientId: number) {
  writeNote({ op: "read", clientId, id });
}

// Opening the coach's message feed reads every message at once.
export function markCoachNotesRead(clientId: number) {
  const data = getData();
  // The client has the chat open: what the coach sent reads Seen (27 Oct).
  const client = data.clients.find((c) => c.id === clientId);
  if (client) {
    client.chat_seen_by_client_at = localStamp();
    persist();
    chatChanged(clientId);
  }
  writeNote({ op: "readCoachNotes", clientId });
}

export function markAllNotificationsRead(clientId: number) {
  writeNote({ op: "readAll", clientId });
}

// Chat attachments: same "write to DATA_DIR/uploads, store the public path"
// pattern as savePhotoUpload — one file per message, kept under its own
// client-scoped folder so nothing collides across clients.
/** "a photo", "a voice message": what a message with no words is (22 Oct: "photo", as the chat lists name it). */
export function mediaWords(type: ChatMediaType | null): string {
  return type === "video" ? "a video" : type === "audio" ? "a voice message" : type === "file" ? "a file" : "a photo";
}

/** A new chat file's name, without its extension: a coach's chat review is written as it streams in (25 Oct). */
export function allocChatMediaName(tag?: string): string {
  return `${Date.now()}-${allocId("chat_media")}${tag ? `-${tag}` : ""}`;
}

/** A chat video's file replaced by its small web copy (25 Oct): every message that shows it, now the copy. */
export async function swapChatMedia(from: string, to: string): Promise<number> {
  let n = 0;
  for (const clientId of await swapPath(from, to, "w.swap")) {
    n++;
    chatChanged(clientId);
  }
  if (n) persist();
  return n;
}

export function saveChatMedia(clientId: number, buffer: Buffer, mimeType: string, originalName?: string | null): ChatMedia {
  const type: ChatMediaType = mimeType.startsWith("video/") ? "video" : mimeType.startsWith("audio/") ? "audio" : mimeType.startsWith("image/") ? "image" : "file";
  // The extension: a file keeps its own; a voice message says it is audio
  // (a .weba plays in <audio> where a .webm would be taken for a video).
  const own = (originalName ?? "").includes(".") ? (originalName ?? "").split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  const fromMime = (mimeType.split("/")[1] || "").split(";")[0].replace("jpeg", "jpg").replace("quicktime", "mov").replace("mpeg", "mp3").replace(/[^a-z0-9]/gi, "");
  const ext = type === "file" ? own || fromMime || "bin" : type === "audio" ? (fromMime === "webm" ? "weba" : fromMime === "mp4" ? "m4a" : fromMime || "weba") : own || fromMime || (type === "video" ? "mp4" : "jpg");
  const dir = path.join(DATA_DIR, "uploads", "chat", String(clientId));
  fs.mkdirSync(dir, { recursive: true });
  const filename = `${Date.now()}-${allocId("chat_media")}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return { path: `/uploads/chat/${clientId}/${filename}`, type, name: type === "file" ? originalName?.trim() || null : null };
}

// Progress reports are gone (18 Nov, Alex: "take away the whole report thing"): nothing writes, sends or shows one,
// and Norcoach uses no AI. What was made before stays stored (client_reports, report_templates and their sections
// in db.ts), in the export and in a client's erase, so no row is lost.

// ---- Phase timeline: the coach's "what block are we in, until when, and
// what comes after" view, one row per track, one bar per phase. Mirrors
// the planning sheet the coach kept before the app. ----

export type { ClientPhase, PhaseTrack } from "./db";

export const PHASE_TRACKS: { id: PhaseTrack; label: string }[] = [
  { id: "nutrition", label: "Nutrition" },
  { id: "training", label: "Training" },
  { id: "lifestyle", label: "Lifestyle" },
];

export function listClientPhases(clientId: number): ClientPhase[] {
  return getData()
    .client_phases.filter((p) => p.client_id === clientId)
    .sort((a, b) => (a.start_week < b.start_week ? -1 : a.start_week > b.start_week ? 1 : 0));
}

export function getPhaseById(phaseId: number): ClientPhase | null {
  return getData().client_phases.find((p) => p.id === phaseId) ?? null;
}

export function getClientIdForPhase(phaseId: number): number | null {
  return getData().client_phases.find((p) => p.id === phaseId)?.client_id ?? null;
}

// Weeks are snapped to their Monday so two phases entered on different
// weekdays still line up in whole-week columns.
// `programId`: for a training phase, an existing programme to be the plan
// for instead of a fresh draft.
/**
 * A phase's stored start_week and end_week from the dates the coach picked:
 * both snap to their week's Monday, so every phase runs in whole Monday-to-
 * Sunday weeks (21 Oct, Alex: nutrition and lifestyle too, as training always
 * did). `start` and `end` are any day of the first and last week (the last
 * day itself will do), so a last day mid-week keeps its whole week rather than
 * losing it. A phase saved on other days before then keeps them until it is
 * saved again.
 */
function phaseSpanFor(start: string, end: string): { first: string; last: string } {
  const a = weekStart(start);
  const b = weekStart(end);
  return a <= b ? { first: a, last: b } : { first: b, last: a };
}

export function addClientPhase(sr: SetRows, clientId: number, track: PhaseTrack, name: string, startDate: string, endDate: string, programId: number | null = null): ClientPhase {
  const data = getData();
  const { first, last } = phaseSpanFor(startDate, endDate);
  const phase: ClientPhase = {
    id: allocId("client_phases"),
    client_id: clientId,
    track,
    name: name.trim(),
    start_week: first,
    end_week: last,
    // Every phase starts as a draft, whichever track it is on: the coach
    // makes it, fills it in, and only then schedules it. A phase that
    // reached the client the moment it was named was the old way, and it
    // meant a half-built plan was already live.
    draft: true,
    // A lifestyle phase starts with check-in days of its own, unset: the
    // last phase's are not carried in.
    ...(track === "lifestyle" ? { check_in_day: null, monthly_check_in_day: null } : {}),
  };
  // A training phase is a programme: adding one on the Plan tab makes a
  // draft, named and sized to match, ready to build in the Training tab.
  if (track === "training" && programId == null) {
    const weeks = Math.max(1, Math.round((new Date(`${last}T00:00:00`).getTime() - new Date(`${first}T00:00:00`).getTime()) / (7 * 86400000)) + 1);
    const existingWeeks = listWeekNumbers(clientId);
    const startWeek = (existingWeeks.length > 0 ? Math.max(...existingWeeks) : 0) + 1;
    phase.program_id = createProgram(clientId, phase.name, weeks, startWeek).id;
  }
  // Its picture comes along from the track's last phase (28 Nov, Alex; carriedCover), so a new one never starts on the default.
  const cover = carriedCover(clientId, track, first);
  if (cover) phase.cover_path = cover;
  getData().client_phases.push(phase);
  persist();
  if (track === "training" && programId != null) linkPhaseToProgram(sr, phase.id, programId);
  return phase;
}

/**
 * The picture a new phase on a track starts with (28 Nov, Alex: "cover pics should always transfer to new phases so when
 * a new one starts it is not the defaults"): the cover of the latest phase on that track before it that has one, else
 * of the latest at all; none on the track, null (the default). Every way a phase is made comes through here
 * (addClientPhase: New phase on the Plan or a track's tab, a copy pasted; syncProgramPhase: a programme scheduled or put
 * live from Training), and one given its own picture afterwards keeps it. An uploaded cover is then one file two phases
 * show: replacing or removing it on one never takes it from the other (coverSharedElsewhere).
 */
export function carriedCover(clientId: number, track: PhaseTrack, start: string, exceptId?: number): string | null {
  const withCover = getData().client_phases.filter((p) => p.client_id === clientId && p.track === track && p.id !== exceptId && liveCover(p.cover_path));
  if (withCover.length === 0) return null;
  const before = withCover.filter((p) => p.start_week <= start);
  const latest = [...(before.length ? before : withCover)].sort((a, b) => (a.start_week < b.start_week ? 1 : a.start_week > b.start_week ? -1 : b.id - a.id))[0];
  return latest.cover_path ?? null;
}

const coverFileOf = (cover: string | null | undefined) => (cover?.startsWith("/uploads/phases/") ? cover.split("?")[0] : null);
/** Another phase shows this uploaded cover too (carried or copied): its file stays. */
function coverSharedElsewhere(phaseId: number, cover: string | null | undefined): boolean {
  const file = coverFileOf(cover);
  return !!file && getData().client_phases.some((p) => p.id !== phaseId && coverFileOf(p.cover_path) === file);
}

/**
 * Where a lift sits in a programme's plan, for a phase copied (29 Nov): its session's place in the week (day_of_week, as
 * Apply pairs sessions, so a session renamed is still the same one), the exercise and its variation, its rep range ("10-12"
 * and "10–12" alike, so a 10–12 row is only ever matched with a 10–12 row) and which of those in the session. Each row of
 * `days` to its key.
 */
function liftKeys(days: ProgramDay[], rowsOf: (dayId: number) => StoredAssignment[]): Map<StoredAssignment, string> {
  const out = new Map<StoredAssignment, string>();
  for (const day of days) {
    const seen = new Map<string, number>();
    for (const wa of rowsOf(day.id)) {
      const w = repWindow(wa.reps);
      const lift = `${wa.exercise_id}:${wa.variation_id ?? ""}|${w ? `${w.min}-${w.max}` : (wa.reps ?? "").trim().toLowerCase()}`;
      const nth = (seen.get(lift) ?? 0) + 1;
      seen.set(lift, nth);
      out.set(wa, `${day.day_of_week}|${lift}#${nth}`);
    }
  }
  return out;
}

/** A lift's latest weights in a programme (copyProgramInto): the coach's own figure in each lane and when it was typed. */
type LiftLatest = { kg: number | null; set_at: string | null; ruleFilled: boolean; gyms: Record<string, { kg: number; set_at: string | null }> };

/**
 * The weeks read in order, so the last wins. The home lane: the coach's own figure (coachKg: the one kept beside a raise,
 * else the weight), a blank one leaving the figure before it (a lane cleared in the last week is no reason to start the
 * copy blank), its stamp kept only while there is none; a blank of the coach's the rule fills from the sets (coach_kg
 * null) stays one for the rule to fill. The gyms: the latest row's alone, as a gym with no entry follows
 * the home weight; an entry the rule made (coach_kg null) is left for the rule to make again.
 */
function takeLatest(l: LiftLatest | undefined, wa: StoredAssignment): LiftLatest {
  const out: LiftLatest = l ?? { kg: null, set_at: null, ruleFilled: false, gyms: {} };
  const own = coachKg(wa, null);
  if (own != null) {
    out.kg = own;
    out.set_at = wa.target_set_at ?? null;
    out.ruleFilled = false;
  } else if (out.kg == null) {
    out.set_at = wa.target_set_at ?? out.set_at;
    out.ruleFilled = wa.coach_kg === null;
  }
  out.gyms = {};
  for (const [gym, e] of Object.entries(wa.gym_targets ?? {})) {
    const kg = e.coach_kg !== undefined ? e.coach_kg : e.kg;
    if (kg != null) out.gyms[gym] = { kg, set_at: e.set_at ?? null };
  }
  return out;
}

/**
 * A copied row's weights (29 Nov, Alex: "Start at latest"): the lift's latest in the original, the last week holding it
 * in the same session at the same rep range, each gym's lane the same, so every week of a rep range asks one figure and
 * Apply has no weight to carry. The coach's own figures, stamped with when they were typed, never a reset point: the
 * copy goes on from the original (copied_from, ruleProgram), so the rule's next pass raises it by what was lifted there
 * after them, as it raised the original (its last week's sets too), and takes a raise back as it would there.
 */
function latestWeights(wa: StoredAssignment, l: LiftLatest | undefined): StoredAssignment {
  if (!l) l = takeLatest(undefined, wa);
  const lanes = Object.entries(l.gyms);
  const row: StoredAssignment = {
    ...wa,
    target_weight_kg: l.kg,
    target_set_at: l.set_at,
    target_pinned: undefined,
    gym_targets: lanes.length ? Object.fromEntries(lanes.map(([gym, e]) => [gym, { kg: e.kg, set_at: e.set_at }])) : undefined,
  };
  delete row.coach_kg;
  if (l.kg == null && l.ruleFilled) row.coach_kg = null;
  return row;
}

/**
 * One programme's plan copied whole into another of the same client (28 Nov, a phase copied): week by week, every
 * session with its name and place, every exercise row with its figures (its weights the lift's latest: latestWeights),
 * notes, variation, substitutes, demo switch and custom columns, every cardio with its alternatives, the after-workout
 * questions, and the coach's Ask every session video asks. Nothing the client did: no sets, warm-ups, swaps, sets
 * taken off, picked gyms, answers or videos, and no one-off ask. The target programme's weeks are empty (a fresh draft),
 * so nothing is replaced. The copy goes on from the original for the weight rule (copied_from).
 */
function copyProgramInto(fromId: number, toId: number) {
  const data = getData();
  const from = data.training_programs.find((p) => p.id === fromId);
  const to = data.training_programs.find((p) => p.id === toId);
  if (!from || !to || from.client_id !== to.client_id || from.id === to.id) return;
  if (from.workout_questions) to.workout_questions = JSON.parse(JSON.stringify(from.workout_questions));
  data.cardio_entries = data.cardio_entries ?? [];
  const rowOf = new Map<number, number>();
  const now = new Date().toISOString();
  // The first original it goes on from, named once now, so a copy of a copy keeps it whatever becomes of the one between.
  const root = ruleProgram(from, data.training_programs);
  const first = data.training_programs.find((p) => p.id === root);
  to.copied_from = first && first.start_week < to.start_week ? first.id : from.id;
  const sourceDays = new Set(data.program_days.filter((pd) => pd.client_id === from.client_id && !pd.free && pd.week_number >= from.start_week && pd.week_number < from.start_week + from.total_weeks).map((pd) => pd.id));
  const byDay = new Map<number, StoredAssignment[]>();
  for (const wa of data.workout_assignments) {
    if (!sourceDays.has(wa.program_day_id)) continue;
    const list = byDay.get(wa.program_day_id);
    if (list) list.push(wa);
    else byDay.set(wa.program_day_id, [wa]);
  }
  for (const list of byDay.values()) list.sort((a, b) => a.order_index - b.order_index);
  const rowsOf = (dayId: number) => byDay.get(dayId) ?? [];
  // Each lift's latest in the original (latestWeights): the weeks read in order, so each lane's last figure wins.
  const keyOf = new Map<number, string>();
  const latest = new Map<string, LiftLatest>();
  for (let i = 0; i < from.total_weeks; i++) {
    for (const [wa, key] of liftKeys(getWeek(from.client_id, from.start_week + i), rowsOf)) {
      keyOf.set(wa.id, key);
      latest.set(key, takeLatest(latest.get(key), wa));
    }
  }
  for (let i = 0; i < Math.min(from.total_weeks, to.total_weeks); i++) {
    for (const day of getWeek(from.client_id, from.start_week + i)) {
      const copy: ProgramDay = { id: allocId("program_days"), client_id: to.client_id, week_number: to.start_week + i, day_of_week: day.day_of_week, label: day.label, status: to.status === "deployed" ? "published" : "draft", ...(day.is_rest ? { is_rest: true } : {}) };
      data.program_days.push(copy);
      for (const wa of rowsOf(day.id)) {
        const id = allocId("workout_assignments");
        rowOf.set(wa.id, id);
        const key = keyOf.get(wa.id);
        data.workout_assignments.push({ ...latestWeights(wa, key ? latest.get(key) : undefined), sets_removed: undefined, warmup_sets: undefined, swap: undefined, swap_set_ids: undefined, note_read: false, id, program_day_id: copy.id });
        for (const v of data.assignment_custom_values.filter((v) => v.workout_assignment_id === wa.id)) {
          data.assignment_custom_values.push({ ...v, id: allocId("assignment_custom_values"), workout_assignment_id: id });
        }
      }
      for (const c of data.cardio_entries.filter((c) => c.program_day_id === day.id).sort((a, b) => a.order_index - b.order_index)) {
        data.cardio_entries.push({ ...c, ...cardioFieldsCopy(c), alternatives: c.alternatives ? c.alternatives.map((a) => ({ ...a })) : undefined, swap: undefined, id: allocId("cardio_entries"), program_day_id: copy.id });
      }
    }
  }
  // The coach's Ask every session on a row comes too, as an ask still to answer; what the client sent stays with theirs.
  for (const r of data.video_requests.filter((r) => r.recurring && !r.from_client && r.client_id === from.client_id && rowOf.has(r.assignment_id))) {
    data.video_requests.push({ id: allocId("video_requests"), client_id: r.client_id, assignment_id: rowOf.get(r.assignment_id)!, note: r.note, requested_at: now, file_path: null, submitted_at: null, seen_at: null, recurring: true });
  }
  persist();
  // The rule's next pass raises the copy by what was lifted in the original since its weights were typed.
  markProgressClient(to.client_id);
}

export type PhaseCopyResult = { ok: true; id: number } | { ok: false; why: string };

/**
 * A phase copied whole as a new draft from the week of `start` (28 Nov, Alex: "fully copy the components of the phases";
 * A of docs/boards/phase-copy-mockup.html), as many weeks long as the original and named "{name} (copy)": a training
 * phase's programme (copyProgramInto), a nutrition phase's targets and note, a lifestyle phase's metrics and check-in
 * days, and on every track its objectives, its note to the client and its cover. Never what the client logged; a
 * training copy's weights start at each lift's latest in the original (latestWeights). Refused, with the fact, when it would start before this week or overlap another phase on its track;
 * an Indefinite one before it ends the week before, as New phase does.
 */
export async function copyPhaseAt(sr: SetRows, sourceId: number, start: string): Promise<PhaseCopyResult> {
  const data = getData();
  const src = data.client_phases.find((p) => p.id === sourceId);
  if (!src || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return { ok: false, why: "That phase no longer exists." };
  const first = weekStart(start);
  if (first < weekStart(localDateStr())) return { ok: false, why: "Pick this week or later." };
  const weeks = phaseWeeks(weekStart(src.start_week), weekStart(src.end_week));
  const lastMonday = addDaysIso(first, (weeks - 1) * 7);
  const clash = data.client_phases
    .filter((p) => p.client_id === src.client_id && p.track === src.track)
    .sort((a, b) => (a.start_week < b.start_week ? -1 : 1))
    .find((p) => weekStart(p.start_week) <= lastMonday && weekStart(p.end_week) >= first);
  if (clash) return { ok: false, why: `Overlaps ${clash.name}, ${dayMonth(clash.start_week)} – ${dayMonth(addDaysIso(weekStart(clash.end_week), 6))}.` };
  endOpenPhaseBefore(sr, src.client_id, src.track, first);
  const made = addClientPhase(sr, src.client_id, src.track, `${src.name} (copy)`, first, lastMonday, null);
  const row = data.client_phases.find((p) => p.id === made.id) ?? made;
  if (src.objectives?.length) row.objectives = [...src.objectives];
  if (liveCover(src.cover_path)) row.cover_path = src.cover_path;
  if (src.client_note) {
    row.client_note = src.client_note;
    row.client_note_at = new Date().toISOString();
  }
  if (src.nutrition) row.nutrition = JSON.parse(JSON.stringify(src.nutrition));
  if (src.track === "lifestyle") {
    if (src.check_in_day !== undefined) row.check_in_day = src.check_in_day;
    if (src.monthly_check_in_day !== undefined) row.monthly_check_in_day = src.monthly_check_in_day;
  }
  persist();
  if (src.track === "training" && src.program_id != null && row.program_id != null) copyProgramInto(src.program_id, row.program_id);
  if (src.track === "lifestyle") await copyPhaseMetrics(src.id, row.id, src.client_id, false);
  return { ok: true, id: row.id };
}

/** The coach's objectives for a phase, trimmed, blanks dropped, capped. */
export function setPhaseObjectives(phaseId: number, objectives: string[]) {
  const phase = getData().client_phases.find((p) => p.id === phaseId);
  if (!phase) return;
  phase.objectives = objectives
    .map((o) => o.trim().slice(0, PHASE_OBJECTIVE_CHARS))
    .filter(Boolean)
    .slice(0, PHASE_OBJECTIVES_MAX);
  persist();
}

/** The coach's note to the client on a phase (Training's); empty takes it off. */
export function setPhaseClientNote(phaseId: number, text: string) {
  const phase = getData().client_phases.find((p) => p.id === phaseId);
  if (!phase) return null;
  const clean = text.trim().slice(0, 1000);
  if (clean) {
    phase.client_note = clean;
    phase.client_note_at = new Date().toISOString();
  } else {
    delete phase.client_note;
    delete phase.client_note_at;
  }
  persist();
  return phase.client_id;
}

/** An uploaded cover. Returns the old path, for the storage bucket. */
export function savePhaseCover(phaseId: number, buffer: Buffer, mimeType: string): { saved: string; previous: string | null } | null {
  const phase = getData().client_phases.find((p) => p.id === phaseId);
  if (!phase) return null;
  const ext = (mimeType.split("/")[1] || "jpg").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "") || "jpg";
  const dir = path.join(DATA_DIR, "uploads", "phases", String(phase.client_id));
  fs.mkdirSync(dir, { recursive: true });
  const previous = phase.cover_path ?? null;
  // A picture another phase shows too (carried or copied, 28 Nov) stays as it is: every new one goes in a file of its own,
  // always a new name, so no upload ever writes over a file another phase may still show (its own old name, carried on).
  const shared = coverSharedElsewhere(phaseId, previous);
  const filename = `${phaseId}-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  const prevFile = previous?.startsWith("/uploads/phases/") ? previous.split("?")[0].split("/").pop() : null;
  if (prevFile && prevFile !== filename && !shared) {
    try {
      trashFile(path.join(dir, prevFile));
    } catch {
      /* already gone */
    }
  }
  const saved = `/uploads/phases/${phase.client_id}/${filename}?v=${Date.now()}`;
  phase.cover_path = saved;
  persist();
  return { saved, previous: previous?.startsWith("/uploads/") && !shared ? previous : null };
}

/** A stock cover, or none (null: the track's default). Returns an uploaded
    cover it replaced, for the storage bucket. */
export function setPhaseCoverPath(phaseId: number, cover: string | null): string | null {
  const phase = getData().client_phases.find((p) => p.id === phaseId);
  if (!phase) return null;
  const previous = phase.cover_path ?? null;
  phase.cover_path = cover;
  persist();
  if (!previous?.startsWith("/uploads/phases/") || coverSharedElsewhere(phaseId, previous)) return null;
  try {
    trashFile(path.join(DATA_DIR, previous.split("?")[0].slice(1)));
  } catch {
    /* already gone */
  }
  return previous;
}

// `adjustProgram`: for a phase that is a training programme, also make the
// programme the phase's length in weeks: add weeks at the end, or remove
// trailing weeks that have nothing logged in them. Without it the phase
// keeps the coach's dates and the programme is left as it is.
export function updateClientPhase(
  sr: SetRows,
  phaseId: number,
  track: PhaseTrack,
  name: string,
  startDate: string,
  endDate: string,
  adjustProgram = false
) {
  const data = getData();
  const phase = data.client_phases.find((p) => p.id === phaseId);
  if (!phase) return;
  const program = phase.program_id ? data.training_programs.find((p) => p.id === phase.program_id) : undefined;
  let { first: start, last: end } = phaseSpanFor(startDate, endDate);
  // A programme starts on its deploy week. Moving the phase's start moves
  // that week with it, unless the client has already trained in the
  // programme: then the start stays put and only the end can move.
  const anchor = program ? (program.status === "deployed" ? program.deployed_at : program.scheduled_at) : null;
  if (anchor && program) {
    const anchored = weekStart(localDayOf(anchor));
    // The new Monday at the same local time of day. The stamp is UTC, so
    // splicing the new date into it could land on the Tuesday.
    const was = new Date(anchor);
    const hm = (n: number) => String(n).padStart(2, "0");
    const onStart = (time = `${hm(was.getHours())}:${hm(was.getMinutes())}`) => new Date(`${start}T${time}:00`).toISOString();
    if (start !== anchored) {
      if (programLoggedWeekIndexes(sr, program.id).length > 0) start = anchored;
      else if (program.status === "deployed" && start > weekStart(localDateStr())) {
        // Moved into a later week: it is not running any more, it is
        // coming. Scheduled, so it goes live on that week by itself (from
        // the start of its Monday) and the programme running now stays the
        // live one.
        program.status = "draft";
        program.scheduled_at = onStart("00:00");
        program.deployed_at = null;
      } else if (program.status === "deployed") program.deployed_at = onStart();
      else program.scheduled_at = onStart();
    }
    if (end < start) end = start;
  }
  // A programme's phase stays on the training track; its name is the
  // programme's name, so a rename here renames the programme.
  phase.track = program ? "training" : track;
  phase.name = name.trim();
  phase.start_week = start;
  phase.end_week = end;
  persist();
  if (!program) return;
  program.name = phase.name || program.name;
  persist();
  if (!adjustProgram) return;
  const weeks = Math.max(1, Math.round((new Date(`${end}T00:00:00`).getTime() - new Date(`${start}T00:00:00`).getTime()) / (7 * 86400000)) + 1);
  if (weeks > program.total_weeks) {
    updateProgramTotalWeeks(sr, program.id, weeks);
  } else if (weeks < program.total_weeks) {
    // Trailing weeks go one at a time from the end, stopping at the first
    // that has logged sets: a week the client trained is never deleted.
    const logged = programLoggedWeekIndexes(sr, program.id);
    for (let i = program.total_weeks; i > weeks; i--) {
      if (logged.includes(i)) break;
      removeProgramWeek(sr, program.id, i);
    }
    // The phase follows the programme only as far as it could be trimmed.
    syncProgramPhase(sr, program.id);
  }
}

// 1-based indexes of the programme's weeks that have at least one logged set.
export function programLoggedWeekIndexes(sr: SetRows, programId: number): number[] {
  const data = getData();
  const program = data.training_programs.find((p) => p.id === programId);
  if (!program) return [];
  sr.needLogged("programLoggedWeekIndexes", program.client_id);
  // One pass over the sessions, rows and sets for every week (23 Oct, speed: it was three whole-store scans a week).
  const weeks = new Set<number>();
  for (let i = 1; i <= program.total_weeks; i++) weeks.add(program.start_week + i - 1);
  const weekOfDay = new Map<number, number>();
  for (const pd of data.program_days) if (pd.client_id === program.client_id && weeks.has(pd.week_number) && !weekOfDay.has(pd.id)) weekOfDay.set(pd.id, pd.week_number);
  const weekOfRow = new Map<number, number>();
  for (const wa of data.workout_assignments) {
    const week = weekOfDay.get(wa.program_day_id);
    if (week != null && !weekOfRow.has(wa.id)) weekOfRow.set(wa.id, week);
  }
  const logged = new Set<number>();
  for (const sl of sr.logs) {
    const week = weekOfRow.get(sl.workout_assignment_id);
    if (week != null) logged.add(week);
  }
  const out: number[] = [];
  for (let i = 1; i <= program.total_weeks; i++) if (logged.has(program.start_week + i - 1)) out.push(i);
  return out;
}

export function removeClientPhase(sr: SetRows, phaseId: number) {
  const data = getData();
  const phase = data.client_phases.find((p) => p.id === phaseId);
  if (!phase) return;
  data.client_phases = data.client_phases.filter((p) => p.id !== phaseId);
  persist();
  // Removing a programme's phase: an unbuilt draft goes with it, since it
  // only existed for the phase. Anything built, scheduled or live stays in
  // the Training tab, unlinked.
  if (phase.program_id) {
    const program = data.training_programs.find((p) => p.id === phase.program_id);
    // A live, scheduled or past programme would otherwise get its phase
    // straight back on the next page load (syncProgramPhase).
    if (program && (program.status === "deployed" || program.scheduled_at)) {
      program.phase_removed = true;
      persist();
    }
    if (program && program.status === "draft" && !program.scheduled_at) {
      const built = getWeek(program.client_id, program.start_week).some((d) => getAssignmentsForDay(d.id).length > 0) ||
        Array.from({ length: program.total_weeks }, (_, i) => program.start_week + i).some((w) =>
          getWeek(program.client_id, w).some((d) => getAssignmentsForDay(d.id).length > 0)
        );
      if (!built) removeProgram(sr, program.id);
    }
  }
}

// Keeps a programme's phase in step with the programme. A deployed or
// scheduled programme always has one, dated from its deploy or scheduled
// date and as long as its weeks. A plain draft only has one if it was made
// from the Plan tab, and then only the name follows.
// `dates` false keeps the phase's dates as the coach set them and only
// carries the name across (a rename); true re-derives them from the deploy
// week and the programme's length (deploy, schedule, weeks added/removed).
export function syncProgramPhase(sr: SetRows, programId: number, dates = true) {
  const data = getData();
  const program = data.training_programs.find((p) => p.id === programId);
  if (!program) return;
  const anchor = program.status === "deployed" ? program.deployed_at : program.scheduled_at;
  let phase = data.client_phases.find((p) => p.program_id === programId);
  const name = program.name?.trim() || "Untitled programme";
  if (phase && alignPhaseDraft(phase, program)) persist();
  if (!anchor || (!dates && phase)) {
    if (phase && phase.name !== name) {
      phase.name = name;
      persist();
    }
    return;
  }
  const start = weekStart(localDayOf(anchor));
  const endDate = new Date(`${start}T00:00:00`);
  endDate.setDate(endDate.getDate() + (program.total_weeks - 1) * 7);
  const end = localDateStr(endDate);
  if (!phase) {
    // The coach deleted it from the Plan tab; it stays deleted.
    if (program.phase_removed) return;
    phase = { id: allocId("client_phases"), client_id: program.client_id, track: "training", name, start_week: start, end_week: end, program_id: programId };
    // The track's last picture comes along (28 Nov, Alex; carriedCover).
    const cover = carriedCover(program.client_id, "training", start);
    if (cover) phase.cover_path = cover;
    data.client_phases.push(phase);
  } else {
    phase.track = "training";
    phase.name = name;
    phase.start_week = start;
    phase.end_week = end;
  }
  // Scheduled from the Training tab too (27 Oct, Alex): an Indefinite programme running before it ends the week before,
  // its weeks filled up to then (endOpenPhaseBefore), as a phase added on the Plan does.
  if (!phase.draft) endOpenPhaseBefore(sr, program.client_id, "training", start, phase.id);
  persist();
}

// A training phase is a draft exactly when its programme is one: not
// deployed and not scheduled. The client's plan and "the phase they are in"
// read the phase's flag, so it has to follow the programme both ways: off
// when the programme goes out, back on when a schedule is cancelled.
// Returns true when the flag changed.
function alignPhaseDraft(phase: ClientPhase, program: TrainingProgram): boolean {
  const draft = program.status !== "deployed" && !program.scheduled_at;
  if (!!phase.draft === draft) return false;
  if (draft) phase.draft = true;
  else delete phase.draft;
  return true;
}

// The phase a track is in this week, if any: what the client's Home line
// and the card's Goal / phase fact can read off instead of retyping.
export function getCurrentPhase(clientId: number, track: PhaseTrack): ClientPhase | null {
  const today = localDateStr();
  // A draft is the coach's alone, so it is never the phase anyone is in.
  return listClientPhases(clientId).find((p) => !p.draft && p.track === track && phaseCovers(p.start_week, p.end_week, today)) ?? null;
}

// Goal / phase as the app should show it: the nutrition phase running this
// week on the Plan tab wins, so a plan that goes from Bulk to Cut changes
// the card, the panel chip and the client's Home on the Monday it turns
// over. The hand-typed field is the fallback for clients without a plan.
export function effectiveGoalPhase(clientId: number, typed: string | null | undefined): string {
  return getCurrentPhase(clientId, "nutrition")?.name ?? typed ?? "";
}

// What the client's Home shows of the phase plan: the phase they are in on
// the nutrition track (the coach's headline), how many weeks it has left,
// what follows it, and, behind a chevron, every phase on every track with
// where "now" falls. Vertical and dated, since a week grid is too wide for
// a phone.
export type PlanPhaseView = {
  id: number;
  name: string;
  status: "past" | "now" | "next";
  rangeLabel: string;
  weeks: number;
  // Position on the plan's week strip: first column and how many it spans.
  startIndex: number;
  span: number;
  /** ISO Mondays of the phase's first and last week. */
  startWeek: string;
  endWeek: string;
};
export type PlanTrackView = { track: PhaseTrack; label: string; phases: PlanPhaseView[] };
// One column of the week strip. monthLabel is set on the first week of
// each month only, so the strip can print the month once above its weeks.
export type PlanWeekView = { monday: string; num: number; monthLabel: string | null; now: boolean };
export type ClientPlanView = {
  current: { name: string; weeksLeft: number; endLabel: string } | null;
  next: { name: string; startLabel: string } | null;
  tracks: PlanTrackView[];
  weeks: PlanWeekView[];
  nowIndex: number;
  /** Server-local date, so the phone's day maths agree with the server's. */
  today: string;
};

export function getClientPlanView(clientId: number): ClientPlanView | null {
  // Draft phases stay off the client's phone until the coach deploys them.
  const phases = listClientPhases(clientId).filter((p) => !p.draft);
  if (phases.length === 0) return null;
  const week = weekStart(localDateStr());
  const weeksBetween = (a: string, b: string) =>
    Math.round((new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime()) / (7 * 86400000));
  const endOfWeek = (monday: string) => {
    const d = new Date(`${monday}T00:00:00`);
    d.setDate(d.getDate() + 6);
    return localDateStr(d);
  };
  const short = (s: string) => dayWords(s);
  const addWeeks = (monday: string, n: number) => {
    const d = new Date(`${monday}T00:00:00`);
    d.setDate(d.getDate() + n * 7);
    return localDateStr(d);
  };

  // The strip starts at last week, so the client sees one week of context
  // and then everything ahead, out to the last phase the coach has set.
  // Phases that began earlier are clipped to that edge; their label still
  // says their full length.
  const first = addWeeks(week, -1);
  // Columns are weeks; a phase that starts or ends mid-week fills the weeks it touches.
  let last = phases.map((p) => weekStart(phaseLastDay(p.end_week))).reduce((a, b) => (a > b ? a : b));
  if (last < week) last = week;
  const count = weeksBetween(first, last) + 1;
  let lastMonth = "";
  const weeks: PlanWeekView[] = Array.from({ length: count }, (_, i) => {
    const monday = addWeeks(first, i);
    const d = new Date(`${monday}T00:00:00`);
    const thursday = new Date(d);
    thursday.setDate(d.getDate() + 3);
    const jan1 = new Date(thursday.getFullYear(), 0, 1);
    const num = Math.floor((thursday.getTime() - jan1.getTime()) / 86400000 / 7) + 1;
    const month = monthWords(d, { short: true, year: false });
    const monthLabel = month !== lastMonth ? month : null;
    lastMonth = month;
    return { monday, num, monthLabel, now: monday === week };
  });

  const today = localDateStr();
  const view = (p: ClientPhase): PlanPhaseView => {
    const fromWeek = weekStart(p.start_week);
    const toWeek = weekStart(phaseLastDay(p.end_week));
    return {
    id: p.id,
    name: p.name,
    status: phaseLastDay(p.end_week) < today ? "past" : p.start_week > today ? "next" : "now",
    rangeLabel: `${short(p.start_week)} – ${short(endOfWeek(p.end_week))}`,
    weeks: phaseWeeks(p.start_week, p.end_week),
    startIndex: Math.max(0, weeksBetween(first, fromWeek)),
    span: weeksBetween(fromWeek < first ? first : fromWeek, toWeek) + 1,
    startWeek: p.start_week,
    endWeek: p.end_week,
    };
  };

  // Headline track: nutrition if it has phases, else whichever track does.
  const headlineTrack =
    PHASE_TRACKS.find((t) => t.id === "nutrition" && phases.some((p) => p.track === "nutrition"))?.id ??
    PHASE_TRACKS.find((t) => phases.some((p) => p.track === t.id))!.id;
  const onTrack = phases.filter((p) => p.track === headlineTrack);
  const currentPhase = onTrack.find((p) => phaseCovers(p.start_week, p.end_week, today)) ?? null;
  const nextPhase = onTrack.find((p) => p.start_week > (currentPhase ? phaseLastDay(currentPhase.end_week) : today)) ?? null;

  return {
    current: currentPhase
      ? { name: currentPhase.name, weeksLeft: phaseWeeks(today, currentPhase.end_week), endLabel: short(endOfWeek(currentPhase.end_week)) }
      : null,
    next: nextPhase ? { name: nextPhase.name, startLabel: short(nextPhase.start_week) } : null,
    // Phases that ended before last week are history and stay off the phone.
    tracks: PHASE_TRACKS.map((t) => ({
      track: t.id,
      label: t.label,
      phases: phases.filter((p) => p.track === t.id && phaseLastDay(p.end_week) >= first).map(view),
    })).filter(
      (t) => t.phases.length > 0
    ),
    weeks,
    nowIndex: weeksBetween(first, week),
    today,
  };
}

// ---- Calorie log: the client's own daily kcal, reported on the Nutrition
// tab. A single number per day, kept separate from the check-in metrics
// because it belongs with the targets it is measured against. ----

export type { CalorieLog } from "./db";

/** Each day's calories, newest first (10 Nov, Alex: the diary's Log button gone): the diary's total where food was logged,
    else a figure typed or pushed before. */
export function listCalorieDays(rows: FoodRows, clientId: number, limit = 30): CalorieLog[] {
  rows.need("listCalorieDays", clientId, "all", ["entries", "calories", "days"]);
  const days = new Map<string, CalorieLog>();
  for (const c of rows.calories) if (c.client_id === clientId) days.set(c.date, c);
  const food = new Map<string, number>();
  for (const e of rows.entries) if (e.client_id === clientId) food.set(e.date, (food.get(e.date) ?? 0) + (Number(e.kcal) || 0));
  for (const [date, kcal] of food) {
    const log = days.get(date);
    days.set(date, { ...(log ?? { id: 0, client_id: clientId, date, logged_at: date }), kcal: Math.round(kcal), day_type: foodDayType(rows, clientId, date) } as CalorieLog);
  }
  return [...days.values()].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, limit);
}

export function getCalorieLog(rows: FoodRows, clientId: number, date: string): CalorieLog | null {
  rows.need("getCalorieLog", clientId, { dates: [date] }, ["calories"]);
  return rows.calories.find((c) => c.client_id === clientId && c.date === date) ?? null;
}

// Most recent first.
export function listCalorieLogs(rows: FoodRows, clientId: number, limit = 30): CalorieLog[] {
  rows.need("listCalorieLogs", clientId, "all", ["calories"]);
  return rows.calories
    .filter((c) => c.client_id === clientId)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, limit);
}

// null clears the day.
// `note` and `dayType` left undefined keep what the day already has.
export function setCalorieLog(
  box: FoodBox,
  clientId: number,
  date: string,
  kcal: number | null,
  note: string | null | undefined = undefined,
  dayType: "training" | "rest" | undefined = undefined,
  source: "diary" | null | undefined = undefined
) {
  box.need("setCalorieLog", clientId, { dates: [date] }, ["calories"]);
  const data = box;
  const existing = data.calories.find((c) => c.client_id === clientId && c.date === date);
  if (kcal == null) {
    if (existing) data.calories = data.calories.filter((c) => c !== existing);
  } else if (existing) {
    existing.kcal = kcal;
    existing.logged_at = new Date().toISOString();
    if (note !== undefined) existing.note = note;
    if (dayType !== undefined) existing.day_type = dayType;
    if (source !== undefined) existing.source = source;
  } else {
    data.calories.push({
      id: box.alloc("calories"),
      client_id: clientId,
      date,
      kcal,
      logged_at: new Date().toISOString(),
      note: note ?? null,
      ...(dayType ? { day_type: dayType } : {}),
      ...(source ? { source } : {}),
    });
  }
  box.persist();
}

// ---- Check-in notes: the client's own words beside the numbers ----

export function setCheckInNote(box: CheckInBox, clientId: number, kind: CheckInNote["kind"], period: string, text: string) {
  const clean = text.trim();
  // Inside what the write loaded (quest 9), so the note is never added a second time.
  box.noteInReach(kind, period);
  const existing = box.notes.find((n) => n.client_id === clientId && n.kind === kind && n.period === period);
  if (!clean) {
    if (existing) box.notes = box.notes.filter((n) => n !== existing);
  } else if (existing) {
    existing.text = clean;
    existing.created_at = new Date().toISOString();
  } else {
    box.notes.push({ id: box.alloc("notes"), client_id: clientId, kind, period, text: clean, created_at: new Date().toISOString() });
  }
  box.persist();
}

// ---- The client's own exercise notes ----------------------------------

/** exercise_id -> note text, for one client at one gym (null: no gyms, or home). */
export function getClientExerciseNotes(clientId: number, gymId: number | null = null): Map<number, string> {
  const home = homeGymId(clientId);
  const want = gymId ?? home;
  const out = new Map<number, string>();
  for (const n of getData().client_exercise_notes ?? []) {
    if (n.client_id === clientId && (n.gym_id ?? home) === want) out.set(n.exercise_id, n.text);
  }
  return out;
}

export function setClientExerciseNote(clientId: number, exerciseId: number, text: string, gymId: number | null = null) {
  const data = getData();
  if (!data.client_exercise_notes) data.client_exercise_notes = [];
  const home = homeGymId(clientId);
  const want = gymId ?? home;
  const clean = text.trim();
  const existing = data.client_exercise_notes.find(
    (n) => n.client_id === clientId && n.exercise_id === exerciseId && (n.gym_id ?? home) === want
  );
  if (!clean) {
    if (existing) data.client_exercise_notes = data.client_exercise_notes.filter((n) => n !== existing);
  } else if (existing) {
    existing.text = clean;
    existing.updated_at = new Date().toISOString();
  } else {
    data.client_exercise_notes.push({ id: allocId("client_exercise_notes"), client_id: clientId, exercise_id: exerciseId, text: clean, updated_at: new Date().toISOString(), gym_id: want });
  }
  persist();
}

// ---- Gyms ---------------------------------------------------------------
// See ClientGym in db.ts for the model.

/** The client's gyms, oldest first; the removed ones only when asked. */
export function listClientGyms(clientId: number, includeArchived = false): ClientGym[] {
  return (getData().client_gyms ?? [])
    .filter((g) => g.client_id === clientId && (includeArchived || !g.archived))
    .sort((a, b) => a.id - b.id);
}

/** The gym the coach made home, else the first the client had; null without gyms. */
export function homeGymId(clientId: number): number | null {
  const gyms = listClientGyms(clientId, true);
  return (gyms.find((g) => g.is_home) ?? gyms[0])?.id ?? null;
}

/**
 * A draft phase, named and dated, goes out: scheduled when it starts in a
 * later week, live when its start week has already come. The same step on
 * every track — nutrition, lifestyle and training alike — so "scheduled"
 * means one thing to a coach wherever they are standing.
 *
 * A training phase's length is its programme's, so its weeks come from the
 * builder rather than from here; the start is still the coach's to pick.
 */
export function schedulePhase(sr: SetRows, phaseId: number, name: string, startDate: string, endDate: string): boolean {
  const data = getData();
  const phase = data.client_phases.find((p) => p.id === phaseId);
  if (!phase) return false;
  const { first, last } = phaseSpanFor(startDate, endDate);
  phase.name = name.trim() || phase.name;
  phase.start_week = first;
  phase.end_week = last;
  delete phase.draft;
  persist();
  const live = phase.start_week <= localDateStr();
  const program = phase.program_id ? data.training_programs.find((p) => p.id === phase.program_id) : null;
  if (program) {
    // The phase's name is the programme's; the sync below reads it back.
    if (name.trim()) program.name = name.trim();
    if (program.status !== "deployed") {
      // A draft programme goes out with its phase: from its first Monday
      // when that is a later week, now when that week has come. Scheduling
      // only the phase left the programme a draft on the Training tab.
      if (live) deployProgram(sr, program.id);
      else scheduleProgramDeploy(sr, program.id, new Date(`${phase.start_week}T00:00:00`).toISOString());
      return live;
    }
    // A programme keeps its length; what moves is when it begins.
    syncProgramPhase(sr, program.id, false);
  }
  if (live) {
    const where = { nutrition: "nutrition", training: "training", lifestyle: "home" } as const;
    logCoachActivity(phase.client_id, `Your coach set a new ${phase.track} phase${phase.name ? `: ${phase.name}` : ""}`, {
      kind: "programme",
      actionTab: where[phase.track] ?? "home",
      actionLabel: "Take a look",
      actionRef: phase.id,
    });
  }
  return live;
}

/**
 * A draft (or scheduled) phase goes live now, whatever dates it had: it
 * starts this week and keeps its length, up to the week before the next
 * phase already set on the track, so the two never overlap. The phase
 * running on the track makes room: it ends last week, or goes back to a
 * draft if it only started this week. A training phase is its programme,
 * which is deployed now (the programme running before becomes a past one:
 * its phase ends last week). Returns false for an unnamed programme.
 */
export function deployPhaseNow(sr: SetRows, phaseId: number): boolean {
  const data = getData();
  const phase = data.client_phases.find((p) => p.id === phaseId);
  if (!phase) return false;
  const program = phase.program_id ? data.training_programs.find((p) => p.id === phase.program_id) : null;
  if (program && !program.name?.trim()) return false;
  // From this week's Monday, every track (21 Oct, Alex: phases run in whole
  // weeks, see phaseSpanFor).
  const from = weekStart(localDateStr());
  const shift = (day: string, days: number) => {
    const d = new Date(`${day}T00:00:00`);
    d.setDate(d.getDate() + days);
    return localDateStr(d);
  };
  const sameTrack = data.client_phases.filter(
    (o) => o.id !== phase.id && o.client_id === phase.client_id && o.track === phase.track && !o.draft
  );
  for (const other of sameTrack) {
    if (!phaseCovers(other.start_week, other.end_week, from)) continue;
    // The running one ends the day before.
    if (other.start_week < from) other.end_week = endWeekFor(shift(from, -1));
    // A programme that went out this week stays out; the new one is simply
    // the latest to have started.
    else if (!other.program_id) other.draft = true;
  }
  if (program) {
    persist();
    deployProgram(sr, program.id);
    return true;
  }
  // Same length in whole weeks, up to the day before the next phase already set.
  const days = Math.ceil(phaseDays(phase.start_week, phase.end_week) / 7) * 7;
  const next = sameTrack.filter((o) => !o.draft && o.start_week > from).map((o) => o.start_week).sort()[0];
  let lastDay = shift(from, days - 1);
  if (next && lastDay >= next) lastDay = shift(next, -1);
  phase.start_week = from;
  phase.end_week = endWeekFor(lastDay);
  delete phase.draft;
  persist();
  const where = { nutrition: "nutrition", training: "training", lifestyle: "home" } as const;
  logCoachActivity(
    phase.client_id,
    phase.track === "nutrition"
      ? `Your coach set new nutrition targets${phase.name ? `: ${phase.name}` : ""}. Check them out`
      : `Your coach set a new ${phase.track} phase${phase.name ? `: ${phase.name}` : ""}`,
    {
      kind: "programme",
      actionTab: where[phase.track] ?? "home",
      actionLabel: phase.track === "nutrition" ? "See your targets" : "Take a look",
      actionRef: phase.id,
    }
  );
  return true;
}

/**
 * Why a draft can't go out yet: there is nothing in it for the client.
 * A programme with no exercises or cardio, nutrition with no targets, a
 * lifestyle phase asking for no metrics. Null when it has content (or is not
 * a draft at all).
 */
export function phaseEmptyReason(phaseId: number): string | null {
  const data = getData();
  const phase = data.client_phases.find((p) => p.id === phaseId);
  if (!phase) return null;
  const program = phase.program_id ? data.training_programs.find((p) => p.id === phase.program_id) : null;
  const isDraft = program ? program.status !== "deployed" && !program.scheduled_at : !!phase.draft;
  if (!isDraft) return null;
  return phaseContentGap(phaseId);
}

/**
 * What a phase still lacks for the client, whatever its state (20 Oct: the
 * Plan's warning sign on a bar): no sessions, no targets, no metrics asked.
 * Null when it has content. phaseEmptyReason is this, for drafts only.
 */
export function phaseContentGap(phaseId: number): string | null {
  const data = getData();
  const phase = data.client_phases.find((p) => p.id === phaseId);
  if (!phase) return null;
  const program = phase.program_id ? data.training_programs.find((p) => p.id === phase.program_id) : null;
  if (phase.track === "training") return program ? programEmptyReason(program.id) : "Nothing in it yet: add its sessions on the Training tab first.";
  if (phase.track === "nutrition") {
    // Its own targets, training or rest day; or none of its own and the
    // client's plan to fall back on, which is what the client then sees (5
    // Oct: only the training day counted, so a phase on the client's plan,
    // or with rest-day targets only, could never go live).
    const kcalOf = (t?: { protein?: number | null; carbs?: number | null; fats?: number | null } | null) => (t ? (t.protein ?? 0) * 4 + (t.carbs ?? 0) * 4 + (t.fats ?? 0) * 9 : 0);
    const own = kcalOf(phase.nutrition?.day_targets.training) > 0 || kcalOf(phase.nutrition?.day_targets.rest) > 0;
    const plan = getNutritionGoalsSummary(phase.client_id);
    return own || (plan.trainingKcal ?? 0) > 0 || (plan.restKcal ?? 0) > 0 ? null : "Nothing in it yet: set its targets on the Nutrition tab first.";
  }
  // What its Lifestyle tab lists (metricOnPhase), so the tab and this never disagree (1 Nov, Alex).
  const asks = data.metric_definitions.some((m) => m.client_id === phase.client_id && !m.retired_at && metricOnPhase(m, phase.id));
  return asks ? null : "Nothing in it yet: add the metrics it asks for on the Lifestyle tab first.";
}

/** A programme with no exercise or cardio in any of its weeks: why it can't go out. */
export function programEmptyReason(programId: number): string | null {
  const data = getData();
  const program = data.training_programs.find((p) => p.id === programId);
  if (!program) return null;
  const dayIds = new Set(
    data.program_days
      .filter((d) => d.client_id === program.client_id && d.week_number >= program.start_week && d.week_number < program.start_week + program.total_weeks)
      .map((d) => d.id)
  );
  const built = data.workout_assignments.some((a) => dayIds.has(a.program_day_id)) || (data.cardio_entries ?? []).some((c) => dayIds.has(c.program_day_id));
  return built ? null : "Nothing in it yet: add its sessions on the Training tab first.";
}

/** Back to a draft. Only before the client has been in it. */
export function unschedulePhase(phaseId: number): boolean {
  const phase = getData().client_phases.find((p) => p.id === phaseId);
  if (!phase || phase.draft) return false;
  if (phase.start_week <= localDateStr()) return false;
  phase.draft = true;
  persist();
  return true;
}

/**
 * Makes a gym the home gym. The home gym's weights are target_weight_kg,
 * and sets, notes and exercise goals with no gym on them are the home
 * gym's, so the old home's are pinned to it first and the new home's
 * weights move into target_weight_kg. A new home that had no weight of its
 * own was already starting from that figure, so it keeps it.
 */
export function setHomeGym(sr: SetRows, gymId: number) {
  const data = getData();
  const gym = data.client_gyms.find((g) => g.id === gymId && !g.archived);
  if (!gym) return;
  const clientId = gym.client_id;
  const oldHome = homeGymId(clientId);
  if (oldHome == null || oldHome === gymId) return;

  // Not a rogue session's: with no gym on a set, it was at none, not at home.
  const dayIds = new Set(data.program_days.filter((pd) => pd.client_id === clientId && !isRogue(pd)).map((pd) => pd.id));
  const assignments = data.workout_assignments.filter((wa) => dayIds.has(wa.program_day_id));
  const assignmentIds = new Set(assignments.map((wa) => wa.id));
  sr.need("setHomeGym", clientId);
  // The sets' gyms through the door (quest 10, sets/rows.ts pinSetGyms): memory today's line on the store; pg the pin kept
  // in memory with the rest of this change (every fetch reads it into the sets), its UPDATE on the client's chain after
  // the save.
  pinSetGyms("w.set.homeGym", clientId, assignmentIds, oldHome);
  for (const n of data.client_exercise_notes) if (n.client_id === clientId && n.gym_id == null) n.gym_id = oldHome;
  for (const g of data.client_goals) {
    if (g.client_id === clientId && g.tracked_by?.kind === "exercise" && g.tracked_by.gymId == null) g.tracked_by = { ...g.tracked_by, gymId: oldHome };
  }
  // The sets by row, read once (a scan of every set a row was quadratic on a client with years of them).
  const bestThere = new Map<number, number>();
  for (const sl of sr.logs) {
    if (sl.gym_id !== gymId || sl.weight_kg == null || !assignmentIds.has(sl.workout_assignment_id)) continue;
    bestThere.set(sl.workout_assignment_id, Math.max(bestThere.get(sl.workout_assignment_id) ?? -Infinity, sl.weight_kg));
  }
  // Each row's weights move lanes in one place (lib/targetRule.ts moveHome): a week trained at the new home before it
  // had a weight of its own was its first visit there, and what was lifted is that week's weight, as the coach's own.
  for (const wa of assignments) moveHome(wa, oldHome, gymId, bestThere.get(wa.id) ?? null);
  for (const g of data.client_gyms) if (g.client_id === clientId) g.is_home = g.id === gymId;
  // Every lane the rule reads moved (runProgressPass).
  markProgressClient(clientId);
  persist();
}

export function getClientIdForGym(gymId: number): number | null {
  return (getData().client_gyms ?? []).find((g) => g.id === gymId)?.client_id ?? null;
}

/** A gym's picture on its badge (17 Oct, like a profile picture). Back with the new path and the one it replaced. */
export function saveGymLogo(gymId: number, buffer: Buffer, mimeType: string): { saved: string; previous: string | null } | null {
  const gym = (getData().client_gyms ?? []).find((g) => g.id === gymId);
  if (!gym) return null;
  const ext = (mimeType.split("/")[1] || "jpg").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "") || "jpg";
  const dir = path.join(DATA_DIR, "uploads", "gyms", String(gym.client_id));
  fs.mkdirSync(dir, { recursive: true });
  const filename = `${gym.id}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  const previous = gym.logo_path ?? null;
  const old = previous?.split("?")[0].split("/").pop();
  if (old && old !== filename) {
    try {
      trashFile(path.join(dir, old));
    } catch {
      /* already gone */
    }
  }
  gym.logo_path = `/uploads/gyms/${gym.client_id}/${filename}?v=${Date.now()}`;
  persist();
  return { saved: gym.logo_path, previous };
}

/** Adds a gym, or brings back a removed one of the same name. */
export function addClientGym(sr: SetRows, clientId: number, name: string, color?: string, kind?: ClientGym["kind"], once = false): ClientGym | null {
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 40);
  if (!clean) return null;
  const data = getData();
  const same = listClientGyms(clientId, true).find((g) => !gymGone(g) && g.name.toLowerCase() === clean.toLowerCase());
  if (same) {
    // Named under Just this once, a deleted gym is that one visit: no weights move (9 Nov).
    if (same.archived && once) {
      same.archived = false;
      delete same.archived_at;
      same.once = true;
    } else if (same.archived) restoreClientGym(sr, same.id);
    if (color) same.color = color;
    if (kind) same.kind = kind;
    // Added as a regular gym, a gym trained at once becomes one; picked once again, a regular gym stays one.
    if (!once) delete same.once;
    persist();
    return same;
  }
  const gym: ClientGym = { id: allocId("client_gyms"), client_id: clientId, name: clean, created_at: new Date().toISOString(), last_used_at: null, archived: false, ...(color ? { color } : {}), ...(kind ? { kind } : {}), ...(once ? { once: true } : {}) };
  data.client_gyms.push(gym);
  takeHomeFromDeleted(sr, gym);
  persist();
  return gym;
}

/**
 * Hides a gym from the pickers. Its sets, weights and notes stay. Removing
 * the home gym hands home to the next gym first, so the Weight figure goes
 * on being a gym still in use and the removed gym keeps its own weights.
 */
export function removeClientGym(sr: SetRows, gymId: number) {
  const gym = (getData().client_gyms ?? []).find((g) => g.id === gymId);
  if (!gym) return;
  // Never a gym trained at once (9 Nov): it is never planned for, so it can't be home.
  const others = listClientGyms(gym.client_id).filter((g) => g.id !== gymId && !g.once);
  // The home gym going: the most used of the rest takes over (15 Oct). It remembers who took over, so bringing it back
  // makes it home again (9 Nov, Alex: a slip on the main gym).
  if (homeGymId(gym.client_id) === gymId && others.length > 0) {
    const stats = gymSessionStats(sr, gym.client_id);
    const next = [...others].sort((a, b) => (stats.get(b.id)?.sessions ?? 0) - (stats.get(a.id)?.sessions ?? 0) || a.id - b.id)[0];
    setHomeGym(sr, next.id);
    gym.home_to = next.id;
  }
  gym.archived = true;
  gym.archived_at = new Date().toISOString();
  persist();
}

/** How long a deleted gym can be brought back (9 Nov, Alex). After it the gym is gone from the client's app for good; what
 *  was trained there stays in the history, and on the coach's side under its name. */
const GYM_KEPT_MS = 30 * 86400000;
const gymGone = (g: ClientGym) => !!g.archived && !!g.archived_at && Date.now() - Date.parse(g.archived_at) > GYM_KEPT_MS;

/** Home left on a deleted gym (it went with no regular gym to hand over to): the next regular gym takes it. */
function takeHomeFromDeleted(sr: SetRows, gym: ClientGym) {
  if (gym.once || gym.archived) return;
  const home = homeGymId(gym.client_id);
  if (home != null && home !== gym.id && listClientGyms(gym.client_id, true).find((g) => g.id === home)?.archived) setHomeGym(sr, gym.id);
}

/** A deleted gym back in the picker (9 Nov, Alex), with its weights, sets and picture as they were; home again when it was
 *  home and the gym that took over still is. */
export function restoreClientGym(sr: SetRows, gymId: number): boolean {
  const gym = (getData().client_gyms ?? []).find((g) => g.id === gymId);
  if (!gym || gymGone(gym)) return false;
  gym.archived = false;
  delete gym.archived_at;
  const handedTo = gym.home_to;
  delete gym.home_to;
  if (handedTo != null && homeGymId(gym.client_id) === handedTo) {
    setHomeGym(sr, gym.id);
    // The gym that stood in held the home weight only because it was home: where it is the same figure it follows home
    // again, so a slip undone leaves no frozen copies.
    const data = getData();
    const days = new Set(data.program_days.filter((pd) => pd.client_id === gym.client_id).map((pd) => pd.id));
    for (const wa of data.workout_assignments) {
      const e = wa.gym_targets?.[handedTo];
      if (!days.has(wa.program_day_id) || !e || e.pinned || e.kg !== wa.target_weight_kg) continue;
      const rest = { ...wa.gym_targets };
      delete rest[handedTo];
      wa.gym_targets = rest;
    }
    markProgressClient(gym.client_id);
  } else takeHomeFromDeleted(sr, gym);
  persist();
  return true;
}

/** The gym's name, colour and type, from its page in Settings (9 Nov, Alex). Back with why not, or null once saved. */
export function updateClientGym(sr: SetRows, gymId: number, name: string, color?: ClientGym["color"], kind?: ClientGym["kind"]): string | null {
  const gym = (getData().client_gyms ?? []).find((g) => g.id === gymId);
  if (!gym) return "Couldn't save the gym.";
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 40);
  if (clean.length < 2) return "Give the gym a name.";
  // A deleted gym that holds nothing isn't listed anywhere, so it holds no name either.
  const stats = gymSessionStats(sr, gym.client_id);
  if (listClientGyms(gym.client_id, true).some((g) => g.id !== gymId && g.name.toLowerCase() === clean.toLowerCase() && !gymGone(g) && (!g.archived || (stats.get(g.id)?.sessions ?? 0) > 0))) return `You already have a gym called ${clean}`;
  gym.name = clean;
  if (color) gym.color = color;
  if (kind) gym.kind = kind;
  persist();
  return null;
}

/** Which gym each of a client's sessions was at: the gym of its first set (no gym on a set is the home gym's), else, for a
 *  finished session with only cardio done, the gym picked for it. A rogue session counts at the gym it was at (9 Nov, Alex),
 *  and one from before it asked which gym, at none. */
function sessionGyms(sr: SetRows, clientId: number) {
  const data = getData();
  sr.need("sessionGyms", clientId);
  const home = homeGymId(clientId);
  const days = new Map(data.program_days.filter((pd) => pd.client_id === clientId).map((pd) => [pd.id, pd]));
  const dayOf = new Map(data.workout_assignments.filter((wa) => days.has(wa.program_day_id)).map((wa) => [wa.id, wa.program_day_id]));
  const dayGym = new Map<number, number>();
  for (const sl of sr.logs) {
    const d = dayOf.get(sl.workout_assignment_id);
    if (d == null || dayGym.has(d)) continue;
    const pd = days.get(d)!;
    const g = isRogue(pd) ? sl.gym_id ?? pd.gym_id ?? null : sl.gym_id ?? home;
    if (g != null) dayGym.set(d, g);
  }
  const entryDay = new Map((data.cardio_entries ?? []).filter((c) => days.has(c.program_day_id)).map((c) => [c.id, c.program_day_id]));
  const cardioDone = new Set(sr.ticks.flatMap((l) => (entryDay.has(l.cardio_entry_id) ? [entryDay.get(l.cardio_entry_id)!] : [])));
  for (const pd of days.values()) if (!dayGym.has(pd.id) && pd.gym_id != null && pd.session_ended_at && cardioDone.has(pd.id)) dayGym.set(pd.id, pd.gym_id);
  return { home, days, dayGym };
}

/** A gym's page in Settings (9 Nov, Alex: "how many times we have worked out there and how many sets and how much time"). */
export type GymDashboard = {
  id: number;
  name: string;
  color: string | null;
  kind: NonNullable<ClientGym["kind"]>;
  logo: string | null;
  home: boolean;
  once: boolean;
  deleted: boolean;
  sessions: number;
  /** Working sets there: with reps or a weight, warm-ups apart. */
  sets: number;
  minutes: number;
  /** The first session there, YYYY-MM-DD; null, none yet. */
  since: string | null;
  /** Up to the last six months since the first session, oldest first. */
  months: { month: string; sessions: number }[];
  /** The three exercises with the most sets there, as done (a swap counts as what replaced it). */
  top: { name: string; sets: number }[];
};

/** A session running longer than this was left open, not trained: its time counts for nothing. */
const LONGEST_SESSION_MIN = 6 * 60;

/** Every gym for Settings: home first, then the most trained at; those trained at once, then deleted, after them. A deleted
 *  or once-only gym with nothing trained there is left out. */
export function gymDashboards(sr: SetRows, clientId: number): GymDashboard[] {
  const data = getData();
  const { home, days, dayGym } = sessionGyms(sr, clientId);
  const gyms = listClientGyms(clientId, true);
  const rows = new Map(data.workout_assignments.filter((wa) => days.has(wa.program_day_id)).map((wa) => [wa.id, wa]));
  const library = new Map(data.exercises.map((e) => [e.id, e.name]));
  // A swapped row's sets are the substitute's, as Home's and the Training tab's read them.
  const doneName = (wa: (typeof data.workout_assignments)[number]) => {
    const swapped = wa.swap ? ((wa.swap.library_exercise_id != null ? library.get(wa.swap.library_exercise_id) : null) ?? wa.swap.custom_name) : null;
    return swapped ?? library.get(wa.exercise_id) ?? wa.custom_name ?? "Exercise";
  };
  const sets = new Map<number, number>();
  const byExercise = new Map<number, Map<string, number>>();
  const firstLog = new Map<number, string>();
  for (const sl of sr.logs) {
    const wa = rows.get(sl.workout_assignment_id);
    if (!wa) continue;
    const had = firstLog.get(wa.program_day_id);
    if (!had || sl.logged_at < had) firstLog.set(wa.program_day_id, sl.logged_at);
    if (!((sl.reps ?? 0) > 0 || (sl.weight_kg ?? 0) > 0)) continue;
    const onDay = days.get(wa.program_day_id)!;
    const g = isRogue(onDay) ? sl.gym_id ?? onDay.gym_id ?? null : sl.gym_id ?? home;
    if (g == null) continue;
    sets.set(g, (sets.get(g) ?? 0) + 1);
    const names = byExercise.get(g) ?? new Map<string, number>();
    const name = doneName(wa);
    names.set(name, (names.get(name) ?? 0) + 1);
    byExercise.set(g, names);
  }
  const sessions = new Map<number, number>();
  const minutes = new Map<number, number>();
  const trainedOn = new Map<number, string[]>();
  for (const [dayId, g] of dayGym) {
    const pd = days.get(dayId)!;
    sessions.set(g, (sessions.get(g) ?? 0) + 1);
    const at = pd.session_started_at ?? pd.session_ended_at ?? firstLog.get(dayId);
    if (at) trainedOn.set(g, [...(trainedOn.get(g) ?? []), localDateStr(new Date(at))]);
    if (pd.session_started_at && pd.session_ended_at) {
      // Its own time, less any time it sat ended before being continued (2 Dec, Alex).
      const m = Math.round(sessionActiveMs(pd) / 60000);
      if (m > 0 && m <= LONGEST_SESSION_MIN) minutes.set(g, (minutes.get(g) ?? 0) + m);
    }
  }
  const thisMonth = localDateStr().slice(0, 7);
  const monthsOf = (dates: string[], endsNow: boolean) => {
    if (!dates.length) return [];
    const sorted = [...dates].sort();
    const first = sorted[0].slice(0, 7);
    const end = endsNow ? thisMonth : sorted[sorted.length - 1].slice(0, 7);
    const out: { month: string; sessions: number }[] = [];
    let y = Number(end.slice(0, 4));
    let m = Number(end.slice(5, 7));
    for (let i = 0; i < 6; i++) {
      const month = `${y}-${String(m).padStart(2, "0")}`;
      if (month < first) break;
      out.unshift({ month, sessions: dates.filter((d) => d.startsWith(month)).length });
      if (--m === 0) {
        m = 12;
        y -= 1;
      }
    }
    return out;
  };
  const place = (g: GymDashboard) => (g.deleted ? 3 : g.once ? 2 : g.home ? 0 : 1);
  return gyms
    .filter((g) => !gymGone(g) && ((!g.archived && !g.once) || (sessions.get(g.id) ?? 0) > 0 || (sets.get(g.id) ?? 0) > 0))
    .map((g): GymDashboard => {
      const dates = trainedOn.get(g.id) ?? [];
      return {
        id: g.id,
        name: g.name,
        color: g.color ?? null,
        kind: g.kind ?? "gym",
        logo: g.logo_path ?? null,
        home: g.id === home && !g.archived,
        once: !!g.once,
        deleted: !!g.archived,
        sessions: sessions.get(g.id) ?? 0,
        sets: sets.get(g.id) ?? 0,
        minutes: minutes.get(g.id) ?? 0,
        since: dates.length ? [...dates].sort()[0] : null,
        months: monthsOf(dates, !g.archived && !g.once),
        top: [...(byExercise.get(g.id) ?? new Map<string, number>())]
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .slice(0, 3)
          .map(([name, n]) => ({ name, sets: n })),
      };
    })
    .sort((a, b) => place(a) - place(b) || b.sessions - a.sessions || a.id - b.id);
}

/** For the picker's rows (13 Oct): sessions trained at each gym, and when the last was. A day counts for the gym of its sets. */
export function gymSessionStats(sr: SetRows, clientId: number): Map<number, { sessions: number; lastUsedAt: string | null; /** Sessions in the last 56 days (15 Oct, the coach's gyms pop-up). */ sessions8w: number }> {
  const since = new Date(Date.now() - 56 * 86400000).toISOString();
  const { days, dayGym } = sessionGyms(sr, clientId);
  const out = new Map<number, { sessions: number; lastUsedAt: string | null; sessions8w: number }>();
  for (const [d, g] of dayGym) {
    const pd = days.get(d)!;
    const at = pd.session_started_at ?? pd.session_ended_at ?? null;
    const row = out.get(g) ?? { sessions: 0, lastUsedAt: null, sessions8w: 0 };
    row.sessions += 1;
    if (at && at >= since) row.sessions8w += 1;
    if (at && (!row.lastUsedAt || at > row.lastUsedAt)) row.lastUsedAt = at;
    out.set(g, row);
  }
  for (const g of listClientGyms(clientId, true)) {
    const row = out.get(g.id) ?? { sessions: 0, lastUsedAt: null, sessions8w: 0 };
    if (g.last_used_at && (!row.lastUsedAt || g.last_used_at > row.lastUsedAt)) row.lastUsedAt = g.last_used_at;
    out.set(g.id, row);
  }
  return out;
}

/** The gym a new session starts on: the one picked most recently. */
export function currentGymId(clientId: number): number | null {
  // A gym trained at once is never where the next session starts (6 Nov, Alex).
  const regular = listClientGyms(clientId).filter((g) => !g.once);
  const gyms = regular.length ? regular : listClientGyms(clientId);
  if (gyms.length === 0) return null;
  const used = gyms.filter((g) => g.last_used_at).sort((a, b) => (a.last_used_at! < b.last_used_at! ? 1 : -1));
  return (used[0] ?? gyms.find((g) => g.id === homeGymId(clientId)) ?? gyms[0]).id;
}

/** Where a day was trained: the gym of its sets, else the current gym. */
export function dayGymId(sr: SetRows, programDayId: number): number | null {
  const data = getData();
  const day = data.program_days.find((pd) => pd.id === programDayId);
  if (!day) return null;
  const home = homeGymId(day.client_id);
  if (home == null) return null;
  const ids = new Set(data.workout_assignments.filter((wa) => wa.program_day_id === day.id).map((wa) => wa.id));
  sr.needRows("dayGymId", ids);
  const log = sr.logs.find((sl) => ids.has(sl.workout_assignment_id));
  // Picked and nothing logged yet: the gym picked, so a gym trained at once holds for its own session (6 Nov, Alex).
  const picked = day.gym_id != null && (data.client_gyms ?? []).some((g) => g.id === day.gym_id && !g.archived) ? day.gym_id : null;
  return log ? log.gym_id ?? home : picked ?? currentGymId(day.client_id);
}

/** The weight target on this prescription at this gym. */
export function targetAtGym(wa: WorkoutAssignment, gymId: number | null, home: number | null): number | null {
  if (gymId == null || gymId === home) return wa.target_weight_kg;
  return wa.gym_targets?.[gymId]?.kg ?? wa.target_weight_kg;
}

/**
 * The client picked a gym for a session. It becomes the gym new sessions
 * start on, and sets already logged that day move to it (a wrong pick is
 * usually noticed after the first set), with the weights worked out again.
 */
export async function pickGymForDay(programDayId: number, gymId: number): Promise<void> {
  const data = getData();
  const day = data.program_days.find((pd) => pd.id === programDayId);
  const gym = (data.client_gyms ?? []).find((g) => g.id === gymId);
  if (!day || !gym || gym.client_id !== day.client_id) return;
  const memoryPart = () => {
    gym.last_used_at = new Date().toISOString();
    day.gym_id = gymId;
    // Sets moving gym move lanes: the rule reads the client's exercises again on its next pass (runProgressPass).
    markProgressClient(day.client_id);
  };
  const ids = data.workout_assignments.filter((wa) => wa.program_day_id === day.id).map((wa) => wa.id);
  // The day's sets through the door (quest 10): memory today's lines in order; pg the sets' gym first, then the day's gym
  // and the rule after the commit (the phone sends the pick again on a crash between; a value, so it lands once).
  const reach = () => {
    const rows = new Set(ids);
    for (const id of ids) {
      const wa = data.workout_assignments.find((x) => x.id === id);
      if (wa) for (const r of progressReach(wa)) rows.add(r);
    }
    return [...rows];
  };
  await writeSets(
    "w.set.gym",
    day.client_id,
    reach,
    (box) => {
      if (!SETS_PG) memoryPart();
      const moved = new Set<number>();
      for (const sl of box.logs) {
        if (ids.includes(sl.workout_assignment_id) && sl.gym_id !== gymId) {
          sl.gym_id = gymId;
          moved.add(sl.workout_assignment_id);
        }
      }
      box.persist();
      return moved;
    },
    {
      afterCommit: (moved, view) => {
        if (SETS_PG) {
          memoryPart();
          persist();
        }
        moved.forEach((id) => progressTargetFromLogs(view, id));
      },
    }
  );
}

/**
 * The warm-up the client did the last time they had this exercise: the
 * latest earlier session of theirs with warm-up sets on it. What this
 * week's warm-up starts from. Only where the same lift was done (28 Oct, Alex: a 10 kg warm-up came back on a 130 kg
 * press): a session where it was swapped holds the substitute's warm-up, and another variation is another lift.
 */
export function getLastWarmupSets(assignmentId: number, here?: { sr: SetRows; gymId: number | null }): { weight_kg: number | null; reps: number | null }[] {
  const data = getData();
  const wa = data.workout_assignments.find((x) => x.id === assignmentId);
  const day = wa && data.program_days.find((pd) => pd.id === wa.program_day_id);
  if (!wa || !day || wa.exercise_id === 0 || isRogue(day)) return [];
  // Each gym its own (4 Dec, as last time's sets): a warm-up done at another gym is another machine's. A session's
  // gym is where its sets of the lift were logged, else the gym picked for it, else home.
  const home = homeGymId(day.client_id);
  const gymOf = new Map<number, number | null>();
  if (here?.gymId != null) for (const h of exerciseHistoryFor(here.sr, assignmentId)) gymOf.set(h.day.id, h.logs[0]?.gym_id ?? home);
  const elsewhere = (pd: ProgramDay) => here?.gymId != null && (gymOf.get(pd.id) ?? pd.gym_id ?? home) !== here.gymId;
  const days = new Map(data.program_days.filter((pd) => pd.client_id === day.client_id).map((pd) => [pd.id, pd]));
  const at = planAt;
  let best: { when: number; sets: { weight_kg: number | null; reps: number | null }[] } | null = null;
  for (const other of data.workout_assignments) {
    if (other.exercise_id !== wa.exercise_id || !other.warmup_sets?.length || other.swap || (other.variation_id ?? null) !== (wa.variation_id ?? null)) continue;
    const pd = days.get(other.program_day_id);
    if (!pd || at(pd) >= at(day) || elsewhere(pd)) continue;
    if (!best || at(pd) > best.when) best = { when: at(pd), sets: other.warmup_sets };
  }
  return best?.sets ?? [];
}

/** The client's warm-up sets on an exercise; an empty list clears them. */
export function setWarmupSets(assignmentId: number, sets: { weight_kg: number | null; reps: number | null }[]) {
  const wa = getData().workout_assignments.find((x) => x.id === assignmentId);
  if (!wa) return;
  const num = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? v : null);
  const clean = sets
    .slice(0, 8)
    .map((s) => ({ weight_kg: num(s?.weight_kg, 2000), reps: num(s?.reps, 1000) }))
    .filter((s) => s.weight_kg != null || s.reps != null);
  if (clean.length) wa.warmup_sets = clean;
  else delete wa.warmup_sets;
  persist();
}

// ---- The client's session on the app: begun, ended, discarded ----------

/** How long a session has been trained, in ms (2 Dec, Alex: Continue workout picks the clock up where it stopped): its
    end (or `nowMs` while it goes) less its start, less the time it sat ended before being continued; never below 0.
    NaN with no start, or no end and no `nowMs`. One rule for every duration on the coach's side and the client's. */
export function sessionActiveMs(day: { session_started_at?: string | null; session_ended_at?: string | null; session_paused_ms?: number | null }, nowMs?: number): number {
  const start = day.session_started_at ? stampMs(day.session_started_at) : NaN;
  const end = day.session_ended_at ? stampMs(day.session_ended_at) : nowMs ?? NaN;
  if (!Number.isFinite(start) || !Number.isFinite(end)) return NaN;
  return Math.max(0, end - start - Math.max(0, day.session_paused_ms ?? 0));
}

/** The stamp that dates a finished session: its end, or for one continued (2 Dec, Alex: Continue workout, often to fix
    a figure days later) its start, so it stays on the day it was trained. */
export function sessionDayStamp(day: { session_started_at?: string | null; session_ended_at?: string | null; session_resumed_at?: string | null }): string | null {
  return day.session_resumed_at && day.session_started_at ? day.session_started_at : day.session_ended_at ?? null;
}

/** The moment a session's clock counts from: its start, moved on by the time it sat ended (the lock-screen pill's). */
export function sessionClockStartMs(day: { session_started_at?: string | null; session_paused_ms?: number | null }): number {
  const start = day.session_started_at ? stampMs(day.session_started_at) : NaN;
  return start + Math.max(0, day.session_paused_ms ?? 0);
}

/** The session this client is in the middle of, if any: begun and not ended. */
export function liveSessionFor(clientId: number): { id: number; label: string; startedAt: string; pausedMs: number; week: number } | null {
  const data = getData();
  const day = data.program_days.find((pd) => pd.client_id === clientId && pd.session_started_at && !pd.session_ended_at);
  if (!day) return null;
  // Numbered as the Training list numbers it (3 Nov, Alex: the list said Session 2 was live, this pill Session 3): among
  // the week's sessions with something in them, an empty day or a rogue session not counted.
  const shown = getPublishedWeek(clientId, day.week_number).filter((pd) => !pd.free && (getAssignmentsForDay(pd.id).length > 0 || listCardioForDay(pd.id).length > 0));
  const idx = shown.findIndex((pd) => pd.id === day.id);
  return { id: day.id, label: isRogue(day) ? "Rogue session" : day.label || `Session ${idx + 1}`, startedAt: day.session_started_at!, pausedMs: Math.max(0, day.session_paused_ms ?? 0), week: day.week_number };
}

// A session begun and forgotten (13 Oct, Roziena): its clock ran for days,
// no other session could start ("Finish FullBody first"), and once its week
// was behind her there was no way to reach it to end it. No workout lasts
// twelve hours: past that it is over, ended at its last set, or, with
// nothing logged, as if never begun. Runs on every request, like the rest
// of applyDueProgramDeployments.
const STALE_SESSION_MS = 12 * 3600000;

/** What a session holds, each as epoch ms (the stamps are the server's local time, stampMs): its start, its sets, its
    cardio ticked and its photos or videos sent. One rule for the 12 h end and the "still going" reminder (19 Nov, Alex). */
function sessionStamps(sr: SetRows, day: ProgramDay) {
  const data = getData();
  const ids = new Set(data.workout_assignments.filter((wa) => wa.program_day_id === day.id).map((wa) => wa.id));
  sr.needRows("sessionStamps", ids);
  const sets = sr.logs.filter((sl) => ids.has(sl.workout_assignment_id)).map((sl) => stampMs(sl.logged_at)).filter(Number.isFinite);
  const cardioIds = new Set(listCardioForDay(day.id).map((c) => c.id));
  sr.needTicks("sessionStamps", [day.id]);
  const cardio = sr.ticks.filter((l) => cardioIds.has(l.cardio_entry_id)).map((l) => stampMs(l.done_at));
  const media = (data.video_requests ?? []).filter((r) => ids.has(r.assignment_id) && !!r.file_path);
  const clips = media.map((r) => (r.submitted_at ? stampMs(r.submitted_at) : NaN)).filter(Number.isFinite);
  return { started: day.session_started_at ? stampMs(day.session_started_at) : NaN, sets, cardio, cardioDone: cardio.length > 0, sentMedia: media.length > 0, clips };
}

/** The last thing done in a session (19 Nov, Alex: "I forget to complete the workout"): the latest of its start, its last
    set, its last cardio ticked and its last clip sent, as epoch ms; NaN when it has no start. With the set count. */
export function sessionLastActivityMs(sr: SetRows, day: ProgramDay): { lastMs: number; lastSetMs: number; sets: number } {
  const s = sessionStamps(sr, day);
  const lastSetMs = s.sets.length ? Math.max(...s.sets) : NaN;
  if (!Number.isFinite(s.started)) return { lastMs: NaN, lastSetMs, sets: s.sets.length };
  // Continued (2 Dec, Alex): that is something done, so a session continued and then forgotten is reminded again.
  const resumed = day.session_resumed_at ? stampMs(day.session_resumed_at) : NaN;
  return { lastMs: Math.max(s.started, ...(Number.isFinite(resumed) ? [resumed] : []), ...s.sets, ...s.cardio.filter(Number.isFinite), ...s.clips), lastSetMs, sets: s.sets.length };
}

/** Every session begun and not ended, any client (19 Nov, Alex: the workout reminder). */
export function liveSessionDays(): Data["program_days"] {
  return getData().program_days.filter((pd) => pd.client_id != null && !!pd.session_started_at && !pd.session_ended_at);
}

/**
 * `sr`: every live session's sets (sets/rows.ts fetchLiveSessionSets). Memory mode runs every line at once, as before (the
 * promise is done when it is handed back). With SETS_STORE=pg an empty session's discard is one transaction each, after
 * the loop, that looks again under the client's lock and does nothing when a set came in meanwhile (the promise waits).
 */
export function endStaleSessions(sr: SetRows): Promise<void> {
  const data = getData();
  const now = Date.now();
  const later: number[] = [];
  for (const day of [...data.program_days]) {
    if (!day.session_started_at || day.session_ended_at) continue;
    const started = stampMs(day.session_started_at);
    // Twelve hours of the session's own time (2 Dec, Alex: Continue workout): a session continued a day later is not over
    // the moment it is continued; the time it sat ended doesn't count.
    if (!Number.isFinite(started) || now - sessionClockStartMs(day) < STALE_SESSION_MS) continue;
    const resumed = day.session_resumed_at ? stampMs(day.session_resumed_at) : NaN;
    // A photo or video sent from it is something done: the session ends rather than vanishing with it. One continued
    // was ended once, so it ends again (its note and answers kept), never as if never begun.
    const { sets: logged, cardioDone, sentMedia } = sessionStamps(sr, day);
    if (logged.length === 0 && !cardioDone && !sentMedia && !Number.isFinite(resumed)) {
      if (SETS_PG) later.push(day.id);
      // Memory mode: every line of it runs at once, as before (a throw in it is said, not left unhandled).
      else void discardSession(day.id).catch((e) => console.error("[sessions] the 12 h discard failed:", e instanceof Error ? e.message : e));
      continue;
    }
    // At its last set, never before it was last continued (its time from then on is the continued part's own).
    const endedAt = new Date(Math.max(started, ...(Number.isFinite(resumed) ? [resumed] : []), ...logged)).toISOString();
    endSession(sr, day.id, endedAt, day.session_note ?? "", sessionAnswers(day).map((a) => ({ id: a.id, value: a.text ?? a.value ?? null })));
  }
  if (!later.length) return Promise.resolve();
  return (async () => {
    for (const id of later) await discardSession(id, { onlyIfNoSets: true });
  })();
}

/** The client began the session: its clock starts. One live session per
    client, so another one still going is returned instead of starting. */
// ---- Free sessions (19 Oct, Alex): the extra row under the week's sessions.
// The client trains off the plan: an empty session filled as they go, from
// the coach's library or a name of their own, sets with no targets. It is a
// program_day flagged free, in the week it was trained, so the workout screen,
// the set logging and the feed work as for any session; the plan's own
// counting (getWeek, getPublishedWeek) leaves it out, so it never raises a
// week's target or reads as missed.
export function createFreeSession(clientId: number, week: number, at: string, gymId?: number | null): { ok: true; id: number } | { ok: false; other: string } {
  const data = getData();
  const live = liveSessionFor(clientId);
  if (live) return { ok: false, other: live.label };
  const day: ProgramDay = { id: allocId("program_days"), client_id: clientId, week_number: week, day_of_week: nextFreeSlot(clientId, week), label: "Rogue session", status: "published", free: true, session_started_at: at };
  // The gym it is at (9 Nov, Alex: it counts there), asked as a session's is.
  const gym = gymId != null ? (data.client_gyms ?? []).find((g) => g.id === gymId && g.client_id === clientId) : undefined;
  if (gym) {
    day.gym_id = gym.id;
    gym.last_used_at = new Date().toISOString();
  }
  data.program_days.push(day);
  persist();
  return { ok: true, id: day.id };
}

/** A free session's place after the week's planned ones: past the highest used, so a discard never frees one for reuse. */
function nextFreeSlot(clientId: number, week: number): number {
  return Math.max(99, ...getData().program_days.filter((pd) => pd.client_id === clientId && pd.week_number === week && pd.free).map((pd) => pd.day_of_week)) + 1;
}

/** Where a session sits in the plan, for "before" and "after": a duplicate just after the session it copies. */
function planAt(pd: { week_number: number; day_of_week: number; copy_of?: number }): number {
  if (pd.copy_of == null) return pd.week_number * 1000 + pd.day_of_week;
  const source = getData().program_days.find((x) => x.id === pd.copy_of);
  return pd.week_number * 1000 + (source?.day_of_week ?? pd.day_of_week) + 0.5;
}

/** A rogue session, the client's own: a free session that isn't a duplicate of a planned one. */
export function isRogue(d: { free?: boolean; copy_of?: number }): boolean {
  return !!d.free && d.copy_of == null;
}

/** How the Feed names a session in a sentence. */
const sessionWords = (d: { free?: boolean; copy_of?: number; label: string | null; day_of_week: number }) =>
  isRogue(d) ? "a rogue session" : d.copy_of != null ? `a duplicate of ${d.label ?? "a session"}` : `Session ${d.day_of_week}`;

/**
 * This week's planned session again (9 Nov, Alex: "do a workout twice in a week"): its exercises, targets and cardio as
 * they stand, nothing the client did on it (no swap, no warm-ups). A free session underneath, so the plan's counting leaves
 * it out and it never reads as missed. Null when it can't be: not this client's week, or nothing in it.
 */
export function duplicateSession(sourceId: number, week: number, name?: string): number | null {
  const data = getData();
  const source = data.program_days.find((pd) => pd.id === sourceId);
  if (!source || source.free || source.week_number !== week) return null;
  const rows = data.workout_assignments.filter((wa) => wa.program_day_id === source.id);
  const cardio = (data.cardio_entries ?? []).filter((c) => c.program_day_id === source.id);
  if (rows.length === 0 && cardio.length === 0) return null;
  const day: ProgramDay = { id: allocId("program_days"), client_id: source.client_id, week_number: week, day_of_week: nextFreeSlot(source.client_id, week), label: source.label || name?.trim().slice(0, 80) || `Session ${source.day_of_week}`, status: "published", free: true, copy_of: source.id };
  data.program_days.push(day);
  for (const wa of rows) data.workout_assignments.push({ ...copiedWeights(wa), sets_removed: undefined, warmup_sets: undefined, swap: undefined, swap_set_ids: undefined, id: allocId("workout_assignments"), program_day_id: day.id });
  for (const c of cardio) data.cardio_entries.push({ ...c, ...cardioFieldsCopy(c), swap: undefined, id: allocId("cardio_entries"), program_day_id: day.id });
  persist();
  return day.id;
}

/** The client's free sessions in a week, oldest first. */
export function getFreeSessions(clientId: number, week: number): ProgramDay[] {
  return getData()
    .program_days.filter((pd) => pd.client_id === clientId && pd.week_number === week && pd.free)
    .sort((a, b) => a.id - b.id);
}

/** An exercise added to a free session: a library name, or one of the client's own. One set to start, no targets. */
export function addFreeExercise(programDayId: number, v: { exerciseId?: number | null; name?: string | null }): WorkoutAssignment | null {
  const data = getData();
  const day = data.program_days.find((pd) => pd.id === programDayId);
  if (!day?.free) return null;
  // Independent of the coach's library (19 Oct, Alex): a library pick is copied
  // as its name only, so no demo, cue or note of the coach's comes with it.
  const coachId = getClient(day.client_id)?.coach_id ?? null;
  const lib = v.exerciseId != null ? data.exercises.find((e) => e.id === Number(v.exerciseId) && e.coach_id === coachId) ?? null : null;
  const name = (lib?.name ?? v.name ?? "").trim().slice(0, 80);
  if (!name) return null;
  const order = data.workout_assignments.filter((wa) => wa.program_day_id === day.id).length;
  const row: WorkoutAssignment = {
    id: allocId("workout_assignments"),
    program_day_id: day.id,
    exercise_id: 0,
    order_index: order,
    sets: 1,
    reps: "",
    target_weight_kg: null,
    rpe_target: null,
    rest_seconds: null,
    tempo: null,
    notes: null,
    demo_url: null,
    note_kind: null,
    note_at: null,
    note_read: false,
    custom_name: name,
  };
  data.workout_assignments.push(row);
  persist();
  return row;
}

/** Cardio in a free session (19 Oct): a name, then what the client did (time, distance, pace, incline) filled in on its page. */
export function addFreeCardio(programDayId: number, name: string): CardioEntry | null {
  const data = getData();
  const day = data.program_days.find((pd) => pd.id === programDayId);
  const clean = name.trim().slice(0, 80);
  if (!day?.free || !clean) return null;
  data.cardio_entries ??= [];
  const order = data.cardio_entries.filter((c) => c.program_day_id === day.id).length;
  const row: CardioEntry = { id: allocId("cardio_entries"), program_day_id: day.id, name: clean, time: "", pace: "", incline: "", distance: "", notes: "", order_index: order };
  data.cardio_entries.push(row);
  persist();
  return row;
}

/** A free session's cardio, as done: the numbers are the client's own, there being no plan. */
export function setFreeCardio(cardioId: number, v: Record<string, string | undefined>) {
  const data = getData();
  const row = (data.cardio_entries ?? []).find((c) => c.id === cardioId);
  const day = row ? data.program_days.find((pd) => pd.id === row.program_day_id) : undefined;
  if (!row || !day?.free || !v || typeof v !== "object") return;
  const clip = (s: string | undefined) => String(s ?? "").trim().slice(0, 20);
  // Any field the row asks (2 Dec: a duplicate's rower asks Damper): the four to their columns, any other to `values`.
  const asked = new Set(cardioFieldsOf(row).map((f) => f.key));
  for (const [key, raw] of Object.entries(v)) {
    if (raw === undefined || !asked.has(key)) continue;
    const value = clip(raw);
    if (isLegacyCardioKey(key)) row[key] = value;
    else putCardioValue(row, key, value);
  }
  persist();
}

/** A free session taken away whole: left with nothing in it, or discarded. */
export async function removeFreeSession(programDayId: number, opts: { onlyIfNoSets?: boolean } = {}): Promise<void> {
  const data = getData();
  const day = data.program_days.find((pd) => pd.id === programDayId);
  if (!day?.free) return;
  const ids = new Set(data.workout_assignments.filter((wa) => wa.program_day_id === day.id).map((wa) => wa.id));
  const cardioOfDay = () => new Set((data.cardio_entries ?? []).filter((c) => c.program_day_id === day.id).map((c) => c.id));
  // `box` in memory mode (its ticks the store's own list, today's line in its place); null in pg, where the body took
  // the ticks out in the sets' transaction.
  const rest = (files: boolean, box: SetBox | null) => {
    // Its video asks and anything sent on it go with its rows, files too, so nothing is left waiting on a row that isn't there.
    const gone: string[] = [];
    for (const r of data.video_requests.filter((x) => ids.has(x.assignment_id)))
      for (const file of removeVideoRequest(r.id)) {
        gone.push(file);
        if (files) void deleteUpload(file).catch(() => {});
      }
    data.workout_assignments = data.workout_assignments.filter((wa) => wa.program_day_id !== day.id);
    const cardio = cardioOfDay();
    if (box) box.ticks = box.ticks.filter((c) => !cardio.has(c.cardio_entry_id));
    data.cardio_entries = (data.cardio_entries ?? []).filter((c) => c.program_day_id !== day.id);
    data.program_days = data.program_days.filter((pd) => pd.id !== day.id);
    persist();
    return gone;
  };
  // The sets through the door (quest 10): memory today's lines in order; pg the sets' DELETE first (its cardio ticks in
  // the same transaction), then the session whole, and its files only once the store's save holds it gone.
  await writeSets(
    opts.onlyIfNoSets ? "w.session.staleDiscard" : "w.session.freeRemove",
    day.client_id,
    () => [...ids],
    (box) => {
      if (opts.onlyIfNoSets && SETS_PG && (box.logs.some((sl) => ids.has(sl.workout_assignment_id)) || box.ticks.length > 0)) return false;
      box.logs = box.logs.filter((sl) => !ids.has(sl.workout_assignment_id));
      if (!SETS_PG) rest(true, box);
      else {
        const cardio = cardioOfDay();
        box.ticks = box.ticks.filter((c) => !cardio.has(c.cardio_entry_id));
      }
      return true;
    },
    {
      ticks: () => [day.id],
      afterCommit: (done) => {
        if (!SETS_PG || !done) return;
        const gone = rest(false, null);
        markProgressClient(day.client_id);
        void persistNow()
          .then(() => {
            for (const file of gone) void deleteUpload(file).catch(() => {});
          })
          .catch(() => {});
      },
    }
  );
}

export function startSession(programDayId: number, at: string): { ok: true } | { ok: false; other: string } {
  const data = getData();
  const day = data.program_days.find((pd) => pd.id === programDayId);
  if (!day) return { ok: false, other: "" };
  if (day.session_started_at && !day.session_ended_at) return { ok: true };
  const live = liveSessionFor(day.client_id);
  if (live && live.id !== day.id) return { ok: false, other: live.label };
  day.session_started_at = at;
  delete day.session_ended_at;
  delete day.session_paused_ms;
  delete day.session_resumed_at;
  persist();
  return { ok: true };
}

/** What a client is asked before ending a workout: the programme's own list
    (each training phase has its own, set on the Training tab), else the
    client's (from when it lived on Measurements), else the default two. With
    no programme given, the one running this week. */
export function getWorkoutQuestions(clientId: number, programId?: number | null): WorkoutQuestion[] {
  const data = getData();
  const program =
    programId != null
      ? data.training_programs.find((p) => p.id === programId && p.client_id === clientId) ?? null
      : getProgramForWeek(clientId, getCurrentWeekNumber(clientId));
  const own = program?.workout_questions ?? getClientProfile(clientId).workout_questions;
  if (own) return own;
  // Nothing set: none (27 Oct, Alex). A programme whose client already answered the two it was asked before keeps them,
  // so a running programme's questions don't vanish under the client.
  if (program) {
    const last = program.start_week + program.total_weeks - 1;
    const answered = data.program_days.some(
      (d) => d.client_id === clientId && d.week_number >= program.start_week && d.week_number <= last && (d.session_answers?.length || d.session_enjoyment != null || d.session_adherence != null)
    );
    if (answered) return EARLIER_DEFAULT_QUESTIONS;
  }
  return DEFAULT_WORKOUT_QUESTIONS;
}

/** The questions a session is asked: those of the programme its week belongs to. */
function questionsForDay(day: ProgramDay): WorkoutQuestion[] {
  return getWorkoutQuestions(day.client_id, getProgramForWeek(day.client_id, day.week_number)?.id ?? null);
}
export { questionsForDay };

/** A programme's workout questionnaire, in order (the Training tab). */
/** A programme's Columns on the Training tab (2 Dec, Alex): the exercise columns turned on or off and the cardio fields. */
export function saveProgramColumns(programId: number, columns: unknown): ProgramColumns | null {
  const program = getData().training_programs.find((p) => p.id === programId);
  if (!program) return null;
  const clean = cleanProgramColumns(columns);
  if (clean.exercise || clean.cardio || clean.exerciseOwn) program.table_columns = clean;
  else delete program.table_columns;
  persist();
  return clean;
}

export function saveProgramWorkoutQuestions(programId: number, questions: WorkoutQuestion[]) {
  const program = getData().training_programs.find((p) => p.id === programId);
  if (!program) return;
  program.workout_questions = cleanQuestions(questions);
  persist();
}

function cleanQuestions(questions: WorkoutQuestion[]): WorkoutQuestion[] {
  const seen = new Set<string>();
  return questions
    .map((q): WorkoutQuestion => {
      const kind = q.kind === "number" || q.kind === "text" ? q.kind : "scale";
      const unit = kind === "number" ? String(q.unit ?? "").trim().slice(0, 12) : "";
      return { id: String(q.id).trim().slice(0, 40), label: String(q.label).trim().slice(0, MAX_QUESTION_LENGTH), kind, ...(unit ? { unit } : {}) };
    })
    .filter((q) => q.id && q.label && !seen.has(q.id) && seen.add(q.id))
    .slice(0, MAX_WORKOUT_QUESTIONS);
}

/** A session's answers: the questionnaire's, or the two asked before it existed. */
export function sessionAnswers(day: ProgramDay): SessionAnswer[] {
  if (day.session_answers) return day.session_answers;
  const old: SessionAnswer[] = [];
  if (day.session_enjoyment != null) old.push({ id: "enjoyment", label: "Enjoyment", value: day.session_enjoyment });
  if (day.session_adherence != null) old.push({ id: "adherence", label: "Adherence", value: day.session_adherence });
  return old;
}

/** Answered by the workout, so not asked in the check-in. Since 25 Oct, Alex ("if it is asked on daily it should be shown
    there, if it is asked on the questionnaire it should be shown there"): never. A metric the coach asks in a check-in
    is asked there and holds the client's own answer; the workout questionnaire's answers stay with the session. The
    two no longer hide or write each other; what the workout wrote before stays. */
export function workoutFed(_clientId: number, _name: string): boolean {
  void _clientId;
  void _name;
  return false;
}

/** The client ended the session, with a word to the coach or not, and the questionnaire's answers. */
export function endSession(sr: SetRows, programDayId: number, at: string, note: string, answers: { id: string; value: number | string | null }[] = []) {
  const data = getData();
  const day = data.program_days.find((pd) => pd.id === programDayId);
  if (!day) return;
  // A free session's exercises are as many sets as were logged: there was no plan to fall short of.
  if (isRogue(day)) {
    for (const wa of data.workout_assignments) {
      if (wa.program_day_id !== day.id) continue;
      sr.needRows("endSession", [wa.id]);
      const done = sr.logs.filter((sl) => sl.workout_assignment_id === wa.id).length;
      wa.sets = Math.max(1, done);
    }
  }
  if (!day.session_started_at) day.session_started_at = at;
  day.session_ended_at = at;
  const text = note.trim().slice(0, 1000);
  if (text) day.session_note = text;
  else delete day.session_note;
  // Only the questions this client is asked, each checked for its kind (1 to
  // 10, a number, words) or left unanswered, saved with its wording as asked.
  const given = new Map(answers.map((a) => [String(a.id), a.value]));
  const kept: SessionAnswer[] = [];
  for (const q of questionsForDay(day)) {
    const v = given.get(q.id);
    const base = { id: q.id, label: q.label, ...(q.kind && q.kind !== "scale" ? { kind: q.kind } : {}), ...(q.unit ? { unit: q.unit } : {}) };
    if (q.kind === "text") {
      const t = typeof v === "string" ? v.trim().slice(0, 500) : "";
      if (t) kept.push({ ...base, text: t });
    } else if (q.kind === "number") {
      const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.replace(",", ".")) : NaN;
      if (Number.isFinite(n) && Math.abs(n) < 1e6) kept.push({ ...base, value: Math.round(n * 100) / 100 });
    } else if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 10) {
      kept.push({ ...base, value: v });
    }
  }
  if (kept.length) day.session_answers = kept;
  else delete day.session_answers;
  // The two old fields follow (their 1 to 10s only), for anything still reading them.
  const of = (id: string) => kept.find((a) => a.id === id && !a.kind)?.value;
  const enjoyment = of("enjoyment");
  const adherence = of("adherence");
  if (enjoyment != null) day.session_enjoyment = enjoyment;
  else delete day.session_enjoyment;
  if (adherence != null) day.session_adherence = adherence;
  else delete day.session_adherence;
  persist();
}

/** A finished session back in progress (13 Nov, Alex: ended by mistake): its end goes, everything logged, its note and
    answers stay, and it is ended again by the swipe. Refused while another session is going. */
// Continue workout (2 Dec, Alex: "restart from where I left off but not from 0"): its clock picks up where it stopped.
// The time it sat ended joins `session_paused_ms`, its start stays the true one (its day and week, the outbox's
// identity); answers the time paused in all, for the phone's clock and lock-screen pill.
export function reopenSession(programDayId: number, nowMs: number = Date.now()): { ok: true; pausedMs: number } | { ok: false; other: string } {
  const data = getData();
  const day = data.program_days.find((pd) => pd.id === programDayId);
  if (!day || !day.session_started_at) return { ok: false, other: "" };
  if (!day.session_ended_at) return { ok: true, pausedMs: Math.max(0, day.session_paused_ms ?? 0) };
  const live = liveSessionFor(day.client_id);
  if (live && live.id !== day.id) return { ok: false, other: live.label };
  const ended = stampMs(day.session_ended_at);
  const gap = Number.isFinite(ended) ? Math.max(0, nowMs - ended) : 0;
  const pausedMs = Math.max(0, day.session_paused_ms ?? 0) + gap;
  if (pausedMs > 0) day.session_paused_ms = pausedMs;
  day.session_resumed_at = new Date(nowMs).toISOString();
  delete day.session_ended_at;
  persist();
  return { ok: true, pausedMs };
}

/** The client threw the session away: its sets, warm-ups and swaps go, and
    it reads as never begun. */
export async function discardSession(programDayId: number, opts: { onlyIfNoSets?: boolean } = {}): Promise<void> {
  const data = getData();
  const day = data.program_days.find((pd) => pd.id === programDayId);
  if (!day) return;
  // A free session discarded is gone altogether: it only ever was the client's workout.
  if (day.free) {
    await removeFreeSession(programDayId, opts);
    return;
  }
  const ids = new Set(data.workout_assignments.filter((wa) => wa.program_day_id === day.id).map((wa) => wa.id));
  // `box` in memory mode (its ticks the store's own list, today's line in its place); null in pg, where the body took
  // the ticks out in the sets' transaction.
  const rest = (box: SetBox | null) => {
    for (const wa of data.workout_assignments) {
      if (!ids.has(wa.id)) continue;
      delete wa.warmup_sets;
      delete wa.swap;
      delete wa.swap_set_ids;
      delete wa.sets_removed;
    }
    const cardioIds = new Set(listCardioForDay(day.id).map((c) => c.id));
    if (box) box.ticks = box.ticks.filter((c) => !cardioIds.has(c.cardio_entry_id));
    delete day.session_started_at;
    delete day.session_ended_at;
    delete day.session_paused_ms;
    delete day.session_resumed_at;
    delete day.session_note;
    delete day.session_enjoyment;
    delete day.session_adherence;
    delete day.session_answers;
    persist();
  };
  // The sets through the door (quest 10): memory today's lines in order; pg the sets' DELETE first, then the day and its
  // rows (the phone sends the discard again on a crash between, and it finds the session begun with no sets). The 12 h
  // job's discard of an empty session looks again under the lock and keeps a session a set came into meanwhile.
  await writeSets(
    opts.onlyIfNoSets ? "w.session.staleDiscard" : "w.session.discard",
    day.client_id,
    () => [...ids],
    (box) => {
      // The 12 h job's discard of an empty session: a set, or a cardio ticked, come in meanwhile keeps it (pg; memory
      // decided at once, endStaleSessions).
      if (opts.onlyIfNoSets && SETS_PG && (box.logs.some((sl) => ids.has(sl.workout_assignment_id)) || box.ticks.length > 0)) return false;
      box.logs = box.logs.filter((sl) => !ids.has(sl.workout_assignment_id));
      if (!SETS_PG) rest(box);
      else {
        const cardioIds = new Set(listCardioForDay(day.id).map((c) => c.id));
        box.ticks = box.ticks.filter((c) => !cardioIds.has(c.cardio_entry_id));
      }
      return true;
    },
    {
      ticks: () => [day.id],
      afterCommit: (done) => {
        if (!SETS_PG || !done) return;
        rest(null);
        markProgressClient(day.client_id);
      },
    }
  );
}

/** The client did another exercise instead of the prescribed one. Null clears it. */
export function setExerciseSwap(assignmentId: number, swap: { library_exercise_id: number | null; custom_name: string | null } | null) {
  const wa = getData().workout_assignments.find((x) => x.id === assignmentId);
  if (!wa) return;
  const name = swap?.custom_name?.trim().slice(0, 80) || null;
  const lib = swap?.library_exercise_id ?? null;
  const now = new Date().toISOString();
  // A swap taken back or replaced leaves the sets logged under it marked (swap_set_ids, by logSet as each went in, 24 Nov,
  // Alex): they stay the substitute's, so they never raise the prescribed lift, and are no last time or best of it
  // (underSwap).
  if (swap && (lib != null || name)) wa.swap = { library_exercise_id: lib, custom_name: lib != null ? null : name, at: now };
  else delete wa.swap;
  // A swapped row's sets carry nothing; taken back, they do again (runProgressPass).
  markProgressRow(wa.id);
  persist();
}

/** One variation's own demo (a coach video, a link, or none), set from a session row's demo dialog. */
export function setExerciseVariationVideo(exerciseId: number, variationId: number, url: string | null) {
  const e = getData().exercises.find((x) => x.id === exerciseId);
  const v = e?.variations?.find((x) => x.id === variationId);
  if (!v) return false;
  v.video_url = url && url.trim() ? url.trim() : null;
  persist();
  return true;
}

/** An exercise's variations, as the Library's dialog sends them: kept ids stay, new ones get the next. */
export function setExerciseVariations(exerciseId: number, list: { id?: number | null; name: string; video_url: string | null; cue?: string | null }[]) {
  const e = getData().exercises.find((x) => x.id === exerciseId);
  if (!e) return;
  let next = Math.max(0, ...(e.variations ?? []).map((v) => v.id)) + 1;
  const clean = list
    .map((v) => ({ id: v.id && (e.variations ?? []).some((x) => x.id === v.id) ? v.id : next++, name: v.name.trim().slice(0, 40), video_url: v.video_url?.trim() || null, ...(v.cue?.trim() ? { cue: v.cue.trim().slice(0, 300) } : {}) }))
    .filter((v) => v.name)
    .slice(0, 12);
  if (clean.length) e.variations = clean;
  else delete e.variations;
  // A variation's name says whether a lift is assisted (runProgressPass).
  markProgressAll();
  persist();
}

/** The library's substitutes for an exercise (14 Oct): others of the same
    coach's library, each with a note, in the coach's order. Offered to the
    client when the machine is taken, in every programme, unless a session
    keeps them off. No cap worth the name (12): nobody adds six. */
export function setExerciseSubstitutes(exerciseId: number, list: { exercise_id: number; note: string | null; variation_id?: number | null }[]) {
  const data = getData();
  const e = data.exercises.find((x) => x.id === exerciseId);
  if (!e) return;
  const seen = new Set<number>();
  const clean = list
    .filter((s) => {
      if (s.exercise_id === e.id || seen.has(s.exercise_id)) return false;
      const other = data.exercises.find((x) => x.id === s.exercise_id);
      if (!other || other.coach_id !== e.coach_id) return false;
      seen.add(s.exercise_id);
      return true;
    })
    .map((s) => {
      const other = data.exercises.find((x) => x.id === s.exercise_id);
      const variation = s.variation_id != null && other?.variations?.some((v) => v.id === s.variation_id) ? s.variation_id : null;
      return { exercise_id: s.exercise_id, note: s.note?.trim().slice(0, 200) || null, ...(variation != null ? { variation_id: variation } : {}) };
    })
    .slice(0, 12);
  if (clean.length) e.substitutes = clean;
  else delete e.substitutes;
  persist();
}

/** The library's substitutes for an exercise, as set on the Library page. */
export function librarySubstitutesFor(exerciseId: number): { exercise_id: number; note: string | null; variation_id?: number | null }[] {
  return getData().exercises.find((e) => e.id === exerciseId)?.substitutes ?? [];
}

/** What a prescription offers instead (14 Oct): its own alternatives, then
    the library's substitutes for its exercise unless the session keeps
    those off. The session's own note wins where both name the same exercise. */
export function effectiveAlternatives(wa: { exercise_id: number; alternatives?: { exercise_id: number; note: string | null }[]; library_substitutes_off?: boolean; library_substitutes_hidden?: number[] }): { exercise_id: number; note: string | null; variation_id?: number | null }[] {
  const own = wa.alternatives ?? [];
  // A session's own picks replace the library's (15 Oct); with none, the library's are offered.
  if (own.length) return own;
  // Off for now (23 Oct, Alex: no substitutes are preset on the Library yet): a session offers only its own.
  if (!FEATURES.librarySubstitutes) return [];
  const hidden = new Set(wa.library_substitutes_hidden ?? []);
  const lib = wa.library_substitutes_off ? [] : librarySubstitutesFor(wa.exercise_id).filter((l) => !hidden.has(l.exercise_id));
  return lib;
}

/** One more variation on an exercise (typed in the session builder); the variation, an existing one of that name, or null. */
export function addExerciseVariation(exerciseId: number, name: string): ExerciseVariation | null {
  const e = getData().exercises.find((x) => x.id === exerciseId);
  const clean = name.trim().slice(0, 40);
  if (!e || !clean) return null;
  const had = (e.variations ?? []).find((v) => v.name.toLowerCase() === clean.toLowerCase());
  if (had) return had;
  const v: ExerciseVariation = { id: Math.max(0, ...(e.variations ?? []).map((x) => x.id)) + 1, name: clean, video_url: null };
  e.variations = [...(e.variations ?? []), v];
  // A row may still ask for an id this one reuses (runProgressPass).
  markProgressAll();
  persist();
  return v;
}

/**
 * The row itself, then the row that is "the same row" in the same session of
 * every later week of its programme: the same exercise and the same variation
 * as this row had, at the same place when there are two of them (two rows of
 * one exercise in a session are usually two variations: following every row
 * of the exercise would make them one, 6 Oct). Nothing in a week where that
 * row cannot be told apart.
 */
function sameRowForward(wa: WorkoutAssignment): WorkoutAssignment[] {
  const data = getData();
  const day = data.program_days.find((d) => d.id === wa.program_day_id);
  if (!day) return [wa];
  const program = data.training_programs.find((p) => p.client_id === day.client_id && day.week_number >= p.start_week && day.week_number < p.start_week + p.total_weeks);
  const lastWeek = program ? program.start_week + program.total_weeks - 1 : day.week_number;
  const laterDays = data.program_days.filter((d) => d.client_id === day.client_id && d.day_of_week === day.day_of_week && d.week_number > day.week_number && d.week_number <= lastWeek);
  const variation = wa.variation_id ?? null;
  const out = [wa];
  for (const d of laterDays) {
    const same = data.workout_assignments.filter((x) => x.program_day_id === d.id && x.exercise_id === wa.exercise_id && (x.variation_id ?? null) === variation);
    const one = same.find((x) => x.order_index === wa.order_index) ?? (same.length === 1 ? same[0] : null);
    if (one) out.push(one);
  }
  return out;
}

/** The demo kept off (or back on) a row, on this row and on the same
 *  exercise in the same session for the rest of its programme. */
export function setAssignmentDemoHidden(assignmentId: number, hidden: boolean): number {
  const data = getData();
  const wa = data.workout_assignments.find((x) => x.id === assignmentId);
  const day = wa ? data.program_days.find((d) => d.id === wa.program_day_id) : undefined;
  if (!wa || !day) return 0;
  const rows = sameRowForward(wa);
  for (const x of rows) {
    if (hidden) x.demo_hidden = true;
    else delete x.demo_hidden;
  }
  persist();
  return rows.length;
}

/** The variation a row asks for, set on this row and on the same row in the
 *  same session for the rest of its programme (sameRowForward). */
export function setAssignmentVariation(assignmentId: number, variationId: number | null, scope: "from" | "just" | "all" = "from"): number {
  const data = getData();
  const wa = data.workout_assignments.find((x) => x.id === assignmentId);
  const day = wa ? data.program_days.find((d) => d.id === wa.program_day_id) : undefined;
  if (!wa || !day) return 0;
  const exercise = data.exercises.find((e) => e.id === wa.exercise_id);
  const id = variationId != null && exercise?.variations?.some((v) => v.id === variationId) ? variationId : null;
  // From this week on (the usual), just this week, or every week of the session in the programme (15 Oct).
  const rows =
    scope === "just"
      ? [wa]
      : scope === "all"
        ? (() => {
            const program = data.training_programs.find((p) => p.client_id === day.client_id && day.week_number >= p.start_week && day.week_number < p.start_week + p.total_weeks);
            const first = program ? program.start_week : day.week_number;
            const last = program ? program.start_week + program.total_weeks - 1 : day.week_number;
            const days = new Set(data.program_days.filter((d) => d.client_id === day.client_id && d.day_of_week === day.day_of_week && d.week_number >= first && d.week_number <= last).map((d) => d.id));
            return data.workout_assignments.filter((x) => x.exercise_id === wa.exercise_id && days.has(x.program_day_id));
          })()
        : sameRowForward(wa);
  // The note a row starts with: the variation's own cue, else the exercise's.
  // Only where the note is still one of those defaults (or empty): a note the
  // coach wrote themselves stays.
  const defaults = new Set([exercise?.cue ?? "", ...(exercise?.variations ?? []).map((v) => v.cue ?? "")].map((s) => s.trim()).filter(Boolean));
  const variation = id != null ? exercise?.variations?.find((v) => v.id === id) ?? null : null;
  const startNote = (variation?.cue ?? exercise?.cue ?? "").trim() || null;
  for (const x of rows) {
    if (id != null) x.variation_id = id;
    else delete x.variation_id;
    const was = (x.notes ?? "").trim();
    if (!was || defaults.has(was)) x.notes = startNote;
  }
  // The variation says whether the lift is assisted (runProgressPass).
  markProgressClient(day.client_id);
  persist();
  return rows.length;
}

/** The coach's alternatives for an exercise, set on this row and on the
 *  same exercise in the same session for the rest of its programme, so they
 *  hold week after week. Returns how many rows took them. */
export function setExerciseAlternatives(assignmentId: number, list: { exercise_id: number; note: string | null }[], libraryOff?: boolean, hidden?: number[]): number {
  const data = getData();
  const wa = data.workout_assignments.find((x) => x.id === assignmentId);
  const day = wa ? data.program_days.find((d) => d.id === wa.program_day_id) : undefined;
  if (!wa || !day) return 0;
  const clean = list
    .filter((x, i, all) => x.exercise_id !== wa.exercise_id && all.findIndex((y) => y.exercise_id === x.exercise_id) === i)
    .slice(0, 8)
    .map((x) => ({ exercise_id: x.exercise_id, note: x.note?.trim().slice(0, 200) || null }));
  const program = data.training_programs.find((p) => p.client_id === day.client_id && day.week_number >= p.start_week && day.week_number < p.start_week + p.total_weeks);
  const lastWeek = program ? program.start_week + program.total_weeks - 1 : day.week_number;
  const days = new Set(
    data.program_days.filter((d) => d.client_id === day.client_id && d.day_of_week === day.day_of_week && d.week_number >= day.week_number && d.week_number <= lastWeek).map((d) => d.id)
  );
  let n = 0;
  for (const x of data.workout_assignments) {
    if (x.id !== wa.id && (x.exercise_id !== wa.exercise_id || !days.has(x.program_day_id))) continue;
    if (clean.length) x.alternatives = clean.map((c) => ({ ...c }));
    else delete x.alternatives;
    // The library's substitutes on or off this session (14 Oct), the same weeks as the alternatives.
    if (libraryOff != null) {
      if (libraryOff) x.library_substitutes_off = true;
      else delete x.library_substitutes_off;
    }
    // Library substitutes switched off on this session (15 Oct), the same weeks.
    if (hidden) {
      if (hidden.length) x.library_substitutes_hidden = [...hidden];
      else delete x.library_substitutes_hidden;
    }
    n++;
  }
  persist();
  return n;
}

export type LastSet = { setNumber: number; weight: number | null; reps: number | null; rpe: number | null };
export type ExerciseHistoryEntry = { date: string; gym: string | null; sets: LastSet[] };

/** Where an exercise's sets were logged, for "last time" and the history:
    the exercise's earlier assignments for this client, with their logs,
    most recent day first. A swapped assignment looks up the swap's library
    exercise; a typed swap has no history. */
function exerciseHistoryFor(sr: SetRows, assignmentId: number): { day: ProgramDay; logs: SetLog[] }[] {
  const data = getData();
  const wa = data.workout_assignments.find((x) => x.id === assignmentId);
  const day = wa && data.program_days.find((pd) => pd.id === wa.program_day_id);
  if (!wa || !day) return [];
  sr.need("exerciseHistoryFor", day.client_id);
  // A substitute is for the day (14 Oct, Alex): a swapped session has no
  // "last time" of its own, and its sets are nobody's history, neither the
  // prescribed exercise's nor the substitute's.
  if (wa.swap) return [];
  // A free session's exercise (19 Oct) is a name only, every one of them
  // exercise 0: it has no "last time", or each would carry the weights of
  // whatever free exercise came before (88 kg on a hip abduction).
  if (wa.exercise_id === 0 || isRogue(day)) return [];
  const exerciseId = wa.exercise_id;
  const days = new Map(data.program_days.filter((pd) => pd.client_id === day.client_id).map((pd) => [pd.id, pd]));
  const at = planAt;
  // This phase only (9 Oct): the programme whose weeks hold this day. An
  // earlier phase's sets are not "last time", even of the same exercise.
  const program = data.training_programs.find((p) => p.client_id === day.client_id && day.week_number >= p.start_week && day.week_number < p.start_week + p.total_weeks);
  const inPhase = (pd: { week_number: number }) => !program || (pd.week_number >= program.start_week && pd.week_number < program.start_week + program.total_weeks);
  const out: { day: ProgramDay; logs: SetLog[] }[] = [];
  for (const other of data.workout_assignments) {
    if (other.id === wa.id) continue;
    // A swap the coach made this exercise (5 Dec, makeSwapMain): that row's swapped sets are this exercise's history.
    if (other.swap && other.swap_made_main && other.swap.library_exercise_id === exerciseId && (wa.variation_id ?? null) === null) {
      const pd = days.get(other.program_day_id);
      if (!pd || !inPhase(pd) || at(pd) >= at(day)) continue;
      const logs = sr.logs.filter((sl) => sl.workout_assignment_id === other.id && underSwap(other, sl.id)).sort((a, b) => a.set_number - b.set_number);
      if (logs.length) out.push({ day: pd, logs });
      continue;
    }
    if (other.swap) continue;
    if (other.exercise_id !== exerciseId) continue;
    // The same lift (29 Oct, Alex: last time's weights on every set): another variation's weights are not its last time.
    if ((other.variation_id ?? null) !== (wa.variation_id ?? null)) continue;
    const pd = days.get(other.program_day_id);
    if (!pd || !inPhase(pd) || at(pd) >= at(day)) continue;
    // Sets logged while a swap later undone was on it are the substitute's (24 Nov, underSwap).
    const logs = sr.logs.filter((sl) => sl.workout_assignment_id === other.id && !underSwap(other, sl.id)).sort((a, b) => a.set_number - b.set_number);
    if (!logs.length) continue;
    out.push({ day: pd, logs });
  }
  return out.sort((a, b) => at(b.day) - at(a.day));
}

const setView = (l: SetLog): LastSet => ({ setNumber: l.set_number, weight: l.weight_kg, reps: l.reps, rpe: l.rpe_actual });
// A session continued (2 Dec, Alex) stays on the day it was trained, not the day it was ended again.
const dayDate = (pd: ProgramDay, logs: SetLog[]) => ((pd.session_ended_at ? sessionDayStamp(pd) : null) ?? logs[0]?.logged_at ?? "").slice(0, 10);

/** The sets from the last time the client did this exercise at this gym; with the lift never done there, none (4 Dec,
    below). A client with no gyms: the most recent. */
export function getLastSets(sr: SetRows, assignmentId: number, gymId: number | null): { date: string; sets: LastSet[] } | null {
  return lastSetsPicker(sr, assignmentId)(gymId);
}

/** Last time at each of these gyms, the history read once: a session switched to another gym has its numbers already. */
export function getLastSetsByGym(sr: SetRows, assignmentId: number, gymIds: number[]): Record<number, { date: string; sets: LastSet[] } | null> {
  const pick = lastSetsPicker(sr, assignmentId);
  return Object.fromEntries(gymIds.map((id) => [id, pick(id)]));
}

function lastSetsPicker(sr: SetRows, assignmentId: number): (gymId: number | null) => { date: string; sets: LastSet[] } | null {
  const history = exerciseHistoryFor(sr, assignmentId);
  if (!history.length) return () => null;
  const data = getData();
  const wa = data.workout_assignments.find((x) => x.id === assignmentId);
  const own = wa ? data.program_days.find((pd) => pd.id === wa.program_day_id) : undefined;
  const home = own ? homeGymId(own.client_id) : null;
  // A duplicate's last time is simply the last time, the session it copies this week included.
  // A duplicate done on an earlier week is that session's own last time.
  const slotOf = (pd: { day_of_week: number; copy_of?: number }) => (pd.copy_of != null ? data.program_days.find((x) => x.id === pd.copy_of)?.day_of_week ?? pd.day_of_week : pd.day_of_week);
  const sameSlot = own?.copy_of != null ? [] : history.filter((h) => slotOf(h.day) === own?.day_of_week);
  // Another session from an earlier week before this week's: Thursday's
  // compares with last Thursday, not with Monday's.
  const earlier = own?.copy_of != null ? [] : history.filter((h) => own == null || h.day.week_number < own.week_number);
  return (gymId) => {
    // The gym you are at, alone (9 Nov, Alex: 110 from Muscle Factory opened at Trainmore under its own 100; a machine is
    // another machine). With the lift never done there, no last time: until 4 Dec another gym's stood in, and Finlay,
    // changing gyms, got that gym's weights on the same exercise (Alex: "should not be the case"). Within the gym: the same session in an
    // earlier week (an exercise in two sessions a week, one heavy and one light, otherwise compared each with the other),
    // then any earlier week, then the latest anywhere, this week's included, so the second time in a week starts from the
    // first (11 Oct). A set with no gym on it is the home gym's.
    const atGym = (h: (typeof history)[number]) => gymId != null && (h.logs[0]?.gym_id ?? home) === gymId;
    const pick = sameSlot.find(atGym) || earlier.find(atGym) || history.find(atGym) || (gymId == null ? sameSlot[0] || earlier[0] || history[0] : undefined);
    return pick ? { date: dayDate(pick.day, pick.logs), sets: pick.logs.map(setView) } : null;
  };
}

/** Kg or lbs for this exercise: what the client last logged it in. This
    session's own sets first, then the last time at the same gym (a machine
    is marked one way or the other), then the last time anywhere. Null when
    no set of it says (none logged, or all from before units were kept). */
export function getExerciseUnit(sr: SetRows, assignmentId: number): "kg" | "lb" | null {
  // This session's own sets only (13 Oct, Alex): every exercise starts in kg;
  // a set already logged in lbs here keeps the exercise in lbs on return.
  sr.needRows("getExerciseUnit", [assignmentId]);
  const own = sr.logs.filter((sl) => sl.workout_assignment_id === assignmentId && sl.unit)
    .sort((a, b) => (a.logged_at < b.logged_at ? 1 : -1))[0];
  return own?.unit ?? null;
}

/** The coach's latest reply on this exercise from an earlier session of the
 *  phase (9 Oct), so it lands on the next time the client does it; null
 *  when this session has its own request, or there is none. */
export function carriedVideoReply(sr: SetRows, assignmentId: number): VideoRequest | null {
  const data = getData();
  if (data.video_requests.some((r) => r.assignment_id === assignmentId)) return null;
  const earlier = exerciseHistoryFor(sr, assignmentId).map((h) => h.logs[0]?.workout_assignment_id).filter((x): x is number => x != null);
  const wa = data.workout_assignments.find((x) => x.id === assignmentId);
  const day = wa && data.program_days.find((pd) => pd.id === wa.program_day_id);
  if (!wa || !day || wa.exercise_id === 0 || isRogue(day)) return null;
  // Every earlier row of the same exercise in this phase, logged or not.
  const exerciseId = wa.swap ? wa.swap.library_exercise_id : wa.exercise_id;
  const at = planAt;
  const program = data.training_programs.find((p) => p.client_id === day.client_id && day.week_number >= p.start_week && day.week_number < p.start_week + p.total_weeks);
  const rows = data.workout_assignments.filter((o) => {
    if (o.id === assignmentId) return false;
    const oid = o.swap ? o.swap.library_exercise_id : o.exercise_id;
    if (oid !== exerciseId) return false;
    const pd = data.program_days.find((d) => d.id === o.program_day_id);
    if (!pd || pd.client_id !== day.client_id || at(pd) >= at(day)) return false;
    return !program || (pd.week_number >= program.start_week && pd.week_number < program.start_week + program.total_weeks);
  });
  void earlier;
  const ids = new Set(rows.map((r) => r.id));
  return (
    data.video_requests
      .filter((r) => ids.has(r.assignment_id) && r.replied_at)
      .sort((a, b) => (b.replied_at ?? "").localeCompare(a.replied_at ?? ""))[0] ?? null
  );
}

/** The last few sessions of this exercise, most recent first. */
export function getExerciseHistory(sr: SetRows, assignmentId: number, limit = 3): ExerciseHistoryEntry[] {
  const data = getData();
  const gyms = new Map(data.client_gyms.map((g) => [g.id, g.name] as const));
  return exerciseHistoryFor(sr, assignmentId)
    .slice(0, limit)
    .map((h) => ({ date: dayDate(h.day, h.logs), gym: h.logs[0]?.gym_id != null ? gyms.get(h.logs[0].gym_id!) ?? null : null, sets: h.logs.map(setView) }));
}

/** The client's reason for not doing a session; empty text clears it. */
export function setSessionSkipReason(programDayId: number, text: string, at: Date | string | null = null) {
  const data = getData();
  const day = data.program_days.find((pd) => pd.id === programDayId);
  if (!day) return;
  const next = text.trim().slice(0, 300);
  if (next) {
    day.skip_reason = next;
    day.skip_reason_at = stampDate(at).toISOString();
  } else {
    delete day.skip_reason;
    delete day.skip_reason_at;
  }
  persist();
}

/**
 * The most recent earlier session of this exercise at this gym: its
 * prescription, sheet week and sets. What a coach compares a gym's sets
 * against, since last week may have been at the other gym.
 */
export function getLastVisitAtGym(
  sr: SetRows,
  clientId: number,
  exerciseId: number,
  gymId: number | null,
  before: { week: number; dayOfWeek: number }
): { assignment: WorkoutAssignment; weekNumber: number; logs: SetLog[] } | null {
  const data = getData();
  sr.need("getLastVisitAtGym", clientId);
  const home = homeGymId(clientId);
  const want = gymId ?? home;
  const days = data.program_days
    .filter(
      (pd) =>
        pd.client_id === clientId &&
        (pd.week_number < before.week || (pd.week_number === before.week && pd.day_of_week < before.dayOfWeek))
    )
    .sort((a, b) => b.week_number - a.week_number || b.day_of_week - a.day_of_week);
  for (const pd of days) {
    for (const wa of data.workout_assignments.filter((x) => x.program_day_id === pd.id && x.exercise_id === exerciseId)) {
      const logs = sr.logs
        .filter((sl) => sl.workout_assignment_id === wa.id && (sl.gym_id ?? home) === want)
        .sort((a, b) => a.set_number - b.set_number);
      if (logs.length) return { assignment: wa, weekNumber: pd.week_number, logs };
    }
  }
  return null;
}

// The client's note on a programme is a weekly one (30 Sep): it counts for
// the week it was written in, so each Monday it starts empty again. Last
// week's words stay in the coach's feed; the record is simply overwritten
// when they write this week's.
function thisWeeksProgramNote(clientId: number, programId: number) {
  const n = (getData().client_program_notes ?? []).find((x) => x.client_id === clientId && x.program_id === programId);
  if (!n || !n.text.trim()) return null;
  return weekStart(localDateStr(new Date(n.updated_at))) === weekStart(localDateStr()) ? n : null;
}

export function getClientProgramNote(clientId: number, programId: number): string {
  return thisWeeksProgramNote(clientId, programId)?.text ?? "";
}

export function getClientProgramNoteMeta(clientId: number, programId: number): { text: string; updatedAt: string; seen: boolean } | null {
  const n = thisWeeksProgramNote(clientId, programId);
  return n ? { text: n.text, updatedAt: n.updated_at, seen: !!n.coach_seen_at && n.coach_seen_at >= n.updated_at } : null;
}

/** The coach opened the client's note on a programme: it is not new again until the client writes. */
export function markProgramNoteSeen(programId: number, chat: ChatCoachView, food: FoodRows, ck: CheckInRows, sr: SetRows) {
  const n = (getData().client_program_notes ?? []).find((x) => x.program_id === programId);
  if (!n || n.coach_seen_at === n.updated_at) return;
  n.coach_seen_at = n.updated_at;
  persist();
  markClientEventsSeen(n.client_id, { ids: [`program-note-${n.id}`] }, chat, food, ck, sr);
}

export function getClientIdForProgram(programId: number): number | null {
  return getData().training_programs.find((p) => p.id === programId)?.client_id ?? null;
}

export function setClientProgramNote(clientId: number, programId: number, text: string) {
  const data = getData();
  if (!data.client_program_notes) data.client_program_notes = [];
  const clean = text.trim();
  const existing = data.client_program_notes.find((n) => n.client_id === clientId && n.program_id === programId);
  if (!clean) {
    if (existing) data.client_program_notes = data.client_program_notes.filter((n) => n !== existing);
  } else if (existing) {
    existing.text = clean;
    existing.updated_at = new Date().toISOString();
  } else {
    data.client_program_notes.push({ id: allocId("client_program_notes"), client_id: clientId, program_id: programId, text: clean, updated_at: new Date().toISOString() });
  }
  persist();
}

export function getCheckInNote(ck: CheckInRows, clientId: number, kind: CheckInNote["kind"], period: string): string | null {
  ck.need("getCheckInNote", clientId, { periods: [period] }, ["notes"]);
  return ck.notes.find((n) => n.client_id === clientId && n.kind === kind && n.period === period)?.text ?? null;
}

/** Newest first, for the coach. */
export function listCheckInNotes(ck: CheckInRows, clientId: number, limit = 20): CheckInNote[] {
  ck.need("listCheckInNotes", clientId, "all", ["notes"]);
  return ck.notes
    .filter((n) => n.client_id === clientId)
    .sort((a, b) => (a.period < b.period ? 1 : a.period > b.period ? -1 : a.created_at < b.created_at ? 1 : -1))
    .slice(0, limit);
}

// ---- Reordering and copying within a day / week ----

// Sets the order of a day's exercises to the given assignment ids; anything
// on the day but not in the list keeps its place after them.
/**
 * The sessions of one week, in the order the coach dragged them into. A
 * session's place in its week IS day_of_week, so this renumbers them 1..N
 * without gaps; everything hanging off a session (its exercises, cardio and
 * the client's logs) travels with it, since only the number changes.
 */
export function reorderSessions(clientId: number, week: number, orderedIds: number[]) {
  const data = getData();
  const inWeek = data.program_days.filter((pd) => pd.client_id === clientId && pd.week_number === week);
  const rest = inWeek.filter((pd) => !orderedIds.includes(pd.id)).sort((a, b) => a.day_of_week - b.day_of_week);
  const sequence = [...orderedIds.map((id) => inWeek.find((pd) => pd.id === id)).filter((pd): pd is ProgramDay => !!pd), ...rest];
  if (sequence.length !== inWeek.length) return;
  sequence.forEach((pd, i) => (pd.day_of_week = i + 1));
  // Which session is later than which is the weight rule's to read again (runProgressPass).
  markProgressClient(clientId);
  persist();
}

export function reorderAssignments(programDayId: number, orderedIds: number[]) {
  const data = getData();
  const onDay = data.workout_assignments.filter((wa) => wa.program_day_id === programDayId);
  const rest = onDay.filter((wa) => !orderedIds.includes(wa.id)).sort((a, b) => a.order_index - b.order_index);
  const sequence = [...orderedIds.map((id) => onDay.find((wa) => wa.id === id)).filter((wa): wa is WorkoutAssignment => !!wa), ...rest];
  sequence.forEach((wa, i) => (wa.order_index = i));
  persist();
}

// Copies one day's label, rest flag and exercises onto another day of the
// same client. Replaces what was there, so copying twice doesn't double up.
export function copyProgramDay(fromDayId: number, toDayId: number) {
  if (fromDayId === toDayId) return;
  const data = getData();
  const src = data.program_days.find((d) => d.id === fromDayId);
  const dest = data.program_days.find((d) => d.id === toDayId);
  if (!src || !dest || src.client_id !== dest.client_id) return;

  dest.label = src.label;
  const replacedIds = data.workout_assignments.filter((wa) => wa.program_day_id === dest.id).map((wa) => wa.id);
  data.workout_assignments = data.workout_assignments.filter((wa) => wa.program_day_id !== dest.id);
  data.assignment_custom_values = data.assignment_custom_values.filter((v) => !replacedIds.includes(v.workout_assignment_id));

  const srcAssignments = data.workout_assignments
    .filter((wa) => wa.program_day_id === src.id)
    .sort((a, b) => a.order_index - b.order_index);
  for (const wa of srcAssignments) {
    const id = allocId("workout_assignments");
    // The prescription only: what the client did (warm-ups, a swap) stays on the week they did it, and a reset stays on
    // the row the coach typed it on (copiedWeights, 23 Oct).
    data.workout_assignments.push({ ...copiedWeights(wa), sets_removed: undefined, warmup_sets: undefined, swap: undefined, swap_set_ids: undefined, id, program_day_id: dest.id });
    for (const v of data.assignment_custom_values.filter((v) => v.workout_assignment_id === wa.id)) {
      data.assignment_custom_values.push({ ...v, id: allocId("assignment_custom_values"), workout_assignment_id: id });
    }
  }

  // Cardio is part of the session too; the target's own goes, ticks and all.
  data.cardio_entries = data.cardio_entries ?? [];
  const replacedCardio = new Set(data.cardio_entries.filter((c) => c.program_day_id === dest.id).map((c) => c.id));
  // Their ticks through the sets' door (dropTicksOfEntries): memory as before; pg a tombstone, the DELETE after the save.
  dropTicksOfEntries("w.remove.copyOver", dest.client_id, replacedCardio);
  data.cardio_entries = data.cardio_entries.filter((c) => c.program_day_id !== dest.id);
  for (const c of data.cardio_entries.filter((c) => c.program_day_id === src.id)) {
    data.cardio_entries.push({ ...c, ...cardioFieldsCopy(c), id: allocId("cardio_entries"), program_day_id: dest.id });
  }
  persist();
}

/**
 * Copies a session into a new session at the end of its week and, with
 * `laterWeeks`, at the end of every later week of its programme too. Always
 * appended rather than placed at a number, so a later week with fewer
 * sessions never grows empty ones to reach it. A week that already has the
 * most sessions a week holds is skipped. Returns the new session, or null
 * when the session's own week is full.
 */
export function copyProgramDayToNewSession(fromDayId: number, laterWeeks: boolean): ProgramDay | null {
  const src = getData().program_days.find((d) => d.id === fromDayId);
  if (!src) return null;
  const created = addSession(src.client_id, src.week_number, false);
  if (!created) return null;
  copyProgramDay(fromDayId, created.id);
  if (laterWeeks) {
    const program = getProgramForWeek(src.client_id, src.week_number);
    if (program) {
      for (let week = src.week_number + 1; week < program.start_week + program.total_weeks; week++) {
        const dest = addSession(src.client_id, week, false);
        if (dest) copyProgramDay(fromDayId, dest.id);
      }
    }
  }
  persist();
  return created;
}


// ---- Exercise library videos: one demo per exercise, shared everywhere it
// is prescribed. Set once, it follows the exercise onto every client's
// sheet until the coach changes it. ----

export function setExerciseVideoUrl(exerciseId: number, url: string | null) {
  const data = getData();
  const exercise = data.exercises.find((e) => e.id === exerciseId);
  if (!exercise) return;
  exercise.video_url = url && url.trim() ? url.trim() : null;
  persist();
}

export function saveLibraryVideoUpload(exerciseId: number, buffer: Buffer, mimeType: string): string {
  const ext = (mimeType.split("/")[1] || "mp4").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "mp4";
  const dir = path.join(DATA_DIR, "uploads", "library");
  fs.mkdirSync(dir, { recursive: true });
  for (const existing of fs.readdirSync(dir)) {
    if (existing.startsWith(`${exerciseId}.`)) trashFile(path.join(dir, existing));
  }
  const filename = `${exerciseId}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return `/uploads/library/${filename}`;
}

// After copying a day within a week, the coach can push the same day onto
// the same weekday of every later week of the programme too. Each later
// week's day is replaced the same way copyProgramDay replaces its target.
/**
 * The same session in the programme's later weeks (the same slot, as
 * copyProgramDayToLaterWeeks matches them), for deleting it from the rest of
 * the programme (20 Oct). One the client has logged anything on is left out.
 */
export function laterSameSlotSessions(sr: SetRows, programDayId: number): number[] {
  const data = getData();
  const day = data.program_days.find((d) => d.id === programDayId);
  if (!day) return [];
  sr.needLogged("laterSameSlotSessions", day.client_id);
  const program = listPrograms(day.client_id).find((p) => day.week_number >= p.start_week && day.week_number < p.start_week + p.total_weeks);
  if (!program) return [];
  const out: number[] = [];
  for (let week = day.week_number + 1; week < program.start_week + program.total_weeks; week++) {
    const target = sessionAt(day.client_id, week, day.day_of_week);
    if (!target) continue;
    const rows = new Set(data.workout_assignments.filter((wa) => wa.program_day_id === target.id).map((wa) => wa.id));
    const cardio = new Set((data.cardio_entries ?? []).filter((c) => c.program_day_id === target.id).map((c) => c.id));
    const logged = sr.logs.some((l) => rows.has(l.workout_assignment_id)) || sr.ticks.some((l) => cardio.has(l.cardio_entry_id));
    if (!logged) out.push(target.id);
  }
  return out;
}

export function copyProgramDayToLaterWeeks(fromDayId: number, toDayId: number): number {
  const data = getData();
  const dest = data.program_days.find((d) => d.id === toDayId);
  if (!dest) return 0;
  const program = listPrograms(dest.client_id).find(
    (p) => dest.week_number >= p.start_week && dest.week_number < p.start_week + p.total_weeks
  );
  if (!program) return 0;
  let touched = 0;
  for (let week = dest.week_number + 1; week < program.start_week + program.total_weeks; week++) {
    const target = sessionAt(dest.client_id, week, dest.day_of_week, true);
    if (!target) continue;
    copyProgramDay(fromDayId, target.id);
    touched += 1;
  }
  return touched;
}

// Empties a day in one go: every exercise on it, with the sets logged
// against them and their custom-column values. The day itself stays, with
// its label, so it can be rebuilt or marked rest.
export function clearProgramDay(sr: SetRows, programDayId: number) {
  const data = getData();
  const ids = data.workout_assignments.filter((wa) => wa.program_day_id === programDayId).map((wa) => wa.id);
  if (ids.length === 0) return;
  keepSessions(sr, [programDayId]);
  dropSetsOfRows("w.remove.day", data.program_days.find((pd) => pd.id === programDayId)?.client_id ?? 0, ids);
  data.assignment_custom_values = data.assignment_custom_values.filter((v) => !ids.includes(v.workout_assignment_id));
  data.workout_assignments = data.workout_assignments.filter((wa) => !ids.includes(wa.id));
  persist();
}

// After the coach reorders a day, the same order can be pushed onto that
// weekday in every later week of the programme. Matched by exercise: rows
// for exercises the source day has take its order; anything else on the
// later day keeps its relative place after them.
export function applyDayOrderToLaterWeeks(programDayId: number): number {
  const data = getData();
  const src = data.program_days.find((d) => d.id === programDayId);
  if (!src) return 0;
  const program = listPrograms(src.client_id).find(
    (p) => src.week_number >= p.start_week && src.week_number < p.start_week + p.total_weeks
  );
  if (!program) return 0;
  const sequence = data.workout_assignments
    .filter((wa) => wa.program_day_id === src.id)
    .sort((a, b) => a.order_index - b.order_index)
    .map((wa) => wa.exercise_id);
  let touched = 0;
  for (let week = src.week_number + 1; week < program.start_week + program.total_weeks; week++) {
    const day = sessionAt(src.client_id, week, src.day_of_week);
    if (!day) continue;
    const rows = data.workout_assignments.filter((wa) => wa.program_day_id === day.id).sort((a, b) => a.order_index - b.order_index);
    if (rows.length === 0) continue;
    const rank = (wa: WorkoutAssignment) => {
      const i = sequence.indexOf(wa.exercise_id);
      return i < 0 ? sequence.length + wa.order_index : i;
    };
    [...rows].sort((a, b) => rank(a) - rank(b)).forEach((wa, i) => (wa.order_index = i));
    touched += 1;
  }
  if (touched > 0) persist();
  return touched;
}

// ---------------------------------------------------------------------------
// Pending-changes bar: one day's queued edits, applied together.
//
// Everything the coach changed on a day card since the last Apply arrives
// as one payload and lands in one persist. With `alsoRemaining`, the same
// weekday in each later week of the programme gets the same treatment,
// matched by exercise rather than by row, except weeks the client has
// already logged sets against: those are left alone and reported back by
// their programme-relative label ("W3").

export type DayFieldKey = "sets" | "reps" | "targetWeight" | "rpe" | "tempo" | "rest" | "distance" | "time" | "notes";
export type DayFieldValues = Partial<Record<DayFieldKey, string>>;

/** The old payload's keys for a cardio row (still taken): its name, the four first figures and its note. */
export type CardioFieldKey = "name" | "time" | "pace" | "incline" | "distance" | "notes";
export type CardioFieldValues = Partial<Record<CardioFieldKey, string>>;

/**
 * One cardio row's change in a day's payload (2 Dec, Alex: each cardio asks its own fields; app/lib/cardioFields.ts).
 * - `fieldDefs`: the row's whole new list of fields, in order (cleaned with cleanCardioFields on the server). A field
 *   no longer in it loses its figure (one of the four columns emptied, any other taken out of `values`). Left out, the
 *   row keeps the list it has.
 * - `figures`: figures by field key, any key the row asks (after `fieldDefs` is applied): `time`, `pace`, `incline`,
 *   `distance` go to their columns, any other (`damper`, `own-…`) to `values`. Trimmed and cut to MAX_CARDIO_FIGURE;
 *   on a row with its own list a bare number takes the field's unit (withCardioUnit). "" empties it. A key the row
 *   doesn't ask is dropped.
 * - `name`, `notes`: as before.
 * - The old shape still works: `time`, `pace`, `incline`, `distance` as top-level keys are figures too (`figures` wins
 *   on the same key).
 * An added row is the same shape with a `name`; without `fieldDefs` (the old shape) it has no list of its own and asks
 * the four, as every row did before.
 */
export type CardioRowChange = CardioFieldValues & {
  fieldDefs?: CardioFieldDef[];
  figures?: Record<string, string>;
};
export type CardioChanges = {
  /** entry id -> its change. */
  fields: Record<string, CardioRowChange>;
  removed: number[];
  added: CardioRowChange[];
  /** Full order of the surviving cardio ids, or null if untouched. */
  order?: number[] | null;
};

/** A row's figures in a change, old shape and new together (`figures` wins), strings only. */
function cardioChangeFigures(raw: CardioRowChange): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of LEGACY_CARDIO_KEYS) if (typeof raw[k] === "string") out[k] = raw[k]!;
  if (raw.figures && typeof raw.figures === "object")
    for (const [k, v] of Object.entries(raw.figures)) if (typeof v === "string" && k) out[k] = v;
  return out;
}

/** A row's list of fields set by the coach: deep copied, the figures of fields it no longer asks gone, and stamped now
    (`fields_at`), so a new row of that name starts from it (coachCardioRows). */
function setCardioFieldList(row: CardioEntry, defs: CardioFieldDef[], at = new Date().toISOString()) {
  const keys = new Set(defs.map((f) => f.key));
  for (const k of LEGACY_CARDIO_KEYS) if (!keys.has(k) && row[k]) row[k] = "";
  if (row.values) {
    const kept = Object.fromEntries(Object.entries(row.values).filter(([k]) => keys.has(k)));
    if (Object.keys(kept).length) row.values = kept;
    else delete row.values;
  }
  row.fields = defs.map((f) => ({ ...f }));
  row.fields_at = at;
}

/** A figure kept under `values` by its key, or taken out when emptied (never a key an object already has). */
function putCardioValue(row: CardioEntry, key: string, value: string) {
  if (!isSafeCardioKey(key)) return;
  if (value) row.values = { ...(row.values ?? {}), [key]: value };
  else if (row.values && Object.prototype.hasOwnProperty.call(row.values, key)) {
    const rest = Object.fromEntries(Object.entries(row.values).filter(([k]) => k !== key));
    if (Object.keys(rest).length) row.values = rest;
    else delete row.values;
  }
}

/** Figures written on a row: only fields it asks, trimmed and cut, a bare number its unit on a row with its own list. */
function writeCardioFigures(row: CardioEntry, figures: Record<string, string>) {
  const asked = cardioFieldsOf(row);
  for (const [key, rawValue] of Object.entries(figures)) {
    const def = asked.find((f) => f.key === key);
    if (!def) continue;
    let value = rawValue.trim().slice(0, MAX_CARDIO_FIGURE);
    if (row.fields) value = withCardioUnit(value, def.unit).slice(0, MAX_CARDIO_FIGURE);
    if (isLegacyCardioKey(key)) row[key] = value;
    else putCardioValue(row, key, value);
  }
}

/** A cardio row's change applied (name, note, its list of fields, then its figures). */
function applyCardioRowChange(row: CardioEntry, raw: CardioRowChange, at?: string) {
  if (typeof raw.name === "string") row.name = raw.name.trim();
  if (typeof raw.notes === "string") row.notes = raw.notes.trim();
  if (raw.fieldDefs !== undefined) {
    const defs = cleanCardioFields(raw.fieldDefs);
    if (defs) setCardioFieldList(row, defs, at);
  }
  writeCardioFigures(row, cardioChangeFigures(raw));
}

/** A copy of a cardio row's own fields and figures, never shared with the row it came from. Spread after the row
    (`{ ...c, ...cardioFieldsCopy(c) }`): its `fields_at` is left behind, a copy not being the coach setting the list. */
export function cardioFieldsCopy(c: Pick<CardioEntry, "fields" | "values">): Pick<CardioEntry, "fields" | "values" | "fields_at"> {
  // Only what the row has, so a row from before stays one (no `fields` key on it at all).
  return {
    ...(c.fields ? { fields: c.fields.map((f) => ({ ...f })) } : {}),
    ...(c.values ? { values: { ...c.values } } : {}),
    fields_at: undefined,
  };
}

/** The cardio rows a client's coach has set, every client of theirs: the lists the coach set latest first (`fields_at`),
    then the rest newest first (by id); a rogue session's are the client's own and left out. */
function coachCardioRows(clientId: number): CardioEntry[] {
  const data = getData();
  const coachId = coachIdOfClient(clientId);
  const clientIds = new Set(coachId == null ? [clientId] : data.clients.filter((c) => c.coach_id === coachId).map((c) => c.id));
  const dayIds = new Set(data.program_days.filter((d) => clientIds.has(d.client_id) && !d.free).map((d) => d.id));
  return (data.cardio_entries ?? [])
    .filter((c) => dayIds.has(c.program_day_id))
    .sort((a, b) => (b.fields_at ?? "").localeCompare(a.fields_at ?? "") || b.id - a.id);
}

/** What each cardio of the coach asks, by its name in lower case: the list they set last for it (`fields_at`), else
    its newest row's (a row from before fields, the four). The coach's Training tab starts a new row of that name with it (startingCardioFields). */
export function coachCardioFieldSets(clientId: number): Record<string, CardioFieldDef[]> {
  const out: Record<string, CardioFieldDef[]> = {};
  for (const r of coachCardioRows(clientId)) {
    const k = r.name.trim().toLowerCase();
    if (k && !(k in out)) out[k] = cardioFieldsOf(r).map((f) => ({ ...f }));
  }
  return out;
}

/** The fields a row added through a day's payload asks: its own list when sent (the coach's Training tab always sends
    one, startingCardioFields), else none: a row added the old way (the old admin's builder, its four top-level figures)
    stays a row from before, the four, so its later Pace or Incline edits land as they always did. */
function addedCardioFields(raw: CardioRowChange): CardioFieldDef[] | null {
  return raw.fieldDefs !== undefined ? cleanCardioFields(raw.fieldDefs) : null;
}

export function getClientIdForCardio(entryId: number): number | null {
  const data = getData();
  const entry = (data.cardio_entries ?? []).find((c) => c.id === entryId);
  if (!entry) return null;
  return data.program_days.find((pd) => pd.id === entry.program_day_id)?.client_id ?? null;
}

export function isCardioDone(sr: SetRows, entryId: number): boolean {
  // The ticks through the sets' door (quest 10, with the sets since 22 Nov): the entry's session's, said first.
  const day = (getData().cardio_entries ?? []).find((c) => c.id === entryId)?.program_day_id;
  if (day != null) sr.needTicks("isCardioDone", [day]);
  return sr.ticks.some((l) => l.cardio_entry_id === entryId);
}

/**
 * Tick or untick a cardio entry. A double tap is idempotent either way. Through the sets' door (quest 10): memory today's
 * lines on the store; with SETS_STORE=pg one transaction under the client's lock beside their sets. `stillOn` (the
 * outbox's "still the session it was ticked in") is looked at again inside it: false leaves it untouched (false back).
 */
export async function setCardioDone(entryId: number, done: boolean, at: Date | string | null = null, stillOn?: () => boolean): Promise<boolean> {
  const clientId = getClientIdForCardio(entryId);
  const dayId = (getData().cardio_entries ?? []).find((c) => c.id === entryId)?.program_day_id;
  if (clientId == null || dayId == null) {
    // As before: the store's list made sure of first, then nothing.
    if (!SETS_PG) await writeSets("w.cardio.tick", 0, () => [], (box) => void (box.ticks = box.ticks));
    return true;
  }
  return writeSets(
    "w.cardio.tick",
    clientId,
    () => [],
    (box) => {
      if (stillOn && !stillOn()) return false;
      // With SETS_STORE=pg the coach may have taken the cardio out while this waited on the client's chain: nothing to
      // do, as memory mode's tap on a gone cardio (memory mode: the same answer as the look just above, nothing between).
      if (getClientIdForCardio(entryId) !== clientId) return true;
      const ticks = box.ticks;
      box.ticks = ticks;
      const has = ticks.some((l) => l.cardio_entry_id === entryId);
      if (done && !has) ticks.push({ id: box.allocTick(), cardio_entry_id: entryId, client_id: clientId, done_at: localStamp(stampDate(at)) });
      else if (!done && has) box.ticks = ticks.filter((l) => l.cardio_entry_id !== entryId);
      else return true;
      box.persist();
      return true;
    },
    { ticks: () => [dayId] }
  );
}

export function listCardioForDay(programDayId: number): CardioEntry[] {
  return (getData().cardio_entries ?? [])
    .filter((c) => c.program_day_id === programDayId)
    .sort((a, b) => a.order_index - b.order_index);
}

export type DayChanges = {
  programDayId: number;
  alsoRemaining: boolean;
  label: string | null;
  rest: boolean | null;
  cardio: CardioChanges;
  /** assignment id -> changed fields, as the coach typed them. */
  fields: Record<string, DayFieldValues>;
  /** assignment id -> column id -> value. */
  custom: Record<string, Record<string, string>>;
  /** assignment id -> gym id -> weight, for the client's gyms after the home one. */
  gyms?: Record<string, Record<string, string>>;
  /**
   * assignment id -> the coach's own fields typed on it (2 Dec, Alex: Columns' Add a field on Exercises): each figure
   * by its field's key with the field itself, `""` taking it off the row. Mirrored by exercise, as `fields`.
   */
  own?: Record<string, OwnFigureChange[]>;
  removed: number[];
  added: { exerciseId: number; fields: DayFieldValues; /** The exercise's variation asked for (close grip…). */ variationId?: number | null; /** Its own fields typed as it was added. */ own?: OwnFigureChange[] }[];
  /** assignment id -> the exercise that replaces it (the Edit dialog's Replace, 20 Oct): the row keeps its place and figures. */
  swap?: Record<string, number>;
  /** Full order of the surviving assignment ids, or null if untouched. */
  order: number[] | null;
};

/** One figure of a coach's own exercise field: the field (its label and unit) and what was typed. */
export type OwnFigureChange = { label: string; unit?: string; value: string };

/**
 * The coach's own figures written on an exercise row (2 Dec, Alex): only a field with a figure is on the row, in the
 * order typed; a figure emptied takes its field off. The row's lists are replaced, never changed in place, so a copy
 * that shares them with the row it came from is never touched.
 */
export function writeOwnFigures(row: WorkoutAssignment, changes: unknown) {
  if (!Array.isArray(changes)) return;
  let fields = [...(row.own_fields ?? [])];
  let values = { ...(row.own_values ?? {}) };
  for (const c of changes) {
    if (!c || typeof c !== "object") continue;
    const o = c as Record<string, unknown>;
    const def = cleanCardioFields([{ label: o.label, unit: o.unit }])?.[0];
    if (!def || typeof o.value !== "string") continue;
    const value = ownExerciseFigure(o.value, def.unit);
    if (value) {
      if (fields.some((f) => f.key === def.key)) fields = fields.map((f) => (f.key === def.key ? def : f));
      else fields.push(def);
      values[def.key] = value;
    } else {
      fields = fields.filter((f) => f.key !== def.key);
      values = Object.fromEntries(Object.entries(values).filter(([k]) => k !== def.key));
    }
  }
  if (fields.length) row.own_fields = fields;
  else delete row.own_fields;
  if (Object.keys(values).length) row.own_values = values;
  else delete row.own_values;
}

function typedDayFields(raw: DayFieldValues) {
  const out: Partial<Pick<WorkoutAssignment, "sets" | "reps" | "target_weight_kg" | "rpe_target" | "tempo" | "rest_seconds" | "distance" | "time" | "notes">> = {};
  const num = (v: string | undefined) => {
    const t = (v ?? "").trim().replace(",", ".");
    return t ? Number(t) : null;
  };
  if (raw.sets != null) out.sets = Math.max(1, Number(raw.sets) || 1);
  if (raw.reps != null) out.reps = String(raw.reps);
  if (raw.targetWeight != null) out.target_weight_kg = num(raw.targetWeight);
  if (raw.rpe != null) out.rpe_target = num(raw.rpe);
  if (raw.tempo != null) out.tempo = raw.tempo.trim() || null;
  if (raw.rest != null) out.rest_seconds = parseRestSeconds(raw.rest);
  if (raw.distance != null) out.distance = raw.distance.trim() || null;
  if (raw.time != null) out.time = raw.time.trim() || null;
  if (raw.notes != null) out.notes = raw.notes.trim() || null;
  return out;
}

export function applyDayChanges(sr: SetRows, changes: DayChanges): { skipped: string[] } {
  const data = getData();
  const src = data.program_days.find((d) => d.id === changes.programDayId);
  if (!src) return { skipped: [] };
  sr.need("applyDayChanges", src.client_id);

  // Only rows on this day can be removed from it. Without this a removed id
  // from anywhere (another day, another client) was deleted with its logged
  // sets.
  const removed = changes.removed.filter((id) =>
    data.workout_assignments.some((wa) => wa.id === id && wa.program_day_id === src.id)
  );

  // Remember which exercise each removed row was, so later weeks can drop
  // the same exercise rather than a row id they do not have.
  const removedExerciseIds = removed
    .map((id) => data.workout_assignments.find((wa) => wa.id === id)?.exercise_id)
    .filter((x): x is number => typeof x === "number");

  // The fields each added cardio asks, worked out once so every week's copy asks the same (none: the old shape, the four).
  const addedCardioDefs = changes.cardio.added.map((add) => addedCardioFields(add ?? {}));
  const cardioFieldsAt = new Date().toISOString();

  const applyTo = (day: ProgramDay, mirror: boolean) => {
    // Swaps, reps and weights typed in place: the weight rule reads the client's exercises again (runProgressPass).
    markProgressClient(day.client_id);
    const rows = () => data.workout_assignments.filter((wa) => wa.program_day_id === day.id);
    const byExercise = (exerciseId: number) =>
      rows()
        .sort((a, b) => a.order_index - b.order_index)
        .find((wa) => wa.exercise_id === exerciseId);

    if (changes.label != null) day.label = changes.label;

    // Removals first, so a rest toggle on a now-empty day can take.
    const dropIds = mirror
      ? rows().filter((wa) => removedExerciseIds.includes(wa.exercise_id)).map((wa) => wa.id)
      : removed;
    if (dropIds.length) {
      keepSessions(sr, [day.id]);
      dropSetsOfRows("w.remove.applyTo", day.client_id, dropIds);
      data.assignment_custom_values = data.assignment_custom_values.filter((v) => !dropIds.includes(v.workout_assignment_id));
      data.workout_assignments = data.workout_assignments.filter((wa) => !dropIds.includes(wa.id));
    }

    if (!mirror)
      for (const [idStr, exerciseId] of Object.entries(changes.swap ?? {})) {
        const target = rows().find((wa) => wa.id === Number(idStr));
        if (!target || !Number.isInteger(exerciseId) || target.exercise_id === exerciseId) continue;
        target.exercise_id = exerciseId;
        target.variation_id = null;
      }

    for (const [idStr, raw] of Object.entries(changes.fields)) {
      const srcRow = data.workout_assignments.find((wa) => wa.id === Number(idStr));
      const target = mirror ? (srcRow ? byExercise(srcRow.exercise_id) : undefined) : srcRow;
      if (!target || target.program_day_id !== day.id) continue;
      const typed = typedDayFields(raw);
      if ("notes" in typed && typed.notes !== target.notes) {
        target.note_at = typed.notes ? new Date().toISOString() : null;
        target.note_read = false;
        if (!typed.notes) target.note_kind = null;
      }
      const weighed = "target_weight_kg" in typed && typed.target_weight_kg !== target.target_weight_kg;
      if ("sets" in typed && typed.sets !== target.sets) delete target.sets_removed;
      Object.assign(target, typed);
      // A weight the coach types is theirs, and on a running plan a reset (a later week's copy of the edit its carry):
      // see typeWeight.
      if (weighed) typeWeight(sr, target, null, target.target_weight_kg, mirror);
    }

    for (const [idStr, cols] of Object.entries(changes.custom)) {
      const srcRow = data.workout_assignments.find((wa) => wa.id === Number(idStr));
      const target = mirror ? (srcRow ? byExercise(srcRow.exercise_id) : undefined) : srcRow;
      if (!target || target.program_day_id !== day.id) continue;
      for (const [colStr, value] of Object.entries(cols)) {
        const columnId = Number(colStr);
        const existing = data.assignment_custom_values.find(
          (v) => v.workout_assignment_id === target.id && v.column_id === columnId
        );
        if (existing) existing.value = value;
        else
          data.assignment_custom_values.push({
            id: allocId("assignment_custom_values"),
            workout_assignment_id: target.id,
            column_id: columnId,
            value,
          });
      }
    }

    // The coach's own fields (2 Dec): by row here, by exercise on a later week.
    for (const [idStr, figures] of Object.entries(changes.own ?? {})) {
      const srcRow = data.workout_assignments.find((wa) => wa.id === Number(idStr));
      const target = mirror ? (srcRow ? byExercise(srcRow.exercise_id) : undefined) : srcRow;
      if (!target || target.program_day_id !== day.id) continue;
      writeOwnFigures(target, figures);
    }

    // A gym's weight the coach types is theirs too, and on a running plan a
    // reset for that gym (typeWeight); cleared, the gym starts from the Weight
    // column again.
    for (const [idStr, gyms] of Object.entries(changes.gyms ?? {})) {
      const srcRow = data.workout_assignments.find((wa) => wa.id === Number(idStr));
      const target = mirror ? (srcRow ? byExercise(srcRow.exercise_id) : undefined) : srcRow;
      if (!target || target.program_day_id !== day.id) continue;
      const own = new Set(listClientGyms(day.client_id, true).map((g) => String(g.id)));
      for (const [gymStr, raw] of Object.entries(gyms)) {
        if (!own.has(gymStr)) continue;
        const t = raw.trim().replace(",", ".");
        const kg = t && Number.isFinite(Number(t)) ? Number(t) : null;
        const entry = target.gym_targets?.[gymStr];
        // The same figure sent again changes nothing (as the Weight column's own).
        if (kg != null && entry?.kg === kg) continue;
        if (kg == null && !entry) continue;
        typeWeight(sr, target, Number(gymStr), kg, mirror);
      }
    }

    for (const add of changes.added) {
      if (mirror && byExercise(add.exerciseId)) continue;
      const typed = typedDayFields({ sets: "3", reps: "", targetWeight: "", rpe: "", tempo: "", rest: "", distance: "", time: "", notes: "", ...add.fields });
      const fresh: WorkoutAssignment = {
        id: allocId("workout_assignments"),
        program_day_id: day.id,
        exercise_id: add.exerciseId,
        ...(add.variationId != null && data.exercises.find((e) => e.id === add.exerciseId)?.variations?.some((v) => v.id === add.variationId) ? { variation_id: add.variationId } : {}),
        order_index: rows().length,
        sets: typed.sets ?? 3,
        reps: typed.reps ?? "",
        target_weight_kg: typed.target_weight_kg ?? null,
        rpe_target: typed.rpe_target ?? null,
        rest_seconds: typed.rest_seconds ?? null,
        distance: typed.distance ?? null,
        time: typed.time ?? null,
        tempo: typed.tempo ?? null,
        notes: typed.notes ?? null,
        demo_url: null,
        note_kind: null,
        note_at: typed.notes ? new Date().toISOString() : null,
        note_read: false,
        // A weight typed on a new row is the coach's own: see progressTargetFromLogs.
        target_set_at: typed.target_weight_kg != null ? new Date().toISOString() : null,
      };
      writeOwnFigures(fresh, add.own);
      data.workout_assignments.push(fresh);
    }

    if (changes.order) {
      const onDay = rows();
      if (mirror) {
        // Same exercise sequence as the source day; strangers keep their place after.
        const sequence = data.workout_assignments
          .filter((wa) => wa.program_day_id === src.id)
          .sort((a, b) => a.order_index - b.order_index)
          .map((wa) => wa.exercise_id);
        const rank = (wa: WorkoutAssignment) => {
          const i = sequence.indexOf(wa.exercise_id);
          return i < 0 ? sequence.length + wa.order_index : i;
        };
        [...onDay].sort((a, b) => rank(a) - rank(b)).forEach((wa, i) => (wa.order_index = i));
      } else {
        const wanted = changes.order;
        const rest = onDay.filter((wa) => !wanted.includes(wa.id)).sort((a, b) => a.order_index - b.order_index);
        const sequence = [
          ...wanted.map((id) => onDay.find((wa) => wa.id === id)).filter((wa): wa is WorkoutAssignment => !!wa),
          ...rest,
        ];
        sequence.forEach((wa, i) => (wa.order_index = i));
      }
    }

    // Cardio: by id on the source day, by name on a mirrored one.
    if (!data.cardio_entries) data.cardio_entries = [];
    const cardioRows = () => data.cardio_entries.filter((c) => c.program_day_id === day.id);
    const cardioTarget = (id: number) => {
      const srcRow = data.cardio_entries.find((c) => c.id === id);
      if (!srcRow) return undefined;
      return mirror ? cardioRows().find((c) => c.name.trim().toLowerCase() === srcRow.name.trim().toLowerCase()) : srcRow;
    };
    const dropCardio = changes.cardio.removed.map((id) => cardioTarget(id)?.id).filter((x): x is number => typeof x === "number");
    if (dropCardio.length) keepSessions(sr, [day.id]);
    if (dropCardio.length) data.cardio_entries = data.cardio_entries.filter((c) => !dropCardio.includes(c.id));
    for (const [idStr, raw] of Object.entries(changes.cardio.fields)) {
      const target = cardioTarget(Number(idStr));
      if (!target || target.program_day_id !== day.id || !raw || typeof raw !== "object") continue;
      // Its name, note, list of fields and figures (2 Dec: the fields its own; a later week's twin takes the same list).
      applyCardioRowChange(target, raw, cardioFieldsAt);
    }
    changes.cardio.added.forEach((add, i) => {
      const name = (add?.name ?? "").trim();
      if (!name) return;
      if (mirror && cardioRows().some((c) => c.name.trim().toLowerCase() === name.toLowerCase())) return;
      const row: CardioEntry = {
        id: allocId("cardio_entries"),
        program_day_id: day.id,
        name,
        time: "",
        pace: "",
        incline: "",
        distance: "",
        notes: typeof add.notes === "string" ? add.notes.trim() : "",
        order_index: cardioRows().length,
      };
      // Every week's new row its own copy of the one list, set by the coach now; sent without one, a row from before.
      const defs = addedCardioDefs[i];
      if (defs) setCardioFieldList(row, defs, cardioFieldsAt);
      writeCardioFigures(row, cardioChangeFigures(add));
      data.cardio_entries.push(row);
    });
    // The order the rows were dragged into; anything not in it (a row added
    // just now) follows. A later week follows the source day's sequence by
    // name, as its exercises follow by exercise.
    if (changes.cardio.order) {
      const onDay = cardioRows();
      const byOrder = (a: CardioEntry, b: CardioEntry) => a.order_index - b.order_index;
      let sequence: CardioEntry[];
      if (mirror) {
        const names = data.cardio_entries.filter((c) => c.program_day_id === src.id).sort(byOrder).map((c) => c.name.trim().toLowerCase());
        const rank = (c: CardioEntry) => {
          const i = names.indexOf(c.name.trim().toLowerCase());
          return i < 0 ? names.length + c.order_index : i;
        };
        sequence = [...onDay].sort((a, b) => rank(a) - rank(b));
      } else {
        const wanted = changes.cardio.order;
        sequence = [
          ...wanted.map((id) => onDay.find((c) => c.id === id)).filter((c): c is CardioEntry => !!c),
          ...onDay.filter((c) => !wanted.includes(c.id)).sort(byOrder),
        ];
      }
      sequence.forEach((c, i) => (c.order_index = i));
    }

    // Rest only sticks on an empty day; a day with exercises or cardio
    // stays a workout.
    if (changes.rest != null) {
      if (changes.rest && (rows().length > 0 || cardioRows().length > 0)) day.is_rest = false;
      else day.is_rest = changes.rest;
    }
  };

  applyTo(src, false);

  const skipped: string[] = [];
  if (changes.alsoRemaining) {
    const program = listPrograms(src.client_id).find(
      (p) => src.week_number >= p.start_week && src.week_number < p.start_week + p.total_weeks
    );
    if (program) {
      for (let week = src.week_number + 1; week < program.start_week + program.total_weeks; week++) {
        const day = sessionAt(src.client_id, week, src.day_of_week, true);
        if (!day) continue;
        const ids = data.workout_assignments.filter((wa) => wa.program_day_id === day.id).map((wa) => wa.id);
        if (sr.logs.some((sl) => ids.includes(sl.workout_assignment_id))) {
          skipped.push(`W${week - program.start_week + 1}`);
          continue;
        }
        applyTo(day, true);
      }
    }
  }

  persist();
  return { skipped };
}


// ---------------------------------------------------------------------------
// Goals with tracking: the numbers behind each goal, gathered here and
// judged by app/lib/goalView.ts, which the coach's preview shares.

import type { GoalContext, GoalTracking, GoalView, LoggedSet, SeriesPoint } from "./goalView";
import { computeGoalView, describeTracking } from "./goalView";
export type { GoalTracking, GoalView } from "./goalView";

export function addClientGoal(clientId: number, text: string, tracking: GoalTracking | null = null, meetingId: number | null = null) {
  const data = getData();
  const count = data.client_goals.filter((g) => g.client_id === clientId).length;
  data.client_goals.push({
    id: allocId("client_goals"),
    client_id: clientId,
    term: "short",
    text,
    done: false,
    order_index: count,
    created_at: localDateStr(),
    tracked_by: tracking,
    meeting_id: meetingId,
  });
  persist();
}

/** Sets the order of a client's goals; ids not listed keep their place after. */
export function reorderClientGoals(clientId: number, orderedIds: number[]) {
  const data = getData();
  const mine = data.client_goals.filter((g) => g.client_id === clientId);
  const rest = mine.filter((g) => !orderedIds.includes(g.id)).sort((a, b) => a.order_index - b.order_index);
  const sequence = [...orderedIds.map((id) => mine.find((g) => g.id === id)).filter((g): g is ClientGoal => !!g), ...rest];
  sequence.forEach((g, i) => (g.order_index = i));
  persist();
}

export function updateClientGoal(id: number, text: string, tracking: GoalTracking | null) {
  const data = getData();
  const goal = data.client_goals.find((g) => g.id === id);
  if (!goal) return;
  goal.text = text;
  goal.tracked_by = tracking;
  persist();
}

export function getClientIdForGoal(id: number): number | null {
  return getData().client_goals.find((g) => g.id === id)?.client_id ?? null;
}

// The client's own calorie log is a figure a goal can track too ("Drop kcal
// to 2,400"), though it is not a check-in metric. One point per logged day.
export const KCAL_GOAL_KEY = "kcal";
function calorieSeries(food: FoodRows, clientId: number): { name: string; unit: string; series: SeriesPoint[] } {
  return {
    name: "Calories logged",
    unit: "kcal",
    series: listCalorieDays(food, clientId, 100000)
      .map((c) => ({ date: c.date, value: c.kcal }))
      .sort((a, b) => (a.date < b.date ? -1 : 1)),
  };
}

/** The food diary's daily macro totals, one point a day, as a goal can watch them. */
export const MACRO_GOAL_KEYS = { protein: "protein", carbs: "carbs", fat: "fat" } as const;
function macroSeries(food: FoodRows, clientId: number, which: keyof typeof MACRO_GOAL_KEYS): { name: string; unit: string; series: SeriesPoint[] } {
  const today = localDateStr();
  const from = (() => {
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() - 400);
    return localDateStr(d);
  })();
  const name = which === "protein" ? "Protein logged" : which === "carbs" ? "Carbs logged" : "Fat logged";
  return { name, unit: "g", series: getLoggedDays(food, clientId, from, today, "no-comments", null).days.map((d) => ({ date: d.date, value: d[which] })).sort((a, b) => (a.date < b.date ? -1 : 1)) };
}
const macroKey = (key: string): keyof typeof MACRO_GOAL_KEYS | null => (key === "protein" || key === "carbs" || key === "fat" ? key : null);

/** Series for a graph-choice key ("field-3" / "metric-7"), the calorie log, or a macro. */
function seriesForKey(food: FoodRows, clientId: number, key: string, ck: CheckInRows): { name: string; unit: string; series: SeriesPoint[] } | null {
  if (key === KCAL_GOAL_KEY) return calorieSeries(food, clientId);
  const macro = macroKey(key);
  if (macro) return macroSeries(food, clientId, macro);
  const choice = listGraphChoices(ck, clientId).find((c) => c.key === key);
  if (!choice) return null;
  // A Weight goal watches every weigh-in (23 Oct, Alex: bodyWeightReadings), in the unit its target was set in.
  if (WEIGHT_NAME.test(choice.name.trim())) return { name: choice.name, unit: choice.unit, series: bodyWeightReadings(ck, clientId).map((r) => ({ date: r.date, value: weightIn(r, choice.unit) })) };
  return { name: choice.name, unit: choice.unit, series: choice.kind === "field" ? getMeasurementSeries(choice.id) : getMetricSeries(ck, choice.id) };
}

/** Every exercise on any of the client's days, once each, by name. */
export function listClientExercises(clientId: number): { id: number; name: string }[] {
  const data = getData();
  const dayIds = new Set(data.program_days.filter((pd) => pd.client_id === clientId).map((pd) => pd.id));
  const ids = new Set(data.workout_assignments.filter((wa) => dayIds.has(wa.program_day_id)).map((wa) => wa.exercise_id));
  return data.exercises
    .filter((e) => ids.has(e.id))
    .map((e) => ({ id: e.id, name: e.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Every set the client has logged on one exercise, across every week. With a
 * gym given, only that gym's (null: the home gym's); undefined is every gym.
 */
export function loggedSetsForExercise(sr: SetRows, clientId: number, exerciseId: number, gymId?: number | null): LoggedSet[] {
  const data = getData();
  sr.need("loggedSetsForExercise", clientId);
  const home = homeGymId(clientId);
  const dayIds = new Set(data.program_days.filter((pd) => pd.client_id === clientId).map((pd) => pd.id));
  const waIds = new Set(
    data.workout_assignments.filter((wa) => dayIds.has(wa.program_day_id) && wa.exercise_id === exerciseId).map((wa) => wa.id)
  );
  return sr.logs
    .filter((sl) => waIds.has(sl.workout_assignment_id))
    .filter((sl) => gymId === undefined || home == null || (sl.gym_id ?? home) === (gymId ?? home))
    .map((sl) => ({ weight: sl.weight_kg, reps: sl.reps, rpe: sl.rpe_actual, date: sl.logged_at.slice(0, 10), gymId: home == null ? null : sl.gym_id ?? home }));
}

/** The gym an exercise goal counts, by name, when the client has two or more gyms. */
function goalGymName(clientId: number, t: GoalTracking | null): string | null {
  if (t?.kind !== "exercise") return null;
  const gyms = listClientGyms(clientId, true);
  if (gyms.length < 2) return null;
  const id = t.gymId ?? homeGymId(clientId);
  return gyms.find((g) => g.id === id)?.name ?? null;
}

/** This Monday-to-Sunday week's values of a daily metric. */
function habitWeekValues(ck: CheckInRows, metricId: number, today: string): SeriesPoint[] {
  const monday = weekStart(today);
  const sunday = (() => {
    const d = new Date(`${monday}T00:00:00`);
    d.setDate(d.getDate() + 6);
    return localDateStr(d);
  })();
  return getMetricSeries(ck, metricId).filter((p) => p.date >= monday && p.date <= sunday);
}

export function goalContext(food: FoodRows, clientId: number, goal: ClientGoal, ck: CheckInRows, sr: SetRows): GoalContext {
  const today = localDateStr();
  const ctx: GoalContext = { today, createdAt: goal.created_at ?? today };
  const t = goal.tracked_by ?? null;
  if (t?.kind === "metric") {
    const s = seriesForKey(food, clientId, t.metricKey, ck);
    if (s) ctx.metric = s;
  } else if (t?.kind === "exercise") {
    const name = getData().exercises.find((e) => e.id === t.exerciseId)?.name ?? "Exercise";
    ctx.exercise = { name, sets: loggedSetsForExercise(sr, clientId, t.exerciseId, t.gymId ?? null), gymName: goalGymName(clientId, t) };
  } else if (t?.kind === "habit") {
    const name = getData().metric_definitions.find((m) => m.id === t.metricId)?.name ?? "Check-in";
    ctx.habit = { name, weekValues: habitWeekValues(ck, t.metricId, today) };
  }
  return ctx;
}

/** The coach's list: every goal the client sees, with its tracking in words. */
export function getGoalSummaries(food: FoodRows, clientId: number, ck: CheckInRows, sr: SetRows): { goal: ClientGoal; view: GoalView; tracking: string }[] {
  return listClientGoals(clientId).map((g) => {
    const t = g.tracked_by ?? null;
    const names: { metric?: string; unit?: string; exercise?: string; habit?: string; gym?: string | null } = {};
    if (t?.kind === "metric") {
      const s = seriesForKey(food, clientId, t.metricKey, ck);
      names.metric = s?.name;
      names.unit = s?.unit;
    } else if (t?.kind === "exercise") {
      names.exercise = getData().exercises.find((e) => e.id === t.exerciseId)?.name;
      names.gym = goalGymName(clientId, t);
    }
    else if (t?.kind === "habit") names.habit = getData().metric_definitions.find((m) => m.id === t.metricId)?.name;
    return {
      goal: g,
      view: computeGoalView({ id: g.id, text: g.text, done: g.done, tracking: t }, goalContext(food, clientId, g, ck, sr)),
      tracking: describeTracking(t, names),
    };
  });
}

/** Everything the coach's goal editor needs to offer and preview. */
export type GoalEditorOptions = {
  today: string;
  phaseEnd: string | null;
  /** group is the metric's category ("nutrition", "body", …): the editor sorts them into its tabs by it. */
  metrics: { key: string; name: string; unit: string; group: string; series: SeriesPoint[] }[];
  /** Every set, each marked with its gym; the editor filters to the goal's gym. */
  exercises: { id: number; name: string; sets: LoggedSet[] }[];
  habits: { id: number; name: string; weekValues: SeriesPoint[] }[];
  /** The client's gyms, home first; a goal picks one when there are two or more. */
  gyms: { id: number; name: string; removed: boolean }[];
};

export function getGoalEditorOptions(food: FoodRows, clientId: number, ck: CheckInRows, sr: SetRows): GoalEditorOptions {
  const today = localDateStr();
  const phase = getCurrentPhase(clientId, "nutrition") ?? getCurrentPhase(clientId, "training");
  const phaseEnd = phase
    ? (() => {
        const d = new Date(`${phase.end_week}T00:00:00`);
        d.setDate(d.getDate() + 6);
        return localDateStr(d);
      })()
    : null;
  return {
    today,
    phaseEnd,
    metrics: [
      // What the client logs in the food diary comes first: nutrition goals are set on these.
      { key: KCAL_GOAL_KEY, group: "nutrition", ...calorieSeries(food, clientId) },
      { key: MACRO_GOAL_KEYS.protein, group: "nutrition", ...macroSeries(food, clientId, "protein") },
      { key: MACRO_GOAL_KEYS.carbs, group: "nutrition", ...macroSeries(food, clientId, "carbs") },
      { key: MACRO_GOAL_KEYS.fat, group: "nutrition", ...macroSeries(food, clientId, "fat") },
      ...listGraphChoices(ck, clientId).map((c) => ({
        key: c.key,
        name: c.name,
        unit: c.unit,
        group: c.kind === "field" ? "measurements" : metricGroup(getData().metric_definitions.find((m) => m.id === c.id)?.category ?? "other").key,
        series: c.kind === "field" ? getMeasurementSeries(c.id) : getMetricSeries(ck, c.id),
      })),
    ],
    exercises: listClientExercises(clientId).map((e) => ({ ...e, sets: loggedSetsForExercise(sr, clientId, e.id) })),
    habits: listMetricDefinitions(clientId, "daily").map((m) => ({ id: m.id, name: m.name, weekValues: habitWeekValues(ck, m.id, today) })),
    gyms: (() => {
      const home = homeGymId(clientId);
      return listClientGyms(clientId, true)
        .sort((a, b) => (a.id === home ? -1 : b.id === home ? 1 : a.id - b.id))
        .map((g) => ({ id: g.id, name: g.name, removed: g.archived }));
    })(),
  };
}

// ---- Home "Data" tiles: the coach's chosen figures, last 7 days and 8 weeks.

export type DataTile = {
  key: string;
  name: string;
  unit: string;
  valueLabel: string;
  trendLabel: string;
  trendTone: "green" | "orange" | "neutral";
  /** Eight weekly values, oldest first; null where nothing was logged. */
  bars: (number | null)[];
  goal: number | null;
  firstLabel: string;
  lastLabel: string;
};


// ---------------------------------------------------------------------------
// Meetings tab: links, prep notes, and everything the workspace shows.

/** "Google Meet" / "Zoom" / "Teams" from the link, else "Join call". */
export type MeetingRecap = {
  /** "11 Sep" — when the call was. */
  dateLabel: string;
  /** The coach's one-line title; recaps from before titles read "What we agreed". */
  title: string;
  text: string;
};

/** The last call the coach wrote a client-facing recap for, if any. */
export function getLastMeetingRecap(clientId: number): MeetingRecap | null {
  const today = localDateStr();
  // A call the coach has marked completed counts whatever its date says:
  // calls get closed early, and the recap is written at that moment. A
  // past-dated call with a recap counts too, even if never formally closed.
  const m = listMeetings(clientId)
    // Today's call shows once it is marked completed, so notes typed during it stay the coach's until then (6 Oct).
    .filter((x) => (x.summary ?? "").trim() && x.status !== "cancelled" && (x.status === "completed" || x.date < today))
    .sort((a, b) => (a.date === b.date ? (a.time < b.time ? 1 : -1) : a.date < b.date ? 1 : -1))[0];
  if (!m) return null;
  return { dateLabel: dayWords(m.date), title: (m.summary_title ?? "").trim() || m.topic || "Check-in call", text: (m.summary ?? "").trim() };
}

export type UpNextSession = {
  /** The programme day, so the Training tab can scroll straight to it. */
  dayId: number;
  /** The coach's name for it, or its place in the week when unnamed. */
  name: string;
  exercises: number;
  sets: number;
  /** Begun on the app and not yet ended: Home says Resume, not Start. */
  live: boolean;
  liveStartedAt: string | null;
  /** Its week within the programme, its place in the week, and how many there are. */
  weekNow: number;
  sessionIndex: number;
  sessionCount: number;
  /** A rough length: sets × (rest + a set), to 5 minutes. */
  estMinutes: number;
};

// The session Home offers to start: the first one this week that is not
// fully logged. Deliberately the same rule the Training tab opens on, and
// deliberately not keyed to the weekday — a client who misses Tuesday
// trains it on Wednesday and this still points at the right session.
export function getUpNextSession(sr: SetRows, clientId: number): UpNextSession | null {
  const week = getCurrentWeekNumber(clientId);
  const days = getPublishedWeek(clientId, week)
    .map((day) => ({ day, assignments: getAssignmentsForDay(day.id) }))
    .filter((d) => d.assignments.length > 0);
  // A session the client said they could not do, or ended on the app, is
  // settled, as a fully logged one is: Home moves on to the next. One begun
  // and not ended is the one to come back to.
  const index = days.findIndex(({ day, assignments }) =>
    !day.skip_reason && !day.session_ended_at && !assignments.every((a) => getLogsForAssignment(sr, a.id).length >= setsDue(a))
  );
  if (index < 0) return null;
  const { day, assignments } = days[index];
  return {
    dayId: day.id,
    name: day.label || `Session ${index + 1}`,
    exercises: assignments.length,
    sets: assignments.reduce((sum, a) => sum + setsDue(a), 0),
    live: !!day.session_started_at && !day.session_ended_at,
    liveStartedAt: day.session_started_at && !day.session_ended_at ? day.session_started_at : null,
    weekNow: (() => {
      const p = getDeployedProgram(clientId);
      return p ? week - p.start_week + 1 : 1;
    })(),
    sessionIndex: index + 1,
    sessionCount: days.length,
    estMinutes: Math.max(5, Math.round(assignments.reduce((t, a) => t + setsDue(a) * ((a.rest_seconds ?? 90) + 45), 0) / 60 / 5) * 5),
  };
}

export function meetingProvider(link: string | null | undefined): string {
  if (!link) return "Join call";
  try {
    const host = new URL(link).hostname.toLowerCase();
    if (host.endsWith("meet.google.com")) return "Google Meet";
    if (host.endsWith("zoom.us")) return "Zoom";
    if (host.endsWith("teams.microsoft.com") || host.endsWith("teams.live.com")) return "Teams";
  } catch {
    /* not a URL */
  }
  return "Join call";
}

function linkHost(link: string): string {
  try {
    const u = new URL(link);
    return `${u.hostname}${u.pathname === "/" ? "" : u.pathname}`.slice(0, 40);
  } catch {
    return link.slice(0, 40);
  }
}

export function updateMeeting(
  id: number,
  patch: Partial<Pick<Meeting, "topic" | "link" | "prep_notes" | "meeting_notes" | "summary" | "summary_title" | "date" | "time" | "tz" | "duration_minutes" | "meeting_type">>
) {
  const data = getData();
  const m = data.meetings.find((x) => x.id === id);
  if (!m) return;
  Object.assign(m, patch);
  persist();
}

/** Completed, with the prep notes carried into the notes log so nothing is lost. */
export function completeMeeting(id: number) {
  const data = getData();
  const m = data.meetings.find((x) => x.id === id);
  if (!m) return;
  m.status = "completed";
  const prep = (m.prep_notes ?? "").trim();
  if (prep && !data.meeting_notes.some((n) => n.meeting_id === id && n.text === prep)) {
    data.meeting_notes.push({ id: allocId("meeting_notes"), meeting_id: id, text: prep, created_at: new Date().toISOString().replace("T", " ").slice(0, 16) });
  }
  persist();
}

export function getClientIdForMeeting(id: number): number | null {
  return getData().meetings.find((m) => m.id === id)?.client_id ?? null;
}

export type WorkspaceMeeting = {
  id: number;
  date: string;
  time: string;
  /** The timezone the time was set in; null: the server's. */
  tz: string | null;
  durationMinutes: number;
  topic: string;
  status: Meeting["status"];
  link: string | null;
  provider: string;
  host: string;
  prepNotes: string;
  meetingNotes: string;
  summary: string;
  summaryTitle: string;
  notes: { id: number; text: string; createdAt: string }[];
  /** Set on a repeating call: the series it belongs to. */
  seriesId: number | null;
  /** What kind of call (9 Oct): a call with none is a Check-in. */
  kind: "checkin" | "review" | "other";
  /** To focus on (23 Oct, Alex; lib/focus.ts): a call still to come, the next list as drafted on its tab (never sent). */
  focusDraft: string[];
  /** A completed call: the list it set, with the client's ticks as they ended; null, none. */
  focusSet: { text: string; done: boolean }[] | null;
};

export function getMeetingsWorkspaceData(clientId: number) {
  const today = localDateStr();
  const all = listAllMeetings(coachIdOfClient(clientId) ?? 0);
  const view = (m: Meeting): WorkspaceMeeting => ({
    id: m.id,
    date: m.date,
    time: m.time,
    tz: m.tz ?? null,
    durationMinutes: m.duration_minutes,
    topic: m.topic,
    status: m.status,
    link: m.link ?? null,
    provider: meetingProvider(m.link),
    host: m.link ? linkHost(m.link) : "",
    prepNotes: m.prep_notes ?? "",
    meetingNotes: m.meeting_notes ?? "",
    summary: m.summary ?? "",
    summaryTitle: m.summary_title ?? "",
    notes: listMeetingNotes(m.id).map((n) => ({ id: n.id, text: n.text, createdAt: n.created_at })),
    seriesId: m.series_id ?? null,
    kind: m.meeting_type ?? "checkin",
    focusDraft: m.focus_draft ?? [],
    focusSet: m.focus_goals?.length ? m.focus_goals.map((g) => ({ text: g.text, done: g.done })) : null,
  });
  const mine = listMeetings(clientId);
  const scheduled = mine.filter((m) => m.status === "scheduled" && m.date >= today).sort((a, b) => (a.date === b.date ? (a.time < b.time ? -1 : 1) : a.date < b.date ? -1 : 1));
  const past = mine.filter((m) => !(m.status === "scheduled" && m.date >= today));
  const lastLink = [...mine].sort((a, b) => (a.date < b.date ? 1 : -1)).find((m) => m.link)?.link ?? null;
  return {
    request: openMeetingRequest(clientId),
    upcoming: scheduled[0] ? view(scheduled[0]) : null,
    alsoScheduled: scheduled.slice(1).map(view),
    past: past.map(view),
    // Every booking on the calendar, so a day can list what is already
    // taken before the coach picks a time.
    dots: all
      .filter((m) => m.status !== "cancelled")
      .map((m) => ({
        id: m.id,
        date: m.date,
        time: m.time,
        durationMinutes: m.duration_minutes,
        name: m.clientName,
        topic: m.topic,
        // The client's calls; a training session with them is just busy time here.
        mine: m.client_id === clientId && isClientCall(m.category),
        completed: m.status === "completed",
      })),
    others: all
      .filter((m) => m.status === "scheduled" && m.time && m.client_id != null && m.client_id !== clientId)
      .map((m) => ({ date: m.date, time: m.time, durationMinutes: m.duration_minutes, name: m.clientName })),
    lastLink,
  };
}


// ---------------------------------------------------------------------------
// Plan tab: the phases grid and the goals table, gathered for the two cards.

export type PlanProgramStatus = "live" | "scheduled" | "draft";
export type PlanPhaseRow = {
  id: number;
  track: PhaseTrack;
  /** A nutrition phase not deployed yet. */
  draft: boolean;
  name: string;
  start_week: string;
  end_week: string;
  program: { id: number; status: PlanProgramStatus; totalWeeks: number; loggedWeeks: number[] } | null;
  /** A draft with nothing in it yet, and so nothing to send out: why. */
  emptyReason: string | null;
  /** What it still lacks for the client, in any state: the Plan's warning sign on its bar (20 Oct). */
  gap: string | null;
  /** The coach's goals for it (up to three), for the phase dialog's Phase goals box. */
  objectives?: string[];
  /** No end (26 Oct): it runs on a week at a time. */
  openEnded?: boolean;
};
export type PlanProgramOption = { id: number; name: string; status: PlanProgramStatus; weeks: number; linked: boolean };
export type PlanGoalRow = {
  id: number;
  text: string;
  done: boolean;
  kind: "metric" | "exercise" | "habit" | "none";
  tone: "green" | "orange" | "muted";
  live: string;
  pct: number;
  rule: string;
  setIn: { meetingId: number; topic: string; date: string } | null;
  setDate: string | null;
  by: string | null;
  /** The thing the goal watches, by name: "Weight", "Bench press", "Sleep". Null for a plain goal. */
  tracks: string | null;
  /** How the deadline looks from today: "on pace", "behind", "reached", "slipped", "5 kg off". Null when nothing says. */
  pace: string | null;
  tracking: GoalTracking | null;
};

function programStatus(p: TrainingProgram): PlanProgramStatus {
  return p.status === "deployed" ? "live" : p.scheduled_at ? "scheduled" : "draft";
}

/** The Plan's dates, phases and programmes alone, as getPlanData has them: what the New phase dialog on the other tabs
    needs (planCtxOf), without the goals table, which they never show (23 Oct, speed). */
export function getPlanPhases(sr: SetRows, clientId: number) {
  const today = localDateStr();
  const thisWeek = weekStart(today);
  const programs = listPrograms(clientId);
  const phases: PlanPhaseRow[] = listClientPhases(clientId).map((p) => {
    const program = p.program_id ? programs.find((x) => x.id === p.program_id) : undefined;
    return {
      id: p.id,
      track: p.track,
      name: p.name,
      start_week: p.start_week,
      end_week: p.end_week,
      draft: !!p.draft,
      program: program
        ? { id: program.id, status: programStatus(program), totalWeeks: program.total_weeks, loggedWeeks: programLoggedWeekIndexes(sr, program.id) }
        : null,
      emptyReason: phaseEmptyReason(p.id),
      gap: phaseContentGap(p.id),
      objectives: p.objectives ?? [],
      openEnded: !!p.open_ended,
    };
  });
  const linked = new Set(phases.map((p) => p.program?.id).filter((x): x is number => x != null));
  const programOptions: PlanProgramOption[] = programs.map((p) => ({
    id: p.id,
    name: p.name?.trim() || "Untitled programme",
    status: programStatus(p),
    weeks: p.total_weeks,
    linked: linked.has(p.id),
  }));
  return { today, thisWeek, phases, programs: programOptions };
}

export function getPlanData(food: FoodRows, clientId: number, ck: CheckInRows, sr: SetRows) {
  const { today, thisWeek, phases, programs: programOptions } = getPlanPhases(sr, clientId);

  // The goals table.
  const fmtShort = dayMonth;
  const meetingsById = new Map(listMeetings(clientId).map((m) => [m.id, m] as const));
  const goals: PlanGoalRow[] = getGoalSummaries(food, clientId, ck, sr).map(({ goal, view }) => {
    const t = goal.tracked_by ?? null;
    let live = "";
    let pct = goal.done ? 100 : 0;
    let rule = "Text only";
    let by: string | null = null;
    let tracks: string | null = null;
    let pace: string | null = null;
    if (view.kind === "metric" && t?.kind === "metric") {
      const figure = (view.barLabel ?? "").split(" · ")[0];
      // The figure alone: the coach reads it against the rule underneath.
      live = figure;
      pct = view.reached ? 100 : Math.round((view.bar ?? 0) * 100);
      const s = seriesForKey(food, clientId, t.metricKey, ck);
      tracks = s?.name ?? "Metric";
      rule = `Metric · ${tracks} ${t.op} ${fmtNumber(t.target)}${s?.unit ? ` ${s.unit}` : ""} · by ${fmtShort(t.byDate)}`;
      by = fmtShort(t.byDate);
      // The card's own verdict, read back as one word.
      const sub = view.sub ?? "";
      pace = view.reached ? "reached" : sub.includes("slipped") ? "slipped" : sub.includes("on pace") ? "on pace" : sub.includes("behind") ? "behind" : null;
    } else if (view.kind === "exercise" && t?.kind === "exercise") {
      live = (view.right ?? "").replace(/^best /, "").split(" · ")[0];
      const name = getData().exercises.find((e) => e.id === t.exerciseId)?.name ?? "Exercise";
      const sets = loggedSetsForExercise(sr, clientId, t.exerciseId, t.gymId ?? null).filter((s) => s.weight != null);
      const best = sets.length ? Math.max(...sets.map((s) => s.weight as number)) : 0;
      pct = view.reached ? 100 : Math.max(0, Math.min(99, Math.round((best / t.weight) * 100)));
      const gym = goalGymName(clientId, t);
      tracks = gym ? `${name} · ${gym}` : name;
      rule = `Exercise · ${name}${gym ? ` at ${gym}` : ""} · ${fmtNumber(t.weight)} × ${t.reps}${t.maxRpe != null ? ` @ ≤${t.maxRpe}` : ""}`;
      by = "ongoing";
      pace = view.reached ? "reached" : best > 0 ? `${fmtNumber(t.weight - best)} kg off` : null;
    } else if (view.kind === "habit" && t?.kind === "habit") {
      live = `${view.segments?.done ?? 0} of ${view.segments?.total ?? 0}`;
      pct = Math.round(((view.segments?.done ?? 0) / Math.max(1, view.segments?.total ?? 1)) * 100);
      const name = getData().metric_definitions.find((m) => m.id === t.metricId)?.name ?? "Check-in";
      tracks = name;
      rule = `Habit · ${name} ${t.op} ${t.value.toLocaleString("en-US")} · ${t.daysPerWeek} / week`;
      by = "ongoing";
      pace = "this week";
    }
    const meeting = goal.meeting_id ? meetingsById.get(goal.meeting_id) : undefined;
    return {
      id: goal.id,
      text: goal.text,
      done: goal.done,
      kind: view.kind,
      tone: view.tone,
      live,
      pct,
      rule,
      setIn: meeting ? { meetingId: meeting.id, topic: meeting.topic || "Check-in call", date: meeting.date } : null,
      setDate: goal.created_at ?? null,
      by,
      tracks,
      pace,
      tracking: t,
    };
  });

  const next = listMeetings(clientId)
    .filter((m) => m.status === "scheduled" && m.date >= today)
    .sort((a, b) => (a.date === b.date ? (a.time < b.time ? -1 : 1) : a.date < b.date ? -1 : 1))[0];
  const currentPhase = getCurrentPhase(clientId, "nutrition") ?? getCurrentPhase(clientId, "training");
  return {
    today,
    thisWeek,
    clientName: getClient(clientId)?.name ?? "Client",
    currentPhaseName: currentPhase?.name ?? null,
    phases,
    programs: programOptions,
    goals,
    nextReview: next ? { id: next.id, date: next.date, topic: next.topic || "Check-in call" } : null,
    goalOptions: getGoalEditorOptions(food, clientId, ck, sr),
    mainGoal: getClientProfile(clientId).main_goal ?? "",
    mainGoalSavedAt: getClientProfile(clientId).main_goal_saved_at ?? null,
  };
}

function fmtNumber(n: number) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

/** Links a training phase to an existing programme instead of a new draft. */
export function linkPhaseToProgram(sr: SetRows, phaseId: number, programId: number) {
  const data = getData();
  const phase = data.client_phases.find((p) => p.id === phaseId);
  const program = data.training_programs.find((p) => p.id === programId);
  if (!phase || !program || phase.client_id !== program.client_id) return;
  // The old draft made for this phase, if any, has no other reason to exist.
  if (phase.program_id && phase.program_id !== programId) {
    const old = data.training_programs.find((p) => p.id === phase.program_id);
    if (old && old.status === "draft" && !old.scheduled_at) removeProgram(sr, old.id);
  }
  phase.program_id = programId;
  phase.track = "training";
  persist();
  // A live or scheduled programme dictates the dates; a draft follows the phase.
  if (program.status === "deployed" || program.scheduled_at) syncProgramPhase(sr, programId);
  else if (program.name?.trim()) {
    phase.name = phase.name || program.name;
    persist();
  }
}

/** The goal's starting line moves with it: progress counts from this date. */
export function setClientGoalStart(id: number, startDate: string) {
  const data = getData();
  const goal = data.client_goals.find((g) => g.id === id);
  if (!goal) return;
  goal.created_at = startDate;
  persist();
}

// ---- Client avatar: set by the client, shown to the coach everywhere ------

/** The client's own pictures (12 Oct, several since 14 Oct), by track: on
    the Home card and behind the track's banner, taking turns. A client from
    before had one, in card_covers; it reads as a list of one. */
const CARD_TRACKS_ALL: PhaseTrack[] = ["lifestyle", "training", "nutrition"];
const MAX_CARD_PICTURES = 6;
export function getClientCardPictures(clientId: number): Partial<Record<PhaseTrack, string[]>> {
  const client = getData().clients.find((c) => c.id === clientId);
  if (!client) return {};
  const out: Partial<Record<PhaseTrack, string[]>> = {};
  for (const track of CARD_TRACKS_ALL) {
    const list = client.card_pictures?.[track] ?? (client.card_covers?.[track] ? [client.card_covers[track]!] : []);
    if (list.length) out[track] = list;
  }
  return out;
}

/** The first of each, for anything that shows one picture. */
export function getClientCardCovers(clientId: number): Partial<Record<PhaseTrack, string>> {
  const out: Partial<Record<PhaseTrack, string>> = {};
  for (const [track, list] of Object.entries(getClientCardPictures(clientId))) if (list?.[0]) out[track as PhaseTrack] = list[0];
  return out;
}

const coverFile = (publicPath: string) => path.join(DATA_DIR, publicPath.split("?")[0].slice(1));
const unlinkQuietly = (file: string) => {
  try {
    trashFile(file);
  } catch {
    /* already gone */
  }
};
function setCardPictures(client: ReturnType<typeof getData>["clients"][number], track: PhaseTrack, list: string[]) {
  const pictures = { ...(client.card_pictures ?? {}) };
  if (list.length) pictures[track] = list;
  else delete pictures[track];
  client.card_pictures = Object.keys(pictures).length ? pictures : undefined;
  // The one picture from before lives in the list now.
  if (client.card_covers?.[track]) {
    const rest = { ...client.card_covers };
    delete rest[track];
    client.card_covers = Object.keys(rest).length ? rest : undefined;
  }
}

/** One more picture of the client's own, up to six a track. Null: no room, or no client. */
export function addClientCardPicture(clientId: number, track: PhaseTrack, buffer: Buffer, mimeType: string): { saved: string } | null {
  const client = getData().clients.find((c) => c.id === clientId);
  if (!client) return null;
  const have = getClientCardPictures(clientId)[track] ?? [];
  if (have.length >= MAX_CARD_PICTURES) return null;
  const ext = (mimeType.split("/")[1] || "jpg").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "") || "jpg";
  const dir = path.join(DATA_DIR, "uploads", "covers", String(clientId));
  fs.mkdirSync(dir, { recursive: true });
  const filename = `${track}-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  const saved = `/uploads/covers/${clientId}/${filename}`;
  setCardPictures(client, track, [...have, saved]);
  persist();
  return { saved };
}

/**
 * A picture put up from the card sheet but not on the card yet (21 Oct, Alex:
 * Home changed before Done). The file is kept; the list changes only when the
 * sheet's Done sends it (setClientCardPictures).
 */
export function stageClientCardPicture(clientId: number, track: PhaseTrack, buffer: Buffer, mimeType: string): string | null {
  const client = getData().clients.find((c) => c.id === clientId);
  if (!client) return null;
  const ext = (mimeType.split("/")[1] || "jpg").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "") || "jpg";
  const dir = path.join(DATA_DIR, "uploads", "covers", String(clientId));
  fs.mkdirSync(dir, { recursive: true });
  // Several go up at once, so the millisecond alone could repeat.
  const filename = `${track}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return `/uploads/covers/${clientId}/${filename}`;
}

/** The sheet's Done: the track's pictures become exactly these (theirs, and the track's stock pictures they added, 18 Nov; at most six). Returns the files dropped, for the storage bucket: never a stock picture. */
export function setClientCardPictures(clientId: number, track: PhaseTrack, paths: string[]): string[] {
  const client = getData().clients.find((c) => c.id === clientId);
  if (!client) return [];
  const have = getClientCardPictures(clientId)[track] ?? [];
  // Their coach's own card pictures too (19 Nov, Alex: "have the clients set their own also"), and one already on the list.
  const mine = (p: string) => p.startsWith(`/uploads/covers/${clientId}/${track}-`) || PHASE_COVERS[track].includes(p) || coachCardOfClient(clientId, track, p) || (isCoachCardPicture(p) && have.includes(p));
  const next = [...new Set(paths.filter(mine))].slice(0, MAX_CARD_PICTURES);
  const dropped = have.filter((p) => !next.includes(p) && !isStockCover(p));
  setCardPictures(client, track, next);
  persist();
  // A coach's picture is the coach's: its file goes only once nothing shows it.
  dropped.filter((p) => !isCoachCardPicture(p)).forEach((p) => unlinkQuietly(coverFile(p)));
  return [...dropped.filter((p) => !isCoachCardPicture(p)), ...dropUnusedCoachCards(dropped)];
}

/** Pictures put up and then not kept (the sheet closed without Done): their files go. Only ones not on the card. */
export function discardClientCardPictures(clientId: number, track: PhaseTrack, paths: string[]): string[] {
  const have = getClientCardPictures(clientId)[track] ?? [];
  const gone = paths.filter((p) => p.startsWith(`/uploads/covers/${clientId}/${track}-`) && !have.includes(p));
  gone.forEach((p) => unlinkQuietly(coverFile(p)));
  return gone;
}

/** One of them taken off. Returns the path removed, for the storage bucket. */
export function removeClientCardPicture(clientId: number, track: PhaseTrack, publicPath: string): string | null {
  const client = getData().clients.find((c) => c.id === clientId);
  const have = client ? getClientCardPictures(clientId)[track] ?? [] : [];
  if (!client || !have.includes(publicPath)) return null;
  setCardPictures(client, track, have.filter((p) => p !== publicPath));
  persist();
  // A stock picture is everyone's: it leaves the list, its file stays. A coach's goes once nothing shows it (19 Nov).
  if (isStockCover(publicPath)) return null;
  if (isCoachCardPicture(publicPath)) return dropUnusedCoachCards([publicPath])[0] ?? null;
  unlinkQuietly(coverFile(publicPath));
  return publicPath;
}

/** Back to the coach's picture: every one of the client's own goes. Returns the paths removed, for the storage bucket. */
export function clearClientCardCover(clientId: number, track: PhaseTrack): string[] {
  const client = getData().clients.find((c) => c.id === clientId);
  const have = client ? getClientCardPictures(clientId)[track] ?? [] : [];
  if (!client || !have.length) return [];
  setCardPictures(client, track, []);
  persist();
  const files = have.filter((p) => !isStockCover(p) && !isCoachCardPicture(p));
  files.forEach((p) => unlinkQuietly(coverFile(p)));
  return [...files, ...dropUnusedCoachCards(have)];
}

export function saveClientAvatar(clientId: number, buffer: Buffer, mimeType: string): string {
  const client = getData().clients.find((c) => c.id === clientId);
  if (!client) return "";
  const ext = (mimeType.split("/")[1] || "jpg").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "") || "jpg";
  const dir = path.join(DATA_DIR, "uploads", "avatars", String(clientId));
  fs.mkdirSync(dir, { recursive: true });
  const filename = `avatar.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  const previous = client.avatar_path?.split("?")[0].split("/").pop();
  if (previous && previous !== filename) {
    try {
      trashFile(path.join(dir, previous));
    } catch {
      /* already gone */
    }
  }
  client.avatar_path = `/uploads/avatars/${clientId}/${filename}?v=${Date.now()}`;
  persist();
  return client.avatar_path;
}

export function removeClientAvatar(clientId: number) {
  const client = getData().clients.find((c) => c.id === clientId);
  if (!client) return;
  const previous = client.avatar_path?.split("?")[0].split("/").pop();
  if (previous) {
    try {
      trashFile(path.join(DATA_DIR, "uploads", "avatars", String(clientId), previous));
    } catch {
      /* already gone */
    }
  }
  client.avatar_path = null;
  persist();
}

// ---- Coach profile: written by the coach, read by their clients -----------

export function getCoachProfile(coachId: number): CoachProfile | null {
  return getData().coach_profiles.find((p) => p.coach_id === coachId) ?? null;
}

// A coach account has an email but no name; "finlay.smith@…" reads as
// "Finlay Smith" until they give their display name.
function nameFromCoachEmail(email: string): string {
  const words = (email.split("@")[0] ?? "").split(/[._-]+/).filter(Boolean);
  return words.length ? words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ") : "Coach";
}

/** The profile as the screens render it, with fallbacks; null for a user who is not a coach. */
export function getCoachProfileView(coachId: number): CoachProfileView | null {
  const data = getData();
  const user = data.users.find((u) => u.id === coachId && u.role === "coach");
  if (!user) return null;
  const p = getCoachProfile(coachId);
  return {
    coachId,
    email: user.email,
    displayName: p?.display_name?.trim() || nameFromCoachEmail(user.email),
    title: p?.title ?? "",
    headline: p?.headline ?? "",
    location: p?.location ?? "",
    languages: p?.languages ?? "",
    yearsCoaching: p?.years_coaching ?? null,
    intro: p?.intro ?? "",
    bio: p?.bio ?? "",
    quote: p?.quote ?? "",
    specialties: p?.specialties ?? [],
    studies: p?.studies ?? [],
    experience: p?.experience ?? [],
    outside: p?.outside ?? "",
    replyNote: p?.reply_note ?? "",
    heroPath: p?.hero_path ?? null,
    candidPath: p?.candid_path ?? null,
    avatarPath: p?.avatar_path ?? null,
    published: !!p?.published && !!p.display_name?.trim(),
    clientCount: data.clients.filter((c) => c.coach_id === coachId).length,
    updatedAt: p?.updated_at ?? null,
    socials: p?.socials ?? {},
    business: getCoachSettings(coachId).business?.business_name?.trim() ?? "",
  };
}

/** The profile of the client's own coach. */
export function getCoachProfileForClient(clientId: number): CoachProfileView | null {
  const coachId = coachIdOfClient(clientId);
  return coachId == null ? null : getCoachProfileView(coachId);
}

function ensureCoachProfile(coachId: number): CoachProfile {
  const data = getData();
  let profile = data.coach_profiles.find((p) => p.coach_id === coachId);
  if (!profile) {
    profile = {
      coach_id: coachId,
      display_name: null,
      title: null,
      headline: null,
      location: null,
      languages: null,
      years_coaching: null,
      hero_path: null,
      candid_path: null,
      avatar_path: null,
      intro: null,
      bio: null,
      quote: null,
      specialties: [],
      studies: [],
      experience: [],
      outside: null,
      reply_note: null,
      published: false,
      updated_at: null,
    };
    data.coach_profiles.push(profile);
  }
  return profile;
}

export function saveCoachProfile(coachId: number, fields: CoachProfileFields) {
  const p = ensureCoachProfile(coachId);
  const orNull = (s: string) => s.trim() || null;
  p.display_name = orNull(fields.displayName);
  p.title = orNull(fields.title);
  p.headline = orNull(fields.headline);
  p.location = orNull(fields.location);
  p.languages = orNull(fields.languages);
  p.years_coaching = fields.yearsCoaching;
  p.intro = orNull(fields.intro);
  p.bio = orNull(fields.bio);
  p.quote = orNull(fields.quote);
  p.specialties = fields.specialties;
  p.studies = fields.studies;
  p.experience = fields.experience;
  p.outside = orNull(fields.outside);
  p.reply_note = orNull(fields.replyNote);
  if (fields.socials) p.socials = Object.keys(fields.socials).length ? fields.socials : null;
  // Publishing needs a name: clearing it takes the profile back to the minimal card.
  if (!p.display_name) p.published = false;
  p.updated_at = new Date().toISOString();
  persist();
}

/** False when publishing is refused because there is no display name. */
export function setCoachProfilePublished(coachId: number, published: boolean): boolean {
  const p = ensureCoachProfile(coachId);
  if (published && !p.display_name?.trim()) return false;
  p.published = published;
  p.updated_at = new Date().toISOString();
  persist();
  return true;
}

export type CoachPhotoKind = "hero" | "candid" | "avatar";
const COACH_PHOTO_FIELD = { hero: "hero_path", candid: "candid_path", avatar: "avatar_path" } as const;

export function saveCoachPhoto(coachId: number, kind: CoachPhotoKind, buffer: Buffer, mimeType: string): string {
  const profile = ensureCoachProfile(coachId);
  const ext = (mimeType.split("/")[1] || "jpg").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "") || "jpg";
  const dir = path.join(DATA_DIR, "uploads", "coaches", String(coachId));
  fs.mkdirSync(dir, { recursive: true });
  const filename = `${kind}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  const field = COACH_PHOTO_FIELD[kind];
  const previous = profile[field]?.split("?")[0].split("/").pop();
  if (previous && previous !== filename) {
    try {
      trashFile(path.join(dir, previous));
    } catch {
      /* already gone */
    }
  }
  const saved = `/uploads/coaches/${coachId}/${filename}?v=${Date.now()}`;
  profile[field] = saved;
  profile.updated_at = new Date().toISOString();
  persist();
  return saved;
}

/** Returns the path that was removed, for the storage bucket. */
export function removeCoachPhoto(coachId: number, kind: CoachPhotoKind): string | null {
  const profile = getCoachProfile(coachId);
  if (!profile) return null;
  const field = COACH_PHOTO_FIELD[kind];
  const previous = profile[field];
  const file = previous?.split("?")[0].split("/").pop();
  if (file) {
    try {
      trashFile(path.join(DATA_DIR, "uploads", "coaches", String(coachId), file));
    } catch {
      /* already gone */
    }
  }
  profile[field] = null;
  profile.updated_at = new Date().toISOString();
  persist();
  return previous;
}

// ---- Food diary ------------------------------------------------------------

export type FoodMeal = string;
export const FOOD_MEALS: { id: FoodMeal; label: string }[] = [
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "dinner", label: "Dinner" },
  { id: "snacks", label: "Snacks" },
];

/** A food as the diary's search shows it: per 100 g, with its portions. */
export type FoodOption = {
  id: string;
  name: string;
  /** "Your food" for the client's own; the catalog's full name for a common food; the USDA category otherwise. */
  hint: string;
  /** Own, packaged and common foods show first; "more" folds away under a count. */
  group: "own" | "packaged" | "common" | "more";
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  servings: [string, number][];
  /** A liquid's grams a millilitre (the catalog's), so the diary offers ml and l. */
  ml?: number;
  /** On Recent: the amount and unit it was last logged at, which a tap adds again (11 Nov, Alex). */
  last?: { grams: number; serving: string | null };
};

const catalogOption = (f: CatalogFood, group: FoodOption["group"]): FoodOption => ({ id: f.id, name: f.name, hint: f.category, group, kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat, servings: f.servings, ...(f.ml ? { ml: f.ml } : {}) });
const customOption = (f: CustomFood): FoodOption => ({
  id: `custom:${f.id}`,
  name: f.name,
  hint: "Your food",
  group: "own",
  kcal: f.kcal,
  protein: f.protein,
  carbs: f.carbs,
  fat: f.fat,
  servings: f.serving_label && f.serving_grams ? [[f.serving_label, f.serving_grams]] : [],
});

const offOption = (f: OffFood): FoodOption => ({
  id: `off:${f.code}`,
  name: f.name,
  hint: [f.brand, f.quantity].filter(Boolean).join(" · ") || "Packaged",
  group: "packaged",
  kcal: f.kcal,
  protein: f.protein,
  carbs: f.carbs,
  fat: f.fat,
  servings: f.serving_label && f.serving_grams ? [[f.serving_label, f.serving_grams]] : [],
});

/** Products from Open Food Facts into the store: new ones added, known ones refreshed. */
export function rememberOffProducts(products: OffProduct[]): FoodOption[] {
  const data = getData();
  const now = new Date().toISOString();
  const out: FoodOption[] = [];
  for (const p of products) {
    let row = data.off_foods.find((f) => f.code === p.code);
    if (row) Object.assign(row, p, { fetched_at: now });
    else {
      row = { id: allocId("off_foods"), ...p, fetched_at: now };
      data.off_foods.push(row);
    }
    out.push(offOption(row));
  }
  if (products.length) persist();
  return out;
}

export function getOffFoodByCode(code: string): FoodOption | null {
  const f = getData().off_foods.find((x) => x.code === code);
  return f ? offOption(f) : null;
}

export function getFoodOption(clientId: number, foodId: string): FoodOption | null {
  if (foodId.startsWith("off:")) return getOffFoodByCode(foodId.slice(4));
  if (foodId.startsWith("custom:")) {
    const f = getData().custom_foods.find((c) => c.id === Number(foodId.slice(7)) && c.client_id === clientId);
    return f ? customOption(f) : null;
  }
  const f = getCatalogFood(foodId);
  return f ? catalogOption(f, "more") : null;
}

/** The client's own foods first when they match, then the catalog. */
export function searchFoods(clientId: number, query: string, limit = 30): FoodOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const own = getData()
    .custom_foods.filter((c) => c.client_id === clientId && c.name.toLowerCase().includes(q))
    .map(customOption);
  // Packaged products already fetched once, by name or brand.
  const words = q.split(/\s+/).filter(Boolean);
  const packaged = getData()
    .off_foods.filter((f) => {
      const hay = `${f.name} ${f.brand ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .slice(0, 8)
    .map(offOption);
  const hits = searchCatalog(query, limit);
  return [...own, ...packaged, ...hits.common.map((f) => catalogOption(f, "common")), ...hits.more.map((f) => catalogOption(f, "more"))].slice(0, limit + hits.common.length + packaged.length);
}

/** What the client logged last, the latest first, each with the amount and unit it was logged at then (11 Nov, Alex:
 * "peanut butter I added yesterday… if I added 60 g then it adds 60 g"), for the top of an empty search. */
export function recentFoods(rows: FoodRows, clientId: number, limit = 8): FoodOption[] {
  rows.need("recentFoods", clientId, "all", ["entries"]);
  const latest = new Map<string, FoodEntry>();
  for (const e of rows.entries) {
    if (e.client_id !== clientId || !(e.grams > 0)) continue;
    const had = latest.get(e.food_id);
    if (!had || e.logged_at > had.logged_at) latest.set(e.food_id, e);
  }
  return [...latest.values()]
    .sort((a, b) => b.logged_at.localeCompare(a.logged_at))
    .map((e): FoodOption | null => {
      const f = getFoodOption(clientId, e.food_id);
      // A row from before ounces went (24 Oct) comes back in grams: the diary is metric.
      const serving = e.serving && !e.serving.endsWith(" oz") ? e.serving : null;
      return f ? { ...f, last: { grams: e.grams, serving } } : null;
    })
    .filter((f): f is FoodOption => !!f)
    .slice(0, limit);
}

export function listFoodEntries(rows: FoodRows, clientId: number, date: string): FoodEntry[] {
  rows.need("listFoodEntries", clientId, { dates: [date] }, ["entries"]);
  return rows.entries
    .filter((e) => e.client_id === clientId && e.date === date)
    .sort((a, b) => a.logged_at.localeCompare(b.logged_at));
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** The day's kcal from the diary into the calorie log the coach reads, when the client pushes it. Nothing logged in the diary: nothing happens. */
export function pushFoodDayToCalorieLog(box: FoodBox, clientId: number, date: string): boolean {
  const entries = listFoodEntries(box, clientId, date);
  if (entries.length === 0) return false;
  const kcal = Math.round(entries.reduce((s, e) => s + e.kcal, 0));
  setCalorieLog(box, clientId, date, kcal, undefined, foodDayType(box, clientId, date), "diary");
  return true;
}

/** The four standard meals, then the ones the client added for that day (or that hold food on it). */
export function listFoodMeals(rows: FoodRows, clientId: number, date: string): { id: FoodMeal; label: string; own: boolean }[] {
  rows.need("listFoodMeals", clientId, { dates: [date] }, ["entries", "meals"]);
  const data = rows;
  const withFood = new Set(data.entries.filter((e) => e.client_id === clientId && e.date === date).map((e) => e.meal));
  const extra = data.meals
    .filter((m) => m.client_id === clientId && (m.date === date || withFood.has(`m:${m.id}`)))
    // The newest on top (10 Nov, Alex: "you always have the new one at the top"), until the client drags it elsewhere.
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((m) => ({ id: `m:${m.id}`, label: m.name, own: true }));
  const all = [...extra, ...FOOD_MEALS.map((m) => ({ ...m, own: false }))];
  const order = rows.client(clientId)?.meal_order;
  if (!order?.length) return all;
  const rank = new Map(order.map((id, i) => [id, i]));
  return all.map((m, i) => ({ m, i })).sort((a, b) => (rank.get(a.m.id) ?? (a.m.own ? -1000 : 1000) + a.i) - (rank.get(b.m.id) ?? (b.m.own ? -1000 : 1000) + b.i)).map((x) => x.m);
}

/** The meals in the order the client put them; ids not theirs are ignored, missing ones keep their place at the end. */
export function reorderFoodMeals(box: FoodBox, clientId: number, date: string, ids: string[]) {
  const client = box.client(clientId);
  if (!client) return;
  const have = new Set(listFoodMeals(box, clientId, date).map((m) => m.id));
  // Meals from other days keep their place in the order; today's are put as asked, in the places they held.
  const queue = ids.filter((id) => have.has(id));
  const placed = (client.meal_order ?? []).map((id) => (have.has(id) ? queue.shift() : id)).filter((id): id is string => !!id);
  client.meal_order = [...placed, ...queue];
  box.persist();
}

export function hasFoodMeal(rows: FoodRows, clientId: number, meal: string, date: string): boolean {
  return listFoodMeals(rows, clientId, date).some((m) => m.id === meal);
}

export function addFoodMeal(box: FoodBox, clientId: number, name: string, date: string): FoodMealSlot {
  const data = box;
  const row: FoodMealSlot = { id: box.alloc("meals"), client_id: clientId, name, date, created_at: new Date().toISOString() };
  data.meals.push(row);
  box.persist();
  return row;
}

export function renameFoodMeal(box: FoodBox, clientId: number, id: number, name: string): boolean {
  box.need("renameFoodMeal", clientId, { dates: [] }, ["meals"]);
  const row = box.meals.find((m) => m.id === id && m.client_id === clientId);
  if (!row) return false;
  row.name = name;
  box.persist();
  return true;
}

/**
 * A meal of the client's own off a day, with what is in it (10 Nov, Alex: Delete in its ⋯): that day's foods and photo.
 * With no day, only an empty meal goes. The card itself goes once no day holds food under it: the first ones made have
 * no date and can hold food on many. A saved day holding it keeps its name, so using that day still makes a card of it.
 * Returns the files nothing shows any more, for the bucket copies; null when nothing went.
 */
export function removeFoodMeal(box: FoodBox, clientId: number, id: number, date: string | null = null): string[] | null {
  // The meal's rows on every day (its `held` checks), its photo on the day, the saved days naming it (writeFood's reach).
  box.need("removeFoodMeal", clientId, { dates: date == null ? [] : [date] }, ["meals", "photos", "savedDays"]);
  const data = box;
  const row = data.meals.find((m) => m.id === id && m.client_id === clientId);
  if (!row) return null;
  const key = `m:${id}`;
  const held = (e: FoodEntry) => e.client_id === clientId && e.meal === key;
  if (date == null && data.entries.some(held)) return null;
  data.entries = data.entries.filter((e) => !(held(e) && e.date === date));
  const photos = data.photos.filter((p) => p.client_id === clientId && p.meal === key && p.date === date);
  data.photos = data.photos.filter((p) => !photos.includes(p));
  if (!data.entries.some(held)) {
    for (const d of data.savedDays) if (d.client_id === clientId) for (const i of d.items) if (i.meal === key) i.meal_name = row.name;
    data.meals = data.meals.filter((m) => m !== row);
  }
  const gone = box.gc(photos.map((p) => p.file_path));
  box.persist();
  return gone;
}

/** Everything in one meal on one day, copied into a meal on another (the same food and amounts, logged now). */
export function copyFoodMeal(box: FoodBox, clientId: number, fromDate: string, fromMeal: string, toDate: string, toMeal: string): number {
  const data = box;
  const rows = listFoodEntries(box, clientId, fromDate).filter((e) => e.meal === fromMeal);
  const now = new Date().toISOString();
  const to = mealOnDay(box, clientId, toMeal, toDate);
  for (const e of rows) data.entries.push({ ...e, id: box.alloc("entries"), date: toDate, meal: to, logged_at: now });
  if (rows.length) {
    box.persist();
  }
  return rows.length;
}

export type SavedMealItemView = { food_id: string; name: string; grams: number; serving: string | null; kcal: number; protein: number; carbs: number; fat: number };
export type SavedMealView = { id: number; name: string; kcal: number; protein: number; carbs: number; fat: number; picture: string | null; thumb: string | null; count: number; names: string[]; items: SavedMealItemView[] };

export function listSavedMeals(rows: FoodRows, clientId: number): SavedMealView[] {
  rows.need("listSavedMeals", clientId, { dates: [] }, ["savedMeals"]);
  return rows.savedMeals
    .filter((m) => m.client_id === clientId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((m) => ({ id: m.id, name: m.name, kcal: Math.round(m.items.reduce((s, i) => s + i.kcal, 0)), protein: Math.round(m.items.reduce((s, i) => s + i.protein, 0)), carbs: Math.round(m.items.reduce((s, i) => s + i.carbs, 0)), fat: Math.round(m.items.reduce((s, i) => s + i.fat, 0)), picture: m.picture ?? null, thumb: m.picture_thumb ?? null, count: m.items.length, names: [...new Set(m.items.map((i) => i.name))], items: m.items.map((i) => ({ food_id: i.food_id, name: i.name, grams: i.grams, serving: i.serving, kcal: i.kcal, protein: i.protein, carbs: i.carbs, fat: i.fat })) }));
}

/** One meal on one day, kept under a name to add again. */
export function saveMeal(box: FoodBox, clientId: number, date: string, meal: FoodMeal, name: string): SavedMeal | null {
  const rows = listFoodEntries(box, clientId, date).filter((e) => e.meal === meal);
  if (rows.length === 0) return null;
  const data = box;
  const row: SavedMeal = {
    ...(FOOD_MEALS.some((m) => m.id === meal) ? { slot: meal } : {}),
    id: box.alloc("savedMeals"),
    client_id: clientId,
    name,
    items: rows.map((e) => ({ food_id: e.food_id, name: e.name, grams: e.grams, serving: e.serving, kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat })),
    created_at: new Date().toISOString(),
  };
  // The day's photo becomes the saved meal's picture (9 Nov, Alex): the same file, so nothing is copied.
  const photo = getMealPhoto(box, clientId, date, meal);
  if (photo) {
    row.picture = photo;
    row.picture_thumb = box.photos.find((p) => p.file_path === photo)?.thumb ?? null;
  }
  data.savedMeals.push(row);
  // And the slot now is that meal: its card takes the name, its camera the saved meal.
  for (const e of rows) e.saved_meal_id = row.id;
  box.persist();
  return row;
}

type CreatedItem = { foodId: string; grams: number; serving: string | null };
/** A food and amount as a saved meal or day holds it, worked out from the food itself; null for one that doesn't stand. */
function createdItem(clientId: number, i: CreatedItem) {
  const food = getFoodOption(clientId, i.foodId);
  if (!food || !(i.grams > 0) || i.grams > 5000) return null;
  const k = i.grams / 100;
  return { food_id: i.foodId, name: food.name, grams: r1(i.grams), serving: i.serving, kcal: r1(food.kcal * k), protein: r1(food.protein * k), carbs: r1(food.carbs * k), fat: r1(food.fat * k) };
}

/** A saved meal made from nothing, on the Saved meals screen (10 Nov, Alex): a card named first and filled after, so it may hold no food yet. */
export function createSavedMeal(box: FoodBox, clientId: number, name: string, items: CreatedItem[] = [], slot: string | null = null): SavedMeal | null {
  const rows = items.map((i) => createdItem(clientId, i)).filter((r): r is NonNullable<typeof r> => r != null);
  if (!name.trim() || (items.length > 0 && rows.length === 0)) return null;
  const data = box;
  // Made for Breakfast, Lunch, Dinner or Snacks (12 Nov, Alex): used, it goes into that meal's card.
  const meal = slot && FOOD_MEALS.some((m) => m.id === slot) ? slot : null;
  const row: SavedMeal = { ...(meal ? { slot: meal } : {}), id: box.alloc("savedMeals"), client_id: clientId, name, items: rows, created_at: new Date().toISOString() };
  data.savedMeals.push(row);
  box.persist();
  return row;
}

// A saved day is its cards (10 Nov, Alex). What is logged never changes with it.
type SavedDayCard = NonNullable<SavedDay["cards"]>[number];

/** Its cards: the ones kept on it, else, saved before and not changed since, one a meal it holds, the standard ones first. */
function cardsOfSavedDay(rows: FoodRows, d: SavedDay): SavedDayCard[] {
  if (d.cards) return d.cards;
  const keys = [...new Set(d.items.map((i) => i.meal))];
  const standard = FOOD_MEALS.map((m) => m.id as string).filter((k) => keys.includes(k));
  const label = (key: string) =>
    FOOD_MEALS.find((m) => m.id === key)?.label ?? d.items.find((i) => i.meal === key)?.meal_name ?? rows.meals.find((m) => `m:${m.id}` === key && m.client_id === d.client_id)?.name ?? "Meal";
  return [...standard, ...keys.filter((k) => !standard.includes(k))].map((key) => ({ key, name: label(key) }));
}

const savedDayOf = (box: FoodRows, clientId: number, id: number) => {
  box.need("savedDayOf", clientId, { dates: [] }, ["savedDays", "meals"]);
  return box.savedDays.find((d) => d.id === id && d.client_id === clientId) ?? null;
};

/** The day and its card, the cards made its own so a change has somewhere to go. */
function savedDayCard(box: FoodBox, clientId: number, id: number, key: string): { day: SavedDay; card: SavedDayCard } | null {
  const day = savedDayOf(box, clientId, id);
  if (!day) return null;
  day.cards = cardsOfSavedDay(box, day);
  const card = day.cards.find((c) => c.key === key);
  return card ? { day, card } : null;
}

/** Create a day (10 Nov, Alex): its name and the four standard cards, empty. */
export function createBlankSavedDay(box: FoodBox, clientId: number, name: string): SavedDay | null {
  const clean = name.trim().slice(0, 40);
  if (!clean) return null;
  const row: SavedDay = { id: box.alloc("savedDays"), client_id: clientId, name: clean, day_type: null, items: [], cards: FOOD_MEALS.map((m) => ({ key: m.id, name: m.label })), created_at: new Date().toISOString() };
  box.savedDays.push(row);
  box.persist();
  return row;
}

export function renameSavedDay(box: FoodBox, clientId: number, id: number, name: string): boolean {
  const day = savedDayOf(box, clientId, id);
  const clean = name.trim().slice(0, 40);
  if (!day || !clean) return false;
  day.name = clean;
  box.persist();
  return true;
}

export function addSavedDayCard(box: FoodBox, clientId: number, id: number, key: string, name: string): boolean {
  const day = savedDayOf(box, clientId, id);
  const clean = name.trim().slice(0, 40);
  if (!day || !clean || !/^c:\d+$/.test(key)) return false;
  day.cards = cardsOfSavedDay(box, day);
  if (day.cards.some((c) => c.key === key)) return true;
  day.cards.unshift({ key, name: clean });
  box.persist();
  return true;
}

/** The cards in the order dragged; keys not on the day are ignored, any left out keep their place at the end. */
export function reorderSavedDayCards(box: FoodBox, clientId: number, id: number, keys: string[]): boolean {
  const day = savedDayOf(box, clientId, id);
  if (!day) return false;
  const cards = cardsOfSavedDay(box, day);
  const placed = keys.flatMap((k) => cards.filter((c) => c.key === k));
  day.cards = [...new Set([...placed, ...cards])];
  day.ordered = true;
  box.persist();
  return true;
}

export function renameSavedDayCard(box: FoodBox, clientId: number, id: number, key: string, name: string): boolean {
  const found = savedDayCard(box, clientId, id, key);
  const clean = name.trim().slice(0, 40);
  if (!found || !clean) return false;
  found.card.name = clean;
  // Its own meal now: a saved meal's name and picture would otherwise win when the day is used.
  for (const i of found.day.items) if (i.meal === key) delete i.saved_meal_id;
  box.persist();
  return true;
}

/** A card off a saved day, with its foods. Returns its picture's file when nothing shows it any more; null when there is no such card. */
export function removeSavedDayCard(box: FoodBox, clientId: number, id: number, key: string): string[] | null {
  const found = savedDayCard(box, clientId, id, key);
  if (!found) return null;
  found.day.cards = found.day.cards!.filter((c) => c !== found.card);
  found.day.items = found.day.items.filter((i) => i.meal !== key);
  const gone = box.gc([found.card.picture]);
  box.persist();
  return gone;
}

export function addSavedDayFood(box: FoodBox, clientId: number, id: number, key: string, item: CreatedItem): boolean {
  const found = savedDayCard(box, clientId, id, key);
  const made = createdItem(clientId, item);
  if (!found || !made) return false;
  found.day.items.push({ meal: key, ...made });
  box.persist();
  return true;
}

/** The card's food at `index`, checked against `foodId`. Its figures scale with the amount. */
export function updateSavedDayFood(box: FoodBox, clientId: number, id: number, key: string, index: number, foodId: string, grams: number, serving: string | null): boolean {
  const found = savedDayCard(box, clientId, id, key);
  const item = found?.day.items.filter((i) => i.meal === key)[index];
  if (!item || item.food_id !== foodId || !(grams > 0) || grams > 5000 || !(item.grams > 0)) return false;
  const k = grams / item.grams;
  Object.assign(item, { grams: r1(grams), serving, kcal: r1(item.kcal * k), protein: r1(item.protein * k), carbs: r1(item.carbs * k), fat: r1(item.fat * k) });
  box.persist();
  return true;
}

export function removeSavedDayFood(box: FoodBox, clientId: number, id: number, key: string, index: number, foodId: string): boolean {
  const found = savedDayCard(box, clientId, id, key);
  const item = found?.day.items.filter((i) => i.meal === key)[index];
  if (!found || !item || item.food_id !== foodId) return false;
  found.day.items = found.day.items.filter((i) => i !== item);
  box.persist();
  return true;
}

/** The picture on the day's own card in the list. Returns its public path and the earlier file when nothing shows it any more. */
export function setSavedDayCover(box: FoodBox, clientId: number, id: number, buffer: Buffer, mimeType: string): { path: string; gone: string[] } | null {
  const day = savedDayOf(box, clientId, id);
  if (!day) return null;
  const ext = (mimeType.split("/")[1] || "jpg").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "") || "jpg";
  const date = localDateStr();
  const dir = path.join(DATA_DIR, "uploads", "meals", String(clientId), date);
  fs.mkdirSync(dir, { recursive: true });
  const filename = `day-${id}-cover-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  const publicPath = `/uploads/meals/${clientId}/${date}/${filename}`;
  const was = day.picture;
  day.picture = publicPath;
  delete day.picture_thumb;
  const gone = box.gc([was]);
  box.persist();
  return { path: publicPath, gone };
}

export function removeSavedDayCover(box: FoodBox, clientId: number, id: number): string[] {
  const day = savedDayOf(box, clientId, id);
  if (!day?.picture) return [];
  const was = day.picture;
  delete day.picture;
  delete day.picture_thumb;
  const gone = box.gc([was]);
  box.persist();
  return gone;
}

/** A card's picture on a saved day. Returns its public path and the earlier file when nothing shows it any more. */
export function setSavedDayPicture(box: FoodBox, clientId: number, id: number, key: string, buffer: Buffer, mimeType: string): { path: string; gone: string[] } | null {
  const found = savedDayCard(box, clientId, id, key);
  if (!found) return null;
  const ext = (mimeType.split("/")[1] || "jpg").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "") || "jpg";
  const date = localDateStr();
  const dir = path.join(DATA_DIR, "uploads", "meals", String(clientId), date);
  fs.mkdirSync(dir, { recursive: true });
  const filename = `day-${id}-${key.replace(/[^a-z0-9]/gi, "-")}-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  const publicPath = `/uploads/meals/${clientId}/${date}/${filename}`;
  const was = found.card.picture;
  found.card.picture = publicPath;
  delete found.card.picture_thumb;
  for (const i of found.day.items) if (i.meal === key) delete i.saved_meal_id;
  const gone = box.gc([was]);
  box.persist();
  return { path: publicPath, gone };
}

export function removeSavedDayPicture(box: FoodBox, clientId: number, id: number, key: string): string[] {
  const found = savedDayCard(box, clientId, id, key);
  if (!found?.card.picture) return [];
  const was = found.card.picture;
  delete found.card.picture;
  delete found.card.picture_thumb;
  const gone = box.gc([was]);
  box.persist();
  return gone;
}

/** Forgets a saved meal. Returns the picture files that went with it (only when nothing else shows them), for the bucket copies. */
export function deleteSavedMeal(box: FoodBox, clientId: number, id: number): string[] {
  box.need("deleteSavedMeal", clientId, { dates: [] }, ["savedMeals"]);
  const data = box;
  const row = data.savedMeals.find((m) => m.id === id && m.client_id === clientId);
  if (!row) return [];
  data.savedMeals = data.savedMeals.filter((m) => m !== row);
  const gone = box.gc([row.picture]);
  box.persist();
  return gone;
}

const foodsKey = (rows: { food_id: string; grams: number }[]) => rows.map((e) => `${e.food_id}@${e.grams}`).sort().join("|");

// A saved meal changed on its own card (10 Nov, Alex: its picture, its name, its foods, as a day's card). What is logged
// never changes with it: a day it filled keeps the foods eaten, and stays that saved meal (was_foods).
const savedMealOf = (box: FoodRows, clientId: number, id: number) => {
  box.need("savedMealOf", clientId, { dates: [] }, ["savedMeals"]);
  return box.savedMeals.find((m) => m.id === id && m.client_id === clientId) ?? null;
};

function changeSavedFoods(box: FoodBox, row: SavedMeal, change: () => void) {
  const before = foodsKey(row.items);
  change();
  if (foodsKey(row.items) !== before) row.was_foods = [...(row.was_foods ?? []).filter((k) => k !== before), before].slice(-20);
  box.persist();
}

export function renameSavedMeal(box: FoodBox, clientId: number, id: number, name: string): boolean {
  const row = savedMealOf(box, clientId, id);
  const clean = name.trim().slice(0, 40);
  if (!row || !clean) return false;
  row.name = clean;
  box.persist();
  return true;
}

export function addSavedMealFood(box: FoodBox, clientId: number, id: number, item: CreatedItem): boolean {
  const row = savedMealOf(box, clientId, id);
  const made = createdItem(clientId, item);
  if (!row || !made) return false;
  changeSavedFoods(box, row, () => row.items.push(made));
  return true;
}

/** The food at `index`, checked against `foodId` so a list out of date never changes the wrong one. Its figures scale with the amount. */
export function updateSavedMealFood(box: FoodBox, clientId: number, id: number, index: number, foodId: string, grams: number, serving: string | null): boolean {
  const row = savedMealOf(box, clientId, id);
  const item = row?.items[index];
  if (!row || !item || item.food_id !== foodId || !(grams > 0) || grams > 5000 || !(item.grams > 0)) return false;
  const k = grams / item.grams;
  changeSavedFoods(box, row, () => {
    row.items[index] = { ...item, grams: r1(grams), serving, kcal: r1(item.kcal * k), protein: r1(item.protein * k), carbs: r1(item.carbs * k), fat: r1(item.fat * k) };
  });
  return true;
}

export function removeSavedMealFood(box: FoodBox, clientId: number, id: number, index: number, foodId: string): boolean {
  const row = savedMealOf(box, clientId, id);
  if (!row || row.items[index]?.food_id !== foodId) return false;
  changeSavedFoods(box, row, () => row.items.splice(index, 1));
  return true;
}

/** The saved meal's own picture, set from its card: that meal alone, no day's photo. Returns its public path and the earlier file when nothing shows it any more. */
export function setSavedMealPicture(box: FoodBox, clientId: number, id: number, buffer: Buffer, mimeType: string): { path: string; gone: string[] } | null {
  const row = savedMealOf(box, clientId, id);
  if (!row) return null;
  const ext = (mimeType.split("/")[1] || "jpg").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "") || "jpg";
  const date = localDateStr();
  const dir = path.join(DATA_DIR, "uploads", "meals", String(clientId), date);
  fs.mkdirSync(dir, { recursive: true });
  // A new name every time, as a day's photo: the phone keeps a card's small copy by name.
  const filename = `saved-${id}-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  const publicPath = `/uploads/meals/${clientId}/${date}/${filename}`;
  const was = row.picture;
  row.picture = publicPath;
  delete row.picture_thumb;
  const gone = box.gc([was]);
  box.persist();
  return { path: publicPath, gone };
}

/** Takes the picture off a saved meal. Other days' photos stay. Returns the file when nothing shows it any more. */
export function removeSavedMealPicture(box: FoodBox, clientId: number, id: number): string[] {
  const row = savedMealOf(box, clientId, id);
  if (!row?.picture) return [];
  const was = row.picture;
  delete row.picture;
  delete row.picture_thumb;
  const gone = box.gc([was]);
  box.persist();
  return gone;
}

/**
 * The saved meal a slot's rows are, or null (9 Nov, Alex). Worked out from the rows rather than kept on the slot, so
 * there is nothing to clear: the rows that came in with a saved meal (stamped) must all be that one meal and still hold
 * exactly its foods and amounts. A food added that day (no stamp) keeps it that meal, an extra for that day alone (11 Nov,
 * Alex: "I should be able to still add some food in for that specific day"); one of its foods taken out or its amount
 * changed (the foods differ), a second helping of the meal (the foods differ), or the saved meal forgotten each end the
 * link on their own. The saved meal edited since does not (10 Nov, Alex): a day holding its foods as they stood then is
 * still that meal (was_foods).
 */
function savedMealOfRows(rows: FoodEntry[], saved: SavedMeal[]): SavedMeal | null {
  const came = rows.filter((e) => e.saved_meal_id != null);
  const id = came[0]?.saved_meal_id;
  if (id == null || came.some((e) => e.saved_meal_id !== id)) return null;
  const row = saved.find((s) => s.id === id);
  if (!row) return null;
  // Extras are what was added after it came in; food already on the meal before (a saved day used on a filled meal, a
  // copy into one) means the meal is something else.
  const cameAt = came.reduce((m, e) => (e.logged_at > m ? e.logged_at : m), "");
  if (rows.some((e) => e.saved_meal_id == null && e.logged_at < cameAt)) return null;
  const key = foodsKey(came);
  return foodsKey(row.items) === key || row.was_foods?.includes(key) ? row : null;
}

/** A linked slot holding the saved meal as it is now plus foods added that day: what Update {name} is for. Never a day
 * holding an older version of the meal, where Update would undo a later change. */
function slotAddsToSavedMeal(rows: FoodEntry[], saved: SavedMeal): boolean {
  const came = rows.filter((e) => e.saved_meal_id === saved.id);
  return came.length < rows.length && foodsKey(came) === foodsKey(saved.items);
}

/**
 * A saved meal made what a slot holds on a day (11 Nov, Alex: "the option of updating… to always handle 6 items"): its
 * foods become that day's, the foods added that day included, and every row is stamped as having come with it. Other days
 * it filled keep what was eaten and stay that meal (was_foods). False when the slot is no saved meal.
 */
export function updateSavedMealFromSlot(box: FoodBox, clientId: number, date: string, meal: string): boolean {
  const rows = listFoodEntries(box, clientId, date).filter((e) => e.meal === meal);
  const saved = savedMealOfRows(rows, box.savedMeals.filter((s) => s.client_id === clientId));
  if (!saved || !slotAddsToSavedMeal(rows, saved)) return false;
  changeSavedFoods(box, saved, () => {
    saved.items = rows.map((e) => ({ food_id: e.food_id, name: e.name, grams: e.grams, serving: e.serving, kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat }));
  });
  for (const e of rows) e.saved_meal_id = saved.id;
  box.persist();
  return true;
}

function savedMealOfSlot(box: FoodRows, clientId: number, date: string, meal: string): SavedMeal | null {
  return savedMealOfRows(listFoodEntries(box, clientId, date).filter((e) => e.meal === meal), box.savedMeals.filter((s) => s.client_id === clientId));
}

// Of these picture files, the ones no saved meal and no day's photo holds any more: FoodBox.gc (app/lib/food/rows.ts,
// the store's lists in memory as before; SQL in the same transaction with FOOD_STORE=pg).

/** Own cards just made on a day, on top in this order: made within a millisecond of each other, "newest first" alone would be a coin toss. */
function rankOwnCards(box: FoodBox, clientId: number, meals: string[]) {
  const client = box.client(clientId);
  const own = [...new Set(meals.filter((m) => m.startsWith("m:")))];
  if (!client || own.length === 0) return;
  client.meal_order = [...own, ...(client.meal_order ?? []).filter((id) => !own.includes(id))];
}

/** Where a meal id from another day (or a saved day) lands on a date: itself when it is a standard meal or already on that day, else an added meal of the same name on that day, made if needed; Snacks when the source meal is gone. */
function mealOnDay(box: FoodBox, clientId: number, meal: string, date: string, taken: Set<string> = new Set(), deletedName?: string): string {
  if (hasFoodMeal(box, clientId, meal, date)) return meal;
  const data = box;
  const source = meal.startsWith("m:") ? data.meals.find((m) => m.id === Number(meal.slice(2)) && m.client_id === clientId) : null;
  // A meal deleted since keeps its name on the saved day (10 Nov, Alex: a different meal is a card of its own, never Snacks).
  const name = source?.name ?? deletedName;
  if (!name) return "snacks";
  const twin = data.meals.find((m) => m.client_id === clientId && m.date === date && m.name.toLowerCase() === name.toLowerCase() && !taken.has(`m:${m.id}`));
  const landed = `m:${twin ? twin.id : addFoodMeal(box, clientId, name, date).id}`;
  taken.add(landed);
  return landed;
}

/** A saved meal's foods and amounts into a meal on a day, logged now. */
export function addSavedMeal(box: FoodBox, clientId: number, id: number, date: string, meal: FoodMeal): number {
  const data = box;
  const saved = data.savedMeals.find((m) => m.id === id && m.client_id === clientId);
  if (!saved || !hasFoodMeal(box, clientId, meal, date)) return 0;
  const now = new Date().toISOString();
  for (const i of saved.items) data.entries.push({ id: box.alloc("entries"), client_id: clientId, date, meal, ...i, logged_at: now, saved_meal_id: saved.id });
  box.persist();
  return saved.items.length;
}

/** Add a meal, Copy a meal, Saved meals (10 Nov, Alex): a saved meal is a card of its own, added twice two cards, never on
    top of each other ("it's a different meal"). The one exception: saved from or made for Breakfast, Lunch, Dinner or
    Snacks (or named as one of them) it always goes into that meal's card, added to what is there ("always the breakfast
    slot with that meal"; 12 Nov, Alex: "so we don't have two breakfasts", Snacks too). Nothing logged is taken away. */
export function addSavedMealCard(box: FoodBox, clientId: number, id: number, date: string): number {
  box.need("addSavedMealCard", clientId, { dates: [date] }, ["savedMeals", "meals", "entries"]);
  const saved = box.savedMeals.find((m) => m.id === id && m.client_id === clientId);
  if (!saved || saved.items.length === 0) return 0;
  const named = FOOD_MEALS.find((m) => m.label.toLowerCase() === saved.name.trim().toLowerCase())?.id ?? null;
  const slot = saved.slot && FOOD_MEALS.some((m) => m.id === saved.slot) ? saved.slot : named;
  if (slot) return addSavedMeal(box, clientId, id, date, slot);
  const card = addFoodMeal(box, clientId, saved.name, date);
  return addSavedMeal(box, clientId, id, date, `m:${card.id}`);
}

export type SavedDayCardView = { key: string; name: string; picture: string | null; thumb: string | null; items: SavedMealItemView[] };
export type SavedDayView = { id: number; name: string; kcal: number; count: number; dayType: "training" | "rest" | null; picture: string | null; thumb: string | null; cards: SavedDayCardView[] };

export function listSavedDays(rows: FoodRows, clientId: number): SavedDayView[] {
  rows.need("listSavedDays", clientId, { dates: [] }, ["savedDays", "meals"]);
  return rows.savedDays
    .filter((d) => d.client_id === clientId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((d) => ({ id: d.id, name: d.name, kcal: Math.round(d.items.reduce((s, i) => s + i.kcal, 0)), count: d.items.length, dayType: d.day_type ?? null, picture: d.picture ?? null, thumb: d.picture_thumb ?? null, cards: cardsOfSavedDay(rows, d).map((c) => ({ key: c.key, name: c.name, picture: c.picture ?? null, thumb: c.picture_thumb ?? null, items: d.items.filter((i) => i.meal === c.key).map((i) => ({ food_id: i.food_id, name: i.name, grams: i.grams, serving: i.serving, kcal: i.kcal, protein: i.protein, carbs: i.carbs, fat: i.fat })) })) }));
}

/** One whole day, kept under a name to log again. */
export function saveDay(box: FoodBox, clientId: number, date: string, name: string): SavedDay | null {
  const rows = listFoodEntries(box, clientId, date);
  if (rows.length === 0) return null;
  const data = box;
  const row: SavedDay = {
    id: box.alloc("savedDays"),
    client_id: clientId,
    name,
    day_type: foodDayType(box, clientId, date),
    // A meal that came from a saved meal stays that meal when the day is used again (its card, its picture).
    items: rows.map((e) => ({ meal: e.meal, food_id: e.food_id, name: e.name, grams: e.grams, serving: e.serving, kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat, ...(e.saved_meal_id != null ? { saved_meal_id: e.saved_meal_id } : {}) })),
    created_at: new Date().toISOString(),
  };
  data.savedDays.push(row);
  box.persist();
  return row;
}

/** Forgets a saved day. Returns its pictures' files that nothing else shows, for the bucket copies. */
export function deleteSavedDay(box: FoodBox, clientId: number, id: number): string[] {
  const data = box;
  const row = savedDayOf(box, clientId, id);
  if (!row) return [];
  data.savedDays = data.savedDays.filter((d) => d !== row);
  const gone = box.gc([row.picture, ...(row.cards ?? []).map((c) => c.picture)]);
  box.persist();
  return gone;
}

/** A saved day's meals onto a date, logged now; meals that no longer exist go to Snacks. */
export function addSavedDay(box: FoodBox, clientId: number, id: number, date: string): number {
  box.need("addSavedDay", clientId, { dates: [date] });
  const data = box;
  const saved = data.savedDays.find((d) => d.id === id && d.client_id === clientId);
  if (!saved) return 0;
  const now = new Date().toISOString();
  const landing = new Map<string, string>();
  const taken = new Set<string>();
  for (const { meal_name, ...i } of saved.items) {
    if (!landing.has(i.meal)) {
      // A card as it was named: a standard meal under its own name goes there, any other is a card under the name it has.
      const shown = saved.cards?.find((c) => c.key === i.meal)?.name;
      const asIs = shown == null || FOOD_MEALS.some((m) => m.id === i.meal && m.label === shown);
      landing.set(i.meal, asIs ? mealOnDay(box, clientId, i.meal, date, taken, meal_name) : mealOnDay(box, clientId, `c:${i.meal}`, date, taken, shown));
    }
    data.entries.push({ id: box.alloc("entries"), client_id: clientId, date, ...i, meal: landing.get(i.meal)!, logged_at: now });
  }
  // The order it was dragged into, else its own cards as they stand on it.
  const landed = (saved.cards ?? []).flatMap((c) => landing.get(c.key) ?? []);
  if (saved.ordered) reorderFoodMeals(box, clientId, date, [...new Set([...landed, ...listFoodMeals(box, clientId, date).map((m) => m.id)])]);
  else rankOwnCards(box, clientId, landed.length > 0 ? landed : [...landing.values()]);
  // A card's picture comes with it as that day's photo, the same file, never over one the day already has.
  for (const c of saved.cards ?? []) {
    const meal = landing.get(c.key);
    if (!c.picture || !meal || data.photos.some((p) => p.client_id === clientId && p.date === date && p.meal === meal)) continue;
    data.photos.push({ id: box.alloc("photos"), client_id: clientId, date, meal, file_path: c.picture, uploaded_at: now, ...(c.picture_thumb ? { thumb: c.picture_thumb } : {}) });
  }
  if (saved.items.length) box.persist();
  return saved.items.length;
}

/** Every meal of one day into another, the same foods and amounts, logged now; meals that no longer exist go to Snacks. */
export function copyFoodDay(box: FoodBox, clientId: number, fromDate: string, toDate: string): number {
  const data = box;
  const rows = listFoodEntries(box, clientId, fromDate);
  const now = new Date().toISOString();
  const landing = new Map<string, string>();
  const taken = new Set<string>();
  for (const e of rows) {
    if (!landing.has(e.meal)) landing.set(e.meal, mealOnDay(box, clientId, e.meal, toDate, taken));
    data.entries.push({ ...e, id: box.alloc("entries"), date: toDate, meal: landing.get(e.meal)!, logged_at: now });
  }
  rankOwnCards(box, clientId, listFoodMeals(box, clientId, fromDate).flatMap((m) => landing.get(m.id) ?? []));
  if (rows.length) box.persist();
  return rows.length;
}

export function addFoodEntry(box: FoodBox, clientId: number, date: string, meal: FoodMeal, foodId: string, grams: number, serving: string | null): FoodEntry | null {
  const food = getFoodOption(clientId, foodId);
  if (!food || !hasFoodMeal(box, clientId, meal, date)) return null;
  const data = box;
  const k = grams / 100;
  const entry: FoodEntry = {
    id: box.alloc("entries"),
    client_id: clientId,
    date,
    meal,
    food_id: foodId,
    name: food.name,
    grams: r1(grams),
    serving,
    kcal: r1(food.kcal * k),
    protein: r1(food.protein * k),
    carbs: r1(food.carbs * k),
    fat: r1(food.fat * k),
    logged_at: new Date().toISOString(),
  };
  data.entries.push(entry);
  box.persist();
  return entry;
}

export function updateFoodEntry(box: FoodBox, clientId: number, id: number, grams: number, serving: string | null): boolean {
  const e = box.entries.find((x) => x.id === id && x.client_id === clientId);
  if (!e) return false;
  const food = getFoodOption(clientId, e.food_id);
  // The food is gone (a custom one deleted): scale the snapshot instead.
  const per100 = food ?? { kcal: (e.kcal / e.grams) * 100, protein: (e.protein / e.grams) * 100, carbs: (e.carbs / e.grams) * 100, fat: (e.fat / e.grams) * 100 };
  const k = grams / 100;
  e.grams = r1(grams);
  e.serving = serving;
  e.kcal = r1(per100.kcal * k);
  e.protein = r1(per100.protein * k);
  e.carbs = r1(per100.carbs * k);
  e.fat = r1(per100.fat * k);
  box.persist();
  return true;
}

export function removeFoodEntry(box: FoodBox, clientId: number, id: number): boolean {
  const data = box;
  const e = data.entries.find((x) => x.id === id && x.client_id === clientId);
  if (!e) return false;
  data.entries = data.entries.filter((x) => x !== e);
  box.persist();
  return true;
}

export function addCustomFood(clientId: number, food: { name: string; kcal: number; protein: number; carbs: number; fat: number; servingLabel: string | null; servingGrams: number | null }): CustomFood {
  const data = getData();
  const row: CustomFood = {
    id: allocId("custom_foods"),
    client_id: clientId,
    name: food.name,
    kcal: r1(food.kcal),
    protein: r1(food.protein),
    carbs: r1(food.carbs),
    fat: r1(food.fat),
    serving_label: food.servingLabel,
    serving_grams: food.servingGrams,
    created_at: new Date().toISOString(),
  };
  data.custom_foods.push(row);
  persist();
  return row;
}

// ---- Meal photos ----
// One picture per meal per day, taken by the client from their food diary.
// Filed by date and meal key rather than by row id so a second picture
// simply replaces the first, on the disk as well as in the table.

/** The client's picture of one meal, or null. */
export function getMealPhoto(rows: FoodRows, clientId: number, date: string, meal: string): string | null {
  rows.need("getMealPhoto", clientId, { dates: [date] }, ["photos"]);
  return rows.photos.find((p) => p.client_id === clientId && p.date === date && p.meal === meal)?.file_path ?? null;
}

/** Every meal on a date that has a picture, by meal key. */
export function mealPhotosOn(rows: FoodRows, clientId: number, date: string): Map<string, string> {
  rows.need("mealPhotosOn", clientId, { dates: [date] }, ["photos"]);
  return new Map(rows.photos.filter((p) => p.client_id === clientId && p.date === date).map((p) => [p.meal, p.file_path] as const));
}

// ---- Video requests: the coach asks for a video of an exercise ----------

/** The request on a prescription, if the coach has made one. */
/**
 * A session the client has finished, as their app counts it: every planned
 * set logged and every cardio ticked. An empty session is not finished.
 */
export function isSessionComplete(sr: SetRows, programDayId: number): boolean {
  const assignments = getAssignmentsForDay(programDayId);
  const cardio = listCardioForDay(programDayId);
  if (assignments.length === 0 && cardio.length === 0) return false;
  return (
    assignments.every((a) => {
      const logged = new Set(getLogsForAssignment(sr, a.id).map((l) => l.set_number));
      return Array.from({ length: setsDue(a) }, (_, i) => i + 1).every((n) => logged.has(n));
    }) && cardio.every((c) => isCardioDone(sr, c.id))
  );
}

export function videoRequestFor(assignmentId: number): VideoRequest | null {
  return getData().video_requests.find((r) => r.assignment_id === assignmentId) ?? null;
}

/** Every request on the given prescriptions, by prescription. */
export function videoRequestsFor(assignmentIds: number[]): Map<number, VideoRequest> {
  const ids = new Set(assignmentIds);
  return new Map(getData().video_requests.filter((r) => ids.has(r.assignment_id)).map((r) => [r.assignment_id, r] as const));
}

/** The client sends a photo or video of one exercise unasked (9 Oct): the row for it, made if there is none. */
export function fileClientMedia(assignmentId: number, v: { about: "swap" | null; note: string; media: "video" | "photo" }): VideoRequest | null {
  const clientId = getClientIdForAssignment(assignmentId);
  if (clientId == null) return null;
  const data = getData();
  const note = v.note.trim().slice(0, 300) || null;
  let row = data.video_requests.find((r) => r.assignment_id === assignmentId);
  if (!row) {
    row = { id: allocId("video_requests"), client_id: clientId, assignment_id: assignmentId, note: null, requested_at: new Date().toISOString(), file_path: null, submitted_at: null, seen_at: null, from_client: true };
    data.video_requests.push(row);
  }
  row.media = v.media;
  row.about = v.about;
  row.client_note = note;
  persist();
  return row;
}

/** Asks for a video of one exercise in one session; asking again only updates the note. */
export function requestExerciseVideo(assignmentId: number, note: string, recurring = false): VideoRequest | null {
  const clientId = getClientIdForAssignment(assignmentId);
  if (clientId == null) return null;
  const data = getData();
  const clean = note.trim().slice(0, 300) || null;
  const existing = data.video_requests.find((r) => r.assignment_id === assignmentId);
  if (existing) {
    existing.note = clean;
    setRecurring(data, existing, recurring);
    persist();
    return existing;
  }
  const row: VideoRequest = {
    id: allocId("video_requests"),
    client_id: clientId,
    assignment_id: assignmentId,
    note: clean,
    requested_at: new Date().toISOString(),
    file_path: null,
    submitted_at: null,
    seen_at: null,
    ...(recurring ? { recurring: true } : {}),
  };
  data.video_requests.push(row);
  persist();
  return row;
}

/** Takes a request back, with its video and any reply. Returns the files to delete. */
export function removeVideoRequest(id: number): string[] {
  const data = getData();
  const row = data.video_requests.find((r) => r.id === id);
  if (!row) return [];
  data.video_requests = data.video_requests.filter((r) => r.id !== id);
  persist();
  return [row.file_path, row.reply_file_path].filter((f): f is string => !!f);
}

// ---- The coach's reply to a video --------------------------------------------

/** Where a reply video for a request is written. */
export function videoReplyTarget(id: number, ext: string): { dir: string; publicPath: string; filePath: string } | null {
  const row = getData().video_requests.find((r) => r.id === id);
  if (!row) return null;
  const dir = path.join(DATA_DIR, "uploads", "videos", String(row.client_id));
  const filename = `${row.id}-reply-${Date.now()}.${ext}`;
  return { dir, publicPath: `/uploads/videos/${row.client_id}/${filename}`, filePath: path.join(dir, filename) };
}

/** Files the reply video (or, 16 Nov, the photo sent back with the coach's drawing on it); returns the one it replaces, to delete. */
export function setVideoReplyFile(id: number, publicPath: string, media: "video" | "photo" = "video"): string | null {
  const row = getData().video_requests.find((r) => r.id === id);
  if (!row) return null;
  const previous = row.reply_file_path ?? null;
  row.reply_file_path = publicPath;
  row.reply_media = media === "photo" ? "photo" : null;
  if (media === "photo") {
    row.reply_duration_ms = null;
    row.reply_annotations = null;
  }
  persist();
  return previous;
}

/**
 * The reply goes out: its comment (the video is already filed), and the
 * client hears of it in their notifications, which open it straight away.
 */
export function sendVideoReply(id: number, note: string, onceKey?: string | null): boolean {
  const data = getData();
  const row = data.video_requests.find((r) => r.id === id);
  if (!row) return false;
  const clean = note.trim().slice(0, 2000) || null;
  if (!clean && !row.reply_file_path) return false;
  // CHAT_STORE=pg: the review's own send again (its chat message failed after this ran and was saved, and once() let the
  // retry through): already recorded, so no second note or push. Memory mode never passes a key.
  if (CHAT_PG && onceKey) {
    if (row.reply_once === onceKey && row.reply_note === clean) return true;
    row.reply_once = onceKey;
  }
  row.reply_note = clean;
  row.replied_at = new Date().toISOString();
  row.reply_seen_at = null;
  persist();
  const a = data.workout_assignments.find((w) => w.id === row.assignment_id);
  const name = a ? data.exercises.find((e) => e.id === a.exercise_id)?.name ?? a.custom_name ?? null : null;
  logCoachActivity(row.client_id, `Your coach replied to your video${name ? ` of ${name}` : ""}`, {
    kind: "general",
    push: true,
    actionTab: "video",
    actionLabel: "Watch",
    actionRef: row.id,
  });
  return true;
}

// ---- The media review (12 Oct): one modal for every photo or video a client
// sends. What the coach says there lands twice, as the request's reply on
// the exercise (carried to the next session) and in the chat linked to the
// exercise, with the one notification the reply already sends.
function exerciseLinkFor(row: VideoRequest): MessageLink | null {
  const a = getData().workout_assignments.find((w) => w.id === row.assignment_id);
  return a ? { kind: "exercise", dayId: a.program_day_id, assignmentId: a.id } : null;
}
/** A text reply to a client's photo or video. `withPicture` (16 Nov, Alex): the photo sent back with the coach's
    drawing on it is already filed as the reply's file (setVideoReplyFile, "photo"); it goes into the chat with the words. */
export async function replyToMedia(id: number, text: string, withPicture = false, onceKey?: { key: string; at: number; result: true } | null): Promise<boolean> {
  const row = getData().video_requests.find((r) => r.id === id);
  const clean = text.trim().slice(0, 2000);
  if (!row || !clean) return false;
  if (!sendVideoReply(id, clean, onceKey?.key)) return false;
  const picture = withPicture && row.reply_media === "photo" && row.reply_file_path ? { path: row.reply_file_path, type: "image" as const, name: "Reply.jpg" } : undefined;
  // With CHAT_STORE=pg the message carries a key of its own (chatReplyMedia…, never once()'s, which once() keeps after
  // the store has the reply): a false back means it went already, so this is that reply.
  await sendChatMessage(row.client_id, "coach", clean, picture, exerciseLinkFor(row), null, { path: "w.insert.replyMedia", silent: true, ...(CHAT_PG && onceKey ? { onceKey } : {}) });
  return true;
}
/** A recorded form review: its file is already up (/api/video-reply); the message, its length and the drawing count follow. */
export async function sendFormReview(id: number, message: string, meta: { durationMs: number; annotations: number }, onceKey?: { key: string; at: number; result: true } | null): Promise<boolean> {
  const row = getData().video_requests.find((r) => r.id === id);
  if (!row || !row.reply_file_path) return false;
  row.reply_duration_ms = Number.isFinite(meta.durationMs) ? Math.max(0, Math.round(meta.durationMs)) : null;
  row.reply_annotations = Number.isFinite(meta.annotations) ? Math.max(0, Math.round(meta.annotations)) : null;
  if (!sendVideoReply(id, message, onceKey?.key)) return false;
  // The clip in the chat too, pointing at the exercise.
  await sendChatMessage(row.client_id, "coach", message.trim().slice(0, 2000), { path: row.reply_file_path, type: "video", name: "Form review.mp4" }, exerciseLinkFor(row), null, { path: "w.insert.formReview", silent: true, ...(CHAT_PG && onceKey ? { onceKey } : {}) });
  return true;
}
/**
 * A chat upload whose message never went in (CHAT_STORE=pg: the send's once key was taken already, or the meal had its
 * comment): off the disk and out of the bucket, once no message shows it (chatFileLeft, which checks after the insert's
 * answer and keeps the file on any doubt). Only chatSend's own upload, whose name is new to it (allocChatMediaName).
 */
export async function discardLosingUpload(mediaPath: string): Promise<void> {
  const gone = await chatFileLeft(mediaPath);
  if (gone) await deleteUpload(gone);
}

/** A file some chat message shows: a newer review must not delete it from under the chat. A check that fails says it does (kept). */
export async function chatUsesFile(path: string): Promise<boolean> {
  try {
    return await chatShowsFile(path, "media.usesFile");
  } catch {
    return true;
  }
}

/** Takes the reply back. Returns its video, to delete. */
export function removeVideoReply(id: number): string | null {
  const row = getData().video_requests.find((r) => r.id === id);
  if (!row) return null;
  const file = row.reply_file_path ?? null;
  row.reply_note = null;
  row.reply_file_path = null;
  row.reply_media = null;
  row.replied_at = null;
  row.reply_seen_at = null;
  persist();
  return file;
}

export function markVideoReplySeen(id: number) {
  const row = getData().video_requests.find((r) => r.id === id);
  if (!row || !row.replied_at || row.reply_seen_at) return;
  row.reply_seen_at = new Date().toISOString();
  persist();
}

/** The client's videos their coach has replied to, newest reply first, for the reply viewer. */
export function listVideoReplies(clientId: number) {
  const data = getData();
  return data.video_requests
    .filter((r) => r.client_id === clientId && r.replied_at)
    .sort((a, b) => (b.replied_at ?? "").localeCompare(a.replied_at ?? ""))
    .map((r) => {
      const a = data.workout_assignments.find((w) => w.id === r.assignment_id);
      const day = a ? data.program_days.find((d) => d.id === a.program_day_id) : undefined;
      return {
        id: r.id,
        exerciseName: (a ? data.exercises.find((e) => e.id === a.exercise_id)?.name ?? a.custom_name : null) ?? "Exercise",
        where: day ? day.label || `Session ${day.day_of_week}` : "",
        /** The programme week it was filmed in, to tell which programme it belongs to. */
        week: day?.week_number ?? null,
        asked: r.note,
        theirs: r.file_path,
        /** When it was sent, and whether it was a photo: what the reply answers (13 Nov, Alex). */
        theirsAt: r.submitted_at,
        theirsPhoto: r.media === "photo",
        replyNote: r.reply_note ?? null,
        replySrc: r.reply_file_path ?? null,
        /** The reply's file is the client's photo sent back with the coach's drawing and words (16 Nov, Alex), not a video. */
        replyPhoto: r.reply_media === "photo",
        repliedAt: r.replied_at!,
        seen: !!r.reply_seen_at,
      };
    });
}

/**
 * The replies that belong to the programme the client is on now, for the
 * list on their Training tab. A new programme has other exercises, so the
 * list starts empty with it; the older replies stay on their notifications.
 */
export function listLiveProgramVideoReplies(clientId: number) {
  const program = getDeployedProgram(clientId);
  if (!program) return [];
  const last = program.start_week + program.total_weeks - 1;
  return listVideoReplies(clientId).filter((r) => r.week != null && r.week >= program.start_week && r.week <= last);
}

export function getClientIdForVideoRequest(id: number): number | null {
  return getData().video_requests.find((r) => r.id === id)?.client_id ?? null;
}

/** The client's video for a request: written to the disk and filed. Returns the new path and the one it replaces. */
export function saveRequestedVideo(id: number, buffer: Buffer, mimeType: string): { path: string; previous: string | null } | null {
  const row = getData().video_requests.find((r) => r.id === id);
  if (!row) return null;
  const sub = (mimeType.split("/")[1] || "mp4").toLowerCase();
  const ext = sub === "quicktime" ? "mov" : sub === "x-m4v" ? "m4v" : sub.replace(/[^a-z0-9]/g, "") || "mp4";
  const dir = path.join(DATA_DIR, "uploads", "videos", String(row.client_id));
  fs.mkdirSync(dir, { recursive: true });
  // A new file name each time, so a replaced video is never served from a
  // cache under the old one's name.
  const filename = `${row.id}-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  const previous = row.file_path;
  if (previous) {
    const old = path.join(DATA_DIR, previous.replace(/^\//, ""));
    if (old.startsWith(path.join(DATA_DIR, "uploads"))) trashFile(old);
  }
  row.file_path = `/uploads/videos/${row.client_id}/${filename}`;
  row.submitted_at = new Date().toISOString();
  row.seen_at = null;
  row.closed_at = null;
  persist();
  return { path: row.file_path, previous };
}

/** Done without a reply (25 Oct, Alex): off Waiting, the Feed and the dots; nothing goes to the client. */
export function closeVideoRequest(id: number, closed = true) {
  const row = getData().video_requests.find((r) => r.id === id);
  if (!row || !row.file_path) return;
  row.closed_at = closed ? new Date().toISOString() : null;
  if (closed && !row.seen_at) row.seen_at = row.closed_at;
  persist();
}

export function markVideoSeen(id: number) {
  const row = getData().video_requests.find((r) => r.id === id);
  if (!row || !row.file_path || row.seen_at) return;
  row.seen_at = new Date().toISOString();
  persist();
}

/**
 * Writes the picture to the disk and files it as that day's photo; on a meal that is a saved meal, as the saved meal's
 * picture as well (9 Nov, Alex). Returns its public path and the earlier files nothing shows any more.
 */
export function saveMealPhoto(box: FoodBox, clientId: number, date: string, meal: string, buffer: Buffer, mimeType: string): { path: string; gone: string[] } {
  const ext = (mimeType.split("/")[1] || "jpg").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "") || "jpg";
  // "m:12" is a meal the client added; a colon is not a filename anywhere.
  const slug = meal.replace(/[^a-z0-9]/gi, "-");
  const dir = path.join(DATA_DIR, "uploads", "meals", String(clientId), date);
  fs.mkdirSync(dir, { recursive: true });
  // A new name every time: a saved meal may hold the file this one replaces, and the phone keeps a card's small copy by name.
  const filename = `${slug}-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  const publicPath = `/uploads/meals/${clientId}/${date}/${filename}`;

  const data = box;
  box.need("saveMealPhoto", clientId, { dates: [date] }, ["photos", "entries", "savedMeals"]);
  const row = data.photos.find((p) => p.client_id === clientId && p.date === date && p.meal === meal);
  const was: (string | null | undefined)[] = [row?.file_path];
  if (row) {
    row.file_path = publicPath;
    row.uploaded_at = new Date().toISOString();
    delete row.thumb;
  } else {
    data.photos.push({ id: box.alloc("photos"), client_id: clientId, date, meal, file_path: publicPath, uploaded_at: new Date().toISOString() });
  }
  const saved = savedMealOfSlot(box, clientId, date, meal);
  if (saved) {
    was.push(saved.picture);
    saved.picture = publicPath;
    delete saved.picture_thumb;
  }
  const gone = box.gc(was);
  box.persist();
  return { path: publicPath, gone };
}

/**
 * Takes the picture on screen off a meal on a day: the saved meal's picture on a meal that is one, else that day's photo.
 * That day's photo goes with a saved meal's only when it is the same file; a different one was never on screen, so it
 * stays and stands in as the card's picture, as do other days' photos, the coach's record of what was eaten.
 * Returns the files nothing shows any more, for the bucket copies.
 */
export function removeMealPhoto(box: FoodBox, clientId: number, date: string, meal: string): string[] {
  const data = box;
  box.need("removeMealPhoto", clientId, { dates: [date] }, ["photos", "entries", "savedMeals"]);
  const row = data.photos.find((p) => p.client_id === clientId && p.date === date && p.meal === meal);
  const saved = savedMealOfSlot(box, clientId, date, meal);
  const shown = saved?.picture ?? row?.file_path;
  if (!shown) return [];
  if (row?.file_path === shown) data.photos = data.photos.filter((p) => p !== row);
  if (saved?.picture) {
    delete saved.picture;
    delete saved.picture_thumb;
  }
  const gone = box.gc([shown]);
  box.persist();
  return gone;
}

/** Everything the diary screen needs for one day. */
export type FoodDiaryView = {
  date: string;
  /** "Today", "Yesterday", "12 September". */
  dateLabel: string;
  /** The day's targets, training or rest as the client called it (else by sets); null without targets. */
  target: { kcal: number; protein: number; carbs: number; fat: number } | null;
  /** Both days' targets, so Training day | Rest day switches on the phone at once (4 Nov, Alex: it took 1-2 s). */
  targets: { training: FoodDiaryView["target"]; rest: FoodDiaryView["target"] };
  eaten: { kcal: number; protein: number; carbs: number; fat: number };
  meals: { id: FoodMeal; label: string; own: boolean; kcal: number; protein: number; carbs: number; fat: number; entries: FoodEntry[]; /** The saved meal this is a copy of, by name, when it still matches one. */ savedAs: string | null; /** The saved meal that filled this slot (added or saved from it), while it still holds that meal; the card then wears its name. */ savedMealId: number | null; /** A food was added to it that day, on top of the saved meal: Update {name} is offered. Never on a day holding an older version of the meal alone, where it would undo a later change. */ savedDiffers: boolean; /** The client's picture of this meal that day, when they took one. */ photo: string | null; /** What the card shows: the linked saved meal's picture, else that day's photo. */ picture: string | null; /** That picture's tiny preview, there at once. */ thumb: string | null; /** What the coach said about this meal. */ comments: MealComment[] }[];
  recent: FoodOption[];
  /** The client's saved meals, newest first. */
  saved: SavedMealView[];
  /** The client's saved days, newest first. */
  savedDays: SavedDayView[];
  /** The saved day this day is a copy of, by name, while it still matches one. */
  savedDayAs: string | null;
  savedDayId: number | null;
  /** Meals with food in them on the last two weeks' other days, newest first, to copy from. */
  previous: { date: string; dateLabel: string; meal: FoodMeal; mealLabel: string; kcal: number; names: string[] }[];
  /** Dates in the last month with anything logged, for the dots on the week strip. */
  loggedDays: string[];
  /** Which targets the day counts down from. */
  dayType: "training" | "rest";
  /** What the calorie log holds for the day, pushed from here or typed; null when nothing is logged. */
  loggedKcal: number | null;
  /** That figure came from the phone (a food app through Apple Health / Health Connect, 17 Nov; lib/healthSync.ts). */
  loggedFromPhone: boolean;
};

const dayLabelFor = (date: string, today: string): string => {
  const y = new Date(`${today}T00:00:00`);
  y.setDate(y.getDate() - 1);
  if (date === today) return "Today";
  if (date === localDateStr(y)) return "Yesterday";
  return dayWords(date, { weekday: "long" });
};

/** Training or rest on a date: as set on the diary, else as logged with the calories, else by whether a set was logged. */
// Training day unless the client picked otherwise (10 Nov, Alex: "have it on training day always").
export function foodDayType(rows: FoodRows, clientId: number, date: string): "training" | "rest" {
  rows.need("foodDayType", clientId, { dates: [date] }, ["days"]);
  return rows.days.find((d) => d.client_id === clientId && d.date === date)?.day_type ?? "training";
}

/** Whether opening this day has a Rest pick to let go (releaseEmptyRestDay would change something): FOOD_STORE=pg reads first. */
export function restDayToRelease(rows: FoodRows, clientId: number, date: string): boolean {
  rows.need("restDayToRelease", clientId, { dates: [date] }, ["days", "entries"]);
  const row = rows.days.find((d) => d.client_id === clientId && d.date === date);
  return row?.day_type === "rest" && listFoodEntries(rows, clientId, date).length === 0;
}

/** A day being opened: Rest picked on it counts only with something logged under it (10 Nov, Alex). While the day stays open the pick holds. */
export function releaseEmptyRestDay(box: FoodBox, clientId: number, date: string) {
  const data = box;
  box.need("releaseEmptyRestDay", clientId, { dates: [date] }, ["days", "entries"]);
  const row = data.days.find((d) => d.client_id === clientId && d.date === date);
  if (row?.day_type !== "rest" || listFoodEntries(box, clientId, date).length > 0) return;
  data.days = data.days.filter((d) => d !== row);
  box.persist();
}

export function setFoodDayType(box: FoodBox, clientId: number, date: string, dayType: "training" | "rest") {
  const data = box;
  box.need("setFoodDayType", clientId, { dates: [date] }, ["days", "calories"]);
  const row = data.days.find((d) => d.client_id === clientId && d.date === date);
  if (row) row.day_type = dayType;
  else data.days.push({ id: box.alloc("days"), client_id: clientId, date, day_type: dayType } as FoodDay);
  // The calorie log the coach reads says the same.
  const log = getCalorieLog(box, clientId, date);
  if (log) setCalorieLog(box, clientId, date, log.kcal, undefined, dayType);
  box.persist();
}

/** The kcal and macro targets the diary counts down from on a date: the ring's, for the kind of day it is. */
export function foodDiaryTargetOn(rows: FoodRows, clientId: number, date: string): FoodDiaryView["target"] {
  return foodDiaryTargetsFor(clientId)[foodDayType(rows, clientId, date)];
}

/** A training day's targets and a rest day's, each null without targets. */
export function foodDiaryTargetsFor(clientId: number): FoodDiaryView["targets"] {
  const s = getNutritionGoalsSummary(clientId);
  const of = (trained: boolean): FoodDiaryView["target"] => {
    const kcal = trained ? s.trainingKcal : s.restKcal;
    if (!(kcal > 0)) return null;
    return {
      kcal,
      protein: trained ? s.trainingProtein : s.restProtein,
      carbs: trained ? s.trainingCarbs : s.restCarbs,
      fat: trained ? s.trainingFats : s.restFats,
    };
  };
  return { training: of(true), rest: of(false) };
}

// ---- What the client actually ate, for the coach ----------------------
// Every figure here is reduced from the day's own entries: a day's kcal, its
// macros and everything the summary says come from the same rows the meals
// are drawn from, so a total can never disagree with the breakdown under it.

export type LoggedFood = { name: string; quantity: string; kcal: number; protein: number; carbs: number; fat: number };
export type LoggedMeal = { id: string; label: string; kcal: number; protein: number; carbs: number; fat: number; foods: LoggedFood[]; /** The client's picture of this meal, when they took one. */ photo: string | null; /** What the coach has said about this meal, oldest first. */ comments: MealComment[] };

// A coach's comment on a meal is a message linked to it (messageLinks.ts), so
// it reaches the client like any other message; this reads them back by meal
// for the coach's log and the client's diary.
export type MealComment = { id: number; text: string; when: string };
/**
 * Takes back a comment on a meal: the message, and the notification that
 * carried it, so nothing of it is left in the client's app. Only a meal
 * comment of this client's; anything else is left alone.
 */
export async function removeMealComment(clientId: number, messageId: number) {
  const msg = await deleteRow(clientId, messageId, { sender: "coach", foodMeal: true }, "w.mealComment.remove");
  if (!msg) return;
  // Its notification: by the message's id, else logged in the same breath, with the same words (chatNoteFollows).
  await chatNoteFollows({ id: messageId, client_id: clientId, text: msg.text, created_at: msg.created_at, unknown: msg.unknown }, "action.chatNote.mealRemove", "delete");
  persist();
  chatChanged(clientId);
}

/**
 * Rewords a comment on a meal, in the message and in the notification that
 * carried it. Quietly: a fixed typo is not news, so nothing new is sent and
 * what the client has read stays read.
 */
export async function editMealComment(clientId: number, messageId: number, text: string) {
  const clean = text.trim();
  if (!clean) return;
  // No edited_at on a meal comment (as it always was): the door leaves it alone when given none.
  const msg = await editText(clientId, messageId, { sender: "coach", text: clean, editedAt: null, foodMeal: true }, "w.mealComment.edit");
  if (!msg) return;
  await chatNoteFollows({ id: messageId, client_id: clientId, text: msg.was_text, created_at: msg.was_at, unknown: msg.unknown }, "action.chatNote.mealEdit", { reword: clean });
  persist();
  chatChanged(clientId);
}

/** A meal's comment already there (the send's guard against a second, two tabs or a double click). */
export const hasMealComment = (comments: ChatThread, clientId: number, date: string, meal: string) => (mealCommentsOn(comments, clientId, date).get(meal)?.length ?? 0) > 0;
function mealCommentsOn(comments: ChatThread, clientId: number, date: string): Map<string, MealComment[]> {
  const out = new Map<string, MealComment[]>();
  for (const m of comments.foodComments(clientId)) {
    const l = m.link;
    if (m.sender !== "coach" || !m.text || l?.kind !== "food" || l.date !== date || !l.meal) continue;
    const list = out.get(l.meal) ?? [];
    list.push({ id: m.id, text: m.text, when: dayMonth(m.created_at) });
    out.set(l.meal, list);
  }
  return out;
}
export type LoggedDay = {
  date: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  isTraining: boolean;
  /** That day's target, by the day type the client logged it as. */
  target: number | null;
  proteinTarget: number | null;
  note: string | null;
  meals: LoggedMeal[];
};
export type LoggedDaysView = {
  days: LoggedDay[];
  /** Days in the window, whether logged or not, so "21 of 28" is honest. */
  windowDays: number;
  avgKcal: number | null;
  avgProtein: number | null;
  avgCarbs: number | null;
  avgFat: number | null;
  /** Logged days within ±200 kcal of their target, and how many had one. */
  onTarget: number;
  judged: number;
};

/** The days a client logged food on, newest first, inside a date range. */
export function getLoggedDays(food: FoodRows, clientId: number, from: string, to: string, comments: ChatThread | "no-comments", sr: SetRows | null): LoggedDaysView {
  // The calorie logs whole (the day-type map keeps the last of each date), the rest over the window.
  food.need("getLoggedDays", clientId, "all", ["calories"]);
  food.need("getLoggedDays", clientId, { from, to }, ["entries", "meals", "photos"]);
  const derived = getNutritionGoalsSummary(clientId);
  // null: a reader of the eaten figures alone (macroSeries), never the training days.
  const trainedOn = sr ? trainingDates(sr, clientId) : new Set<string>();
  const dayType = new Map(food.calories.filter((c) => c.client_id === clientId).map((c) => [c.date, c] as const));
  const entries = food.entries.filter((e) => e.client_id === clientId && e.date >= from && e.date <= to);

  const byDate = new Map<string, typeof entries>();
  for (const e of entries) {
    const list = byDate.get(e.date) ?? [];
    list.push(e);
    byDate.set(e.date, list);
  }

  const days: LoggedDay[] = [...byDate.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, rows]) => {
      const labels = new Map(listFoodMeals(food, clientId, date).map((m) => [m.id, m.label] as const));
      const photos = mealPhotosOn(food, clientId, date);
      // "no-comments": a reader that throws the comments away (macroSeries) reads no chat for them.
      const commentsOn = comments === "no-comments" ? new Map<string, MealComment[]>() : mealCommentsOn(comments, clientId, date);
      const order = [...labels.keys()];
      const meals = new Map<string, LoggedMeal>();
      for (const e of rows) {
        const meal = meals.get(e.meal) ?? { id: e.meal, label: labels.get(e.meal) ?? "Meal", kcal: 0, protein: 0, carbs: 0, fat: 0, foods: [], photo: photos.get(e.meal) ?? null, comments: commentsOn.get(e.meal) ?? [] };
        meal.kcal += e.kcal;
        meal.protein += e.protein;
        meal.carbs += e.carbs;
        meal.fat += e.fat;
        meal.foods.push({
          name: e.name,
          quantity: e.serving || `${Math.round(e.grams)} g`,
          kcal: Math.round(e.kcal),
          protein: r1(e.protein),
          carbs: r1(e.carbs),
          fat: r1(e.fat),
        });
        meals.set(e.meal, meal);
      }
      const log = dayType.get(date);
      const isTraining = log?.day_type ? log.day_type === "training" : trainedOn.has(date);
      const sum = (k: "kcal" | "protein" | "carbs" | "fat") => rows.reduce((t, e) => t + e[k], 0);
      return {
        date,
        kcal: Math.round(sum("kcal")),
        protein: Math.round(sum("protein")),
        carbs: Math.round(sum("carbs")),
        fat: Math.round(sum("fat")),
        isTraining,
        target: (isTraining ? derived.trainingKcal : derived.restKcal) || null,
        proteinTarget: (isTraining ? derived.trainingProtein : derived.restProtein) || null,
        note: log?.note?.trim() || null,
        meals: [...meals.values()]
          .map((m) => ({ ...m, kcal: Math.round(m.kcal), protein: Math.round(m.protein), carbs: Math.round(m.carbs), fat: Math.round(m.fat) }))
          .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)),
      };
    });

  const span = Math.max(1, Math.round((new Date(`${to}T00:00:00`).getTime() - new Date(`${from}T00:00:00`).getTime()) / 86400000) + 1);
  const judged = days.filter((d) => d.target != null);
  const avg = (list: number[]) => (list.length ? Math.round(list.reduce((t, v) => t + v, 0) / list.length) : null);
  return {
    days,
    windowDays: span,
    avgKcal: avg(days.map((d) => d.kcal)),
    avgProtein: avg(days.map((d) => d.protein)),
    avgCarbs: avg(days.map((d) => d.carbs)),
    avgFat: avg(days.map((d) => d.fat)),
    onTarget: judged.filter((d) => Math.abs(d.kcal - (d.target as number)) <= 200).length,
    judged: judged.length,
  };
}

// ---- Logged data: one lookup behind every figure on the block ----------
// A table cell, a feed tile, a metric's last value and the Change row all
// read the same map. Nothing about a period is stored — no day total, no
// "complete" flag, no delta: they are all derived from these values, so a
// summary can never disagree with the rows it summarises.

export type LoggedMetric = {
  id: number;
  name: string;
  unit: string;
  category: string;
  categoryLabel: string;
  /** The category's own colour, for the column head. */
  colour: string;
  goodDirection: "up" | "down" | "none";
  /** The coach's target, the Graph's dashed Goal line. */
  target: number | null;
  /** What sums it up in its column head (21 Oct): its change over the days shown, or their average. */
  summary: MetricSummary;
};
export type LoggedPeriod = { key: string; label: string };
export type LoggedValues = {
  metrics: LoggedMetric[];
  /** Newest first, as both the table and the feed read them. */
  periods: LoggedPeriod[];
  /** "<metricId>:<periodKey>" to the value the client submitted. */
  values: Record<string, number>;
  /** The client's note for a period, when they left one. */
  notes: Record<string, string>;
};

// The category colours live in lib/categoryColors.ts, shared with the
// client's Progress charts so the two never drift.

/**
 * Everything the Logged data block reads, for one cadence. With a phase's
 * metrics, only those; with `until`, periods count back from that day (a
 * phase that has ended) rather than today.
 */
export function getLoggedValues(
  ck: CheckInRows,
  clientId: number,
  cadence: MetricCadence,
  count: number,
  scope?: { metrics: MetricDefinition[]; until?: string }
): LoggedValues {
  const data = getData();
  ck.need("getLoggedValues", clientId, "all");
  const defs = (scope ? scope.metrics : listAllMetrics(clientId)).filter((m) => m.frequency === cadence);
  const metrics: LoggedMetric[] = defs.map((m) => {
    const g = metricGroup(m.category);
    return {
      id: m.id,
      name: m.name,
      unit: m.unit,
      category: g.key,
      categoryLabel: g.label,
      colour: colourOfGroup(g.key),
      goodDirection: m.good_direction ?? "none",
      target: m.target ?? null,
      summary: metricSummary(m),
    };
  });

  // The periods asked for, newest first, whether or not anything came in:
  // a gap is data, so it has to have a row.
  const now = localDateStr();
  const today = scope?.until && scope.until < now ? scope.until : now;
  const periods: LoggedPeriod[] = [];
  for (let i = 0; i < count; i++) {
    if (cadence === "daily") {
      const d = new Date(`${today}T00:00:00`);
      d.setDate(d.getDate() - i);
      const key = localDateStr(d);
      periods.push({ key, label: d.toLocaleDateString("en-GB", { weekday: "short", month: "short", day: "numeric" }).replace("Sept", "Sep") });
    } else if (cadence === "monthly") {
      const d = new Date(`${monthStart(today)}T00:00:00`);
      d.setMonth(d.getMonth() - i);
      const key = localDateStr(d);
      periods.push({ key, label: d.toLocaleDateString("en-GB", { month: "short", year: "numeric" }).replace("Sept", "Sep") });
    } else {
      const d = new Date(`${weekStart(today)}T00:00:00`);
      d.setDate(d.getDate() - i * 7);
      const key = localDateStr(d);
      periods.push({ key, label: `Week ${isoWeekNumber(key)}` });
    }
  }

  const keys = new Set(periods.map((p) => p.key));
  const values: Record<string, number> = {};
  // Readings logged under an older definition of the same metric (a phase's
  // own "Weight", say) show in the column of the one tracked now, so the
  // history stays when a metric was set up again. Its own readings win.
  const byName = new Map(defs.map((m) => [m.name.trim().toLowerCase(), m.id] as const));
  const target = new Map<number, number>(defs.map((m) => [m.id, m.id] as const));
  for (const m of data.metric_definitions) {
    if (m.client_id !== clientId || target.has(m.id)) continue;
    const to = byName.get(m.name.trim().toLowerCase());
    if (to != null) target.set(m.id, to);
  }
  for (const e of ck.entries) {
    const to = target.get(e.metric_definition_id);
    if (to == null || e.value == null || !keys.has(e.period)) continue;
    const key = `${to}:${e.period}`;
    if (e.metric_definition_id !== to && key in values) continue;
    values[key] = e.value;
  }
  // The legacy Weight field's weigh-ins show in the Weight column too (23 Oct, Alex), in its unit, the latest of a
  // week or month; a metric's own reading wins.
  const weightCol = defs.find((m) => WEIGHT_NAME.test(m.name.trim()));
  const weightFields = new Map(data.measurement_fields.filter((f) => f.client_id === clientId && WEIGHT_NAME.test(f.name.trim())).map((f) => [f.id, f] as const));
  if (weightCol && weightFields.size > 0) {
    const periodOf = (day: string) => (cadence === "weekly" ? weekStart(day) : cadence === "monthly" ? monthStart(day) : day);
    const own = new Set(Object.keys(values));
    const dayOf = new Map<string, string>();
    for (const v of data.measurement_values) {
      const f = weightFields.get(v.field_id);
      if (!f || v.value == null) continue;
      const day = String(v.date).slice(0, 10);
      const key = `${weightCol.id}:${periodOf(day)}`;
      if (!keys.has(periodOf(day)) || own.has(key) || (dayOf.get(key) ?? "") > day) continue;
      dayOf.set(key, day);
      values[key] = weightInUnit(v.value, f.unit, weightCol.unit);
    }
  }

  const notes: Record<string, string> = {};
  for (const n of ck.notes) {
    if (n.client_id !== clientId || n.kind !== cadence || !keys.has(n.period)) continue;
    if (n.text.trim()) notes[n.period] = n.text.trim();
  }

  return { metrics, periods, values, notes };
}

/** The ISO week number of the Monday given. */
function isoWeekNumber(monday: string): number {
  const d = new Date(`${monday}T00:00:00`);
  d.setDate(d.getDate() + 3);
  const firstThursday = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getDay() + 6) % 7)) / 7);
}

/** Which way a metric is meant to move. */
export function setMetricDirection(id: number, direction: "up" | "down" | "none") {
  const m = getData().metric_definitions.find((x) => x.id === id);
  if (!m) return;
  m.good_direction = direction;
  persist();
}

/** When in the day a metric is asked for. */
export function setMetricAskAt(id: number, askAt: MetricAskAt) {
  const m = getData().metric_definitions.find((x) => x.id === id);
  if (!m) return;
  m.ask_at = askAt;
  persist();
}

/** The coach's pick of what sums a metric up on the check-ins table (21 Oct): its change or its average. */
export function setMetricSummary(id: number, summary: "change" | "average") {
  const m = getData().metric_definitions.find((x) => x.id === id);
  if (!m) return;
  m.summary = summary;
  persist();
}

export function getFoodDiary(food: FoodRows, clientId: number, date: string, chat: ChatThread): FoodDiaryView {
  // Every day of the client (Recent reads them all), and the pictures' thumbs by file.
  food.need("getFoodDiary", clientId, "all");
  const today = localDateStr();
  const entries = listFoodEntries(food, clientId, date);
  const sum = (k: "kcal" | "protein" | "carbs" | "fat") => r1(entries.reduce((s, e) => s + e[k], 0));
  const meals = listFoodMeals(food, clientId, date);
  const labelOf = new Map<string, string>([...FOOD_MEALS.map((m) => [m.id, m.label] as [string, string]), ...food.meals.filter((m) => m.client_id === clientId).map((m) => [`m:${m.id}`, m.name] as [string, string])]);
  // The same foods in the same amounts as a saved meal: it is that meal.
  const savedKeys = food.savedMeals
    .filter((s) => s.client_id === clientId)
    .map((s) => ({ name: s.name, key: foodsKey(s.items) }));
  const savedMeals = food.savedMeals.filter((s) => s.client_id === clientId);
  // The other days' meals, newest first, so a day can be built from one before it.
  const since = new Date(`${today}T00:00:00`);
  since.setDate(since.getDate() - 14);
  const sinceStr = localDateStr(since);
  const month = new Date(`${today}T00:00:00`);
  month.setDate(month.getDate() - 31);
  const monthAgo = localDateStr(month);
  const previousMap = new Map<string, FoodDiaryView["previous"][number]>();
  for (const e of food.entries.filter((x) => x.client_id === clientId && x.date !== date && x.date >= sinceStr && x.date <= today)) {
    const key = `${e.date}|${e.meal}`;
    const row = previousMap.get(key) ?? { date: e.date, dateLabel: dayLabelFor(e.date, today), meal: e.meal, mealLabel: labelOf.get(e.meal) ?? "Meal", kcal: 0, names: [] };
    row.kcal += e.kcal;
    if (!row.names.includes(e.name)) row.names.push(e.name);
    previousMap.set(key, row);
  }
  const photos = mealPhotosOn(food, clientId, date);
  const comments = mealCommentsOn(chat, clientId, date);
  const order = new Map(meals.map((m, i) => [m.id, i]));
  const previous = [...previousMap.values()]
    .map((p) => ({ ...p, kcal: Math.round(p.kcal) }))
    .sort((a, b) => b.date.localeCompare(a.date) || (order.get(a.meal) ?? 99) - (order.get(b.meal) ?? 99));
  return {
    date,
    dateLabel: dayLabelFor(date, today),
    target: foodDiaryTargetOn(food, clientId, date),
    targets: foodDiaryTargetsFor(clientId),
    dayType: foodDayType(food, clientId, date),
    loggedKcal: getCalorieLog(food, clientId, date)?.kcal ?? null,
    // The phone's figure (17 Nov; lib/healthSync.ts): read-only in the diary, "From Apple Health".
    loggedFromPhone: getCalorieLog(food, clientId, date)?.source === "health",
    eaten: { kcal: sum("kcal"), protein: sum("protein"), carbs: sum("carbs"), fat: sum("fat") },
    meals: meals.map((m) => {
      const rows = entries.filter((e) => e.meal === m.id);
      const tot = (k: "kcal" | "protein" | "carbs" | "fat") => r1(rows.reduce((s, e) => s + e[k], 0));
      const key = foodsKey(rows);
      const linked = savedMealOfRows(rows, savedMeals);
      const savedAs = linked?.name ?? (rows.length ? savedKeys.find((s) => s.key === key)?.name ?? null : null);
      const photo = photos.get(m.id) ?? null;
      return { ...m, kcal: Math.round(tot("kcal")), protein: tot("protein"), carbs: tot("carbs"), fat: tot("fat"), entries: rows, savedAs, savedMealId: linked?.id ?? null, savedDiffers: !!linked && slotAddsToSavedMeal(rows, linked), photo, picture: linked?.picture ?? photo, thumb: (linked?.picture ? linked.picture_thumb : null) ?? food.photos.find((p) => p.file_path === (linked?.picture ?? photo))?.thumb ?? null, comments: comments.get(m.id) ?? [] };
    }),
    recent: recentFoods(food, clientId),
    saved: listSavedMeals(food, clientId),
    savedDays: listSavedDays(food, clientId),
    ...(() => {
      if (entries.length === 0) return { savedDayAs: null, savedDayId: null };
      // Meals by name, since a copied custom meal gets a new id on its day.
      const nameOf = (meal: string) => labelOf.get(meal)?.toLowerCase() ?? meal;
      const key = entries.map((e) => `${nameOf(e.meal)}@${e.food_id}@${e.grams}`).sort().join("|");
      const hit = food.savedDays
        .filter((d) => d.client_id === clientId)
        .find((d) => d.items.map((i) => `${d.cards?.find((c) => c.key === i.meal)?.name.toLowerCase() ?? nameOf(i.meal)}@${i.food_id}@${i.grams}`).sort().join("|") === key);
      return { savedDayAs: hit?.name ?? null, savedDayId: hit?.id ?? null };
    })(),
    previous,
    loggedDays: [...new Set(food.entries.filter((e) => e.client_id === clientId && e.date >= monthAgo && e.date <= today).map((e) => e.date))],
  };
}

// ---- A coach's settings (Settings in the redesign's rail) --------------------
// Who bills and how: kept on the coach's own user row (its extra jsonb), so
// every coach has a place for them without a profile. Each save replaces one
// section whole; empty strings are dropped.

export function getCoachSettings(coachId: number): CoachSettings {
  const user = getData().users.find((u) => u.id === coachId && u.role === "coach");
  return user?.coach_settings ?? {};
}

const clipText = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const dropEmpty = <T extends Record<string, unknown>>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== "" && v != null && !(typeof v === "number" && !Number.isFinite(v)))) as T;

function setSettings(coachId: number, patch: Partial<CoachSettings>) {
  const user = getData().users.find((u) => u.id === coachId && u.role === "coach");
  if (!user) return;
  user.coach_settings = { ...(user.coach_settings ?? {}), ...patch };
  persist();
}

/** Settings, Notifications (27 Oct): what reaches the coach's phone, and quiet hours. */
export function saveCoachNotify(coachId: number, n: CoachNotify) {
  const hhmm = (v: unknown, fallback: string) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v ?? "")) ? String(v) : fallback);
  setSettings(coachId, { notify: { chat: n.chat !== false, video: n.video !== false, quiet: !!n.quiet, quietFrom: hhmm(n.quietFrom, "22:00"), quietTo: hhmm(n.quietTo, "07:00") } });
}

/** Settings, Preferences (27 Oct): weights by default, and the coach's time zone (new meetings start in it). */
export function saveCoachPreferences(coachId: number, p: { units?: string; timezone?: string }) {
  const zone = String(p.timezone ?? "").trim();
  let valid = false;
  try {
    valid = !!zone && !!new Intl.DateTimeFormat("en-GB", { timeZone: zone });
  } catch {
    valid = false;
  }
  setSettings(coachId, { units: p.units === "lbs" ? "lbs" : "kg", ...(valid ? { timezone: zone } : {}) });
}

export function saveCoachBusiness(coachId: number, b: CoachBusiness) {
  setSettings(coachId, {
    business: dropEmpty({
      business_name: clipText(b.business_name, 80),
      legal_name: clipText(b.legal_name, 80),
      company_number: clipText(b.company_number, 30),
      vat_number: clipText(b.vat_number, 30),
      address: clipText(b.address, 120),
      postcode: clipText(b.postcode, 16),
      city: clipText(b.city, 60),
      region: clipText(b.region, 60),
      country_code: countryOf(clipText(b.country_code, 2).toUpperCase()).code,
      // Named from the list; typed only for a country not on it.
      country: countryOf(clipText(b.country_code, 2).toUpperCase()).code ? countryOf(clipText(b.country_code, 2).toUpperCase()).name : clipText(b.country, 60),
      billing_email: clipText(b.billing_email, 120).toLowerCase(),
      phone: clipText(b.phone, 30),
      website: clipText(b.website, 120),
    }),
  });
}

export function saveCoachInvoicing(coachId: number, i: CoachInvoicing) {
  const num = (v: unknown, lo: number, hi: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : undefined;
  };
  setSettings(coachId, {
    invoicing: dropEmpty({
      currency: /^[A-Z]{3}$/.test(String(i.currency ?? "").toUpperCase()) ? String(i.currency).toUpperCase() : undefined,
      vat_rate: num(i.vat_rate, 0, 50),
      prices_include_vat: i.prices_include_vat == null ? undefined : !!i.prices_include_vat,
      payment_terms_days: num(i.payment_terms_days, 0, 120),
      number_prefix: clipText(i.number_prefix, 12),
      next_number: (() => {
        const n = num(i.next_number, 1, 999999);
        return n == null ? undefined : Math.round(n);
      })(),
      iban: clipText(i.iban, 40).replace(/\s+/g, "").toUpperCase(),
      bic: clipText(i.bic, 11).replace(/\s+/g, "").toUpperCase(),
      sort_code: clipText(i.sort_code, 12),
      routing_number: clipText(i.routing_number, 12).replace(/\s+/g, ""),
      bsb: clipText(i.bsb, 9),
      account_number: clipText(i.account_number, 34),
      bank_details: clipText(i.bank_details, 400),
      account_holder: clipText(i.account_holder, 80),
      tax_note: clipText(i.tax_note, 200),
      footer: clipText(i.footer, 400),
      // The saved templates are not on the Settings form: kept as they are (21 Oct).
      templates: getData().users.find((u) => u.id === coachId)?.coach_settings?.invoicing?.templates,
    }),
  });
}

// ---- Invoices from the coach's settings ---------------------------------------
// A new invoice is numbered from Invoicing (prefix + next number, which then
// moves on), priced with its VAT rate and whether typed prices include VAT,
// and due after its payment terms. Who it is from (Business details and the
// bank) and who it is for are read live while it is "Not sent" ("unpaid"),
// and frozen onto it the moment it is sent or paid, so a later change in
// Settings never rewrites an invoice the client already has.

const cents = (n: number) => Math.round(n * 100) / 100;

export function invoiceTotals(lines: InvoiceLine[], vatRate: number, pricesIncludeVat: boolean) {
  const sum = cents(lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unit_price) || 0), 0));
  const r = Math.max(0, Number(vatRate) || 0) / 100;
  if (pricesIncludeVat) {
    const subtotal = cents(sum / (1 + r));
    return { subtotal, vat: cents(sum - subtotal), total: sum };
  }
  const vat = cents(sum * r);
  return { subtotal: sum, vat, total: cents(sum + vat) };
}

function coachParty(coachId: number): InvoiceParty {
  const s = getCoachSettings(coachId);
  const i = s.invoicing ?? {};
  return { ...(s.business ?? {}), iban: i.iban, bic: i.bic, sort_code: i.sort_code, routing_number: i.routing_number, bsb: i.bsb, account_number: i.account_number, bank_details: i.bank_details, account_holder: i.account_holder, tax_note: i.tax_note, footer: i.footer };
}

/** Who it is billed to: the name, the email and the address in its parts (23 Oct), empty parts left off. */
function clientParty(clientId: number): InvoiceRecipient {
  const client = getData().clients.find((c) => c.id === clientId);
  const p = getClientProfile(clientId);
  const part = (v: string | null | undefined) => v || undefined;
  return {
    name: client?.name ?? "Client",
    email: part(p.email),
    address: part(p.address),
    postcode: part(p.postcode),
    city: part(p.city),
    region: part(p.region),
    country_code: part(p.country_code),
    country: part(p.country),
  };
}

const addDaysIso = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return localDateStr(d);
};
const formatNumber = (prefix: string, n: number, issueDate: string) => `${prefix.replaceAll("{year}", issueDate.slice(0, 4))}${String(n).padStart(4, "0")}`;

/** `pays` (26 Nov, Alex): how the client pays it, link unless bank. `repeatId`: the series making it. `by`: who made
    it, for its history ("auto" for a series). */
export type NewInvoice = { issueDate: string; lines: InvoiceLine[]; note?: string; sent?: boolean; pays?: InvoicePays; repeatId?: string; by?: "coach" | "auto" };

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "{month}" and "{year}" in a line or note, as of the day it is issued: "Coaching, {month}" → "Coaching, November". */
export function fillInvoiceText(text: string, issueIso: string): string {
  const d = new Date(`${issueIso}T12:00:00`);
  return text.replace(/\{month\}/gi, MONTH_NAMES[d.getMonth()]).replace(/\{year\}/gi, String(d.getFullYear()));
}

export function createInvoice(coachId: number, clientId: number, v: NewInvoice): number | null {
  const issue = /^\d{4}-\d{2}-\d{2}$/.test(String(v.issueDate)) ? String(v.issueDate) : localDateStr();
  const lines = (v.lines ?? [])
    .map((l) => ({ description: fillInvoiceText(String(l.description ?? "").trim(), issue).slice(0, 200), quantity: cents(Number(l.quantity) || 0), unit_price: cents(Number(l.unit_price) || 0) }))
    .filter((l) => l.description && l.quantity > 0);
  if (lines.length === 0) return null;
  const data = getData();
  const user = data.users.find((u) => u.id === coachId && u.role === "coach");
  if (!user) return null;
  const inv = user.coach_settings?.invoicing ?? {};
  const eff = invoicingFor(user.coach_settings?.business ?? {}, inv);
  const rate = eff.rate;
  const incl = eff.pricesIncludeVat;
  const next = Math.max(1, Math.round(inv.next_number ?? 1));
  const t = invoiceTotals(lines, rate, incl);
  const now = new Date().toISOString().replace("T", " ").slice(0, 19);
  const id = allocId("invoices");
  const sent = !!v.sent;
  data.invoices.push({
    id,
    client_id: clientId,
    coach_id: coachId,
    description: lines[0].description + (lines.length > 1 ? ` + ${lines.length - 1} more` : ""),
    amount: t.total,
    status: sent ? "sent" : "unpaid",
    created_at: now,
    updated_at: now,
    number: formatNumber(inv.number_prefix ?? "", next, issue),
    issue_date: issue,
    due_date: addDaysIso(issue, eff.termsDays),
    currency: eff.currency,
    tax_label: eff.taxLabel,
    lines,
    vat_rate: rate,
    prices_include_vat: incl,
    subtotal: t.subtotal,
    vat: t.vat,
    note: fillInvoiceText(String(v.note ?? "").trim(), issue).slice(0, 600) || undefined,
    ...(sent ? { from: coachParty(coachId), to: clientParty(clientId) } : {}),
    // How it is paid and which series made it (26 Nov, Alex); link is the default and left off.
    ...(v.pays === "bank" ? { pays: "bank" as const } : {}),
    ...(v.repeatId ? { repeat_id: String(v.repeatId) } : {}),
  });
  // Its history starts here (26 Nov, Alex: lib/invoiceEvents.ts): made, and sent when it goes out at once.
  const by = v.by === "auto" ? ("auto" as const) : ("coach" as const);
  addInvoiceEvent(id, { kind: "made", by }, { persist: false });
  if (sent) addInvoiceEvent(id, { kind: "sent", by }, { persist: false });
  user.coach_settings = { ...(user.coach_settings ?? {}), invoicing: { ...inv, next_number: next + 1 } };
  persist();
  return id;
}

// ---- Invoice templates (21 Oct, Alex): the coach's saved invoices, picked to start a new one.

const cleanLines = (lines: InvoiceLine[]) =>
  (Array.isArray(lines) ? lines : [])
    .map((l) => ({ description: String(l?.description ?? "").trim().slice(0, 200), quantity: cents(Number(l?.quantity) || 0), unit_price: cents(Number(l?.unit_price) || 0) }))
    .filter((l) => l.description && l.quantity > 0)
    .slice(0, 30);
const newKey = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);

export function listInvoiceTemplates(coachId: number): InvoiceTemplate[] {
  const user = getData().users.find((u) => u.id === coachId && u.role === "coach");
  return [...(user?.coach_settings?.invoicing?.templates ?? [])].sort((a, b) => a.name.localeCompare(b.name));
}

/** Saves the lines under a name; the same name (any case) is replaced, so saving again updates it. Returns its id. */
export function saveInvoiceTemplate(coachId: number, v: { name: string; lines: InvoiceLine[]; note?: string }): string | null {
  const name = String(v.name ?? "").trim().slice(0, 60);
  const lines = cleanLines(v.lines);
  if (!name || lines.length === 0) return null;
  const user = getData().users.find((u) => u.id === coachId && u.role === "coach");
  if (!user) return null;
  const inv = user.coach_settings?.invoicing ?? {};
  const list = [...(inv.templates ?? [])];
  const same = list.findIndex((t) => t.name.toLowerCase() === name.toLowerCase());
  // Fifty at most: a new one past that is refused, never one dropped quietly.
  if (same < 0 && list.length >= 50) return null;
  const id = same >= 0 ? list[same].id : newKey();
  const note = String(v.note ?? "").trim().slice(0, 600) || undefined;
  const t: InvoiceTemplate = { id, name, lines, ...(note ? { note } : {}) };
  if (same >= 0) list[same] = t;
  else list.push(t);
  user.coach_settings = { ...(user.coach_settings ?? {}), invoicing: { ...inv, templates: list } };
  persist();
  return id;
}

export function deleteInvoiceTemplate(coachId: number, id: string) {
  const user = getData().users.find((u) => u.id === coachId && u.role === "coach");
  const inv = user?.coach_settings?.invoicing;
  if (!user || !inv?.templates?.some((t) => t.id === id)) return;
  user.coach_settings = { ...(user.coach_settings ?? {}), invoicing: { ...inv, templates: inv.templates.filter((t) => t.id !== id) } };
  persist();
}

// ---- Recurring invoices (21 Oct, Alex): a series per client that makes the same invoice every week, two weeks or
// month. The first is made by hand (New invoice, Repeat); the rest by runRecurringInvoices, on the day each is due.

/** The day after `iso` a series comes back: a week or two on, or the same day next month (kept to the month's end). */
export function nextInvoiceDate(iso: string, every: InvoiceEvery, anchorDay: number): string {
  if (every === "week") return addDaysIso(iso, 7);
  if (every === "2weeks") return addDaysIso(iso, 14);
  const d = new Date(`${iso}T12:00:00`);
  const y = d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear();
  const m = (d.getMonth() + 1) % 12;
  const last = new Date(y, m + 1, 0).getDate();
  return localDateStr(new Date(y, m, Math.min(anchorDay, last), 12));
}

/** Starts a series whose first invoice was issued on `issueDate`: the next one is a period on. */
export function addInvoiceRepeat(clientId: number, v: { every: InvoiceEvery; issueDate: string; lines: InvoiceLine[]; note?: string; send: boolean; template?: string; firstInvoiceId?: number; planId?: string; pays?: InvoicePays; auto?: boolean }): string | null {
  const client = getData().clients.find((c) => c.id === clientId);
  const lines = cleanLines(v.lines);
  if (!client || lines.length === 0 || !["week", "2weeks", "month"].includes(v.every) || !/^\d{4}-\d{2}-\d{2}$/.test(v.issueDate)) return null;
  const anchor = Number(v.issueDate.slice(8, 10));
  // A first invoice dated in the past never back-fills: the series starts at its next day still to come (as Resume).
  const today = localDateStr();
  let next = nextInvoiceDate(v.issueDate, v.every, anchor);
  while (next <= today) next = nextInvoiceDate(next, v.every, anchor);
  const id = newKey();
  const note = String(v.note ?? "").trim().slice(0, 600) || undefined;
  const template = String(v.template ?? "").trim().slice(0, 60) || undefined;
  // How it is paid (26 Nov, Alex): bank or link; Charge automatically only on a link.
  const pays = v.pays === "bank" ? ("bank" as const) : undefined;
  const r: InvoiceRepeat = { id, every: v.every, next, anchor_day: anchor, lines, send: !!v.send, created_at: new Date().toISOString(), started: v.issueDate, ...(note ? { note } : {}), ...(template ? { template } : {}), ...(v.firstInvoiceId != null ? { last_invoice_id: v.firstInvoiceId } : {}), ...(v.planId ? { plan_id: v.planId } : {}), ...(pays ? { pays } : {}), ...(!pays && v.auto ? { auto: true } : {}) };
  client.invoice_repeats = [...(client.invoice_repeats ?? []), r];
  // The first invoice is the series' own.
  const first = v.firstInvoiceId != null ? getData().invoices.find((i) => i.id === v.firstInvoiceId && i.client_id === clientId) : undefined;
  if (first) first.repeat_id = id;
  persist();
  return id;
}

/**
 * A running series changed from its next invoice on (26 Nov, Alex: Edit lines, "the running series' lines and rhythm,
 * changing every invoice from the next one on"): its lines, how often, how it is paid and Charge automatically. Invoices
 * already made never change. A new rhythm keeps the next day; a monthly one then keeps to that day of the month. On the
 * plan's series, the plan's line at a price other than the plan's is the client's own price (coaching_plan_price), at
 * the plan's price none, so the Billing card and Settings › Plans say it. Answers whether it changed.
 */
export function updateInvoiceRepeat(clientId: number, repeatId: string, v: { lines?: InvoiceLine[]; every?: InvoiceEvery; pays?: InvoicePays; auto?: boolean; next?: string }): boolean {
  const data = getData();
  const client = data.clients.find((c) => c.id === clientId);
  const r = client?.invoice_repeats?.find((x) => x.id === repeatId);
  if (!client || !r) return false;
  // The next invoice's day moved on the Billing card (29 Nov, Alex: the card's boxes set the billing, A of
  // docs/boards/billing-card-mockup.html): today or later, and a monthly series keeps that day of the month after.
  if (v.next !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.next) || Number.isNaN(Date.parse(`${v.next}T12:00:00`)) || v.next < localDateStr()) return false;
    // Never on or before the day its last invoice went out (29 Nov, review): that period is billed already, and a day
    // that has come would bill (and charge) it again at once.
    const lastIssued = r.last_invoice_id != null ? data.invoices.find((i) => i.id === r.last_invoice_id)?.issue_date : undefined;
    if (lastIssued && v.next <= lastIssued) return false;
    // An own price said to start on the old next day starts on the new one.
    const profile = data.client_profiles.find((p) => p.client_id === clientId);
    if (r.plan_id && profile?.coaching_plan_price_since === r.next) profile.coaching_plan_price_since = v.next;
    r.next = v.next;
    if (r.every === "month") r.anchor_day = Number(v.next.slice(8, 10)) || r.anchor_day;
  }
  if (v.lines !== undefined) {
    const lines = cleanLines(v.lines);
    if (lines.length === 0) return false;
    r.lines = lines;
  }
  if (v.every !== undefined) {
    if (!["week", "2weeks", "month"].includes(v.every)) return false;
    if (v.every !== r.every) {
      r.every = v.every;
      if (v.every === "month") r.anchor_day = Number(r.next.slice(8, 10)) || r.anchor_day;
    }
  }
  if (v.pays !== undefined) {
    if (v.pays === "bank") {
      r.pays = "bank";
      delete r.auto;
    } else delete r.pays;
  }
  if (v.auto !== undefined) {
    if (v.auto && r.pays !== "bank") r.auto = true;
    else delete r.auto;
  }
  // The plan's own line on the plan's series: its price, the client's own where it isn't the plan's (26 Nov, Alex).
  if (v.lines !== undefined && r.plan_id) {
    const profile = data.client_profiles.find((p) => p.client_id === clientId);
    const plan = client.coach_id != null ? data.users.find((u) => u.id === client.coach_id)?.coach_settings?.plans?.find((p) => p.id === r.plan_id) : undefined;
    if (profile && plan && profile.coaching_plan_id === plan.id) {
      const line = r.lines[planLineIndexOf(r.lines, plan.name)];
      if (line && plan.price != null && line.unit_price !== plan.price) {
        if (profile.coaching_plan_price !== line.unit_price) {
          profile.coaching_plan_price = line.unit_price;
          profile.coaching_plan_price_since = r.next;
        }
      } else if (line) {
        delete profile.coaching_plan_price;
        delete profile.coaching_plan_price_since;
      }
    }
  }
  persist();
  return true;
}

/** Which of a series' lines is its plan's (26 Nov, Alex): the one named for the plan ("Online coaching" or "Online
 *  coaching, {month}" and what it was filled to), else the first. */
export function planLineIndexOf(lines: InvoiceLine[], planName: string): number {
  const name = planName.trim().toLowerCase();
  const i = lines.findIndex((l) => {
    const d = l.description.trim().toLowerCase();
    return d === name || d.startsWith(`${name},`);
  });
  return i >= 0 ? i : 0;
}

/** Paused, a series makes nothing; resumed, it picks up at its next day still to come (missed ones are not made late). */
export function setInvoiceRepeatPaused(clientId: number, id: string, paused: boolean) {
  const r = getData().clients.find((c) => c.id === clientId)?.invoice_repeats?.find((x) => x.id === id);
  if (!r) return;
  r.paused = paused;
  if (!paused) {
    const today = localDateStr();
    while (r.next < today) r.next = nextInvoiceDate(r.next, r.every, r.anchor_day);
  }
  persist();
}

/** Stops a series for good. The invoices it made stay. */
export function stopInvoiceRepeat(clientId: number, id: string) {
  const client = getData().clients.find((c) => c.id === clientId);
  if (!client?.invoice_repeats?.some((x) => x.id === id)) return;
  client.invoice_repeats = client.invoice_repeats.filter((x) => x.id !== id);
  persist();
}

/**
 * Makes every recurring invoice that is due (its next day today or before), one per series per run, so a server that
 * was down catches up a period at a time. A series that sends tells the client as a sent invoice does (a buzz when
 * `push`). Returns how many were made.
 */
export function runRecurringInvoices(today: string = localDateStr(), push = false, onlyClient?: number): number {
  const data = getData();
  let made = 0;
  let changed = false;
  for (const c of data.clients) {
    if (!c.invoice_repeats?.length || c.coach_id == null || (onlyClient != null && c.id !== onlyClient)) continue;
    for (const r of c.invoice_repeats) {
      if (r.paused || r.next > today) continue;
      const issued = r.next;
      r.next = nextInvoiceDate(issued, r.every, r.anchor_day);
      changed = true;
      // Paid as the series says, and its own (26 Nov, Alex): Charge automatically reads repeat_id (lib/invoiceCheckouts.ts).
      const id = createInvoice(c.coach_id, c.id, { issueDate: issued, lines: r.lines, note: r.note, sent: r.send, pays: r.pays, repeatId: r.id, by: "auto" });
      if (id == null) continue;
      r.last_invoice_id = id;
      made++;
      if (r.send) {
        const number = data.invoices.find((i) => i.id === id)?.number ?? "an invoice";
        logCoachActivity(c.id, `Sent you invoice ${number}`, { kind: "general", actionTab: "invoices", actionLabel: "See your invoices", actionRef: id, dedupeKey: `invoice-sent:${id}:${localDateStr()}`, push });
      }
    }
  }
  if (changed) persist();
  return made;
}

/** A client's series as the Invoices tab shows them: what for, how often, the next day, and the total each one comes to. */
export function invoiceRepeatViews(clientId: number) {
  const data = getData();
  const client = data.clients.find((c) => c.id === clientId);
  const coach = client?.coach_id != null ? data.users.find((u) => u.id === client.coach_id) : undefined;
  const eff = invoicingFor(coach?.coach_settings?.business ?? {}, coach?.coach_settings?.invoicing ?? {});
  const plans = coach?.coach_settings?.plans ?? [];
  return (client?.invoice_repeats ?? []).map((r) => ({
    id: r.id,
    every: r.every,
    next: r.next,
    lines: r.lines,
    note: r.note ?? "",
    send: r.send,
    paused: !!r.paused,
    template: r.template ?? null,
    /** The coaching plan it bills (28 Oct), by name. */
    plan: (r.plan_id && plans.find((p) => p.id === r.plan_id)?.name) || null,
    total: invoiceTotals(r.lines, eff.rate, eff.pricesIncludeVat).total,
    currency: eff.currency,
    // 26 Nov, Alex: how it is paid, Charge automatically, the plan's id, the day a month keeps to, since when.
    pays: r.pays === "bank" ? ("bank" as const) : ("link" as const),
    auto: r.pays !== "bank" && !!r.auto,
    planId: r.plan_id ?? null,
    anchorDay: r.anchor_day,
    started: r.started ?? r.created_at.slice(0, 10),
  }));
}

/** A status change; leaving "Not sent" freezes who it is from and for. Its history says so (26 Nov, Alex): sent when it
    leaves Not sent, marked paid by hand (how: `method`, bank unless said) or marked not paid, by the coach, unless
    `events` is false (Stripe's paid writes its own). */
export function setInvoiceStatusFrozen(invoiceId: number, status: Invoice["status"], opts: { method?: InvoicePayMethod; events?: boolean } = {}) {
  const inv = getData().invoices.find((i) => i.id === invoiceId);
  if (!inv) return;
  if (opts.events !== false && status !== inv.status) {
    if (inv.status === "unpaid" && status !== "unpaid") addInvoiceEvent(invoiceId, { kind: "sent", by: "coach" }, { persist: false });
    if (status === "paid") addInvoiceEvent(invoiceId, { kind: "marked_paid", via: opts.method ?? "bank", by: "coach" }, { persist: false });
    else if (inv.status === "paid") addInvoiceEvent(invoiceId, { kind: "marked_unpaid", by: "coach" }, { persist: false });
  }
  if (status !== "unpaid" && inv.number && !inv.from) {
    const coachId = inv.coach_id ?? coachIdOfClient(inv.client_id);
    if (coachId != null) inv.from = coachParty(coachId);
    inv.to = clientParty(inv.client_id);
  }
  // Paid: when, and (unless Stripe says so right after) by the coach's hand.
  if (status === "paid" && inv.status !== "paid") {
    inv.paid_at = new Date().toISOString();
    inv.paid_via = "manual";
    inv.paid_method = opts.method ?? "bank";
  } else if (status !== "paid") {
    delete inv.paid_at;
    delete inv.paid_via;
    delete inv.paid_method;
  }
  inv.status = status;
  inv.updated_at = new Date().toISOString().replace("T", " ").slice(0, 19);
  persist();
}

/** Only an invoice not sent yet can go; the newest gives its number back. */
export function deleteUnsentInvoice(invoiceId: number): boolean {
  const data = getData();
  const inv = data.invoices.find((i) => i.id === invoiceId);
  // Once it has reached the client (its details frozen), it is their record: never removed, even if set back to Not sent.
  if (!inv || inv.status !== "unpaid" || inv.from) return false;
  data.invoices = data.invoices.filter((i) => i !== inv);
  const coachId = inv.coach_id ?? coachIdOfClient(inv.client_id);
  const user = data.users.find((u) => u.id === coachId);
  const s = user?.coach_settings?.invoicing;
  if (user && s && inv.number && inv.issue_date && s.next_number && formatNumber(s.number_prefix ?? "", s.next_number - 1, inv.issue_date) === inv.number) {
    user.coach_settings = { ...user.coach_settings, invoicing: { ...s, next_number: s.next_number - 1 } };
  }
  persist();
  return true;
}

/** One invoice as it prints: its parties resolved (live while not sent), older ones filled in from what they have. */
export function getInvoiceView(invoiceId: number) {
  const inv = getData().invoices.find((i) => i.id === invoiceId);
  if (!inv) return null;
  const coachId = inv.coach_id ?? coachIdOfClient(inv.client_id);
  const lines = inv.lines?.length ? inv.lines : [{ description: inv.description, quantity: 1, unit_price: inv.amount }];
  const rate = inv.vat_rate ?? 0;
  const incl = inv.prices_include_vat ?? true;
  const totals = inv.subtotal != null && inv.vat != null ? { subtotal: inv.subtotal, vat: inv.vat, total: inv.amount } : invoiceTotals(lines, rate, incl);
  return {
    id: inv.id,
    clientId: inv.client_id,
    coachId,
    number: inv.number ?? `#${inv.id}`,
    issueDate: inv.issue_date ?? inv.created_at.slice(0, 10),
    dueDate: inv.due_date ?? null,
    currency: inv.currency ?? "EUR",
    taxLabel: inv.tax_label ?? "VAT",
    status: inv.status,
    paidAt: inv.paid_at ?? null,
    paidVia: inv.paid_via ?? null,
    // 26 Nov, Alex: how it was paid, refunded, how it is paid (link unless bank), the series that made it.
    paidMethod: inv.paid_method ?? (inv.status === "paid" && inv.paid_via === "manual" ? ("bank" as const) : null),
    refundedAt: inv.refunded_at ?? null,
    pays: inv.pays === "bank" ? ("bank" as const) : ("link" as const),
    repeatId: inv.repeat_id ?? null,
    lines,
    vatRate: rate,
    pricesIncludeVat: incl,
    ...totals,
    note: inv.note ?? "",
    from: inv.from ?? (coachId != null ? coachParty(coachId) : {}),
    to: inv.to ?? (inv.client_name ? { name: inv.client_name } : clientParty(inv.client_id)),
    frozen: !!inv.from,
  };
}
export type InvoiceView = NonNullable<ReturnType<typeof getInvoiceView>>;

/** The client's own invoices, newest first: only the ones the coach has sent (never "Not sent"). */
export function listClientInvoices(clientId: number): InvoiceView[] {
  return listInvoices(clientId)
    .filter((i) => i.status !== "unpaid")
    .map((i) => getInvoiceView(i.id))
    .filter((v): v is InvoiceView => !!v)
    .sort((a, b) => (a.issueDate === b.issueDate ? b.id - a.id : a.issueDate < b.issueDate ? 1 : -1));
}

// ---- Online payments (lib/stripe.ts): the coach's Stripe account ------------

export function getCoachPayments(coachId: number): CoachPayments {
  return getCoachSettings(coachId).payments ?? {};
}

/** Changes or (null) forgets the coach's Stripe connection. */
export function setCoachPayments(coachId: number, patch: CoachPayments | null) {
  const user = getData().users.find((u) => u.id === coachId && u.role === "coach");
  if (!user) return;
  const settings = { ...(user.coach_settings ?? {}) };
  if (patch == null) delete settings.payments;
  else settings.payments = { ...(settings.payments ?? {}), ...patch, stripe_checked_at: new Date().toISOString() };
  user.coach_settings = settings;
  persist();
}

export function coachIdForStripeAccount(account: string): number | null {
  return getData().users.find((u) => u.role === "coach" && u.coach_settings?.payments?.stripe_account_id === account)?.id ?? null;
}

/** Stripe says the checkout went through: paid, if it is this coach's account and this invoice. Answers the invoice when it changed. */
/** `opts` (26 Nov, Alex): the paid event's detail ("Visa •••• 4242"), who paid (the client, or "auto" for an automatic
 *  charge), and the PaymentIntent it came through (what a refund is made on). `sessionId` is the checkout (cs_…) or,
 *  for an automatic charge, the PaymentIntent (pi_…). */
export function markInvoicePaidOnline(invoiceId: number, sessionId: string, account: string | undefined, method?: InvoicePayMethod, opts: { detail?: string; by?: "client" | "auto"; intent?: string } = {}) {
  const inv = getData().invoices.find((i) => i.id === invoiceId);
  if (!inv) return null;
  const coachId = inv.coach_id ?? coachIdOfClient(inv.client_id);
  if (coachId == null || !account || getCoachPayments(coachId).stripe_account_id !== account) return null;
  if (inv.status === "paid") {
    // Money for an invoice already paid (26 Nov, Alex: never silent): kept in its history once a checkout, for the
    // coach to see and refund. Telling the coach is the payments code's (lib/payments.ts). The payment that paid it,
    // seen again by its PaymentIntent, is not a second one.
    const same = inv.stripe_session_id === sessionId || (!!inv.stripe_payment_intent && (inv.stripe_payment_intent === sessionId || inv.stripe_payment_intent === opts.intent));
    if (!same && !(inv.events ?? []).some((e) => e.kind === "paid_twice" && e.detail === sessionId)) {
      addInvoiceEvent(invoiceId, { kind: "paid_twice", detail: sessionId, by: "auto", ...(method ? { via: method } : {}) });
    }
    return null;
  }
  setInvoiceStatusFrozen(invoiceId, "paid", { events: false });
  inv.paid_via = "stripe";
  if (method) inv.paid_method = method;
  else delete inv.paid_method;
  inv.stripe_session_id = sessionId;
  if (opts.intent) inv.stripe_payment_intent = opts.intent;
  else if (sessionId.startsWith("pi_")) inv.stripe_payment_intent = sessionId;
  // Paid: no retry of a failed charge is due any more.
  delete inv.charge_next_at;
  addInvoiceEvent(invoiceId, { kind: "paid", by: opts.by ?? "client", ...(method ? { via: method } : {}), ...(opts.detail ? { detail: opts.detail } : {}) }, { persist: false });
  persist();
  return inv;
}

/**
 * A coach who signed up themselves, once the owner lets them in: the name
 * and business they gave become their display name and business name, so
 * their first screens already say who they are (lib/clerk.ts, 26 Sep).
 */
export function applySignUpDetails(coachId: number, name: string, business: string | null) {
  const profile = ensureCoachProfile(coachId);
  if (!profile.display_name?.trim() && name.trim()) profile.display_name = name.trim().slice(0, 80);
  const biz = business?.trim().slice(0, 120);
  if (biz) {
    const user = getData().users.find((u) => u.id === coachId && u.role === "coach");
    if (user && !user.coach_settings?.business?.business_name) user.coach_settings = { ...(user.coach_settings ?? {}), business: { ...(user.coach_settings?.business ?? {}), business_name: biz } };
  }
  persist();
}

// ---- The client's check-in hub (28 Sep): streak and workout calendar -------

/**
 * Days in a row with a daily check-in (any daily metric answered), counting
 * back from today, or from yesterday while today is still open, so a streak
 * doesn't read 0 every morning before the first answer.
 */
export function getCheckInStreak(ck: CheckInRows, clientId: number): number {
  const data = getData();
  ck.need("getCheckInStreak", clientId, "all", ["entries"]);
  const defs = new Set(data.metric_definitions.filter((d) => d.client_id === clientId && d.frequency === "daily").map((d) => d.id));
  const days = new Set(ck.entries.filter((e) => defs.has(e.metric_definition_id) && e.value != null).map((e) => e.period));
  let day = localDateStr();
  if (!days.has(day)) day = localDateStr(new Date(new Date(`${day}T12:00:00`).getTime() - 86400000));
  let n = 0;
  while (days.has(day)) {
    n++;
    day = localDateStr(new Date(new Date(`${day}T12:00:00`).getTime() - 86400000));
  }
  return n;
}

export type WorkoutDay = { date: string; sessions: { title: string; minutes: number | null; finished: boolean }[] };

/**
 * Every day the client trained, for the hub's calendar: a session ended on
 * the app (its day, how many minutes it ran, whether every set was in), or
 * one logged in full without being begun on the app (no minutes then).
 */
export function getWorkoutCalendar(sr: SetRows, clientId: number): WorkoutDay[] {
  const byDate = new Map<string, WorkoutDay["sessions"]>();
  for (const { date, title, minutes, finished } of trainedSessions(sr, clientId)) byDate.set(date, [...(byDate.get(date) ?? []), { title, minutes, finished }]);
  return [...byDate.entries()].map(([date, sessions]) => ({ date, sessions })).sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** getWorkoutCalendar's sessions one by one, with the session they are. */
function trainedSessions(sr: SetRows, clientId: number, ix: TrainingIndex = trainingIndex(sr, clientId)): { date: string; dayId: number; title: string; minutes: number | null; finished: boolean }[] {
  ix.sr.need("trainedSessions", clientId);
  const out: { date: string; dayId: number; title: string; minutes: number | null; finished: boolean }[] = [];
  const title = (d: { label: string | null; day_of_week: number; free?: boolean; copy_of?: number }) => (isRogue(d) ? "Rogue session" : d.label?.trim() || `Session ${d.day_of_week}`);
  // Their sessions read once (trainingIndex), not the whole store per session (23 Oct, speed).
  for (const d of ix.daysOf.get(clientId) ?? []) {
    if (d.session_ended_at) {
      // Its own time, less any time it sat ended before being continued (2 Dec, Alex).
      const active = sessionActiveMs(d);
      const minutes = Number.isFinite(active) && active > 0 ? Math.max(1, Math.round(active / 60000)) : null;
      out.push({ date: localDateStr(new Date(sessionDayStamp(d) ?? d.session_ended_at)), dayId: d.id, title: title(d), minutes, finished: sessionCompleteIn(ix, d.id) });
    } else if (sessionCompleteIn(ix, d.id)) {
      const last = (ix.logsByDay.get(d.id) ?? [])
        .map((l) => l.logged_at)
        .sort()
        .at(-1);
      if (last) out.push({ date: localDateStr(new Date(last)), dayId: d.id, title: title(d), minutes: null, finished: true });
    }
  }
  return out;
}

export type ActivityDay = {
  date: string;
  /** The sessions done that day, as getWorkoutCalendar has them, with how many exercises and where. */
  sessions: { title: string; minutes: number | null; finished: boolean; exercises: number; gym: string | null; /** Its session (program_days.id), for a link to it (7 Nov, Alex: Home's Consistency opens it). */ dayId?: number }[];
  /** The food diary's totals, or a typed day's calories alone. */
  food: { kcal: number; protein: number | null; carbs: number | null; fat: number | null } | null;
  /** What was checked in for that day, by name. */
  checkIns: string[];
  /** What the phone's health store filled that day, by name (16 Nov): never a check-in, but not missing either. */
  auto?: string[];
};

/**
 * Every day the client did something, for the hub's calendar (28 Sep): the
 * training, the food and the check-ins, each a third of the day's ring. A
 * record of what was done, not a score.
 */
export function getActivityCalendar(food: FoodRows, clientId: number, ck: CheckInRows, sr: SetRows): ActivityDay[] {
  const data = getData();
  food.need("getActivityCalendar", clientId, "all", ["entries", "calories"]);
  ck.need("getActivityCalendar", clientId, "all", ["entries"]);
  const days = new Map<string, ActivityDay>();
  const day = (date: string) => {
    let d = days.get(date);
    if (!d) days.set(date, (d = { date, sessions: [], food: null, checkIns: [] }));
    return d;
  };

  // Training: the sessions as they are, and those a coach edit has since
  // changed or removed as they were when done (the kept one wins).
  const kept = getClient(clientId)?.kept_activity ?? [];
  const keptDays = new Set(kept.flatMap((k) => (k.kind === "training" ? [k.day_id] : [])));
  for (const s of [...sessionRecords(sr, clientId).filter((s) => !keptDays.has(s.day_id)), ...kept.filter((k) => k.kind === "training")]) {
    day(s.date).sessions.push({ title: s.title, minutes: s.minutes, finished: s.finished, exercises: s.exercises, gym: s.gym, dayId: s.day_id });
  }

  // Food: the diary's totals where there is a diary, else the typed calories.
  const totals = new Map<string, { kcal: number; protein: number; carbs: number; fat: number }>();
  for (const e of food.entries) {
    if (e.client_id !== clientId) continue;
    const t = totals.get(e.date) ?? { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    t.kcal += e.kcal;
    t.protein += e.protein;
    t.carbs += e.carbs;
    t.fat += e.fat;
    totals.set(e.date, t);
  }
  for (const [date, t] of totals) day(date).food = { kcal: Math.round(t.kcal), protein: Math.round(t.protein), carbs: Math.round(t.carbs), fat: Math.round(t.fat) };
  for (const c of food.calories) {
    if (c.client_id !== clientId || totals.has(c.date) || !(c.kcal > 0)) continue;
    day(c.date).food = { kcal: Math.round(c.kcal), protein: null, carbs: null, fat: null };
  }

  // Check-ins: a daily reading on its day, a weekly one on the day it was sent, a measurement on its date.
  const defs = new Map(data.metric_definitions.filter((m) => m.client_id === clientId).map((m) => [m.id, m] as const));
  const auto = new Map<string, string[]>();
  for (const e of ck.entries) {
    const def = defs.get(e.metric_definition_id);
    if (!def || e.value == null) continue;
    const date = def.frequency === "daily" ? e.period : e.logged_at ? localDateStr(new Date(e.logged_at)) : null;
    if (!date) continue;
    // The phone's figure is not the client checking in (16 Nov; Activity leaves it out too): kept apart, so a day it
    // filled reads neither checked in nor short of it. Noted only on a day that has something else.
    if (e.source === "health") {
      const names = auto.get(date) ?? [];
      if (!names.includes(def.name)) names.push(def.name);
      auto.set(date, names);
      continue;
    }
    if (!day(date).checkIns.includes(def.name)) day(date).checkIns.push(def.name);
  }
  const fields = new Map(listMeasurementFields(clientId).map((f) => [f.id, f] as const));
  for (const v of getMeasurementValues([...fields.keys()])) {
    const f = fields.get(v.field_id);
    if (f && v.value != null && !day(v.date).checkIns.includes(f.name)) day(v.date).checkIns.push(f.name);
  }
  for (const k of kept) if (k.kind === "checkin" && !day(k.date).checkIns.includes(k.name)) day(k.date).checkIns.push(k.name);
  for (const [date, names] of auto) {
    const d = days.get(date);
    if (d) d.auto = names;
  }

  return [...days.values()].filter((d) => d.sessions.length || d.food || d.checkIns.length).sort((a, b) => (a.date < b.date ? 1 : -1));
}

/**
 * The daily metrics a client was asked on a day (27 Oct, Alex: Home's Consistency shows a check-in partly filled): each
 * daily metric not taken off by then, in its lifestyle phase when it has one, from the first day it was ever filled in
 * (a metric has no date of its own, so one never filled is not counted, and a new one never makes older days look
 * short). Names, as the calendar's check-ins are.
 */
export function dailyAskedOn(ck: CheckInRows, clientId: number): (date: string) => string[] {
  const data = getData();
  ck.need("dailyAskedOn", clientId, "all", ["entries"]);
  const phases = listClientPhases(clientId).filter((p) => p.track === "lifestyle" && !p.draft);
  const defs = data.metric_definitions.filter((m) => m.client_id === clientId && m.frequency === "daily");
  const first = new Map<number, string>();
  const ids = new Set(defs.map((m) => m.id));
  for (const e of ck.entries) {
    if (!ids.has(e.metric_definition_id) || e.value == null) continue;
    const had = first.get(e.metric_definition_id);
    if (!had || e.period < had) first.set(e.metric_definition_id, e.period);
  }
  return (date) =>
    defs
      .filter((m) => {
        const from = first.get(m.id);
        if (!from || from > date) return false;
        if (m.retired_at && m.retired_at.slice(0, 10) <= date) return false;
        return m.phase_id == null || phases.some((p) => p.id === m.phase_id && phaseCovers(p.start_week, p.end_week, date));
      })
      .map((m) => m.name);
}

// ---- Kept activity (28 Sep) -------------------------------------------------
// What a client did is never lost to a coach's edit: removing a session, an
// exercise, a week, a programme, a metric or a measurement first keeps a
// record of what was done (the session as it was; which check-ins, when)
// on the client, and the calendar reads it for good. Deleting the client,
// or the client discarding their own workout, still removes it.

type SessionRecord = Extract<KeptActivity, { kind: "training" }>;

/** Each trained session (trainedSessions) as the calendar shows it: its exercises, and its gym when there are several. */
function sessionRecords(sr: SetRows, clientId: number, only?: Set<number>): SessionRecord[] {
  const gyms = listClientGyms(clientId, true);
  const gymName = gyms.filter((g) => !g.archived).length > 1 ? (id: number | null | undefined) => (id != null ? gyms.find((g) => g.id === id) : gyms.find((g) => g.is_home) ?? gyms[0])?.name ?? null : () => null;
  const ix = trainingIndex(sr, clientId);
  return trainedSessions(sr, clientId, ix)
    .filter((s) => !only || only.has(s.dayId))
    .map(({ date, dayId, title, minutes, finished }) => {
      // Its rows and its first logged set, as stored.
      const was = ix.rowsByDay.get(dayId) ?? [];
      const log = was.length ? ix.logsByDay.get(dayId)?.[0] : undefined;
      return { kind: "training", date, day_id: dayId, title, minutes, finished, exercises: was.length, gym: log ? gymName(log.gym_id) : null };
    });
}

function keep(clientId: number, rows: KeptActivity[]) {
  const client = getClient(clientId);
  if (!client || rows.length === 0) return;
  const list = (client.kept_activity ??= []);
  for (const r of rows) {
    // A session is kept once, as it was first done; a check-in once a day.
    if (r.kind === "training" ? list.some((k) => k.kind === "training" && k.day_id === r.day_id) : list.some((k) => k.kind === "checkin" && k.date === r.date && k.name === r.name)) continue;
    list.push(r);
  }
}

/** Before sessions are removed or emptied: those the client did, as they were. */
export function keepSessions(sr: SetRows, dayIds: Iterable<number>) {
  const ids = new Set(dayIds);
  const byClient = new Map<number, number[]>();
  for (const d of getData().program_days) if (ids.has(d.id)) byClient.set(d.client_id, [...(byClient.get(d.client_id) ?? []), d.id]);
  for (const [clientId, days] of byClient) keep(clientId, sessionRecords(sr, clientId, new Set(days)));
}

/** Before a metric goes: the days it was checked in (its figures as the removal read them: checkins/rows.ts). */
function keepMetricReadings(box: CheckInRows, metricId: number) {
  const data = getData();
  const def = data.metric_definitions.find((m) => m.id === metricId);
  if (!def) return;
  const rows: KeptActivity[] = [];
  for (const e of box.entries) {
    if (e.metric_definition_id !== metricId || e.value == null) continue;
    const date = def.frequency === "daily" ? e.period : e.logged_at ? localDateStr(new Date(e.logged_at)) : null;
    if (date) rows.push({ kind: "checkin", date, name: def.name });
  }
  keep(def.client_id, rows);
}

/** Before measurements go: the days they were taken. */
function keepMeasurements(values: MeasurementValue[]) {
  const data = getData();
  const byClient = new Map<number, KeptActivity[]>();
  for (const v of values) {
    if (v.value == null) continue;
    const name = data.measurement_fields.find((f) => f.id === v.field_id)?.name;
    if (name) byClient.set(v.client_id, [...(byClient.get(v.client_id) ?? []), { kind: "checkin", date: v.date, name }]);
  }
  for (const [clientId, rows] of byClient) keep(clientId, rows);
}

// ---- Cardio swaps and alternatives (28 Sep) --------------------------------

/**
 * The client did another cardio instead (the bike was taken). Saving what
 * they did also ticks the entry off: they did their cardio, so the session
 * can still come out complete. Null takes the swap back (the tick stays).
 */
export async function setCardioSwap(entryId: number, name: string | null, stillOn?: () => boolean): Promise<boolean> {
  const data = getData();
  const entry = (data.cardio_entries ?? []).find((c) => c.id === entryId);
  if (!entry) return true;
  const clean = name?.trim().slice(0, 80) || null;
  const was = entry.swap;
  if (clean) entry.swap = { name: clean, at: new Date().toISOString() };
  else delete entry.swap;
  persist();
  if (!clean) return true;
  // The tick through the sets' door (quest 10): memory at once, as before. With SETS_STORE=pg the tick commits on its
  // own, so the swap's name is saved first (a crash between never keeps the tick without what was done instead), and
  // `stillOn` (the outbox's "still the session it was swapped in") is looked at again inside the tick's write: a discard
  // committed ahead of it leaves neither the tick nor the swap (false back).
  const takeBack = () => {
    if (was) entry.swap = was;
    else delete entry.swap;
    persist();
  };
  if (SETS_PG) {
    try {
      await persistNow();
    } catch {
      // Neither half (verify pass, 22 Nov): the swap's name taken back with the tick never sent; the phone sends both again.
      takeBack();
      throw Object.assign(new Error("[sets] the store (its save before a cardio swap's tick) is not saved yet"), { name: "NotYetSaved" });
    }
  }
  let went: boolean;
  try {
    went = await setCardioDone(entryId, true, null, stillOn);
  } catch (error) {
    // SETS_STORE=pg (verify pass, 22 Nov): the tick's transaction failed, so the swap's name is taken back too and the entry
    // is all or nothing (a batch answering "Couldn't save" kept the name with no tick). Memory mode as before.
    if (SETS_PG) takeBack();
    throw error;
  }
  if (!went) takeBack();
  return went;
}

/**
 * The coach's alternatives for a cardio, set on this entry and on the same
 * cardio (same name, same session) in the programme's later weeks, so they
 * hold week after week, as exercise alternatives do. Returns how many took them.
 */
export function setCardioAlternatives(entryId: number, list: { name: string; note: string | null }[]): number {
  const data = getData();
  const entries = data.cardio_entries ?? [];
  const entry = entries.find((c) => c.id === entryId);
  const day = entry ? data.program_days.find((d) => d.id === entry.program_day_id) : undefined;
  if (!entry || !day) return 0;
  const own = entry.name.trim().toLowerCase();
  const clean = list
    .map((x) => ({ name: String(x.name ?? "").trim().slice(0, 60), note: x.note?.trim().slice(0, 200) || null }))
    .filter((x, i, all) => x.name && x.name.toLowerCase() !== own && all.findIndex((y) => y.name.toLowerCase() === x.name.toLowerCase()) === i)
    .slice(0, 8);
  const program = data.training_programs.find((p) => p.client_id === day.client_id && day.week_number >= p.start_week && day.week_number < p.start_week + p.total_weeks);
  const lastWeek = program ? program.start_week + program.total_weeks - 1 : day.week_number;
  const days = new Set(data.program_days.filter((d) => d.client_id === day.client_id && d.day_of_week === day.day_of_week && d.week_number >= day.week_number && d.week_number <= lastWeek).map((d) => d.id));
  let n = 0;
  for (const c of entries) {
    if (c.id !== entry.id && (c.name.trim().toLowerCase() !== own || !days.has(c.program_day_id))) continue;
    if (clean.length) c.alternatives = clean.map((x) => ({ ...x }));
    else delete c.alternatives;
    n++;
  }
  persist();
  return n;
}

// ---- Ask every session (15 Oct). A recurring request is an ordinary request
// row flagged `recurring`; every later session of the same name that has the
// same exercise gets a request of its own, made from it, the moment the
// client's app loads that session (resolveRecurringVideoAsks). Turning it
// off stops the making and takes back the ones nobody has answered yet.

function setRecurring(data: Data, row: VideoRequest, on: boolean) {
  if (on) row.recurring = true;
  else {
    delete row.recurring;
    data.video_requests = data.video_requests.filter((r) => !(r.recur_parent === row.id && !r.file_path));
  }
}

export function setVideoRequestRecurring(id: number, on: boolean): boolean {
  const data = getData();
  const row = data.video_requests.find((r) => r.id === id);
  if (!row) return false;
  setRecurring(data, row, on);
  persist();
  return true;
}

/** Requests this session's exercises inherit from recurring ones on earlier sessions of the same name. */
export function resolveRecurringVideoAsks(day: ProgramDay, assignments: WorkoutAssignment[]) {
  const data = getData();
  const label = (day.label ?? "").trim().toLowerCase();
  if (!label) return;
  const parents = data.video_requests.filter((r) => r.recurring && r.client_id === day.client_id && !r.from_client);
  if (parents.length === 0) return;
  const dayOf = new Map(data.program_days.map((d) => [d.id, d] as const));
  const assignmentOf = new Map(data.workout_assignments.map((a) => [a.id, a] as const));
  let changed = false;
  for (const a of assignments) {
    if (data.video_requests.some((r) => r.assignment_id === a.id)) continue;
    const parent = parents.find((p) => {
      const pa = assignmentOf.get(p.assignment_id);
      const pd = pa ? dayOf.get(pa.program_day_id) : null;
      return !!pa && !!pd && pa.exercise_id === a.exercise_id && (pd.label ?? "").trim().toLowerCase() === label && pd.week_number < day.week_number;
    });
    if (!parent) continue;
    data.video_requests.push({ id: allocId("video_requests"), client_id: day.client_id, assignment_id: a.id, note: parent.note, requested_at: new Date().toISOString(), file_path: null, submitted_at: null, seen_at: null, recur_parent: parent.id });
    changed = true;
  }
  if (changed) persist();
}

/** A variation goes from the library (15 Oct): rows asking for it go back to the standard exercise, substitutes pointing at it to the exercise itself. The variation is returned for its demo file. */
export function removeExerciseVariation(exerciseId: number, variationId: number): ExerciseVariation | null {
  const data = getData();
  const e = data.exercises.find((x) => x.id === exerciseId);
  const v = e?.variations?.find((x) => x.id === variationId) ?? null;
  if (!e || !v) return null;
  e.variations = (e.variations ?? []).filter((x) => x.id !== variationId);
  for (const wa of data.workout_assignments) if (wa.exercise_id === exerciseId && wa.variation_id === variationId) delete wa.variation_id;
  markProgressAll();
  for (const other of data.exercises) for (const s of other.substitutes ?? []) if (s.exercise_id === exerciseId && s.variation_id === variationId) delete s.variation_id;
  if (v.video_url && v.video_url.startsWith("/uploads/")) {
    const old = path.join(DATA_DIR, v.video_url.slice(1));
    if (old.startsWith(path.join(DATA_DIR, "uploads"))) trashFile(old);
  }
  persist();
  return v;
}
