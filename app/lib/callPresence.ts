// Who is in a call's room right now (3 Dec, Alex: docs/calls-plan.md, phase 1a): the lobby and the call each say so
// every 10 seconds (POST /api/call/<id>/here), and the other side reads it (GET /api/call/<id>/state) for "Alex is in
// the room". Memory only, as lib/presence.ts: one server, nothing stored, and a restart (a deploy) clears it, the next
// beat filling it in again within 10 seconds. A beat older than 25 seconds is gone: two missed beats and a margin.

import type { CallRole, CallStage } from "./callTypes";

export type { CallRole, CallStage };
export type CallSeen = { at: number; stage: CallStage };
type Here = { coach?: CallSeen; client?: CallSeen };

/** How long a beat counts (ms): the beats come every 10 s. */
export const HERE_FRESH_MS = 25_000;

// On globalThis, as chatBus.ts and presence.ts: route handlers can load this module twice, and both must share it.
const g = globalThis as unknown as { __norcoachCallHere?: Map<number, Here> };
const rooms = (g.__norcoachCallHere ??= new Map<number, Here>());

/** A beat from one side of a call: here now, in the lobby or the call. */
export function markHere(meetingId: number, role: CallRole, stage: CallStage, now: number = Date.now()): void {
  if (!Number.isInteger(meetingId)) return;
  const was = rooms.get(meetingId) ?? {};
  rooms.set(meetingId, { ...was, [role]: { at: now, stage } });
  // Rooms nobody beats for any more go, so the map never grows past today's calls.
  if (rooms.size > 200) {
    for (const [id, h] of rooms) {
      const last = Math.max(h.coach?.at ?? 0, h.client?.at ?? 0);
      if (now - last > HERE_FRESH_MS) rooms.delete(id);
    }
  }
}

/** One side gone at once (Leave, End): the other stops reading them as there before their beats run out. */
export function markGone(meetingId: number, role: CallRole): void {
  const was = rooms.get(meetingId);
  if (!was) return;
  const next = { ...was };
  delete next[role];
  if (!next.coach && !next.client) rooms.delete(meetingId);
  else rooms.set(meetingId, next);
}

/** Who is in the room now, each with where (lobby or call); null for a side with no beat in the last 25 seconds. */
export function whoIsHere(meetingId: number, now: number = Date.now()): { coach: CallSeen | null; client: CallSeen | null } {
  const h = rooms.get(meetingId);
  const fresh = (s: CallSeen | undefined) => (s && now - s.at <= HERE_FRESH_MS ? s : null);
  return { coach: fresh(h?.coach), client: fresh(h?.client) };
}
