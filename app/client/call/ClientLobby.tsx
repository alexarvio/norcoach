"use client";

import { useEffect, useState } from "react";
import { CallControls, CallVideo, CameraIcon, CameraOffIcon, previewErrorWords, type CallRoomApi, type LocalPreview } from "../../components/call";
import { ChevronLeftIcon } from "../../components/icons";
import { clock, clockRange, dayWords } from "../../lib/clientDates";
import { daysUntil, ROOM_LEAD_MIN } from "../../lib/meetingDates";
import { nativeApp } from "../../lib/native";
import { Bars } from "../Bars";
import { CoachFace } from "./ClientCall";
import type { ClientCallView } from "./types";
import "./client-call.css";

// The client's lobby (3 Dec, Alex: docs/boards/call-room-before-mockup.html, "The lobby, Finlay in the room"): on the
// room's dark, CALL as the title with ‹ back to the app, their own camera big (radius 22) with the mic and camera on it
// and `You` on glass; then the paper rising with the coach's face, the join screen's ring breathing out of it and
// `Finlay is in the room` in green while the coach is in, else no ring and `Finlay joins at 18:00` in grey; the call's
// name, `Today | 18:00 – 18:30`, and Join, the coach's brand pill. Join works before the coach is in: the client waits
// inside. The camera and mic start inside a tap (an iPhone's rule): Home's Join opens them as it opens this; arriving
// by a link, `Turn on camera` (or a tap on mic or camera) does. The first time, the phone asks in its own sheet.

export default function ClientLobby({
  call,
  coachFirst,
  coachPhoto,
  preview,
  room,
  onClose,
}: {
  call: ClientCallView;
  coachFirst: string;
  coachPhoto: string | null;
  preview: LocalPreview;
  room: CallRoomApi;
  onClose: () => void;
}) {
  // The phone's clock, for Today and whether the room is open yet.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const t = window.setInterval(tick, 15000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  const startMs = Date.parse(call.startIso);
  const endMs = Date.parse(call.endIso);
  const opensMs = startMs - ROOM_LEAD_MIN * 60000;
  const s = room.roomState;
  const refused = room.joinError;
  // Over: ended by the coach, completed, or its hour after the end gone by (the beat's word, or Join's). Never while the
  // coach is still in the call itself: a call going on is never cut off, and a client who dropped out joins again (3 Dec
  // review; the token route lets them).
  const stillGoing = s?.coachStage === "call";
  const over = !!s?.endedAt || !!s?.completed || (s?.phase === "closed" && !stillGoing) || refused === "ended" || refused === "completed" || refused === "closed";
  const before = !over && (now != null ? now < opensMs : s?.phase === "before");
  const coachIn = !over && !!s?.coachIn;
  const joining = room.connection === "connecting";

  const days = now != null ? daysUntil(startMs, now) : null;
  const day = days === 0 ? "Today" : days === 1 ? "Tomorrow" : dayWords(new Date(startMs), { weekday: "short" });

  // One line under Join when there is something to say: when it opens, or why Join didn't go (rust, as every error).
  const note: { text: string; rust: boolean } | null = over
    ? null
    : before || refused === "before"
      ? { text: `Room opens ${clock(new Date(opensMs))}`, rust: false }
      : refused === "failed" || refused === "unreachable"
        ? { text: "Not connected. Try again", rust: true }
        : refused
          ? { text: "Not available", rust: true }
          : room.endReason === "error"
            ? { text: "Connection lost", rust: true }
            : null;

  // Not while the camera and mic are still being opened (3 Dec review): Join would hand the call nothing and the
  // lobby's late camera would have nowhere to go.
  const opening = preview.status === "starting";
  const join = () => {
    if (joining || before || over || opening) return;
    // Inside the tap, so a phone lets the coach's sound play; the lobby's camera and mic go with it.
    void room.join(preview.forCall());
  };

  // A tap on mic or camera before anything is on starts them (the tap an iPhone wants), with that choice.
  const startIfIdle = () => {
    if (preview.status === "idle") void preview.start();
  };
  const onMic = () => {
    preview.toggleMic();
    startIfIdle();
  };
  const onCamera = () => {
    void preview.toggleCam();
    startIfIdle();
  };
  const turnOn = () => {
    if (preview.status === "ready" && preview.audioTrack) void preview.setCamOn(true);
    else void preview.start();
  };

  const camStandIn = (() => {
    if (preview.videoTrack) return null;
    if (preview.status === "starting") return <div className="ccl-cam-fact" />;
    if (preview.status === "error") {
      const fact = previewErrorWords(preview.error ?? "failed", nativeApp() ? "phone" : "browser");
      return (
        <div className="ccl-cam-fact">
          <span>{fact}</span>
          {preview.error === "failed" && (
            <button type="button" className="ccl-words" onClick={() => void preview.start()}>
              Try again
            </button>
          )}
        </div>
      );
    }
    if (!preview.camOn) {
      return (
        <div className="ccl-cam-fact">
          <CameraOffIcon size={28} />
        </div>
      );
    }
    return (
      <div className="ccl-cam-fact">
        <button type="button" className="ccl-cam-on" onClick={turnOn}>
          <CameraIcon size={18} />
          Turn on camera
        </button>
      </div>
    );
  })();

  return (
    <div className="ccl-lobby">
      <header className="ccl-top">
        <button type="button" data-back className="ccl-back" onClick={onClose} aria-label="Back">
          <ChevronLeftIcon />
        </button>
        <h1 className="ccl-title">Call</h1>
      </header>
      <div className="ccl-cam">
        {preview.videoTrack ? <CallVideo track={preview.videoTrack} mirrored={preview.facingMode === "user"} label="Your camera" /> : camStandIn}
        <span className="crm-glass">You</span>
        <CallControls className="ccl-cam-tools" micOn={preview.micOn} onMic={onMic} camOn={preview.camOn} onCamera={onCamera} />
      </div>
      <section className="ccl-paper" aria-label={call.title}>
        <CoachFace name={coachFirst} photoPath={coachPhoto} inRoom={coachIn} />
        <p className={`ccl-who${coachIn ? " in" : ""}`} aria-live="polite">
          {over ? (
            "Ended"
          ) : coachIn ? (
            <>
              <i className="ccl-dot" aria-hidden="true" />
              {`${coachFirst} is in the room`}
            </>
          ) : (
            `${coachFirst} joins at ${clock(new Date(startMs))}`
          )}
        </p>
        <h2 className="ccl-name">{call.title}</h2>
        <p className="ccl-facts">
          <Bars parts={[day, clockRange(new Date(startMs), new Date(endMs))]} />
        </p>
        {over ? (
          <button type="button" className="ccl-paper-done" onClick={onClose}>
            Done
          </button>
        ) : (
          <button type="button" className="crm-join ccl-join" onClick={join} disabled={before || opening} aria-busy={joining || undefined}>
            Join
          </button>
        )}
        {note && <p className={`ccl-note${note.rust ? " rust" : ""}`}>{note.text}</p>}
      </section>
    </div>
  );
}
