"use client";

import { useCallback, useEffect, useState } from "react";
import type { CallRole, CallRoomState } from "../../lib/callTypes";

// Where a call's room stands, for a screen that isn't in it (3 Dec, Alex: docs/calls-plan.md, phase 1a): Join's row,
// "Alex is in the room", the lobby before its own beat. Reads GET /api/call/<id>/state every `ms` while the page is on
// screen, and once more as it comes back. Nothing is read with rooms off: the first 404 (no room, not theirs, rooms off
// for the client) stops it, `off` true.

export function useRoomState(
  meetingId: number | null | undefined,
  ms: number = 10_000,
  opts?: { as?: CallRole; enabled?: boolean }
): { state: CallRoomState | null; off: boolean; refresh: () => Promise<void> } {
  const [state, setState] = useState<CallRoomState | null>(null);
  const [off, setOff] = useState(false);
  const enabled = opts?.enabled !== false && meetingId != null && Number.isInteger(meetingId);
  const q = opts?.as ? `?as=${opts.as}` : "";

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await fetch(`/api/call/${meetingId}/state${q}`, { cache: "no-store" });
      if (res.status === 404 || res.status === 401 || res.status === 403) {
        setOff(true);
        return;
      }
      if (!res.ok) return;
      setState((await res.json()) as CallRoomState);
    } catch {}
  }, [enabled, meetingId, q]);

  useEffect(() => {
    if (!enabled || off) return;
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const first = window.setTimeout(tick, 0);
    const t = window.setInterval(tick, Math.max(2000, ms));
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [enabled, off, ms, refresh]);

  return { state, off, refresh };
}
