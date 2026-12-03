import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requireCoach } from "../../../../lib/auth";
import { callNames, roomOf, roomRoleOf } from "../../../../lib/callRooms";
import { getData } from "../../../../lib/db";
import { dayMonth } from "../../../../lib/dayMonth";
import { getCoachFocus } from "../../../../lib/focus";
import { meetingTypeOf } from "../../../../lib/meetingTypes";
import { pic } from "../../../../lib/pic";
import { getClient, getCoachAvatarPath, listMeetings } from "../../../../lib/queries";
import { coachOwnsClient } from "../../../../lib/tenancy";
import { SERVER_TZ } from "../../../../lib/timezones";
import { viewZone } from "../../../../lib/viewZone";
import CoachRoom, { type CoachRoomProps } from "./CoachRoom";

// The coach's room (3 Dec, Alex: docs/calls-plan.md, phase 1a; docs/boards/call-room-before-mockup.html, "Join opens the
// room in the whole window, on the dark"): /clients/<id>/call/<meetingId>, rewritten here by next.config.ts. No rail:
// RailFrame draws a path that is none of its views as the page alone, the layout staying mounted. The coach's own client,
// rooms on for them and the call a room call (lib/callRooms.ts roomOf), else nothing is told: 404. Reads only (the
// room's key is made by the token route alone, never by a page).
//   /clients/5/call/12
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ meeting: string }>; searchParams: Promise<{ client?: string }> };

/** A moment's date (YYYY-MM-DD) where the coach is looking from (viewZone.ts, set by requireCoach). */
function dateIn(iso: string, zone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}
const nextDay = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day + 1)).toISOString().slice(0, 10);
};
/** A moment as a 24-hour clock where the coach is looking from. */
function clockIn(iso: string, zone: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  } catch {
    return iso.slice(11, 16);
  }
}

/** One read for the page and its title (React's cache holds it through the render). */
const loadRoom = cache(async (meetingParam: string, clientParam: string | undefined): Promise<CoachRoomProps> => {
  const coach = await requireCoach();
  const clientId = Number(clientParam);
  const meetingId = Number(meetingParam);
  if (!Number.isInteger(clientId) || !Number.isInteger(meetingId) || !coachOwnsClient(coach.id, clientId)) notFound();
  // Rooms on for this client and a room call (a client call with a time and no link), else nothing.
  const room = roomOf(meetingId);
  if (!room || room.clientId !== clientId || roomRoleOf(room, coach) !== "coach") notFound();
  const client = getClient(clientId);
  if (!client) notFound();
  // The call as the Meetings tab reads it: its date and time where the coach is looking from.
  const m = listMeetings(clientId).find((x) => x.id === meetingId);
  if (!m) notFound();
  const zone = viewZone() || SERVER_TZ;
  const today = dateIn(new Date().toISOString(), zone);
  // The day from the start itself in the zone its times are written in (3 Dec review): the stored date is the call's own
  // zone's whenever no view zone was set, and a 01:00 Tokyo call is the evening before in Amsterdam.
  const day = dateIn(room.startIso, zone);
  const dayWord = day === today ? "Today" : day === nextDay(today) ? "Tomorrow" : `${new Date(`${day}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short" })} ${dayMonth(day)}`;
  const kind = meetingTypeOf(m.meeting_type);
  // Last time's To focus on (lib/focus.ts): the client's live list, dated by the call that set it.
  const focus = getCoachFocus(clientId);
  const focusCall = focus?.meetingId != null ? getData().meetings.find((x) => x.id === focus.meetingId) : null;
  const fullName = (client.name ?? "").trim();
  const names = callNames(room);
  return {
    clientId,
    meetingId,
    zone,
    client: { name: fullName || names.client, first: names.client, face: pic(client.avatar_path ?? null, 96) },
    coach: { first: names.coach, face: pic(getCoachAvatarPath(clientId), 96) },
    call: {
      title: (m.topic ?? "").trim(),
      kind: { label: kind.label, color: kind.color, rgb: kind.rgb, icon: kind.icon },
      dayWord,
      startTime: clockIn(room.startIso, zone),
      endTime: clockIn(room.endIso, zone),
      opensTime: clockIn(room.opensAt, zone),
      startIso: room.startIso,
      endIso: room.endIso,
      opensAt: room.opensAt,
      closesAt: room.closesAt,
      prepNotes: m.prep_notes ?? "",
    },
    room: { phase: room.phase, startedAt: room.startedAt, endedAt: room.endedAt, completed: room.completed },
    focus: focus && focus.goals.length ? { goals: focus.goals.map((g) => g.text), date: focusCall ? dayMonth(focusCall.date) : null } : null,
  };
});

export async function generateMetadata({ params, searchParams }: Params): Promise<Metadata> {
  const [{ meeting }, { client }] = await Promise.all([params, searchParams]);
  const props = await loadRoom(meeting, client);
  return { title: `Call with ${props.client.first}` };
}

export default async function CoachCallPage({ params, searchParams }: Params) {
  const [{ meeting }, { client }] = await Promise.all([params, searchParams]);
  const props = await loadRoom(meeting, client);
  return <CoachRoom {...props} />;
}
