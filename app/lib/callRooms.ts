import "server-only";
import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import type { SessionUser } from "./auth";
import { chatUser } from "./chatAccess";
import { isClientCall } from "./calendarKinds";
import { whoIsHere } from "./callPresence";
import type { CallRefusal, CallRole, CallRoomState } from "./callTypes";
import { getData, persist, type Data } from "./db";
import { livekitKeysSet } from "./livekit";
import { ROOM_LEAD_MIN, ROOM_TAIL_MIN, roomPhase, type RoomPhase } from "./meetingDates";
import { NORCODE_ALPHABET } from "./norcode";
import { DEFAULT_MEETING_DURATION, getClient, getCoachFirstName } from "./queries";
import { isReviewEmail } from "./reviewAccount";
import { coachIdOfClient } from "./tenancy";
import { SERVER_TZ, zonedToUtc } from "./timezones";

// Norcoach rooms (3 Dec, Alex: docs/calls-plan.md, docs/boards/call-room-*-mockup.html): a booked call with a client
// gets its own video room, opening 15 minutes before and closing an hour after its end. This file decides which calls
// have one, for whom, and when; lib/livekit.ts talks to LiveKit, lib/callPresence.ts keeps who is in, and the routes
// under app/api/call/[id] answer the lobby and the call. With the switch off (no LiveKit keys, or a client not listed),
// every call is exactly as before: its link, its Join, nothing new.

type Meeting = Data["meetings"][number];

/** The three LiveKit keys are set (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET): without them rooms are off for everyone. */
export function livekitReady(): boolean {
  return livekitKeysSet();
}

/**
 * Rooms for this client (docs/calls-plan.md, "The switch"): only with the LiveKit keys set; CALL_ROOMS=off stops them,
 * CALL_ROOMS=all turns them on for everyone, else the clients listed in CALL_ROOMS_CLIENTS (ids or sign-in emails, comma
 * separated, as WORKOUT_SHEET_CLIENTS). Never the example client (nobody to call), a client without a login (nobody to
 * join), or the App Store review account.
 */
export function callRoomsOn(clientId: number | null | undefined): boolean {
  if (!livekitReady() || clientId == null || !Number.isInteger(clientId)) return false;
  const mode = (process.env.CALL_ROOMS ?? "").trim().toLowerCase();
  if (mode === "off") return false;
  const client = getClient(clientId);
  if (!client || client.example) return false;
  const logins = getData().users.filter((u) => u.role === "client" && u.client_id === clientId);
  if (!logins.length || logins.some((u) => isReviewEmail(u.email ?? ""))) return false;
  if (mode === "all") return true;
  const listed = (process.env.CALL_ROOMS_CLIENTS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (listed.includes(String(clientId))) return true;
  return logins.some((u) => !!u.email && listed.includes(u.email.trim().toLowerCase()));
}

/** A call that has a room: a client call (not a training session or the coach's own entry) with a client, a time, not
 *  all day, and no link of its own. Until phase 7 a call booked with a Zoom or Meet link stays a link call. */
export function roomCall(m: Pick<Meeting, "client_id" | "category" | "time" | "all_day" | "link">): boolean {
  return m.client_id != null && isClientCall(m.category) && !!(m.time ?? "").trim() && !m.all_day && !(m.link ?? "").trim();
}

/** The call's start as a moment (ms), read in its own zone exactly as the reminders read it (lib/meetingReminders.ts);
 *  NaN when it has no time. */
export function callStartMs(m: Pick<Meeting, "date" | "time" | "tz">): number {
  const time = (m.time ?? "").trim();
  if (!time || !m.date) return NaN;
  return zonedToUtc(m.date, time, m.tz || SERVER_TZ).getTime();
}

/** Its length in minutes, as callEndsAt (queries.ts) counts it. */
export function callMinutes(m: Pick<Meeting, "duration_minutes">): number {
  return m.duration_minutes || DEFAULT_MEETING_DURATION;
}

/** The booked end (ms). */
export function callEndMs(m: Pick<Meeting, "date" | "time" | "tz" | "duration_minutes">): number {
  return callStartMs(m) + callMinutes(m) * 60000;
}

/** One call's room as it stands now. */
export type CallRoom = {
  meeting: Meeting;
  meetingId: number;
  clientId: number;
  /** The coach who may join: the client's own coach (a user id). */
  coachId: number | null;
  phase: RoomPhase;
  startMs: number;
  endMs: number;
  startIso: string;
  endIso: string;
  /** 15 minutes before the start, and an hour after the end. */
  opensAt: string;
  closesAt: string;
  startedAt: string | null;
  endedAt: string | null;
  /** Marked completed. */
  completed: boolean;
};

/**
 * The room of a call, or null when it has none: no such call, not a room call (roomCall), or rooms off for its client.
 * Its phase is closed once ended, completed, cancelled or missed, whatever the clock says. Reads only; never writes.
 */
export function roomOf(meetingId: number, now: number = Date.now()): CallRoom | null {
  if (!Number.isInteger(meetingId)) return null;
  const m = getData().meetings.find((x) => x.id === meetingId);
  if (!m || !roomCall(m) || m.client_id == null || !callRoomsOn(m.client_id)) return null;
  const startMs = callStartMs(m);
  if (!Number.isFinite(startMs)) return null;
  const minutes = callMinutes(m);
  const endMs = startMs + minutes * 60000;
  const completed = m.status === "completed" || !!m.completed_at;
  const endedAt = m.room?.ended_at ?? null;
  const phase: RoomPhase = m.status !== "scheduled" || completed ? "closed" : roomPhase(startMs, minutes, now, endedAt);
  const iso = (ms: number) => new Date(ms).toISOString();
  return {
    meeting: m,
    meetingId: m.id,
    clientId: m.client_id,
    coachId: coachIdOfClient(m.client_id),
    phase,
    startMs,
    endMs,
    startIso: iso(startMs),
    endIso: iso(endMs),
    opensAt: iso(startMs - ROOM_LEAD_MIN * 60000),
    closesAt: iso(endMs + ROOM_TAIL_MIN * 60000),
    startedAt: m.room?.started_at ?? null,
    endedAt,
    completed,
  };
}

/** Who this user is in the room, or null when it isn't theirs: the coach who owns the call's client, or the client whose
 *  call it is. A coach looking at a client's app is still the coach (their own session), never the client. */
export function roomRoleOf(room: Pick<CallRoom, "coachId" | "clientId">, user: Pick<SessionUser, "id" | "role" | "client_id">): CallRole | null {
  if (user.role === "coach") return room.coachId != null && user.id === room.coachId ? "coach" : null;
  if (user.role === "client") return user.client_id === room.clientId ? "client" : null;
  return null;
}

/** First names for the two sides: the coach as the client knows them (their profile's name), the client's own. */
export function callNames(room: Pick<CallRoom, "clientId">): { coach: string; client: string } {
  const client = (getClient(room.clientId)?.name ?? "").trim().split(/\s+/)[0] || "Client";
  return { coach: getCoachFirstName(room.clientId), client };
}

/** The state the lobby and the call read (GET …/state, and every beat's answer). */
export function roomStateOf(room: CallRoom, now: number = Date.now()): CallRoomState {
  const here = whoIsHere(room.meetingId, now);
  return {
    phase: room.phase,
    opensAt: room.opensAt,
    closesAt: room.closesAt,
    startIso: room.startIso,
    endIso: room.endIso,
    coachIn: !!here.coach,
    clientIn: !!here.client,
    coachStage: here.coach?.stage ?? null,
    clientStage: here.client?.stage ?? null,
    startedAt: room.startedAt,
    endedAt: room.endedAt,
    completed: room.completed,
  };
}

// ---- The room's key ---------------------------------------------------------------------------------------------
// Twelve characters from Norcode's alphabet in lower case (lib/norcode.ts: no 0 and o, 1, i and l), always with a letter
// in it, so phase 7's norcoachapp.com/call/<key> can never be read as a number (paths.ts' old /call/<n> addresses).

export const ROOM_KEY_LENGTH = 12;
const KEY_ALPHABET = NORCODE_ALPHABET.toLowerCase();
const KEY_LETTERS = KEY_ALPHABET.replace(/[0-9]/g, "");

function makeRoomKey(): string {
  let key = "";
  for (let i = 0; i < ROOM_KEY_LENGTH; i++) key += KEY_ALPHABET[randomInt(KEY_ALPHABET.length)];
  if (!/[a-z]/.test(key)) {
    const at = randomInt(ROOM_KEY_LENGTH);
    key = key.slice(0, at) + KEY_LETTERS[randomInt(KEY_LETTERS.length)] + key.slice(at + 1);
  }
  return key;
}

const validKey = (k: string | undefined): k is string =>
  !!k && k.length === ROOM_KEY_LENGTH && [...k].every((c) => KEY_ALPHABET.includes(c)) && /[a-z]/.test(k);

/**
 * The call's room key, made and saved the first time. Called from the token route ALONE (docs/calls-plan.md, the
 * critique: a page or loader that drew it would write on every prefetch and every view drawn ahead): everywhere else
 * reads it with roomNameOf, which never makes one.
 */
export function roomKeyOf(m: Meeting): string {
  if (validKey(m.room_key)) return m.room_key;
  const taken = new Set(getData().meetings.map((x) => x.room_key).filter(Boolean));
  let key = makeRoomKey();
  while (taken.has(key)) key = makeRoomKey();
  m.room_key = key;
  persist();
  return key;
}

/** The LiveKit room's name, `call-<key>`, or null while no key was made (nobody asked for a token yet). Never writes. */
export function roomNameOf(m: Pick<Meeting, "room_key">): string | null {
  return validKey(m.room_key) ? `call-${m.room_key}` : null;
}

// ---- What happened in the room ----------------------------------------------------------------------------------

/** A side has joined (a token made for them): its first time kept. Saved when it changed. Returns the call's start
 *  (started_at) as it stands, or null before both were in the call together. */
export function stampJoined(m: Meeting, role: CallRole, now: number = Date.now()): string | null {
  const at = new Date(now).toISOString();
  const room = { ...(m.room ?? {}) };
  let changed = false;
  if (role === "coach" && !room.coach_joined_at) {
    room.coach_joined_at = at;
    changed = true;
  }
  if (role === "client" && !room.client_joined_at) {
    room.client_joined_at = at;
    changed = true;
  }
  if (changed) {
    m.room = room;
    persist();
  }
  return room.started_at ?? null;
}

/**
 * The call's start, the first moment both sides were in the call itself at once (the clocks count from it): stamped
 * by the beat (POST …/here) that finds the other side in the call too, never by a token (3 Dec review: a token taken
 * while the other had stepped out, or one whose connect failed, started the clock early). Kept once; returns it.
 */
export function stampStarted(m: Meeting, now: number = Date.now()): string {
  if (m.room?.started_at) return m.room.started_at;
  const at = new Date(now).toISOString();
  m.room = { ...(m.room ?? {}), started_at: at };
  persist();
  return at;
}

/** The other side is in the call itself now (its beat in the last 25 seconds said `call`). */
export function otherInCall(meetingId: number, role: CallRole, now: number = Date.now()): boolean {
  const here = whoIsHere(meetingId, now);
  return (role === "coach" ? here.client : here.coach)?.stage === "call";
}

/** End (the coach's): the room is over for both, the call still to be marked completed. Kept once; returns when. */
export function stampEnded(m: Meeting, now: number = Date.now()): string {
  if (m.room?.ended_at) return m.room.ended_at;
  const at = new Date(now).toISOString();
  m.room = { ...(m.room ?? {}), ended_at: at };
  persist();
  return at;
}

// ---- The routes' shared door ------------------------------------------------------------------------------------

/** A refusal as the routes answer it: `{ error }` with its status, never cached. */
export function callRefused(error: CallRefusal, status: number, more?: Record<string, unknown>): NextResponse {
  return NextResponse.json({ error, ...(more ?? {}) }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Who is asking about call `idParam`, for every route under app/api/call/[id]: the signed-in user (from the request, as
 * the chat's routes read it, so it holds with Clerk's middleware or without; a change asked from another site refused),
 * the call's room, and their side in it. Anyone else, a call without a room, or rooms off for its client: 404, so a
 * call's existence is never told. `?as=client` (or `as=coach`) says which side the screen asking is: a coach on the
 * client's screen (viewing their app) is refused with 403, never let in as the coach from there.
 */
export async function callRoomFor(
  request: Request,
  idParam: string
): Promise<{ ok: true; room: CallRoom; role: CallRole; user: SessionUser } | { ok: false; res: NextResponse }> {
  const user = await chatUser(request);
  if (!user) return { ok: false, res: callRefused("signed-out", 401) };
  const room = roomOf(Number(idParam));
  const role = room ? roomRoleOf(room, user) : null;
  if (!room || !role) return { ok: false, res: callRefused("not-found", 404) };
  const as = new URL(request.url).searchParams.get("as");
  if (as && as !== role) return { ok: false, res: callRefused("wrong-side", 403) };
  return { ok: true, room, role, user };
}
