import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { STAFF_COOKIE, STAFF_COOKIE_DEV } from "./staffHost";

// The staff admin's own sign-in (3 Dec, Alex: "separate them"; docs/boards/staff-signin-mockup.html, B): Sign in with
// Google, Norcoach's Google Workspace (norcoachapp.com) alone, never the coaches' Clerk. Once Google has said who it is
// (app/lib/staffGoogle.ts), the staff host keeps it in its own cookie: signed with a server secret, httpOnly, Secure,
// SameSite=Lax, and host-only (no Domain), so admin.norcoachapp.com alone ever gets it back. Who may stay is still the
// staff list's, read on every request (requireStaff, app/lib/staff.ts): taken off it, the cookie is worth nothing.
//
// On Railway: STAFF_GOOGLE_CLIENT_ID and STAFF_GOOGLE_CLIENT_SECRET (the Google Cloud OAuth client, Alex's), and
// optionally STAFF_SESSION_SECRET (else a key made from the client secret, so changing the secret signs everyone out).

/** The Workspace domain the staff sign in with. */
export const STAFF_DOMAIN = (process.env.STAFF_GOOGLE_DOMAIN?.trim().toLowerCase() || "norcoachapp.com").replace(/^@/, "");

/** The Google OAuth client, or null while it isn't on the server (the sign-in then says so). */
export function staffGoogleClient(): { id: string; secret: string } | null {
  const id = process.env.STAFF_GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.STAFF_GOOGLE_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

function key(): Buffer | null {
  const own = process.env.STAFF_SESSION_SECRET?.trim();
  if (own && own.length >= 32) return Buffer.from(own, "utf8");
  const client = staffGoogleClient();
  return client ? createHmac("sha256", client.secret).update("norcoach staff session v1").digest() : null;
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** `payload.signature`, the payload base64url JSON. Null with no key. */
export function sealStaff(value: object, purpose: string): string | null {
  const k = key();
  if (!k) return null;
  const body = b64(JSON.stringify(value));
  const mac = createHmac("sha256", k).update(`${purpose}.${body}`).digest();
  return `${body}.${b64(mac)}`;
}

/** The value a sealed string holds, when its signature is ours for this purpose; else null. */
export function openStaff<T>(sealed: string | null | undefined, purpose: string): T | null {
  const k = key();
  if (!k || !sealed || sealed.length > 4096) return null;
  const dot = sealed.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = sealed.slice(0, dot);
  const given = Buffer.from(sealed.slice(dot + 1), "base64url");
  const want = createHmac("sha256", k).update(`${purpose}.${body}`).digest();
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

// ---- The session ---------------------------------------------------------------------------------------------------

/** Who Google said signed in: their email, their name, and the Workspace domain Google vouched for (`hd`), if any. */
export type StaffSession = { email: string; name: string | null; hd: string | null; iat: number; exp: number };

export const STAFF_SESSION_DAYS = 7;
const SESSION_PURPOSE = "staff-session";
/** On https the `__Host-` name (the browser then refuses it unless Secure, Path=/ and host-only); on a laptop's http, plain. */
export { STAFF_COOKIE, STAFF_COOKIE_DEV };
export const STAFF_OAUTH_COOKIE = "nc_staff_oauth";

export function staffCookieName(secure: boolean): string {
  return secure ? STAFF_COOKIE : STAFF_COOKIE_DEV;
}

export function sealStaffSession(s: Pick<StaffSession, "email" | "name" | "hd">): string | null {
  const now = Math.floor(Date.now() / 1000);
  return sealStaff({ email: s.email, name: s.name, hd: s.hd, iat: now, exp: now + STAFF_SESSION_DAYS * 86400 }, SESSION_PURPOSE);
}

/** The session a cookie value holds, while signed by us and not run out. */
export function openStaffSession(value: string | null | undefined): StaffSession | null {
  const s = openStaff<StaffSession>(value, SESSION_PURPOSE);
  if (!s || typeof s.email !== "string" || typeof s.exp !== "number") return null;
  if (s.exp * 1000 <= Date.now()) return null;
  return { email: s.email.trim().toLowerCase(), name: typeof s.name === "string" ? s.name : null, hd: typeof s.hd === "string" ? s.hd.toLowerCase() : null, iat: s.iat, exp: s.exp };
}

/** Whether Google vouched for this person as one of the Workspace's own: `hd` the domain and the email on it. */
export function inStaffDomain(s: StaffSession | null): boolean {
  return !!s && s.hd === STAFF_DOMAIN && s.email.endsWith(`@${STAFF_DOMAIN}`);
}

/** The session on a request's own Cookie header (a route outside the pages, the uploads), either cookie name. */
export function staffSessionFromCookieHeader(header: string | null): StaffSession | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim();
    if (name !== STAFF_COOKIE && name !== STAFF_COOKIE_DEV) continue;
    const s = openStaffSession(decodeURIComponent(part.slice(eq + 1).trim()));
    if (s) return s;
  }
  return null;
}

/** The staff host's own address as the browser reached it (`https://admin.norcoachapp.com`, `http://admin.localhost:3000`),
 *  for Google's redirect URI and our redirects; and whether it is https, so the cookie is Secure. */
export function staffOrigin(headers: { get(name: string): string | null }): { origin: string; secure: boolean } {
  const host = (headers.get("host") ?? "").trim().toLowerCase();
  const proto = (headers.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
  const secure = proto ? proto === "https" : !/^(localhost|[^:]+\.localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return { origin: `${secure ? "https" : "http"}://${host}`, secure };
}
