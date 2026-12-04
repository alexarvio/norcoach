import type { TicketKind } from "../../../lib/supportTickets";

// A support ticket's kind as its mark (4 Dec, Alex: docs/boards/staff-support-coach-mockup.html), drawn as the app's
// icons are (stroke 1.6, round): Something's broken a warning sign, A question a question in a ring, Feedback a star.
// The coach's New ticket tiles and the staff admin's Complete pop-up and Feedback rail row.
export function KindIcon({ kind, size = 18 }: { kind: TicketKind; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === "broken" ? (
        <>
          <path d="M12 4l9 16H3z" />
          <path d="M12 10v4M12 17.2v.1" />
        </>
      ) : kind === "question" ? (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M9.6 9.6a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2-2.4 3.6M12 16.8v.1" />
        </>
      ) : (
        <path d="M12 4.2l2.3 4.7 5.2.8-3.8 3.7.9 5.2-4.6-2.4-4.6 2.4.9-5.2-3.8-3.7 5.2-.8z" />
      )}
    </svg>
  );
}
