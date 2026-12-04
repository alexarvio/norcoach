import { redirect } from "next/navigation";
import { NorCoachLogo } from "../../components/NorCoachLogo";
import { getStaff, staffIdentity } from "../../lib/staff";
import { safeStaffNext } from "../../lib/staffHost";
import { STAFF_DOMAIN, staffGoogleClient } from "../../lib/staffSession";
import { GoogleGlyph } from "../GoogleGlyph";

// The staff admin's sign-in (3 Dec, Alex: B of docs/boards/staff-signin-mockup.html, "go for b"): the admin's paper with
// the faint star, NORCOACH and STAFF in small caps, and one way in, the white Sign in with Google pill, the Workspace's
// domain grey under it. Never the coaches' Clerk (app/lib/staffSession.ts). Signed in already: on staff, their page; not
// on staff, Not on Norcoach staff.
//   admin.norcoachapp.com/login
export const dynamic = "force-dynamic";

export default async function StaffLoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const back = safeStaffNext(next);
  if (await staffIdentity()) redirect((await getStaff()) ? (back ?? "/") : "/not-staff");
  const ready = !!staffGoogleClient();
  return (
    <div className="stf-out stf-signin">
      <div className="stf-out-card">
        <NorCoachLogo word className="stf-signin-word" />
        <span className="stf-signin-tag">Staff</span>
        {ready ? (
          <a className="stf-google" href={back ? `/auth/google?next=${encodeURIComponent(back)}` : "/auth/google"}>
            <GoogleGlyph />
            Sign in with Google
          </a>
        ) : (
          <span className="stf-google off" aria-disabled="true">
            <GoogleGlyph />
            Sign in with Google
          </span>
        )}
        <p>{STAFF_DOMAIN}</p>
        {(error || !ready) && <p className="stf-error">{!ready || error === "setup" ? "Google sign-in not set up" : "Not signed in. Try again"}</p>}
      </div>
    </div>
  );
}
