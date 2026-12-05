// Support tickets, the parts both sides draw (4 Dec, Alex: docs/boards/staff-support-coach-mockup.html, "Yes, build it").
// Pure, so the coach's form, the staff admin's lists and the server all read one list of kinds and places. A ticket is
// one thing a coach asked: what kind (Something's broken, A question, Feedback), where in Norcoach (short words, Alex:
// "Payment, Sign in, client, app, etc"), a title, and its own chat. lib/support.ts keeps them.

export type TicketKind = "broken" | "question" | "feedback";

/** The kinds, in the form's order: the tile's words, and the tag a list wears. */
export const TICKET_KINDS: readonly { key: TicketKind; tile: string; tag: string }[] = [
  { key: "broken", tile: "Something's broken", tag: "Broken" },
  { key: "question", tile: "A question", tag: "Question" },
  { key: "feedback", tile: "Feedback", tag: "Feedback" },
];

/** Where in Norcoach, in the form's order. */
export const TICKET_WHERE = [
  { key: "signin", word: "Sign in" },
  { key: "clients", word: "Clients" },
  { key: "phases", word: "Phases" },
  { key: "training", word: "Training" },
  { key: "nutrition", word: "Nutrition" },
  { key: "checkins", word: "Check-ins" },
  { key: "calls", word: "Calls" },
  { key: "payments", word: "Payments" },
  { key: "app", word: "App" },
  { key: "other", word: "Other" },
] as const;

export type TicketWhere = (typeof TICKET_WHERE)[number]["key"];

export const isTicketKind = (v: unknown): v is TicketKind => typeof v === "string" && TICKET_KINDS.some((k) => k.key === v);
export const isTicketWhere = (v: unknown): v is TicketWhere => typeof v === "string" && TICKET_WHERE.some((w) => w.key === v);
export const kindTag = (k: string) => TICKET_KINDS.find((x) => x.key === k)?.tag ?? "Question";
export const whereWord = (w: string) => TICKET_WHERE.find((x) => x.key === w)?.word ?? "Other";

/** A ticket's kind and where as one phrase (4 Dec, Alex: "Question | Other… is that two categories, or what is it?"):
 *  `Something's broken with Training`, `Question about Payments`, `Feedback on the app`, Other as `something else`. */
export function ticketAbout(kind: string, where: string): string {
  const w = where === "signin" ? "signing in" : where === "app" ? "the app" : isTicketWhere(where) && where !== "other" ? whereWord(where) : "something else";
  return kind === "broken" ? `Something's broken with ${w}` : kind === "feedback" ? `Feedback on ${w}` : `Question about ${w}`;
}

/** A ticket's one category, as the coach picks it since 4 Dec (Alex: docs/boards/support-in-chats-mockup.html, A
 *  revised, "feedback should be a category on its own"): where in Norcoach, or Feedback, which is the feedback kind (its
 *  where Other); any other category is a question about that place. No Something's broken or A question to pick. */
export const TICKET_CATEGORIES = [...TICKET_WHERE.filter((w) => w.key !== "other"), { key: "feedback", word: "Feedback" }, { key: "other", word: "Other" }] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number]["key"];

/** A category as the ticket's kind and where. */
export const categoryParts = (c: TicketCategory): { kind: TicketKind; where: TicketWhere } => (c === "feedback" ? { kind: "feedback", where: "other" } : { kind: "question", where: c });

/** A ticket's category, to pick it again (the staff's Complete): Feedback, else its where. */
export const categoryOf = (t: { kind: string; where: string }): TicketCategory =>
  t.kind === "feedback" ? "feedback" : TICKET_CATEGORIES.some((c) => c.key === t.where) ? (t.where as TicketCategory) : "other";

/** A ticket's category in words, the one thing said of it beside its title (4 Dec, Alex: "drop the whole question or
 *  whatever only show the cateogry"): `Feedback`, else its where (`Payments`, `Sign in`). */
export const ticketCategory = (t: { kind: string; where: string }) => (t.kind === "feedback" ? "Feedback" : whereWord(t.where));

/** A title's longest. */
export const TICKET_TITLE_MAX = 80;

/** One line of a ticket's chat, as the viewer sees it: `mine` is the viewer's own side. */
export type SupportLine = {
  id: number;
  ticketId: number;
  mine: boolean;
  text: string;
  /** The screenshot, "/api/support/<id>" (add ?w=480 for the thumbnail). */
  image: string | null;
  /** The day's heading: Today, Yesterday, else `Tue, 21 Oct`. */
  day: string;
  /** 14:05 */
  time: string;
  /** From the other side, not yet seen by the viewer. */
  unread: boolean;
  /** Who on staff wrote a Norcoach line: on the staff side only, null for the coach. */
  by?: string | null;
};

/** A ticket as a row of a list, for the viewer (a coach their own, staff anyone's). */
export type TicketRow = {
  id: number;
  coachId: number;
  coachName: string;
  coachPhoto: string | null;
  /** The coach's Norcode as people read it (`NC-K7M2XQ9T`), for the staff admin's ticket head (5 Dec, Alex); null with none. */
  coachNorcode: string | null;
  kind: TicketKind;
  where: string;
  title: string;
  status: "active" | "completed";
  openedBy: "coach" | "staff";
  createdAt: string;
  /** The day it was opened, as a log's: `Thu, 4 Dec`. */
  date: string;
  /** When its newest line came: the time today, else `9/11`. */
  when: string;
  /** Its newest line's time (ISO), for the order. */
  at: string;
  /** Its newest line's words, and whose. */
  last: string;
  lastFrom: "coach" | "owner";
  /** Lines from the other side the viewer hasn't seen. */
  unread: number;
  completedBy: string | null;
  completedAt: string | null;
};

/** The coach's side of Support: their tickets, newest first, and every line of them. */
export type CoachSupportData = { tickets: TicketRow[]; lines: SupportLine[] };

/** A support ticket's chat can still be written in: an active one (feedback too, a category like any since 4 Dec). */
export const ticketOpen = (t: Pick<TicketRow, "status" | "kind">) => t.status === "active";
