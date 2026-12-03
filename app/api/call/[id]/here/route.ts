import { NextResponse } from "next/server";
import { markGone, markHere } from "../../../../lib/callPresence";
import { callRoomFor, otherInCall, roomStateOf, stampStarted } from "../../../../lib/callRooms";

// The beat (3 Dec, Alex: docs/calls-plan.md, phase 1a): the lobby and the call say "here" every 10 seconds, so the
// other side reads "Finlay is in the room" (lib/callPresence.ts). It saves one thing: the first beat from the call that
// finds the other side in the call too is the call's start (started_at, 3 Dec review). `gone` takes this side out at once
// (Leave, or the lobby closed) instead of waiting for its beats to run out. Answers the room's state, so a beat needs
// no read of its own.
//   POST /api/call/<id>/here[?as=coach|client]  { stage: "lobby" | "call" | "gone" }  → CallRoomState
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const got = await callRoomFor(request, id);
  if (!got.ok) return got.res;
  const { room, role } = got;
  const body = (await request.json().catch(() => null)) as { stage?: unknown } | null;
  const stage = body?.stage;
  if (stage !== "lobby" && stage !== "call" && stage !== "gone") return NextResponse.json({ error: "stage" }, { status: 400 });
  let startedAt = room.startedAt;
  if (stage === "gone") markGone(room.meetingId, role);
  // A room that is over takes no one in: its lobby and call read the end instead.
  else if (!room.completed && !room.endedAt) {
    markHere(room.meetingId, role, stage);
    // Both in the call itself at once, the first time: the call has started (the clocks count from here).
    if (stage === "call" && !startedAt && otherInCall(room.meetingId, role)) startedAt = stampStarted(room.meeting);
  }
  return NextResponse.json(roomStateOf({ ...room, startedAt }), { headers: { "Cache-Control": "no-store" } });
}
