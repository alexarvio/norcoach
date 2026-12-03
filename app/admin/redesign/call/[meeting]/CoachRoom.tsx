"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { useRouter } from "next/navigation";
import {
  CallControls,
  CallVideo,
  CameraIcon,
  canPickSpeaker,
  ChevronDownIcon,
  deviceName,
  DevicePicker,
  MicIcon,
  MicLevel,
  MicOffIcon,
  previewErrorWords,
  SpeakerIcon,
  useCallRoom,
  useLocalPreview,
  type CallTrack,
  type DeviceKind,
} from "../../../../components/call";
import { updateMeetingAction } from "../../../../lib/actions";
import type { RoomPhase } from "../../../../lib/meetingDates";
import { clientTab } from "../../paths";
import { SaveStatus } from "../../SaveStatus";
import { Sep, SepJoin } from "../../Sep";
import { useNow } from "../clock";
import "../room.css";

// The coach's room in the whole window (3 Dec, Alex: docs/calls-plan.md, phase 1a; docs/boards/call-room-before-mockup.html,
// "The lobby", and call-room-in-mockup.html, the room with the panel shut, the panel being phase 2). On the website's
// dark to the window's edges with the faint star cropped off the top right, as board 1's lobby has it; ‹ and the
// client's name at the top left go back to where the coach came from.
// - The lobby: the coach's own camera big with the mic and camera on it and the mic's level under it; on the right on
//   paper who, whether they are in the room already, the call, Join (the screen's one pill, the brand's), the camera, mic
//   and speaker each a floating list, the prep notes (typed here too, saving themselves) and what they agreed last time.
//   Before the room opens (15 minutes before the start) it says when it opens and Join waits.
// - The call: the client big and never cropped (a phone is portrait), the coach's own camera beside them and never over
//   their face, the clock at the top (the time since both were in, then the time left), the controls under the video:
//   mic, camera (each with its devices), share screen, then End, which asks in place and ends it for both. Esc never
//   ends it. A dropped connection says Reconnecting… while LiveKit tries.
// - Ended: Call ended with when, and the way back to the client's Meetings tab (the wrap-up is phase 4).

export type CoachRoomProps = {
  clientId: number;
  meetingId: number;
  /** The zone the coach is looking from (viewZone.ts): every time on the page is written in it. */
  zone: string;
  client: { name: string; first: string; face: string | null };
  coach: { first: string; face: string | null };
  call: {
    /** The topic; empty: the kind's name stands in, faint. */
    title: string;
    kind: { label: string; color: string; rgb: string; icon: string };
    /** Today, Tomorrow or `Wed 2/12`, where the coach is looking from. */
    dayWord: string;
    startTime: string;
    endTime: string;
    /** 15 minutes before the start. */
    opensTime: string;
    startIso: string;
    endIso: string;
    opensAt: string;
    closesAt: string;
    prepNotes: string;
  };
  room: { phase: RoomPhase; startedAt: string | null; endedAt: string | null; completed: boolean };
  /** Last time's To focus on: the client's live list and the day of the call that set it. */
  focus: { goals: string[]; date: string | null } | null;
};

/** Typed words go this long after the typing stops (as the Meetings tab's). */
const QUIET_MS = 800;

/** A moment as a 24-hour clock in the coach's zone. */
function clockIn(iso: string, zone: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  }
}

/** Minutes as words: `8 min`, `1 h`, `1 h 5 min`. */
function minWords(n: number): string {
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Since both were in: 4:10, past an hour 1:04:10. */
function elapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** A round face: the picture, else the initial on white with the hairline. */
function Face({ src, name, size, className }: { src: string | null; name: string; size: number; className?: string }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) } as CSSProperties;
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={`ccr-face ${className ?? ""}`} src={src} alt="" style={style} />
  ) : (
    <span className={`ccr-face ccr-face-none ${className ?? ""}`} style={style} aria-hidden="true">
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

/** The video's own shape, read from the element as frames come (a phone turned, a laptop joining): width over height. */
function useVideoShape(box: RefObject<HTMLDivElement | null>, track: CallTrack | null): number | null {
  const [shape, setShape] = useState<number | null>(null);
  useEffect(() => {
    const v = box.current?.querySelector("video");
    if (!v || !track) return;
    const read = () => {
      if (v.videoWidth && v.videoHeight) setShape(v.videoWidth / v.videoHeight);
    };
    const first = requestAnimationFrame(read);
    v.addEventListener("loadedmetadata", read);
    v.addEventListener("resize", read);
    return () => {
      cancelAnimationFrame(first);
      v.removeEventListener("loadedmetadata", read);
      v.removeEventListener("resize", read);
    };
  }, [box, track]);
  return shape;
}

export default function CoachRoom(p: CoachRoomProps) {
  const { clientId, meetingId, zone, client, coach, call } = p;
  const router = useRouter();
  const now = useNow();
  const preview = useLocalPreview();
  const [endedHere, setEndedHere] = useState<string | null>(null);

  // Where the room stands: from the server as the page was drawn, then by the clock (the room opens 15 minutes before
  // and closes an hour after the end), closed for good once ended, completed or cancelled.
  const opens = Date.parse(call.opensAt);
  const closes = Date.parse(call.closesAt);
  const byClock: RoomPhase = now == null ? p.room.phase : now < opens ? "before" : now > closes ? "closed" : "open";
  const phaseNow: RoomPhase = p.room.phase === "closed" ? "closed" : byClock;

  // The call itself. The beat (where the coach is, every 10 s) runs while the room is open or the call is on.
  const [beat, setBeat] = useState(phaseNow === "open");
  const room = useCallRoom(meetingId, { as: "coach", heartbeat: beat });
  const live = room.connection === "connected" || room.connection === "reconnecting";
  const inCall = live || room.connection === "connecting";
  const rs = room.roomState;
  const endedAt = endedHere ?? rs?.endedAt ?? p.room.endedAt;
  const completed = rs?.completed ?? p.room.completed;
  // Past its hour after the end a call still going is never cut off (docs/calls-plan.md): while the client is in the call
  // itself the room stays open here, so a coach who dropped out can Join again (the token route lets them; 3 Dec review).
  const stillGoing = rs?.clientStage === "call";
  const phase: RoomPhase = endedAt || completed ? "closed" : phaseNow === "closed" && stillGoing ? "open" : phaseNow;
  const wantBeat = phase === "open" || live;
  if (wantBeat !== beat) setBeat(wantBeat);
  const refused = room.joinError === "ended" || room.joinError === "closed" || room.joinError === "completed" ? room.joinError : null;
  const view: "lobby" | "call" | "ended" | "closed" = inCall ? "call" : room.endReason === "ended" || endedAt || refused === "ended" ? "ended" : phase === "closed" || refused ? "closed" : "lobby";

  // The lobby's camera and mic open as the lobby shows (a laptop needs no tap for them), again after a dropped call, and
  // are let go once the room is over. The mic's level needs its audio running: the first press anywhere wakes it.
  const { start, release } = preview;
  useEffect(() => {
    if (view === "lobby") void start();
    else if (view === "ended" || view === "closed") release();
  }, [view, start, release]);
  const wake = () => {
    if (preview.audioContext?.state === "suspended") void preview.audioContext.resume().catch(() => {});
  };

  // Back: where the coach came from in the admin (the browser's Back), else the client's Meetings tab (the room opened
  // straight from a link or a reload). Once the call is over, always the Meetings tab.
  const meetingsHref = clientTab("meetings", clientId);
  const back = useCallback(() => {
    let landedHere = true;
    try {
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      landedHere = !nav || new URL(nav.name).pathname === window.location.pathname;
    } catch {}
    if (!landedHere && window.history.length > 1) router.back();
    else router.push(meetingsHref);
  }, [router, meetingsHref]);
  const [askLeave, setAskLeave] = useState(false);
  const leaveCancel = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!askLeave) return;
    leaveCancel.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setAskLeave(false);
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [askLeave]);
  if (askLeave && !inCall) setAskLeave(false);

  // End, once its question is answered: the server ends the room for both; a refusal leaves the call on and says so.
  const [ending, setEnding] = useState(false);
  const [endFailed, setEndFailed] = useState(false);
  const endCall = async () => {
    setEnding(true);
    setEndFailed(false);
    const ok = await room.end();
    setEnding(false);
    if (ok) setEndedHere(new Date().toISOString());
    else setEndFailed(true);
  };

  // The first moment both were in (the clock counts from it), and the coach's own camera: LiveKit's once sent, the
  // lobby's while joining.
  const startedAt = room.startedAt ?? p.room.startedAt;
  const selfTrack = room.local.camera ?? (room.connection === "connecting" && preview.camOn ? preview.videoTrack : null);
  const title = call.title || `${call.kind.label} call`;
  const kindTag = (
    <span className="ccr-kind" style={{ color: call.kind.color, background: `rgba(${call.kind.rgb}, 0.12)` }}>
      {call.kind.label}
    </span>
  );

  return (
    <div className={`ccr crm-room crm-wide ccr-is-${view}`} onPointerDown={wake}>
      <div className="ccr-top">
        {askLeave ? (
          <div className="ccr-leave" role="group" aria-label="Leave the call?">
            <span className="crm-ask-q">Leave the call?</span>
            <button ref={leaveCancel} type="button" className="crm-ask-cancel" onClick={() => setAskLeave(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="crm-ask-go crm-rust"
              onClick={() => {
                // Going elsewhere leaves the call (the room's unmount lets go of it); the client stays in the room.
                setAskLeave(false);
                back();
              }}
            >
              Leave
            </button>
          </div>
        ) : view === "ended" || view === "closed" ? (
          <button type="button" className="ccr-back" onClick={() => router.push(meetingsHref)}>
            ‹ <span>{client.name}</span>
          </button>
        ) : (
          // Mid-call, ‹ asks first: going elsewhere takes the coach out of the call (the call going small is phase 6).
          <button type="button" className="ccr-back" onClick={() => (inCall ? setAskLeave(true) : back())}>
            ‹ <span>{client.name}</span>
          </button>
        )}
        {view === "call" && <CallClock startedAt={startedAt} endIso={call.endIso} now={now} />}
        {(view === "ended" || view === "closed") && (
          <div className="ccr-capsule">
            <span>{view === "ended" ? "Call ended" : completed ? "Call completed" : "Room closed"}</span>
            <Sep />
            <span className="ccr-capsule-t">{view === "ended" && endedAt ? `${startedAt ? clockIn(startedAt, zone) : call.startTime} – ${clockIn(endedAt, zone)}` : `${call.startTime} – ${call.endTime}`}</span>
          </div>
        )}
      </div>

      {view === "lobby" && (
        <Lobby
          {...p}
          title={title}
          kindTag={kindTag}
          now={now}
          phase={phase}
          preview={preview}
          clientIn={!!rs?.clientIn}
          joining={room.connection === "connecting"}
          joinError={room.joinError}
          dropped={room.endReason === "error" ? "Connection lost" : room.endReason === "elsewhere" ? "In the call on another device" : null}
          onJoin={() => {
            wake();
            void room.join(preview.forCall());
          }}
        />
      )}

      {view === "call" && (
        <>
          <div className="ccr-stage">
            <span className="ccr-spacer" aria-hidden="true" />
            <div className="ccr-main">
              {room.remote ? (
                <RemoteVideo track={room.remote.screen ?? room.remote.camera} first={client.first} face={client.face} micOn={room.remote.micOn} />
              ) : (
                <div className="ccr-wait">
                  <Face src={client.face} name={client.first} size={64} />
                  <span>Waiting for {client.first}</span>
                </div>
              )}
              {/* A dropped connection while LiveKit tries again; their sound kept from playing until a press. */}
              <div className="ccr-chips" aria-live="polite">
                {room.connection === "reconnecting" && <span className="ccr-chip">Reconnecting…</span>}
                {room.audioBlocked && (
                  <button type="button" className="ccr-chip ccr-chip-go" onClick={room.startAudio}>
                    Turn on sound
                  </button>
                )}
              </div>
            </div>
            <div className="ccr-self">
              {selfTrack ? (
                <CallVideo track={selfTrack} mirrored label="Your camera" />
              ) : (
                <span className="ccr-self-off">
                  <Face src={coach.face} name={coach.first} size={40} />
                </span>
              )}
            </div>
          </div>
          <div className="ccr-ctrlrow">
            <CallControls
              micOn={live ? room.micOn : preview.micOn}
              onMic={() => live && void room.toggleMic()}
              micDevices={{ devices: preview.devices.audioinput, value: room.deviceIds.audioinput ?? preview.deviceIds.audioinput, onPick: (id) => void room.switchDevice("audioinput", id) }}
              camOn={live ? room.camOn : preview.camOn}
              onCamera={() => live && void room.toggleCamera()}
              cameraDevices={{ devices: preview.devices.videoinput, value: room.deviceIds.videoinput ?? preview.deviceIds.videoinput, onPick: (id) => void room.switchDevice("videoinput", id) }}
              screenOn={room.screenOn}
              onScreen={() => void room.toggleScreenShare()}
              hangUp={{ kind: "end", onConfirm: () => void endCall(), busy: ending || !live }}
            />
            {endFailed && <span className="ccr-endfail">Not ended</span>}
          </div>
        </>
      )}

      {(view === "ended" || view === "closed") && (
        <div className="ccr-over">
          <Face src={client.face} name={client.first} size={56} />
        </div>
      )}
    </div>
  );
}

/** The clock at the top of the call: the time since both were in, then how long is left of the booked time, soft rust
 *  in the last 5 minutes and `Over by 2 min` after; nothing ends by itself. */
function CallClock({ startedAt, endIso, now }: { startedAt: string | null; endIso: string; now: number | null }) {
  if (now == null) return null;
  const left = Date.parse(endIso) - now;
  const late = left <= 5 * 60000;
  const words = left > 0 ? `${minWords(Math.ceil(left / 60000))} left` : `Over by ${minWords(Math.max(1, Math.ceil(-left / 60000)))}`;
  return (
    <div className="ccr-clock" role="timer" aria-live="off">
      {startedAt && (
        <>
          <span className="ccr-dot ccr-pulse" aria-hidden="true" />
          <span className="ccr-tab">{elapsed(now - Date.parse(startedAt))}</span>
          <Sep />
        </>
      )}
      <span className={`ccr-left${late ? " ccr-late" : ""}`}>{words}</span>
    </div>
  );
}

/** The client big, their whole picture: a phone portrait, a laptop landscape, the box their video's own shape. */
function RemoteVideo({ track, first, face, micOn }: { track: CallTrack | null; first: string; face: string | null; micOn: boolean }) {
  const box = useRef<HTMLDivElement | null>(null);
  const shape = useVideoShape(box, track);
  // Their camera off: their face on the stage, in the shape their video had (a phone's, before any frame came).
  const style = { "--ccr-ar": String(shape ?? 9 / 16) } as CSSProperties;
  return (
    <div ref={box} className="ccr-remote" style={style}>
      {track ? (
        <CallVideo track={track} fit="contain" label={`${first}’s video`} />
      ) : (
        <span className="ccr-remote-off">
          <Face src={face} name={first} size={64} />
        </span>
      )}
      <span className="crm-glass">
        {first}
        {!micOn && <MicOffIcon size={13} />}
      </span>
    </div>
  );
}

type LobbyProps = CoachRoomProps & {
  title: string;
  kindTag: ReactNode;
  now: number | null;
  phase: RoomPhase;
  preview: ReturnType<typeof useLocalPreview>;
  clientIn: boolean;
  joining: boolean;
  joinError: ReturnType<typeof useCallRoom>["joinError"];
  dropped: string | null;
  onJoin: () => void;
};

/** Board 1's lobby: the camera on the left, the paper card on the right. */
function Lobby({ meetingId, client, coach, call, focus, title, kindTag, now, phase, preview, clientIn, joining, joinError, dropped, onJoin }: LobbyProps) {
  const start = Date.parse(call.startIso);
  // How soon, from the clock (none while the page is taken over).
  const soon =
    phase === "before"
      ? `Room opens ${call.opensTime}`
      : now == null
        ? null
        : now < start
          ? `Starts in ${minWords(Math.max(1, Math.ceil((start - now) / 60000)))}`
          : now - start < 60000
            ? "Starting now"
            : `Started ${minWords(Math.floor((now - start) / 60000))} ago`;
  // Why Join didn't go, in rust: never `before`, a plain fact the grey line above says already (3 Dec review).
  const joinWords =
    joinError === "unreachable" || joinError === "failed" || joinError === "not-found" || joinError === "wrong-side" || joinError === "signed-out" ? "Not connected" : joinError === "before" ? null : dropped;

  const camOn = preview.camOn && !!preview.videoTrack;
  return (
    <div className="ccr-lobby">
      <div className="ccr-prev">
        <div className="ccr-camwrap">
          <div className="ccr-cam">
            {camOn ? (
              <CallVideo track={preview.videoTrack} mirrored label="Your camera" />
            ) : preview.status === "error" && preview.error ? (
              <span className="ccr-cam-msg">
                <span>{previewErrorWords(preview.error)}</span>
                {preview.error !== "unsupported" && (
                  <button type="button" className="ccr-cam-retry" onClick={() => void preview.start()}>
                    Try again
                  </button>
                )}
              </span>
            ) : preview.status === "ready" ? (
              <span className="ccr-cam-off">
                <Face src={coach.face} name={coach.first} size={56} />
              </span>
            ) : null}
            <span className="crm-glass">{coach.first}</span>
            <div className="ccr-cam-tools">
              <CallControls micOn={preview.micOn} onMic={preview.toggleMic} camOn={preview.camOn} onCamera={() => void preview.toggleCam()} />
            </div>
          </div>
          <MicLevel track={preview.audioTrack} on={preview.micOn} context={preview.audioContext} />
        </div>
      </div>

      <div className="ccr-side">
        <div className="ccr-who">
          <Face src={client.face} name={client.first} size={44} />
          <div>
            <b>{client.name}</b>
            {clientIn && (
              <span className="ccr-in">
                <span className="ccr-dot ccr-pulse-paper" aria-hidden="true" />
                In the room
              </span>
            )}
          </div>
        </div>
        <h1 className="ccr-title">
          <span className={call.title ? "" : "ccr-untitled"}>{title}</span>
          {call.title ? kindTag : null}
        </h1>
        <div className="ccr-facts">
          <SepJoin parts={[call.dayWord, `${call.startTime} – ${call.endTime}`, soon]} />
        </div>
        {/* Not while the camera and mic are still opening (3 Dec review): the call would get nothing from the lobby. */}
        <button type="button" className="crm-join ccr-joinbtn" disabled={phase !== "open" || joining || preview.status === "starting"} onClick={onJoin}>
          Join
        </button>
        {joinWords && <p className="ccr-err">{joinWords}</p>}
        <Devices preview={preview} />
        <PrepNotes meetingId={meetingId} value={call.prepNotes} />
        {focus && (
          <>
            <span className="ccr-label">
              To focus on
              {focus.date && (
                <>
                  <Sep />
                  last time {focus.date}
                </>
              )}
            </span>
            <ul className="ccr-focus">
              {focus.goals.map((g, i) => (
                <li key={i}>
                  <i aria-hidden="true" />
                  {g}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

/** The camera, mic and speaker in use, each a floating list when there is more than one. The speaker only where the
 *  browser can send the sound to one (setSinkId; not Safari); its pick goes with Join to the call. */
function Devices({ preview }: { preview: ReturnType<typeof useLocalPreview> }) {
  const [open, setOpen] = useState<DeviceKind | null>(null);
  const now = useNow();
  // Read in the browser alone (the server can't know the speakers): after the first paint.
  const speakers = now != null && canPickSpeaker();
  const rows: { kind: DeviceKind; icon: ReactNode; label: string }[] = [
    { kind: "videoinput", icon: <CameraIcon size={17} />, label: "Cameras" },
    { kind: "audioinput", icon: <MicIcon size={17} />, label: "Microphones" },
    ...(speakers && preview.devices.audiooutput.length ? [{ kind: "audiooutput" as const, icon: <SpeakerIcon size={17} />, label: "Speakers" }] : []),
  ];
  return (
    <div className="ccr-devs">
      {rows.map(({ kind, icon, label }) => {
        const list = preview.devices[kind];
        const value = preview.deviceIds[kind];
        const at = Math.max(0, list.findIndex((d) => d.deviceId === value));
        const current = list[at];
        return (
          <div key={kind} className="ccr-dev">
            {icon}
            <span className={current ? "" : "ccr-none"}>{current ? deviceName(current, at) : "—"}</span>
            {list.length > 1 && (
              <button type="button" className="ccr-dev-dd" aria-label={label} aria-expanded={open === kind} onClick={() => setOpen((o) => (o === kind ? null : kind))}>
                <ChevronDownIcon size={14} />
              </button>
            )}
            {open === kind && (
              <DevicePicker
                devices={list}
                value={current?.deviceId}
                onPick={(id) => void preview.switchDevice(kind, id)}
                onClose={() => setOpen(null)}
                placement="below"
                align="right"
                label={label}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The call's prep notes, the coach's own (as on the Meetings tab): typed in place on an underline, going a moment after
 *  the typing stops and on leaving the field; where they stand is the tabs' one save status after the label (SaveStatus,
 *  docs/DESIGN-RULES-ADMIN.md §9: `Saving…` while typed words wait too, a failure `Not saved | Retry`). */
function PrepNotes({ meetingId, value }: { meetingId: number; value: string }) {
  const [text, setText] = useState(value);
  const [failed, setFailed] = useState(false);
  const [typed, setTyped] = useState(false);
  const [sending, setSending] = useState(0);
  const saved = useRef(value.trim());
  const latest = useRef(value);
  const timer = useRef<number | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const alive = useRef(true);

  const save = useCallback(() => {
    if (timer.current != null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    if (alive.current) setTyped(false);
    const v = latest.current.trim();
    if (v === saved.current) return;
    if (alive.current) setSending((n) => n + 1);
    chain.current = chain.current.then(async () => {
      try {
        if (v === saved.current) return;
        const f = new FormData();
        f.set("id", String(meetingId));
        f.set("prepNotes", v);
        try {
          await updateMeetingAction(f);
          saved.current = v;
          if (alive.current) setFailed(false);
        } catch {
          if (alive.current) setFailed(true);
        }
      } finally {
        if (alive.current) setSending((n) => Math.max(0, n - 1));
      }
    });
  }, [meetingId]);

  // Words still waiting go as the lobby closes (Join, or ‹).
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      save();
    };
  }, [save]);

  return (
    <>
      <span className="ccr-label">
        Prep notes
        <SaveStatus busy={typed || sending > 0} failed={failed} onRetry={save} />
      </span>
      <textarea
        className="ccr-prep"
        value={text}
        rows={3}
        aria-label="Prep notes"
        onChange={(e) => {
          setText(e.target.value);
          latest.current = e.target.value;
          setTyped(true);
          if (timer.current != null) window.clearTimeout(timer.current);
          timer.current = window.setTimeout(save, QUIET_MS);
        }}
        onBlur={save}
      />
    </>
  );
}
