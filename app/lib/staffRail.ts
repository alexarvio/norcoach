import "server-only";
import { staffSupportCount } from "./support";
import { pendingCoachSignupsCount } from "./staffSignups";
import { staffCan, type StaffMember } from "./staffTypes";

// The staff rail's counts (26 Nov, Alex; app/staff/layout.tsx): Sign-ups waiting and Support's unread, each only for
// someone who may see that screen. One function, read by the layout on every request; a screen that changes a count
// (an answer, an Accept) calls router.refresh() or revalidatePath("/staff", "layout") and the rail reads it again.

export type StaffRailCounts = { signups: number; support: number };

export function staffRailCounts(m: StaffMember): StaffRailCounts {
  return {
    signups: staffCan(m, "signups") ? pendingCoachSignupsCount() : 0,
    // Active tickets, feedback among them, with a coach's line nobody on staff has read yet (4 Dec, tickets).
    support: staffCan(m, "support") ? staffSupportCount() : 0,
  };
}
