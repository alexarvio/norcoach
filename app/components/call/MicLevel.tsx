"use client";

import { useEffect, useRef, useState } from "react";
import { MicIcon, MicOffIcon } from "./icons";
import "./call.css";

// The mic's level under the lobby's camera (3 Dec, Alex: docs/boards/call-room-before-mockup.html, "the mic's level
// under it"): the mic, then ten thin bars lit green from the left as loud as the voice is, the rest faint. It answers
// "can they hear me" before Join. Read from the track by an analyser a few times a second; nothing is recorded. On an
// iPhone the AudioContext must come from a tap (useLocalPreview makes one in start()): pass it as `context`, else one is
// made here (a laptop's browser lets it play).

const BARS = 10;
// The lit bars' heights (px), as the board draws them: a voice's shape, not a staircase.
const HEIGHTS = [6, 11, 16, 9, 13, 15, 8, 12, 16, 10];

export function MicLevel({
  track,
  on = true,
  context,
  tone = "dark",
  className,
}: {
  track: MediaStreamTrack | null;
  /** The mic on: off, the bars stay faint and the icon is slashed. */
  on?: boolean;
  context?: AudioContext | null;
  /** On the room's dark (the lobby's camera side) or on paper. */
  tone?: "dark" | "light";
  className?: string;
}) {
  const [lit, setLit] = useState(0);
  const last = useRef(0);

  useEffect(() => {
    if (!track || !on || track.readyState !== "live") return;
    let ctx = context ?? null;
    let own = false;
    if (!ctx) {
      try {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        ctx = new Ctx();
        own = true;
        void ctx.resume().catch(() => {});
      } catch {
        return;
      }
    }
    let source: MediaStreamAudioSourceNode;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.6;
    try {
      source = ctx.createMediaStreamSource(new MediaStream([track]));
      source.connect(analyser);
    } catch {
      if (own) void ctx.close().catch(() => {});
      return;
    }
    const buf = new Uint8Array(analyser.fftSize);
    let raf = 0;
    let at = 0;
    const read = (t: number) => {
      raf = requestAnimationFrame(read);
      // Ten reads a second is enough for a meter, and spares a phone's battery.
      if (t - at < 100) return;
      at = t;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const x = (buf[i] - 128) / 128;
        sum += x * x;
      }
      const rms = Math.sqrt(sum / buf.length);
      // A voice at arm's length reads about 0.05–0.2: spread over the ten bars.
      const n = Math.max(0, Math.min(BARS, Math.round(Math.sqrt(rms / 0.25) * BARS)));
      if (n !== last.current) {
        last.current = n;
        setLit(n);
      }
    };
    raf = requestAnimationFrame(read);
    return () => {
      cancelAnimationFrame(raf);
      try {
        source.disconnect();
      } catch {}
      if (own) void ctx?.close().catch(() => {});
    };
  }, [track, on, context]);

  // Off, or nothing to read: every bar faint (whatever was read last is not shown).
  const shown = track && on ? lit : 0;
  return (
    <div className={`crm-level ${tone === "light" ? "crm-light" : ""} ${className ?? ""}`} role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={BARS} aria-valuenow={shown}>
      {on ? <MicIcon size={16} /> : <MicOffIcon size={16} />}
      <span className="crm-bars" aria-hidden="true">
        {HEIGHTS.slice(0, BARS).map((h, i) => (
          <i key={i} className={i < shown ? "" : "crm-q"} style={i < shown ? { height: h } : undefined} />
        ))}
      </span>
    </div>
  );
}
