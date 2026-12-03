"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useCallRoom, useLocalPreview, type LocalPreview } from "../../components/call";
import { callLive } from "../../lib/callLive";
import { listenCallArrive } from "../../lib/workoutArrive";
import ClientCall, { CallEnded } from "./ClientCall";
import ClientLobby from "./ClientLobby";
import type { ClientCallRooms, ClientCallView } from "./types";
import "./client-call.css";

// The client's call layer (3 Dec, Alex: docs/calls-plan.md, phase 1a): the lobby, then the call, over the whole app. It
// sits outside the app's inert layers (AppShell), so a client whose app is still locked can join a call too, and it
// covers everything while it is open. Only for the client in their own app with rooms on (page.tsx clientCallRooms):
// never a coach looking at the app, never the coach's phone preview; with rooms off, nothing here draws or listens.
//
// The ways in: Home's Today row (HomeHub TodayCall, `useOpenCall`), the lock sheet's Join while the app is still locked
// (LockCallJoin), and /client?call=<id>, as the page's arrival or in
// place without a reload (lib/workoutArrive.ts listenCallArrive). Opened from a tap, the camera and mic start in that
// tap (an iPhone's rule; the preview lives here, above the lobby, for that). A call this client can't join from here (no
// room, its room over, rooms off) opens Meetings on it instead (`onNotRoom`).

type CallLayerApi = {
  /** The coach's first name, for the call's lines elsewhere ("Finlay is in"). */
  coachFirst: string;
  /** The calls with a room this client can join from here (the lock sheet's Join picks the one open now). */
  calls: ClientCallView[];
  /** The call has a room this client can join from here. */
  isRoom: (meetingId: number) => boolean;
  /** Opens the call's lobby; `tap: false` when no tap opened it (a link), so the camera waits for one. False when the
   *  call has no room here (the caller does what it did before). */
  openCall: (meetingId: number, opts?: { tap?: boolean }) => boolean;
  close: () => void;
};

type LayerState = {
  call: ClientCallView | null;
  preview: LocalPreview;
  coachFirst: string;
  coachPhoto: string | null;
  close: () => void;
};

const OpenCallContext = createContext<CallLayerApi | null>(null);
const LayerContext = createContext<LayerState | null>(null);

/** The call layer's way in, or null with rooms off (and for a coach looking at the app): the caller does as before. */
export function useOpenCall(): CallLayerApi | null {
  return useContext(OpenCallContext);
}

export function CallProvider({
  rooms,
  coachPhoto,
  arriveAt = null,
  onNotRoom,
  children,
}: {
  /** Null: rooms off, a coach looking, the coach's phone preview. */
  rooms: ClientCallRooms | null;
  coachPhoto: string | null;
  /** The page's arrival on /client?call=<id>. */
  arriveAt?: number | null;
  /** A call's link this client can't join from here: Meetings on it. */
  onNotRoom?: (meetingId: number) => void;
  children: ReactNode;
}) {
  // Nothing opens until start(), inside a tap; the lobby shows what it holds.
  const preview = useLocalPreview();
  const { start, release } = preview;
  const [open, setOpen] = useState<ClientCallView | null>(null);
  const calls = rooms?.calls ?? null;
  const byId = useMemo(() => new Map((calls ?? []).map((c) => [c.id, c])), [calls]);

  const openRef = useRef(open);
  const notRoom = useRef(onNotRoom);
  useEffect(() => {
    openRef.current = open;
    notRoom.current = onNotRoom;
  });

  const openCall = useCallback(
    (meetingId: number, opts?: { tap?: boolean }) => {
      const c = byId.get(meetingId);
      if (!c) return false;
      const was = openRef.current;
      if (was) {
        if (was.id === meetingId) return true;
        // Never out of one call into another.
        if (callLive()) return false;
        release();
      }
      if (opts?.tap !== false) void start();
      openRef.current = c;
      setOpen(c);
      return true;
    },
    [byId, start, release]
  );

  const close = useCallback(() => {
    release();
    openRef.current = null;
    setOpen(null);
  }, [release]);

  const openCallRef = useRef(openCall);
  useEffect(() => {
    openCallRef.current = openCall;
  });

  // The page's arrival on ?call=: once.
  const arrived = useRef(false);
  useEffect(() => {
    if (arriveAt == null || arrived.current) return;
    arrived.current = true;
    if (!openCallRef.current(arriveAt, { tap: false })) notRoom.current?.(arriveAt);
  }, [arriveAt]);

  // A call's link with the app open (a push, the lock screen): in place, never a reload.
  const on = !!rooms;
  useEffect(() => {
    if (!on) return;
    return listenCallArrive(({ call }) => {
      if (!openCallRef.current(call, { tap: false })) notRoom.current?.(call);
    });
  }, [on]);

  const coachFirst = rooms?.coachFirst || "Coach";
  const api = useMemo<CallLayerApi | null>(
    () => (rooms && calls ? { coachFirst, calls, isRoom: (id: number) => byId.has(id), openCall, close } : null),
    [rooms, calls, coachFirst, byId, openCall, close]
  );
  const layer: LayerState = { call: rooms ? open : null, preview, coachFirst, coachPhoto, close };

  return (
    <OpenCallContext.Provider value={api}>
      <LayerContext.Provider value={layer}>{children}</LayerContext.Provider>
    </OpenCallContext.Provider>
  );
}

/** The layer itself, drawn by AppShell inside the app's screen and outside its inert layers, over everything. */
export function CallLayer() {
  const l = useContext(LayerContext);
  if (!l?.call) return null;
  return <CallScreen key={l.call.id} call={l.call} preview={l.preview} coachFirst={l.coachFirst} coachPhoto={l.coachPhoto} onClose={l.close} />;
}

function CallScreen({ call, preview, coachFirst, coachPhoto, onClose }: { call: ClientCallView; preview: LocalPreview; coachFirst: string; coachPhoto: string | null; onClose: () => void }) {
  // The client's side alone: the server refuses a coach here (403), never letting one in as the coach from the app.
  const room = useCallRoom(call.id, { as: "client" });
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inCall = room.connection === "connected" || room.connection === "reconnecting";
  const ended = room.endReason === "ended" || room.endReason === "elsewhere";

  // Into the layer as it opens, for a keyboard and a screen reader.
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
  }, []);

  // A keyboard's Esc leaves the lobby as ‹ does; in the call it does nothing (Leave asks first).
  useEffect(() => {
    if (inCall || ended) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [inCall, ended, onClose]);

  // The clock counts from when both were in: the server's started_at, else the moment the coach was first seen here (the
  // next beat brings the server's).
  const hasRemote = !!room.remote;
  const [seenAt, setSeenAt] = useState<number | null>(null);
  useEffect(() => {
    if (!hasRemote || seenAt != null) return;
    const t = window.setTimeout(() => setSeenAt(Date.now()), 0);
    return () => window.clearTimeout(t);
  }, [hasRemote, seenAt]);
  const startedMs = room.startedAt ? Date.parse(room.startedAt) : seenAt;

  // Leave: out of the call alone, the coach staying in it; back to the app, where Home's row offers Join again.
  const leave = () => {
    void room.leave();
    onClose();
  };

  return (
    <div ref={rootRef} className="ccl-room crm-room" role="dialog" aria-modal="true" aria-label={`Call with ${coachFirst}`} data-clock="dark" tabIndex={-1}>
      {ended ? (
        <CallEnded call={call} coachFirst={coachFirst} coachPhoto={coachPhoto} startedMs={startedMs} endedIso={room.roomState?.endedAt ?? null} elsewhere={room.endReason === "elsewhere"} onDone={onClose} />
      ) : inCall ? (
        <ClientCall call={call} coachFirst={coachFirst} coachPhoto={coachPhoto} room={room} startedMs={startedMs} onLeave={leave} />
      ) : (
        <ClientLobby call={call} coachFirst={coachFirst} coachPhoto={coachPhoto} preview={preview} room={room} onClose={onClose} />
      )}
    </div>
  );
}
