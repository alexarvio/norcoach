"use server";

import { revalidatePath } from "next/cache";
import { staffForAction, staffFirst } from "../../lib/staff";
import { once, onceKeyOf } from "../../lib/once";
import { addTicketLine, completeTicket, getTicket, isSupportCoach, listTickets, markTicketSeen, openTicket, ticketLines, type SupportLine, type TicketRow } from "../../lib/support";

// The staff admin's Support and Feedback (26 Nov; tickets since 4 Dec, Alex: docs/boards/staff-support-coach-mockup.html):
// every coach's tickets, answered by anyone on staff who may answer support. Every one checks who is asking itself
// (staffForAction("support")) and answers `{ error }` rather than throwing. A line staff write carries who wrote it
// (`by`, their name), shown on the staff side only; the coach reads it as Norcoach.

type Fail = { error: string };
export type TicketLinesResult = { lines: SupportLine[]; ticket: TicketRow | null; error?: undefined } | Fail;

/** What a staff line says who wrote it: the name staff go by, else the email before the @. */
const writer = (m: { name: string | null; email: string }) => (m.name?.trim() || staffFirst(m)).slice(0, 80);
/** A ticket's lines as this staff member reads them (5 Dec, Alex: "why is there alex under my message, isnt that obvious
 *  that i am sending it"): their own lines with no name, a colleague's with theirs. */
const linesFor = (ticketId: number, me: string) => ticketLines(ticketId, "owner").map((l) => (l.by === me ? { ...l, by: null } : l));
const idOf = (v: unknown) => {
  const id = Number(v);
  return Number.isInteger(id) && id > 0 ? id : null;
};
const rowOf = (id: number, coachId: number) => listTickets("owner", { coachId }).find((t) => t.id === id) ?? null;

/** Support's tickets, every category (Feedback among them since 4 Dec), newest line first. */
export async function loadStaffTicketsAction(kind: "support" | "feedback"): Promise<{ rows: TicketRow[]; error?: undefined } | Fail> {
  const who = await staffForAction("support");
  if (!who.staff) return { error: who.error };
  return { rows: listTickets("owner", kind === "feedback" ? { kind: "feedback" } : {}) };
}

/** One ticket's chat as Norcoach reads it. */
export async function loadStaffTicketAction(ticketId: number): Promise<TicketLinesResult> {
  const who = await staffForAction("support");
  if (!who.staff) return { error: who.error };
  const id = idOf(ticketId);
  const t = id ? getTicket(id) : null;
  if (!t || !isSupportCoach(t.coach_id)) return { error: "No such ticket" };
  return { lines: linesFor(t.id, writer(who.staff)), ticket: rowOf(t.id, t.coach_id) };
}

/** Many tickets' chats at once, as Norcoach reads them (4 Dec, Alex: switching tickets "takes the chat like 0.3 seconds
 *  to appear"): the list reads every ticket it shows ahead, so a click draws the chat at once. 80 at most. */
export async function loadStaffTicketLinesAction(ticketIds: number[]): Promise<{ lines: Record<number, SupportLine[]>; error?: undefined } | Fail> {
  const who = await staffForAction("support");
  if (!who.staff) return { error: who.error };
  const out: Record<number, SupportLine[]> = {};
  for (const raw of (Array.isArray(ticketIds) ? ticketIds : []).slice(0, 80)) {
    const id = idOf(raw);
    const t = id ? getTicket(id) : null;
    if (t && isSupportCoach(t.coach_id)) out[t.id] = linesFor(t.id, writer(who.staff));
  }
  return { lines: out };
}

/** A ticket opened on staff: the coach's lines are read (one read mark for everyone on staff); a feedback is Seen. */
export async function markStaffTicketSeenAction(ticketId: number): Promise<{ error?: string }> {
  const who = await staffForAction("support");
  if (!who.staff) return { error: who.error };
  const id = idOf(ticketId);
  if (!id) return { error: "No such ticket" };
  if (markTicketSeen(id, "owner", writer(who.staff))) revalidatePath("/staff", "layout");
  return {};
}

/** Staff answer in a ticket. Back with its chat as it now stands. */
export async function replyStaffTicketAction(ticketId: number, text: string, onceKey?: string): Promise<TicketLinesResult> {
  const who = await staffForAction("support");
  if (!who.staff) return { error: who.error };
  const id = idOf(ticketId);
  const words = String(text ?? "").trim();
  const t = id ? getTicket(id) : null;
  if (!t || !isSupportCoach(t.coach_id)) return { error: "No such ticket" };
  if (!words) return { error: "Nothing to send" };
  // Taken once (lib/once.ts): sent again after a dropped signal, it posts no second line.
  const sent = await once(`replyStaffTicketAction:${t.id}`, onceKeyOf(onceKey), () => !!addTicketLine({ ticketId: t.id, from: "owner", text: words, by: writer(who.staff) }));
  if (!sent) return { error: "This ticket is completed" };
  revalidatePath("/staff", "layout");
  return { lines: linesFor(t.id, writer(who.staff)), ticket: rowOf(t.id, t.coach_id) };
}

/** Staff complete a ticket with its title, kind and where as the pop-up has them. */
export async function completeStaffTicketAction(ticketId: number, input: { title: string; kind: string; where: string }): Promise<TicketLinesResult> {
  const who = await staffForAction("support");
  if (!who.staff) return { error: who.error };
  const id = idOf(ticketId);
  const t = id ? completeTicket(id, { title: String(input?.title ?? ""), kind: String(input?.kind ?? ""), where: String(input?.where ?? ""), by: writer(who.staff) }) : null;
  if (!t) return { error: "No such ticket" };
  revalidatePath("/staff", "layout");
  return { lines: linesFor(t.id, writer(who.staff)), ticket: rowOf(t.id, t.coach_id) };
}

/** Staff write to a coach first: a ticket of their own on the coach's page. Back with its id. */
export async function openStaffTicketAction(coachId: number, input: { kind: string; where: string; title: string; text: string }, onceKey?: string): Promise<{ id: number; error?: undefined } | Fail> {
  const who = await staffForAction("support");
  if (!who.staff) return { error: who.error };
  const coach = idOf(coachId);
  if (!coach || !isSupportCoach(coach)) return { error: "No such coach" };
  const by = writer(who.staff);
  const id = await once(`openStaffTicketAction:${coach}`, onceKeyOf(onceKey), () => openTicket({ coachId: coach, from: "owner", kind: String(input?.kind ?? ""), where: String(input?.where ?? ""), title: String(input?.title ?? ""), text: String(input?.text ?? ""), by })?.id ?? null);
  if (id == null) return { error: "Add the kind, where, a title and the message" };
  revalidatePath("/staff", "layout");
  return { id };
}
