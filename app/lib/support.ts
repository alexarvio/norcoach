import fs from "fs";
import path from "path";
import { randomBytes } from "crypto";
import { allocId, DATA_DIR, getData, persist, type SupportMessage, type SupportTicket } from "./db";
import { type SessionUser } from "./auth";
import { getCoachProfileView } from "./queries";
import { dayMonth, logDate } from "./dayMonth";
import { isNorcode, norcode } from "./norcode";
import { isTicketKind, isTicketWhere, TICKET_TITLE_MAX, type CoachSupportData, type SupportLine, type TicketKind, type TicketRow } from "./supportTickets";

// Support (23 Oct, Alex: "where the coaches can go in and talk to someone from the company or report an issue"), in
// tickets since 4 Dec (Alex: docs/boards/staff-support-coach-mockup.html, "each request should open up a chat"). A coach
// opens a ticket from Settings' Support or Help's Message us: what kind (Something's broken, A question, Feedback), where
// in Norcoach, a title and the first message, a screenshot if they like; each ticket is its own chat. Staff answer on the
// staff admin (Support for the first two kinds, Feedback for the third) and complete it, which closes its chat; the coach
// writing again opens a new one. A coach only ever sees their own tickets. Tickets live in `support_tickets`, their lines
// in `support_messages` (db.ts, both kept in kv on Postgres); a screenshot under uploads/support/<coachId>/ and, with the
// bucket on, in the bucket (putUpload), served by /api/support/<id> to that coach and staff alone.

export type { CoachSupportData, SupportLine, TicketRow } from "./supportTickets";

/** A screenshot's ceiling, a chat photo's (20 MB). */
export const SUPPORT_IMAGE_BYTES = 20 * 1024 * 1024;
// No HEIC: most browsers can't draw it and it gets no small copy (storage.ts); an iPhone hands over a JPEG instead.
export const SUPPORT_IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
/** A type a screenshot may be: an own key only, never one off the prototype ("__proto__", "constructor"). */
export const isSupportImageType = (type: string) => Object.hasOwn(SUPPORT_IMAGE_TYPES, type);
const MAX_TEXT = 4000;

const lines = (): SupportMessage[] => {
  const data = getData();
  if (!data.support_messages) data.support_messages = [];
  return data.support_messages;
};
const tickets = (): SupportTicket[] => {
  const data = getData();
  if (!data.support_tickets) data.support_tickets = [];
  return data.support_tickets;
};

const firstLine = (s: string) => (s.trim().split(/\r?\n/)[0] ?? "").trim();
/** A problem's screen from before tickets, as the coach typed it ("Training", "invoices"), read as one of the wheres. */
const WHERE_WORDS: [RegExp, string][] = [
  [/sign|log ?in|password|account/, "signin"],
  [/phase|plan/, "phases"],
  [/train|workout|exercise|session|library/, "training"],
  [/nutrition|food|meal|macro|supplement/, "nutrition"],
  [/check|lifestyle|metric|shape/, "checkins"],
  [/call|meeting|calendar/, "calls"],
  [/pay|invoice|billing|stripe/, "payments"],
  [/client|feed|home|chat/, "clients"],
  [/app|phone|iphone|android/, "app"],
];
const whereFromText = (list: SupportMessage[]) => {
  const said = list.map((m) => m.where ?? "").join(" ").toLowerCase();
  return WHERE_WORDS.find(([re]) => re.test(said))?.[1] ?? "other";
};
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/**
 * The threads from before tickets, one each (4 Dec): every coach's lines with no ticket become one ticket, titled by their
 * first line, a problem in it making it Broken, active while a problem in it is open or a line of theirs unread, else
 * completed. Runs before every read and write; with nothing left over it changes nothing.
 */
function ticketsFromThreads(): void {
  const loose = lines().filter((m) => m.ticket_id == null);
  if (loose.length === 0) return;
  const byCoach = new Map<number, SupportMessage[]>();
  for (const m of loose) byCoach.set(m.coach_id, [...(byCoach.get(m.coach_id) ?? []), m]);
  for (const [coachId, list] of byCoach) {
    list.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
    const first = list[0];
    const fromCoach = list.find((m) => m.from === "coach") ?? first;
    const open = list.some((m) => (m.kind === "problem" && !m.done) || (m.from === "coach" && !m.seen_by_owner));
    const last = list[list.length - 1];
    const t: SupportTicket = {
      id: allocId("support_tickets"),
      coach_id: coachId,
      kind: list.some((m) => m.kind === "problem") ? "broken" : "question",
      where: whereFromText(list),
      title: clip(firstLine(fromCoach.text) || "Support", TICKET_TITLE_MAX),
      status: open ? "active" : "completed",
      opened_by: first.from === "coach" ? "coach" : "staff",
      created_at: first.created_at,
      completed_at: open ? null : last.created_at,
      completed_by: null,
    };
    tickets().push(t);
    for (const m of list) m.ticket_id = t.id;
  }
  persist();
}

/** A coach account that can hold tickets: a coach, let in. The owner's too since 4 Dec (Alex: "make this in finlays
 *  account too I need to be able to see how it looks and works"). */
export function isSupportCoach(coachId: number): boolean {
  const u = getData().users.find((x) => x.id === coachId && x.role === "coach");
  return !!u && !u.pending;
}

// ---- Reading -------------------------------------------------------------------------------------------------------

const clock = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

function dayHeading(d: Date, now: Date): string {
  if (d.toDateString() === now.toDateString()) return "Today";
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return logDate(d);
}

const byTime = (a: SupportMessage, b: SupportMessage) => a.created_at.localeCompare(b.created_at) || a.id - b.id;

/** A coach's every line, oldest first, whatever the ticket (the phone's "asked to delete" check reads it). */
export function listSupportThread(coachId: number): SupportMessage[] {
  ticketsFromThreads();
  return lines()
    .filter((m) => m.coach_id === coachId)
    .sort(byTime);
}

/** A ticket by id. */
export function getTicket(id: number): SupportTicket | null {
  ticketsFromThreads();
  return tickets().find((t) => t.id === id) ?? null;
}

/** A coach's Norcode, only one made for them (as staffCoaches.readNorcode); never makes one. */
const coachNorcode = (coachId: number) => {
  const s = getData().users.find((u) => u.id === coachId)?.coach_settings;
  return s?.join_code && s.join_code_made && isNorcode(s.join_code) ? norcode(s.join_code) : null;
};
const coachName = (coachId: number) => getCoachProfileView(coachId)?.displayName?.trim() || getData().users.find((u) => u.id === coachId)?.email || "Coach";

function rowOf(t: SupportTicket, ls: SupportMessage[], viewer: "coach" | "owner", now: Date): TicketRow {
  const last = ls[ls.length - 1];
  const at = new Date(last?.created_at ?? t.created_at);
  const profile = getCoachProfileView(t.coach_id);
  return {
    id: t.id,
    coachId: t.coach_id,
    coachName: coachName(t.coach_id),
    coachPhoto: profile?.avatarPath ?? null,
    coachNorcode: coachNorcode(t.coach_id),
    kind: isTicketKind(t.kind) ? t.kind : "question",
    where: t.where,
    title: t.title,
    status: t.status,
    openedBy: t.opened_by,
    createdAt: t.created_at,
    date: logDate(new Date(t.created_at)),
    when: at.toDateString() === now.toDateString() ? clock(at) : dayMonth(at),
    at: last?.created_at ?? t.created_at,
    last: last?.text ?? "",
    lastFrom: last?.from ?? "coach",
    unread: ls.filter((m) => m.from !== viewer && !(viewer === "owner" ? m.seen_by_owner : m.seen_by_coach)).length,
    completedBy: t.completed_by ?? null,
    completedAt: t.completed_at ?? null,
  };
}

/** Tickets as rows, the newest line first. `kind`: "support" (Broken and Question) or "feedback"; `coachId` one coach's. */
export function listTickets(viewer: "coach" | "owner", filter: { kind?: "support" | "feedback"; coachId?: number } = {}): TicketRow[] {
  ticketsFromThreads();
  const byTicket = new Map<number, SupportMessage[]>();
  for (const m of lines()) if (m.ticket_id != null) byTicket.set(m.ticket_id, [...(byTicket.get(m.ticket_id) ?? []), m]);
  const now = new Date();
  return tickets()
    .filter((t) => (filter.coachId == null || t.coach_id === filter.coachId) && (viewer === "coach" || isSupportCoach(t.coach_id)))
    .filter((t) => !filter.kind || (filter.kind === "feedback") === (t.kind === "feedback"))
    .map((t) => rowOf(t, (byTicket.get(t.id) ?? []).sort(byTime), viewer, now))
    .sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id);
}

/** A ticket's chat as one side sees it, oldest first. */
export function ticketLines(ticketId: number, viewer: "coach" | "owner"): SupportLine[] {
  ticketsFromThreads();
  const now = new Date();
  return lines()
    .filter((m) => m.ticket_id === ticketId)
    .sort(byTime)
    .map((m) => lineOf(m, viewer, now));
}

function lineOf(m: SupportMessage, viewer: "coach" | "owner", now: Date): SupportLine {
  const at = new Date(m.created_at);
  return {
    id: m.id,
    ticketId: m.ticket_id ?? 0,
    mine: m.from === viewer,
    text: m.text,
    image: m.image_path ? `/api/support/${m.id}` : null,
    day: dayHeading(at, now),
    time: clock(at),
    unread: m.from !== viewer && !(viewer === "owner" ? m.seen_by_owner : m.seen_by_coach),
    by: viewer === "owner" && m.from === "owner" ? (m.by ?? null) : null,
  };
}

/** A coach's side of Support: their tickets and every line of them. */
export function coachSupportView(coachId: number): CoachSupportData {
  ticketsFromThreads();
  const now = new Date();
  return {
    tickets: listTickets("coach", { coachId }),
    lines: lines()
      .filter((m) => m.coach_id === coachId && m.ticket_id != null)
      .sort(byTime)
      .map((m) => lineOf(m, "coach", now)),
  };
}

/** Settings' Support part, for the signed-in coach. */
export function loadSupportSection(coach: SessionUser): CoachSupportData {
  return coachSupportView(coach.id);
}

/** Norcoach's lines a coach hasn't seen, every ticket together (the rail's Support dot, Help's). */
export function supportUnreadForCoach(coachId: number): number {
  return lines().filter((m) => m.coach_id === coachId && m.from === "owner" && !m.seen_by_coach).length;
}

/** The staff rail's Support count: active tickets, feedback among them since 4 Dec (Alex: "feedback can go away… since
 *  we have it as a support category"), with a coach's line nobody on staff has read. */
export function staffSupportCount(): number {
  ticketsFromThreads();
  const waiting = new Set(lines().filter((m) => m.from === "coach" && !m.seen_by_owner && m.ticket_id != null).map((m) => m.ticket_id));
  return tickets().filter((t) => t.status === "active" && waiting.has(t.id) && isSupportCoach(t.coach_id)).length;
}

// ---- Writing -------------------------------------------------------------------------------------------------------

function addLine(t: SupportTicket, from: "coach" | "owner", text: string, opts: { imagePath?: string | null; by?: string | null } = {}): SupportMessage {
  const m: SupportMessage = {
    id: allocId("support_messages"),
    coach_id: t.coach_id,
    ticket_id: t.id,
    from,
    kind: "message",
    text: text.trim().slice(0, MAX_TEXT),
    image_path: from === "coach" ? (opts.imagePath ?? null) : null,
    created_at: new Date().toISOString(),
    seen_by_owner: from === "owner",
    seen_by_coach: from === "coach",
    ...(from === "owner" && opts.by?.trim() ? { by: opts.by.trim().slice(0, 80) } : {}),
  };
  lines().push(m);
  return m;
}

export type OpenTicketInput = { coachId: number; from: "coach" | "owner"; kind: string; where: string; title: string; text: string; imagePath?: string | null; by?: string | null };

/** Opens a ticket with its first line: a coach asking, or staff writing to a coach first. Null when it doesn't hold. */
export function openTicket(input: OpenTicketInput): SupportTicket | null {
  ticketsFromThreads();
  const title = clip(input.title.trim().replace(/\s+/g, " "), TICKET_TITLE_MAX);
  const text = input.text.trim();
  if (!title || !text || !isTicketKind(input.kind) || !isTicketWhere(input.where) || !isSupportCoach(input.coachId)) return null;
  const t: SupportTicket = {
    id: allocId("support_tickets"),
    coach_id: input.coachId,
    kind: input.kind as TicketKind,
    where: input.where,
    title,
    status: "active",
    opened_by: input.from === "coach" ? "coach" : "staff",
    created_at: new Date().toISOString(),
  };
  tickets().push(t);
  addLine(t, input.from, text, { imagePath: input.imagePath, by: input.by });
  persist();
  return t;
}

/** A line into a ticket's chat; null when the ticket is closed (a completed support ticket: writing again opens a new
 *  one) or isn't this coach's. */
export function addTicketLine(input: { ticketId: number; from: "coach" | "owner"; text: string; coachId?: number; by?: string | null }): SupportMessage | null {
  const t = getTicket(input.ticketId);
  if (!t || !input.text.trim()) return null;
  if (input.coachId != null && t.coach_id !== input.coachId) return null;
  // Feedback is a category like any other since 4 Dec: completed, a ticket takes no more lines, feedback too.
  if (t.status !== "active") return null;
  // Answering is reading what came before.
  markTicketSeen(t.id, input.from, null, false);
  const m = addLine(t, input.from, input.text, { by: input.by });
  persist();
  return m;
}

/** The other side's lines in a ticket read by `by`. How many changed. */
export function markTicketSeen(ticketId: number, by: "coach" | "owner", staffName: string | null = null, save = true): number {
  const t = getTicket(ticketId);
  if (!t) return 0;
  let n = 0;
  for (const m of lines()) {
    if (m.ticket_id !== ticketId || m.from === by) continue;
    if (by === "owner" && !m.seen_by_owner) {
      m.seen_by_owner = true;
      n += 1;
    } else if (by === "coach" && !m.seen_by_coach) {
      m.seen_by_coach = true;
      n += 1;
    }
  }
  // Opening feedback no longer completes it (4 Dec, Alex: feedback is a Support category): it stays active until staff
  // complete it, as every ticket. `staffName` is kept for the callers.
  void staffName;
  if (n && save) persist();
  return n;
}

/** Staff complete a ticket, its title, kind and where as they set them in the pop-up. Null when there is no such ticket. */
export function completeTicket(id: number, input: { title: string; kind: string; where: string; by: string | null }): SupportTicket | null {
  const t = getTicket(id);
  if (!t) return null;
  const title = clip(input.title.trim().replace(/\s+/g, " "), TICKET_TITLE_MAX);
  if (title) t.title = title;
  if (isTicketKind(input.kind)) t.kind = input.kind;
  if (isTicketWhere(input.where)) t.where = input.where;
  t.status = "completed";
  t.completed_at = new Date().toISOString();
  t.completed_by = input.by;
  for (const m of lines()) if (m.ticket_id === id && m.from === "coach") m.seen_by_owner = true;
  persist();
  return t;
}

/** A support line by id (the screenshot route). */
export function getSupportMessage(id: number): SupportMessage | null {
  return lines().find((m) => m.id === id) ?? null;
}

/** Writes a screenshot to the disk, as the app's other uploads are; returns its stored path. The caller copies it to
    the bucket (putUpload). */
export function saveSupportImage(coachId: number, buffer: Buffer, mimeType: string): string {
  const ext = isSupportImageType(mimeType) ? SUPPORT_IMAGE_TYPES[mimeType] : "png";
  const dir = path.join(DATA_DIR, "uploads", "support", String(coachId));
  fs.mkdirSync(dir, { recursive: true });
  const filename = `${Date.now().toString(36)}-${randomBytes(4).toString("hex")}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return `/uploads/support/${coachId}/${filename}`;
}
