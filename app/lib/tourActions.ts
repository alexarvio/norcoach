"use server";

import { revalidatePath } from "next/cache";
import { coachForClient, requireCoachAccount } from "./auth";
import { getData, persist } from "./db";
import { eraseClient } from "./erase";

// The coach's onboarding (25 Nov, Alex: docs/boards/coach-onboarding-mockup.html): the welcome to the tour, seen once, and
// the example client deleted from their Home's ⋯ (OnboardingTour.tsx, home/HomeDraft.tsx).

/** The welcome seen, started or not (Not now, Start tour, ✕ or Esc): it never opens by itself again. Open in read-only
 *  too, as a read mark is (requireCoachAccount): a coach whose payment failed is never sent to Billing for closing it. */
export async function markTourSeenAction(): Promise<void> {
  const coach = await requireCoachAccount();
  const user = getData().users.find((u) => u.id === coach.id && u.role === "coach");
  if (!user || user.coach_settings?.tour_seen_at) return;
  user.coach_settings = { ...(user.coach_settings ?? {}), tour_seen_at: new Date().toISOString() };
  persist();
}

/** How the tour ended, for the staff admin's coach page (4 Dec, Alex: "Tour seen 25/11. What does that mean?"): the step
 *  they were on when it closed out of how many; 0 for Not now on the welcome, the last for Done. The latest run wins. */
export async function noteTourEndAction(step: number, of: number): Promise<void> {
  const coach = await requireCoachAccount();
  const user = getData().users.find((u) => u.id === coach.id && u.role === "coach");
  const n = Math.round(Number(step));
  const total = Math.round(Number(of));
  if (!user || !Number.isFinite(n) || !Number.isFinite(total) || total < 1 || total > 50 || n < 0 || n > total) return;
  user.coach_settings = { ...(user.coach_settings ?? {}), tour_end: { at: new Date().toISOString(), step: n, of: total } };
  persist();
}

/** Delete the example client (no name to type): only one that is this coach's and an example. Erased as any client is
 *  (eraseClient: rows, uploads, subscriptions), which writes no departure for an example, so Business never counts him as
 *  a client who left. Null when done, else what stopped it. */
export async function deleteExampleClientAction(clientId: number): Promise<string | null> {
  const coach = await coachForClient(clientId);
  if (!coach) return "That client is not yours.";
  const client = getData().clients.find((c) => c.id === clientId);
  if (!client) return "That client no longer exists.";
  if (!client.example) return "That client is not the example.";
  await eraseClient(clientId, { selfDeleted: false });
  revalidatePath("/admin");
  revalidatePath("/client");
  return null;
}
