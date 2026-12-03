import { NextResponse } from "next/server";
import { markGone } from "../../../../lib/callPresence";
import { callRefused, callRoomFor, roomNameOf, stampEnded } from "../../../../lib/callRooms";
import { deleteLiveKitRoom } from "../../../../lib/livekit";

// End (3 Dec, Alex: docs/boards/call-room-in-mockup.html, "End is the one red thing on the screen and asks first; it
// ends the call for both"): the coach's alone. The end is kept on the call first (so no token is made after it), then
// the LiveKit room goes, which puts both out at once; the client's screen reads it as ended by the coach. The call
// itself stays to be marked completed, as today. Pressing it again changes nothing.
//   POST /api/call/<id>/end[?as=coach]  → { ok: true, endedAt }
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const got = await callRoomFor(request, id);
  if (!got.ok) return got.res;
  const { room, role } = got;
  if (role !== "coach") return callRefused("wrong-side", 403);
  const endedAt = stampEnded(room.meeting);
  markGone(room.meetingId, "coach");
  markGone(room.meetingId, "client");
  const name = roomNameOf(room.meeting);
  if (name) {
    try {
      await deleteLiveKitRoom(name);
    } catch (e) {
      // Kept as ended all the same: no new token is made, and the client's call reads the end on its next beat and
      // leaves by itself (useCallRoom), so the room empties and LiveKit lets it go.
      console.error(`[call] room of meeting ${room.meetingId} not deleted:`, e instanceof Error ? e.message : e);
    }
  }
  return NextResponse.json({ ok: true, endedAt }, { headers: { "Cache-Control": "no-store" } });
}
