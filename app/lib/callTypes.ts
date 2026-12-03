// What the call's routes answer (3 Dec, Alex: docs/calls-plan.md, phase 1a), as types alone: the server (lib/callRooms.ts,
// app/api/call/[id]/*) and the browser (app/components/call/*) read the same shapes. No imports, so client-safe.

import type { RoomPhase } from "./meetingDates";

/** Who is asking: the coach who owns the call's client, or the client whose call it is. */
export type CallRole = "coach" | "client";
/** Where a side is: the lobby (camera checked, not joined) or the call itself. */
export type CallStage = "lobby" | "call";

/** GET /api/call/<id>/state (and the answer to every beat, POST /api/call/<id>/here). Times are ISO. */
export type CallRoomState = {
  /** before it opens (15 min before the start), open, or closed (an hour past the booked end, or ended). */
  phase: RoomPhase;
  opensAt: string;
  closesAt: string;
  /** The booked start and end. */
  startIso: string;
  endIso: string;
  /** Each side with a beat in the last 25 seconds, lobby or call. */
  coachIn: boolean;
  clientIn: boolean;
  coachStage: CallStage | null;
  clientStage: CallStage | null;
  /** The first moment both had joined: the client's clock counts from it. */
  startedAt: string | null;
  /** End pressed: the room is gone for both. */
  endedAt: string | null;
  /** Marked completed. */
  completed: boolean;
};

/** POST /api/call/<id>/token, 200: what LiveKit needs to join, and the call's facts. */
export type CallTokenReply = {
  /** The LiveKit server (wss://…). */
  url: string;
  /** A token for this one room, good for 30 minutes to join (LiveKit refreshes it while connected). */
  token: string;
  role: CallRole;
  startIso: string;
  endIso: string;
  startedAt: string | null;
  /** The other side's first name: the client's for the coach, the coach's for the client. */
  otherName: string;
};

/** Why a token was refused (the routes' `error`, 401 to 503). */
export type CallRefusal =
  | "signed-out" // 401: no session
  | "not-found" // 404: no such call, not a room call, rooms off for its client, or not theirs
  | "wrong-side" // 403: asked as the client by a coach (a coach viewing a client's app), or the other way round
  | "before" // 409: the room opens 15 minutes before
  | "closed" // 409: the hour after the end is over, or the call was cancelled
  | "ended" // 409: the coach pressed End
  | "completed" // 409: marked completed
  | "unreachable"; // 503: LiveKit didn't answer
