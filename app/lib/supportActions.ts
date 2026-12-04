"use server";

import { requireCoachAccount } from "./auth";
import { putUpload } from "./storage";
import { once, onceKeyOf } from "./once";
import { addTicketLine, coachSupportView, isSupportCoach, isSupportImageType, markTicketSeen, openTicket, saveSupportImage, SUPPORT_IMAGE_BYTES, type CoachSupportData } from "./support";

// Support's actions on the coach's side (23 Oct; tickets since 4 Dec, lib/support.ts). Every one reads who is asking
// from the session: a coach only ever opens, reads and writes their own tickets, whatever id is sent up. Open while
// read-only (28 Oct, Alex): the place to sort a billing problem out.

export type SupportResult = { ok: true; data: CoachSupportData; ticketId?: number } | { ok: false; error: string };

/** A coach opens a ticket. FormData: kind, where, title, text, file (a screenshot), onceKey. Back with their Support as
 *  it now stands and the new ticket's id. */
export async function openTicketAction(formData: FormData): Promise<SupportResult> {
  const coach = await requireCoachAccount();
  if (!isSupportCoach(coach.id)) return { ok: false, error: "Not from this account." };
  const kind = String(formData.get("kind") ?? "");
  const where = String(formData.get("where") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const text = String(formData.get("text") ?? "").trim();
  if (!title) return { ok: false, error: "Add a title." };
  if (!text) return { ok: false, error: "Nothing to send." };
  const file = formData.get("file");
  if (file instanceof File && file.size > 0) {
    if (!isSupportImageType(file.type)) return { ok: false, error: "The screenshot has to be a picture." };
    if (file.size > SUPPORT_IMAGE_BYTES) return { ok: false, error: "That screenshot is over 20 MB." };
  }
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it opens no second ticket.
  const id = await once(`openTicketAction:${coach.id}`, onceKeyOf(formData), async () => {
    let imagePath: string | null = null;
    if (file instanceof File && file.size > 0) {
      const buffer = Buffer.from(await file.arrayBuffer());
      imagePath = saveSupportImage(coach.id, buffer, file.type);
      await putUpload(imagePath, buffer, file.type);
    }
    return openTicket({ coachId: coach.id, from: "coach", kind, where, title, text, imagePath })?.id ?? null;
  });
  if (id == null) return { ok: false, error: "Not sent. Try again." };
  return { ok: true, data: coachSupportView(coach.id), ticketId: id };
}

/** A coach writes in one of their tickets. Back with their Support as it now stands. */
export async function replyTicketAction(ticketId: number, text: string, onceKey?: string): Promise<SupportResult> {
  const coach = await requireCoachAccount();
  const words = String(text ?? "").trim();
  if (!words) return { ok: false, error: "Nothing to send." };
  const id = Number(ticketId);
  const sent = await once(`replyTicketAction:${coach.id}:${id}`, onceKeyOf(onceKey), () => !!addTicketLine({ ticketId: id, from: "coach", text: words, coachId: coach.id }));
  if (!sent) return { ok: false, error: "This ticket is completed. Open a new one." };
  return { ok: true, data: coachSupportView(coach.id) };
}

/** The coach's tickets and their lines, as they stand (read again every so often). */
export async function loadCoachSupportAction(): Promise<CoachSupportData> {
  const coach = await requireCoachAccount();
  return coachSupportView(coach.id);
}

/** The coach read Norcoach's lines in one of their tickets (it was open on screen). */
export async function markTicketSeenAction(ticketId: number): Promise<void> {
  const coach = await requireCoachAccount();
  const id = Number(ticketId);
  const mine = coachSupportView(coach.id).tickets.some((t) => t.id === id);
  if (mine) markTicketSeen(id, "coach");
}
