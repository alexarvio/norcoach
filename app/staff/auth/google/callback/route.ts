import { NextResponse, type NextRequest } from "next/server";
import { hostOf, isStaffHost } from "../../../../lib/staffHost";
import { staffGoogleWho, type StaffOAuthTrip } from "../../../../lib/staffGoogle";
import { STAFF_OAUTH_COOKIE, STAFF_SESSION_DAYS, openStaff, sealStaffSession, staffCookieName, staffOrigin } from "../../../../lib/staffSession";

// Back from Google (3 Dec, Alex; app/lib/staffGoogle.ts): the state must be the one this browser set off with, ten minutes
// at most; the code is traded for Google's ID token and every claim checked; then the staff session cookie (signed,
// httpOnly, Secure on https, SameSite=Lax, this host alone) and on to the page they came for. Whether they are on staff
// is the pages' to say (requireStaff): someone outside the Workspace, or not on the list, lands on Not on Norcoach staff.
//   admin.norcoachapp.com/auth/google/callback
export const dynamic = "force-dynamic";

const TRIP_MS = 10 * 60 * 1000;

export async function GET(request: NextRequest) {
  if (!isStaffHost(hostOf(request.headers))) return new NextResponse(null, { status: 404 });
  const { origin, secure } = staffOrigin(request.headers);
  const q = request.nextUrl.searchParams;
  const trip = openStaff<StaffOAuthTrip>(request.cookies.get(STAFF_OAUTH_COOKIE)?.value, "staff-oauth");
  const back = (path: string) => {
    const res = NextResponse.redirect(`${origin}${path}`, 303);
    res.cookies.set(STAFF_OAUTH_COOKIE, "", { httpOnly: true, secure, sameSite: "lax", path: "/auth/google", maxAge: 0 });
    return res;
  };
  // Cancelled on Google's page: back to the sign-in, nothing said.
  if (q.get("error")) return back("/login");
  const code = q.get("code");
  if (!trip || !code || q.get("state") !== trip.state || Date.now() - trip.at > TRIP_MS) return back("/login?error=1");
  let who;
  try {
    who = await staffGoogleWho(code, trip, `${origin}/auth/google/callback`);
  } catch (e) {
    console.error("[staff sign-in] Google said no:", e instanceof Error ? e.message : e);
    return back("/login?error=1");
  }
  const session = sealStaffSession(who);
  if (!session) return back("/login?error=setup");
  const res = back(trip.next ?? "/");
  res.cookies.set(staffCookieName(secure), session, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: STAFF_SESSION_DAYS * 86400 });
  return res;
}
