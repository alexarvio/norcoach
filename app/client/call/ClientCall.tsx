"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { CallControls, CallVideo, CameraOffIcon, SpeakerIcon, type CallRoomApi } from "../../components/call";
import { clock } from "../../lib/clientDates";
import { pic } from "../../lib/pic";
import { Bars } from "../Bars";
import type { ClientCallView } from "./types";
import "./client-call.css";

// The client in the call (3 Dec, Alex: docs/boards/call-room-in-mockup.html, "Alex in the call: the call, nothing else"):
// the coach's video fills the screen, cropped to it (a shared screen kept whole), their own camera in the top right
// corner, the time since it started over the controls (no countdown on their side): mic, camera, flip (the back camera,
// to show a squat) and Leave in rust. Leave asks in place and only takes them out: the coach stays, and Home's row
// offers Join again while the room is open. Nothing else of the app shows. While it is on the screen stays awake where
// the browser offers it (navigator.wakeLock), and Android's back asks Leave the call? (never leaves by itself).

/** The coach's face: their picture, else their initial; the ring breathing out of it while they are in the room. */
export function CoachFace({ name, photoPath, big = false, inRoom = false }: { name: string; photoPath: string | null; big?: boolean; inRoom?: boolean }) {
  return (
    <span className={`ccl-face${big ? " big" : ""}${inRoom ? " in" : ""}`} aria-hidden="true">
      <span className="ccl-face-in">
        {photoPath ? (
          // eslint-disable-next-line @next/next/no-img-element -- the coach's own picture, served by the app
          <img src={pic(photoPath, 480)} alt="" decoding="async" />
        ) : (
          (name.trim().charAt(0) || "C").toUpperCase()
        )}
      </span>
    </span>
  );
}

/** The time since the call started: `4:10`, `12:10`, `1:02:45` past the hour, as the coach's clock and the workout's
 *  read it (3 Dec review: it read `04:10`). */
function sinceWords(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** A call's length: `31 min`, `1 h 5 min`. */
export function lengthWords(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** The screen kept awake while the call is on (where the browser has a wake lock), asked again on coming back to the
 *  front: the phone lets it go whenever the page is hidden. */
function useWakeLock() {
  useEffect(() => {
    const lock = typeof navigator !== "undefined" && "wakeLock" in navigator ? navigator.wakeLock : null;
    if (!lock) return;
    let held: WakeLockSentinel | null = null;
    let gone = false;
    const ask = () => {
      if (gone || document.visibilityState !== "visible" || (held && !held.released)) return;
      lock
        .request("screen")
        .then((s) => {
          if (gone) void s.release().catch(() => {});
          else held = s;
        })
        .catch(() => {});
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", ask);
      const h = held;
      held = null;
      if (h && !h.released) void h.release().catch(() => {});
    };
  }, []);
}

export default function ClientCall({
  call,
  coachFirst,
  coachPhoto,
  room,
  startedMs,
  onLeave,
}: {
  call: ClientCallView;
  coachFirst: string;
  coachPhoto: string | null;
  room: CallRoomApi;
  /** When both were in (the server's started_at, else when the coach was first seen here); null before. */
  startedMs: number | null;
  /** Leave, once asked: out of the call, the coach staying in it. */
  onLeave: () => void;
}) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const t = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, []);
  useWakeLock();
  // Flip on a phone (a touch screen), where there is a back camera to show; never a dead button on a laptop.
  const [phone] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches);

  // A shared screen is kept whole; their camera fills the screen.
  const screen = room.remote?.screen ?? null;
  const theirs = screen ?? room.remote?.camera ?? null;
  const own = room.local.camera;
  const since = startedMs != null && now != null ? sinceWords(now - startedMs) : null;

  // Android's back (app/lib/androidBack.ts clicks the layer's last [data-back]): Leave's question, or back out of it.
  const backKey = (e: MouseEvent<HTMLButtonElement>) => {
    const box = e.currentTarget.parentElement;
    const cancel = box?.querySelector<HTMLButtonElement>(".crm-ask-cancel");
    if (cancel) {
      cancel.click();
      return;
    }
    box?.querySelector<HTMLButtonElement>(".crm-leave")?.click();
  };

  return (
    <div className="ccl-call">
      {theirs ? (
        <CallVideo track={theirs} fit={screen ? "contain" : "cover"} className="ccl-big" label={screen ? `${coachFirst}'s screen` : `${coachFirst}'s camera`} />
      ) : (
        // Nobody to show: their face, and when they join (Join works before the coach is in; the client waits here), or
        // the join screen's `Waiting for Finlay` once the call has started and they dropped out; in, camera off, their name.
        <div className="ccl-wait" aria-live="polite">
          <CoachFace name={coachFirst} photoPath={coachPhoto} big />
          {room.remote ? <b>{coachFirst}</b> : <span>{startedMs != null ? `Waiting for ${coachFirst}` : `${coachFirst} joins at ${clock(call.startIso)}`}</span>}
        </div>
      )}
      <div className="ccl-self">{own ? <CallVideo track={own} mirrored={room.facingMode === "user"} label="Your camera" /> : <CameraOffIcon size={22} />}</div>
      {room.connection === "reconnecting" && (
        <span className="ccl-chip" role="status">
          Reconnecting…
        </span>
      )}
      {room.audioBlocked && (
        <button type="button" className="ccl-chip ccl-sound" onClick={room.startAudio}>
          <SpeakerIcon size={16} />
          Turn on sound
        </button>
      )}
      {since && (
        <span className="ccl-clock" aria-label={`In the call for ${since}`}>
          {since}
        </span>
      )}
      <CallControls
        className="ccl-ctrls"
        size={56}
        micOn={room.micOn}
        onMic={() => void room.toggleMic()}
        camOn={room.camOn}
        onCamera={() => void room.toggleCamera()}
        onFlip={phone ? () => void room.flip() : undefined}
        hangUp={{ kind: "leave", onConfirm: onLeave }}
      />
      <button type="button" data-back className="ccl-backkey" tabIndex={-1} onClick={backKey}>
        Leave the call?
      </button>
    </div>
  );
}

/** The coach ended the call (End deleted the room), or the client joined it on another device: on the dark, the coach's
 *  face, the call, `Ended | 31 min`, and Done back to the app. */
export function CallEnded({
  call,
  coachFirst,
  coachPhoto,
  startedMs,
  endedIso,
  elsewhere = false,
  onDone,
}: {
  call: ClientCallView;
  coachFirst: string;
  coachPhoto: string | null;
  startedMs: number | null;
  /** The server's end, when a beat brought it; else the moment this screen came. */
  endedIso: string | null;
  elsewhere?: boolean;
  onDone: () => void;
}) {
  const [seen, setSeen] = useState<number | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setSeen(Date.now()), 0);
    return () => window.clearTimeout(t);
  }, []);
  const endMs = endedIso ? Date.parse(endedIso) : seen;
  const mins = !elsewhere && startedMs != null && endMs != null && endMs > startedMs ? Math.max(1, Math.round((endMs - startedMs) / 60000)) : null;
  return (
    <div className="ccl-end" aria-live="polite">
      <CoachFace name={coachFirst} photoPath={coachPhoto} big />
      <h2 className="ccl-end-title">{call.title}</h2>
      <p className="ccl-end-facts">
        <Bars parts={[elsewhere ? "Joined on another device" : "Ended", mins != null ? lengthWords(mins) : null]} />
      </p>
      <button type="button" data-back className="ccl-done" onClick={onDone}>
        Done
      </button>
    </div>
  );
}
