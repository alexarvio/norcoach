"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LocalTrack, Room, Track } from "livekit-client";
import type { CallRefusal, CallRole, CallRoomState, CallStage, CallTokenReply } from "../../lib/callTypes";
import type { DeviceIds, DeviceKind } from "./devices";
import { audioConstraints, CALL_AUDIO, videoConstraints, type CallLobby, type FacingMode } from "./useLocalPreview";

// The call itself (3 Dec, Alex: docs/calls-plan.md, phase 1a; docs/boards/call-room-in-mockup.html): the token from our
// server (app/api/call/[id]/token), then LiveKit's room, loaded only when a lobby opens (the library is big, and nobody
// else should pay for it). The lobby's camera and mic are handed over at Join (useLocalPreview's forCall), so the camera
// opens once. One remote: the other side. Their sound plays from hidden audio elements of its own, whatever the screen
// draws; their camera and screen are tracks for CallVideo. While connected the page carries <html data-call-live> and
// nothing reloads it (FreshBuild); the side says where it is every 10 s (here), so the other reads "in the room"; and
// back from the background on a phone, a camera or mic the system ended is opened again (iOS WKWebView ends them).

type LK = typeof import("livekit-client");

/** idle: not joined (the lobby); then as LiveKit reads the connection. */
export type CallConnection = "idle" | "connecting" | "connected" | "reconnecting" | "disconnected";
/** Why the call ended for this side: left (their own Leave, or End before the room went), ended (the coach's End: the
 *  room was deleted), elsewhere (the same person joined on another device, which wins), error (the connection was lost
 *  for good). */
export type CallEndReason = "left" | "ended" | "elsewhere" | "error";
/** A track CallVideo can show: LiveKit's own, or a plain one (the lobby's). */
export type CallTrack = Track | MediaStreamTrack;

export type CallRemote = {
  identity: string;
  /** Their first name, as their token names them. */
  name: string;
  role: CallRole | null;
  /** Their camera and screen while on and received; null otherwise. */
  camera: Track | null;
  screen: Track | null;
  micOn: boolean;
  camOn: boolean;
  speaking: boolean;
};

type Snapshot = {
  local: { camera: Track | null; mic: Track | null; screen: Track | null };
  /** The other side while they are in the call; null before they join and after they leave. */
  remote: CallRemote | null;
  micOn: boolean;
  camOn: boolean;
  screenOn: boolean;
};

export type CallRoomApi = Snapshot & {
  connection: CallConnection;
  endReason: CallEndReason | null;
  /** Join refused or failed: the token route's reason, or `failed` (no network, LiveKit not reached). */
  joinError: CallRefusal | "failed" | null;
  /** The token's facts (role, start and end, the other's first name), once joined. */
  info: Omit<CallTokenReply, "token" | "url"> | null;
  /** The first moment both had joined (the client's clock counts from it): from the token, else the latest beat. */
  startedAt: string | null;
  /** The room's state from the last beat (who is in, ended…); null before the first. */
  roomState: CallRoomState | null;
  facingMode: FacingMode;
  deviceIds: DeviceIds;
  /** The browser kept the other side's sound from playing (no tap yet): call startAudio from a tap. */
  audioBlocked: boolean;
  startAudio: () => void;
  /** Join, from the Join tap (inside it, so a phone lets the sound play): the lobby's choices and tracks, if any. */
  join: (lobby?: CallLobby) => Promise<void>;
  /** Out of the call (the client's Leave): nothing ends for the other side. */
  leave: () => Promise<void>;
  /** The coach's End (after CallControls' question): ends the call for both. False when the server refused it. */
  end: () => Promise<boolean>;
  setMic: (on: boolean) => Promise<void>;
  setCamera: (on: boolean) => Promise<void>;
  toggleMic: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  /** The coach's laptop alone (the token lets only the coach share a screen). */
  toggleScreenShare: () => Promise<void>;
  switchDevice: (kind: DeviceKind, deviceId: string) => Promise<void>;
  /** The phone's other camera. */
  flip: () => Promise<void>;
  /** LiveKit's room while joined, for what this hook doesn't cover; null otherwise. */
  getRoom: () => Room | null;
};

const BEAT_MS = 10_000;
const EMPTY: Snapshot = { local: { camera: null, mic: null, screen: null }, remote: null, micOn: false, camOn: false, screenOn: false };

// One load for the page, started as a lobby opens.
let lkLoad: Promise<LK> | null = null;
const loadLiveKit = () => (lkLoad ??= import("livekit-client"));

function roleOfMetadata(md: string | undefined): CallRole | null {
  try {
    const r = (JSON.parse(md ?? "{}") as { role?: unknown }).role;
    return r === "coach" || r === "client" ? r : null;
  } catch {
    return null;
  }
}

/** What the screen draws, read from LiveKit's room (after each of its events, never while rendering). */
function readSnapshot(lk: LK | null, room: Room | null, otherName: string): Snapshot {
  if (!room || !lk) return EMPTY;
  const S = lk.Track.Source;
  const lp = room.localParticipant;
  const own = (s: Track.Source) => {
    const pub = lp.getTrackPublication(s);
    return pub?.track && !pub.isMuted ? (pub.track as Track) : null;
  };
  const other = [...room.remoteParticipants.values()][0];
  let remote: CallRemote | null = null;
  if (other) {
    const theirs = (s: Track.Source) => {
      const pub = other.getTrackPublication(s);
      return pub?.track && pub.isSubscribed && !pub.isMuted ? (pub.track as Track) : null;
    };
    const mic = other.getTrackPublication(S.Microphone);
    const cam = other.getTrackPublication(S.Camera);
    remote = {
      identity: other.identity,
      name: other.name || otherName,
      role: roleOfMetadata(other.metadata),
      camera: theirs(S.Camera),
      screen: theirs(S.ScreenShare),
      micOn: !!mic && !mic.isMuted,
      camOn: !!cam && !cam.isMuted,
      speaking: other.isSpeaking,
    };
  }
  return {
    local: { camera: own(S.Camera), mic: own(S.Microphone), screen: own(S.ScreenShare) },
    remote,
    micOn: lp.isMicrophoneEnabled,
    camOn: lp.isCameraEnabled,
    screenOn: lp.isScreenShareEnabled,
  };
}

/**
 * The call of meeting `meetingId`. `as` is the screen's side (`client` on the client's app, `coach` in the room): the
 * server refuses a coach on the client's screen. `heartbeat: false` stops the beats (they run from the lobby on).
 */
export function useCallRoom(meetingId: number, opts?: { as?: CallRole; heartbeat?: boolean }): CallRoomApi {
  const as = opts?.as;
  const beats = opts?.heartbeat !== false;
  const q = as ? `?as=${as}` : "";
  const [connection, setConnection] = useState<CallConnection>("idle");
  const [endReason, setEndReason] = useState<CallEndReason | null>(null);
  const [joinError, setJoinError] = useState<CallRefusal | "failed" | null>(null);
  const [info, setInfo] = useState<CallRoomApi["info"]>(null);
  const [roomState, setRoomState] = useState<CallRoomState | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [facingMode, setFacing] = useState<FacingMode>("user");
  const [deviceIds, setDeviceIds] = useState<DeviceIds>({});
  const [snap, setSnap] = useState<Snapshot>(EMPTY);
  const roomRef = useRef<Room | null>(null);
  const lkRef = useRef<LK | null>(null);
  const otherName = useRef("");
  const joining = useRef(false);
  const leaving = useRef(false);
  const alive = useRef(true);
  const ids = useRef<DeviceIds>({});
  const facing = useRef<FacingMode>("user");
  const audioEls = useRef(new Set<HTMLMediaElement>());

  /** LiveKit's room changed: the tracks and the other side read again. */
  const bump = useCallback(() => {
    if (alive.current) setSnap(readSnapshot(lkRef.current, roomRef.current, otherName.current));
  }, []);

  // The library, as the lobby opens.
  useEffect(() => {
    let off = false;
    void loadLiveKit()
      .then((lk) => {
        if (!off) lkRef.current = lk;
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, []);

  const dropAudio = useCallback(() => {
    for (const el of audioEls.current) {
      try {
        el.remove();
      } catch {}
    }
    audioEls.current.clear();
  }, []);

  const makeRoom = useCallback(
    (lk: LK): Room => {
      const room = new lk.Room({
        adaptiveStream: true,
        dynacast: true,
        audioCaptureDefaults: { ...CALL_AUDIO },
        ...(ids.current.audiooutput ? { audioOutput: { deviceId: ids.current.audiooutput } } : {}),
      });
      const E = lk.RoomEvent;
      room
        .on(E.ConnectionStateChanged, (s) => {
          if (!alive.current || roomRef.current !== room) return;
          const C = lk.ConnectionState;
          setConnection(s === C.Connected ? "connected" : s === C.Connecting ? "connecting" : s === C.Disconnected ? "disconnected" : "reconnecting");
          bump();
        })
        .on(E.Disconnected, (reason) => {
          // Not joined yet (join's own failure says why), or already let go (left, ended by the beat, unmounted).
          if (roomRef.current !== room || joining.current) return;
          const R = lk.DisconnectReason;
          const why: CallEndReason = leaving.current
            ? "left"
            : reason === R.ROOM_DELETED || reason === R.PARTICIPANT_REMOVED
              ? "ended"
              : reason === R.DUPLICATE_IDENTITY
                ? "elsewhere"
                : reason === R.CLIENT_INITIATED
                  ? "left"
                  : "error";
          roomRef.current = null;
          leaving.current = false;
          dropAudio();
          if (!alive.current) return;
          setEndReason(why);
          setConnection("disconnected");
          bump();
        })
        .on(E.TrackSubscribed, (track) => {
          // Their sound plays whatever is on screen, from its own hidden element.
          if (track.kind === lk.Track.Kind.Audio) {
            const el = track.attach();
            el.setAttribute("data-call-audio", "");
            el.style.display = "none";
            document.body.appendChild(el);
            audioEls.current.add(el);
          }
          bump();
        })
        .on(E.TrackUnsubscribed, (track) => {
          for (const el of track.detach()) {
            audioEls.current.delete(el);
            if (el.hasAttribute("data-call-audio")) el.remove();
          }
          bump();
        })
        .on(E.AudioPlaybackStatusChanged, () => {
          if (alive.current) setAudioBlocked(!room.canPlaybackAudio);
        })
        .on(E.ActiveDeviceChanged, (kind, deviceId) => {
          if (kind !== "audioinput" && kind !== "videoinput" && kind !== "audiooutput") return;
          ids.current = { ...ids.current, [kind]: deviceId };
          if (alive.current) setDeviceIds({ ...ids.current });
        });
      for (const ev of [
        E.ParticipantConnected,
        E.ParticipantDisconnected,
        E.ParticipantMetadataChanged,
        E.ParticipantNameChanged,
        E.TrackPublished,
        E.TrackUnpublished,
        E.TrackMuted,
        E.TrackUnmuted,
        E.LocalTrackPublished,
        E.LocalTrackUnpublished,
        E.ActiveSpeakersChanged,
      ]) {
        room.on(ev, bump);
      }
      return room;
    },
    [bump, dropAudio]
  );

  /** Publishes the lobby's tracks as LiveKit's own (so LiveKit may restart them: a device switch, the camera off and
   *  on), or opens them fresh when the lobby had none. A failure leaves that one off: the call goes on without it.
   *  The mic and camera as the lobby has them when the tracks are taken, after connecting (3 Dec review: a camera turned
   *  off while connecting came on in the call). A mic the client muted goes out muted, never live for a moment first.
   *  Whatever isn't sent is stopped: left (Leave, ‹, the screen gone) before it went, or refused, its light goes out. */
  const publish = useCallback(async (lk: LK, room: Room, lobby?: CallLobby) => {
    const lp = room.localParticipant;
    const handed = lobby?.take() ?? { audio: null, video: null, micOn: true, camOn: true };
    const { micOn, camOn } = handed;
    const gone = () => !alive.current || leaving.current || roomRef.current !== room;
    const drop = (t: MediaStreamTrack | null) => {
      try {
        t?.stop();
      } catch {}
    };
    if (gone()) {
      drop(handed.audio);
      drop(handed.video);
      return;
    }
    let mic: LocalTrack | null = null;
    try {
      if (handed.audio && handed.audio.readyState === "live") {
        handed.audio.enabled = true;
        mic = new lk.LocalAudioTrack(handed.audio, audioConstraints(ids.current.audioinput), false);
        if (!micOn) await mic.mute();
        if (gone()) throw new Error("left before the mic went");
        await lp.publishTrack(mic, { source: lk.Track.Source.Microphone });
      } else {
        drop(handed.audio);
        if (micOn && !gone()) await lp.setMicrophoneEnabled(true, { ...CALL_AUDIO, ...(ids.current.audioinput ? { deviceId: ids.current.audioinput } : {}) });
      }
    } catch (e) {
      if (mic) mic.stop();
      else drop(handed.audio);
      console.warn("[call] mic not sent:", e instanceof Error ? e.message : e);
    }
    let cam: LocalTrack | null = null;
    try {
      if (handed.video && handed.video.readyState === "live" && camOn) {
        cam = new lk.LocalVideoTrack(handed.video, videoConstraints(ids.current.videoinput, facing.current), false);
        if (gone()) throw new Error("left before the camera went");
        await lp.publishTrack(cam, { source: lk.Track.Source.Camera });
      } else {
        drop(handed.video);
        if (camOn && !gone()) await lp.setCameraEnabled(true, ids.current.videoinput ? { deviceId: ids.current.videoinput } : { facingMode: facing.current });
      }
    } catch (e) {
      if (cam) cam.stop();
      else drop(handed.video);
      console.warn("[call] camera not sent:", e instanceof Error ? e.message : e);
    }
  }, []);

  const join = useCallback(
    async (lobby?: CallLobby) => {
      if (joining.current || roomRef.current) return;
      joining.current = true;
      setJoinError(null);
      setEndReason(null);
      setConnection("connecting");
      if (lobby) {
        ids.current = { ...ids.current, ...lobby.deviceIds };
        facing.current = lobby.facingMode;
        setDeviceIds({ ...ids.current });
        setFacing(lobby.facingMode);
      }
      // The room made inside the tap when the library is in already, its sound unlocked there: an iPhone plays nothing
      // started after the tap.
      let room: Room | null = lkRef.current ? makeRoom(lkRef.current) : null;
      if (room) void room.startAudio().catch(() => {});
      const fail = (why: CallRefusal | "failed") => {
        joining.current = false;
        if (room && roomRef.current === room) roomRef.current = null;
        void room?.disconnect().catch(() => {});
        if (!alive.current) return;
        setJoinError(why);
        setConnection("idle");
        bump();
      };
      let reply: CallTokenReply;
      try {
        const res = await fetch(`/api/call/${meetingId}/token${q}`, { method: "POST", cache: "no-store" });
        const body = (await res.json().catch(() => null)) as (CallTokenReply & { error?: CallRefusal }) | null;
        if (!res.ok || !body?.token) return fail(body?.error ?? "failed");
        reply = body;
      } catch {
        return fail("failed");
      }
      try {
        const lk = lkRef.current ?? (lkRef.current = await loadLiveKit());
        room ??= makeRoom(lk);
        roomRef.current = room;
        otherName.current = reply.otherName;
        if (alive.current) {
          setInfo({ role: reply.role, startIso: reply.startIso, endIso: reply.endIso, startedAt: reply.startedAt, otherName: reply.otherName });
        }
        await room.connect(reply.url, reply.token);
        joining.current = false;
        if (!alive.current) {
          leaving.current = true;
          await room.disconnect();
          return;
        }
        setAudioBlocked(!room.canPlaybackAudio);
        await publish(lk, room, lobby);
        bump();
      } catch (e) {
        console.warn("[call] not connected:", e instanceof Error ? e.message : e);
        fail("failed");
      }
    },
    [meetingId, q, makeRoom, publish, bump]
  );

  const leave = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    leaving.current = true;
    try {
      await room.disconnect(true);
    } catch {}
  }, []);

  /** The coach's End, once its question is answered: the server keeps the end and deletes the room for both, then this
   *  side lets go of it (endReason `ended`). False when the server didn't take it (the call goes on). */
  const end = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch(`/api/call/${meetingId}/end${q}`, { method: "POST", cache: "no-store" });
      if (!res.ok) return false;
    } catch {
      return false;
    }
    const room = roomRef.current;
    roomRef.current = null;
    dropAudio();
    if (room) void room.disconnect(true).catch(() => {});
    if (alive.current) {
      setEndReason("ended");
      setConnection("disconnected");
      bump();
    }
    return true;
  }, [meetingId, q, dropAudio, bump]);

  const setMic = useCallback(
    async (on: boolean) => {
      const room = roomRef.current;
      if (!room) return;
      try {
        await room.localParticipant.setMicrophoneEnabled(on, { ...CALL_AUDIO, ...(ids.current.audioinput ? { deviceId: ids.current.audioinput } : {}) });
      } catch (e) {
        console.warn("[call] mic:", e instanceof Error ? e.message : e);
      }
      bump();
    },
    [bump]
  );

  const setCamera = useCallback(
    async (on: boolean) => {
      const room = roomRef.current;
      if (!room) return;
      try {
        await room.localParticipant.setCameraEnabled(on, ids.current.videoinput ? { deviceId: ids.current.videoinput } : { facingMode: facing.current });
      } catch (e) {
        console.warn("[call] camera:", e instanceof Error ? e.message : e);
      }
      bump();
    },
    [bump]
  );

  const toggleMic = useCallback(() => setMic(!roomRef.current?.localParticipant.isMicrophoneEnabled), [setMic]);
  const toggleCamera = useCallback(() => setCamera(!roomRef.current?.localParticipant.isCameraEnabled), [setCamera]);

  const toggleScreenShare = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.localParticipant.setScreenShareEnabled(!room.localParticipant.isScreenShareEnabled, { audio: true });
    } catch (e) {
      // Cancelled in the browser's own picker, or refused: nothing shared.
      console.warn("[call] screen:", e instanceof Error ? e.message : e);
    }
    bump();
  }, [bump]);

  const switchDevice = useCallback(
    async (kind: DeviceKind, deviceId: string) => {
      ids.current = { ...ids.current, [kind]: deviceId };
      setDeviceIds({ ...ids.current });
      const room = roomRef.current;
      if (!room) return;
      try {
        await room.switchActiveDevice(kind, deviceId);
      } catch (e) {
        console.warn("[call] device:", e instanceof Error ? e.message : e);
      }
      bump();
    },
    [bump]
  );

  const flip = useCallback(async () => {
    const next: FacingMode = facing.current === "user" ? "environment" : "user";
    facing.current = next;
    // The side, not a device: a device id would hold the old camera.
    const rest = { ...ids.current };
    delete rest.videoinput;
    ids.current = rest;
    setFacing(next);
    setDeviceIds({ ...rest });
    const lk = lkRef.current;
    const track: LocalTrack | undefined = lk ? roomRef.current?.localParticipant.getTrackPublication(lk.Track.Source.Camera)?.track : undefined;
    if (!track || track.isMuted) return;
    try {
      await track.restartTrack({ facingMode: next });
    } catch (e) {
      console.warn("[call] flip:", e instanceof Error ? e.message : e);
    }
    bump();
  }, [bump]);

  const startAudio = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;
    void room
      .startAudio()
      .then(() => {
        if (alive.current) setAudioBlocked(!room.canPlaybackAudio);
      })
      .catch(() => {});
  }, []);

  const getRoom = useCallback(() => roomRef.current, []);

  // While the call is on the page carries data-call-live: nothing reloads it (FreshBuild) until it is over.
  const live = connection === "connected" || connection === "reconnecting";
  useEffect(() => {
    if (!live) return;
    const html = document.documentElement;
    html.dataset.callLive = "1";
    return () => {
      delete html.dataset.callLive;
    };
  }, [live]);

  // The beat: from the lobby on, every 10 s, saying where this side is; its answer is the room's state. A room the coach
  // ended while this side is still in it (End reached us before LiveKit's own word) is left at once.
  const stage: CallStage = live ? "call" : "lobby";
  const over = endReason === "ended" || !!roomState?.endedAt || !!roomState?.completed;
  useEffect(() => {
    if (!beats || over || !Number.isInteger(meetingId)) return;
    let stopped = false;
    const beat = async () => {
      if (stopped) return;
      try {
        const res = await fetch(`/api/call/${meetingId}/here${q}`, {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stage }),
        });
        // Not theirs, rooms off, or signed out: no more beats from this screen.
        if (res.status === 404 || res.status === 401 || res.status === 403) {
          stopped = true;
          return;
        }
        if (!res.ok) return;
        const s = (await res.json()) as CallRoomState;
        if (stopped || !alive.current) return;
        setRoomState(s);
        if (s.endedAt && roomRef.current) {
          const room = roomRef.current;
          roomRef.current = null;
          dropAudio();
          void room.disconnect(true).catch(() => {});
          setEndReason("ended");
          setConnection("disconnected");
          bump();
        }
      } catch {}
    };
    void beat();
    const t = window.setInterval(beat, BEAT_MS);
    return () => {
      stopped = true;
      window.clearInterval(t);
    };
  }, [beats, over, meetingId, q, stage, bump, dropAudio]);

  // Gone at once when the screen goes (the lobby closed, the call left): the other side stops reading "in the room".
  useEffect(() => {
    if (!beats || !Number.isInteger(meetingId)) return;
    const gone = () => {
      try {
        void fetch(`/api/call/${meetingId}/here${q}`, {
          method: "POST",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stage: "gone" }),
        }).catch(() => {});
      } catch {}
    };
    window.addEventListener("pagehide", gone);
    return () => {
      window.removeEventListener("pagehide", gone);
      gone();
    };
  }, [beats, meetingId, q]);

  // Back from the background on a phone: a camera or mic the system ended while away is opened again, if it was on.
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== "visible") return;
      const room = roomRef.current;
      const lk = lkRef.current;
      if (!room || !lk) return;
      for (const source of [lk.Track.Source.Camera, lk.Track.Source.Microphone]) {
        const pub = room.localParticipant.getTrackPublication(source);
        const track = pub?.track;
        if (!track || pub.isMuted || track.mediaStreamTrack?.readyState !== "ended") continue;
        void track
          .restartTrack()
          .then(bump)
          .catch((e: unknown) => console.warn("[call] back:", e instanceof Error ? e.message : e));
      }
      if (!room.canPlaybackAudio) setAudioBlocked(true);
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [bump]);

  // Leaving the screen leaves the call.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      const room = roomRef.current;
      roomRef.current = null;
      if (room) {
        leaving.current = true;
        void room.disconnect(true).catch(() => {});
      }
      dropAudio();
    };
  }, [dropAudio]);

  return {
    ...snap,
    connection,
    endReason,
    joinError,
    info,
    startedAt: info?.startedAt ?? roomState?.startedAt ?? null,
    roomState,
    facingMode,
    deviceIds,
    audioBlocked,
    startAudio,
    join,
    leave,
    end,
    setMic,
    setCamera,
    toggleMic,
    toggleCamera,
    toggleScreenShare,
    switchDevice,
    flip,
    getRoom,
  };
}
