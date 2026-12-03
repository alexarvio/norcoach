"use client";

import Link from "next/link";
import { CameraIcon } from "../../../components/call/icons";
import { useRoomState } from "../../../components/call/useRoomState";
import { roomPhase, type RoomPhase } from "../../../lib/meetingDates";
import { SERVER_TZ, zonedToUtc } from "../../../lib/timezones";
import { useNow } from "../call/clock";
import { callRoom } from "../paths";
import "./room-join.css";

// A call's room on the Meetings tab (3 Dec, Alex: docs/boards/call-room-before-mockup.html, "The Meetings tab, room
// open"; docs/calls-plan.md, phase 1a), where a link call has its link mark: before the room opens (15 minutes before
// the start) the room's mark alone, its time on hover; while it is open Join, the screen's brand pill, into the room in
// the whole window, and "Alex is in" in green once the client is there (read every 10 s, only while it is open). Once
// the room is over (an hour past the end, or End pressed), nothing: the row's To complete says the rest.

export type RowRoom = {
  /** As the page was drawn (lib/callRooms.ts roomOf); the clock takes over from the first paint in the browser. */
  phase: RoomPhase;
  /** End was pressed in the room. */
  ended: boolean;
};

const toMin = (t: string) => {
  const [h, m] = t.split(":").map((x) => Number(x) || 0);
  return h * 60 + m;
};
const fromMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function RoomJoin({
  clientId,
  firstName,
  m,
}: {
  clientId: number;
  firstName: string;
  m: { id: number; date: string; time: string; tz: string | null; durationMinutes: number; status: string; room: RowRoom };
}) {
  const now = useNow();
  // Read in the zone the row shows its time in (the Meetings tab's own: listMeetings, viewZone.ts), as the room reads it.
  const start = m.time ? zonedToUtc(m.date, m.time, m.tz || SERVER_TZ).getTime() : NaN;
  const phase: RoomPhase = m.room.ended ? "closed" : now == null ? m.room.phase : roomPhase(start, m.durationMinutes, now);
  const open = phase === "open" && m.status === "scheduled" && m.id > 0;
  const { state, off } = useRoomState(m.id, 10_000, { as: "coach", enabled: open });
  if (off || m.status !== "scheduled" || m.id <= 0 || phase === "closed" || state?.endedAt || state?.completed) return null;
  if (phase === "before") {
    const opens = `Room opens ${fromMin((toMin(m.time) - 15 + 1440) % 1440)}`;
    return (
      <span className="ccj-mark" title={opens} aria-label={opens} role="img">
        <CameraIcon size={14} />
      </span>
    );
  }
  // Until the booked end the row is the board's `Alex is in | Join | ⋯`: Mark completed waits (room-join.css), so two
  // pills never sit side by side through the call (3 Dec review). After the end, while the room is still open for its
  // hour, Mark completed comes back beside Join, the call being over.
  const during = now == null || !Number.isFinite(start) || now < start + m.durationMinutes * 60000;
  return (
    <>
      {state?.clientIn && (
        <span className="ccj-in">
          <span className="ccj-dot" aria-hidden="true" />
          {firstName} is in
        </span>
      )}
      <Link className="ccj-join" href={callRoom(clientId, m.id)} prefetch={false} data-during={during ? "" : undefined}>
        <CameraIcon size={15} />
        Join
      </Link>
    </>
  );
}
