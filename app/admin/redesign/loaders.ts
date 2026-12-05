import { GYM_COLORS, isGymColor } from "../../lib/gymColors";
import { ageOf, linkableClients, openJoinRequestsFor } from "../../lib/joinRequests";
import type { FeedBoard, JoinRow } from "../../lib/feedBoard";
import { appLocked } from "../../lib/appLock";
import { setsDue } from "../../lib/setsDue";
import { laneOfGym, raisedBy, repWindow, ruleProgram, underSwap, type Occurrence, type Source } from "../../lib/targetRule";
import { billingAccess, billingOn, capWords, clientCap, type BillingAccess } from "../../lib/billing";
import { clientLastActive } from "../../lib/presence";
import { redirect } from "next/navigation";
import { fillChatLooks, warmClientPhotos } from "../../lib/storage";
import { getData, type InvoiceTemplate, type PhaseTrack } from "../../lib/db";
import type { PlanChoice } from "../../lib/planText";
import { meetingRemindersOn } from "../../lib/meetingReminders";
import { todoRows, type DotTab, type DotTrail, type TodoItem } from "./dots";
import type { NeedRow } from "../../lib/feedBoard";
import { titleParts } from "../../lib/titleParts";
import { getUserForClient, isOwner } from "../../lib/auth";
import { mailConfigured } from "../../lib/mail";
import { clerkOn } from "../../lib/clerk";
import { getCoachSettings, listInvoiceTemplates, invoiceRepeatViews, runRecurringInvoices, type FeedEvent, type HomeAction, listCoachVideos, exerciseClientCounts, listMeetings, activityWords, callThing, callOver, callToComplete, sessionActiveMs, sessionDayStamp } from "../../lib/queries";
import { getHomeBoard, type HomeBoard } from "../../lib/homeBoard";
import { activityMarkOf } from "../../lib/activityMark";
import { SERVER_TZ, zonedToUtc } from "../../lib/timezones";
import { formatMoney, hasBankDetails, invoicingFor } from "../../lib/countries";
import { chargeTodosOf } from "../../lib/invoiceEvents";
import { actionsFrom, clientActions, coachNeeds } from "../../lib/coachNeeds";
import { fetchCoachChat, type ChatCoachView, type ChatDockView, type ChatThread } from "../../lib/chat/rows";
import { fetchCoachFood, noFoodRows, type FoodRows } from "../../lib/food/rows";
import { fetchCoachCheckIns, type CheckInRows } from "../../lib/checkins/rows";
import { fetchCoachSets, type SetRows } from "../../lib/sets/rows";
import { fetchNoteKeys, type NoteKeys } from "../../lib/notes/rows";
import type { NoteTab } from "../../lib/notes/paths";
import { HOME_KIND_ROWS as HOME_KIND_ROWS_CHAT } from "../../lib/chat/pick";
import {
  getActivityFeed,
  getClientProfile,
  phaseCheckInDays,
  chatQuoteOf,
  chatUnread,
  chatFirstUnread,
  chatListRows,
  syncClientLoginEmail,
  getMetricEntries,
  getCoachProfile,
  getClientProgramNoteMeta,
  getDeployedProgram,
  getLoggedDays,
  getLoggedValues,
  getGoalSummaries,
  getMeetingsWorkspaceData,
  getNutritionGoalsSummary,
  getNutritionPlan,
  getPlanData,
  listClientEvents,
  listEventCategories,
  getOverviewPanel,
  describeMessageLink,
  getClient,
  getCoachAvatarPath,
  chatSeenTest,
  listMessageLinkTargets,
  getPhotoCadence,
  getPhotoInstructions,
  getPhotoStartDate,
  getProgramCurrentWeekIndex,
  programWeekNow,
  getStoredNutritionPlan,
  getWeightSeriesAll,
  listClientGyms,
  listCheckInNotes,
  listClientPhases,
  listClients,
  listLifestylePhases,
  dropUnusedAutoWeight,
  listMetricsForPhase,
  metricsInCustomOrder,
  listExercisesByGroup,
  librarySubstitutesFor,
  homeGymId,
  dayGymId,
  gymSessionStats,
  listExercises,
  listNutritionPhases,
  listPrograms,
  listPhotoPeriods,
  listPhotoSlots,
  listPhotoUploads,
  photoSlotsOnSheet,
  photoSheetFor,
  getPhotoSheetAngles,
  nextPhotoSheet,
  localDateStr,
  METRIC_GROUPS,
  METRIC_LIBRARY,
  metricGroup,
  coachGroups,
  programWeekLabel,
  videoRequestsFor,
  sessionAnswers,
  getWorkoutQuestions,
  bodyWeightKg,
  trainingIndex,
  weekIn,
  assignmentsForDayIn,
  logsForAssignmentIn,
  cardioForDayIn,
  cardioDoneIn,
  freeSessionsIn,
  laterSameSlotSessionsIn,
  getPlanPhases,
  getWeightGoalViews,
  missedTargets,
  coachCardioFieldSets,
  type MissedTarget,
} from "../../lib/queries";
import { cardioFieldsOf } from "../../lib/cardioFields";
import { isAssisted } from "../../lib/progressRules";
import { phaseCovers, phaseLastDay, phaseWeekIndex, phaseWeeks } from "../../lib/phases";
import type { CardioMove, DraftProgram, Library, TrainingWeek } from "./training/TrainingDraft";
import type { DraftNutrition } from "./nutrition/NutritionDraft";
import type { DraftMeasurements } from "./measurements/MeasurementsDraft";
import type { DraftPictures } from "./pictures/PicturesDraft";
import type { DraftGoal, DraftMeeting, DraftMeetings } from "./meetings/MeetingsDraft";
import type { DraftPlan } from "./plan/PlanDraft";
import type { DraftHome } from "./home/HomeDraft";
import type { DraftMessages } from "./messages/MessagesDraft";
import type { MessageLink } from "../../lib/messageLinks";
import { dayMonth, dayMonthTime } from "../../lib/dayMonth";
import { metricSummary } from "../../lib/metricSummary";
import { clientPlanId, clientPlanNext, clientPlanSeries, listCoachPlans } from "../../lib/coachPlans";
import { billingCardFor, invoiceComposeFor, invoiceRowsFor, type BillingCard, type InvoiceCompose, type InvoiceRow } from "../../lib/invoiceBilling";
import { coachIdOfClient } from "../../lib/tenancy";
import { getCoachFocus } from "../../lib/focus";
import { supportUnreadForCoach } from "../../lib/support";
import { exerciseTrends, personalBests } from "../../lib/homeBoardData";
import { applyReader, applyReads } from "./training/applyPreviewData";
import { changedWeeks } from "./training/applyShape";
import { sub, type Timer } from "../../lib/timing";
import { coachBrand } from "../../lib/brandMark";
import { clientScreenOf, clientTab } from "./paths";

// What the redesign drafts read, gathered on the server for the shell that
// shows them side by side. Read-only: the drafts save nothing.

/** A short print of a week's contents, to tell two weeks apart without sending them. */
const weekPrint = (parts: unknown) => {
  const s = JSON.stringify(parts);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${s.length.toString(36)}.${(h >>> 0).toString(36)}`;
};
// A value as the screen shows it, for weekPrint (20 Oct, Alex: Week 4 was Week 3 and still offered "Copy week 3 here"):
// "" and none alike, 8 and "8" alike, a weight to the half kilo as the Training tab rounds it.
const shownText = (v: unknown) => (v == null ? null : String(v).trim() || null);
const shownNum = (v: unknown) => (v == null || String(v).trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const shownKg = (v: unknown) => {
  const n = shownNum(v);
  return n == null ? null : Math.round(n * 2) / 2;
};

/** The client asked for, else the demo client, else one with a programme, else the first. */
export function pickClient(coachId: number, asked: string | undefined) {
  const clients = listClients(coachId);
  const id = Number(asked);
  // A real client before the example one (25 Nov), who always has a programme out.
  const real = clients.filter((c) => !(c as { example?: boolean }).example);
  const client = clients.find((c) => c.id === id) ?? clients.find((c) => c.name === "Demo Client") ?? real.find((c) => getDeployedProgram(c.id)) ?? real[0] ?? clients[0] ?? null;
  return { clients, client, firstName: client ? (client.name ?? "").split(" ")[0] || "the client" : "the client" };
}

// ---- Training -----------------------------------------------------------------

type TrainingExtras = { library: Library; cardioMoves: CardioMove[]; videos: { id: number; path: string; name: string; at: string; bytes: number | null }[] };

export function loadTraining(coachId: number, clientId: number, params: { week?: string; program?: string }, thread: ChatThread, ck: CheckInRows, sr: SetRows): { draft: DraftProgram | null } & TrainingExtras {
  const parts = trainingParts(coachId, clientId, params, thread, ck, sr);
  const extras = parts.extras();
  if (!parts.program) return { draft: null, ...extras };
  return { draft: parts.draft(parts.weekFor(params.week)), ...extras };
}

/**
 * One week of the Training tab alone (27 Nov, Alex: "switching from week to week in the training section was a bit
 * slow"): its sessions, duplicates, rogue sessions and what Apply and Copy would change, exactly as loadTraining puts
 * them in the draft, for /api/admin/training-week. Null when there is no such programme or week: the screen then goes
 * the old way, the whole page read again.
 */
export function loadTrainingWeek(coachId: number, clientId: number, params: { week?: string; program?: string }, thread: ChatThread, ck: CheckInRows, sr: SetRows): TrainingWeek | null {
  const parts = trainingParts(coachId, clientId, params, thread, ck, sr);
  if (!parts.program || parts.program.id !== Number(params.program)) return null;
  const asked = Number(params.week);
  if (!Number.isInteger(asked) || asked < 1 || asked > parts.program.total_weeks) return null;
  return { programId: parts.program.id, ...parts.week(asked) };
}

// The Training tab's read in two parts (27 Nov): what every week shares (the programme, its weeks, the library, the
// answers, the trends, the muscle map), and a week's own (week(n)), which a week switched to on screen reads alone.
// loadTraining puts the two together into the same draft as before.
function trainingParts(coachId: number, clientId: number, params: { program?: string }, thread: ChatThread, ck: CheckInRows, sr: SetRows) {
  // Every programme the client has had, is on, or has waiting: the switch in
  // the header. The one shown is the one asked for, else the live one.
  const deployed = sub("programme", () => getDeployedProgram(clientId));
  // Live only while its weeks run (2 Nov, Alex: a programme that ended in September still read LIVE on Training while the
  // Plan showed the draft over today): one whose weeks have run out is past.
  const live = deployed && programWeekNow(deployed) <= deployed.total_weeks ? deployed : null;
  const all = sub("programme", () => listPrograms(clientId));
  const askedProgram = Number(params.program);
  // Nothing running: the programme of the training phase over today (a draft or scheduled one), as the Plan shows it.
  const today = localDateStr();
  const phaseNow = live ? null : getData().client_phases.find((p) => p.client_id === clientId && p.track === "training" && p.program_id && phaseCovers(p.start_week, p.end_week, today));
  const program = all.find((p) => p.id === askedProgram) ?? live ?? all.find((p) => p.id === phaseNow?.program_id) ?? deployed ?? all[0] ?? null;
  const stateOf = (p: (typeof all)[number]) =>
    (p.id === live?.id ? "live" : p.status === "deployed" && (p.id === deployed?.id || (deployed && p.start_week < deployed.start_week)) ? "past" : p.status === "deployed" || p.scheduled_at ? "scheduled" : "draft") as "live" | "past" | "scheduled" | "draft";
  const programs = all.map((p) => ({ id: p.id, name: p.name ?? "Programme", weeks: p.total_weeks, state: stateOf(p) }));

  // The client's training rows, read once (23 Oct, speed: every row, session and week scanned the whole store), and
  // read back exactly as the plain reads give them (queries.ts trainingIndex).
  const ix = sub("index", () => trainingIndex(sr, clientId));
  const weekOf = (week: number) => weekIn(ix, clientId, week);
  const rowsOf = (dayId: number) => assignmentsForDayIn(ix, dayId);
  const logsOf = (rowId: number) => logsForAssignmentIn(ix, rowId);
  const cardioOf = (dayId: number) => cardioForDayIn(ix, dayId);
  const ticked = (entryId: number) => cardioDoneIn(ix, entryId);
  const freeOf = (week: number) => freeSessionsIn(ix, clientId, week);
  // Where a session was trained, once a session rather than once a row.
  const dayGyms = new Map<number, number | null>();
  const dayGymOf = (dayId: number) => {
    if (!dayGyms.has(dayId)) dayGyms.set(dayId, dayGymId(sr, dayId));
    return dayGyms.get(dayId)!;
  };

  // The client's last top set on each variation of an exercise (15 Oct, the Variation pop-up): newest session first, its heaviest set.
  const clientDayIds = new Set(getData().program_days.filter((pd) => pd.client_id === clientId).map((pd) => pd.id));
  const clientAssignments = getData().workout_assignments.filter((wa) => clientDayIds.has(wa.program_day_id));
  const variationLastFor = (exerciseId: number, gymId: number | null) => {
    const out: { variationId: number | null; weight: number; reps: number; date: string }[] = [];
    const byVariation = new Map<number | null, { weight: number; reps: number; date: string }>();
    for (const wa of clientAssignments) {
      if (wa.exercise_id !== exerciseId || wa.swap) continue;
      const logs = logsOf(wa.id).filter((l) => l.weight_kg != null && l.reps != null && (gymId == null || l.gym_id == null || l.gym_id === gymId));
      if (!logs.length) continue;
      const date = logs.map((l) => l.logged_at).sort().pop()!;
      const top = logs.reduce((best, l) => (!best || (l.weight_kg ?? 0) > (best.weight_kg ?? 0) || ((l.weight_kg ?? 0) === (best.weight_kg ?? 0) && (l.reps ?? 0) > (best.reps ?? 0)) ? l : best), logs[0]);
      const key = wa.variation_id ?? null;
      const had = byVariation.get(key);
      if (!had || date > had.date) byVariation.set(key, { weight: top.weight_kg!, reps: top.reps!, date });
    }
    for (const [variationId, last] of byVariation) out.push({ variationId, ...last });
    return out;
  };
  // A gym trained at once (6 Nov, Alex) is named on its sessions and in the gyms pop-up, never planned for. So is a
  // deleted one (6 Nov, Alex: "make sure the data is saved on the coaching side"): its sessions keep its name and face,
  // and the pop-up keeps it while it holds sessions, as `Deleted`.
  const gymStatsAll = gymSessionStats(sr, clientId);
  const allGymRows = listClientGyms(clientId, true).filter((g) => !g.archived || (gymStatsAll.get(g.id)?.sessions ?? 0) > 0);
  const gymRows = allGymRows.filter((g) => !g.once && !g.archived);
  const gymName = new Map(allGymRows.map((g) => [g.id, g.name] as const));
  // Home is the gym marked home (15 Oct: it used to be whichever came first), with each gym's colour and its sessions for the coach's gyms pop-up.
  const homeId = homeGymId(clientId);
  const gymStats = sub("gyms", () => gymStatsAll);
  const gymCard = (g: (typeof allGymRows)[number]) => {
    const c = GYM_COLORS[isGymColor(g.color) ? g.color : "navy"];
    return { id: g.id, name: g.name, home: g.id === homeId && !g.archived, color: c.hex, rgb: c.rgb, sessions8w: gymStats.get(g.id)?.sessions8w ?? 0, lastSessionAt: gymStats.get(g.id)?.lastUsedAt ?? null, logo: g.logo_path ?? null, kind: g.kind ?? "gym", ...(g.once ? { once: true } : {}), ...(g.archived ? { deleted: true } : {}) };
  };
  const gyms = gymRows.map(gymCard);
  const allGyms = allGymRows.map(gymCard);

  // Names of every exercise, those taken out of the library too: an
  // alternative or a swap may still point at one.
  const libName = new Map(listExercises(coachId).map((e) => [e.id, e.name] as const));
  // An assisted lift (23 Oct, Alex): its kg is help, so its trend follows the body weight less the help (liftedKg),
  // known by the exercise's name or its variation's.
  // A session's own day's body weight (23 Oct, Alex) rides with each session from exerciseTrends.
  const bodyKg = bodyWeightKg(ck, clientId);
  const exById = new Map(getData().exercises.map((e) => [e.id, e] as const));
  const assistedRow = (a: { exercise_id: number; exercise_name?: string | null; variation_id?: number | null }) =>
    isAssisted(a.exercise_name) || (a.variation_id != null && isAssisted(exById.get(a.exercise_id)?.variations?.find((v) => v.id === a.variation_id)?.name));
  // The library, the cardio movements and the coach's videos: the page's alone, never a week's read.
  const extras = (): TrainingExtras => {
    // The coach's library, for the add-exercise row; cardio has its own form.
    const byGroup = sub("library", () => listExercisesByGroup(coachId));
    // Each with its default cue (the Library page, 5 Oct): the note an exercise
    // starts with when it is added to a session.
    const library: Library = coachGroups(coachId).filter((g) => g.slug !== "cardio" && (byGroup[g.slug]?.length ?? 0) > 0).map((g) => ({
      slug: g.slug,
      label: g.label,
      // group and video (15 Oct): the substitutes and variation pop-ups search by group and show a demo's poster.
      exercises: (byGroup[g.slug] ?? []).map((e) => ({ id: e.id, name: e.name, group: g.slug, video: e.video_url ?? null, ...(e.cue ? { cue: e.cue } : {}), ...(e.variations?.length ? { variations: e.variations.map((v) => ({ id: v.id, name: v.name, video: v.video_url ?? null, ...(v.cue ? { cue: v.cue } : {}) })) } : {}) })),
    }));
    // The coach's cardio movements, offered when a cardio is added, each with its cue.
    const cardioMoves = (byGroup.cardio ?? []).map((e) => ({ name: e.name, cue: e.cue ?? "" }));
    const videos = sub("videos", () => listCoachVideos(coachId)).map((v) => ({ id: v.id, path: v.path, name: v.name, at: v.at, bytes: v.bytes ?? null }));
    return { library, cardioMoves, videos };
  };
  if (!program) return { program: null, extras } as const;
  const demoClients = sub("videos", () => exerciseClientCounts(coachId));

  // NOW only on the week this calendar week really is (21 Oct, Alex: an ended programme kept NOW on its last week). Ended
  // (a later one is live) or run out (its weeks are behind us): every week is over and none is live; it opens on its last.
  const nowIdx = program.status === "deployed" ? programWeekNow(program) : 0;
  const allOver = stateOf(program) === "past" || nowIdx > program.total_weeks;
  const liveIdx = !allOver && nowIdx >= 1 ? nowIdx : 0;
  /** The week asked for, else the programme's current one. */
  const weekFor = (asked: string | undefined) => {
    const askedWeek = Number(asked);
    return Number.isInteger(askedWeek) && askedWeek >= 1 && askedWeek <= program.total_weeks ? askedWeek : program.status === "deployed" ? getProgramCurrentWeekIndex(program) : 1;
  };

  const weeks = sub("weeks", () => Array.from({ length: program.total_weeks }, (_, i) => {
    const n = program.start_week + i;
    const days = weekOf(n);
    // Sessions have no set weekday (any order, any day), so a session counts
    // as not done once its week is over, or sooner once the client skipped it,
    // ended it early or logged part of it.
    const over = i + 1 < liveIdx || allOver;
    // One dot a session, every session, so the dots always count the
    // sessions listed under the week: green once the client completed it
    // (every set logged, every cardio ticked); red when they said they
    // couldn't do it; amber when it was begun and left; grey untouched,
    // whether or not its week is over.
    const dots = days.map((d) => {
      const as = rowsOf(d.id);
      const cs = cardioOf(d.id);
      if (as.length === 0 && cs.length === 0) return { done: false, missed: false, skipped: false };
      const done = as.every((a) => logsOf(a.id).length >= setsDue(a)) && cs.every((c) => ticked(c.id));
      const skipped = !done && !!d.skip_reason;
      const begun = !!d.session_ended_at || as.some((a) => logsOf(a.id).length > 0) || cs.some((c) => ticked(c.id));
      return { done, missed: !done && !skipped && begun, skipped };
    });
    void over;
    // What a copy of this week would carry (copyProgramWeek): each session's name and its exercises' prescriptions.
    // Two weeks with the same print need no "Copy week N here" (20 Oct, Alex).
    // Read as shown, not as stored (20 Oct, Alex: Week 4 was Week 3 and still offered it): a gym's weight as its lane
    // shows it (none is the plain weight, {} is none), [] and no alternatives alike, only the ones still in the library;
    // the note's kind, shown nowhere, left out. Sessions in their order.
    const print = weekPrint(
      days.map((d) => [
        shownText(d.label),
        [...rowsOf(d.id)]
          .sort((a, b) => a.order_index - b.order_index)
          .map((a) => [
            a.exercise_id,
            a.variation_id ?? null,
            shownText(a.custom_name),
            shownNum(a.sets),
            shownText(a.reps),
            shownKg(a.target_weight_kg),
            gymRows.map((g) => shownKg(a.gym_targets?.[g.id]?.kg ?? a.target_weight_kg)),
            shownNum(a.rpe_target),
            shownNum(a.rest_seconds),
            shownText(a.tempo),
            shownText(a.distance),
            shownText(a.time),
            shownText(a.notes),
            (a.alternatives ?? []).filter((x) => libName.has(x.exercise_id)).map((x) => [x.exercise_id, shownText(x.note)]),
            !!a.demo_hidden,
            !!a.library_substitutes_off,
            [...(a.library_substitutes_hidden ?? [])].sort((x, y) => x - y),
          ]),
        // Its cardio too, now that a week's copy carries it (20 Oct, Alex).
        [...cardioOf(d.id)]
          .sort((a, b) => a.order_index - b.order_index)
          .map((c) => [
            shownText(c.name),
            shownText(c.time),
            shownText(c.distance),
            shownText(c.pace),
            shownText(c.incline),
            shownText(c.notes),
            (c.alternatives ?? []).map((x) => [shownText(x.name), shownText(x.note)]),
            // Its own fields and their figures past the four (2 Dec): a copy carries them too.
            cardioFieldsOf(c).map((f) => [f.key, f.label, f.unit]),
            Object.entries(c.values ?? {}).filter(([, v]) => !!v).sort(([a], [b]) => a.localeCompare(b)),
          ]),
      ]),
    );
    return {
      index: i + 1,
      label: programWeekLabel(program, n),
      print,
      // Sessions holding an exercise or cardio: what a copy of the week would bring.
      filled: days.filter((d) => rowsOf(d.id).length > 0 || cardioOf(d.id).length > 0).length,
      trained: dots.map((x) => x.done),
      missed: dots.map((x) => x.missed),
      skipped: dots.map((x) => x.skipped),
      // What the client added to the week (9 Nov, Alex): a bar each after the plan's, in their own colours.
      duplicates: freeOf(n).filter((f) => f.copy_of != null && f.session_started_at).length,
      rogues: freeOf(n).filter((f) => f.copy_of == null && f.session_started_at).length,
      state: (allOver || i + 1 < liveIdx ? "past" : i + 1 === liveIdx ? "live" : "ahead") as "past" | "live" | "ahead",
    };
  }));

  // Every workout the client has ended in this programme, any week, with
  // what they answered on ending it (the workout questionnaire), newest
  // first: the Training tab's answers feed under the questionnaire (6 Oct).
  const answersFeedOf = () => sub("answers", () => Array.from({ length: program.total_weeks }, (_, i) => {
    const n = program.start_week + i;
    // A duplicate's answers too, as it asks them (9 Nov).
    return [...weekOf(n), ...freeOf(n).filter((f) => f.copy_of != null)]
      .map((d, si) => ({ d, si }))
      .filter(({ d }) => d.session_ended_at)
      .map(({ d, si }) => {
        const logs = rowsOf(d.id).flatMap((a) => logsOf(a.id));
        const gymId = logs.find((l) => l.gym_id != null)?.gym_id ?? null;
        return {
          dayId: d.id,
          weekIdx: i + 1,
          weekLabel: programWeekLabel(program, n),
          name: d.label || `Session ${si + 1}`,
          // On the day it was trained, a session continued days later too (2 Dec, Alex).
          ended: sessionDayStamp(d) ?? d.session_ended_at!,
          duration: d.session_started_at && d.session_ended_at ? Math.round(sessionActiveMs(d) / 60000) : null,
          gym: gymId != null ? gymName.get(gymId) ?? null : null,
          note: d.session_note ?? null,
          answers: sessionAnswers(d).map((a) => ({ label: a.label, kind: a.kind ?? "scale", value: a.value ?? null, text: a.text ?? null, unit: a.unit ?? "" })),
        };
      });
  })
    .flat()
    .sort((a, b) => (a.ended < b.ended ? 1 : -1)));

  type Day = ReturnType<typeof weekOf>[number];
  // The chat about an exercise, both sides (the workout's chat button and the
  // coach's replies link a message to it), by assignment, oldest first.
  const aboutExercise = new Map<number, { id: number; mine: boolean; text: string; when: string; at: number; media: { path: string; type: string } | null }[]>();
  sub("chat", () => {
    for (const m of thread.inTextOrder(clientId).sort((x, y) => x.created_at.localeCompare(y.created_at))) {
      if (m.link?.kind !== "exercise") continue;
      const list = aboutExercise.get(m.link.assignmentId) ?? [];
      list.push({ id: m.id, mine: m.sender === "coach", text: m.text || (m.media_path ? "" : "A file"), when: dayMonthTime(m.created_at), at: new Date(m.created_at).getTime(), media: m.media_path ? { path: m.media_path, type: m.media_type ?? "file" } : null });
      aboutExercise.set(m.link.assignmentId, list);
    }
  });
  // Each exercise's 7 and 30 day change, as Home counts it (23 Oct), with every session of it the two count: the progress
  // pop-up's (23 Oct, Alex: it held only this programme's same session slot, so a week the exercise sat in another session
  // never showed). W is the week of this programme; another programme's session has none.
  const trends = sub("trends", () => exerciseTrends(ck, sr, clientId));
  // A set beating every earlier one of the exercise with its reps inside the target (24 Oct, Alex).
  const bests = sub("bests", () => personalBests(ck, sr, clientId));
  const progressOf = new Map<string, { date: string | null; planWeek: number; gym: string | null; assisted: boolean; bodyKg: number | null; sets: { weight: number; reps: number; rpe: number | null }[] }[]>();
  const progressFor = (key: string) => {
    let list = progressOf.get(key);
    if (!list) {
      list = (trends.get(key)?.sessions ?? []).map((x) => ({
        date: x.date,
        planWeek: x.weekNumber != null && x.weekNumber >= program.start_week && x.weekNumber < program.start_week + program.total_weeks ? x.weekNumber - program.start_week + 1 : 0,
        gym: x.gymId != null ? gymName.get(x.gymId) ?? null : null,
        assisted: x.assisted,
        bodyKg: x.bodyKg,
        sets: x.sets,
      }));
      progressOf.set(key, list);
    }
    return list;
  };
  // A weight the rule raised, on the week it went up (24 Nov, Alex: docs/boards/target-rule-mockup.html, "Up from 115: Alex
  // did 120 × 6 in week 5, inside 4–6."): the coach's own figure kept beside it (coach_kg), higher than the same lift in
  // the same session the week before, and the set behind it found by the rule's own test (raisedBy), so the two never
  // disagree. The home gym's weight alone, as the cell shows it. An assisted lift, whose kg is help, has none for now.
  const programOver = (week: number) => getData().training_programs.find((p) => p.client_id === clientId && week >= p.start_week && week < p.start_week + p.total_weeks);
  const ruleRows = new Map<number, { planned: Occurrence[]; sources: Source[] }>();
  const ruleOf = (exerciseId: number) => {
    let got = ruleRows.get(exerciseId);
    if (got) return got;
    got = { planned: [], sources: [] };
    // As the rule reads them (queries.ts progressExercise): the plan's rows for the coach's resets, the plan's and its
    // duplicates' sets, never a rogue session's, a swapped row's, or those logged under a swap since undone.
    for (const pd of ix.daysOf.get(clientId) ?? []) {
      if (pd.free && pd.copy_of == null) continue;
      for (const wa of rowsOf(pd.id)) {
        if (wa.exercise_id !== exerciseId) continue;
        if (!pd.free) got.planned.push({ slot: pd, row: wa });
        if (wa.swap) continue;
        const logs = logsOf(wa.id);
        if (logs.length === 0) continue;
        got.sources.push({
          slot: pd,
          row: wa,
          program: ruleProgram(programOver(pd.week_number), getData().training_programs),
          variation: wa.variation_id ?? null,
          reps: wa.reps,
          sets: logs.filter((s) => !underSwap(wa, s.id)).map((s) => ({ weight_kg: s.weight_kg, reps: s.reps, logged_at: s.logged_at, lane: laneOfGym(s.gym_id, homeId) })),
        });
      }
    }
    ruleRows.set(exerciseId, got);
    return got;
  };
  const raisedFromOf = (a: ReturnType<typeof rowsOf>[number], d: Day) => {
    const kg = a.target_weight_kg;
    if (d.free || d.copy_of != null || a.swap || a.coach_kg === undefined || kg == null || a.exercise_id === 0 || assistedRow(a)) return null;
    const over = programOver(d.week_number);
    // The week before in the same programme, or in the one it was copied from (ruleProgram: its first week goes on from it).
    const all = getData().training_programs;
    if (!over || ruleProgram(programOver(d.week_number - 1), all) !== ruleProgram(over, all)) return null;
    const prevDay = weekOf(d.week_number - 1).find((x) => x.day_of_week === d.day_of_week);
    const prev = prevDay && rowsOf(prevDay.id).find((p) => p.exercise_id === a.exercise_id && (p.variation_id ?? null) === (a.variation_id ?? null));
    if (!prev || prev.target_weight_kg == null || !(kg > prev.target_weight_kg)) return null;
    const rule = ruleOf(a.exercise_id);
    const why = raisedBy({ slot: d, row: a, program: ruleProgram(over, getData().training_programs), variation: a.variation_id ?? null, reps: a.reps }, null, kg, rule.sources, rule.planned, false);
    if (!why) return null;
    const range = repWindow(a.reps);
    return {
      from: prev.target_weight_kg,
      kg,
      reps: why.set.reps ?? null,
      // The set may be in the programme this one was copied from (ruleProgram, 29 Nov): its week there, and its name.
      ...(() => {
        const at = programOver(why.src.slot.week_number);
        const week = why.src.slot.week_number - (at ?? over).start_week + 1;
        return { week, in: at && at.id !== over.id ? (getData().client_phases.find((ph) => ph.program_id === at.id)?.name ?? at.name ?? null) : null };
      })(),
      range: range ? (range.max === Infinity ? `${range.min} or more` : `${range.min}–${range.max}`) : null,
    };
  };
  // A figure not reached in 3 sessions in a row (24 Nov, Alex: B of docs/boards/target-rule-mockup.html), on every row of
  // the live programme still asking it: the rust figure and its dot, and the ⋯'s Back to. Let go with the to-do strip's
  // check, all of it goes, as the strip's row and its dots do.
  const missedOf = new Map<number, MissedTarget>();
  if (stateOf(program) === "live") {
    const dismissed = getData().clients.find((c) => c.id === clientId)?.coach_dismissed ?? {};
    for (const m of sub("missed", () => missedTargets(sr, clientId))) {
      if (m.programId !== program.id || dismissed[m.key] != null) continue;
      for (const id of m.rows) missedOf.set(id, m);
    }
  }
  const missedFor = (rowId: number) => {
    const m = missedOf.get(rowId);
    return m ? { sessions: m.sessions, fromKg: m.fromKg, best: m.best, to: m.to, weeks: m.weeks } : null;
  };
  const buildSession = (d: Day, si: number) => {
    const assignments = rowsOf(d.id);
    const videos = videoRequestsFor(assignments.map((a) => a.id));
    const rows = assignments.map((a) => {
      const logs = logsOf(a.id).sort((x, y) => x.set_number - y.set_number);
      const v = videos.get(a.id);
      // 7 days and 30 days by the calendar, as Home's Strength (23 Oct, Alex): the exercise's best estimated one-rep max
      // in the last 7 (30) days against the 7 (30) before (exerciseTrends), so a row is its share of its group on Home.
      const trendKey = `${a.exercise_id}:${a.variation_id ?? ""}`;
      const trend = trends.get(trendKey);
      // Every session of the exercise the two cells count, any programme, any gym, by the calendar: the progress pop-up.
      const history = progressFor(trendKey);
      return {
        id: a.id,
        exerciseId: a.exercise_id,
        variationId: a.variation_id ?? null,
        name: a.exercise_name ?? "Exercise",
        // Assisted by the exercise's name or its variation's (23 Oct), for the progress pop-up.
        assisted: assistedRow(a),
        sets: a.sets,
        // Sets of the coach's the client took off this session (10 Nov, Alex): the row's −1.
        removed: a.sets_removed ?? 0,
        reps: a.reps ?? "",
        kg: a.target_weight_kg,
        // The home gym and the gyms with a weight of their own (24 Nov, Alex: two test gyms read 85 kg on the hover though
        // nothing was ever set there): a gym with none follows home, so it is no figure of its own to list.
        gymKg: gyms.filter((g) => g.home || a.gym_targets?.[g.id]?.kg != null).map((g) => ({ gym: g.name, kg: a.gym_targets?.[g.id]?.kg ?? a.target_weight_kg })),
        rpe: a.rpe_target,
        tempo: a.tempo,
        rest: a.rest_seconds,
        // The coach's own fields' figures by key (2 Dec, Alex: Add a field on Exercises).
        own: { ...(a.own_values ?? {}) },
        note: a.notes,
        // Swapped: the sets belong to what they did instead (swapInfo), not to the prescription.
        logged: a.swap ? [] : logs.map((l) => ({ set: l.set_number, kg: l.weight_kg, reps: l.reps, rpe: l.rpe_actual, gym: l.gym_id != null ? gymName.get(l.gym_id) ?? null : null })),
        exerciseChat: aboutExercise.get(a.id) ?? [],
        pb: a.swap ? null : bests.get(a.id) ?? null,
        swapInfo: a.swap
          ? {
              name: (a.swap.library_exercise_id != null ? libName.get(a.swap.library_exercise_id) ?? null : null) ?? a.swap.custom_name ?? "Another exercise",
              typed: a.swap.library_exercise_id == null,
              when: dayMonth(a.swap.at),
              sets: logs.map((l) => ({ set: l.set_number, kg: l.weight_kg, reps: l.reps, rpe: l.rpe_actual, gym: l.gym_id != null ? gymName.get(l.gym_id) ?? null : null })),
            }
          : null,
        video: v ? { requestId: v.id, recurring: !!v.recurring, state: (v.replied_at || (v.file_path && v.closed_at) ? "replied" : v.file_path ? "in" : "asked") as "asked" | "in" | "replied", note: v.note, reply: v.reply_note ?? null, src: v.file_path ?? null, replySrc: v.reply_file_path ?? null, media: (v.media ?? "video") as "video" | "photo", fromClient: !!v.from_client, about: v.about ?? null, clientNote: v.client_note ?? null, sentAt: v.submitted_at ?? null, repliedAt: v.replied_at ?? null, replyDurationMs: v.reply_duration_ms ?? null, replyAnnotations: v.reply_annotations ?? null } : null,
        demoClients: demoClients.get(a.exercise_id) ?? 1,
        demo: a.exercise_video_url ? { url: a.exercise_video_url, source: "library" as const } : a.demo_url ? { url: a.demo_url, source: "row" as const } : null,
        demoHidden: !!a.demo_hidden,
        history,
        // Made the main exercise already (5 Dec, makeSwapMain): the ⋯ offers it no more.
        swapMain: !!a.swap_made_main,
        swap: a.swap ? (a.swap.library_exercise_id != null ? libName.get(a.swap.library_exercise_id) ?? null : null) ?? a.swap.custom_name ?? null : null,
        alternatives: (a.alternatives ?? []).filter((x) => libName.has(x.exercise_id)).map((x) => ({ exerciseId: x.exercise_id, name: libName.get(x.exercise_id)!, note: x.note ?? "" })),
        librarySubstitutes: librarySubstitutesFor(a.exercise_id).filter((x) => libName.has(x.exercise_id)).map((x) => ({ exerciseId: x.exercise_id, name: libName.get(x.exercise_id)!, note: x.note ?? "" })),
        libraryOff: !!a.library_substitutes_off,
        libraryHidden: a.library_substitutes_hidden ?? [],
        variationLast: sub("history", () => variationLastFor(a.exercise_id, dayGymOf(d.id))),
        d7: trend?.d7 ?? null,
        d30: trend?.d30 ?? null,
        d7Since: trend?.d7Since ?? null,
        d30Since: trend?.d30Since ?? null,
        raisedFrom: sub("raised", () => raisedFromOf(a, d)),
        missed: missedFor(a.id),
      };
    });
    // Each row's own fields (2 Dec, Alex: app/lib/cardioFields.ts): a row from before, the four; any other field's figure in values.
    const cardio = cardioOf(d.id).map((c) => ({ id: c.id, name: c.name, time: c.time, pace: c.pace, incline: c.incline, distance: c.distance ?? "", fields: cardioFieldsOf(c).map((f) => ({ ...f })), values: { ...(c.values ?? {}) }, notes: c.notes, done: ticked(c.id), swap: c.swap?.name ?? null, alternatives: (c.alternatives ?? []).map((a) => ({ name: a.name, note: a.note ?? "" })) }));
    const setsPlanned = rows.reduce((t, r) => t + setsDue({ sets: r.sets, sets_removed: r.removed }), 0);
    // A swapped exercise's sets still count as done for the session.
    const setsLogged = rows.reduce((t, r) => t + r.logged.length + (r.swapInfo?.sets.length ?? 0), 0);
    const gym = rows.flatMap((r) => [...r.logged, ...(r.swapInfo?.sets ?? [])]).find((l) => l.gym)?.gym ?? null;
    // Where it was trained, for the gym's face on the session row (6 Nov, Alex).
    // By its id where a set has one: a gym deleted 30 days ago and a new one can share a name.
    const gymId = gym != null ? rowsOf(d.id).flatMap((a) => logsOf(a.id)).find((l) => l.gym_id != null)?.gym_id ?? allGymRows.find((g) => g.name === gym)?.id ?? null : null;
    // Its own time, less any time it sat ended before being continued (2 Dec, Alex).
    const duration = d.session_started_at && d.session_ended_at ? Math.round(sessionActiveMs(d) / 60000) : null;
    // The later weeks "Also delete it from" would reach (20 Oct, Alex: it offered weeks that never had this session): the same slot, nothing logged.
    const laterWeeks = laterSameSlotSessionsIn(ix, d.id)
      .map((id) => (ix.dayById.get(id) ?? getData().program_days.find((x) => x.id === id))?.week_number)
      .filter((n): n is number => n != null)
      .map((n) => n - program.start_week + 1);
    return { id: d.id, number: si + 1, name: d.label || `Session ${si + 1}`, rows, cardio, setsPlanned, setsLogged, gym, gymId, skip: d.skip_reason ?? null, duration, ended: d.session_ended_at ?? null, note: d.session_note ?? null, answers: sessionAnswers(d).map((a) => ({ label: a.label, kind: a.kind ?? "scale", value: a.value ?? null, text: a.text ?? null, unit: a.unit ?? "" })), laterWeeks, copies: freeOf(d.week_number).filter((f) => f.copy_of === d.id && f.session_started_at).map((f) => f.id) };
  };
  // A week's own (27 Nov): its sessions, duplicates and rogue sessions, and what Apply and Copy would change from it.
  const week = (weekIdx: number) => {
    const weekNumber = program.start_week + weekIdx - 1;
    const days = weekOf(weekNumber);
    const sessions = sub("sessions", () => days.map(buildSession));
    // Duplicates are built as the week's sessions are (9 Nov, Alex: "build it just like a regular session").
    const copySessions = sub("copySessions", () => freeOf(weekNumber).filter((f) => f.copy_of != null && f.session_started_at).map((f, i) => {
      // Its number is the session it copies.
      const at = days.findIndex((x) => x.id === f.copy_of);
      return { ...buildSession(f, at >= 0 ? at : i), extra: "copy" as const };
    }));
    // Rogue sessions the same (9 Nov, Alex: "pretty much like this"): what the client logged is all there is to plan, so a
    // set added as they go is no extra set.
    const rogueSessions = sub("rogueSessions", () =>
      freeOf(weekNumber)
        .filter((f) => f.copy_of == null && f.session_started_at)
        .map(buildSession)
        .map((s) => {
          const rows = s.rows.map((r) => ({ ...r, sets: Math.max(r.sets, ...r.logged.map((l) => l.set)) }));
          return { ...s, rows, setsPlanned: rows.reduce((t, r) => t + r.sets, 0), number: 0, extra: "rogue" as const };
        })
    );

    // What Apply to the rest and each session's Apply to remaining weeks would change, as their confirms read it, so
    // neither is offered when it would change nothing (23 Oct, Alex: "once I apply and there are no other changes, the
    // button disappears"). The week on screen only, a done one too while weeks are still to run.
    const applyFrom = stateOf(program) !== "past" ? sub("applyPreview", () => applyReads(sr, clientId, program, weekNumber, (i) => weeks[i - 1]?.state !== "past")) : null;
    // The weeks whose copy would change the week on screen, read as Apply to the rest reads (25 Oct, Alex: "Copy Week 3
    // here" stood over a Week 4 that was Week 3; the weights the progression had raised made the two look different). A
    // weight the progression would raise again, and a session already logged on, are no change; kg and lbs as shown.
    const copyIn = stateOf(program) !== "past" && weeks[weekIdx - 1]?.state !== "past"
      ? sub("copyIn", () => {
          const read = applyReader(sr, clientId);
          const kg: number[] = [];
          const lbs: number[] = [];
          for (const w of weeks) {
            if (w.index === weekIdx || w.trained.length === 0) continue;
            const p = read.week(program, program.start_week + w.index - 1, [weekNumber]);
            if (changedWeeks(p, false).length) kg.push(w.index);
            if (changedWeeks(p, true).length) lbs.push(w.index);
          }
          return { kg, lbs };
        })
      : null;
    return {
      weekIdx,
      sessions,
      copySessions,
      rogueSessions,
      apply: applyFrom ? { week: weekIdx, ...applyFrom } : null,
      copyIn: copyIn ? { week: weekIdx, ...copyIn } : null,
    };
  };

  // The whole draft: what every week shares, with the week asked for.
  const draft = (weekIdx: number): DraftProgram => {
    const w = week(weekIdx);
    const phase = getData().client_phases.find((p) => p.program_id === program.id) ?? null;
    const noteMeta = getClientProgramNoteMeta(clientId, program.id);
    return {
      id: program.id,
      planCtx: sub("planCtx", () => planCtxOf(clientId, sr)),
      programs,
      answersFeed: answersFeedOf(),
      name: program.name ?? "Programme",
      status: stateOf(program),
      totalWeeks: program.total_weeks,
      startWeek: program.start_week,
      phaseId: phase?.id ?? null,
      goals: phase?.objectives ?? [],
      // What the client is asked as they end a workout in this programme.
      workoutQuestions: sub("questions", () => getWorkoutQuestions(clientId, program.id)),
      // The Columns menu as the coach left it for this programme (2 Dec, Alex): exercise columns and the cardio fields.
      columns: program.table_columns ?? null,
      coachNote: phase?.client_note ?? "",
      startDate: phase?.start_week ?? null,
      endDate: phase?.end_week ?? null,
      openEnded: !!phase?.open_ended,
      weekIdx: w.weekIdx,
      liveIdx,
      weeks,
      sessions: w.sessions,
      copySessions: w.copySessions,
      rogueSessions: w.rogueSessions,
      apply: w.apply,
      copyIn: w.copyIn,
      bodyKg,
      gyms,
      allGyms,
      // What each of the coach's cardio asks, by name (2 Dec): a new row of that name starts with it.
      cardioFieldSets: sub("cardioFields", () => coachCardioFieldSets(clientId)),
      note: noteMeta ? { seen: noteMeta.seen, text: noteMeta.text, when: dayMonth(noteMeta.updatedAt) } : null,
    };
  };
  return { program, extras, weekFor, week, draft } as const;
}

// ---- Nutrition ----------------------------------------------------------------

const EMPTY = { protein: null, carbs: null, fats: null };
const STATE = { draft: "draft", now: "live", next: "scheduled", past: "past" } as const;

// The coach's goals for a phase (up to three), shown on the client's Home.
const goalsOf = (phaseId: number | null | undefined): string[] => (phaseId ? getData().client_phases.find((p) => p.id === phaseId)?.objectives ?? [] : []);

export function loadNutrition(clientId: number, params: { phase?: string }, thread: ChatThread, food: FoodRows, sr: SetRows): DraftNutrition {
  const today = localDateStr();
  const plan = getNutritionPlan(clientId);
  const stored = getStoredNutritionPlan(clientId);
  const derived = getNutritionGoalsSummary(clientId);
  const training = plan.day_targets?.training ?? { protein: derived.trainingProtein || null, carbs: derived.trainingCarbs || null, fats: derived.trainingFats || null };
  const rest = plan.day_targets?.rest ?? { protein: derived.restProtein || null, carbs: derived.restCarbs || null, fats: derived.restFats || null };

  // Every nutrition phase the client has had, is on, or has waiting: the
  // switch in the header. None at all: one client-level "Targets" sheet.
  const real = listNutritionPhases(clientId);
  const phases = real.length
    ? real.map((p) => ({
        id: p.id,
        name: p.name,
        state: STATE[p.status],
        start: p.start_week,
        end: p.end_week,
        weeks: phaseWeeks(p.start_week, p.end_week),
        training: p.nutrition?.day_targets.training ?? (p.status === "draft" ? EMPTY : stored.day_targets?.training ?? training),
        rest: p.nutrition?.day_targets.rest ?? (p.status === "draft" ? EMPTY : stored.day_targets?.rest ?? rest),
        note: p.nutrition?.coach_notes ?? (p.status === "draft" ? "" : stored.coach_notes ?? ""),
      }))
    : [{ id: 0, name: "Targets", state: "live" as const, start: null, end: null, weeks: 0, training, rest, note: plan.coach_notes ?? "" }];
  const askedPhase = Number(params.phase);
  const phase = phases.find((p) => p.id === askedPhase) ?? phases.find((p) => p.state === "live") ?? phases[0];

  const endOfWeek = (monday: string) => {
    const d = new Date(`${monday}T00:00:00`);
    d.setDate(d.getDate() + 6);
    return localDateStr(d);
  };
  // The days the client logged inside the phase on screen; with no phases,
  // the last four weeks.
  const fourWeeksBack = new Date(`${today}T00:00:00`);
  fourWeeksBack.setDate(fourWeeksBack.getDate() - 27);
  const from = phase.start ?? localDateStr(fourWeeksBack);
  const to = phase.end ? endOfWeek(phase.end) : today;
  const logged = getLoggedDays(food, clientId, from, to > today ? today : to, thread, sr);
  // The figures over the log follow 7d | 30d | Phase (23 Oct, Alex): the last 30 days by the calendar, today counting
  // as it does in the phase's, whatever phase is on screen; only what the figures read.
  const thirtyBack = new Date(`${today}T00:00:00`);
  thirtyBack.setDate(thirtyBack.getDate() - 29);
  const recent = getLoggedDays(food, clientId, localDateStr(thirtyBack), today, thread, sr).days.map((d) => ({ date: d.date, kcal: d.kcal, protein: d.protein, carbs: d.carbs, fat: d.fat, proteinTarget: d.proteinTarget }));

  return {
    id: phase.id,
    goals: goalsOf(phase.id),
    phases: phases.map((p) => ({ id: p.id, name: p.name, weeks: p.weeks, state: p.state })),
    planCtx: planCtxOf(clientId, sr),
    name: phase.name,
    status: phase.state,
    weeks: phase.weeks,
    weekIdx: phase.start && phase.end && phase.state === "live" ? phaseWeekIndex(phase.start, phase.end, today) : null,
    openEnded: !!getData().client_phases.find((p) => p.id === phase.id)?.open_ended,
    startDate: phase.start,
    endDate: phase.end,
    training: phase.training,
    rest: phase.rest,
    note: phase.note,
    waterL: stored.water_l ?? null,
    supplements: (stored.supplement_rows ?? []).map((r) => ({ id: r.id, name: r.name, quantity: r.quantity, timing: r.timing, notes: r.notes })),
    logged,
    recent,
  };
}

// ---- The rail ------------------------------------------------------------------

/** A screen of this client's that needs the coach: its name as the tabs say it (Training, Chat, Meetings…), where to
 *  open it (the first thing on it), and how many things are there. */
export type RailSpot = { screen: string; href: string; count: number };
/** spots: the screens needing the coach, in the Feed's order; total: how many things across them, the rail's number
 *  (22 Oct, Alex: a number by the name, its screens in a list under it, nothing more said in the rail). A client with no
 *  phase or programme set yet, any state, counts one on Plan. */
export type RailClient = { id: number; name: string; avatarPath: string | null; spots: RailSpot[]; total: number; /** total without a new client's set-up: what the Feed's Needs you lists for them. */ owed: number; /** What the Phases screen lists for them (2 Nov): a phase missing, a draft, an empty live phase, or no phase yet. */ phases: number; notSignedIn: boolean; /** The coach's example client (25 Nov, Alex; lib/exampleClient.ts): never owing anything (spots empty, every count 0), drawn with the grey Example pill. */ example?: boolean };

// What the coach owes, as the Feed's Needs you has it (needFrom in feedBoardData.ts); statuses are the Feed's alone.
// A call to complete is the Meetings tab's alone (2 Nov, Alex: off the Feed, "unnecessary and bulky"): its strip and its
// dot, and since 24 Nov the client's number in the rail (loadRail counts every To do row), never the Feed.
// A phase missing or empty is the Phases screen's (2 Nov, Alex: "anything phases related out of the feed"): counted apart.
const OWED = [/^week$/, /^locked$/, /^reply-\d+$/, /^reply-video-\d+$/, /^call-\d+$/, /^read-/];
const PHASE_OWED = /^(track|empty)-/;
const SCREEN_OF: Record<string, string> = { home: "Home", plan: "Plan", measurements: "Lifestyle", training: "Training", nutrition: "Nutrition", pictures: "Shape update", meetings: "Meetings", invoices: "Invoices" };
/** The screen a link opens: the chat when it carries one, else its tab, read from the address as it is now
    (/clients/1/plan, 24 Nov) or an old one (/admin/redesign/plan?client=1). */
const screenOf = (href: string) => {
  if (/[?&]chat=/.test(href)) return "Chat";
  const path = href.split(/[?#]/)[0];
  const tab = clientScreenOf(path)?.tab ?? /^\/admin\/redesign\/([a-z]+)/.exec(path)?.[1] ?? "";
  return tab === "messages" ? "Chat" : SCREEN_OF[tab] ?? "Home";
};
/** In the Feed's order (needsOf in feedBoardData.ts): a new client's set-up, the blockers (an empty live week, then a
 *  sign-in lock), then the rest oldest first; a screen sits where its first thing does. A call today is no task (2 Nov,
 *  Alex: the rail said Meetings and nothing there said what; the Feed dropped it 25 Oct); a call over and not marked
 *  completed is (complete-<id>). */
function railSpots(clientId: number, actions: HomeAction[], byId: Map<string, FeedEvent>, isNew: boolean): { spots: RailSpot[]; total: number; owed: number; phases: number } {
  const ranked: { href: string; rank: number; ms: number }[] = [];
  if (isNew) ranked.push({ href: `/clients/${clientId}/plan`, rank: -1, ms: 0 });
  const phases = (isNew ? 1 : 0) + actions.filter((a) => PHASE_OWED.test(a.id)).length;
  for (const a of actions) {
    if (!OWED.some((re) => re.test(a.id))) continue;
    ranked.push({ href: needView(clientId, a, byId).open, rank: a.id === "week" ? 0 : a.id === "locked" ? 1 : 3, ms: a.at ?? Infinity });
  }
  ranked.sort((x, y) => x.rank - y.rank || (x.ms === y.ms ? 0 : x.ms < y.ms ? -1 : 1));
  const spots: RailSpot[] = [];
  for (const r of ranked) {
    const screen = screenOf(r.href);
    const at = spots.find((s) => s.screen === screen);
    if (at) at.count++;
    else spots.push({ screen, href: r.href, count: 1 });
  }
  return { spots, total: ranked.length, owed: ranked.filter((r) => r.rank !== -1).length, phases };
}

/** The Phases screen's Needs you (2 Nov, Alex: "if anyone is missing a phase have the notification appear there just like
 *  in feed"): a new client with no phase yet, a track with no live phase (or its draft over today), a live phase with
 *  nothing in it; the Feed's rows, the Plan their way in. */
export function loadPhaseNeeds(coachId: number, chat: ChatCoachView, food: FoodRows, ck: CheckInRows, sr: SetRows): NeedRow[] {
  // The rail's read of the coach's Needs you, not a second one (4 Nov, Alex: "just a tiny bit slow"; coachNeeds.ts).
  const { byId } = coachNeeds(coachId, chat, food, ck, sr);
  const data = getData();
  const rows: NeedRow[] = [];
  for (const c of listClients(coachId)) {
    // The example client owes no phase (25 Nov, Alex; lib/exampleClient.ts).
    if (c.example) continue;
    const base = { clientId: c.id, client: c.name ?? "Client", avatarPath: c.avatar_path ?? null, time: null, words: null, since: null };
    if (listClientPhases(c.id).length === 0 && !data.training_programs.some((p) => p.client_id === c.id)) {
      rows.push({ ...base, key: `${c.id}:setup`, cat: "plan", kind: "phase", what: "No phase yet", action: "New phase", href: `/clients/${c.id}/plan`, dismissId: null });
      continue;
    }
    for (const a of clientActions(coachId, c.id, chat, food, ck, sr)) {
      if (!PHASE_OWED.test(a.id)) continue;
      // Its track's group: `track-training` names it, `empty-…` by the tab it opens (Lifestyle's is measurements).
      const track = /^track-(lifestyle|training|nutrition)$/.exec(a.id)?.[1] ?? (a.tab === "measurements" ? "lifestyle" : a.tab);
      const cat = track === "lifestyle" || track === "training" || track === "nutrition" ? track : "plan";
      rows.push({ ...base, key: `${c.id}:${a.id}`, cat, kind: "phase", what: a.title, action: a.id.startsWith("track-") ? "Open" : "Fill in", href: needView(c.id, a, byId).open, dismissId: a.id });
    }
  }
  return rows;
}
/** The coach's join requests for the rail's pill (25 Nov, Alex): each as the Feed drew it, and the clients Accept can put
 *  one onto (only read while someone is asking). */
function joinsOf(coachId: number): { joinRequests: number; joinList: JoinRow[]; linkable: FeedBoard["linkable"]; joinFull: string | null } {
  const open = openJoinRequestsFor(coachId);
  const joinList = open.map((r) => ({ id: r.id, name: `${r.first_name} ${r.last_name}`.trim(), age: ageOf(r.birthdate), email: r.email, since: r.created_at, photo: r.image_url ?? null, phone: r.phone ?? null }));
  // A plan at its cap (5 Dec, Alex): said at the panel's head with Upgrade, so a request waiting is never a surprise.
  const cap = open.length ? clientCap(coachId) : null;
  return { joinRequests: open.length, joinList, linkable: open.length ? linkableClients(coachId) : [], joinFull: cap?.full ? capWords(cap) : null };
}

export type RailData = { clients: RailClient[]; coach: { name: string; photoPath: string | null; /** Weights shown in by default (Settings, Preferences, 27 Oct). */ units: "kg" | "lbs"; /** Settings, Business details: the one line under the logo, empty when none is set (16 Nov, the audit). */ business: string; /** Their banner in NORCOACH's place (19 Nov, Alex; lib/brandMark.ts), its width over its height. */ banner?: string; bannerRatio?: number }; isOwner: boolean; inviteReady: boolean; /** Sign-in through Clerk: New client sends an invite link, no password. */ clerk: boolean; /** Support lines not read: the company's to a coach (the Support row), every coach's to the owner (Coaches). */ supportUnread: number; /** What the coach pays Norcoach (28 Oct; lib/billing.ts): a failed payment or read-only says so in the rail. */ billing: BillingAccess; /** Subscriptions set up on the server: the Billing row shows. */ billingOn: boolean; /** Asking to join with the coach's code (18 Nov): how many, and since 25 Nov the requests themselves, behind the pill next to Clients (JoinRequests.tsx), with the coach's clients never in the app that Accept can assign them to. */ joinRequests: number; joinList: JoinRow[]; linkable: FeedBoard["linkable"]; /** Their plan at its client cap while someone asks (5 Dec): its words, else null. */ joinFull?: string | null };

/** The dot trail on one client's screens (dots.ts): what the rail counts for them, each placed where it is. */
export function loadDots(clientId: number, chat: ChatCoachView, food: FoodRows, ck: CheckInRows, sr: SetRows, /** The coach's Needs you read already in hand (the rail's, so its count reads every client's To do without rebuilding it). */ read?: ReturnType<typeof coachNeeds>): DotTrail {
  const data = getData();
  const client = data.clients.find((c) => c.id === clientId);
  const dots: DotTrail = { tabs: [], training: { weeks: {}, days: [], exercises: [] }, food: {}, meetings: false, unlock: false, todo: [] };
  // The example client owes nothing (25 Nov, Alex; lib/exampleClient.ts): no dot, no To do row, no pill.
  if (!client || client.example) return dots;
  const tab = (t: DotTab) => {
    if (!dots.tabs.includes(t)) dots.tabs.push(t);
  };
  const once = <T,>(list: T[], v: T) => {
    if (!list.includes(v)) list.push(v);
  };
  /** A row of the tab's to-do strip (2 Nov, Alex): what it is, since when, and the action that does it. */
  const todo = (t: DotTab, item: Omit<TodoItem, "tab">) => {
    tab(t);
    dots.todo.push({ ...item, tab: t });
  };
  const route = (name: string, rest = "") => clientTab(name, clientId, rest);
  // A server week (week_number) to its programme's screen week.
  const programs = listPrograms(clientId);
  const placeWeek = (week: number) => {
    const p = programs.find((x) => week >= x.start_week && week < x.start_week + x.total_weeks);
    if (p) once((dots.training.weeks[p.id] ??= []), week - p.start_week + 1);
  };
  // A client with no phase or programme yet: their Plan, as the rail counts them.
  if (listClientPhases(clientId).length === 0 && !data.training_programs.some((p) => p.client_id === clientId)) {
    todo("plan", { key: "setup", kind: "setup", what: "No phase yet", words: null, since: null, action: "New phase", href: route("plan"), ref: null });
  }
  // The rail's read of the coach's Needs you, not the whole feed again for one client (4 Nov, Alex; coachNeeds.ts).
  const needs = read ?? coachNeeds(client.coach_id ?? 0, chat, food, ck, sr);
  const { byId } = needs;
  for (const a of actionsFrom(needs, client.coach_id ?? 0, clientId, chat, food, ck, sr)) {
    const open = needView(clientId, a, byId).open;
    const since = a.at != null && Number.isFinite(a.at) ? a.at : null;
    if (a.id === "week") {
      const p = getDeployedProgram(clientId);
      const index = p ? getProgramCurrentWeekIndex(p) : null;
      if (p && index != null) once((dots.training.weeks[p.id] ??= []), index);
      todo("training", { key: a.id, kind: "week", what: a.title, words: null, since: null, action: "Add sessions", href: p && index != null ? route("training", `&program=${p.id}&week=${index}`) : route("training"), ref: null });
    } else if (a.id === "locked") {
      dots.unlock = true;
      todo("home", { key: a.id, kind: "locked", what: a.title, words: null, since, action: "Unlock", href: route("home"), ref: null });
    } else if (/^reply-video-\d+$/.test(a.id)) {
      const v = data.video_requests.find((x) => x.id === Number(a.id.slice("reply-video-".length)));
      const wa = v ? data.workout_assignments.find((w) => w.id === v.assignment_id) : undefined;
      const day = wa ? data.program_days.find((d) => d.id === wa.program_day_id) : undefined;
      if (wa) once(dots.training.exercises, wa.id);
      if (day) {
        once(dots.training.days, day.id);
        placeWeek(day.week_number);
      }
      todo("training", { key: a.id, kind: "video", what: a.title.replace(/ waiting for your reply$/, ""), words: null, since, action: "Review", href: open, ref: null });
    } else if (/^call-\d+$/.test(a.id)) {
      dots.meetings = true;
      const r = (data.meeting_requests ?? []).find((x) => x.id === Number(a.id.slice("call-".length)));
      // When suits them after it, as the bar it replaces had it (9 Oct).
      todo("meetings", { key: a.id, kind: "ask-call", what: r?.when_suits?.trim() ? `Asked for a call, ${r.when_suits.trim()}` : "Asked for a call", words: r?.about?.trim() || null, since, action: "Book", href: route("meetings"), ref: r?.id ?? null });
    } else if (/^complete-\d+$/.test(a.id)) {
      dots.meetings = true;
      const id = Number(a.id.slice("complete-".length));
      // Its day where the coach is looking from, as Meetings dates it (2 Nov, Alex: a call on 2/11 in Bangkok read 1/11).
      const m = listMeetings(clientId).find((x) => x.id === id);
      todo("meetings", { key: a.id, kind: "complete-call", what: `${a.detail}${m ? `, ${dayMonth(m.date)}` : ""}, to complete`, words: null, since, action: "Mark completed", href: route("meetings", `#call-${id}`), ref: id });
    } else if (/^track-(lifestyle|training|nutrition)$/.test(a.id)) {
      // A track with nothing live now (2 Nov, Alex): on the Plan, its draft over today opened, else New phase on the track.
      const track = a.id.slice("track-".length) as PhaseTrack;
      const today = localDateStr();
      const mine = listClientPhases(clientId).filter((p) => p.track === track);
      // Its draft over today, else the next one scheduled: opened. Neither: New phase on the track.
      const open = mine.find((p) => p.draft && phaseCovers(p.start_week, p.end_week, today)) ?? mine.filter((p) => !p.draft && p.start_week > today).sort((x, y) => (x.start_week < y.start_week ? -1 : 1))[0];
      todo("plan", { key: a.id, kind: "setup", what: a.title, words: null, since: null, action: open ? "Open" : "New phase", href: route("plan"), ref: open?.id ?? null, track });
    } else if (/^empty-\d+$/.test(a.id)) {
      // A live phase with nothing in it: on its own tab, at what it lacks.
      const t = (a.tab ?? "plan") as DotTab;
      const at = t === "training" ? "sessions" : t === "nutrition" ? "targets" : "metrics";
      // Training: its programme and week named, so the click lands there whatever Training is showing.
      const ph = getData().client_phases.find((p) => p.id === Number(a.id.slice("empty-".length)));
      const pr = t === "training" && ph?.program_id ? programs.find((p) => p.id === ph.program_id) : undefined;
      const rest = pr ? `&program=${pr.id}&week=${Math.min(Math.max(getProgramCurrentWeekIndex(pr), 1), pr.total_weeks)}` : "";
      todo(t, { key: a.id, kind: "setup", what: a.title, words: null, since: null, action: t === "training" ? "Add sessions" : t === "nutrition" ? "Set targets" : "Add metrics", href: route(t, `${rest}#${at}`), ref: null });
    } else if (a.id.startsWith("read-")) {
      const t = a.eventId ? byId.get(a.eventId)?.target : undefined;
      // The thing in the store's words, its first part: "Logged food", "Wrote a note on Hypertrophy" (a session they
      // couldn't do is Activity alone, 4 Nov, Alex).
      const what = (titleParts(a.title)[0] ?? a.title).replace(/\s*\(Week \d+\)$/, "");
      const words = a.detail?.trim() || null;
      if (t?.kind === "session") {
        once(dots.training.days, t.dayId);
        placeWeek(t.week);
        todo("training", { key: a.id, kind: "read", what, words, since, action: "Read", href: open, ref: null, eventId: a.eventId ?? null });
      } else if (t?.kind === "food") {
        if (a.eventId) once((dots.food[t.date] ??= []), a.eventId);
        todo("nutrition", { key: a.id, kind: "read", what, words, since, action: "Read", href: open, ref: null, eventId: a.eventId ?? null });
      } else if (a.tab && a.tab !== "messages") {
        todo((NEED_TAB_ROUTE[a.tab] ?? a.tab) as DotTab, { key: a.id, kind: "read", what, words, since, action: "Read", href: open, ref: null, eventId: a.eventId ?? null });
      }
    }
    // reply-<id>, a message: the chat tab's own dot.
  }
  // A target not reached in 3 sessions (24 Nov, Alex: B of docs/boards/target-rule-mockup.html): a To do row on Training
  // and its dot trail (the tab, a week's card and its session asking it) alone, never through clientActions, so
  // the Feed never has it (the rail's number counts it as a To do row, 24 Nov). Every one has a figure to offer (missedTargets), the one condition
  // the cell and the ⋯ show it on too. Let go with the row's check, it goes as every row does.
  // One row a lift (24 Nov, Alex: B of docs/boards/todo-button-mockup.html, "Build B"): every session of the programme
  // asking the same lift the same figure with the same offer is one row, its sessions together (`Push, Upper`), so its
  // action is true for every part. missedTargets keeps one a session (Training's rust cell, its ⋯ and setTargetFromNow
  // find their group by its rows); one lift with two figures or two offers stays two rows.
  const dayOrder = (dayId: number) => data.program_days.find((d) => d.id === dayId)?.day_of_week ?? 0;
  const lifts = new Map<string, ReturnType<typeof missedTargets>>();
  for (const m of missedTargets(sr, clientId)) {
    if (client.coach_dismissed?.[m.key] != null) continue;
    // One week for the week card's dot, the session's dot and the link (24 Nov, review): the NOW week's row asking it,
    // the week the coach opens on, else the first row's (m.at). Every session's, merged into one row or not.
    once((dots.training.weeks[m.programId] ??= []), m.at.weekIdx);
    once(dots.training.days, m.at.dayId);
    const lift = `${m.exerciseId}:${m.variationId ?? 0}:${m.fromKg}:${m.to.kg}:${m.to.back ? "back" : "set"}`;
    const list = lifts.get(lift);
    if (list) list.push(m);
    else lifts.set(lift, [m]);
  }
  for (const list of lifts.values()) {
    list.sort((a, b) => a.at.weekIdx - b.at.weekIdx || dayOrder(a.at.dayId) - dayOrder(b.at.dayId));
    const m = list[0];
    // The longest run is the one to say: one lift's sessions are read from the newest back, so it holds every other's.
    const run = list.reduce((x, y) => (y.sessions > x.sessions ? y : x), m);
    const sessionNames = [...new Set(list.map((g) => g.at.dayName))];
    todo("training", {
      key: m.key,
      keys: list.length > 1 ? list.map((g) => g.key) : undefined,
      kind: "missed",
      what: m.name,
      words: null,
      facts: [sessionNames.join(", "), run.best ? `best ${run.best.kg} × ${run.best.reps}` : null],
      happened: `${m.fromKg} kg not reached in ${run.sessions} sessions`,
      since: null,
      action: `${m.to.back ? "Back to" : "Set to"} ${m.to.kg} kg`,
      href: route("training", `&program=${m.programId}&week=${m.at.weekIdx}#session-${m.at.dayId}-ex-${m.at.rowId}`),
      ref: m.at.rowId,
      missed: {
        parts: list.map((g) => ({ assignmentId: g.at.rowId, dayId: g.at.dayId, fromKg: g.fromKg })),
        sessionNames,
        assignmentId: m.at.rowId,
        dayId: m.at.dayId,
        fromKg: m.fromKg,
        toKg: m.to.kg,
        back: m.to.back,
        best: run.best,
        session: m.at.dayName,
        sessions: run.sessions,
        // The sessions behind it, to open on the row (25 Nov, Alex): their days and sets; the range's open top as null.
        run: run.run,
        range: { min: run.range.min, max: Number.isFinite(run.range.max) ? run.range.max : null },
      },
    });
  }
  // A failed automatic charge, once the coach has been told after its third retry (26 Nov, Alex: "Finlay is told on his
  // To do"; lib/invoiceEvents.ts chargeTodosOf): a row under Invoices, the invoice its name, what happened in rust and
  // the decline's words grey, Open landing on the invoice's row. Gone once it is paid, marked paid or refunded, or let
  // go with the row's round check (its key carries when the coach was told, so a later run comes back as a new row).
  for (const c of chargeTodosOf(clientId)) {
    if (client.coach_dismissed?.[c.key] != null) continue;
    todo("invoices", {
      key: c.key,
      kind: "charge-failed",
      what: `Invoice ${c.number}`,
      words: null,
      facts: [formatMoney(c.amount, c.currency), c.reason],
      happened: "Payment failed",
      since: Date.parse(c.toldAt) || null,
      action: "Open",
      href: route("invoices", `#invoice-${c.invoiceId}`),
      ref: c.invoiceId,
    });
  }
  // A call today is no dot (25 Oct, Alex: "this is not the calendar"): nothing is owed for it until it is over.
  return dots;
}

/** The left rail's data: every client with whether they need the coach, and the coach at the foot. */
export function loadRail(coach: { id: number; email: string; role: "coach" | "client" }, chat: ChatCoachView, food: FoodRows, ck: CheckInRows, sr: SetRows): RailData {
  // A new coach sees the welcome steps first; every redesign page reads the rail, so this is the one gate.
  if (getData().users.find((u) => u.id === coach.id)?.onboarding) redirect("/auth/coach-setup");
  // The coach's feed and every client's Needs you, read once a request and shared with the Feed, the Phases screen and
  // the dot trail (4 Nov, Alex: "just a tiny bit slow"; coachNeeds.ts). Timed as rail.feed and rail.needsYou when the
  // rail reads it first.
  const needs = coachNeeds(coach.id, chat, food, ck, sr);
  const { byId } = needs;
  const data = getData();
  const clients = sub("needsYou", () => {
    const list = listClients(coach.id);
    return list.map((c): RailClient => {
      // The example client (25 Nov, Alex; lib/exampleClient.ts): in the list, owing nothing, so no number by his name
      // and nothing in the Feed's or the Phases row's counts; never "not signed in", since there is nobody to sign in.
      if (c.example) return { id: c.id, name: c.name, avatarPath: c.avatar_path ?? null, spots: [], total: 0, owed: 0, phases: 0, notSignedIn: false, example: true };
      const user = getUserForClient(c.id);
      const isNew = listClientPhases(c.id).length === 0 && !data.training_programs.some((p) => p.client_id === c.id);
      const counted = railSpots(c.id, actionsFrom(needs, coach.id, c.id, chat, food, ck, sr), byId, isNew);
      // The number by a client is their To do count (24 Nov, Alex: "yes"; a dot on any tab is a number in the rail): the
      // Feed's Needs you as before, then the To do rows the Feed doesn't list (a call to complete, a phase owed, a target
      // not reached), each on its screen after the Feed's. A message to reply to stays counted on Chat, as it always was.
      for (const row of todoRows(loadDots(c.id, chat, food, ck, sr, needs))) {
        if (row.key === "setup" || OWED.some((re) => re.test(row.key))) continue;
        const screen = screenOf(row.href);
        const at = counted.spots.find((s) => s.screen === screen);
        if (at) at.count++;
        else counted.spots.push({ screen, href: row.href, count: 1 });
        counted.total++;
      }
      return { id: c.id, name: c.name, avatarPath: c.avatar_path ?? null, ...counted, notSignedIn: !user || (!user.clerk_user_id && (user.must_change_password || !user.password_hash)), example: false };
    });
  });
  return sub("coach", () => {
    const profile = getCoachProfile(coach.id);
    const owner = isOwner(coach);
    return { clients, coach: { name: profile?.display_name?.trim() || nameFromEmail(coach.email), photoPath: profile?.avatar_path ?? null, units: getData().users.find((u) => u.id === coach.id)?.coach_settings?.units === "lbs" ? "lbs" : "kg", business: getCoachSettings(coach.id).business?.business_name?.trim() ?? "", ...railBanner(coach.id) }, isOwner: owner, inviteReady: mailConfigured(), clerk: clerkOn(), supportUnread: supportUnreadForCoach(coach.id), billing: billingAccess(coach.id, owner), billingOn: billingOn(), ...joinsOf(coach.id) };
  });
}

/** The rail with when its read began (22 Nov, the rail drawn once by the layout): RailFrame keeps the newest of the
 *  layout's and /api/admin/rail's, so a read that started earlier never shows over one that started later.
 *  `defaultClient`: the client a client's screen shows when the address names none (pickClient's pick), so the rail
 *  marks them from the first paint, as each page did when it drew the rail itself. */
export type StampedRail = { rail: RailData; at: number; defaultClient: number };

/**
 * The rail read on its own (22 Nov, docs/rail-layout-plan.md): app/admin/redesign/layout.tsx and /api/admin/rail. The
 * coach-wide door fetches the rail needs, one after the other as the pages fetch them, then loadRail. Read as
 * "page.library" in each door: the rail's own shape there ("rail" in every one), and a path of its own is the doors'
 * to add to their lists.
 */
export async function readRail(coach: { id: number; email: string; role: "coach" | "client" }, t?: Pick<Timer, "time">): Promise<StampedRail> {
  const at = Date.now();
  const time = <T>(label: string, fn: () => T): T => (t ? t.time(label, fn) : fn());
  const chat = await time("chat", () => fetchCoachChat([coach.id], "page.library"));
  const food = await time("food", () => fetchCoachFood([coach.id], "page.library"));
  const ck = await time("checkins", () => fetchCoachCheckIns([coach.id], "page.library"));
  const sr = await time("sets", () => fetchCoachSets("page.library", [coach.id]));
  return { rail: time("rail", () => loadRail(coach, chat, food, ck, sr)), at, defaultClient: pickClient(coach.id, undefined).client?.id ?? 0 };
}

/** What a client's screens read that the rail used to carry them (22 Nov: RedesignShell's `units` and `clientPhoto`):
 *  the coach's weight unit (Settings, Preferences) and the client's face. Cheap: no door, no Needs you. */
export function railBits(coachId: number, clientId: number): { units: "kg" | "lbs"; photo: string | null } {
  return { units: getData().users.find((u) => u.id === coachId)?.coach_settings?.units === "lbs" ? "lbs" : "kg", photo: getClient(clientId)?.avatar_path ?? null };
}

/** The coach's banner for the rail (19 Nov, Alex), inside the page once read (the root layout reads it first); none, nothing. */
function railBanner(coachId: number): { banner?: string; bannerRatio?: number } {
  const { banner, bannerRatio } = coachBrand(coachId);
  return banner ? { banner, bannerRatio } : {};
}

// A coach account has an email but no name; "finlay.smith@…" reads as "Finlay Smith".
function nameFromEmail(email: string): string {
  const words = (email.split("@")[0] ?? "").split(/[._-]+/).filter(Boolean);
  return words.length ? words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ") : "Coach";
}

// ---- Measurements ---------------------------------------------------------------

export function loadMeasurements(clientId: number, params: { phase?: string }, ck: CheckInRows, sr: SetRows): DraftMeasurements {
  // The Weight line once added by itself, never used: gone here too, not only when the client opens their app
  // (22 Oct, Alex: a new client's Lifestyle showed it). Only that exact untouched line; anything set up stays.
  dropUnusedAutoWeight(ck, clientId);
  const today = localDateStr();
  // The lifestyle phase being set up: the one asked for, else whatever is running.
  const real = listLifestylePhases(clientId);
  const askedPhase = Number(params.phase);
  const live = real.find((p) => p.status === "now") ?? null;
  const selected = real.find((p) => p.id === askedPhase) ?? live ?? real[0] ?? null;
  const isLive = !!selected && selected.status === "now";
  const phases = real.length
    ? real.map((p) => ({ id: p.id, name: p.name, weeks: phaseWeeks(p.start_week, p.end_week), state: STATE[p.status] }))
    : [{ id: 0, name: "Check-ins", weeks: 0, state: "live" as const }];
  const metrics = listMetricsForPhase(clientId, selected?.id ?? null, real.length === 0 || isLive);
  const existing = new Set(metrics.map((m) => m.name.toLowerCase()));

  // The library's packs, merged by label so the coach sees one group a theme.
  const library: DraftMeasurements["library"] = [];
  for (const p of METRIC_LIBRARY) {
    let pack = library.find((x) => x.label === p.label);
    if (!pack) library.push((pack = { id: p.id, label: p.label, group: p.group, items: [] }));
    for (const i of p.items) {
      if (pack.items.some((x) => x.name.toLowerCase() === i.name.toLowerCase())) continue;
      pack.items.push({ name: i.name, unit: i.unit, already: existing.has(i.name.toLowerCase()) });
    }
  }

  // A phase that has not started has nothing logged: a blank canvas. One that
  // has ended reads back from its end.
  const started = !selected || selected.status === "now" || selected.status === "past";
  let until: string | undefined;
  if (selected?.status === "past") {
    const end = new Date(`${selected.end_week}T00:00:00`);
    end.setDate(end.getDate() + 6);
    until = localDateStr(end);
  }
  // The table's columns are the metrics tracked now (the card above), with or
  // without phases: every definition the client ever had made repeated and
  // removed columns (three Weights, an old Resting HR).
  const scope = { metrics, until };
  // The log is the phase's own (6 Oct): from its first day to its last, or
  // to today while it runs. A past phase shows its own rows under itself.
  // Without a phase, back to the client's first entry.
  const logSpan = (cadence: "daily" | "weekly" | "monthly") => {
    if (!selected) return periodsSinceFirstEntry(ck, metrics, cadence);
    const from = new Date(`${selected.start_week}T00:00:00`);
    const to = new Date(`${until ?? localDateStr()}T00:00:00`);
    const days = Math.max(0, Math.round((to.getTime() - from.getTime()) / 86400000)) + 1;
    if (cadence === "daily") return days;
    if (cadence === "weekly") return Math.ceil(days / 7);
    return (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth()) + 1;
  };
  const fmtWhen = (period: string) => {
    const days = Math.round((new Date(`${period}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 86400000);
    if (days === 0) return "today";
    if (days === -1) return "yesterday";
    if (days > -7) return `${-days} days ago`;
    return dayMonth(period);
  };
  const startsOn = selected ? dayMonth(selected.start_week) : "";
  return {
    id: selected?.id ?? 0,
    goals: goalsOf(selected?.id),
    // The coach's note to the client on this phase (21 Oct): the Note pill, as on Training.
    coachNote: selected?.client_note ?? "",
    customOrder: metricsInCustomOrder(clientId),
    phases,
    planCtx: planCtxOf(clientId, sr),
    name: selected?.name ?? "Check-ins",
    status: selected ? STATE[selected.status] : "live",
    weeks: selected ? phaseWeeks(selected.start_week, selected.end_week) : 0,
    weekIdx: selected && selected.status === "now" ? phaseWeekIndex(selected.start_week, selected.end_week, today) : null,
    openEnded: !!(selected && getData().client_phases.find((p) => p.id === selected.id)?.open_ended),
    startDate: selected?.start_week ?? null,
    endDate: selected?.end_week ?? null,
    // This phase's own days: one phase's never carry into the next.
    checkInDay: phaseCheckInDays(clientId, selected?.id ?? null).weekly,
    monthDay: phaseCheckInDays(clientId, selected?.id ?? null).monthly,
    groups: METRIC_GROUPS.map((g) => ({ key: g.key, label: g.label, tint: g.tint })),
    metrics: metrics.map((m) => {
      const g = metricGroup(m.category);
      const entries = getMetricEntries(ck, [m.id]).filter((e): e is typeof e & { value: number } => e.value != null).sort((a, b) => a.period.localeCompare(b.period));
      const last = entries[entries.length - 1];
      return { id: m.id, name: m.name, unit: m.unit, frequency: m.frequency, groupKey: g.key, groupLabel: g.label, tint: g.tint, summary: metricSummary(m), last: last ? { value: last.value, when: fmtWhen(last.period) } : null };
    }),
    library,
    daily: getLoggedValues(ck, clientId, "daily", started ? Math.min(8, logSpan("daily")) : 0, scope),
    weekly: getLoggedValues(ck, clientId, "weekly", started ? Math.min(5, logSpan("weekly")) : 0, scope),
    // The long sets are the whole phase.
    dailyLong: getLoggedValues(ck, clientId, "daily", started ? logSpan("daily") : 0, scope),
    weeklyLong: getLoggedValues(ck, clientId, "weekly", started ? logSpan("weekly") : 0, scope),
    monthly: getLoggedValues(ck, clientId, "monthly", started ? Math.min(6, logSpan("monthly")) : 0, scope),
    monthlyLong: getLoggedValues(ck, clientId, "monthly", started ? logSpan("monthly") : 0, scope),
    notStarted: !started ? (selected?.status === "draft" ? "Nothing logged yet: this phase is a draft." : `Nothing logged yet: this phase starts ${startsOn}.`) : null,
    notes: (started ? listCheckInNotes(ck, clientId, 500).filter((n) => !until || n.period <= until) : []).map((n) => ({ id: n.id, period: n.period, kind: n.kind, text: n.text })),
  };
}

// ---- Progress pictures ---------------------------------------------------------

const stampDay = (iso: string) => dayMonth(localDateStr(new Date(iso)));
const stampDayTime = dayMonthTime;

/** The notes the Shape update tab reads (quest 7): the client's Remind notes (photos-remind:<sheet>:<day>), fetched first. */
export const fetchPictureNotes = (clientId: number, path: `page.tab.${NoteTab}`) => fetchNoteKeys(clientId, { family: { prefix: "photos-remind:", suffix: "" } }, path);

export function loadPictures(clientId: number, thread: ChatThread, notes: NoteKeys, ck: CheckInRows): DraftPictures {
  // Their photos' small copies made behind the page where missing (27 Oct, Alex: Compare loading slowly).
  warmClientPhotos(clientId);
  const cadence = getPhotoCadence(clientId);
  const startDate = getPhotoStartDate(clientId);
  const slots = listPhotoSlots(clientId);
  const active = slots.filter((s) => !s.paused);
  const slotIds = slots.map((s) => s.id);
  const uploads = listPhotoUploads(slotIds);
  const today = localDateStr();

  // The sheet open today, if any angle is being asked for and the first
  // sheet date has come; then every sheet anything was sent on, newest first.
  const live = active.length > 0 ? photoSheetFor(clientId, today) : null;
  const uploaded = listPhotoPeriods(slotIds);
  const periods = live && !uploaded.includes(live) ? [live, ...uploaded].sort((a, b) => (a < b ? 1 : -1)) : uploaded;
  const uploadFor = (slotId: number, period: string) => uploads.find((u) => u.slot_id === slotId && u.period === period) ?? null;

  // The weigh-in that fell inside a sheet: the last one from the day it
  // opened up to the day the next sheet opened (or today, for the newest).
  const weights = getWeightSeriesAll(ck, clientId);
  const weightFor = (period: string, newer: string | undefined) => {
    const inside = weights.filter((w) => w.date >= period && (newer ? w.date < newer : w.date <= today));
    const last = inside[inside.length - 1];
    return last ? Math.round(last.value * 10) / 10 : null;
  };
  // No phases on an update (6 Nov, Alex): the Plan says what ran when.
  // The coach's comments on each sheet (23 Oct, Alex): their chat messages linked to it, oldest first, read only here.
  const commentsOn = new Map<string, { id: number; text: string; when: string }[]>();
  for (const m of thread.inTextOrder(clientId)) {
    if (m.sender !== "coach" || m.link?.kind !== "photos" || !m.link.period || !m.text.trim()) continue;
    const list = commentsOn.get(m.link.period) ?? [];
    list.push({ id: m.id, text: m.text.trim(), when: dayMonthTime(m.created_at) });
    commentsOn.set(m.link.period, list);
  }

  // The angles frozen on an update the client changed after it closed (12 Nov, Alex).
  const frozen = getPhotoSheetAngles(clientId);
  const sheets = periods.map((period, i) => {
    // An angle added later is not missing from the updates before it (6 Nov, Alex).
    const cells = photoSlotsOnSheet(slots, uploads, period, period === live, frozen[period])
      .map((s) => {
        const u = uploadFor(s.id, period);
        // A photo added or changed late shows the day it came in (12 Nov).
        const at = u ? (u.replaced_at ?? u.uploaded_at) : null;
        return { slotId: s.id, label: s.label, src: u?.file_path ?? null, shot: at ? stampDayTime(at) : null, shotDay: at ? stampDay(at) : null };
      });
    const inCount = cells.filter((c) => c.src).length;
    const number = periods.length - i;
    return {
      period,
      // Shape update 1, 2, 3 (6 Nov, Alex): never "Month 2" or "Week 3", whatever the rhythm.
      title: `Shape update ${number}`,
      live: period === live,
      complete: cells.length > 0 && inCount === cells.length,
      dateLabel: dayMonth(period),
      inCount,
      total: cells.length,
      cells,
      weight: weightFor(period, periods[i - 1]),
      comments: commentsOn.get(period) ?? [],
    };
  });

  // Nothing open (the last sheet is done, the next one's day hasn't come): the next sheet, on its own day, its places
  // empty, at the top of the tab where its angles are set (21 Oct, Alex). Not on the list of sheets until it opens.
  const nextSheet = active.length > 0 && !live ? nextPhotoSheet(clientId, today) : null;
  const upcoming = nextSheet
    ? {
        period: nextSheet,
        title: `Shape update ${periods.length + 1}`,
        live: false,
        complete: false,
        dateLabel: dayMonth(nextSheet),
        inCount: 0,
        total: active.length,
        cells: active.map((s) => ({ slotId: s.id, label: s.label, src: null, shot: null, shotDay: null })),
        weight: null,
        comments: [],
      }
    : null;

  // The coach has nudged the client about the open sheet today already (Remind, 21 Oct).
  const remindedToday = !!live && notes.has(`photos-remind:${live}:${today}`);

  return {
    cadence,
    startDate,
    nextSheet,
    upcoming,
    since: startDate ?? periods[periods.length - 1] ?? null,
    remindedToday,
    instructions: getPhotoInstructions(clientId) ?? "",
    slots: slots.map((s) => ({ id: s.id, label: s.label, hint: s.hint ?? "", paused: !!s.paused, count: uploads.filter((u) => u.slot_id === s.id).length })),
    sheets,
  };
}

/**
 * How many periods of a cadence reach back from today to the client's first
 * logged entry on these metrics (6 Oct: the coach sees the whole history,
 * not a window). Capped so a years-old client still loads in one go.
 */
function periodsSinceFirstEntry(ck: CheckInRows, metrics: { id: number }[], cadence: "daily" | "weekly" | "monthly"): number {
  const first = getMetricEntries(ck, metrics.map((m) => m.id))
    .map((e) => (/^\d{4}-\d{2}-\d{2}/.test(e.period) ? e.period.slice(0, 10) : /^\d{4}-\d{2}$/.test(e.period) ? `${e.period}-01` : null))
    .filter((p): p is string => !!p)
    .sort()[0];
  if (!first) return 0;
  const days = Math.max(0, Math.round((Date.parse(`${localDateStr()}T00:00:00`) - Date.parse(`${first}T00:00:00`)) / 86400000));
  return cadence === "daily" ? Math.min(730, days + 1) : cadence === "weekly" ? Math.min(104, Math.ceil(days / 7) + 1) : Math.min(24, Math.ceil(days / 30) + 1);
}

// ---- Meetings ---------------------------------------------------------------------

export function loadMeetings(clientId: number, food: FoodRows, ck: CheckInRows, sr: SetRows): DraftMeetings {
  const today = localDateStr();
  const data = getMeetingsWorkspaceData(clientId);
  // Every goal, with its live standing in a few words.
  const goals: DraftGoal[] = getGoalSummaries(food, clientId, ck, sr).map(({ goal, view, tracking }) => {
    let status = "";
    if (view.kind === "metric") {
      const figure = (view.barLabel ?? "").split(" · ")[0];
      status = `${figure} · ${view.reached ? "reached" : (view.sub ?? "").includes("on pace") ? "on pace" : (view.sub ?? "").includes("behind") ? "behind" : "tracking"}`;
    } else if (view.kind === "exercise") status = (view.right ?? "").replace(/^best /, "");
    else if (view.kind === "habit") status = `${view.segments?.done ?? 0} of ${view.segments?.total ?? 0} · ${view.tone === "green" ? "on track" : "behind"}`;
    else status = goal.done ? "done" : "";
    return { id: goal.id, text: goal.text, tone: view.tone, status, def: tracking, done: goal.done, meetingId: goal.meeting_id ?? null };
  });
  // A call over and not marked completed (2 Nov, Alex): to complete for a week after it ends, then let go (callToComplete).
  const raw = new Map(listMeetings(clientId).map((m) => [m.id, m] as const));
  const now = Date.now();
  const dismissed = getData().clients.find((c) => c.id === clientId)?.coach_dismissed ?? {};
  const withGoals = (m: (typeof data.past)[number]): DraftMeeting => {
    const r = raw.get(m.id);
    // Let go in the Feed (its round check): no longer owed here either.
    return { ...m, goals: goals.filter((g) => g.meetingId === m.id), over: !!r && callOver(r, now), toComplete: !!r && callToComplete(r, now) && !dismissed[`complete-${m.id}`] };
  };
  return {
    today,
    request: data.request,
    upcoming: data.upcoming ? withGoals(data.upcoming) : null,
    alsoScheduled: data.alsoScheduled.map(withGoals),
    past: data.past.map(withGoals),
    goals: goals.filter((g) => !g.done),
    dots: data.dots,
    others: data.others,
    lastLink: data.lastLink,
    coachTz: getCoachSettings(getData().clients.find((c) => c.id === clientId)?.coach_id ?? 0).timezone ?? null,
    // To focus on (23 Oct, lib/focus.ts): the client's current list, with their ticks.
    focus: getCoachFocus(clientId),
  };
}

// ---- Plan ------------------------------------------------------------------------

/** How far through the week it is, 0 (Monday 00:00) to 1, in server-local time. */
const intoWeek = () => {
  const now = new Date();
  return (((now.getDay() + 6) % 7) + (now.getHours() + now.getMinutes() / 60) / 24) / 7;
};

/** What the New phase dialog needs on the other tabs (10 Oct): the plan's dates, phases and programmes. */
function planCtxOf(clientId: number, sr: SetRows): Pick<DraftPlan, "today" | "thisWeek" | "phases" | "programs"> {
  // The phases and programmes alone (23 Oct, speed): the goals table getPlanData adds is the Plan tab's, never read here.
  const d = getPlanPhases(sr, clientId);
  return { today: d.today, thisWeek: d.thisWeek, phases: d.phases, programs: d.programs };
}

export function loadPlan(clientId: number, food: FoodRows, ck: CheckInRows, sr: SetRows): DraftPlan {
  const d = getPlanData(food, clientId, ck, sr);
  return {
    today: d.today,
    thisWeek: d.thisWeek,
    intoWeek: intoWeek(),
    currentPhaseName: d.currentPhaseName,
    phases: d.phases,
    programs: d.programs,
    goals: d.goals,
    goalOptions: d.goalOptions,
    mainGoal: d.mainGoal,
    mainGoalSavedAt: d.mainGoalSavedAt ? dayMonth(d.mainGoalSavedAt) : null,
    events: listClientEvents(clientId).map((e) => ({ id: e.id, kind: e.kind, title: e.title, start: e.start_date, end: e.end_date, note: e.note, byClient: e.added_by === "client", repeat: e.repeat ?? null })),
    eventCategories: listEventCategories(getData().clients.find((c) => c.id === clientId)?.coach_id ?? 0),
    // The weight goals, a lane of their own on the Events card (2 Nov, Alex: "as soon as we add a goal… on the plan tab as well").
    weightGoals: getWeightGoalViews(ck, clientId, d.today),
    faces: (() => {
      const coach = getCoachProfile(getData().clients.find((c) => c.id === clientId)?.coach_id ?? 0);
      return { client: getClient(clientId)?.avatar_path ?? null, coach: coach?.avatar_path ?? null, coachName: coach?.display_name?.trim() || "" };
    })(),
  };
}

// ---- Home ------------------------------------------------------------------------

/**
 * Where a Feed row lands in the redesign: on the very thing it is about. A
 * session opens in its programme and week and unfolds (#session-); a food
 * log opens its day in Nutrition (#day-); a programme note opens that
 * programme; an invoice opens the invoice. The rest open their tab. Null
 * for a client who deleted their account: there is nothing left to open.
 */
// ---- A Needs-you item, opened and answered (12 Oct): where a click takes
// the coach, and what a reply from it is about. Shared by Home and the Feed.
export type NeedReply = { area: string; label: string; link: MessageLink | null; focus: number | null };
export type NeedView = HomeAction & { open: string; reply: NeedReply | null };
const NEED_TAB_ROUTE: Record<string, string> = { photos: "pictures" };
const NEED_AREA: Record<string, string> = { training: "Training", nutrition: "Nutrition", measurements: "Check-in", meetings: "Meetings", messages: "Chat", invoices: "Invoice", plan: "Plan", photos: "Shape update" };
/** What the coach fixes on their side: nothing to say to the client from these. */
const NO_REPLY = new Set(["no-phase", "week", "program-ending", "locked"]);
export function needView(clientId: number, a: HomeAction, byId: Map<string, FeedEvent>): NeedView {
  const ev = a.eventId ? byId.get(a.eventId) : undefined;
  const open = a.href ?? (ev ? feedHref(ev) : null) ?? clientTab(a.tab ? NEED_TAB_ROUTE[a.tab] ?? a.tab : "home", clientId);
  if (NO_REPLY.has(a.id) || /^(complete|track|empty)-/.test(a.id)) return { ...a, open, reply: null };
  const area = NEED_AREA[a.tab ?? ""] ?? "Chat";
  // An unanswered message: the chat, at it.
  const msg = /^reply-(\d+)$/.exec(a.id);
  if (msg) return { ...a, open, reply: { area, label: a.title, link: null, focus: Number(msg[1]) } };
  // A video or photo: the reply points at the exercise it is of.
  const vid = /^reply-video-(\d+)$/.exec(a.id);
  if (vid) {
    const data = getData();
    const v = data.video_requests.find((x) => x.id === Number(vid[1]));
    const wa = v ? data.workout_assignments.find((w) => w.id === v.assignment_id) : undefined;
    return { ...a, open, reply: { area: "Training", label: a.title.replace(/ waiting for your reply$/, ""), link: wa ? { kind: "exercise", dayId: wa.program_day_id, assignmentId: wa.id } : null, focus: null } };
  }
  // Something they wrote on a session or a food day: the reply points there.
  const t = ev?.target;
  const link: MessageLink | null = t?.kind === "session" ? { kind: "session", dayId: t.dayId } : t?.kind === "food" ? { kind: "food", date: t.date } : a.id.startsWith("checkin-") ? { kind: "checkin", section: a.id === "checkin-weekly" ? "weekly" : a.id === "checkin-monthly" ? "monthly" : "daily" } : null;
  return { ...a, open, reply: { area, label: a.title, link, focus: null } };
}

export function feedHref(e: Pick<FeedEvent, "clientId" | "tab" | "category" | "target">): string | null {
  const tab = (name: string, rest = "") => clientTab(name, e.clientId, rest);
  const t = e.target;
  if (t?.kind === "gone") return null;
  // A message from the client (2 Oct): what it is about opens (its tab, its
  // day or exercise; Home when it is about nothing), with the chat over it
  // at that message (RedesignShell reads ?chat=).
  if (t?.kind === "chat") {
    // A food link is never removed and has no week (describeMessageLink's food case reads the meal for its label alone,
    // which this never shows), so it reads no food; any other link reads none either.
    const view = t.link ? (t.link.kind === "food" ? { removed: false, week: null } : describeMessageLink(noFoodRows("page.feed"), e.clientId, t.link)) : null;
    const base = t.link && view && !view.removed ? messageLinkHref(e.clientId, t.link, view.week) : tab("home");
    const [path, hash = ""] = base.split("#");
    return `${path}${path.includes("?") ? "&" : "?"}chat=${t.messageId}${hash ? `#${hash}` : ""}`;
  }
  if (t?.kind === "invoice") return `/invoices/${t.invoiceId}`;
  if (t?.kind === "food") return tab("nutrition", `#day-${t.date}`);
  if (t?.kind === "program") return tab("training", `&program=${t.programId}`);
  if (t?.kind === "session") {
    const p = listPrograms(e.clientId).find((x) => t.week >= x.start_week && t.week < x.start_week + x.total_weeks);
    return p ? tab("training", `&program=${p.id}&week=${t.week - p.start_week + 1}#session-${t.dayId}${t.rowId != null ? `-ex-${t.rowId}` : ""}`) : tab("training");
  }
  // A check-in's entry and a shape update's sheet (24 Oct, Alex: the tab's top before).
  if (t?.kind === "checkin") return tab("measurements", `#checkin-${t.section}-${t.period}`);
  if (t?.kind === "sheet") return tab("pictures", `#sheet-${t.period}`);
  if (e.category === "billing") return tab("invoices");
  const route: Record<string, string> = { photos: "pictures" };
  return tab(route[e.tab] ?? e.tab);
}

/** Activity keeps each kind's newest this many rows (the screen's filters, HomeDraft FILTERS), so a filter pages through
    its own history while the page stays bounded. */
const HOME_KIND_ROWS = HOME_KIND_ROWS_CHAT;
/** HomeDraft's filters but All, as they sort a row: a row is kept while any kind it falls in has room. */
const HOME_KINDS: ((e: { category: string; tab: string }) => boolean)[] = [
  (e) => e.category === "training",
  (e) => e.category === "nutrition",
  (e) => e.category === "measurements",
  (e) => e.category === "billing",
  (e) => e.category === "meetings" || e.tab === "meetings",
  (e) => (e.category === "messages" || e.category === "notes") && e.tab !== "meetings",
];

export function loadHome(clientId: number, chat: { coach: ChatCoachView; thread: ChatThread }, food: FoodRows, ck: CheckInRows, sr: SetRows): DraftHome {
  // The look is no longer noted here (22 Nov): a rail hover prefetches this page in full, a render no visit can be told
  // from, so the look is written once the page is on screen (visitClient, RedesignShell). The board's Since reads
  // the look this showing would make (sinceOf), so it counts from the coach's previous visit as before.
  const board = sub("board", () => getHomeBoard(clientId, chat.thread, food, ck, sr));
  // The coach's feed, built once for the panel and Activity (23 Oct, speed: it was built twice), when the panel asks
  // for it, as it did.
  const coachId = getData().clients.find((c) => c.id === clientId)?.coach_id ?? 0;
  let coachFeed: FeedEvent[] | null = null;
  const feedOnce = () => (coachFeed ??= sub("feed", () => getActivityFeed(coachId, chat.coach, food, ck, sr, { clients: [clientId], span: "all" })));
  const panel = sub("panel", () => getOverviewPanel(clientId, feedOnce, ck, sr));
  // Activity is the client's whole feed (not the newest 60 rows), so Invoices or Meetings still has its history for a
  // client who chats every day.
  // The chat's part of each kind's newest HOME_KIND_ROWS is in the tab's coach view (chat/paths.ts).
  chat.coach.need("clientTop", HOME_KIND_ROWS, clientId);
  const mine = feedOnce().filter((e) => e.clientId === clientId);
  // The calls that are over (21 Oct, the Home mockup), in Activity with the rest, by when they were: a timed call at its
  // moment in its own timezone, a call with no time at its day's noon (as the feed files a day with no time).
  const today = localDateStr();
  const callAt = (date: string, time: string, tz: string | null | undefined) => {
    if (!time) return new Date(`${date}T12:00:00`).getTime();
    const t = zonedToUtc(date, time, tz || SERVER_TZ).getTime();
    return Number.isFinite(t) ? t : new Date(`${date}T12:00:00`).getTime();
  };
  const calls = sub("calls", () => listMeetings(clientId))
    .filter((m) => m.status === "completed" || m.status === "no-show" || (m.status === "scheduled" && m.date < today))
    .map((m) => {
      const time = m.all_day ? "" : (m.time ?? "").trim();
      const at = callAt(m.date, time, m.tz);
      return {
        id: `meeting-${m.id}`,
        category: "meetings",
        // What happened and the kind of call, never its title (the coach's words) nor "not marked" (23 Oct, Alex).
        text: callThing(m),
        note: null as string | null,
        // Its start, as no call keeps when it was booked; a call with no time says All day, as the Calendar draws it.
        timeKnown: !!time,
        allDay: !time,
        mark: activityMarkOf({ category: "meetings", tab: "meetings" }),
        tab: "meetings",
        href: null as string | null,
        at,
        feed: null as FeedEvent | null,
      };
    });
  // The thing alone and the client's own words (23 Oct, Alex: "only a subheading if the client left a note or sent a
  // message"): one row a session, its cardio in it; words another row quotes already (a session's note, which the app
  // sends to the chat too) left out.
  const events = sub("activity", () => {
    const rows = [
      ...mine
        .filter((e) => !e.echo)
        .map((e) => ({ id: e.id, category: e.category as string, text: e.thing, note: activityWords(e), timeKnown: e.timeKnown, allDay: false, mark: activityMarkOf(e), tab: e.tab, href: null as string | null, at: e.at, feed: e as FeedEvent | null })),
      ...calls,
    ].sort((a, b) => b.at - a.at);
    // Each kind's newest HOME_KIND_ROWS (a row in no kind counts as one of its own); a kept row's link is read after the cut.
    const room = new Array(HOME_KINDS.length + 1).fill(0) as number[];
    return rows
      .filter((e) => {
        const kinds = HOME_KINDS.flatMap((has, i) => (has(e) ? [i] : []));
        if (!kinds.length) kinds.push(HOME_KINDS.length);
        if (!kinds.some((i) => room[i] < HOME_KIND_ROWS)) return false;
        for (const i of kinds) room[i]++;
        return true;
      })
      .map(({ feed, ...e }) => ({ ...e, href: feed ? feedHref(feed) : e.href }));
  });
  // The client's login, the same shape clientAccessAction gives, read here
  // so the App access button has it with the page (it used to fetch it
  // after every client switch: one more round trip).
  const access = sub("access", () => {
    syncClientLoginEmail(clientId);
    const user = getUserForClient(clientId);
    return {
      email: user?.email ?? null,
      signedUp: !!user && !user.must_change_password,
      mailReady: mailConfigured(),
      codes: process.env.AUTH_PROVIDER === "clerk",
      cardEmail: getClientProfile(clientId)?.email ?? null,
    };
  });
  return {
    access,
    name: panel.name,
    initial: panel.initial,
    avatarPath: panel.avatarPath,
    panel,
    ...sub("plans", () => planOf(clientId)),
    events,
    board: sub("consistencyLinks", () => withDayLinks(clientId, board)),
    // The locked app (19 Nov, Alex; app/lib/appLock.ts): the ⋯'s Open {First}'s app while it is.
    // Only for someone in the app (25 Nov, Alex: "I clicked on it, and nothing happened"): a client with no account yet
    // (a first name alone, or an invite not taken up) has nobody to open it for, so the ⋯ doesn't offer it.
    appLocked: sub("appLock", () => appLocked(clientId, food, ck, sr) && getData().users.some((u) => u.role === "client" && u.client_id === clientId && (!!u.clerk_user_id || !!u.password_hash))),
    // The example client (25 Nov): its pill and its Delete from the first frame, not once the rail has come in.
    example: !!getData().clients.find((c) => c.id === clientId)?.example,
  };
}

/** Each Consistency square a way in (7 Nov, Alex: "if i click on a square here it takes me to that training or that check
    in… or nutrition day"): the session in its programme and week, unfolded (#session-); the food day (#day-); the
    check-in's row on its rhythm (#checkin-), else the Lifestyle tab. The tabs land on them as a message's link does. */
function withDayLinks(clientId: number, board: HomeBoard): HomeBoard {
  const tab = (name: string, rest = "") => clientTab(name, clientId, rest);
  const programs = listPrograms(clientId);
  const nutrition = listClientPhases(clientId).filter((p) => p.track === "nutrition");
  const link = (d: HomeBoard["days"][number]): HomeBoard["days"][number] => {
    if (d.future) return d;
    const links: NonNullable<HomeBoard["days"][number]["links"]> = {};
    if (d.trained) {
      const s = d.session;
      const p = s ? programs.find((x) => s.week >= x.start_week && s.week < x.start_week + x.total_weeks) : undefined;
      links.trained = s && p ? tab("training", `&program=${p.id}&week=${s.week - p.start_week + 1}#session-${s.dayId}`) : tab("training");
    }
    // The log lists the days of the phase on screen, so a day of another nutrition phase opens on that phase.
    if (d.food) {
      const p = nutrition.find((x) => phaseCovers(x.start_week, x.end_week, d.date));
      links.food = tab("nutrition", `${p ? `&phase=${p.id}` : ""}#day-${d.date}`);
    }
    if (d.checkIn) links.checkIn = d.checkInAt ? tab("measurements", `${d.checkInAt.phaseId != null ? `&phase=${d.checkInAt.phaseId}` : ""}#checkin-${d.checkInAt.section}${d.checkInAt.period ? `-${d.checkInAt.period}` : ""}`) : tab("measurements");
    return { ...d, links };
  };
  return {
    ...board,
    days: board.days.map(link),
    phaseDays: board.phaseDays?.by === "day" ? { ...board.phaseDays, days: board.phaseDays.days.map(link) } : board.phaseDays,
  };
}

/** The plans the client's coach offers (an archived one only while this client is on it), the client's (23 Oct), the
    coach's currency, and the day a series billing their plan next bills (28 Oct: the picker says billing moves then). */
function planOf(clientId: number): { plans: PlanChoice[]; planId: string | null; planCurrency: string; billedNext: string | null } {
  const coachId = coachIdOfClient(clientId);
  const planId = clientPlanId(clientId);
  const plans = coachId == null ? [] : listCoachPlans(coachId, true).filter((p) => !p.archived || p.id === planId);
  const s = coachId == null ? {} : getCoachSettings(coachId);
  const planCurrency = invoicingFor(s.business ?? {}, s.invoicing ?? {}).currency;
  return { plans: plans.map((p) => ({ id: p.id, name: p.name, price: p.price ?? null, every: p.every ?? null })), planId, planCurrency, billedNext: clientPlanSeries(clientId) ? clientPlanNext(clientId) : null };
}

// ---- Messages --------------------------------------------------------------------

/**
 * Where a link in a message opens on the coach's side: the tab, and the
 * programme and week, or the day, it points at (the #part unfolds it there;
 * for an exercise, #session-DAY-ex-ROW scrolls to and marks the row).
 */
export function messageLinkHref(clientId: number, link: MessageLink, week: number | null): string {
  const tab = (name: string, rest = "") => clientTab(name, clientId, rest);
  switch (link.kind) {
    case "session":
    case "exercise": {
      const p = week == null ? null : listPrograms(clientId).find((x) => week >= x.start_week && week < x.start_week + x.total_weeks);
      const part = link.kind === "exercise" ? `#session-${link.dayId}-ex-${link.assignmentId}` : `#session-${link.dayId}`;
      return p ? tab("training", `&program=${p.id}&week=${week! - p.start_week + 1}${part}`) : tab("training");
    }
    // The meal too, when the link names one (24 Oct, Alex: it was dropped).
    case "food":
      return tab("nutrition", `#day-${link.date}${link.meal ? `-meal-${encodeURIComponent(link.meal)}` : ""}`);
    case "nutrition":
      return tab("nutrition");
    // That rhythm's log on the page with that check-in, and that sheet's row (21 Oct: both opened their tab at its top).
    case "checkin":
      return tab("measurements", `#checkin-${link.section}${link.period ? `-${link.period}` : ""}`);
    case "photos":
      return tab("pictures", link.period ? `#sheet-${link.period}` : "");
  }
}

const NO_LINK_TARGETS: DraftMessages["targets"] = { training: [], foodDays: [], nutrition: false, checkins: [], photos: false };

/** `targets` false (the coach's phone, which never links, 17 Nov): no link targets read, an empty list in their place. */
export function loadMessages(clientId: number, thread: ChatThread, food: FoodRows, opts: { targets?: boolean } = {}): DraftMessages {
  const when = dayMonthTime;
  const hrefFor = (link: MessageLink, week: number | null) => messageLinkHref(clientId, link, week);
  // Both sides, newest first: the client answers from their app.
  const all = thread.inTextOrder(clientId);
  // Each reply's quote from this chat's own messages, looked up once (17 Nov: it searched every chat's per reply).
  const byId = thread.byId(clientId);
  const seen = chatSeenTest(clientId);
  // A picture or video with no look yet gets one behind this read (25 Oct).
  const lacking = all.filter((m) => m.media_path && !m.media_thumb && (m.media_type === "image" || m.media_type === "video"));
  if (lacking.length) fillChatLooks(lacking.map((m) => ({ path: m.media_path!, type: m.media_type! })));
  const messages = all
    .filter((m) => m.text.trim() || m.media_path)
    .reverse()
    .map((m) => {
      const view = m.link ? describeMessageLink(food, clientId, m.link) : null;
      return {
        id: m.id,
        mine: m.sender === "coach",
        text: m.text.trim(),
        when: when(m.created_at),
        media: m.media_path ? { path: m.media_path, type: m.media_type ?? "image", name: m.media_name ?? null, thumb: m.media_thumb ?? null, w: m.media_w ?? null, h: m.media_h ?? null } : null,
        link: view ? { area: view.area, label: view.label, gone: view.gone, link: m.link!, href: view.removed ? undefined : hrefFor(m.link!, view.week) } : null,
        reactions: { coach: m.reactions?.coach ?? null, client: m.reactions?.client ?? null },
        pinned: !!m.pinned,
        edited: !!m.edited_at,
        seen: seen(m),
        replyTo: (() => {
          const q = m.reply_to == null ? null : chatQuoteOf(byId.get(m.reply_to));
          return q ? { id: q.id, mine: q.sender === "coach", text: q.text } : null;
        })(),
      };
    });
  // The revision the rows were read under (the view's, Step 5), never one read after them.
  return { rev: thread.rev, messages, targets: opts.targets === false ? NO_LINK_TARGETS : listMessageLinkTargets(food, clientId), avatarPath: getClient(clientId)?.avatar_path ?? null, coachAvatarPath: getCoachAvatarPath(clientId), unread: chatUnread(thread), firstUnread: chatFirstUnread(thread), lastActiveAt: clientLastActive(clientId) };
}

// ---- Invoices tab: the client's invoices as they print, and what Settings
// gives a new one (numbering, VAT, terms), with what is still missing there.
export type DraftInvoices = {
  today: string;
  /** As they print, each with what happened to it and its state (26 Nov, Alex; lib/invoiceBilling.ts). */
  invoices: InvoiceRow[];
  defaults: { currency: string; vatRate: number; taxLabel: string; pricesIncludeVat: boolean; termsDays: number; nextNumber: string };
  missing: string[];
  /** The coach's saved invoices to start from (21 Oct). */
  templates: InvoiceTemplate[];
  /** This client's recurring invoices (21 Oct). */
  repeats: ReturnType<typeof invoiceRepeatViews>;
  /** The Billing card (26 Nov, Alex: docs/boards/client-invoices-mockup.html, A): their plan, own price, the series
      billing them, how they pay, the figures; its plan.lines and canStart are the Start billing fill (28 Oct). */
  billing: BillingCard;
  /** What New invoice and its preview need (26 Nov, Alex: docs/boards/invoice-new-mockup.html, B). */
  compose: InvoiceCompose;
};

export function loadInvoices(coachId: number, clientId: number): DraftInvoices {
  const today = localDateStr();
  // A series whose day has come shows its invoice here even before the ten-minute run gets to it; the client's buzz
  // follows the same live-server rule as the timer, so who makes it never decides whether they hear of it.
  runRecurringInvoices(today, meetingRemindersOn(), clientId);
  const s = getCoachSettings(coachId);
  const b = s.business ?? {};
  const i = s.invoicing ?? {};
  const next = Math.max(1, Math.round(i.next_number ?? 1));
  const invoices = invoiceRowsFor(clientId, today);
  const eff = invoicingFor(b, i);
  const missing = [!b.business_name && "business name", !(b.address && b.city) && "address", !hasBankDetails(i, eff.country) && "bank details"].filter(Boolean) as string[];
  return {
    today,
    invoices,
    defaults: {
      currency: eff.currency,
      vatRate: eff.rate,
      taxLabel: eff.taxLabel,
      pricesIncludeVat: eff.pricesIncludeVat,
      termsDays: eff.termsDays,
      nextNumber: `${(i.number_prefix ?? "").replaceAll("{year}", today.slice(0, 4))}${String(next).padStart(4, "0")}`,
    },
    missing,
    templates: listInvoiceTemplates(coachId),
    repeats: invoiceRepeatViews(clientId),
    billing: billingCardFor(coachId, clientId, invoices),
    compose: invoiceComposeFor(coachId, clientId),
  };
}

// ---- The chat dock (12 Oct): every client's chat, for the screens that are
// not one client's. Newest word first, then those with no messages, by name.
/** unreadCount and last.media: the coach's phone (21 Oct) shows how many and what kind. last.text is the words alone,
 *  "" for a photo, video, voice message or file sent without any (`ChatLastLine` then names the kind, 22 Oct). */
export type DockChat = { id: number; name: string; avatarPath: string | null; unread: boolean; unreadCount?: number; last: { text: string; at: number; mine: boolean; media?: "image" | "video" | "audio" | "file" | null } | null };
export function loadChatDock(coach: { id: number }, dock: ChatDockView): DockChat[] {
  const clients = getData().clients.filter((c) => c.coach_id === coach.id);
  // Every client's last message and unread count from the dock's view (17 Nov, mission 2: it walked every message
  // twice a client), each as the thread's order and chatUnreadCount give them.
  const rows = chatListRows(dock, clients.map((c) => c.id));
  return clients
    .map((c) => {
      const row = rows.get(c.id);
      const m = row?.last ?? null;
      const at = m ? new Date(m.created_at.includes("T") ? m.created_at : m.created_at.replace(" ", "T")).getTime() : 0;
      const unreadCount = row?.unreadCount ?? 0;
      return { id: c.id, name: c.name, avatarPath: c.avatar_path ?? null, unread: unreadCount > 0, unreadCount, last: m ? { text: m.text.trim(), at, mine: m.sender === "coach", media: m.media_path ? m.media_type ?? "image" : null } : null };
    })
    .sort((x, y) => (y.last?.at ?? 0) - (x.last?.at ?? 0) || x.name.localeCompare(y.name));
}
