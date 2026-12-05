"use client";

import { useEffect, useRef, useState } from "react";
import { landOnSoon } from "../lib/landOn";
import { useDismiss } from "./useDismiss";
import { enqueueWorkout } from "../components/workoutOutbox";
import { pic } from "../lib/pic";
import { ChevronLeftIcon, NoteIcon } from "../components/icons";
import "./session-note.css";
import DoneCheck from "../components/DoneCheck";
import GymPickerDialog from "./GymPickerDialog";
import { Bars } from "./Bars";
import { askShown, VideoAskRow, VideoAskSheet } from "./VideoAskSheet";
import ExerciseMarks from "./ExerciseMarks";
import { dayWords } from "../lib/clientDates";
import type { GymOption } from "./GymPickerDialog";
import {
  CoachNote,
  clock,
  elapsedMs,
  trainedDay,
  estimateMinutes,
  isDone,
  kgToUnit,
  loggedSets,
  plannedSets,
  roundTo,
  sessionStatus,
  shownName,
  TargetTable,
  targetColumns,
  cardioColumns,
  useTicker,
  type SessionCardio,
  type SessionDay,
  type SessionExercise,
  lastSetsHere,
} from "./workoutShared";

// A session on its own screen, before, during and after: what the coach set
// (nothing starts until "Start session"), where the client is in it, or what
// they did with the change against last week. Read only; the workout is the
// only place that logs (a finished one's ⋯ has Continue workout, which puts it
// back in progress where it stopped, and Message {coach} about it).

export const STATUS_LABEL = { done: "Completed", unfinished: "Unfinished", live: "Live", skipped: "Skipped", missed: "Missed", upcoming: "Upcoming" } as const;

export default function SessionOverview({
  still = false,
  day,
  pastWeek,
  currentWeek,

  liveElsewhere,
  coachName,
  picture = null,
  onBack,
  onStart,
  onResume,
  onContinue,
  continueWaits = null,
  onMessage,
  autoStart = false,
  focusExercise = null,
}: {
  /** Put back after a reload: no slide in. */
  still?: boolean;
  day: SessionDay;
  pastWeek: boolean;
  currentWeek: boolean;
  /** Another session is live: this one cannot start until it is finished. */
  liveElsewhere: string | null;
  /** The exercise a link points at (24 Oct, Alex): it opens, folded out, and the screen lands on it. */
  focusExercise?: number | null;
  coachName: string;
  /** The client's own training picture behind the header; none, the stock one. */
  picture?: string | null;
  onBack: () => void;
  /** The client picked a gym (or there was nothing to pick) and pressed Start. */
  onStart: (gym: GymOption | null) => void;
  onResume: () => void;
  /** Continue workout (2 Dec, Alex: Edit workout and Reopen read alike, "one option… restart from where I left off but
      not from 0"): the finished session back in progress, every set kept, its clock from where it stopped; answers with
      what went wrong, or null. */
  onContinue?: () => Promise<string | null>;
  /** Why Continue workout waits, as a fact under it (`Not sent yet`); null when it can go. */
  continueWaits?: string | null;
  /** The chat with the coach, this session linked to the next message. */
  onMessage?: () => void;
  /** Arrived from Home's Start: open the gym question (or start) at once. */
  autoStart?: boolean;
}) {
  const status = sessionStatus(day, pastWeek);
  const live = status === "live";
  // Ended counts as over, finished or not.
  const done = status === "done" || status === "unfinished";
  const now = useTicker(live);
  const ms = elapsedMs(day.startedAt, day.endedAt, now, day.pausedMs);
  const gymName = day.gyms.find((g) => g.id === day.gymId)?.name ?? null;
  const planned = plannedSets(day);
  const logged = loggedSets(day);
  const [gymOpen, setGymOpen] = useState(false);
  // The ⋯ menu and the "couldn't do this session" sheet it opens.
  // The sheet rides on the keyboard (--kb under kb-open, the end of globals.css), so the reason box stays in view.
  const [menuOpen, setMenuOpen] = useState(false);
  useDismiss(menuOpen, () => setMenuOpen(false));
  const [skipOpen, setSkipOpen] = useState(false);
  // Continue workout goes at a tap (2 Dec, Alex): nothing is lost by it, so nothing is asked; what stops it is said as a
  // fact under its words, in rust when it failed.
  const [contProblem, setContProblem] = useState<string | null>(null);
  const [continuing, setContinuing] = useState(false);
  if (!menuOpen && contProblem) setContProblem(null);
  const contBlocked = liveElsewhere ? `Finish ${liveElsewhere} first` : continueWaits;
  const continueNow = async () => {
    if (!onContinue || continuing || contBlocked) return;
    setContProblem(null);
    setContinuing(true);
    const problem = await onContinue();
    setContinuing(false);
    if (problem) setContProblem(problem);
    else setMenuOpen(false);
  };
  const [skipDraft, setSkipDraft] = useState(day.skipReason);
  // Kept on the phone and sent behind (7 Nov, workoutOutbox.ts): the sheet closes at once, signal or none.
  const submitSkip = (value: string = skipDraft) => {
    const next = value.trim();
    enqueueWorkout({ kind: "skip", text: next, dayId: day.key, startedAt: null });
    setSkipOpen(false);
    if (next) onBack();
  };
  const pill = STATUS_LABEL[status];
  const pillClass = status;

  const [seenAuto, setSeenAuto] = useState(false);
  // Always the question (13 Nov, Alex: one gym went straight in, with no One-time gym or Add a gym):
  // the pop-up, last used preselected; none yet, it opens on its Add form.
  const start = () => setGymOpen(true);
  // Arrived from Home's Start: straight into the gym question, or the start.
  if (autoStart !== seenAuto) {
    setSeenAuto(autoStart);
    if (autoStart && !liveElsewhere && currentWeek) start();
  }

  return (
    <div className={`app-layer app-layer-push so-screen${still ? " still" : ""}`} role="dialog" aria-label={day.title}>
      <header className="so-head" style={picture ? { backgroundImage: `url("${pic(picture, 1080)}")`, backgroundPosition: "center" } : undefined}>
        <div className="so-head-row">
        <button data-back type="button" className="so-back" onClick={onBack} aria-label="Back to training">
          <ChevronLeftIcon />
        </button>
        {((currentWeek && !done && !live) || done) && (
          <button type="button" className="so-back so-more" onClick={() => setMenuOpen((o) => !o)} aria-label="More" aria-expanded={menuOpen}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="5" cy="12" r="1.8" fill="currentColor" />
              <circle cx="12" cy="12" r="1.8" fill="currentColor" />
              <circle cx="19" cy="12" r="1.8" fill="currentColor" />
            </svg>
          </button>
        )}
        {menuOpen && (
          <>
            <button data-back data-back-layer type="button" className="wo-menu-scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />
            <div className="wo-menu so-menu" role="menu">
              {done ? (
              <>
              {onContinue && (
                <button
                  type="button"
                  role="menuitem"
                  className={`wo-menu-row so-menu-cont${contBlocked ? " off" : ""}`}
                  aria-disabled={contBlocked ? true : undefined}
                  disabled={continuing}
                  onClick={continueNow}
                >
                  <svg className="so-menu-ico edit" viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M10 8.5v7l5.5-3.5z" />
                  </svg>
                  <span className="so-menu-words">
                    Continue workout
                    {(contProblem || contBlocked) && <small className={contProblem ? "bad" : undefined}>{contProblem ?? contBlocked}</small>}
                  </span>
                </button>
              )}
              {onMessage && (
                <button
                  type="button"
                  role="menuitem"
                  className="wo-menu-row"
                  onClick={() => {
                    setMenuOpen(false);
                    onMessage();
                  }}
                >
                  <svg className="so-menu-ico edit" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3.3 6.4a1.7 1.7 0 0 1 1.7-1.7h14a1.7 1.7 0 0 1 1.7 1.7v8.4a1.7 1.7 0 0 1-1.7 1.7H9.7l-4.4 3.8v-3.8H5a1.7 1.7 0 0 1-1.7-1.7z" />
                  </svg>
                  Message {coachName}
                </button>
              )}
              </>
              ) : (
              <button
                type="button"
                role="menuitem"
                className="wo-menu-row"
                onClick={() => {
                  setMenuOpen(false);
                  setSkipDraft(day.skipReason);
                  setSkipOpen(true);
                }}
              >
                <svg className="so-menu-ico" viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="16" rx="2" />
                  <path d="M3 10h18M8 3v4M16 3v4M10 14l4 4M14 14l-4 4" />
                </svg>
                Couldn&rsquo;t train
              </button>
              )}
            </div>
          </>
        )}
        </div>
        <div className="so-kicker">
          <Bars parts={[`Week ${day.week}`, `Session ${day.index}`]} />
        </div>
        <div className="so-title-row">
          <h1 className="so-title">{day.title}</h1>
          {status !== "upcoming" && (
          <span className={`so-pill ${pillClass}`}>
            {live && <span className="so-pill-dot" aria-hidden="true" />}
            {pill}
          </span>
          )}
        </div>
        {/* Live, no line here (17 Oct, Alex): the gym and the elapsed time are already in the stats and on Resume. */}
        {/* A missed one has no line: its Missed pill says it (3 Nov, Alex: the words audit). */}
        {status === "skipped" && (
        <p className="so-sub">
          <Bars parts={["Couldn't train", day.skipReason]} />
        </p>
        )}
        {(done || live) && (
        <div className="so-stats">
          {done ? (
            <>
              <div className="so-stat">
                <b>{day.endedAt ? dayWords(trainedDay(day)) : "—"}</b>
                <small>Date</small>
              </div>
              <div className="so-stat">
                <b className="so-stat-text">{gymName ?? "—"}</b>
                <small>Gym</small>
              </div>
              <div className="so-stat">
                <b>{day.startedAt && day.endedAt ? clock(elapsedMs(day.startedAt, day.endedAt, null, day.pausedMs)) : "—"}</b>
                <small>Time</small>
              </div>
            </>
          ) : (
            <>
              <div className="so-stat">
                <b>{day.exercises.length}</b>
                <small>Exercises</small>
              </div>
              <div className="so-stat">
                <b>{live ? `${logged}/${planned}` : planned}</b>
                <small>Sets</small>
              </div>
              <div className="so-stat">
                <b>{live ? clock(ms) : `~${estimateMinutes(day)}m`}</b>
                <small>{live ? "Elapsed" : "Est. time"}</small>
              </div>
            </>
          )}
        </div>
        )}
      </header>

      <div className="so-body">
        {/* The note written at its end, at the top (5 Dec, Alex: a session stopped early, "I was thinking of also being
            able to see the note there, at the top of it"): the pen and Your note over the words, flat on the page. */}
        {day.sessionNote.trim() && (
          <div className="so-mynote">
            <span className="so-mynote-head">
              <NoteIcon size={16} />
              Your note
            </span>
            <p className="so-mynote-text">{day.sessionNote.trim()}</p>
          </div>
        )}
        <div className="so-list-head">
          <h2>{done ? "What you did" : "Exercises"}</h2>
        </div>
        <div className="so-list">
          {day.exercises.map((ex, i) => (
            <ExerciseCard key={ex.id} exercise={ex} index={i + 1} done={done} coachName={coachName} gymId={day.gymId} landed={ex.id === focusExercise} />
          ))}
          {day.cardio.map((c, i) => (
            <CardioFold key={`c${c.id}`} cardio={c} index={day.exercises.length + i + 1} done={done} />
          ))}
        </div>
      </div>

      {/* A session still going in a past week (13 Oct) can be resumed, so it can be ended. */}
      {(currentWeek || live) && !done && status !== "skipped" && (
        <div className="so-cta">
          {live ? (
            <button type="button" className="so-start" onClick={onResume}>
              <span>
                <Bars parts={["Resume", clock(ms)]} />
              </span>
            </button>
          ) : (
            <>
              <button type="button" className="so-start" onClick={start} disabled={!!liveElsewhere}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M8 5.5v13l11-6.5z" />
                </svg>
                Start session
              </button>
              {liveElsewhere && <span className="so-cta-note">Finish {liveElsewhere} first</span>}
            </>
          )}
        </div>
      )}

      {skipOpen && (
        <div className="wo-sheet-scrim" onClick={() => setSkipOpen(false)}>
          <div className="wo-sheet" role="dialog" aria-modal="true" aria-label="Couldn't train" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && setSkipOpen(false)}>
            <span className="wo-sheet-grab" aria-hidden="true" />
            {/* The title alone (3 Nov, Alex: the words audit). */}
            <h2 className="wo-sheet-title">Couldn&rsquo;t train</h2>
            <textarea
              className="wo-sheet-input so-skip-input"
              value={skipDraft}
              autoFocus
              rows={3}
              maxLength={300}
              placeholder="Holiday, work trip, sick, injured, no time…"
              onChange={(e) => setSkipDraft(e.target.value)}
            />
            <button type="button" className="wo-sheet-btn" disabled={!skipDraft.trim()} onClick={() => submitSkip()}>
              Send
            </button>
            {/* Remove in red words, as every destructive word (3 Nov, Alex: the words audit). */}
            {day.skipReason && (
              <button type="button" className="wo-sheet-text" style={{ color: "#b42318" }} onClick={() => submitSkip("")}>
                Remove
              </button>
            )}
          </div>
        </div>
      )}
      {gymOpen && (
        <GymPickerDialog
          gyms={day.gyms}
          gymId={day.gymId}
          mode="start"
          dayId={day.key}
          onPick={(g) => {
            setGymOpen(false);
            onStart(g);
          }}
          onClose={() => setGymOpen(false)}
        />
      )}
    </div>
  );
}

function ExerciseCard({ exercise, index, done, coachName, gymId, landed = false }: { exercise: SessionExercise; index: number; done: boolean; coachName: string; gymId: number | null; /** A link points here: open, and land on it. */ landed?: boolean }) {
  const exDone = isDone(exercise);
  // The weight at the session's gym, as the workout shows it.
  const targetWeight = (gymId != null ? exercise.gymTargets?.[gymId] : null) ?? exercise.targetWeight;
  // The prescription as the exercise page's table (3 Nov, Alex): the same columns in the same order, the weight in the
  // exercise's unit. Swapped, a naked sheet (4 Nov, Alex: "when we swap an exercise, it should just be a naked sheet"):
  // the targets were set for the exercise it replaced, so none show, as on the exercise page.
  const swapped = exercise.swap != null;
  const targets = swapped ? [] : targetColumns({ sets: exercise.coachSets ?? exercise.sets, reps: exercise.reps, weightKg: targetWeight, unit: exercise.unit ?? "kg", rpe: exercise.targetRpe, tempo: exercise.tempo, rest: exercise.rest, time: exercise.time, distance: exercise.distance, own: exercise.own });
  const ask = exercise.videoRequest;
  // Against the last time: the heaviest set then and now.
  const top = (sets: { weight: number | null }[]) => sets.reduce<number | null>((m, s) => (s.weight != null && (m == null || s.weight > m) ? s.weight : m), null);
  const nowTop = top(exercise.logs);
  // Swapped, last time was another lift (as the exercise page reads it): no change against it (4 Nov, review).
  const lastHere = lastSetsHere(exercise, gymId);
  const thenTop = lastHere && !swapped ? top(lastHere.sets) : null;
  const delta = nowTop != null && thenTop != null ? roundTo(nowTop - thenTop, 2) : null;
  const [open, setOpen] = useState(landed);
  const cardRef = useRef<HTMLDivElement>(null);
  // Arriving from a link (24 Oct, Alex): open, then brought to the middle and lit, once the summary has slid in.
  useEffect(() => {
    if (!landed) return;
    setOpen(true);
    return landOnSoon(() => cardRef.current, "center", 360);
  }, [landed]);
  // The photo or video and the coach's reply open from here too (10 Oct): a finished session keeps them on the exercise they came from.
  const [videoOpen, setVideoOpen] = useState(false);
  const media = ask?.media === "photo" ? "photo" : "video";
  if (done) {
    // What was sent and the coach's reply, as the workout shows them (12 Nov, Alex: B of
    // docs/boards/workout-hidden-mockup.html): a mark on the row, so a shut session says which exercise holds something,
    // and the workout's own row under the sets, opening the same sheet. Only this session's own: a reply carried from an
    // earlier session is not shown on a finished one.
    const sent = askShown(ask, swapped, true) ? ask : null;
    return (
      <div ref={cardRef} className={`so-card so-card-fold${open ? " open" : ""}${exDone ? " done" : ""}`}>
        <button type="button" className="so-card-row so-card-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <span className={`so-num${exDone ? " done" : ""}`}>{exDone ? <DoneCheck size={22} /> : index}</span>
          <span className="so-card-main">
            <span className="so-card-name">{shownName(exercise)}</span>
          </span>
          {/* The coach's marks, in their colours, as on the workout's finish list (13 Nov, Alex). */}
          <ExerciseMarks ex={exercise} finished />
          {delta != null && delta !== 0 && (
            <span className={`so-delta${delta > 0 ? " up" : ""}`}>
              {delta > 0 ? "+" : "−"}
              {Math.abs(delta)} kg
            </span>
          )}
          <span className={`so-card-chev${open ? " up" : ""}`} aria-hidden="true" />
        </button>
        <SoFold open={open}>
          <div className="so-card-body">
            {exercise.logs.length > 0 ? (
              // The set on the left, its numbers to the right; an RPE column
              // only when some set has one.
              <div className={`so-sets${exercise.logs.some((l) => l.rpe != null) ? " rpe" : ""}`}>
                {exercise.logs
                  .slice()
                  .sort((a, b) => a.setNumber - b.setNumber)
                  .map((l) => (
                    <div key={l.id} className="so-set">
                      <span className="so-set-n">
                        <Bars parts={[`Set ${l.setNumber}`, l.setNumber > exercise.sets && "Extra", exercise.pbSets?.includes(l.setNumber) && <b key="pb" className="tr-x-pb">PB</b>]} />
                      </span>
                      <span>{l.weight != null ? `${kgToUnit(l.weight, "kg")} kg` : "–"}</span>
                      <span>{l.reps != null ? `${l.reps} reps` : "–"}</span>
                      {exercise.logs.some((x) => x.rpe != null) && <span>{l.rpe != null ? `RPE ${l.rpe}` : "–"}</span>}
                    </div>
                  ))}
              </div>
            ) : (
              <div className="so-notlogged">Not logged</div>
            )}
            {sent && (
              <div className="lw so-video-past">
                <VideoAskRow ask={sent} coachName={coachName} onOpen={() => setVideoOpen(true)} />
              </div>
            )}
            {videoOpen && sent && <VideoAskSheet ask={sent} assignmentId={exercise.id} exerciseName={shownName(exercise)} coachName={coachName} finished onClose={() => setVideoOpen(false)} />}
          </div>
        </SoFold>
      </div>
    );
  }
  return (
    <div ref={cardRef} className={`so-card so-card-fold${open ? " open" : ""}${exDone ? " done" : ""}`}>
      <button type="button" className="so-card-row so-card-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className={`so-num${exDone ? " done" : ""}`}>{exDone ? <DoneCheck size={22} /> : index}</span>
        <span className="so-card-main">
          <span className="so-card-name">{shownName(exercise)}</span>
          {exercise.swap && <span className="so-card-summary">Instead of {exercise.name}</span>}
        </span>
        <span className={`so-card-chev${open ? " up" : ""}`} aria-hidden="true" />
      </button>
      <SoFold open={open}>
        <div className="so-card-body">
          <TargetTable cols={targets} />
          {/* Swapped, the coach's cue was for the exercise it replaced, as on the exercise page (17 Oct, Alex; 4 Nov, review). */}
          {exercise.note.text && !swapped && <CoachNote assignmentId={exercise.id} note={exercise.note} />}
          {ask && (
            <button type="button" className={`so-video${ask.reply ? " replied" : ask.src ? " sent" : ""}`} onClick={() => setVideoOpen(true)}>
              {media === "photo" ? (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 8.5A1.5 1.5 0 0 1 4.5 7H8l1.5-2.5h5L16 7h3.5A1.5 1.5 0 0 1 21 8.5V18a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z" />
                  <circle cx="12" cy="13" r="3.4" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="3" y="6" width="13" height="12" rx="2" />
                  <path d="M16 10l5-3v10l-5-3z" />
                </svg>
              )}
              <span>{ask.reply ? (ask.carried ? `${coachName}'s reply on this exercise` : `${coachName} replied to your ${media}`) : ask.src ? `${media === "photo" ? "Photo" : "Video"} sent` : `${coachName} asked for a video`}</span>
              <b>{ask.reply ? "Open" : ask.src ? "View" : "Record"}</b>
            </button>
          )}
          {videoOpen && <VideoAskSheet ask={ask} assignmentId={exercise.id} exerciseName={exercise.swap?.name ?? exercise.name} coachName={coachName} onClose={() => setVideoOpen(false)} />}
        </div>
      </SoFold>
    </div>
  );
}

// A row's body opening as every client fold does (3 Nov, Alex: "the session overview as well expand in the same
// smoothness"; the shared fold block at the end of globals.css): rows 0fr → 1fr over 340ms. What is inside is made the
// first time it opens (a coach's note in it is read on sight) and kept after, so it can fold away smoothly too.
function SoFold({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [ever, setEver] = useState(open);
  if (open && !ever) setEver(true);
  return (
    <div className={`so-fold${open ? " open" : ""}`} aria-hidden={!open} inert={!open}>
      <div className="so-fold-in">{ever && children}</div>
    </div>
  );
}

// Cardio on a finished session: a folded row like the exercises. Open, it
// shows the targets and whether it was done. The coach's note is guidance
// for doing it, so it stays off the review.
function CardioFold({ cardio, index, done }: { cardio: SessionCardio; index: number; done: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`so-card so-card-fold${open ? " open" : ""}${cardio.done ? " done" : ""}`}>
      <button type="button" className="so-card-row so-card-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className={`so-num${cardio.done ? " done" : ""}`}>{cardio.done ? <DoneCheck size={22} /> : index}</span>
        <span className="so-card-main">
          <span className="so-card-name">{cardio.swap ?? cardio.name}</span>
          {cardio.swap && <span className="so-card-summary">Instead of {cardio.name}</span>}
        </span>
        <span className={`so-card-chev${open ? " up" : ""}`} aria-hidden="true" />
      </button>
      <SoFold open={open}>
        <div className="so-card-body">
          {done ? (
            <div className={cardio.done ? "so-cardio-done" : "so-notlogged"}>{cardio.done ? "Done" : "Not done"}</div>
          ) : (
            <>
              {/* Swapped, a naked sheet (4 Nov, Alex): the targets were the replaced cardio's. */}
              {!cardio.swap && <TargetTable cols={cardioColumns(cardio)} />}
              {cardio.notes && !cardio.swap && <CoachNote assignmentId={null} note={{ text: cardio.notes, dateLabel: "", unread: false }} />}
            </>
          )}
        </div>
      </SoFold>
    </div>
  );
}
