import { NextResponse, type NextRequest } from "next/server";
import { hostOf, isStaffHost, safeStaffNext } from "../../../lib/staffHost";
import { newStaffTrip, staffAuthorizeUrl } from "../../../lib/staffGoogle";
import { STAFF_OAUTH_COOKIE, sealStaff, staffOrigin } from "../../../lib/staffSession";

// Sign in with Google, its first step (3 Dec, Alex; app/lib/staffGoogle.ts): a fresh state, nonce and PKCE verifier kept
// ten minutes in a signed cookie for the way back, then Google's own page. The staff host's /auth/google (proxy.ts
// rewrites it here); anywhere else nothing.
//   admin.norcoachapp.com/auth/google?next=/support
export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  if (!isStaffHost(hostOf(request.headers))) return new NextResponse(null, { status: 404 });
  const { origin, secure } = staffOrigin(request.headers);
  const trip = newStaffTrip(safeStaffNext(request.nextUrl.searchParams.get("next")));
  const sealed = sealStaff(trip, "staff-oauth");
  const url = sealed ? staffAuthorizeUrl(trip, `${origin}/auth/google/callback`) : null;
  if (!sealed || !url) return NextResponse.redirect(`${origin}/login?error=setup`, 303);
  const res = NextResponse.redirect(url, 303);
  res.cookies.set(STAFF_OAUTH_COOKIE, sealed, { httpOnly: true, secure, sameSite: "lax", path: "/auth/google", maxAge: 600 });
  return res;
}
