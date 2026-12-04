import crypto from "crypto";
import { touchPresence } from "./presence";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { allocId, claimUnownedRows, getData, persist } from "./db";
import { wipeAllChat } from "./chat/rows";
import { CHAT_PG } from "./chat/mode";
import { wipeAllNotes } from "./notes/rows";
import { NOTES_PG } from "./notes/mode";
import { wipeFoodPhotos } from "./food/rows";
import { FOOD_PG } from "./food/mode";
import { CHECKINS_PG } from "./checkins/mode";
import { wipeAllCheckIns } from "./checkins/rows";
import { SETS_PG } from "./sets/mode";
import { wipeAllSets } from "./sets/rows";
import { clearLockoutsFor } from "./loginLockout";
import { coachOwnsClient, seedCoachLibrary } from "./tenancy";
import { clerkOn, clerkUserIdFromRequest, clerkUserRow, deleteClerkUser } from "./clerk";
import { isTimezone } from "./timezones";
import { setViewZone } from "./viewZone";
import { deleteUploadFolder } from "./storage";
import { billingAccess, billingOn, requireBilling } from "./billing";

// Authentication and authorization for Norcoach.
//
// Two roles, and the distinction matters for every query in the app:
//   - "coach"  — one coach account (Finlay is one of them). Access to the CRM
//                (/admin) for their OWN clients only; see tenancy.ts. There
//                can be several coaches and none sees another's clients.
//   - "client" — one person, pinned to exactly one Client record via
//                user.client_id. They may only ever see and mutate that one
//                client's data.
//
// Deliberately dependency-free: scrypt and HMAC both come from node:crypto,
// which avoids a native module (bcrypt) that would break the "npm install
// works on any machine" property this project has kept from the start.
//
// SECURITY NOTE — the load-bearing rule of this file:
// Server Actions are public HTTP endpoints. Anyone who can reach the app can
// POST to any action with any form body they like. Guarding a *page* does not
// guard the actions that page renders. So every action must call one of the
// require* helpers below, and any action reachable by a client must take the
// client id from the returned session — NEVER from form data.

export type Role = "coach" | "client";

export type SessionUser = {
  id: number;
  email: string;
  role: Role;
  client_id: number | null;
  must_change_password: boolean;
  /** A coach who signed up and waits for the owner's approval (Clerk sign-in only). */
  pending?: boolean;
};

const COOKIE_NAME = "ironline_session";
const SESSION_DAYS = 30;

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) {
    // Failing loudly here is deliberate. A weak or missing secret means
    // session tokens can be forged, which would let anyone mint a coach
    // session — strictly worse than the app refusing to boot.
    throw new Error("AUTH_SECRET is missing or too short (need >= 32 chars)");
  }
  return s;
}

// ---- Passwords ----------------------------------------------------------

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, want] = stored.split(":");
  if (!salt || !want) return false;
  const got = crypto.scryptSync(password, salt, 64).toString("hex");
  // Constant-time compare so a timing signal can't be used to guess the hash.
  const a = Buffer.from(got, "hex");
  const b = Buffer.from(want, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---- Session token ------------------------------------------------------
//
// Stateless signed token: "<userId>.<expiryMs>.<hmac>". No session table, so
// nothing to clean up. The tradeoff is that a token can't be revoked before
// it expires — acceptable at this stage, and the reason the lifetime is 30
// days rather than a year. Changing a password rotates nothing today; if that
// matters later, add a per-user token version into the signed payload.

function sign(payload: string): string {
  return crypto.createHmac("sha256", secret()).update(payload).digest("hex");
}

function makeToken(userId: number): string {
  const expiry = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  const payload = `${userId}.${expiry}`;
  return `${payload}.${sign(payload)}`;
}

function readToken(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [idStr, expiryStr, mac] = parts;
  const payload = `${idStr}.${expiryStr}`;

  const expected = sign(payload);
  const a = Buffer.from(mac, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  if (Number(expiryStr) < Date.now()) return null;
  const id = Number(idStr);
  return Number.isFinite(id) ? id : null;
}

export async function startSession(userId: number) {
  const jar = await cookies();
  jar.set(COOKIE_NAME, makeToken(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function endSession() {
  const jar = await cookies();
  jar.delete(COOKIE_NAME);
}

// ---- Reading the current user -------------------------------------------

// cache() memoizes this for the duration of one render pass, so a page that
// calls requireClient() and then five queries doesn't re-read and re-verify
// the cookie six times.
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  // Signed in through Clerk: the same row, found by the Clerk account.
  if (clerkOn()) {
    const row = await clerkUserRow();
    return row ? { id: row.id, email: row.email, role: row.role, client_id: row.client_id, must_change_password: false, pending: !!row.pending } : null;
  }
  const jar = await cookies();
  const token = jar.get(COOKIE_NAME)?.value;
  if (!token) return null;

  const userId = readToken(token);
  if (userId == null) return null;

  // Re-read the user on every request rather than trusting the role baked
  // into the token: a role change or a deleted account then takes effect
  // immediately instead of lingering until the cookie expires.
  const user = getData().users.find((u) => u.id === userId);
  if (!user) return null;

  return {
    id: user.id,
    email: user.email,
    role: user.role,
    client_id: user.client_id,
    must_change_password: user.must_change_password,
  };
});

/**
 * The signed-in user for a route the proxy does not run on (12 Oct): with
 * Clerk on, read from the request, since Clerk's auth() needs its middleware;
 * else the session cookie, as getSessionUser reads it.
 */
export async function getRequestUser(request: Request): Promise<SessionUser | null> {
  if (!clerkOn()) return getSessionUser();
  const clerkId = await clerkUserIdFromRequest(request);
  const row = clerkId ? getData().users.find((u) => u.clerk_user_id === clerkId) : null;
  return row ? { id: row.id, email: row.email, role: row.role, client_id: row.client_id, must_change_password: false, pending: !!row.pending } : null;
}

// ---- Guards -------------------------------------------------------------

/** Coach-only. Use in /admin, /coach, and every coach-side server action. */
export async function requireCoach(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  touchPresence(user);
  // A client account at the coach door: say so, with a way to sign out,
  // rather than bouncing them to the client app (see /login/switch).
  if (user.role !== "coach") redirect("/login/switch?to=coach");
  if (user.must_change_password) redirect("/login/change-password");
  // Signed up while the owner still let coaches in by hand: let in on the way (/auth/waiting → /auth/continue, 17 Nov).
  if (user.pending) redirect("/auth/waiting");
  // What they pay Norcoach (28 Oct, Alex; billing.ts): let in but not subscribed, the subscribe screen; a week unpaid,
  // read-only: every screen still reads, and a change (a server action's own body, or a form posted without one) takes
  // them to Billing instead of saving; a redirect, so no screen breaks over it. A page drawn again after an action is a
  // render, never refused. What stays open (chat, Support, read marks, billing) uses requireCoachAccount instead.
  const access = billingAccess(user.id, isOwner(user));
  if (access.state === "subscribe") redirect("/auth/subscribe");
  if (access.state === "readonly" && !rendering() && (await isChange())) redirect("/settings?readonly=1#billing");
  // Where the coach is looking from: meetings read in that timezone (viewZone.ts).
  try {
    const zone = decodeURIComponent((await cookies()).get("ironline_tz")?.value ?? "");
    setViewZone(zone && isTimezone(zone) ? zone : null);
  } catch {}
  return user;
}

/** Drawing a page, not running an action's body: React's cache holds one object through a render and none inside an
 *  action (tried 28 Oct, Next 16), so two calls give the same object only while rendering. */
const probe = cache(() => ({}));
const rendering = () => probe() === probe();
/** A server action, or a form posted without one (Next runs those from the body too); a page being read has neither. */
async function isChange(): Promise<boolean> {
  const h = await headers();
  const type = h.get("content-type") ?? "";
  return !!h.get("next-action") || type.startsWith("multipart/form-data") || type.startsWith("application/x-www-form-urlencoded");
}

/** A coach, let in, whatever they pay: for the subscribe screen, billing, Support, the chat's read marks, which must
 *  open while nothing else does (28 Oct, Alex; requireCoach). */
export async function requireCoachAccount(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "coach") redirect("/login/switch?to=coach");
  if (user.pending) redirect("/auth/waiting");
  return user;
}

/**
 * Client-only. Returns the session with a non-null clientId — the single
 * client this user is allowed to touch. Callers must use the returned
 * clientId and ignore any client id present in form data.
 */
export async function requireClient(): Promise<SessionUser & { clientId: number }> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  touchPresence(user);
  if (user.role !== "client" || user.client_id == null) redirect("/login/switch?to=client");
  if (user.must_change_password) redirect("/login/change-password");
  return { ...user, clientId: user.client_id };
}

// ---- Owner -----------------------------------------------------------------
//
// The owner is one coach account, the one whose email is OWNER_EMAIL. It works
// like any coach (its own clients, its own library) and can also manage coach
// accounts: add, give a temporary password, remove. It sees each coach's email
// and how many clients they have, never another coach's clients.

export function ownerEmail(): string | null {
  return process.env.OWNER_EMAIL?.trim().toLowerCase() || null;
}

export function isOwner(user: { role: Role; email: string } | null | undefined): boolean {
  const owner = ownerEmail();
  return !!owner && !!user && user.role === "coach" && user.email === owner;
}

/** Owner-only. Anyone else is sent back to their admin. */
export async function requireOwner(): Promise<SessionUser> {
  const coach = await requireCoach();
  if (!isOwner(coach)) redirect("/admin");
  return coach;
}

/**
 * Creates the owner's login from OWNER_EMAIL / OWNER_PASSWORD, once, if that
 * email has no account yet. Like ensureCoachFromEnv, the password must be
 * changed at first sign-in, so the value in the environment is only ever a
 * temporary key.
 */
export function ensureOwnerFromEnv() {
  const email = ownerEmail();
  const password = process.env.OWNER_PASSWORD;
  if (!email || !password || password.length < 8) return;
  if (getData().users.some((u) => u.email === email)) return;
  createUser(email, password, "coach", null, true);
  console.log("[owner] created the owner's coach login from OWNER_EMAIL (password change required at first sign-in)");
}

/**
 * Deletes a coach account that has no clients, with its own library (exercises,
 * template packs, report templates, personal calendar blocks). A coach with
 * clients is refused: their clients' data must never be left without a coach.
 */
export function deleteCoachAccount(coachId: number): boolean {
  const data = getData();
  const coach = data.users.find((u) => u.id === coachId && u.role === "coach");
  // Their example client is no client (25 Nov; the callers erase it first, lib/exampleClient.ts).
  if (!coach || data.clients.some((c) => c.coach_id === coachId && !c.example)) return false;
  const templateIds = new Set(data.metric_template_categories.filter((t) => t.coach_id === coachId).map((t) => t.id));
  const reportIds = new Set(data.report_templates.filter((t) => t.coach_id === coachId).map((t) => t.id));
  const blockIds = new Set(data.meetings.filter((m) => m.client_id == null && m.coach_id === coachId).map((m) => m.id));
  data.metric_template_items = data.metric_template_items.filter((i) => !templateIds.has(i.template_category_id));
  data.metric_template_categories = data.metric_template_categories.filter((t) => t.coach_id !== coachId);
  data.report_template_sections = data.report_template_sections.filter((s) => !reportIds.has(s.template_id));
  data.report_templates = data.report_templates.filter((t) => t.coach_id !== coachId);
  data.exercises = data.exercises.filter((e) => e.coach_id !== coachId);
  data.meeting_notes = data.meeting_notes.filter((n) => !blockIds.has(n.meeting_id));
  data.meetings = data.meetings.filter((m) => !blockIds.has(m.id));
  // Their Support tickets, their lines and screenshots (lib/support.ts), which nothing could read or remove after this.
  if (data.support_messages) data.support_messages = data.support_messages.filter((m) => m.coach_id !== coachId);
  if (data.support_tickets) data.support_tickets = data.support_tickets.filter((t) => t.coach_id !== coachId);
  data.users = data.users.filter((u) => u.id !== coachId);
  persist();
  void deleteUploadFolder(`support/${coachId}/`).catch((error) => console.error(`[support] screenshots of coach ${coachId} not removed:`, error));
  void deleteClerkUser(coach.clerk_user_id);
  return true;
}

/**
 * Coach-only, for one client: the coach session when this client is theirs,
 * otherwise null so the caller quietly does nothing. Every coach action that
 * touches a client's data resolves the client from the row it acts on and
 * passes it here. Non-coaches are redirected, as with requireCoach.
 */
/** coachForClient for what stays open while read-only (the chat's read marks and typing; requireCoach). */
export async function coachForClientOpen(clientId: number | null | undefined): Promise<SessionUser | null> {
  const coach = await requireCoachAccount();
  return coachOwnsClient(coach.id, clientId) ? coach : null;
}

export async function coachForClient(clientId: number | null | undefined): Promise<SessionUser | null> {
  const coach = await requireCoach();
  return coachOwnsClient(coach.id, clientId) ? coach : null;
}

/**
 * Either role, but resolved to a specific client. Coaches pass the client id
 * they're acting on, which must be one of their own clients; clients get their
 * own and the requested id is ignored entirely. This is what actions shared
 * between the two sides (e.g. sending a chat message) should use.
 */
export async function requireClientAccess(requestedClientId: number): Promise<number> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  touchPresence(user);
  if (user.must_change_password) redirect("/login/change-password");
  if (user.role === "coach") {
    if (user.pending) redirect("/auth/waiting");
    if (!coachOwnsClient(user.id, requestedClientId)) redirect("/admin");
    return requestedClientId;
  }
  if (user.client_id == null) redirect("/login");
  return user.client_id;
}

/**
 * Assert the current session may act on this client. A coach may act on their
 * own clients; a client only on themselves. Returns false rather than throwing
 * so callers can quietly no-op — an action that silently does nothing gives a
 * prober less to work with than one that errors differently per case.
 */
export async function canAccessClient(clientId: number): Promise<boolean> {
  const user = await getSessionUser();
  if (!user || user.must_change_password || user.pending) return false;
  if (user.role === "coach") return coachOwnsClient(user.id, clientId);
  return user.client_id === clientId;
}

/**
 * Creates the first coach account from COACH_EMAIL / COACH_PASSWORD if the
 * store has no coach yet. This exists because a fresh deployment has no way
 * in: there is no signup, and running a one-off script against a container
 * needs shell access the deploy flow doesn't necessarily have.
 *
 * Idempotent, and does nothing once any coach exists — so rotating the env
 * vars later will NOT change an existing password (use the admin panel or
 * scripts/create-coach.ts for that). The bootstrap account is forced through
 * a password change on first login, so the value sitting in the environment
 * is never the password that ends up guarding the CRM.
 */
export function ensureCoachFromEnv() {
  const email = process.env.COACH_EMAIL?.trim().toLowerCase();
  const password = process.env.COACH_PASSWORD;
  if (!email || !password || password.length < 8) return;

  const data = getData();
  if (data.users.some((u) => u.role === "coach")) return;
  if (data.users.some((u) => u.email === email)) return;

  createUser(email, password, "coach", null, true);
}

/**
 * Lockout recovery without shell access. ensureCoachFromEnv only runs on an
 * empty store, so once the coach has changed their password the environment
 * variables are inert — and if that password is lost there is no reset email
 * to fall back on. Setting COACH_RESET_TOKEN to any value not seen before
 * makes the next login-page render set the COACH_EMAIL account's password to
 * COACH_PASSWORD (creating the coach account if that email has none), with a
 * forced password change on sign-in so the environment value is only ever a
 * temporary key. The token is recorded in the store so a variable left in
 * place doesn't keep re-resetting the account on every boot.
 */
export function resetCoachFromEnv() {
  const token = process.env.COACH_RESET_TOKEN?.trim();
  if (!token) return;
  // Diagnostics go to the deploy log so a lockout can be debugged from the
  // Railway dashboard. Never the values themselves — lengths and outcomes only.
  const log = (msg: string) => console.log(`[coach-reset ${token}] ${msg}`);

  const email = process.env.COACH_EMAIL?.trim().toLowerCase();
  const password = process.env.COACH_PASSWORD;
  if (!email) return log("skipped: COACH_EMAIL is empty");
  if (!password || password.length < 8) {
    return log(`skipped: COACH_PASSWORD is ${password?.length ?? 0} chars (needs 8+)`);
  }

  const data = getData();
  if (data.coach_reset_applied === token) return; // already done; stay quiet

  const existing = data.users.find((u) => u.email === email);
  if (existing && existing.role !== "coach") return log("skipped: that email belongs to a client login");
  // No forced change: the whole point of this reset is that the value in
  // Railway IS the password afterwards, and stays so until the coach changes
  // it on purpose. Forcing a new one at sign-in made the variable stale
  // within a minute and the coach locked out again a day later.
  if (existing) {
    setPassword(existing.id, password, false);
    log("applied: reset the existing coach's password to COACH_PASSWORD (no forced change)");
  } else {
    createUser(email, password, "coach", null, false);
    log(`applied: created a new coach login (store had ${data.users.filter((u) => u.role === "coach").length - 1} other coach account(s))`);
  }
  data.coach_reset_applied = token;
  persist();
}

/**
 * Blank canvas without shell access. Setting WORKSPACE_RESET_TOKEN to a value
 * not seen before makes the next login-page render delete every client and
 * everything that hangs off a client: programmes, logs, check-ins, photos,
 * invoices, meetings, notes, reports, notifications, client logins. What
 * survives is coach-level setup: coach accounts, the exercise library, the
 * metric template packs and report templates. The token is recorded so a
 * variable left in place never fires twice. Deliberately not exposed in the
 * admin UI: a one-click "delete everything" is not something a coach should
 * be able to hit by accident.
 */
export function resetWorkspaceFromEnv(): Promise<void> {
  // One at a time: a second sign-in page drawn while the first wipe runs waits for it.
  const g = globalThis as unknown as { __norcoachWorkspaceReset?: Promise<void> | null };
  if (g.__norcoachWorkspaceReset) return g.__norcoachWorkspaceReset;
  const run = resetWorkspaceOnce().finally(() => {
    g.__norcoachWorkspaceReset = null;
  });
  g.__norcoachWorkspaceReset = run;
  return run;
}

async function resetWorkspaceOnce(): Promise<void> {
  const token = process.env.WORKSPACE_RESET_TOKEN?.trim();
  if (!token) return;
  const data = getData();
  if (data.workspace_reset_applied === token) return;
  // With CHAT_STORE=pg the chat goes first, in Postgres: a DELETE that fails stops the reset here, before anything is
  // cleared or the token saved, so the next sign-in page tries it again (Step 5's cut-over).
  if (CHAT_PG) await wipeAllChat("w.wipe");
  // The notifications the same with NOTES_STORE=pg (quest 7).
  if (NOTES_PG) await wipeAllNotes("w.wipe");
  // The day photos the same with FOOD_STORE=pg (quest 8 part 1).
  if (FOOD_PG) await wipeFoodPhotos();
  // Every check-in figure the same with CHECKINS_STORE=pg (quest 9; the notes stay, as the reset always left them).
  if (CHECKINS_PG) await wipeAllCheckIns();
  // Every logged set the same with SETS_STORE=pg (quest 10).
  if (SETS_PG) await wipeAllSets();

  const before = data.clients.length;
  data.users = data.users.filter((u) => u.role === "coach");
  data.clients = [];
  data.program_days = [];
  data.workout_assignments = [];
  // Memory mode: the store's list emptied here, at once (the body runs before the call returns).
  if (!SETS_PG) void wipeAllSets();
  data.invoices = [];
  data.nutrition_plans = [];
  data.measurement_fields = [];
  data.measurement_values = [];
  data.skinfold_entries = [];
  data.metric_definitions = [];
  // Through the check-ins' door (quest 9): memory at once, synchronously, as before.
  if (!CHECKINS_PG) void wipeAllCheckIns();
  data.photo_slots = [];
  data.photo_uploads = [];
  data.photo_settings = [];
  data.photo_period_notes = [];
  // Through the food diary's door (quest 8 part 1): memory at once, synchronously, as before (the day photos alone, as
  // always; the rest of the food diary is left as it was).
  if (!FOOD_PG) void wipeFoodPhotos();
  data.client_profiles = [];
  data.client_goals = [];
  data.meetings = [];
  data.meeting_notes = [];
  data.training_columns = [];
  data.assignment_custom_values = [];
  // Through the chat's door: memory at once (this stays synchronous for the sign-in page that calls it); after the
  // cut-over a DELETE, which app/login/page.tsx will then await (docs/database-plan.md, Step 5).
  if (!CHAT_PG) void wipeAllChat("w.wipe").catch(() => {});
  // Through the notes' door (quest 7): memory at once, synchronously, as before.
  if (!NOTES_PG) void wipeAllNotes("w.wipe");
  data.client_reports = [];
  data.training_programs = [];
  data.client_preferences = [];
  data.client_gyms = [];
  data.workspace_reset_applied = token;
  persist();
  // With CHAT_STORE=pg once more, now no client is left in memory: a send already past its checks when the first DELETE
  // ran commits after it. Safe to repeat; a failure leaves at most such rows, which the boot's orphan report names.
  if (CHAT_PG) await wipeAllChat("w.wipe").catch((error) => console.error("[workspace-reset] the second chat sweep failed:", error instanceof Error ? error.message : error));
  if (NOTES_PG) await wipeAllNotes("w.wipe").catch((error) => console.error("[workspace-reset] the second notes sweep failed:", error instanceof Error ? error.message : error));
  // The logged sets the same (quest 10): a set write past its client check when the wipe ran commits after it; every
  // write queued now finds no client and writes nothing.
  if (SETS_PG) await wipeAllSets().catch((error) => console.error("[workspace-reset] the second sets sweep failed:", error instanceof Error ? error.message : error));
  console.log(`[workspace-reset ${token}] applied: removed ${before} client(s) and their data; kept coach logins, exercises, templates`);
}

// ---- User records -------------------------------------------------------

export function findUserByEmail(email: string) {
  const target = email.trim().toLowerCase();
  return getData().users.find((u) => u.email === target) ?? null;
}

export function getUserForClient(clientId: number) {
  return getData().users.find((u) => u.role === "client" && u.client_id === clientId) ?? null;
}

export function createUser(
  email: string,
  password: string,
  role: Role,
  clientId: number | null,
  mustChangePassword: boolean
) {
  const data = getData();
  const normalized = email.trim().toLowerCase();
  if (data.users.some((u) => u.email === normalized)) {
    throw new Error("That email already has an account");
  }
  const user = {
    id: allocId("users"),
    email: normalized,
    password_hash: hashPassword(password),
    role,
    client_id: clientId,
    must_change_password: mustChangePassword,
    created_at: new Date().toISOString(),
  };
  data.users.push(user);
  persist();
  if (role === "coach") {
    // The first coach on a fresh store takes the seeded clients and library;
    // any coach starts with their own copy of the presets.
    if (claimUnownedRows() > 0) persist();
    seedCoachLibrary(user.id);
  }
  // A new account starts clean: no sign-in lock recorded on this email before it existed carries over.
  clearLoginLockouts(normalized);
  return user;
}

/**
 * An account with no password, for sign-in through Clerk: an invited client,
 * or a coach who signed up and waits for approval (pending). The hash is left
 * empty, which verifyPassword never accepts, so the old sign-in can't open it.
 */
export function createPasswordlessUser(email: string, role: Role, clientId: number | null, pending?: { name: string; business: string | null }) {
  const data = getData();
  const normalized = email.trim().toLowerCase();
  if (data.users.some((u) => u.email === normalized)) throw new Error("That email already has an account");
  const user = {
    id: allocId("users"),
    email: normalized,
    password_hash: "",
    role,
    client_id: clientId,
    must_change_password: false,
    created_at: new Date().toISOString(),
    ...(pending ? { pending: { ...pending, at: new Date().toISOString() } } : {}),
  };
  data.users.push(user);
  persist();
  // A coach gets their library when the owner lets them in (approveCoach).
  // A new account starts clean: no sign-in lock recorded on this email before it existed carries over.
  clearLoginLockouts(normalized);
  return user;
}

/** The owner lets a signed-up coach in: their own copy of the presets, and no longer pending. */
export function approveCoach(coachId: number): boolean {
  const user = getData().users.find((u) => u.id === coachId && u.role === "coach" && u.pending);
  if (!user) return false;
  delete user.pending;
  // Their first sign-in opens the welcome steps (/welcome) before anything else.
  user.onboarding = true;
  persist();
  seedCoachLibrary(user.id);
  // They pay Norcoach from here (28 Oct, Alex; billing.ts): the subscribe screen comes first, the trial with it. Not
  // while subscriptions are off: a coach let in then counts as one from before, free until the owner asks.
  if (billingOn()) requireBilling(user.id, true);
  return true;
}

/** Changes the address a user signs in with; the new one must be free. */
export function setUserEmail(userId: number, email: string) {
  const data = getData();
  const user = data.users.find((u) => u.id === userId);
  if (!user) throw new Error("No such user");
  const normalized = email.trim().toLowerCase();
  if (normalized === user.email) return;
  if (data.users.some((u) => u.email === normalized)) throw new Error("That email already has an account");
  user.email = normalized;
  persist();
}

export function setPassword(userId: number, password: string, mustChange: boolean) {
  const data = getData();
  const user = data.users.find((u) => u.id === userId);
  if (!user) throw new Error("No such user");
  user.password_hash = hashPassword(password);
  user.must_change_password = mustChange;
  persist();
  // A reset is how a coach or the owner unlocks someone straight away.
  clearLoginLockouts(user.email);
}

/**
 * Ends every sign-in lock on this email: its password was reset, or someone
 * signed in with it. The recorded locks are marked as ended too, so the Feed
 * stops showing them as still locked.
 */
export function clearLoginLockouts(email: string) {
  clearLockoutsFor(email);
  const account = email.trim().toLowerCase();
  let changed = false;
  for (const e of getData().login_lock_events ?? []) {
    if (e.email === account && !e.cleared) {
      e.cleared = true;
      changed = true;
    }
  }
  if (changed) persist();
}

export function deleteUserForClient(clientId: number) {
  const data = getData();
  data.users = data.users.filter((u) => !(u.role === "client" && u.client_id === clientId));
  persist();
}
