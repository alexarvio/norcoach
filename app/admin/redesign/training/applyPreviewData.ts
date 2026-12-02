import { getData } from "../../../lib/db";
import type { SetLogRow, SetRows } from "../../../lib/sets/rows";
import { MAX_SESSIONS_PER_WEEK, assignmentsForDayIn, cardioForDayIn, getAssignmentsForDay, getWeek, homeGymId, listCardioForDay, listClientGyms, trainingIndex, weekIn } from "../../../lib/queries";
import { assistedRow, coachKg, copiedWeights, freshLane, laneOfGym, lanesOf, ruleProgram, setLane, underSwap, type Source } from "../../../lib/targetRule";
import { changeCount, changedWeeks, type ApplyFig, type ApplyItem, type ApplyPreview, type ApplySession, type ApplyWeek } from "./applyShape";
import { cardioFieldsOf, cardioFigure, cardioTargetFigures, ownExerciseFigures, type CardioFieldDef } from "../../../lib/cardioFields";

/** A list of fields as one string, to tell two lists apart (key, label and unit, in order). */
const cardioFieldsKey = (defs: CardioFieldDef[]) => JSON.stringify(defs.map((f) => [f.key, f.label.trim(), f.unit.trim()]));

// What Apply to the rest (copyProgramWeek, one target week at a time) and a session's Apply to remaining weeks
// (copyProgramDayToLaterWeeks → copyProgramDay) would change in the later weeks (23 Oct, Alex: "naming nicely and
// structured the changes that we are applying"). Read only: it walks the same weeks and slots the actions do and
// compares what is there with what would land, as the Training tab shows it (a weight as the rule that writes it
// forward will leave it, a video ask going with its row), so it never names a change the action won't make. The
// week's copy leaves a session with anything logged as it is; a session's copy replaces it, logs and all, and says
// what goes. The confirm reads it (applyPreview.ts), and so does the Training tab's page read, which offers either
// apply only while it would change something (23 Oct, Alex: "once I apply and there are no other changes, the button
// disappears").

type Day = ReturnType<typeof getWeek>[number];
type Row = ReturnType<typeof getAssignmentsForDay>[number];
type Cardio = ReturnType<typeof listCardioForDay>[number];
/** A programme's weeks, as the client's calendar numbers them. */
type Span = { start_week: number; total_weeks: number };

// As the screen shows a value (loaders' weekPrint): "" and none alike, 8 and "8" alike. A weight goes as stored: the
// screen turns it into the coach's unit and rounds it there, as the Training tab does (135 lb is 61.235 kg).
const txt = (v: unknown) => (v == null ? null : String(v).trim() || null);
const num = (v: unknown) => (v == null || String(v).trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const kgv = num;
const restOf = (s: number | null) => (s == null ? null : s >= 60 && s % 60 === 0 ? `${s / 60} min` : s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s}s`);
const nameOf = (d: { label: string | null }, position: number) => txt(d.label) ?? `Session ${position}`;

/** `gone`: the sessions the copy replaces, their rows (and what was logged or asked on them) with them. */
function compare(sr: SetRows, clientId: number, gone: Set<number>) {
  sr.need("applyPreview", clientId);
  const data = getData();
  const exName = new Map(data.exercises.map((e) => [e.id, e.name] as const));
  const exById = new Map(data.exercises.map((e) => [e.id, e] as const));
  // A gym trained at once is never planned for (6 Nov, Alex).
  const gyms = listClientGyms(clientId).filter((g) => !g.once);
  const home = homeGymId(clientId);
  const awayGyms = gyms.length > 1 ? gyms.filter((g) => g.id !== home) : [];
  const dayOf = new Map(data.program_days.map((d) => [d.id, d] as const));
  const waOf = new Map(data.workout_assignments.map((w) => [w.id, w] as const));
  // This client's rows and what was logged on them, once: the page's read asks for many sessions at a time.
  const rowsOfDay = new Map<number, number[]>();
  for (const wa of data.workout_assignments) {
    if (dayOf.get(wa.program_day_id)?.client_id !== clientId) continue;
    const list = rowsOfDay.get(wa.program_day_id);
    if (list) list.push(wa.id);
    else rowsOfDay.set(wa.program_day_id, [wa.id]);
  }
  const clientRows = new Set([...rowsOfDay.values()].flat());
  const logsOf = new Map<number, SetLogRow[]>();
  for (const l of sr.logs) {
    if (!clientRows.has(l.workout_assignment_id)) continue;
    const list = logsOf.get(l.workout_assignment_id);
    if (list) list.push(l);
    else logsOf.set(l.workout_assignment_id, [l]);
  }
  const cardioOfDay = new Map<number, number[]>();
  for (const c of data.cardio_entries ?? []) {
    if (dayOf.get(c.program_day_id)?.client_id !== clientId) continue;
    const list = cardioOfDay.get(c.program_day_id);
    if (list) list.push(c.id);
    else cardioOfDay.set(c.program_day_id, [c.id]);
  }
  const clientCardio = new Set([...cardioOfDay.values()].flat());
  const cardioTicks = new Map<number, number>();
  // The ticks through the sets' door (quest 10, with the sets since 22 Nov): the client's whole (sr.need above).
  for (const l of sr.ticks) if (clientCardio.has(l.cardio_entry_id)) cardioTicks.set(l.cardio_entry_id, (cardioTicks.get(l.cardio_entry_id) ?? 0) + 1);
  const askOf = new Map<number, (typeof data.video_requests)[number]>();
  for (const r of data.video_requests) if (!askOf.has(r.assignment_id)) askOf.set(r.assignment_id, r);
  const recurring = data.video_requests.filter((r) => r.recurring && r.client_id === clientId && !r.from_client);
  // The client's sessions, rows and cardio read once for every preview (23 Oct, speed), exactly as the plain reads give them.
  const ix = trainingIndex(sr, clientId);

  // This client's rows of each exercise on planned days, where they sit: a copy reads the coach's resets off them.
  const rowsOfExercise = new Map<number, { slot: (typeof data.program_days)[number]; row: (typeof data.workout_assignments)[number] }[]>();
  for (const wa of data.workout_assignments) {
    const d = dayOf.get(wa.program_day_id);
    if (!d || d.client_id !== clientId || d.free) continue;
    const list = rowsOfExercise.get(wa.exercise_id);
    if (list) list.push({ slot: d, row: wa });
    else rowsOfExercise.set(wa.exercise_id, [{ slot: d, row: wa }]);
  }

  // The programme whose weeks hold a week of the client's, as the rule reads it (queries.ts programOverWeek; a copy its original, ruleProgram).
  const programOf = (week: number) => ruleProgram(data.training_programs.find((p) => p.client_id === clientId && week >= p.start_week && week < p.start_week + p.total_weeks), data.training_programs);

  /**
   * A copied row's weights once the rule that works them out (progressTargetFromLogs and its pass) has passed over it:
   * the same rule (lib/targetRule.ts freshLane, 24 Nov), on the copy alone. The copy carries the source's weights and
   * when they were typed, never a reset (copiedWeights), so it is worked out afresh from the coach's own figure: raised
   * by an earlier set of the same lift in the same programme inside its range, unless a reset of the coach's that stays
   * on the plan sits between them, else that figure again.
   */
  const landed = (row: Row, dest: Day): Row => {
    if (!waOf.get(row.id) || dest.free) return row;
    const copy = copiedWeights(row);
    // What stays on the plan once the copy is made: a session it replaces goes, its resets with it.
    const stays = (rowsOfExercise.get(row.exercise_id) ?? []).filter((o) => !gone.has(o.slot.id));
    const sources: Source[] = [];
    for (const [id, logs] of logsOf) {
      const wa = waOf.get(id);
      const day = wa ? dayOf.get(wa.program_day_id) : undefined;
      if (!wa || !day || wa.swap || (day.free && day.copy_of == null) || wa.exercise_id === 0 || wa.exercise_id !== row.exercise_id || day.client_id !== clientId || gone.has(day.id)) continue;
      sources.push({
        slot: day,
        row: wa,
        program: programOf(day.week_number),
        variation: wa.variation_id ?? null,
        reps: wa.reps,
        sets: logs.filter((sl) => !underSwap(wa, sl.id)).map((sl) => ({ weight_kg: sl.weight_kg, reps: sl.reps, logged_at: sl.logged_at, lane: laneOfGym(sl.gym_id, home) })),
      });
    }
    const target = { slot: dest, row: copy, program: programOf(dest.week_number), variation: copy.variation_id ?? null, reps: copy.reps };
    const assisted = assistedRow(exById.get(copy.exercise_id), copy.variation_id);
    for (const lane of lanesOf(copy, sources)) {
      const best = freshLane(target, lane, sources, stays, assisted);
      if (best !== undefined) setLane(copy, lane, best);
    }
    return copy;
  };

  /** A row's weights as the coach typed them: the figure kept beside a raise in each lane, else the weight as it is (coachKg). */
  const coachOwn = (row: Row): Row => ({
    ...row,
    target_weight_kg: coachKg(row, null),
    gym_targets: row.gym_targets && Object.fromEntries(Object.entries(row.gym_targets).map(([gym, e]) => [gym, { ...e, kg: coachKg(row, Number(gym)) }])),
  });

  /** A recurring ask on an earlier session of the same name makes the copied row one of its own (resolveRecurringVideoAsks). */
  const askRemade = (row: Row, dest: Day, label: string | null) => {
    const name = (label ?? "").trim().toLowerCase();
    if (!name) return false;
    return recurring.some((p) => {
      const pa = waOf.get(p.assignment_id);
      const pd = pa ? dayOf.get(pa.program_day_id) : undefined;
      return !!pa && !!pd && !gone.has(pd.id) && pa.exercise_id === row.exercise_id && (pd.label ?? "").trim().toLowerCase() === name && pd.week_number < dest.week_number;
    });
  };

  const push = (out: ApplyFig[], label: string, from: string | number | null, to: string | number | null, more: Partial<ApplyFig> = {}) => {
    const a = from == null ? null : String(from);
    const b = to == null ? null : String(to);
    if (a !== b) out.push({ label, from: a, to: b, ...more });
  };
  const subs = (r: Row) => (r.alternatives ?? []).filter((x) => exName.has(x.exercise_id));
  const subsWords = (r: Row) => subs(r).map((x) => exName.get(x.exercise_id)!).join(", ") || null;
  const libraryWords = (r: Row) => (r.library_substitutes_off ? "Off" : r.library_substitutes_hidden?.length ? `${r.library_substitutes_hidden.length} hidden` : "On");

  const rowFigs = (from: Row, to: Row): ApplyFig[] => {
    const out: ApplyFig[] = [];
    push(out, "Sets", num(from.sets), num(to.sets));
    push(out, "Reps", txt(from.reps), txt(to.reps));
    push(out, "kg", kgv(from.target_weight_kg), kgv(to.target_weight_kg), { kg: true });
    // Another gym's weight, only where one side has its own (else it follows the weight above).
    for (const g of awayGyms) {
      const own = (r: Row) => r.gym_targets?.[g.id]?.kg ?? null;
      if (own(from) == null && own(to) == null) continue;
      push(out, "kg", kgv(own(from) ?? from.target_weight_kg), kgv(own(to) ?? to.target_weight_kg), { kg: true, gym: g.name });
    }
    push(out, "RPE", num(from.rpe_target), num(to.rpe_target));
    push(out, "Tempo", txt(from.tempo), txt(to.tempo));
    push(out, "Rest", restOf(num(from.rest_seconds)), restOf(num(to.rest_seconds)));
    push(out, "Time", txt(from.time), txt(to.time));
    push(out, "Distance", txt(from.distance), txt(to.distance));
    // The coach's own fields (2 Dec, Alex: Add a field on Exercises), each by its name, either side's.
    const ownOf = (r: Row, key: string) => {
      const v = r.own_values && Object.prototype.hasOwnProperty.call(r.own_values, key) ? r.own_values[key] : null;
      return typeof v === "string" ? txt(v) : null;
    };
    const ownDefs = [...(to.own_fields ?? []), ...(from.own_fields ?? []).filter((f) => !(to.own_fields ?? []).some((t) => t.key === f.key))];
    for (const f of ownDefs) push(out, f.label, ownOf(from, f.key), ownOf(to, f.key));
    push(out, "Note", txt(from.notes), txt(to.notes), { words: true });
    if (JSON.stringify(subs(from).map((x) => [x.exercise_id, txt(x.note)])) !== JSON.stringify(subs(to).map((x) => [x.exercise_id, txt(x.note)]))) {
      out.push({ label: "Substitutes", from: subsWords(from), to: subsWords(to) });
    }
    const hidden = (r: Row) => JSON.stringify([!!r.library_substitutes_off, [...(r.library_substitutes_hidden ?? [])].sort((x, y) => x - y)]);
    if (hidden(from) !== hidden(to)) out.push({ label: "Library substitutes", from: libraryWords(from), to: libraryWords(to) });
    push(out, "Demo", from.demo_hidden ? "Hidden" : "Shown", to.demo_hidden ? "Hidden" : "Shown");
    return out;
  };
  const cardioFigs = (from: Cardio, to: Cardio): ApplyFig[] => {
    const out: ApplyFig[] = [];
    // What it asks (2 Dec, Alex: each cardio its own fields; app/lib/cardioFields.ts): a field put on or taken off is a
    // change of the row, then every field's figure on either side, in the order it lands (a row from before asks the four).
    const fromDefs = cardioFieldsOf(from);
    const toDefs = cardioFieldsOf(to);
    const fieldWords = (defs: CardioFieldDef[]) => defs.map((f) => f.label).join(", ") || null;
    if (cardioFieldsKey(fromDefs) !== cardioFieldsKey(toDefs)) out.push({ label: "Fields", from: fieldWords(fromDefs), to: fieldWords(toDefs) });
    for (const f of [...toDefs, ...fromDefs.filter((d) => !toDefs.some((t) => t.key === d.key))]) {
      push(out, f.label, txt(cardioFigure(from, f.key)), txt(cardioFigure(to, f.key)));
    }
    push(out, "Note", txt(from.notes), txt(to.notes), { words: true });
    const alt = (c: Cardio) => (c.alternatives ?? []).map((x) => [txt(x.name), txt(x.note)]);
    if (JSON.stringify(alt(from)) !== JSON.stringify(alt(to))) {
      const words = (c: Cardio) => (c.alternatives ?? []).map((x) => x.name.trim()).filter(Boolean).join(", ") || null;
      out.push({ label: "Substitutes", from: words(from), to: words(to) });
    }
    return out;
  };

  // What an added row brings, said with it (27 Nov, Alex: B of docs/boards/apply-changes-mockup.html): its sets, reps,
  // weight and rest, a cardio's time and pace; only what the coach filled in, each as a figure with nothing before it.
  const briefOf = (r: Row): ApplyFig[] => {
    const out: ApplyFig[] = [];
    push(out, "Sets", null, num(r.sets));
    push(out, "Reps", null, txt(r.reps));
    push(out, "kg", null, kgv(r.target_weight_kg), { kg: true });
    push(out, "Rest", null, restOf(num(r.rest_seconds)));
    for (const [label, value] of ownExerciseFigures(r)) push(out, label, null, value);
    return out;
  };
  const cardioBriefOf = (c: Cardio): ApplyFig[] => {
    const out: ApplyFig[] = [];
    // A row with its own fields: every figure filled in, in its order (a rower's Damper too); a row from before as ever.
    if (c.fields) {
      for (const [label, value] of cardioTargetFigures(c)) push(out, label, null, value);
      return out;
    }
    push(out, "Time", null, txt(c.time));
    push(out, "Pace", null, txt(c.pace));
    return out;
  };

  /** Pairs what is there with what lands, in the order it lands: the same exercise (and variation), else added / removed. */
  function pair<T>(src: T[], dest: T[], key: (x: T) => string) {
    const used = new Set<number>();
    const pairs: { src: T; dest: T | null; at: number }[] = src.map((s) => {
      const at = dest.findIndex((d, i) => !used.has(i) && key(d) === key(s));
      if (at >= 0) used.add(at);
      return { src: s, dest: at >= 0 ? dest[at] : null, at };
    });
    const removed = dest.filter((_, i) => !used.has(i));
    const kept = pairs.filter((p) => p.dest != null).map((p) => p.at);
    const reorder = kept.some((at, i) => i > 0 && at < kept[i - 1]);
    return { pairs, removed, reorder };
  }

  /** What `dest` (null: made by the copy) becomes when `src` is copied onto it, at slot `position`. */
  const session = (src: Day, dest: Day | null, position: number, logs: { sets: number; cardio: number } | null): ApplySession | null => {
    const srcRows = assignmentsForDayIn(ix, src.id);
    const srcCardio = cardioForDayIn(ix, src.id);
    const name = nameOf(src, position);
    if (!dest) return { name, was: null, added: { exercises: srcRows.length, cardio: srcCardio.length }, reorder: false, goes: null, items: [] };
    const destRows = assignmentsForDayIn(ix, dest.id);
    const destCardio = cardioForDayIn(ix, dest.id);
    const items: ApplyItem[] = [];
    const rows = pair(srcRows, destRows, (r) => `${r.exercise_id}:${r.variation_id ?? ""}:${txt(r.custom_name) ?? ""}`);
    for (const p of rows.pairs) {
      const name = p.src.exercise_name ?? "Exercise";
      if (!p.dest) items.push({ name, change: "added", figs: briefOf(p.src) });
      else {
        // A weight differs only where the coach's own numbers do (27 Oct, Alex: the client lifting heavier this week made
        // the copy land higher than the later weeks, which the coach typed after, and the confirm read that as a change of
        // theirs). The client's lifts moving a weight is the progression's doing, never a difference to apply. Each side
        // reads as the coach typed it (4 Nov, Alex): a weight the rule raised keeps the coach's own beside it (coach_kg),
        // so a raise on either side is no difference of theirs.
        const coachSide = rowFigs(coachOwn(p.dest), coachOwn(p.src)).filter((x) => x.kg);
        const figs = rowFigs(p.dest, landed(p.src, dest)).filter((x) => !x.kg || coachSide.some((k) => k.gym === x.gym));
        // An ask is the row's (videoRequestsFor), so it goes with the row the copy replaces, unless a recurring one makes it again.
        const ask = askOf.get(p.dest.id);
        if (ask) push(figs, "Video", ask.file_path ? "Sent" : "Asked", askRemade(p.src, dest, src.label) ? "Asked" : null);
        if (figs.length) items.push({ name, change: "changed", figs });
      }
    }
    for (const r of rows.removed) items.push({ name: r.exercise_name ?? "Exercise", change: "removed", figs: [] });
    const cardio = pair(srcCardio, destCardio, (c) => (txt(c.name) ?? "").toLowerCase());
    for (const p of cardio.pairs) {
      const name = txt(p.src.name) ?? "Cardio";
      if (!p.dest) items.push({ name, cardio: true, change: "added", figs: cardioBriefOf(p.src) });
      else {
        const figs = cardioFigs(p.dest, p.src);
        if (figs.length) items.push({ name, cardio: true, change: "changed", figs });
      }
    }
    for (const c of cardio.removed) items.push({ name: txt(c.name) ?? "Cardio", cardio: true, change: "removed", figs: [] });
    const was = nameOf(dest, position) !== name ? nameOf(dest, position) : null;
    const reorder = rows.reorder || cardio.reorder;
    // Replaced even when it reads the same: what the client logged on it goes all the same.
    const goes = logs && (logs.sets > 0 || logs.cardio > 0) ? logs : null;
    if (!items.length && !was && !reorder && !goes) return null;
    return { name, was, added: null, reorder, goes, items };
  };

  /** What the client logged on a session: its sets, its ticked cardio. */
  const logged = (dayId: number) => ({
    sets: (rowsOfDay.get(dayId) ?? []).reduce((t, id) => t + (logsOf.get(id)?.length ?? 0), 0),
    cardio: (cardioOfDay.get(dayId) ?? []).reduce((t, id) => t + (cardioTicks.get(id) ?? 0), 0),
  });

  /**
   * A later week as the copy finds it, slot by slot (sessionAt with create): a slot that isn't there is made, the
   * week growing to reach it, unless the week is full or has a later slot already. Returns null when nothing lands.
   */
  const weekSlots = (week: number) => {
    const days = weekIn(ix, clientId, week);
    const positions = new Set(days.map((d) => d.day_of_week));
    let count = days.length;
    let top = days.reduce((m, d) => Math.max(m, d.day_of_week), 0);
    return (position: number): { dest: Day | null; made: number[] } | null => {
      const hit = days.find((d) => d.day_of_week === position);
      if (hit) return { dest: hit, made: [] };
      // Made earlier in this walk: it lands on that new, empty session.
      if (positions.has(position)) return { dest: null, made: [] };
      if (top > position) return null;
      const made: number[] = [];
      while (top < position) {
        if (count >= MAX_SESSIONS_PER_WEEK) return null;
        top += 1;
        count += 1;
        positions.add(top);
        made.push(top);
      }
      return { dest: null, made };
    };
  };

  return { session, logged, weekSlots };
}

/** One read of the client's plan for any number of previews (the page's read asks for the week's and each session's). */
export function applyReader(sr: SetRows, clientId: number) {
  const gone = new Set<number>();
  const c = compare(sr, clientId, gone);

  /** Apply to the rest: the week `fromWeek` copied onto each of `toWeeks` (copyProgramWeek). */
  const week = (program: Span, fromWeek: number, toWeeks: number[]): ApplyPreview => {
    gone.clear();
    const source = getWeek(clientId, fromWeek);
    // Every week's landings first, so each copy is read against the sessions the whole action replaces.
    const plan: { week: number; lands: { src: Day; dest: Day | null }[] }[] = [];
    for (const week of toWeeks) {
      if (week === fromWeek || !Number.isInteger(week)) continue;
      const slot = c.weekSlots(week);
      const lands: { src: Day; dest: Day | null }[] = [];
      for (const src of source) {
        const at = slot(src.day_of_week);
        if (!at) continue;
        if (at.dest) {
          // A session the client has logged on stays as it is.
          const l = c.logged(at.dest.id);
          if (l.sets > 0 || l.cardio > 0) continue;
          gone.add(at.dest.id);
        }
        lands.push({ src, dest: at.dest });
      }
      plan.push({ week, lands });
    }
    const weeks: ApplyWeek[] = plan.map(({ week, lands }) => ({
      index: week - program.start_week + 1,
      sessions: lands.map((l) => c.session(l.src, l.dest, l.src.day_of_week, null)).filter((s): s is ApplySession => s != null),
    }));
    return { weeks };
  };

  /** A session's Apply to remaining weeks: it, as it is, into the same slot of every later week (copyProgramDayToLaterWeeks). */
  const session = (src: Day, program: Span): ApplyPreview => {
    gone.clear();
    // Every week's slot first: the sessions it replaces go, logs and all, before any copy is read.
    const slots: { week: number; at: ReturnType<ReturnType<typeof c.weekSlots>> }[] = [];
    for (let week = src.week_number + 1; week < program.start_week + program.total_weeks; week++) {
      const at = c.weekSlots(week)(src.day_of_week);
      if (at?.dest) gone.add(at.dest.id);
      slots.push({ week, at });
    }
    const weeks: ApplyWeek[] = [];
    for (const { week, at } of slots) {
      const sessions: ApplySession[] = [];
      if (at) {
        // The week grows to reach the slot: the sessions before it come empty.
        for (const p of at.made.slice(0, -1)) sessions.push({ name: `Session ${p}`, was: null, added: { exercises: 0, cardio: 0 }, reorder: false, goes: null, items: [] });
        const s = c.session(src, at.dest, src.day_of_week, at.dest ? c.logged(at.dest.id) : null);
        if (s) sessions.push(s);
      }
      weeks.push({ index: week - program.start_week + 1, sessions });
    }
    return { weeks };
  };

  return { week, session };
}

/**
 * The Training tab's read of week `weekNumber` (loadTraining): the later weeks Apply to the rest would change, and for
 * each of the week's sessions whether its own Apply to remaining weeks would change one, each in kg and in lbs as the
 * confirm shows a weight. The same reads as the confirm's, so the button is there exactly while its list has something.
 * Null when no week comes after it.
 */
export function applyReads(sr: SetRows, clientId: number, program: Span, weekNumber: number, open?: (index: number) => boolean) {
  const later: number[] = [];
  for (let w = weekNumber + 1; w < program.start_week + program.total_weeks; w++) later.push(w);
  if (!later.length) return null;
  const read = applyReader(sr, clientId);
  const rest = read.week(program, weekNumber, later);
  const sessions: Record<number, { kg: boolean; lbs: boolean; preview?: ApplyPreview }> = {};
  for (const d of getWeek(clientId, weekNumber)) {
    const p = read.session(d, program);
    const kg = changedWeeks(p, false).length > 0;
    const lbs = changedWeeks(p, true).length > 0;
    // Its confirm's list itself, so it opens on it at once (27 Nov, Alex: "the pop up of apply is quite slow to load").
    sessions[d.id] = kg || lbs ? { kg, lbs, preview: p } : { kg, lbs };
  }
  // `count`: the changes Apply would carry, each once (16 Nov, Alex), the small count on the week line's Apply. Only the
  // weeks it can reach (`open`: the later weeks that aren't over, as its confirm's targets), so a done week that differs
  // never adds to it. `preview`: the confirm's list, read here as its own read does, so the pop-up draws it at once.
  return { rest: { kg: changedWeeks(rest, false), lbs: changedWeeks(rest, true), count: { kg: changeCount(rest, false, open), lbs: changeCount(rest, true, open) }, preview: rest }, sessions };
}
