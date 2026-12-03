import { NextResponse } from "next/server";
import { callNames, callRefused, callRoomFor, otherInCall, roomKeyOf, roomOf, stampJoined } from "../../../../lib/callRooms";
import type { CallTokenReply } from "../../../../lib/callTypes";
import { callToken, ensureLiveKitRoom, livekitWsUrl } from "../../../../lib/livekit";

// Join (3 Dec, Alex: docs/calls-plan.md, phase 1a): a LiveKit token for the call's room, for the coach who owns the
// call's client or the client whose call it is, only while the room is open (15 minutes before to an hour after the end)
// and the call neither ended nor completed. The room is made here, the first time (LiveKit's auto-create is off, so a
// token left over after End can't bring it back); the first join of each side is kept (the call's start is the beat's,
// app/api/call/[id]/here, once both are in the call at once).
//   POST /api/call/<id>/token[?as=coach|client]   → CallTokenReply, else { error } (lib/callTypes.ts, CallRefusal)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const got = await callRoomFor(request, id);
  if (!got.ok) return got.res;
  const { room, role, user } = got;
  if (room.completed) return callRefused("completed", 409);
  if (room.endedAt) return callRefused("ended", 409);
  // Past the hour after the end the room takes no one new, but a call still going never ends by itself
  // (docs/calls-plan.md): a side that dropped out while the other is still in the call may come back (3 Dec review).
  const rejoin = room.phase === "closed" && room.meeting.status === "scheduled" && otherInCall(room.meetingId, role);
  if (room.phase !== "open" && !rejoin) return callRefused(room.phase === "before" ? "before" : "closed", 409, { opensAt: room.opensAt, closesAt: room.closesAt });

  const name = `call-${roomKeyOf(room.meeting)}`;
  try {
    await ensureLiveKitRoom(name);
  } catch (e) {
    console.error(`[call] room for meeting ${room.meetingId} not made:`, e instanceof Error ? e.message : e);
    return callRefused("unreachable", 503);
  }
  // End pressed while the room was being made: refused as any token after End.
  const now = roomOf(room.meetingId);
  if (!now || now.endedAt || now.completed) return callRefused(now?.completed ? "completed" : "ended", 409);

  const startedAt = stampJoined(room.meeting, role);
  const names = callNames(room);
  let token: string;
  try {
    token = await callToken({
      room: name,
      identity: role === "coach" ? `coach-${user.id}` : `client-${room.clientId}`,
      name: role === "coach" ? names.coach : names.client,
      role,
    });
  } catch (e) {
    console.error(`[call] token for meeting ${room.meetingId} not made:`, e instanceof Error ? e.message : e);
    return callRefused("unreachable", 503);
  }
  const reply: CallTokenReply = {
    url: livekitWsUrl(),
    token,
    role,
    startIso: room.startIso,
    endIso: room.endIso,
    startedAt,
    otherName: role === "coach" ? names.client : names.coach,
  };
  return NextResponse.json(reply, { headers: { "Cache-Control": "no-store" } });
}
