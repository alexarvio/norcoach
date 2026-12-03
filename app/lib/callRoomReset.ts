import type { Data } from "./db";

// A call moved to another time or another client starts its room afresh (3 Dec review of phase 1a, docs/calls-plan.md):
// what its room kept belongs to the call as it was. An End pressed on Tuesday's call would otherwise refuse Wednesday's
// for good (lib/callRooms.ts reads any ended_at as closed), the clock would count from the old day's start, and a call
// handed to another client would keep its LiveKit room, where the first client could still take one of its two seats.
// Kept apart from lib/callRooms.ts, which reads queries.ts: queries.ts calls this, and the two must not import each
// other. LiveKit is loaded only when there is a room to take away, so nothing else pays for its library.

type Meeting = Data["meetings"][number];

/** Where and with whom the call is: its start (day, time, zone) and its client. A change to any of them moves the call. */
export function roomPlace(m: Pick<Meeting, "date" | "time" | "tz" | "client_id">): string {
  return `${m.date}|${(m.time ?? "").trim()}|${m.tz ?? ""}|${m.client_id ?? ""}`;
}

/**
 * Lets go of what the call's room kept: its joins, start and end (`room`) and its key, the LiveKit room itself taken
 * away without waiting (anyone still in it is put out; the next Join makes a new one). The caller persists. True when
 * there was anything to let go.
 */
export function resetRoom(m: Meeting): boolean {
  if (!m.room && !m.room_key) return false;
  const key = m.room_key;
  delete m.room;
  delete m.room_key;
  if (key) {
    void import("./livekit")
      .then(async ({ deleteLiveKitRoom, livekitKeysSet }) => {
        if (livekitKeysSet()) await deleteLiveKitRoom(`call-${key}`);
      })
      .catch((e: unknown) => console.error(`[call] room of moved meeting ${m.id} not deleted:`, e instanceof Error ? e.message : e));
  }
  return true;
}
