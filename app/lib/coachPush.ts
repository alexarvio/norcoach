import { getData } from "./db";
import { sendPushInBackground } from "./push";
import { coachIdOfClient } from "./tenancy";
import { clientCap } from "./billing";
// The kind's name, as the chat lists say it (one source, app/components/ChatLastLine.tsx).
import { MEDIA_NAME, type ChatMediaKind } from "../components/ChatLastLine";

// The coach's phone buzzes (21 Oct): for what a client writes in the chat
// and for a photo or video of an exercise, each opening its place on /coach.
// Sent to every device the coach turned notifications on for (lib/push.ts);
// a quiet no-op while push is off on the server.
//
// Not for a chat the coach is reading on the phone right now: its open thread
// asks the server for itself every 15 s while it shows (coachThreadAction),
// and that ask is noted here. Kept in memory, as the app runs as one server
// process; a restart only means one push too many.

const READING_MS = 25_000;
const reading = new Map<string, number>();
const key = (coachId: number, clientId: number) => `${coachId}:${clientId}`;

/** The coach's phone has this client's chat open and showing. */
export function noteCoachReading(coachId: number, clientId: number) {
  reading.set(key(coachId, clientId), Date.now());
}

const readingNow = (coachId: number, clientId: number) => Date.now() - (reading.get(key(coachId, clientId)) ?? 0) < READING_MS;

/** What the coach asked for in Settings, Notifications (27 Oct): the kind on (unless switched off), and not in quiet
 *  hours, read in the coach's own time zone (else the server's). */
function coachWants(coachId: number, kind: "chat" | "video" | "news"): boolean {
  const settings = getData().users.find((u) => u.id === coachId && u.role === "coach")?.coach_settings;
  const n = settings?.notify;
  // "news" (an event added, a call asked for) has no switch of its own: only the quiet hours hold it.
  if (kind !== "news" && n?.[kind] === false) return false;
  if (!n?.quiet) return true;
  const from = n.quietFrom ?? "22:00";
  const to = n.quietTo ?? "07:00";
  let now: string;
  try {
    now = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: settings?.timezone || undefined }).format(new Date());
  } catch {
    now = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  }
  // A window over midnight (22:00 to 07:00) holds from its start to midnight and from midnight to its end.
  const quiet = from <= to ? now >= from && now < to : now >= from || now < to;
  return !quiet;
}


/** The coach's quiet hours, for the client's chat to say so while they hold (27 Oct, Alex): null when off. */
export function coachQuietHours(clientId: number): { from: string; to: string; tz: string | null } | null {
  const coachId = coachIdOfClient(clientId);
  const settings = getData().users.find((u) => u.id === coachId && u.role === "coach")?.coach_settings;
  const n = settings?.notify;
  if (!n?.quiet) return null;
  return { from: n.quietFrom ?? "22:00", to: n.quietTo ?? "07:00", tz: settings?.timezone || null };
}

/** A client wrote in the chat: their name, the first line (or what they sent), and a tap opens the chat. */
export function pushCoachMessage(clientId: number, message: { text: string; media?: ChatMediaKind | null }) {
  const coachId = coachIdOfClient(clientId);
  if (coachId == null || readingNow(coachId, clientId) || !coachWants(coachId, "chat")) return;
  const name = getData().clients.find((c) => c.id === clientId)?.name?.trim() || "A client";
  const line = message.text.trim().split("\n")[0].slice(0, 160);
  const body = line || (message.media ? MEDIA_NAME[message.media] : "");
  if (!body) return;
  // One notification a chat on the lock screen, the newest words in it.
  sendPushInBackground(coachId, { title: name, body, url: `/coach?c=${clientId}`, tag: `chat:${clientId}` });
}

/** Something the client did that the coach should know of, not owe (27 Oct, Alex: "adding an event is more like a
    notification"): an event added, a call asked for. A push to the coach's phone, held in quiet hours; the Activity
    lists it too. */
export function pushCoachNews(clientId: number, news: { title: string; body: string; url: string; tag: string }) {
  const coachId = coachIdOfClient(clientId);
  if (coachId == null || !coachWants(coachId, "news")) return;
  sendPushInBackground(coachId, news);
}

/** Someone asked to join the coach with their code (18 Nov, Alex; lib/joinRequests.ts): their name over "Wants to join
 *  you", a tap opening the Feed, where Needs you holds Accept and Decline (the phone app opens on its own screens). Held
 *  in quiet hours, as news is. */
export function pushCoachJoin(coachId: number, requestId: number, name: string) {
  if (!coachWants(coachId, "news")) return;
  // At the plan's cap (5 Dec, Alex): the push says it, so they know an upgrade comes before Accept.
  const cap = clientCap(coachId);
  const body = cap?.full ? `Wants to join you. Your ${cap.plan} plan is full.` : "Wants to join you";
  sendPushInBackground(coachId, { title: name, body, url: "/feed", tag: `join:${requestId}` });
}

/** A client's photo or video of an exercise came in: "Video of Squat", and a tap opens it to review. */
export function pushCoachVideo(requestId: number) {
  const data = getData();
  const v = (data.video_requests ?? []).find((x) => x.id === requestId);
  if (!v) return;
  const coachId = coachIdOfClient(v.client_id);
  if (coachId == null || !coachWants(coachId, "video")) return;
  const name = data.clients.find((c) => c.id === v.client_id)?.name?.trim() || "A client";
  const a = data.workout_assignments.find((w) => w.id === v.assignment_id);
  const exercise = a ? data.exercises.find((e) => e.id === a.exercise_id)?.name : null;
  const what = `${v.media === "photo" ? "Photo" : "Video"} of ${exercise ? (v.about === "swap" ? `a swap for ${exercise}` : exercise) : "an exercise"}`;
  sendPushInBackground(coachId, { title: name, body: what, url: `/coach?v=${requestId}`, tag: `video:${requestId}` });
}
