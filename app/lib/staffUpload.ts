import "server-only";
import { staffByEmail, staffCan, type StaffPerm } from "./staff";
import { inStaffDomain, staffSessionFromCookieHeader } from "./staffSession";

// A guide's clip sent ahead to /api/upload by someone on Norcoach's staff with no coach account (26 Nov, Alex; the staff
// admin's Guides). An upload is filed under who sent it (lib/streamUpload.ts, a number); staff without a users row are
// filed under a negative number of their own, from their email, which no users row ever has. /api/upload runs outside
// the proxy: who it is comes from the staff admin's own session cookie on the request (3 Dec: app/lib/staffSession.ts).

/** The number a staff member's uploads are filed under: negative, the same for the same email, never a users row's id. */
export function staffUploadId(email: string): number {
  let h = 2166136261;
  for (const ch of email.trim().toLowerCase()) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return -((h % 1_000_000_000) + 1);
}

/** Who on staff sent a request, with this permission, by the staff session on the request; null for anyone else. */
export async function staffUploaderFromRequest(request: Request, perm: StaffPerm): Promise<number | null> {
  const s = staffSessionFromCookieHeader(request.headers.get("cookie"));
  if (!inStaffDomain(s)) return null;
  const m = staffByEmail(s!.email);
  return staffCan(m, perm) ? staffUploadId(m!.email) : null;
}
