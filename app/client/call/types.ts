// The client's calls with a room (3 Dec, Alex: docs/calls-plan.md, phase 1a), as the page hands them to the call layer
// (page.tsx clientCallRooms → AppShell → CallLayer). Types alone, so the server page and the browser read one shape.

/** A call the client can join from the app: a room call (lib/callRooms.ts roomCall) of theirs, its room not over. */
export type ClientCallView = {
  id: number;
  /** The call's topic, else `Check-in call`, as Home and Meetings name it. */
  title: string;
  /** The booked start and end, UTC moments; the phone shows them in its own time. */
  startIso: string;
  endIso: string;
};

/** Rooms on for this client, in their own app: the coach's first name and the calls whose room opens within a day or is
 *  open now. Null (never this) with rooms off, for a coach looking at the app, or in the coach's phone preview. */
export type ClientCallRooms = {
  coachFirst: string;
  calls: ClientCallView[];
};
