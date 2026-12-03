# Calls in Norcoach: the build plan

What it builds: docs/boards/call-room-before-mockup.html, call-room-in-mockup.html and call-room-after-mockup.html (settled 2–3 Dec 2026). This file is the order of work and the defaults taken; the boards are the design.

## The video service

LiveKit Cloud, one project per environment, both created with **Data region: European Union (Frankfurt)** (it can't be changed later): `norcoach` for production, `norcoach-staging` for staging and localhost. Free Build plan while building, Ship ($50/month) at launch. Recording (Egress) stays off. Turn **off** auto-create of rooms in each project: our server creates the room when the first token is made (2 people at most).

Env, server only: `LIVEKIT_URL` (wss://….livekit.cloud), `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`. Without all three the feature is off everywhere.

Packages (exact): `livekit-client@2.24.1` in the browser, loaded only when a lobby opens; `livekit-server-sdk@2.20.0` on the server.

Before the first real client is in a call: LiveKit's DPA signed, and the privacy policy names calls and LiveKit as a sub-processor (media not stored).

## The switch

`callRoomsOn(clientId)` in app/lib/callRooms.ts. On only when the three LiveKit keys are set, and then for the clients in `CALL_ROOMS_CLIENTS` (ids or emails, comma-separated), for everyone with `CALL_ROOMS=all`. Never the example client, a client without a login, or the App Store review account. With it off, every call works exactly as today.

Until phase 7 a room is only for a call **without** a stored link (`roomCall(m) && !m.link`): a call booked with a Zoom or Meet link stays a link call. For a switched-on client the Meetings tab stops offering Add a link, so every new call is a room.

## Phases

Each phase is committed on preview behind the switch and goes live only when Alex says push. The phone apps only load app.norcoachapp.com, so trying a phase on a phone needs it live (switched on for test clients only).

**1a. The room and the call.** The smallest thing to try end to end.
- Meeting fields (in the row's `extra`, no migration): `room_key`, `room { coach_joined_at, client_joined_at, started_at, ended_at }`, `completed_at`.
- The room opens 15 min before the call and closes 60 min after its booked end, unless End was pressed; once both are in it never ends by itself.
- Routes: token (creates the room, max 2, short-lived token; the coach who owns the call or the client whose call it is), here (a 10 s heartbeat into an in-memory map), state, end (deletes the room for both).
- Coach: Join on the Meetings tab's next call → the room in the whole window (/clients/<id>/call/<meetingId>): the lobby (own camera, mic and camera, devices, whether the client is in, the call, prep notes, last time's To focus on, Join), then the call (the client big, own camera beside, the clock with time left, mic, camera, share screen, End asking in place).
- Client: Join on Home's Today row and `/client?call=<id>` → the lobby (own camera, mic and camera, the coach's face with the ring once they're in, Join), then the call (the coach full screen, own camera in a corner, the time since it started, mic, camera, flip, Leave asking in place; Leave never ends it for the coach). Works over the locked app.
- Nothing reloads the app during a call: a push, a link or a new build waits until it ends.
- Native: Android declares CAMERA, RECORD_AUDIO and MODIFY_AUDIO_SETTINGS (features not required); the iOS camera and mic strings add calls after today's uses. Both need a new store build.

**1b. Every way in.** The rail's call strip (and the Calendar entry's Join), the client Meetings screen's next call, the 15-min push (production only: staging sends none), presence on every row ("Alex is in"), the waiting states, both clocks, the speaker test, keep the screen awake during a call.

**2. The panel.** The Alex tab (the recap), Meeting notes at the foot, This call. This call is the coach's own changes between first Join and End (never the client's, never the weight rule), frozen at End. The hold: the notes those changes would send wait from first Join to End (or the room's close), and Complete sends one note built from This call until phase 5 replaces it with the recap.

**3. The panel's tools.** Training, Nutrition, To focus on, Timeline: the admin's own parts in a narrow frame, forms as pages of the panel, figures saving on leaving the field.

**4. The wrap-up.** End turns the panel into the wrap-up (This call with Leave out, the summary, To focus on, the next call, notes) beside the live recap preview; Complete and Later; Mark completed opens the same wrap-up; "Finlay is writing your recap" on the client until Complete; a room call's summary hidden from the client until Complete.

**5. The recap.** The push and the one bell row, the full-screen deck, Watch on Home, Latest from, the bell, Meetings and the next lobby; the words-only recap; the coach's "Recap sent | Watch".

**6. Going elsewhere mid-call.** The small player in the admin, the client's ⌄, the coach's phone Join (call and chat only).

**7. Everyone.** The client's computer link (/call/<key>, the room alone, in the calendar event), Add a link removed, rooms for every coach, the privacy policy.

## Defaults taken (Alex can overrule any)

- The Join pill on the room's paper is the coach's brand colour, as every main pill.
- iOS: no background audio mode; the call picks the camera and mic up again when the app comes back.
- The hold covers only notes from first Join to End; a booking made from the wrap-up is folded into the recap's next-call card; chat, invoices and other calls' bookings are never held.
- A room call's summary is hidden from the client until Complete; other calls stay as today.
- The computer link (phase 7) is a random room key, valid from 15 min before to the room's close; no booking email for now, the calendar event carries it.
- Old calls with a pasted link open the room once rooms are on for everyone (phase 7).
- The help guide's small player pauses and hides while the call is small.
- The coach's phone shows Join on the Calendar row and its entry sheet.
- Reaching the end of a recap is saved on the server (for Home's row on any device); the coach is never shown it.
