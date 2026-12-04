import { requireStaff } from "../../lib/staff";
import { listTickets } from "../../lib/support";
import { TicketsBoard } from "./TicketsBoard";

// Support on the staff admin (26 Nov; tickets since 4 Dec, Alex: A of docs/boards/staff-support-coach-mockup.html): the
// coaches' tickets, every category, Feedback among them since 4 Dec (Alex: "feedback can go away… since we have it as a
// support category"), the open one as a chat beside them. `?ticket=<id>` opens that one (a
// coach's Support tab links here). Staff who may answer support only.
//   admin.norcoachapp.com/support
export const dynamic = "force-dynamic";

export default async function StaffSupportPage({ searchParams }: { searchParams: Promise<{ ticket?: string }> }) {
  await requireStaff("support");
  const { ticket } = await searchParams;
  const open = Number(ticket);
  return <TicketsBoard mode="support" initial={listTickets("owner")} openId={Number.isInteger(open) && open > 0 ? open : null} />;
}
