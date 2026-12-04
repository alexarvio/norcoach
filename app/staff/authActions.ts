"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { STAFF_COOKIE, STAFF_COOKIE_DEV, staffOrigin } from "../lib/staffSession";

// Sign out of the staff admin (3 Dec, Alex; app/lib/staffSession.ts): its own cookie goes, then the sign-in. Never the
// coaches' Clerk, which this host doesn't use. Google stays signed in on the browser, so Sign in with Google asks which
// account (prompt=select_account).
export async function staffSignOutAction() {
  const jar = await cookies();
  const { secure } = staffOrigin(await headers());
  jar.set(STAFF_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
  jar.set(STAFF_COOKIE_DEV, "", { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 0 });
  redirect("/login");
}
