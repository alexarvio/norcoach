import { NextResponse } from "next/server";
import { callRoomFor, roomStateOf } from "../../../../lib/callRooms";

// Where the room stands (3 Dec, Alex: docs/calls-plan.md, phase 1a): open or not, who is in (lobby or call), when it
// started and whether it ended or was completed. Read by Join's rows and the lobbies (useRoomState); reads only.
//   GET /api/call/<id>/state[?as=coach|client]  → CallRoomState (lib/callTypes.ts)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const got = await callRoomFor(request, id);
  if (!got.ok) return got.res;
  return NextResponse.json(roomStateOf(got.room), { headers: { "Cache-Control": "no-store" } });
}
