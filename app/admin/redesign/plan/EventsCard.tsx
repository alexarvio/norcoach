"use client";

import Pager from "../Pager";
import { repeatWords, WEEKDAY_LETTERS, isoWeekday } from "../../../lib/eventRepeat";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type React from "react";
import { toast } from "sonner";
import type { SaveJob } from "../useSaveQueue";
import { addClientEventAction, deleteClientEventAction, updateClientEventAction } from "../../../lib/actions";
import { Dialog, DialogClose, DialogContent, DialogDescription } from "../../../components/ui/dialog";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon, WeightGoalIcon } from "../../../components/icons";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../../components/ui/dropdown-menu";
import { MonthRange } from "../MonthRange";
import { ConfirmText, ConfirmThing } from "../ConfirmParts";
import { AddCells, chromeOf, dayPercent, EmptyLane, eventIsPast, eventLanes, EventMark, eventPlace, eventState, gridFor, LANE, LaneRow, rgbOf, standingParts, Timeline, WeightGoalMark, type Category, type PlanEvent } from "./timelineParts";
import { GOAL_COLOR, type WeightGoalView } from "../../../lib/weightGoal";
import WeightGoalDialog from "../WeightGoalDialog";
import { STATE_LABEL, stateTagStyle } from "../../phaseChrome";
import DateText from "../DateText";
import { dayMonth, logDate, logDateWidth } from "../../../lib/dayMonth";
import { EVENT_TYPES, eventTypeOf, isEventTypeId } from "../../../lib/eventTypes";
import { SepJoin } from "../Sep";
import { Fold } from "../Fold";
import { pic } from "../../../lib/pic";
import { newOnceKey } from "../../../lib/onceKey";
import { PopupTitle } from "../PopupWho";

// The New event dialog after the client's sheet and the phase dialog (10 Oct):
// a category pill in the title, category tiles with icons, the dates as pills.
const CUSTOM_ICON = "M20 12.5 12.5 20a1.5 1.5 0 0 1-2.1 0L4 13.6V4h9.6l6.4 6.4a1.5 1.5 0 0 1 0 2.1zM8 8h.01";
const iconOf = (id: string | null) => (isEventTypeId(id) ? eventTypeOf(id) : null);
/** The arrow between two dates: the pop-up's Starts → Ends, and the log's 14/10 → 5/11 (21 Oct, Alex). */
function RangeArrow() {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
export function KindIcon({ id, size = 20 }: { id: string | null; size?: number }) {
  const t = iconOf(id);
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {t?.fill && <path d={t.fill} fill="currentColor" stroke="none" opacity={0.35} />}
      <path d={t ? t.icon : CUSTOM_ICON} />
    </svg>
  );
}

// Events on the plan: what happens in the client's life that the plan has to
// live with, on the same week grid as the phases, under the same "now" line.
// A stretch (a trip, a holiday, a wedding weekend) is a bar; a moment (started
// creatine, a car accident) is a pin. As the weeks slide under the line, a
// coming event walks towards it; a past one slides off to the left, so the
// log under the grid keeps every event, newest first, for looking back.
// Real, not a draft: events and the coach's own categories save through
// the actions in lib/actions.ts and come back from the loader.

/** An events lane is a phase's track (21 Oct, Alex: the same size); the lanes, the bars and the pins are drawn in timelineParts.tsx. */
export { LANE as EV_LANE, chromeOf, rgbOf, standingParts };
export type { Category, PlanEvent };

const DAY = 86400000;
const parse = (iso: string) => new Date(`${iso}T00:00:00`);
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d: string, n: number) => {
  const x = parse(d);
  x.setDate(x.getDate() + n);
  return isoOf(x);
};
const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / DAY);

export type EventsCardProps = {
  clientId: number;
  events: PlanEvent[];
  categories: Category[];
  today: string;
  thisWeek: string;
  /** How far through this week it is, 0 to 1, from the server so both renders agree. */
  intoWeek: number;
  /** The 3 / 6 / 9 / 12 month choices. The card keeps its own choice (10 Oct), apart from the phases'. */
  windows: readonly { months: number; weeks: number }[];
  /** The Plan's save line (useSaveQueue), so its saves share the one status beside the plan's title and a failure
   *  says `Not saved | Retry` there (3 Nov, Alex: a failed save said saved). */
  save: (job: SaveJob) => void;
  /** The client's first name: an event they added says "From Alex" (21 Oct, Alex), not "From client". */
  firstName?: string;
  /** The faces for an event's "Added by" in its pop-up (24 Oct, Alex): the client's, and the coach's for "you". */
  faces?: { client: string | null; coach: string | null; coachName: string };
  /** The client's dated weight goals (2 Nov, Alex): a Weight lane of their own, first, while one is on the window. */
  weightGoals?: WeightGoalView[];
};
const EV_WIN_KEY = "rq-events-window";

export default function EventsCard({ clientId, events: serverEvents, categories: cats, today, thisWeek, intoWeek, windows, save, firstName, faces, weightGoals: serverGoals = [] }: EventsCardProps) {
  // The weight goals, copied by content as the events are, so a re-read with the same goals resets nothing.
  const goalsKey = JSON.stringify(serverGoals);
  const [goals, setGoals] = useState(serverGoals);
  const [seenGoalsKey, setSeenGoalsKey] = useState(goalsKey);
  if (seenGoalsKey !== goalsKey) {
    setSeenGoalsKey(goalsKey);
    setGoals(serverGoals);
  }
  // A goal's pop-up (WeightGoalDialog, which saves and re-reads itself): the goal clicked, or a new one from a week
  // clicked on the Weight lane (its Sunday) or from + Add. Its own state, so a goal's id never meets an event's.
  const [goalDlg, setGoalDlg] = useState<{ goal: WeightGoalView | null; by?: string } | null>(null);
  // What is on screen lives here, so a move or an edit shows the moment it is saved (20 Oct, Alex: a dragged trip
  // jumped back to its old length until the save came back). The page's re-read replaces it whenever its content changes.
  const serverKey = JSON.stringify(serverEvents);
  const [events, setEvents] = useState(serverEvents);
  const [seenKey, setSeenKey] = useState(serverKey);
  if (seenKey !== serverKey) {
    setSeenKey(serverKey);
    setEvents(serverEvents);
  }
  // Its own window, remembered in the browser; the server renders 3 months and the saved choice follows after the first paint.
  const [win, setWinState] = useState(windows[0]?.weeks ?? 13);
  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem(EV_WIN_KEY));
      if (windows.some((w) => w.weeks === saved)) Promise.resolve().then(() => setWinState(saved));
    } catch {}
  }, [windows]);
  const onWin = (w: number) => {
    setWinState(w);
    try {
      window.localStorage.setItem(EV_WIN_KEY, String(w));
    } catch {}
  };
  // ‹ › step back into the past a month at a time, Today comes back, as the Phases card above (22 Oct, Alex).
  const [back, setBack] = useState(0);
  // The timeline scrolled later inside its card wakes Today too; Today brings it back (22 Nov, Alex).
  const [away, setAway] = useState(false);
  const [home, setHome] = useState(0);
  const grid = gridFor(win, thisWeek, intoWeek, back);
  const { count, weeks } = grid;
  // Every save goes to the server in the Plan's line, which re-reads the page once it is empty; one that fails stays
  // first in line for Retry (3 Nov, Alex).
  const act = (fn: () => Promise<unknown>, said?: string) =>
    save(async () => {
      await fn();
      if (said) toast.success(said);
      return true;
    });
  const [dlg, setDlg] = useState<{ event: PlanEvent | null; /** A new one from an empty spot clicked: its day and its lane's kind. */ start?: string; kind?: string | null } | null>(null);
  // An empty spot on the grid is a way in (20 Oct, Alex): the day under the pointer in its week's column, the lane's kind.
  const addAt = (week: string, ev: React.MouseEvent<HTMLElement>, kind?: string | null) => {
    if (justDragged.current || drag) return;
    const r = ev.currentTarget.getBoundingClientRect();
    const day = Math.max(0, Math.min(6, Math.floor(((ev.clientX - r.left) / Math.max(1, r.width)) * 7)));
    setDlg({ event: null, start: addDays(week, day), kind });
  };
  // Dragging on the grid (12 Oct), as the phases: a bar moves whole, or by
  // either edge; a pin moves. Nothing saves on its own: letting go opens a
  // dialog saying what changes, and Move saves it.
  type Drag = { id: number; edge: "start" | "end" | "move"; start: string; end: string; moved: boolean; origStart: string; origEnd: string; anchor: string | null };
  const [drag, setDrag] = useState<Drag | null>(null);
  const [moveDlg, setMoveDlg] = useState<{ id: number; start: string; end: string } | null>(null);
  const justDragged = useRef(false);
  // The log folds away under the grid; open, it is ten to a page.
  const [logOpen, setLogOpen] = useState(false);
  // Drawn once opened and kept, so it can ease shut (27 Oct, Alex: "it should drop down and collapse smoothly").
  const [logMounted, setLogMounted] = useState(false);
  if (logOpen && !logMounted) setLogMounted(true);
  const [page, setPage] = useState(1);
  const first = weeks[0];
  const totalDays = count * 7;

  // The dates an event is drawn at: the drag's while it is being dragged, the
  // dialog's while the move waits for a yes, else its own.
  const live = (e: PlanEvent) => {
    const d = drag?.id === e.id ? drag : moveDlg?.id === e.id ? moveDlg : null;
    return d ? { start: d.start, end: d.end } : { start: e.start, end: e.end };
  };
  // Where an event sits on the grid (eventPlace), at the dates it is drawn at.
  const place = (e: PlanEvent) => eventPlace(live(e), first, totalDays);
  // The day under the pointer, on the grid's first lanes (every row is as wide).
  const lanesRef = useRef<HTMLDivElement>(null);
  const dayAt = (clientX: number) => {
    const el = lanesRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return addDays(first, Math.max(0, Math.min(totalDays - 1, Math.floor(((clientX - r.left) / r.width) * totalDays))));
  };
  const beginDrag = (ev: React.PointerEvent, e: PlanEvent, edge: Drag["edge"]) => {
    if (ev.button !== 0 && ev.pointerType === "mouse") return;
    ev.preventDefault();
    ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    setDrag({ id: e.id, edge, start: e.start, end: e.end, moved: false, origStart: e.start, origEnd: e.end, anchor: edge === "move" ? dayAt(ev.clientX) : null });
  };
  const moveDrag = (ev: React.PointerEvent) => {
    if (!drag) return;
    const day = dayAt(ev.clientX);
    if (!day) return;
    setDrag((d) => {
      if (!d) return d;
      let next = d;
      if (d.edge === "move" && d.anchor) {
        const delta = daysBetween(d.anchor, day);
        next = { ...d, start: addDays(d.origStart, delta), end: addDays(d.origEnd, delta) };
      } else if (d.edge === "start") next = { ...d, start: day <= d.end ? day : d.end };
      else next = { ...d, end: day >= d.start ? day : d.start };
      return { ...next, moved: d.moved || next.start !== d.start || next.end !== d.end };
    });
  };
  const endDrag = (ev: React.PointerEvent) => {
    if (!drag) return;
    (ev.currentTarget as HTMLElement).releasePointerCapture(ev.pointerId);
    const d = drag;
    setDrag(null);
    if (d.moved) {
      justDragged.current = true;
      setTimeout(() => (justDragged.current = false), 300);
    }
    if (d.start === d.origStart && d.end === d.origEnd) return;
    setMoveDlg({ id: d.id, start: d.start, end: d.end });
  };
  // One row a category (10 Oct), only for the categories with something on the
  // grid, in the app's kind order; an event with no category rows last as
  // "Event". Within a row, overlapping events stack into lanes; a pin's label
  // needs room too (eventLanes).
  const onGrid = events.filter((e) => place(e).visible).sort((a, b) => (a.start < b.start ? -1 : 1));
  // A pin's label needs room to its right: measured against the grid, so
  // the reach is what the label takes on this screen, not a guess.
  const [gridPx, setGridPx] = useState(0);
  useEffect(() => {
    const el = lanesRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => setGridPx(entries[0]?.contentRect.width ?? 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const dayPx = gridPx > 0 ? gridPx / totalDays : 9;
  const { groups, laneOf } = eventLanes(onGrid, cats, dayPx);
  // The Weight lane (2 Nov, Alex; mockup C): only while a goal or its dashed path is on the window, never an empty
  // lane. The planned path runs from each goal's start to its date, so milestones chain into one route; a dot marks
  // where a route begins (a goal that doesn't start on another's date).
  const goalsOnGrid = goals.filter((g) => eventPlace({ start: g.startDate, end: g.byDate }, first, totalDays).visible);
  const goalRoute = goalsOnGrid.map((g) => ({
    id: g.id,
    x1: dayPercent(g.startDate, first, totalDays),
    x2: dayPercent(g.byDate, first, totalDays),
    settled: g.settled,
    fresh: !goals.some((o) => o.id !== g.id && o.byDate === g.startDate),
  }));
  const goalPins = goalsOnGrid.filter((g) => g.byDate >= first && daysBetween(first, g.byDate) < totalDays);
  // One goal at a time (2 Nov, Alex): while one runs, the way in opens it to edit; no second one.
  const runningGoal = goals.find((g) => !g.settled) ?? null;
  const addGoalAt = (week: string) => {
    if (justDragged.current || drag) return;
    // That week's Sunday when it is a week or more away (a goal needs one); else no day yet.
    const sunday = addDays(week, 6);
    setGoalDlg({ goal: null, by: daysBetween(today, sunday) >= 7 ? sunday : undefined });
  };
  // The log keeps only what is over (21 Oct, Alex): what is on or coming is on the grid above.
  // The latest ended first, so a supplement stopped last week sits above a trip that ended a month ago.
  const listed = events
    .filter((e) => e.end < today)
    .sort((a, b) => (a.end !== b.end ? (a.end > b.end ? -1 : 1) : a.start > b.start ? -1 : 1));
  const PAGE = 10;
  const pages = Math.max(1, Math.ceil(listed.length / PAGE));
  const at = Math.min(page, pages);
  const from = (at - 1) * PAGE;
  const onPage = listed.slice(from, from + PAGE);

  return (
    // As the Phases above (20 Oct, Alex): the heading on the page, the grid and its log in one white card.
    <section className="pln-section">
      <div className="rn-card-head">
        <h2>Timeline</h2>
        <div className="rq-ev-tools">
          <div className="rq-pan" role="group" aria-label="Move the events in time">
            <button type="button" className="rd-btn ghost" onClick={() => setBack((b) => b + 4)} aria-label="Earlier" title="Earlier">
              <ChevronLeftIcon />
            </button>
            {/* Always there, so the arrows never move under the pointer; at today it rests, greyed. */}
            <button type="button" className="rd-btn ghost rq-today" disabled={back === 0 && !away} onClick={() => { setBack(0); setHome((h) => h + 1); }}>
              Today
            </button>
            <button type="button" className="rd-btn ghost" disabled={back === 0} onClick={() => setBack((b) => Math.max(0, b - 4))} aria-label="Later" title="Later">
              <ChevronRightIcon />
            </button>
          </div>
          <div className="rd-btn-group" role="group" aria-label="Time shown">
            {windows.map((w) => (
              <button key={w.weeks} type="button" className={win === w.weeks ? "on" : ""} aria-pressed={win === w.weeks} onClick={() => (win === w.weeks ? (setBack(0), setHome((h) => h + 1)) : onWin(w.weeks))}>
                {w.months} months
              </button>
            ))}
          </div>
          {/* + Add is the choice (20 Oct, Alex: a choice that is the action itself is a menu): an event, or a weight goal
              (2 Nov, Alex), whose lane only shows once there is one. */}
          <DropdownMenu>
            <DropdownMenuTrigger className="rd-btn">
              <PlusIcon /> Add
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="pb-menu">
              <DropdownMenuItem onSelect={() => setDlg({ event: null })}>Event</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setGoalDlg({ goal: runningGoal })}>Weight goal</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="pln-card">
      {/* The same grid as the phases (timelineParts.tsx): months, the Mondays, and a row of lanes an event kind. */}
      {/* The Phases card's own width (27 Nov, Alex: "the bars that tell you the now… are not in sync"): Timeline's default,
          a width for every week on the grid with the three behind, so a week is as wide in both cards and NOW lines up. */}
      <Timeline grid={grid} onAway={setAway} home={home} weekNumbers={false} onStep={(n) => setBack((b) => Math.max(0, b - n))}>
        {/* Weight goals first, a lane of their own (2 Nov, Alex): the target in lifestyle beige, the planned path dashed
            along its middle, a pin on each goal's date. Never the events' lanesRef: the events keep their own. */}
        {goalsOnGrid.length > 0 && (
          <LaneRow grid={grid} lanes={1} events icon={<WeightGoalIcon size={16} />} color={GOAL_COLOR} label="Weight">
            {!runningGoal && <AddCells grid={grid} lanes={1} label={(w) => `New weight goal in the week of ${dayMonth(w)}`} onAdd={(w) => addGoalAt(w)} />}
            <svg className="rq-goal-path" aria-hidden="true">
              {goalRoute.map((s) => (
                <g key={s.id} className={s.settled ? "past" : undefined}>
                  <line x1={`${s.x1}%`} y1="50%" x2={`${s.x2}%`} y2="50%" />
                  {s.fresh && <circle cx={`${s.x1}%`} cy="50%" r="3" />}
                </g>
              ))}
            </svg>
            {goalPins.map((g) => (
              <WeightGoalMark key={g.id} goal={g} left={dayPercent(g.byDate, first, totalDays)} flip={dayPercent(g.byDate, first, totalDays) > ((grid.shift + win * 0.82) / grid.count) * 100} onOpen={() => setGoalDlg({ goal: g })} />
            ))}
          </LaneRow>
        )}
        {groups.length === 0 && (
          <LaneRow grid={grid} lanes={1} events gridRef={lanesRef}>
            <AddCells grid={grid} lanes={1} label={(w) => `New event in the week of ${dayMonth(w)}`} onAdd={(w, ev) => addAt(w, ev)} />
            <EmptyLane grid={grid} onAdd={() => setDlg({ event: null })} />
          </LaneRow>
        )}
        {groups.map((g, gi) => (
          <LaneRow key={g.id ?? "none"} grid={grid} lanes={g.laneCount} events icon={<KindIcon id={g.id} size={16} />} color={g.chrome.ink} label={g.chrome.label} gridRef={gi === 0 ? lanesRef : undefined} onDragMove={moveDrag} onDragEnd={endDrag}>
            <AddCells grid={grid} lanes={g.laneCount} label={(w) => `New ${g.chrome.label.toLowerCase()} in the week of ${dayMonth(w)}`} onAdd={(w, ev) => addAt(w, ev, g.id)} />
            {g.events.map((e) => (
              <EventMark
                key={e.id}
                e={e}
                at={live(e)}
                place={place(e)}
                lane={laneOf.get(e.id) ?? 0}
                today={today}
                cats={cats}
                // A past one has no handles: it can't be moved or stretched (a pin's edges are never drawn).
                drag={eventIsPast(e, today) ? undefined : { dragging: drag?.id === e.id, onBody: (ev) => beginDrag(ev, e, "move"), onStart: (ev) => beginDrag(ev, e, "start"), onEnd: (ev) => beginDrag(ev, e, "end") }}
                onOpen={() => {
                  if (justDragged.current || drag) return;
                  setDlg({ event: e });
                }}
              />
            ))}
          </LaneRow>
        ))}
      </Timeline>

      {/* ---- The log: the events that are over, nothing else (21 Oct, Alex). */}
      <div className={`rq-evlog${logOpen ? " open" : ""}`}>
        <div className="rq-evlog-head">
          <button type="button" className="rq-evlog-toggle" onClick={() => setLogOpen((o) => !o)} aria-expanded={logOpen}>
            <span className="rd-eyebrow">Log</span>
            <Fold open={logOpen} />
          </button>
        </div>
        <div className={`rq-evlog-fold${logOpen ? " open" : ""}`} aria-hidden={!logOpen} inert={!logOpen}>
        <div className="rq-evlog-clip">
        {!logMounted ? null : listed.length === 0 ? (
          <p className="rq-evlog-empty">None yet</p>
        ) : (
          // With more than a page, the rows keep a full page's height (21 Oct, Alex: the last page made the screen jump;
          // .rd-steady): a row is 53px with its hairline, the one list row (6 Nov, Alex), over 12px of room.
          // The date column only as wide as the log needs (21 Oct, Alex: too much empty room): a range's two dates, else one.
          <div
            className={`rd-rows${pages > 1 ? " rd-steady" : ""}`}
            style={{ "--ev-start": `${logDateWidth(listed.map((e) => e.start))}px`, "--ev-end": listed.some((e) => e.repeat || e.start !== e.end) ? `${logDateWidth(listed.filter((e) => e.repeat || e.start !== e.end).map((e) => e.repeat?.until ?? e.end))}px` : "0px", "--ev-arrow": listed.some((e) => e.repeat || e.start !== e.end) ? "30px" : "0px", ...(pages > 1 ? { "--log-rows": PAGE, "--log-row": "53px", "--log-head": "12px" } : {}) } as React.CSSProperties}
          >
            {onPage.map((e) => {
              const k = chromeOf(cats, e.kind);
              return (
                <div key={e.id} className="rd-row">
                  <button type="button" className="rd-row-main rq-evrow" onClick={() => setDlg({ event: e })}>
                    {/* The dates in columns (27 Oct, Alex: "the items centred in columns so they follow harmony"): every start
                        under every start, the faint arrows under each other, every end under every end; a day alone keeps the
                        start column. Then who added it, their face. */}
                    <span className="rq-evrow-when">
                      <span className="rd-logdate">{logDate(e.start)}</span>
                      {(e.repeat || e.start !== e.end) && (
                        <>
                          <i aria-hidden="true">
                            <RangeArrow />
                          </i>
                          <span className="rd-logdate">{e.repeat && !e.repeat.until ? "no end" : logDate(e.repeat?.until ?? e.end)}</span>
                        </>
                      )}
                    </span>
                    <span className="rq-evrow-face" title={`Added by ${e.byClient ? firstName || "the client" : "you"}`}>
                      {(e.byClient ? faces?.client : faces?.coach) ? (
                        // eslint-disable-next-line @next/next/no-img-element -- an upload served by the app's own route
                        <img src={pic((e.byClient ? faces?.client : faces?.coach)!, 96)} alt="" />
                      ) : (
                        ((e.byClient ? firstName : faces?.coachName) || "?").charAt(0).toUpperCase()
                      )}
                    </span>
                    {/* Its kind as its icon in its colour, right before the title (27 Oct, Alex: a category in a log is its icon,
                        as Activity draws it; pills are for states). Then the title, its repeat days and its note right after it
                        (21 Oct, Alex), so every row is one line high (the log keeps one height). */}
                    <span className="rq-evrow-kind" style={{ color: k.ink }} title={k.label}>
                      <KindIcon id={e.kind} size={16} />
                    </span>
                    <span className="rq-evrow-main">
                      <b>{e.title}</b>
                      {(e.repeat || e.note) && (
                        <span className="rq-evrow-note">
                          <SepJoin parts={[e.repeat ? repeatWords(e.repeat, { until: false }) : null, e.note || null]} />
                        </span>
                      )}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
        </div>
        </div>
      </div>
      </div>
      {/* The log's pager floats under the card, not in it (21 Oct, Alex). */}
      {logOpen && <Pager page={at} pages={pages} from={from} shown={onPage.length} total={listed.length} label="Log pages" onPage={setPage} />}

      {/* Let go after a drag: what changes, and a yes before it saves. */}
      <Dialog open={!!moveDlg} onOpenChange={(o) => !o && setMoveDlg(null)}>
        {moveDlg && events.find((e) => e.id === moveDlg.id) && (
          <MoveEventDialog
            event={events.find((e) => e.id === moveDlg.id)!}
            start={moveDlg.start}
            end={moveDlg.end}
            today={today}
            cats={cats}
            onCancel={() => setMoveDlg(null)}
            onSave={() => {
              const e = events.find((x) => x.id === moveDlg.id)!;
              const { start, end } = moveDlg;
              // On screen at its new dates at once; the save follows (20 Oct, Alex: it jumped back for a second).
              setEvents((prev) => prev.map((x) => (x.id === e.id ? { ...x, start, end } : x)));
              setMoveDlg(null);
              act(() => updateClientEventAction(clientId, e.id, { kind: e.kind, title: e.title, start, end, note: e.note }), `${e.title}: ${start === end ? dayMonth(start) : `${dayMonth(start)} → ${dayMonth(end)}`}`);
            }}
          />
        )}
      </Dialog>

      <Dialog open={!!dlg} onOpenChange={(o) => !o && setDlg(null)}>
        {dlg && (
          <EventDialog
            today={today}
            event={dlg.event}
            cats={cats}
            firstName={firstName}
            faces={faces}
            initialStart={dlg.start}
            initialKind={dlg.kind}
            readOnly={!!dlg.event && eventIsPast(dlg.event, today)}
            onSave={(v) => {
              const was = dlg.event;
              // An edit shows at once, as a move does; a new one comes with the page's re-read (it needs its id).
              if (was) setEvents((prev) => prev.map((x) => (x.id === was.id ? { ...x, ...v } : x)));
              // A new one's one-time key (6 Nov), made with the tap, so its retry goes with it.
              const onceKey = was ? undefined : newOnceKey();
              setDlg(null);
              act(() => (was ? updateClientEventAction(clientId, was.id, v) : addClientEventAction(clientId, v, onceKey)), `Event: ${v.title}`);
            }}
            onDelete={() => {
              const was = dlg.event!;
              setEvents((prev) => prev.filter((x) => x.id !== was.id));
              setDlg(null);
              act(() => deleteClientEventAction(clientId, was.id), "Event removed");
            }}
          />
        )}
      </Dialog>

      <Dialog open={!!goalDlg} onOpenChange={(o) => !o && setGoalDlg(null)}>
        {goalDlg && (
          <WeightGoalDialog clientId={clientId} goal={goalDlg.goal} unit="kg" initialBy={goalDlg.by} onDone={() => setGoalDlg(null)} />
        )}
      </Dialog>
    </section>
  );
}

// ---- One event: what kind, what to call it, a moment or a stretch, and a note.
/** Also opened from the Phases overview (14 Oct), on the day clicked there. */
export function EventDialog({ today, event, cats, firstName, faces, initialStart, initialKind, readOnly = false, onSave, onDelete }: { today: string; event: PlanEvent | null; cats: Category[]; /** For "Added by Alex" on an event the client added. */ firstName?: string; /** Their faces (24 Oct, Alex): the client's, and the coach's for "Added by you". */ faces?: { client: string | null; coach: string | null; coachName: string }; /** A new event opens on this day. */ initialStart?: string; /** A new event from a lane: that lane's kind (null for "Event"). */ initialKind?: string | null; /** A past event: shown, not changed (20 Oct, Alex). */ readOnly?: boolean; onSave: (v: Omit<PlanEvent, "id">) => void; onDelete: () => void }) {
  // The six types the client's sheet has (10 Oct); the coach's own categories went, so both sides speak the same six.
  // A new event starts on Trip, the first tile (14 Oct), or on the kind of the lane it was clicked on (20 Oct).
  const [kind, setKind] = useState<string | null>(event ? event.kind : initialKind !== undefined ? initialKind : "trip");
  const [title, setTitle] = useState(event?.title ?? "");
  // Repeats (19 Oct, Alex: sports twice a week): on these weekdays from its start, until a day or with no end.
  const [shape, setShape] = useState<"event" | "period" | "repeat">(event?.repeat ? "repeat" : event ? (event.start === event.end ? "event" : "period") : "event");
  const [start, setStart] = useState(event?.start ?? initialStart ?? today);
  const [end, setEnd] = useState(event?.end ?? addDays(initialStart ?? today, 6));
  const [note, setNote] = useState(event?.note ?? "");
  const [days, setDays] = useState<number[]>(event?.repeat?.days ?? [isoWeekday(event?.start ?? initialStart ?? today)]);
  const [until, setUntil] = useState<string | null>(event?.repeat?.until ?? null);
  // A long note grows down to the month's last row, never further, so the pop-up keeps its height;
  // only past that does it scroll (21 Oct, Alex). Stacked on a narrow screen, it stops at 160px.
  const colsRef = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const ta = noteRef.current;
    const month = colsRef.current?.firstElementChild as HTMLElement | null;
    if (!ta || !month) return;
    ta.style.overflowY = "hidden";
    ta.style.height = "auto";
    const m = month.getBoundingClientRect();
    const t = ta.getBoundingClientRect();
    // Measured while the pop-up may still be zooming in: back to its own pixels.
    const k = m.height / (month.offsetHeight || 1) || 1;
    const room = t.top >= m.bottom ? 160 : (m.bottom - t.top) / k;
    const want = ta.scrollHeight + (ta.offsetHeight - ta.clientHeight);
    ta.style.height = `${Math.min(want, room)}px`;
    ta.style.overflowY = want > room ? "auto" : "hidden";
  }, [note, shape]);
  const toggleDay =(d: number) => setDays((xs) => (xs.includes(d) ? xs.filter((x) => x !== d) : [...xs, d].sort((a, b) => a - b)));
  const k = chromeOf(cats, kind);
  const endOk = shape === "event" || (shape === "repeat" ? until == null || until >= start : end >= start);
  // The calendar: which month shows, and which end a click sets (a period).
  const [cursor, setCursor] = useState(start.slice(0, 7));
  const [picking, setPicking] = useState<"start" | "end">("start");
  // Ink until a category is picked, then that category's colour (the calendar draws it from --npd-c; never navy).
  const cal = kind ? k : { tint: "rgba(20, 26, 36, 0.08)", ink: "#141a24", line: "#c9cfd8" };
  const calChrome = { band: cal.tint, edge: cal.ink, soft: cal.tint, line: cal.line, chipBg: cal.tint, chipInk: cal.ink, dashed: false };
  const pickAs = (which: "start" | "end", d: string) => {
    if (which === "start" || d < start) {
      setStart(d);
      if (end < d) setEnd(d);
      setPicking("end");
    } else {
      setEnd(d);
      setPicking("start");
    }
    setCursor(d.slice(0, 7));
  };
  const pick = (d: string) => {
    if (shape === "event") {
      setStart(d);
      setEnd(d);
      return;
    }
    if (shape === "repeat") {
      // The first click sets the start, the next the last day; before the start, a new start.
      if (picking === "start" || d < start) {
        setStart(d);
        if (until && until < d) setUntil(null);
        setPicking("end");
      } else {
        setUntil(d);
        setPicking("start");
      }
      setCursor(d.slice(0, 7));
      return;
    }
    pickAs(picking, d);
  };
  const ok = title.trim().length > 0 && !!start && endOk && (shape !== "repeat" || days.length > 0);
  const placeholder = isEventTypeId(kind) ? eventTypeOf(kind).placeholder : "What happened, or will";
  // Deleting asks first (20 Oct, Alex: nothing destructive on one click).
  const [confirming, setConfirming] = useState(false);
  // The category's colour on its tag and its range; ink until one is picked.
  const ink = kind ? k.ink : "#141a24";
  // With no category yet, the picked days take the coach's brand (19 Nov, Alex: "the toggles, the pop-ups, everything should be in that color").
  const pickInk = kind ? k.ink : "var(--brand, #141a24)";
  // (22 Nov: what is drawn on the brand follows --brand-ink, dark on a bright brand colour; a category's colour keeps white)
  const pickOn = kind ? "#fff" : "var(--brand-ink, #fff)";
  // Typed as well as picked (20 Oct, Alex: the dates couldn't be typed). A start past the end takes the end with it, and a repeat's last day goes, so the dates never cross.
  const typeStart = (d: string) => {
    setStart(d);
    if (end < d) setEnd(d);
    if (until && until < d) setUntil(null);
    setCursor(d.slice(0, 7));
  };
  const typeEnd = (d: string) => {
    setEnd(d);
    setCursor(d.slice(0, 7));
  };
  const typeUntil = (d: string) => {
    setUntil(d);
    setCursor(d.slice(0, 7));
  };

  if (confirming && event) {
    // A confirm pop-up (11 Nov, Alex: A of docs/boards/popup-anatomy-mockup.html): the action and the thing as a
    // question, what isn't obvious in plain words, the verb alone as the red pill.
    const named = event.title.trim();
    const who = firstName || "The client";
    return (
      <DialogContent className="dlh" role="alertdialog">
        <div className="dlh-head">
          <PopupTitle>{named ? `Delete the event “${named}”?` : chromeOf(cats, event.kind).label.toLowerCase() === "event" ? "Delete this event?" : `Delete the ${chromeOf(cats, event.kind).label.toLowerCase()} event?`}</PopupTitle>
          <DialogClose className="dlh-x" aria-label="Close">
            ✕
          </DialogClose>
        </div>
        <ConfirmThing
          name={named || (chromeOf(cats, event.kind).label === "Event" ? "Event" : `${chromeOf(cats, event.kind).label} event`)}
          facts={[named ? chromeOf(cats, event.kind).label : null, event.repeat && !event.repeat.until ? `From ${dayMonth(event.start)}` : event.start === event.end ? dayMonth(event.start) : `${dayMonth(event.start)} – ${dayMonth(event.end)}`, event.repeat ? repeatWords(event.repeat, { until: false }) : null]}
        />
        <ConfirmText>{event.repeat ? `Every day it repeats on is deleted, and ${firstName || "the client"} won’t see it on their Events any more. This can’t be undone.` : `${who} won’t see it on their Events any more. This can’t be undone.`}</ConfirmText>
        <div className="dlh-foot">
          <button type="button" className="dlh-cancel" onClick={() => setConfirming(false)} autoFocus>
            Cancel
          </button>
          <button type="button" className="dlh-danger" onClick={onDelete}>
            Delete
          </button>
        </div>
      </DialogContent>
    );
  }

  // The phase pop-up's pattern (20 Oct, Alex): title and tags, the category as tiles, a clean line for the words,
  // the month on the left with the dates typed or picked on the right, Cancel in words and one black pill.
  return (
    <DialogContent className="npd" style={{ "--npd-c": pickInk, "--npd-on": pickOn, "--npd-rgb": rgbOf(ink) } as React.CSSProperties}>
      <div className="npd-head">
        <PopupTitle className="npd-title">{event ? event.title : "New event"}</PopupTitle>
        <span className="npd-tools">
          <DialogClose className="npd-x" aria-label="Close">
            ✕
          </DialogClose>
        </span>
      </div>
      {/* No category tag over the category tiles (22 Nov, Alex: "having the 8 options there is enough"). An existing
          event wears its state as a phase does (16 Nov, Alex, the audit: §10.2, STATE_TAG): Live, Scheduled, Past. */}
      {event ? (
        <DialogDescription className="npd-tags">
          <span className="npd-state" style={stateTagStyle(eventState(event, today))}>
            {STATE_LABEL[eventState(event, today)]}
          </span>
        </DialogDescription>
      ) : (
        <DialogDescription className="sr-only">{k.label}</DialogDescription>
      )}

      {/* A past event is shown as it was and can't be changed (20 Oct, Alex): every field below is disabled. */}
      <fieldset className="npd-ro" disabled={readOnly}>
      <div className="npd-field">
        <span className="npd-label">Category</span>
        <div className="npd-tiles four" role="radiogroup" aria-label="Category">
          {EVENT_TYPES.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={kind === x.id} className={`npd-tile${kind === x.id ? " on" : ""}`} style={{ "--tc": x.color } as React.CSSProperties} onClick={() => setKind(kind === x.id ? null : x.id)}>
              <KindIcon id={x.id} size={18} />
              {x.label}
            </button>
          ))}
        </div>
      </div>

      <label className="npd-field">
        <span className="npd-label">Title</span>
        <input className="npd-line" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={placeholder} maxLength={80} autoFocus={!event} />
      </label>

      <div ref={colsRef} className="npd-cols">
        <MonthRange from={start} to={shape === "event" ? start : shape === "repeat" ? until ?? start : end} onPick={pick} chrome={calChrome} planned={[]} cursor={cursor} setCursor={setCursor} today={today} plain legend={null} />
        <div className="npd-side">
          <div className="npd-when">
            <span className="npd-label">When</span>
            <div className="npd-seg" role="group" aria-label="One day, several days, or repeating">
              <button type="button" className={shape === "event" ? "on" : ""} aria-pressed={shape === "event"} onClick={() => setShape("event")}>
                One day
              </button>
              <button type="button" className={shape === "period" ? "on" : ""} aria-pressed={shape === "period"} onClick={() => setShape("period")}>
                Multi-day
              </button>
              <button type="button" className={shape === "repeat" ? "on" : ""} aria-pressed={shape === "repeat"} onClick={() => setShape("repeat")}>
                Repeats
              </button>
            </div>
          </div>
          <div className="npd-dates">
            {shape === "event" ? (
              <div className="npd-date arm">
                <span className="npd-date-head">Date</span>
                <DateText value={start} onChange={typeStart} label="Date" />
              </div>
            ) : (
              <>
                <div className={`npd-date${picking === "start" ? " arm" : ""}`} onClick={() => setPicking("start")}>
                  <span className="npd-date-head">Starts</span>
                  <DateText value={start} onChange={typeStart} label="Start date" onFocus={() => setPicking("start")} />
                </div>
                <span className="npd-arrow" aria-hidden="true">
                  <RangeArrow />
                </span>
                <div className={`npd-date${picking === "end" ? " arm" : ""}`} onClick={() => setPicking("end")}>
                  <span className="npd-date-head">{shape === "repeat" ? "Until" : "Ends"}</span>
                  {shape === "repeat" ? (
                    <DateText value={until ?? ""} min={start} onChange={typeUntil} label="Last day" placeholder="No end" onFocus={() => setPicking("end")} />
                  ) : (
                    <DateText value={end} min={start} onChange={typeEnd} label="End date" onFocus={() => setPicking("end")} />
                  )}
                </div>
              </>
            )}
          </div>
          {/* The note sits right under the dates (20 Oct, Alex); the repeat's days come in between only when it repeats.
              The month on the left stays the tallest thing, so the pop-up keeps its height in every shape. */}
          {shape === "repeat" && (
            <div className="npd-repeat">
              <div className="evr-days" role="group" aria-label="On these days">
                {WEEKDAY_LETTERS.map((l, i) => (
                  <button key={i} type="button" className={days.includes(i + 1) ? "on" : ""} aria-pressed={days.includes(i + 1)} aria-label={["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][i]} onClick={() => toggleDay(i + 1)}>
                    {l}
                  </button>
                ))}
              </div>
              <p className="npd-repeat-says">
                <span>{days.length ? repeatWords({ days, until }) : ""}</span>
                {until && (
                  <button type="button" className="npd-act" onClick={() => setUntil(null)}>
                    No end
                  </button>
                )}
              </p>
            </div>
          )}
          <label className="npd-field">
            <span className="npd-label">Note</span>
            <textarea ref={noteRef} className="npd-line npd-grow" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
      </div>
      </fieldset>

      {/* Who added it, with their face (24 Oct, Alex: as the view pop-up, not a "From" tag): the client's name and photo,
          or "you" and the coach's. On its own line, as Delete holds the footer's left. */}
      {event && (
        <div className="npd-by">
          <span className="npd-face" aria-hidden="true">
            {(event.byClient ? faces?.client : faces?.coach) ? (
              // eslint-disable-next-line @next/next/no-img-element -- an upload served by the app's own route
              <img src={pic((event.byClient ? faces?.client : faces?.coach)!, 96)} alt="" />
            ) : (
              ((event.byClient ? firstName : faces?.coachName) || "?").charAt(0).toUpperCase()
            )}
          </span>
          Added by <b>{event.byClient ? firstName || "the client" : "you"}</b>
        </div>
      )}
      <div className="npd-foot">
        {readOnly ? (
          <DialogClose className="npd-cancel">Close</DialogClose>
        ) : (
          <>
            {event && (
              <button type="button" className="npd-delete" onClick={() => setConfirming(true)}>
                Delete
              </button>
            )}
            <DialogClose className="npd-cancel">Cancel</DialogClose>
            <button type="button" className="npd-save" disabled={!ok} onClick={() => onSave({ kind, title: title.trim(), start, end: shape === "event" ? start : shape === "repeat" ? until ?? start : end, note: note.trim(), repeat: shape === "repeat" ? { days, until } : null })}>
              {event ? "Save" : "Add"}
            </button>
          </>
        )}
      </div>
    </DialogContent>
  );
}

// ---- After a drag: what moves, from what to what, and a yes before it saves.
export function MoveEventDialog({ event: e, start, end, cats, today, onCancel, onSave }: { event: PlanEvent; start: string; end: string; cats: Category[]; /** For its state tag. */ today: string; onCancel: () => void; onSave: () => void }) {
  const k = chromeOf(cats, e.kind);
  const state = eventState(e, today);
  const single = e.start === e.end;
  const len = (a: string, b: string) => `${daysBetween(a, b) + 1} day${daysBetween(a, b) === 0 ? "" : "s"}`;
  const rows = single
    ? [{ label: "Date", was: dayMonth(e.start), now: dayMonth(start) }]
    : [
        { label: "Start", was: dayMonth(e.start), now: dayMonth(start) },
        { label: "End", was: dayMonth(e.end), now: dayMonth(end) },
        { label: "Length", was: len(e.start, e.end), now: len(start, end) },
      ];
  // The phase's move pop-up, for an event (20 Oct, Alex): its category and state as tags (24 Oct, Alex: as the phase's),
  // what it was struck through, the new value in its colour; no picture of it, no arrows, no sentences.
  return (
    <DialogContent className="dlh mvd" style={{ "--mv": k.ink, "--mv-rgb": rgbOf(k.ink) } as React.CSSProperties}>
      <div className="dlh-head">
        {/* Untitled, it is named by its category: "Move family event" (24 Oct, Alex: never "something"). */}
        <PopupTitle>Move {e.title.trim() || `${k.label.toLowerCase()} event`}</PopupTitle>
        <button type="button" className="dlh-x" onClick={onCancel} aria-label="Close">
          ✕
        </button>
      </div>
      <DialogDescription className="mvd-tags">
        <span className="mvd-track">
          <KindIcon id={e.kind} size={12} />
          {k.label}
        </span>
        <span className="mvd-state" style={stateTagStyle(state)}>
          {STATE_LABEL[state]}
        </span>
      </DialogDescription>
      <div className="mvd-rows">
        {/* One rule for every Move pop-up (22 Oct, Alex): NEW over the new values, in the colour; the old ones struck through say themselves. */}
        {rows.some((r) => r.was !== r.now) && (
          <div className="mvd-row mvd-head" aria-hidden="true">
            <span />
            <span />
            <span className="mvd-label mvd-newhead">New</span>
          </div>
        )}
        {rows.map((r) => (
          <div key={r.label} className={`mvd-row${r.was === r.now ? " same" : ""}`}>
            <span className="mvd-label">{r.label}</span>
            {r.was === r.now ? (
              // Unchanged (23 Oct, Alex): in the New column too, in ink, so it is never an empty space.
              <>
                <span className="mvd-kept">{r.was}</span>
                <span className="mvd-now">{r.now}</span>
              </>
            ) : (
              <>
                <s className="mvd-was" aria-label={`was ${r.was}`}>
                  {r.was}
                </s>
                <span className="mvd-now">{r.now}</span>
              </>
            )}
          </div>
        ))}
      </div>
      <div className="dlh-foot">
        <button type="button" className="dlh-cancel" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="dlh-go" onClick={onSave} autoFocus>
          Save
        </button>
      </div>
    </DialogContent>
  );
}
