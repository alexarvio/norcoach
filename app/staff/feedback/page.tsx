import { redirect } from "next/navigation";
import { requireStaff } from "../../lib/staff";

// Feedback had a view of its own on the staff admin until 4 Dec (Alex: "feedback can go away right, since we have it as
// a support category"): it is one of Support's categories now, so an old link (a bookmark, `?ticket=<id>`) goes on to
// Support, the same ticket open.
//   admin.norcoachapp.com/feedback → /support
export const dynamic = "force-dynamic";

export default async function StaffFeedbackPage({ searchParams }: { searchParams: Promise<{ ticket?: string }> }) {
  await requireStaff("support");
  const { ticket } = await searchParams;
  const open = Number(ticket);
  redirect(Number.isInteger(open) && open > 0 ? `/support?ticket=${open}` : "/support");
}
