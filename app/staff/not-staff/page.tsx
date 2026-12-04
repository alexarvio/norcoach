import { redirect } from "next/navigation";
import { NorCoachLogo } from "../../components/NorCoachLogo";
import { getStaff, staffIdentity } from "../../lib/staff";
import { staffSignOutAction } from "../authActions";

// Signed in with Google, but not on Norcoach staff (26 Nov, Alex; 3 Dec: B of docs/boards/staff-signin-mockup.html): an
// account outside the norcoachapp.com Workspace, or one of it not on the list. Nothing secret: the sign-in's look, the
// email they are signed in with and Sign out in words. Someone on staff who comes here goes home; nobody signed in goes
// to sign in.
export const dynamic = "force-dynamic";

export default async function NotStaffPage() {
  const who = await staffIdentity();
  if (!who) redirect("/login");
  if (await getStaff()) redirect("/");
  const email = who.emails[0] ?? null;
  return (
    <div className="stf-out stf-signin">
      <div className="stf-out-card">
        <NorCoachLogo word className="stf-signin-word" />
        <span className="stf-signin-tag">Staff</span>
        <h1>Not on Norcoach staff</h1>
        {email && <p>{email}</p>}
        <form action={staffSignOutAction}>
          <button type="submit" className="stf-act">
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
