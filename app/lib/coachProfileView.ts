// The coach profile as the client's screen and the admin's live preview
// render it. Types and small pure helpers only, so client components can
// import this without pulling in the server store.

export type CoachStudy = { title: string; place: string; year: string };

/** The coach's socials on their profile (29 Nov, Alex: "link their socials in there too so the clients can click for
 *  example on instagram and for that to take you to insta"; A of docs/boards/coach-profile-socials-mockup.html). Each
 *  as the coach typed it: a handle (@finlay.fit) or a whole link; an empty one isn't shown. */
export type CoachSocialKey = "instagram" | "tiktok" | "youtube" | "website";
export type CoachSocials = Partial<Record<CoachSocialKey, string>>;
export const COACH_SOCIALS: { key: CoachSocialKey; label: string }[] = [
  { key: "instagram", label: "Instagram" },
  { key: "tiktok", label: "TikTok" },
  { key: "youtube", label: "YouTube" },
  { key: "website", label: "Website" },
];
const HOSTS: Partial<Record<CoachSocialKey, string[]>> = { instagram: ["instagram.com"], tiktok: ["tiktok.com"], youtube: ["youtube.com", "youtu.be"] };
const HANDLE = /^@?[A-Za-z0-9._-]{1,60}$/;

/** Where a social opens: a handle made the platform's link, a link kept when it is that platform's (any address for a
 *  website); null when it is empty or isn't one. */
export function socialHref(key: CoachSocialKey, raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  const hosts = HOSTS[key];
  // A link: with its scheme, or a path, or the platform's own address in it; for a website, anything with a dot. A
  // handle otherwise (@finlay.fit is a handle, never the address finlay.fit).
  const lower = v.toLowerCase();
  const link = /^https?:\/\//i.test(v) || (!v.startsWith("@") && (v.includes("/") || (hosts ? hosts.some((h) => lower.includes(h)) : /\.[a-z]{2,}/i.test(v))));
  if (link) {
    try {
      const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
      if (url.protocol !== "https:" && url.protocol !== "http:") return null;
      const host = url.hostname.replace(/^www\./, "").replace(/^m\./, "");
      if (hosts && !hosts.some((h) => host === h || host.endsWith(`.${h}`))) return null;
      if (!hosts && !host.includes(".")) return null;
      return url.toString();
    } catch {
      return null;
    }
  }
  if (!hosts || !HANDLE.test(v)) return null;
  const handle = v.replace(/^@/, "");
  return key === "instagram" ? `https://instagram.com/${handle}` : key === "tiktok" ? `https://www.tiktok.com/@${handle}` : `https://www.youtube.com/@${handle}`;
}

/** The socials a client sees, in order, with where each opens. */
export function shownSocials(socials: CoachSocials | null | undefined): { key: CoachSocialKey; label: string; href: string }[] {
  return COACH_SOCIALS.flatMap((s) => {
    const href = socialHref(s.key, socials?.[s.key]);
    return href ? [{ ...s, href }] : [];
  });
}
export type CoachRole = { years: string; role: string; place: string };

/** The fields the coach edits in the admin. */
export type CoachProfileFields = {
  displayName: string;
  title: string;
  headline: string;
  location: string;
  languages: string;
  yearsCoaching: number | null;
  intro: string;
  bio: string;
  quote: string;
  specialties: string[];
  studies: CoachStudy[];
  experience: CoachRole[];
  outside: string;
  replyNote: string;
  /** Their socials (29 Nov); left out of a save, kept as they were. */
  socials?: CoachSocials;
};

export type CoachProfileView = CoachProfileFields & {
  coachId: number;
  /** Unpublished: the client sees the minimal card (initial, name, email). */
  published: boolean;
  email: string;
  heroPath: string | null;
  candidPath: string | null;
  avatarPath: string | null;
  /** Derived from clients.coach_id, for the "40 clients" pill. */
  clientCount: number;
  updatedAt: string | null;
  /** The business name, from Business details (29 Nov: under the name on the client's profile of the coach). */
  business: string;
};

export const COACH_PROFILE_LIMITS = {
  displayName: 80,
  title: 80,
  headline: 120,
  location: 80,
  languages: 80,
  intro: 500,
  bio: 800,
  quote: 140,
  outside: 300,
  replyNote: 80,
  specialties: 8,
} as const;

/** The degree pill: the first study whose title starts MSc, BSc or PhD. */
export function degreeOf(studies: CoachStudy[]): string | null {
  const study = studies.find((s) => /^(MSc|BSc|PhD)\b/i.test(s.title.trim()));
  return study ? study.title.trim() : null;
}

export function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] || name.trim();
}
