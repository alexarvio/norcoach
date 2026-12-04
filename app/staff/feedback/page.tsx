import { requireStaff } from "../../lib/staff";
import { listTickets } from "../../lib/support";
import { TicketsBoard } from "../support/TicketsBoard";

// Feedback on the staff admin (4 Dec, Alex: "I want feedback to be in the left panel so i can easily acces it"): what
// coaches send as Feedback, never in Support, New | Seen and filtered by where; one opens as a chat beside the list, so
// staff can say thanks or ask more, and opening it makes it Seen. `?ticket=<id>` opens that one. Staff who may answer
// support only.
//   admin.norcoachapp.com/feedback
export const dynamic = "force-dynamic";

export default async function StaffFeedbackPage({ searchParams }: { searchParams: Promise<{ ticket?: string }> }) {
  await requireStaff("support");
  const { ticket } = await searchParams;
  const open = Number(ticket);
  return <TicketsBoard mode="feedback" initial={listTickets("owner", { kind: "feedback" })} openId={Number.isInteger(open) && open > 0 ? open : null} />;
}
