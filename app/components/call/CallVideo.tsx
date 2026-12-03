"use client";

import { useEffect, useRef } from "react";
import type { CallTrack } from "./useCallRoom";
import "./call.css";

// One video in a call (3 Dec, Alex: docs/boards/call-room-in-mockup.html): the other side big, your own camera small.
// A LiveKit track is attached through LiveKit, which then knows the element's size and whether it is on screen (adaptive
// stream sends only what fits, and nothing while it is hidden); the lobby's plain track goes straight in. Always silent:
// the sound plays on its own (useCallRoom), so a video coming and going never cuts it. Your own front camera is
// mirrored, as a mirror is; never the other side, and never a screen. `contain` keeps a portrait phone whole on the
// coach's stage; `cover` fills the client's screen.

export function CallVideo({
  track,
  mirrored = false,
  fit = "cover",
  className,
  label,
}: {
  track: CallTrack | null;
  mirrored?: boolean;
  fit?: "cover" | "contain";
  className?: string;
  /** For a screen reader: whose video it is. */
  label?: string;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !track) return;
    if (typeof MediaStreamTrack !== "undefined" && track instanceof MediaStreamTrack) {
      el.srcObject = new MediaStream([track]);
      void el.play().catch(() => {});
      return () => {
        el.srcObject = null;
      };
    }
    const lkTrack = track as Exclude<CallTrack, MediaStreamTrack>;
    lkTrack.attach(el);
    return () => {
      lkTrack.detach(el);
    };
  }, [track]);

  const cls = ["crm-video", fit === "contain" ? "crm-contain" : "crm-cover", mirrored ? "crm-mirrored" : "", className ?? ""].filter(Boolean).join(" ");
  return <video ref={ref} className={cls} autoPlay playsInline muted aria-label={label} />;
}
