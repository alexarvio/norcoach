"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMediaDevices, type DeviceIds, type DeviceKind, type DeviceLists } from "./devices";

// The lobby's own camera and mic (3 Dec, Alex: docs/boards/call-room-before-mockup.html: "the coach's own camera with the
// mic and camera as round buttons on it… the mic's level under it"; the client's "their camera big, the mic and camera on
// it"). Plain getUserMedia, nothing of LiveKit, so checking "can you hear me" costs nothing before Join. On an iPhone it
// is started inside a tap (start()), with the AudioContext the mic's level draws from made in that same tap: an iPhone
// keeps one made after it silent (the lesson of VoiceRecordButton.tsx). Echo cancellation and noise suppression on: a
// call is two-way sound, the opposite of a voice note. Join hands the tracks to the call (forCall), so the camera is
// never opened twice; anything not handed over is stopped when the lobby goes.

export type PreviewStatus = "idle" | "starting" | "ready" | "error";
/** blocked: the camera and mic refused (in the phone's settings, or the browser's); no-device: none to open;
 *  unsupported: no getUserMedia (an old browser, or a page not on https); failed: anything else. */
export type PreviewError = "blocked" | "no-device" | "unsupported" | "failed";
export type FacingMode = "user" | "environment";

/** The preview's error as the lobby says it, one set for the coach's room and the client's (3 Dec review: the two said
 *  the same facts two ways). `where` names the settings that refused it: the phone's in the phone apps, else the browser's. */
export function previewErrorWords(error: PreviewError, where: "phone" | "browser" = "browser"): string {
  if (error === "blocked") return `Blocked in ${where} settings`;
  if (error === "no-device") return "No camera or microphone found";
  if (error === "unsupported") return "Not supported in this browser";
  return "Camera not started";
}

/** What the lobby hands to the call at Join (useCallRoom's join): its choices now, and its tracks once connected. */
export type CallLobby = {
  micOn: boolean;
  camOn: boolean;
  deviceIds: DeviceIds;
  facingMode: FacingMode;
  /** The live camera and mic tracks, taken over by the call: from then on the lobby no longer stops them. With them the
   *  mic and camera as the lobby has them at that moment, not at the Join tap: a camera turned off while connecting stays
   *  off in the call (3 Dec review). */
  take: () => { audio: MediaStreamTrack | null; video: MediaStreamTrack | null; micOn: boolean; camOn: boolean };
};

export const CALL_AUDIO: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const VIDEO_BASE: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };

/** The mic's constraints: the device picked, the call's processing on. */
export function audioConstraints(deviceId?: string): MediaTrackConstraints {
  return { ...CALL_AUDIO, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) };
}
/** The camera's: the device picked, else the side of the phone (front for a face). */
export function videoConstraints(deviceId: string | undefined, facingMode: FacingMode): MediaTrackConstraints {
  return { ...VIDEO_BASE, ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode }) };
}

function errorOf(e: unknown): PreviewError {
  const name = e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") return "blocked";
  if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") return "no-device";
  return "failed";
}

const stop = (t: MediaStreamTrack | null | undefined) => {
  try {
    t?.stop();
  } catch {}
};

const withoutCamera = (ids: DeviceIds): DeviceIds => {
  const next = { ...ids };
  delete next.videoinput;
  return next;
};

export type LocalPreview = {
  status: PreviewStatus;
  error: PreviewError | null;
  /** The live tracks (null while off or not started). */
  videoTrack: MediaStreamTrack | null;
  audioTrack: MediaStreamTrack | null;
  micOn: boolean;
  camOn: boolean;
  /** Mic off silences it (the track kept, so turning it on is instant); camera off stops it, so its light goes out. */
  setMicOn: (on: boolean) => void;
  setCamOn: (on: boolean) => Promise<void>;
  toggleMic: () => void;
  toggleCam: () => Promise<void>;
  devices: DeviceLists;
  /** The device in use (or picked) of each kind; audiooutput is kept for the call alone. */
  deviceIds: DeviceIds;
  switchDevice: (kind: DeviceKind, deviceId: string) => Promise<void>;
  facingMode: FacingMode;
  /** The phone's other camera. */
  flip: () => Promise<void>;
  /** Made in start()'s tap, for MicLevel; null before. */
  audioContext: AudioContext | null;
  /** Opens the camera and mic. Call it inside a tap on a phone. Again after an error, it tries again. */
  start: () => Promise<void>;
  /** Stops what the lobby still holds and lets the AudioContext go. */
  release: () => void;
  /** Join: the choices and the tracks for useCallRoom. */
  forCall: () => CallLobby;
};

/** The lobby's camera and mic. `video: false` for a lobby with the mic alone; `facingMode` the camera to open first. */
export function useLocalPreview(opts?: { video?: boolean; facingMode?: FacingMode }): LocalPreview {
  const wantVideo = opts?.video !== false;
  const firstFacing: FacingMode = opts?.facingMode ?? "user";
  const [status, setStatusState] = useState<PreviewStatus>("idle");
  const [error, setError] = useState<PreviewError | null>(null);
  const [videoTrack, setVideoTrack] = useState<MediaStreamTrack | null>(null);
  const [audioTrack, setAudioTrack] = useState<MediaStreamTrack | null>(null);
  const [micOn, setMicState] = useState(true);
  const [camOn, setCamState] = useState(wantVideo);
  const [deviceIds, setDeviceIds] = useState<DeviceIds>({});
  const [facingMode, setFacing] = useState<FacingMode>(firstFacing);
  const [audioContext, setAudioContext] = useState<AudioContext | null>(null);
  // The same, read inside the async steps without waiting for a render.
  const v = useRef<MediaStreamTrack | null>(null);
  const a = useRef<MediaStreamTrack | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const statusRef = useRef<PreviewStatus>("idle");
  const want = useRef({ micOn: true, camOn: wantVideo, ids: {} as DeviceIds, facing: firstFacing });
  const busy = useRef(false);
  const alive = useRef(true);
  // Which lobby an open is for (3 Dec review): release() and take() move it on, so a camera or mic the browser hands
  // over after the lobby was closed, or after Join took the tracks, is stopped at once instead of left running with
  // nothing on screen (getUserMedia takes 0.3 to 1 s, and Chrome's own question never blocks the page).
  const gen = useRef(0);
  const { devices, refresh } = useMediaDevices(status === "ready");

  const setStatus = useCallback((s: PreviewStatus) => {
    statusRef.current = s;
    if (alive.current) setStatusState(s);
  }, []);

  const noteDevice = useCallback((kind: DeviceKind, t: MediaStreamTrack) => {
    const id = t.getSettings?.().deviceId;
    if (!id) return;
    want.current.ids = { ...want.current.ids, [kind]: id };
    if (alive.current) setDeviceIds((d) => ({ ...d, [kind]: id }));
  }, []);

  const putVideo = useCallback(
    (t: MediaStreamTrack | null) => {
      if (v.current && v.current !== t) stop(v.current);
      v.current = t;
      if (alive.current) setVideoTrack(t);
      if (t) noteDevice("videoinput", t);
    },
    [noteDevice]
  );
  const putAudio = useCallback(
    (t: MediaStreamTrack | null) => {
      if (a.current && a.current !== t) stop(a.current);
      a.current = t;
      if (t) t.enabled = want.current.micOn;
      if (alive.current) setAudioTrack(t);
      if (t) noteDevice("audioinput", t);
    },
    [noteDevice]
  );

  const openVideo = useCallback(async (): Promise<MediaStreamTrack> => {
    const s = await navigator.mediaDevices.getUserMedia({ video: videoConstraints(want.current.ids.videoinput, want.current.facing) });
    return s.getVideoTracks()[0];
  }, []);
  const openAudio = useCallback(async (): Promise<MediaStreamTrack> => {
    const s = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints(want.current.ids.audioinput) });
    return s.getAudioTracks()[0];
  }, []);

  const start = useCallback(async () => {
    if (busy.current || v.current || a.current) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setStatus("error");
      setError("unsupported");
      return;
    }
    busy.current = true;
    const mine = gen.current;
    // The lobby closed or the call took over while the browser answered: what it gave goes straight back.
    const stale = () => mine !== gen.current || !alive.current;
    setStatus("starting");
    setError(null);
    // The level's audio, made inside the tap (an iPhone keeps one made after it silent).
    if (!ctx.current) {
      try {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctx) {
          ctx.current = new Ctx();
          void ctx.current.resume().catch(() => {});
          setAudioContext(ctx.current);
        }
      } catch {
        ctx.current = null;
      }
    }
    const withVideo = wantVideo && want.current.camOn;
    let stream: MediaStream | null = null;
    let err: unknown = null;
    try {
      // Both in one ask, so the phone shows its sheet once.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints(want.current.ids.audioinput),
        video: withVideo ? videoConstraints(want.current.ids.videoinput, want.current.facing) : false,
      });
    } catch (e) {
      err = e;
    }
    // No camera (or it is busy in another app), or a device picked that is gone: the mic alone, then the camera alone.
    if (!stream && !stale() && errorOf(err) !== "blocked") {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints() });
        if (!stale()) {
          want.current.camOn = false;
          setCamState(false);
        }
      } catch (e) {
        err = e;
        if (withVideo && !stale() && errorOf(e) !== "blocked") {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints(undefined, want.current.facing) });
          } catch (e2) {
            err = e2;
          }
        }
      }
    }
    if (stale()) {
      // After release() or take() busy was let go there, and may be a newer start's by now: left alone.
      if (mine === gen.current) busy.current = false;
      stream?.getTracks().forEach(stop);
      return;
    }
    busy.current = false;
    if (!stream) {
      setStatus("error");
      setError(errorOf(err));
      return;
    }
    putAudio(stream.getAudioTracks()[0] ?? null);
    putVideo(stream.getVideoTracks()[0] ?? null);
    setStatus("ready");
    // Named now that they are allowed.
    void refresh();
  }, [wantVideo, refresh, setStatus, putAudio, putVideo]);

  const setMicOn = useCallback((on: boolean) => {
    want.current.micOn = on;
    setMicState(on);
    if (a.current) a.current.enabled = on;
  }, []);

  const setCamOn = useCallback(
    async (on: boolean) => {
      want.current.camOn = on;
      setCamState(on);
      if (!on) {
        putVideo(null);
        return;
      }
      // Before start() the choice is kept for it; once the lobby is running the camera opens now.
      if (!wantVideo || v.current || statusRef.current !== "ready") return;
      const mine = gen.current;
      try {
        const t = await openVideo();
        if (!alive.current || mine !== gen.current || !want.current.camOn) return stop(t);
        putVideo(t);
      } catch (e) {
        if (mine !== gen.current) return;
        want.current.camOn = false;
        if (alive.current) {
          setCamState(false);
          if (errorOf(e) === "blocked") setError("blocked");
        }
      }
    },
    [wantVideo, putVideo, openVideo]
  );

  const switchDevice = useCallback(
    async (kind: DeviceKind, deviceId: string) => {
      want.current.ids = { ...want.current.ids, [kind]: deviceId };
      setDeviceIds((d) => ({ ...d, [kind]: deviceId }));
      const mine = gen.current;
      if (kind === "videoinput") {
        if (!v.current) return;
        // A phone opens one camera at a time: the old one stops first.
        putVideo(null);
        try {
          const t = await openVideo();
          // Closed, handed to the call, or the camera turned off meanwhile: not put back.
          if (!alive.current || mine !== gen.current || !want.current.camOn) stop(t);
          else putVideo(t);
        } catch {}
      } else if (kind === "audioinput") {
        if (!a.current) return;
        putAudio(null);
        try {
          const t = await openAudio();
          if (!alive.current || mine !== gen.current) stop(t);
          else putAudio(t);
        } catch {}
      }
    },
    [putVideo, putAudio, openVideo, openAudio]
  );

  const flip = useCallback(async () => {
    const next: FacingMode = want.current.facing === "user" ? "environment" : "user";
    want.current.facing = next;
    // The side, not a device: a device id would hold the old camera.
    want.current.ids = withoutCamera(want.current.ids);
    setFacing(next);
    setDeviceIds(withoutCamera);
    if (!v.current) return;
    const mine = gen.current;
    putVideo(null);
    try {
      const t = await openVideo();
      if (!alive.current || mine !== gen.current || !want.current.camOn) stop(t);
      else putVideo(t);
    } catch {}
  }, [putVideo, openVideo]);

  const release = useCallback(() => {
    // Any open still on its way is for a lobby that is gone.
    gen.current++;
    busy.current = false;
    stop(v.current);
    stop(a.current);
    v.current = null;
    a.current = null;
    const c = ctx.current;
    ctx.current = null;
    if (c) void c.close().catch(() => {});
    if (alive.current) {
      setVideoTrack(null);
      setAudioTrack(null);
      setAudioContext(null);
    }
    setStatus("idle");
  }, [setStatus]);

  const forCall = useCallback(
    (): CallLobby => ({
      micOn: want.current.micOn,
      camOn: want.current.camOn && wantVideo,
      deviceIds: { ...want.current.ids },
      facingMode: want.current.facing,
      take: () => {
        const out = {
          audio: a.current,
          video: v.current,
          micOn: want.current.micOn,
          camOn: want.current.camOn && wantVideo,
        };
        // The call's now: the lobby forgets them, so neither its release nor its unmount stops them. An open still on its
        // way (Join pressed while the browser was asking) is stopped as it lands: the call opens its own.
        gen.current++;
        a.current = null;
        v.current = null;
        if (busy.current) {
          busy.current = false;
          setStatus("idle");
        }
        if (alive.current) {
          setAudioTrack(null);
          setVideoTrack(null);
        }
        return out;
      },
    }),
    [wantVideo, setStatus]
  );

  const toggleMic = useCallback(() => setMicOn(!want.current.micOn), [setMicOn]);
  const toggleCam = useCallback(() => setCamOn(!want.current.camOn), [setCamOn]);

  // A camera the system took away (another app, a phone call) is shown as off, not as a frozen picture.
  useEffect(() => {
    const t = videoTrack;
    if (!t) return;
    const ended = () => {
      if (v.current !== t) return;
      v.current = null;
      setVideoTrack(null);
    };
    t.addEventListener("ended", ended);
    return () => t.removeEventListener("ended", ended);
  }, [videoTrack]);

  // Leaving the lobby stops what it still holds.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stop(v.current);
      stop(a.current);
      v.current = null;
      a.current = null;
      const c = ctx.current;
      ctx.current = null;
      if (c) void c.close().catch(() => {});
    };
  }, []);

  return {
    status,
    error,
    videoTrack,
    audioTrack,
    micOn,
    camOn,
    setMicOn,
    setCamOn,
    toggleMic,
    toggleCam,
    devices,
    deviceIds,
    switchDevice,
    facingMode,
    flip,
    audioContext,
    start,
    release,
    forCall,
  };
}
