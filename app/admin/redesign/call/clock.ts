"use client";

import { useSyncExternalStore } from "react";

// The clock the room's words run on (3 Dec, Alex: docs/calls-plan.md, phase 1a): "Starts in 8 min", the call's 4:10 and
// "25 min left", and the Meetings tab's Join coming in as the room opens. One ticker a second for every screen that
// reads it, stopped once none does. Null while the page is drawn on the server and as it is taken over in the browser
// (the server's clock and zone are not the coach's), the time from the first paint in the browser on.

const listeners = new Set<() => void>();
let now = 0;
let timer: number | null = null;

function subscribe(onTick: () => void): () => void {
  listeners.add(onTick);
  if (timer == null) {
    now = Date.now();
    timer = window.setInterval(() => {
      now = Date.now();
      for (const f of listeners) f();
    }, 1000);
  }
  return () => {
    listeners.delete(onTick);
    if (!listeners.size && timer != null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
}
const read = () => now || (now = Date.now());
const onServer = () => null;

/** Now (ms), a second at a time; null on the server and while the page is taken over. */
export function useNow(): number | null {
  return useSyncExternalStore<number | null>(subscribe, read, onServer);
}
