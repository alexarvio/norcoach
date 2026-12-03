import "server-only";
import { AccessToken, RoomServiceClient, TrackSource } from "livekit-server-sdk";
import type { CallRole } from "./callTypes";

// LiveKit Cloud, the server's half (3 Dec, Alex: docs/calls-plan.md, "The video service"): the keys, a room made the
// first time someone asks for a token (the projects have auto-create off, so a token left over after End can never bring
// a room back), the token itself, and End taking the room away for both. Server only: the secret never leaves here.
// Without all three keys nothing here is ever called (lib/callRooms.ts, livekitReady).

const env = () => ({
  url: (process.env.LIVEKIT_URL ?? "").trim(),
  key: (process.env.LIVEKIT_API_KEY ?? "").trim(),
  secret: (process.env.LIVEKIT_API_SECRET ?? "").trim(),
});

/** All three keys are set. */
export function livekitKeysSet(): boolean {
  const e = env();
  return !!(e.url && e.key && e.secret);
}

/** Where the browser connects: LIVEKIT_URL as set (wss://….livekit.cloud). */
export function livekitWsUrl(): string {
  return env().url;
}

/** The room service speaks https: the same host as LIVEKIT_URL. */
function service(): RoomServiceClient {
  const e = env();
  const http = e.url.replace(/^wss:/i, "https:").replace(/^ws:/i, "http:");
  return new RoomServiceClient(http, e.key, e.secret);
}

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The room, made if it isn't there yet: two people at most, kept 15 minutes for the first to come. LiveKit answers a
 *  room that exists with that room; an "already exists" is taken as the room too. Throws when LiveKit can't be reached. */
export async function ensureLiveKitRoom(name: string): Promise<void> {
  try {
    await service().createRoom({ name, maxParticipants: 2, emptyTimeout: 900 });
  } catch (e) {
    if (/already exists/i.test(said(e))) return;
    throw e;
  }
}

/** End (the coach's): the room goes, and both are put out of it at once. A room already gone is fine. */
export async function deleteLiveKitRoom(name: string): Promise<void> {
  try {
    await service().deleteRoom(name);
  } catch (e) {
    if (/not ?found|does not exist|no such room/i.test(said(e))) return;
    throw e;
  }
}

/** A token for one room, good for 30 minutes to join (LiveKit refreshes it for whoever is connected). The client may
 *  send their camera and microphone alone; the coach their screen too. Nothing goes over data messages. */
export async function callToken(o: { room: string; identity: string; name: string; role: CallRole }): Promise<string> {
  const e = env();
  const at = new AccessToken(e.key, e.secret, {
    identity: o.identity,
    name: o.name,
    metadata: JSON.stringify({ role: o.role }),
    ttl: "30m",
  });
  const sources = [TrackSource.CAMERA, TrackSource.MICROPHONE];
  if (o.role === "coach") sources.push(TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO);
  at.addGrant({
    room: o.room,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: false,
    canPublishSources: sources,
  });
  return at.toJwt();
}
