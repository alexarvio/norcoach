"use client";

import { useCallback, useEffect, useState } from "react";

// The cameras, microphones and speakers this device has (3 Dec, Alex: docs/boards/call-room-before-mockup.html, the
// lobby's "the camera, mic and speaker each a floating list"), for the lobby and the call alike. A browser names them
// only once the camera or mic is allowed, so the lists are read again after that (refresh) and whenever one is plugged
// in or out.

export type DeviceKind = "audioinput" | "videoinput" | "audiooutput";
export type DeviceLists = Record<DeviceKind, MediaDeviceInfo[]>;
export type DeviceIds = Partial<Record<DeviceKind, string>>;

const NONE: DeviceLists = { audioinput: [], videoinput: [], audiooutput: [] };

/** Every device of each kind; empty until read, and where the browser has none to give. */
export function useMediaDevices(enabled = true): { devices: DeviceLists; refresh: () => Promise<void> } {
  const [devices, setDevices] = useState<DeviceLists>(NONE);
  const refresh = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      // The entries Chrome adds ("default", "communications") are a real device a second time: kept once, as itself.
      const of = (kind: DeviceKind) => {
        const real = all.filter((d) => d.kind === kind && d.deviceId !== "communications" && (d.deviceId || d.label));
        return real.filter((d) => d.deviceId !== "default" || !real.some((o) => o !== d && !!d.groupId && o.groupId === d.groupId));
      };
      setDevices({ audioinput: of("audioinput"), videoinput: of("videoinput"), audiooutput: of("audiooutput") });
    } catch {}
  }, []);
  useEffect(() => {
    if (!enabled || typeof navigator === "undefined" || !navigator.mediaDevices) return;
    // Read as the effect has run (the list arrives a moment after, as from any device).
    const first = window.setTimeout(() => void refresh(), 0);
    const md = navigator.mediaDevices;
    const changed = () => void refresh();
    md.addEventListener?.("devicechange", changed);
    return () => {
      window.clearTimeout(first);
      md.removeEventListener?.("devicechange", changed);
    };
  }, [enabled, refresh]);
  return { devices, refresh };
}

const KIND_WORD: Record<DeviceKind, string> = { audioinput: "Microphone", videoinput: "Camera", audiooutput: "Speaker" };

/** A device's name as the list shows it: its own label, else `Camera 2` by its place. */
export function deviceName(d: MediaDeviceInfo, index: number): string {
  // Chrome's USB ids after a name ("(046d:0825)") and its "Default - " in front say nothing to a person.
  const label = d.label
    .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, "")
    .replace(/^Default\s*-\s*/i, "")
    .trim();
  return label || `${KIND_WORD[d.kind as DeviceKind] ?? "Device"} ${index + 1}`;
}

/** Setting audio output (a speaker) needs setSinkId, which Safari and the phones' web views lack. */
export function canPickSpeaker(): boolean {
  return typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;
}
