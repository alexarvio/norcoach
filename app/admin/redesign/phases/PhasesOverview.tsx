"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Popover as PopoverPrimitive } from "radix-ui";
import { toast } from "sonner";
import { addClientEventAction, addClientPhaseAction, removeClientPhaseAction, updateClientEventAction, updateClientPhaseAction } from "../../../lib/actions";
import { Dialog } from "../../../components/ui/dialog";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "../../../components/icons";
import { EVENT_TYPES, isEventTypeId } from "../../../lib/eventTypes";
import { dayMonth } from "../../../lib/dayMonth";
import { pic } from "../../../lib/pic";
import { newOnceKey } from "../../../lib/onceKey";
import type { PhaseTrack } from "../../../lib/db";
import { TRACK_ACCENT, TRACK_LABEL } from "../../phaseChrome";
import { gridFor, MoveDialog, PhaseDialog, phaseForm, TrackIcon, WINDOWS, type Win } from "../plan/PlanDraft";
import { chromeOf, EV_LANE, EventDialog, KindIcon, MoveEventDialog, type Category } from "../plan/EventsCard";
import { EventMark, eventIsPast, eventPlace, LaneLabel, MonthsRow, NowLine, packLanes, PhaseBar, useSideScroll, weekSpan, weeksBetween, WeeksRow, type Grid } from "../plan/timelineParts";
import type { PlanPhaseRow } from "../../../lib/queries";
import DatePick from "../DatePick";
import { Sep } from "../Sep";
import { Fold } from "../Fold";
import PhaseDetailDialog from "./PhaseDetailDialog";
import EventDetailDialog from "./EventDetailDialog";
import type { OverviewClient, PhasesOverviewData } from "./load";
import type { NeedRow } from "../../../lib/feedBoard";
import { NeedsYou } from "../feed/FeedDraft";
import { byNeedCat, NeedAction, NeedFace, NeedGroup } from "../NeedGroups";
import { logDate, logDateWidth } from "../../../lib/dayMonth";
import { addDays, clientStatus, daysBetween, daysLeft, endingSoon, leftLabel, mondayOf, needsAttention, progressOf, soonPhases, TRACKS, weekIndexOf, weeksOf, type OverviewEvent, type OverviewPhase } from "./timeline";

// The Phases overview (14 Oct; drawn as the Plan since 21 Oct): Ending soon
// on top as a list to act on (Plan next, Extend), then every client on one
// timeline. The timeline is the Plan's (plan/timelineParts.tsx): months over
// weeks, the NOW line, and per client a name row over the three tracks
// (Lifestyle, Training, Nutrition) and their event kinds, each bar and pin
// as the Plan draws it. An empty week is a way in: New phase on that track,
// or New event of that kind, from there. A bar or pin opens its detail.
// The maths of ending soon and attention lives in timeline.ts.

const ALL_TRACKS = new Set<PhaseTrack>(TRACKS);
const EXTENDS = [1, 2, 4];
const first = (name: string) => name.split(" ")[0];
const PLAN = (id: number) => `/clients/${id}/plan`;

type View = "all" | "attention";
/** folded: the clients folded down to their name row (21 Oct, Alex), kept with the rest. */
type Prefs = { win: Win; view: View; folded: number[] };
const DEFAULT_PREFS: Prefs = { win: 13, view: "all", folded: [] };
const prefsKey = (coachId: number) => `norcoach:phases:${coachId}`;
/** What this screen saved before (3, 6 or 12 months), as the Plan's windows. */
const FROM_MONTHS: Record<number, Win> = { 3: 13, 6: 26, 9: 39, 12: 52 };
const isWin = (n: unknown): n is Win => WINDOWS.some((w) => w.weeks === n);

type Picked = { client: OverviewClient; phase: OverviewPhase } | { client: OverviewClient; event: OverviewEvent } | null;

const NONE_LEAVING = new Set<number>();

export default function PhasesOverview({ data, needs = [], now }: { data: PhasesOverviewData; /** The phases owed (2 Nov, Alex): the Feed's rows for them, here instead. */ needs?: NeedRow[]; /** The server's clock (ms). */ now: number }) {
  const router = useRouter();
  const [, start] = useTransition();
  const { today, thisWeek, intoWeek, coachId, coach, clients, categories } = data;

  // What the coach last chose, kept per coach in this browser.
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const loaded = useRef(false);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(prefsKey(coachId));
      if (raw) {
        const p = JSON.parse(raw) as { win?: unknown; months?: unknown; view?: unknown; folded?: unknown };
        const win = isWin(p.win) ? p.win : (typeof p.months === "number" && FROM_MONTHS[p.months]) || DEFAULT_PREFS.win;
        const folded = Array.isArray(p.folded) ? p.folded.filter((x): x is number => typeof x === "number") : [];
        start(() => setPrefs({ win, view: p.view === "attention" ? "attention" : "all", folded }));
      }
    } catch {}
    loaded.current = true;
  }, [coachId]);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      window.localStorage.setItem(prefsKey(coachId), JSON.stringify(prefs));
    } catch {}
  }, [prefs, coachId]);

  // The window, the Plan's: last week for context, this week second, the NOW line in it; ‹ steps back a month at a time.
  const [back, setBack] = useState(0);
  const grid = gridFor(prefs.win, thisWeek, intoWeek, back);
  // Sideways scrolling moves it a week a notch, as the Plan's (23 Oct, Alex).
  const sideScroll = useSideScroll((n) => setBack((b) => Math.max(0, b - n)));
  // Its own sideways scroll gone later wakes Today too, and Today brings it back (22 Nov, Alex: "only seems to work… if i
  // go into the past not the future").
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = sideScroll.current;
    if (!el) return;
    const tell = () => setAway(el.scrollLeft > 8);
    el.addEventListener("scroll", tell, { passive: true });
    return () => el.removeEventListener("scroll", tell);
  }, [sideScroll]);
  const goToday = () => {
    setBack(0);
    sideScroll.current?.scrollTo({ left: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  // The three readings of the same data: the list, the toggle's count, the order.
  const soonRows = useMemo(
    () =>
      clients
        .flatMap((c) => soonPhases(c, ALL_TRACKS, today).map((phase) => ({ client: c, phase })))
        .sort((a, b) => (a.phase.end < b.phase.end ? -1 : a.phase.end > b.phase.end ? 1 : a.client.name.localeCompare(b.client.name))),
    [clients, today]
  );
  // All clients: A to Z, nothing else (14 Oct, Alex). Needs attention: only those with a phase ending soon, A to Z too.
  const sorted = useMemo(() => [...clients].sort((a, b) => a.name.localeCompare(b.name)), [clients]);
  const attention = useMemo(() => sorted.filter((c) => needsAttention(c, ALL_TRACKS, today)), [sorted, today]);
  const shown = prefs.view === "attention" ? attention : sorted;

  // A pin's label needs room to its right, measured against the grid as the Plan does.
  const weeksRef = useRef<HTMLDivElement>(null);
  const [gridPx, setGridPx] = useState(0);
  const hasRows = shown.length > 0;
  useEffect(() => {
    const el = weeksRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => setGridPx(entries[0]?.contentRect.width ?? 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasRows]);
  const dayPx = gridPx > 0 ? gridPx / (grid.count * 7) : 9;

  // Acting on a phase: the row folds away, the change saves, Undo puts it back. A row is held away only until the
  // server's next read lands (a new `data`): still ending soon after it (extended by a week), it comes back.
  const [leavingOf, setLeavingOf] = useState<{ of: PhasesOverviewData; ids: Set<number> } | null>(null);
  const leaving = leavingOf && leavingOf.of === data ? leavingOf.ids : NONE_LEAVING;
  const [picked, setPicked] = useState<Picked>(null);
  const [newPhase, setNewPhase] = useState<{ client: OverviewClient; track: PhaseTrack; start: string; /** Plan next: the track is given. From an empty week: the coach can still pick. */ lock: boolean } | null>(null);
  // A bar dragged or stretched on the grid (21 Oct, Alex: as on the Plan): it waits here for a yes in the Plan's Move
  // pop-up, drawn at its new weeks meanwhile; nothing changes for the client before Save.
  const [move, setMove] = useState<{ client: OverviewClient; row: PlanPhaseRow; start: string; end: string } | null>(null);
  // An event dragged or stretched the same way (21 Oct, Alex: as the Events card): the Move pop-up waits for a yes.
  const [evMove, setEvMove] = useState<{ client: OverviewClient; event: OverviewEvent; start: string; end: string } | null>(null);
  // Saved from the Move pop-up, a bar stays at its new weeks until the server's next read lands (25 Oct, Alex: it jumped
  // back for a second, then to the new place). Tied to the data it was saved over, so a new read lets it go by itself.
  const [savedOf, setSavedOf] = useState<{ of: PhasesOverviewData; clientId: number; phase?: { id: number; startWeek: string; endWeek: string }; event?: { id: number; start: string; end: string } } | null>(null);
  const saved = savedOf && savedOf.of === data ? savedOf : null;
  const [newEvent, setNewEvent] = useState<{ client: OverviewClient; day: string; /** From a kind's lane: that kind (null for "Event"); else the dialog's own first pick. */ kind?: string | null } | null>(null);
  const leave = (id: number) => setLeavingOf((s) => ({ of: data, ids: new Set(s && s.of === data ? s.ids : []).add(id) }));
  const act = (fn: () => Promise<unknown>, said: string, undo?: () => Promise<unknown>) =>
    start(async () => {
      await fn();
      router.refresh();
      toast(said, undo ? { action: { label: "Undo", onClick: () => start(async () => (await undo(), router.refresh())) } } : undefined);
    });
  /** The phase's end moved to `endWeek` (its stored value), through the same action as the Plan. */
  const extend = (p: OverviewPhase, endWeek: string) => {
    leave(p.id);
    const form = (end: string) => phaseForm({ id: p.id, name: p.name, track: p.track, start: p.start, end });
    act(
      () => updateClientPhaseAction(form(endWeek)),
      `${p.name} now ends ${dayMonth(addDays(endWeek, 6))}`,
      () => updateClientPhaseAction(form(p.endWeek))
    );
  };

  return (
    // rd pln: the Plan's hairline language (plan.css), so its bars, pins, buttons and sections are the same here.
    <div className="rd pln pov">
      <header className="rd-head bare">
        <div className="rd-head-main">
          <h1 className="rd-title">Phases</h1>
        </div>
      </header>

      {/* ---- Needs you (2 Nov, Alex: "anything phases related out of the feed… keep it in phases"): a phase missing, still a
          draft over today, or live with nothing in it, as the Feed lists what is owed (its count on the rail's Phases row).
          The Feed's own list, in its classes. Nothing owed: no section. */}
      {needs.length > 0 && (
        <div className="rd trn rls rh rfd pov-needs">
          <NeedsYou needs={needs} now={now} />
        </div>
      )}

      {/* ---- Ending soon: a row a phase, soonest first. Hidden when there is nothing to act on. */}
      {soonRows.length > 0 && (
        <section className="pln-section" aria-label="Ending soon">
          <div className="rn-card-head">
            {/* No count after it (21 Oct, Alex): the rows say how many. */}
            <h2>Ending soon</h2>
          </div>
          {/* The needs-you anatomy (3 Nov, Alex: option C of docs/boards/needs-rows-mockup.html): grouped by track under
              its head, a row the day it ends, the face and name, the phase, its bar, the days left, Plan next and Extend
              as their icons alone. */}
          <div className="nd-groups" style={{ "--nd-date": `${logDateWidth(soonRows.map((r) => r.phase.end))}px` } as React.CSSProperties}>
            {byNeedCat(soonRows, (r) => r.phase.track).map(([cat, group]) => (
              <NeedGroup key={cat} cat={cat} count={group.length}>
                {group.map(({ client, phase }) => {
                  const at = `Week ${weekIndexOf(phase, today)} of ${weeksOf(phase)}`;
                  return (
                    <div key={phase.id} className={`nd-row bar still${leaving.has(phase.id) ? " out" : ""}`} style={{ "--c": TRACK_ACCENT[phase.track] } as React.CSSProperties}>
                      <span className="rd-logdate">{logDate(phase.end)}</span>
                      <Link href={PLAN(client.id)} className="nd-who">
                        <NeedFace name={client.name} src={client.avatarPath} />
                        <span className="nd-name">{client.name}</span>
                      </Link>
                      <span className="nd-thing">
                        <span className="nd-what">{phase.name}</span>
                      </span>
                      <span className="nd-bar" role="img" title={at} aria-label={at}>
                        <i style={{ width: `${progressOf(phase, today) * 100}%` }} />
                      </span>
                      <span className="nd-wait late">{leftLabel(daysLeft(phase, today))}</span>
                      <span className="nd-acts">
                        <NeedAction label="Plan next" icon={<PlusIcon />} onClick={() => setNewPhase({ client, track: phase.track, start: addDays(phase.end, 1), lock: true })} />
                        <ExtendMenu phase={phase} onPick={(endWeek) => extend(phase, endWeek)} />
                      </span>
                      <span className="nd-more" />
                    </div>
                  );
                })}
              </NeedGroup>
            ))}
          </div>
        </section>
      )}

      {/* ---- Every client on the Plan's timeline. */}
      <section className="pln-section" aria-label="Clients">
        <div className="rn-card-head">
          {/* Which clients on the left, no "Clients" title over them (23 Oct, Alex: the page is Phases, every row a client);
              the time controls on the right. */}
          <div className="pov-clients-title">
            <div className="rd-btn-group" role="group" aria-label="Which clients">
              <button type="button" className={prefs.view === "all" ? "on" : ""} aria-pressed={prefs.view === "all"} onClick={() => setPrefs((p) => ({ ...p, view: "all" }))}>
                All clients
                <Sep />
                {clients.length}
              </button>
              <button type="button" className={prefs.view === "attention" ? "on" : ""} aria-pressed={prefs.view === "attention"} onClick={() => setPrefs((p) => ({ ...p, view: "attention" }))}>
                Needs attention
                <Sep />
                {attention.length}
              </button>
            </div>
          </div>
          <div className="rq-ev-tools">
            <div className="rq-pan" role="group" aria-label="Move in time">
              <button type="button" className="rd-btn ghost" onClick={() => setBack((b) => b + 4)} aria-label="Earlier" title="Earlier">
                <ChevronLeftIcon />
              </button>
              <button type="button" className="rd-btn ghost rq-today" disabled={back === 0 && !away} onClick={goToday}>
                Today
              </button>
              <button type="button" className="rd-btn ghost" disabled={back === 0} onClick={() => setBack((b) => Math.max(0, b - 4))} aria-label="Later" title="Later">
                <ChevronRightIcon />
              </button>
            </div>
            <div className="rd-btn-group" role="group" aria-label="Time shown">
              {WINDOWS.map((w) => (
                <button key={w.weeks} type="button" className={prefs.win === w.weeks ? "on" : ""} aria-pressed={prefs.win === w.weeks} onClick={() => (prefs.win === w.weeks ? goToday() : setPrefs((p) => ({ ...p, win: w.weeks })))}>
                  {w.months} months
                </button>
              ))}
            </div>
          </div>
        </div>
        {/* Nothing to show: the one empty box (16 Nov, Alex: the audit), `.rls-none` alone in a `.rls-card`. */}
        <div className={`pln-card${shown.length === 0 ? " rls-card" : ""}`}>
          {clients.length === 0 ? (
            <p className="rls-none">No clients yet</p>
          ) : shown.length === 0 ? (
            // The one empty word (6 Nov, Alex: admin audit; was "Nobody").
            <p className="rls-none">None</p>
          ) : (
            <div className="rq-tl-scroll" ref={sideScroll}>
              <div className="rq-tl" style={{ minWidth: Math.round(grid.count * 63) }}>
                <MonthsRow grid={grid} />
                <div className="rq-tl-body">
                  {/* The Plan places the line past its 108px labels; here the label column is wider (--pov-lbl, phases.css). */}
                  {grid.nowLeft && <NowLine left={grid.nowLeft.split("108px").join("var(--pov-lbl)")} />}
                  <WeeksRow grid={grid} gridRef={weeksRef} />
                  {shown.map((c) => (
                    <ClientBlock
                      key={c.id}
                      client={c}
                      grid={grid}
                      today={today}
                      thisWeek={thisWeek}
                      intoWeek={intoWeek}
                      dayPx={dayPx}
                      cats={categories}
                      onPick={setPicked}
                      onNewPhase={(track, startWeek) => setNewPhase({ client: c, track, start: startWeek, lock: false })}
                      onNewEvent={(day, kind) => setNewEvent({ client: c, day, kind })}
                      pending={move && move.client.id === c.id ? { id: move.row.id, startWeek: move.start, endWeek: move.end } : saved?.clientId === c.id ? saved.phase ?? null : null}
                      onMove={(p, start, end) => {
                        const row = c.plan.phases.find((x) => x.id === p.id);
                        if (row) setMove({ client: c, row, start, end });
                      }}
                      evPending={evMove && evMove.client.id === c.id ? { id: evMove.event.id, start: evMove.start, end: evMove.end } : saved?.clientId === c.id ? saved.event ?? null : null}
                      onMoveEvent={(e, start, end) => setEvMove({ client: c, event: e, start, end })}
                      folded={prefs.folded.includes(c.id)}
                      onFold={() => setPrefs((p) => ({ ...p, folded: p.folded.includes(c.id) ? p.folded.filter((x) => x !== c.id) : [...p.folded, c.id] }))}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ---- A bar's detail (PhaseDetailDialog, read-only), or a pin's, and the way to the client's tab. */}
      <Dialog open={!!picked} onOpenChange={(o) => !o && setPicked(null)}>
        {picked &&
          ("phase" in picked ? (
            <PhaseDetailDialog client={picked.client} phase={picked.phase} today={today} onMove={(p) => setPicked({ client: picked.client, phase: p })} />
          ) : (
            <EventDetailDialog client={picked.client} event={picked.event} today={today} coach={coach} />
          ))}
      </Dialog>

      {/* ---- New phase, the Plan's own dialog: Plan next opens on the track and the day after the one ending; an empty week on that week. */}
      {/* A dragged bar's new weeks, the Plan's Move pop-up: Save saves (Undo in the toast), Cancel puts it back. */}
      <Dialog open={!!move} onOpenChange={(o) => !o && setMove(null)}>
        {move && (
          <MoveDialog
            phase={move.row}
            start={move.start}
            end={move.end}
            today={today}
            onCancel={() => setMove(null)}
            onSave={() => {
              const { row, start: s, end: e } = move;
              setSavedOf({ of: data, clientId: move.client.id, phase: { id: row.id, startWeek: s, endWeek: e } });
              setMove(null);
              const form = (start: string, end: string) => phaseForm({ id: row.id, name: row.name, track: row.track, start, end });
              act(() => updateClientPhaseAction(form(s, e)), `${row.name}: ${dayMonth(s)} – ${dayMonth(addDays(e, 6))}`, () => updateClientPhaseAction(form(row.start_week, row.end_week)));
            }}
          />
        )}
      </Dialog>

      {/* A dragged event's new dates, the Events card's Move pop-up: Save saves (Undo in the toast), Cancel puts it back. */}
      <Dialog open={!!evMove} onOpenChange={(o) => !o && setEvMove(null)}>
        {evMove && (
          <MoveEventDialog
            event={evMove.event}
            start={evMove.start}
            end={evMove.end}
            today={today}
            cats={categories}
            onCancel={() => setEvMove(null)}
            onSave={() => {
              const { client, event: e, start, end } = evMove;
              setSavedOf({ of: data, clientId: client.id, event: { id: e.id, start, end } });
              setEvMove(null);
              const at = (s: string, en: string) => updateClientEventAction(client.id, e.id, { kind: e.kind, title: e.title, start: s, end: en, note: e.note });
              act(() => at(start, end), `${e.title}: ${start === end ? dayMonth(start) : `${dayMonth(start)} → ${dayMonth(end)}`}`, () => at(e.start, e.end));
            }}
          />
        )}
      </Dialog>

      <Dialog open={!!newPhase} onOpenChange={(o) => !o && setNewPhase(null)}>
        {newPhase && (
          <PhaseDialog
            clientId={newPhase.client.id}
            firstName={first(newPhase.client.name)}
            today={today}
            thisWeek={thisWeek}
            phase={null}
            track={newPhase.track}
            lockTrack={newPhase.lock}
            initialStart={newPhase.start}
            others={newPhase.client.plan.phases}
            programs={newPhase.client.plan.programs}
            onSave={(v) => {
              const client = newPhase.client;
              setNewPhase(null);
              // The phase it follows leaves Ending soon: it is followed now.
              for (const p of client.phases) if (p.track === v.track && endingSoon(p, client.phases, today)) leave(p.id);
              const f = phaseForm({ clientId: client.id, ...v });
              f.set("onceKey", newOnceKey());
              start(async () => {
                const added = await addClientPhaseAction(f);
                router.refresh();
                toast(`${v.name} drafted on ${TRACK_LABEL[v.track]} for ${first(client.name)}: ${dayMonth(v.start)} – ${dayMonth(addDays(v.end, 6))}`, {
                  action: added
                    ? {
                        label: "Undo",
                        onClick: () =>
                          start(async () => {
                            const fd = new FormData();
                            fd.set("id", String(added.phaseId));
                            await removeClientPhaseAction(fd);
                            router.refresh();
                          }),
                      }
                    : undefined,
                });
              });
            }}
            onSend={() => setNewPhase(null)}
          />
        )}
      </Dialog>

      {/* ---- New event, the Plan's own dialog, on the day clicked and its lane's kind. */}
      <Dialog open={!!newEvent} onOpenChange={(o) => !o && setNewEvent(null)}>
        {newEvent && (
          <EventDialog
            today={today}
            event={null}
            cats={categories}
            initialStart={newEvent.day}
            initialKind={newEvent.kind}
            onSave={(v) => {
              const client = newEvent.client;
              const onceKey = newOnceKey();
              setNewEvent(null);
              act(() => addClientEventAction(client.id, v, onceKey), `Event for ${first(client.name)}: ${v.title}`);
            }}
            onDelete={() => setNewEvent(null)}
          />
        )}
      </Dialog>
    </div>
  );
}

/** Extend: a week or two or four more, or a day picked, to the end of its week (every track runs in whole weeks, 21 Oct). */
function ExtendMenu({ phase, onPick }: { phase: OverviewPhase; onPick: (endWeek: string) => void }) {
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const byWeeks = (n: number) => addDays(phase.endWeek, n * 7);
  const byDay = (lastDay: string) => mondayOf(lastDay);
  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setPicking(false);
      }}
    >
      {/* Its icon alone (3 Nov, Alex): the arrow on to a bar, a phase's end pushed on. */}
      <PopoverPrimitive.Trigger className="nd-act" title="Extend" aria-label={`Extend ${phase.name}`}>
        <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 12h13M12 7.5l4.5 4.5-4.5 4.5M20.5 5v14" />
        </svg>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content align="end" sideOffset={6} className="pb-menu pov-extend-menu">
          {EXTENDS.map((n) => (
            <button
              key={n}
              type="button"
              className="pov-extend-opt"
              onClick={() => {
                setOpen(false);
                onPick(byWeeks(n));
              }}
            >
              {/* The weeks alone (21 Oct, Alex: no "to 1/11"); the new end shows in the toast. */}
              +{n} week{n === 1 ? "" : "s"}
            </button>
          ))}
          {picking ? (
            <div className="pov-extend-pick">
              <DatePick
                value={phase.end}
                onChange={(d) => {
                  if (d <= phase.end) return;
                  setOpen(false);
                  onPick(byDay(d));
                }}
                label="Pick the new last day"
                className="pov-extend-date"
              />
            </div>
          ) : (
            <button type="button" className="pov-extend-opt" onClick={() => setPicking(true)}>
              Pick date…
            </button>
          )}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/** One client on the timeline: a name row, then the three tracks and their event kinds, each lane as the Plan's. */
function ClientBlock({
  client: c,
  grid,
  today,
  thisWeek,
  intoWeek,
  dayPx,
  cats,
  onPick,
  onNewPhase,
  onNewEvent,
  pending,
  onMove,
  evPending,
  onMoveEvent,
  folded,
  onFold,
}: {
  client: OverviewClient;
  grid: Grid;
  today: string;
  thisWeek: string;
  intoWeek: number;
  dayPx: number;
  cats: Category[];
  onPick: (p: Picked) => void;
  onNewPhase: (track: PhaseTrack, startWeek: string) => void;
  onNewEvent: (day: string, kind?: string | null) => void;
  /** A move of one of its bars waiting for a yes: drawn at those weeks meanwhile. */
  pending: { id: number; startWeek: string; endWeek: string } | null;
  /** A bar dragged or stretched to new weeks (its Monday start and end_week). */
  onMove: (p: OverviewPhase, start: string, end: string) => void;
  /** An event's move waiting for a yes, and an event dragged or stretched to new days. */
  evPending: { id: number; start: string; end: string } | null;
  onMoveEvent: (e: OverviewEvent, start: string, end: string) => void;
  /** Folded down to its name row (21 Oct, Alex: a chevron after the name). */
  folded: boolean;
  onFold: () => void;
}) {
  const status = clientStatus(c, ALL_TRACKS, today);
  // Said only when something is ending (14 Oct): a quiet row says nothing after the name.
  const statusText = status.kind === "soon" ? `${TRACK_LABEL[status.track]} ends ${status.days <= 0 ? "today" : `in ${status.days} day${status.days === 1 ? "" : "s"}`}` : null;
  const { weeks, count, nowIdx, cols } = grid;
  const totalDays = count * 7;
  // "None yet + Add" from this week on, as the Plan's; not when this week is off the window. Its words start just past the
  // NOW line, never across it (25 Nov, Alex), as the Plan's EmptyLane does.
  const emptySpan = Math.min(count - nowIdx, 8);
  const emptyAt: React.CSSProperties | null = nowIdx < count ? { gridColumn: `${nowIdx + 1} / span ${emptySpan}`, gridRow: 1, paddingLeft: `calc(${intoWeek} * 100% / ${emptySpan} + 10px)` } : null;
  // An empty spot is a way in: the day under the pointer in its week's column, the lane's kind.
  const addAt = (week: string, ev: React.MouseEvent<HTMLElement>, kind?: string | null) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const day = Math.max(0, Math.min(6, Math.floor(((ev.clientX - r.left) / Math.max(1, r.width)) * 7)));
    onNewEvent(addDays(week, day), kind);
  };

  // Dragging, the Plan's (21 Oct, Alex): a bar by its body moves, by an end stretches; a training programme with logged
  // weeks keeps its start. The week under the pointer, from the lanes' grid (all the client's lanes share its columns).
  const areaRef = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<{ id: number; edge: "start" | "end" | "move"; start: string; end: string; moved: boolean; origStart: string; origEnd: string; anchor: string | null } | null>(null);
  const justDragged = useRef(false);
  const weekAt = (clientX: number) => {
    const el = areaRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return weeks[Math.max(0, Math.min(count - 1, Math.floor(((clientX - r.left) / r.width) * count)))];
  };
  const beginDrag = (e: React.PointerEvent, p: OverviewPhase, edge: "start" | "end" | "move") => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id: p.id, edge, start: p.start, end: p.endWeek, moved: false, origStart: p.start, origEnd: p.endWeek, anchor: edge === "move" ? weekAt(e.clientX) : null });
  };
  const moveDrag = (e: React.PointerEvent) => {
    if (!drag) return;
    const w = weekAt(e.clientX);
    if (!w) return;
    setDrag((d) => {
      if (!d) return d;
      let next = d;
      if (d.edge === "move" && d.anchor) {
        const delta = weeksBetween(d.anchor, w);
        next = { ...d, start: addDays(d.origStart, delta * 7), end: addDays(d.origEnd, delta * 7) };
      } else if (d.edge === "start") next = { ...d, start: w <= d.end ? w : d.end };
      else next = { ...d, end: w >= d.start ? w : d.start };
      return { ...next, moved: next.start !== d.start || next.end !== d.end || d.moved };
    });
  };
  const endDrag = (e: React.PointerEvent) => {
    if (!drag) return;
    if ((e.currentTarget as HTMLElement).hasPointerCapture?.(e.pointerId)) (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    const d = drag;
    setDrag(null);
    if (d.moved) {
      justDragged.current = true;
      setTimeout(() => (justDragged.current = false), 300);
    }
    const p = c.phases.find((x) => x.id === d.id);
    if (!p || (d.start === p.start && d.end === p.endWeek)) return;
    onMove(p, d.start, d.end);
  };
  const trainedOf = (p: OverviewPhase) => (c.plan.phases.find((x) => x.id === p.id)?.program?.loggedWeeks.length ?? 0) > 0;
  // Events drag as the Events card's (21 Oct, Alex): a bar by its body or either end, a pin whole, by the day; a past
  // one stays put. The day under the pointer, from the first event lane's grid.
  const evAreaRef = useRef<HTMLDivElement | null>(null);
  const [evDrag, setEvDrag] = useState<{ id: number; edge: "start" | "end" | "move"; start: string; end: string; moved: boolean; origStart: string; origEnd: string; anchor: string | null } | null>(null);
  const evJustDragged = useRef(false);
  const dayAt = (clientX: number) => {
    const el = evAreaRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return addDays(grid.first, Math.max(0, Math.min(totalDays - 1, Math.floor(((clientX - r.left) / r.width) * totalDays))));
  };
  const beginEvDrag = (ev: React.PointerEvent, e: OverviewEvent, edge: "start" | "end" | "move") => {
    if (ev.button !== 0 && ev.pointerType === "mouse") return;
    ev.preventDefault();
    ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    setEvDrag({ id: e.id, edge, start: e.start, end: e.end, moved: false, origStart: e.start, origEnd: e.end, anchor: edge === "move" ? dayAt(ev.clientX) : null });
  };
  const moveEvDrag = (ev: React.PointerEvent) => {
    if (!evDrag) return;
    const day = dayAt(ev.clientX);
    if (!day) return;
    setEvDrag((d) => {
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
  const endEvDrag = (ev: React.PointerEvent) => {
    if (!evDrag) return;
    if ((ev.currentTarget as HTMLElement).hasPointerCapture?.(ev.pointerId)) (ev.currentTarget as HTMLElement).releasePointerCapture(ev.pointerId);
    const d = evDrag;
    setEvDrag(null);
    if (d.moved) {
      evJustDragged.current = true;
      setTimeout(() => (evJustDragged.current = false), 300);
    }
    const e = c.events.find((x) => x.id === d.id);
    if (!e || (d.start === d.origStart && d.end === d.origEnd)) return;
    onMoveEvent(e, d.start, d.end);
  };
  const evAt = (e: OverviewEvent) => (evDrag?.id === e.id ? { start: evDrag.start, end: evDrag.end } : evPending?.id === e.id ? { start: evPending.start, end: evPending.end } : undefined);
  const atOf = (p: OverviewPhase) => (drag?.id === p.id ? { startWeek: drag.start, endWeek: drag.end } : pending?.id === p.id ? { startWeek: pending.startWeek, endWeek: pending.endWeek } : undefined);

  // Events: a row a kind with something on the grid, in the app's kind order, "Event" last; overlapping ones stack into lanes, a pin's label taking room too.
  const onGrid = c.events.filter((e) => eventPlace(e, grid.first, totalDays).visible).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : a.id - b.id));
  const reach = (e: OverviewEvent) => (e.start === e.end ? addDays(e.start, Math.ceil((e.title.length * 6.6 + 28) / dayPx)) : e.end);
  const evLane = new Map<number, number>();
  const groups = [...EVENT_TYPES.map((t) => t.id), null]
    .map((id) => ({ id, chrome: chromeOf(cats, id), events: onGrid.filter((e) => (isEventTypeId(e.kind) ? e.kind : null) === id) }))
    .filter((g) => g.events.length > 0)
    .map((g) => {
      const lanes: OverviewEvent[][] = [];
      for (const e of g.events) {
        let li = lanes.findIndex((l) => l.every((q) => reach(q) < e.start || q.start > reach(e)));
        if (li < 0) {
          lanes.push([]);
          li = lanes.length - 1;
        }
        lanes[li].push(e);
        evLane.set(e.id, li);
      }
      return { ...g, laneCount: Math.max(1, lanes.length) };
    });

  return (
    <div role="group" aria-label={statusText ? `${c.name}, ${statusText}` : c.name} className="pov-client">
      {/* A click anywhere on the row folds or opens the client (21 Oct, Alex); the name still opens their Plan. */}
      <div className="pov-client-head" onClick={onFold}>
        <span className="pov-client-id">
          <span className="pov-avatar">
            {c.avatarPath ? (
              // eslint-disable-next-line @next/next/no-img-element -- client-uploaded file
              <img src={pic(c.avatarPath, 96)} alt="" loading="lazy" decoding="async" />
            ) : (
              c.name.slice(0, 1).toUpperCase()
            )}
          </span>
          <Link href={PLAN(c.id)} className="pov-client-name" onClick={(e) => e.stopPropagation()}>
            {c.name}
          </Link>
          {/* Fold the client down to this row, or open it again (21 Oct, Alex): the chevron right after the name. */}
          <button type="button" className="pov-fold" onClick={(e) => {
              e.stopPropagation();
              onFold();
            }} aria-expanded={!folded} aria-label={folded ? `Show ${c.name}` : `Fold ${c.name}`} title={folded ? "Show" : "Fold"}>
            <Fold open={!folded} />
          </button>
          {statusText && (
            <>
              <Sep />
              <span className="pov-status">{statusText}</span>
            </>
          )}
        </span>
      </div>

      {!folded && (
        <>
      {/* Phases and events apart (21 Oct, Alex: not the same thing): each under its own quiet head with its + Add on the
          right, the events under a dashed line and a little air. Then the three tracks, always, in their order. */}
      <div className="pov-sub">
        <span className="pov-sub-label">Phases</span>
        <button type="button" className="pov-add" onClick={() => onNewPhase("training", thisWeek)} aria-label={`New phase for ${c.name}`}>
          <PlusIcon /> Add
        </button>
      </div>
      {TRACKS.map((t) => {
        const mine = c.phases.filter((p) => p.track === t).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
        const drawn = mine.filter((p) => weekSpan(p.start, p.endWeek, grid.first, count).visible);
        const lanes = packLanes(drawn, (p) => {
          const s = weekSpan(p.start, p.endWeek, grid.first, count);
          return { from: s.sc, to: s.ec };
        });
        return (
          <div key={t} className="rq-tl-row">
            <LaneLabel icon={<TrackIcon track={t} size={16} />} color={TRACK_ACCENT[t]} label={TRACK_LABEL[t]} />
            <div className="rq-tl-clip">
              <div ref={areaRef} className="rq-tl-grid rq-lanes" style={{ ...cols, gridTemplateRows: `repeat(${lanes.count}, 44px)` }} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
                {/* An empty week on a lane is a way in (the Plan's): New phase on this track, from that week. Bars sit over it. */}
                {weeks.map((w, i) => (
                  <span
                    key={w}
                    className="rq-cell add"
                    style={{ gridColumn: i + 1, gridRow: `1 / span ${lanes.count}` }}
                    role="button"
                    tabIndex={-1}
                    aria-label={`New ${TRACK_LABEL[t].toLowerCase()} phase for ${c.name} from ${dayMonth(w)}`}
                    title={`${TRACK_LABEL[t]} · ${dayMonth(w)}`}
                    onClick={() => onNewPhase(t, w)}
                  />
                ))}
                {mine.length === 0 && emptyAt && (
                  <button type="button" className="rq-empty" style={emptyAt} onClick={() => onNewPhase(t, thisWeek)}>
                    None yet <b>+ Add</b>
                  </button>
                )}
                {drawn.map((p) => (
                  <PhaseBar
                    key={p.id}
                    phase={{ id: p.id, name: p.name, track: p.track, startWeek: p.start, endWeek: p.endWeek, draft: p.draft, gap: p.gap, open: p.openEnded }}
                    grid={grid}
                    row={lanes.laneOf.get(p.id) ?? 0}
                    today={today}
                    thisWeek={thisWeek}
                    intoWeek={intoWeek}
                    at={atOf(p)}
                    drag={{ dragging: drag?.id === p.id, onBody: trainedOf(p) ? undefined : (e) => beginDrag(e, p, "move"), onStart: trainedOf(p) ? undefined : (e) => beginDrag(e, p, "start"), onEnd: (e) => beginDrag(e, p, "end") }}
                    onOpen={() => {
                      if (drag || justDragged.current) return;
                      onPick({ client: c, phase: p });
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        );
      })}

      {/* Events: their own head, then a row a kind with something on the grid; none on the grid, one lane that says
          None yet + Add from this week, as the phases' tracks (22 Oct, Alex), its weeks a way in too. */}
      <div className="pov-sub ev">
        <span className="pov-sub-label">Timeline</span>
        <button type="button" className="pov-add" onClick={() => onNewEvent(today)} aria-label={`New event for ${c.name}`}>
          <PlusIcon /> Add
        </button>
      </div>
      {groups.length === 0 && (
        <div className="rq-tl-row">
          <LaneLabel />
          <div className="rq-tl-clip">
            <div className="rq-tl-grid rq-lanes rq-evlanes" style={{ ...cols, gridTemplateRows: `${EV_LANE}px` }}>
              {weeks.map((w, i) => (
                <span key={w} className="rq-cell add" style={{ gridColumn: i + 1, gridRow: 1 }} role="button" tabIndex={-1} aria-label={`New event for ${c.name} in the week of ${dayMonth(w)}`} onClick={(ev) => addAt(w, ev)} />
              ))}
              {emptyAt && (
                <button type="button" className="rq-empty" style={emptyAt} onClick={() => onNewEvent(today)}>
                  None yet <b>+ Add</b>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {groups.map((g, gi) => (
          <div key={g.id ?? "none"} className="rq-tl-row">
            <LaneLabel icon={<KindIcon id={g.id} size={16} />} color={g.chrome.ink} label={g.chrome.label} />
            <div className="rq-tl-clip">
              <div ref={gi === 0 ? evAreaRef : undefined} className="rq-tl-grid rq-lanes rq-evlanes" style={{ ...cols, gridTemplateRows: `repeat(${g.laneCount}, ${EV_LANE}px)` }} onPointerMove={moveEvDrag} onPointerUp={endEvDrag} onPointerCancel={endEvDrag}>
                {weeks.map((w, i) => (
                  <span key={w} className="rq-cell add" style={{ gridColumn: i + 1, gridRow: `1 / span ${g.laneCount}` }} role="button" tabIndex={-1} aria-label={`New ${g.chrome.label.toLowerCase()} for ${c.name} in the week of ${dayMonth(w)}`} onClick={(ev) => addAt(w, ev, g.id)} />
                ))}
                {g.events.map((e) => (
                  <EventMark
                    key={e.id}
                    e={e}
                    at={evAt(e)}
                    place={eventPlace(evAt(e) ?? e, grid.first, totalDays)}
                    lane={evLane.get(e.id) ?? 0}
                    today={today}
                    cats={cats}
                    drag={eventIsPast(e, today) ? undefined : { dragging: evDrag?.id === e.id, onBody: (ev) => beginEvDrag(ev, e, "move"), onStart: (ev) => beginEvDrag(ev, e, "start"), onEnd: (ev) => beginEvDrag(ev, e, "end") }}
                    onOpen={() => {
                      if (evDrag || evJustDragged.current) return;
                      onPick({ client: c, event: e });
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        ))}
        </>
      )}
    </div>
  );
}
