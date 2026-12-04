"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { newOnceKey } from "../../../lib/onceKey";
import { logDate } from "../../../lib/dayMonth";
import { TICKET_KINDS, TICKET_TITLE_MAX, TICKET_WHERE, type TicketKind, type TicketRow } from "../../../lib/supportTickets";
import { TicketTags } from "../../../admin/redesign/settings/SupportSection";
import { KindIcon } from "../../../admin/redesign/settings/KindIcon";
import { StaffDialog } from "../../parts";
import { openStaffTicketAction } from "../../support/actions";
import "../../../admin/redesign/measurements/measurements.css";
import "../../../admin/redesign/settings/support.css";

// A coach's page in tabs (4 Dec, Alex: docs/boards/staff-support-coach-mockup.html, "A coach"): Account | Billing |
// Transactions | Support as the capsule, one tab across the width at a time, so no two cards of different heights sit
// side by side. The server draws each tab; this only picks which shows. Support's count is their active tickets.

export type CoachTab = { key: string; word: string; count?: number; node: ReactNode };

export function CoachTabs({ tabs }: { tabs: CoachTab[] }) {
  const [on, setOn] = useState(tabs[0]?.key ?? "");
  const shown = tabs.find((t) => t.key === on) ?? tabs[0];
  if (!shown) return null;
  return (
    <>
      {tabs.length > 1 && (
        <div className="stf-ctabs">
          <div className="rd-btn-group" role="tablist" aria-label="Coach">
            {tabs.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={t.key === shown.key} className={t.key === shown.key ? "on" : undefined} onClick={() => setOn(t.key)}>
                {t.word}
                {!!t.count && <span className="stf-plan-n">{t.count}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      <div role="tabpanel">{shown.node}</div>
    </>
  );
}

/** Where a ticket's chat is: Feedback's screen or Support's. */
const hrefOf = (r: Pick<TicketRow, "id" | "kind">) => `${r.kind === "feedback" ? "/feedback" : "/support"}?ticket=${r.id}`;

function stateOf(r: TicketRow): { word: string; tone: string } {
  if (r.kind === "feedback") return r.status === "active" ? { word: "New", tone: "ink" } : { word: "Seen", tone: "grey" };
  return r.status === "active" ? { word: "Active", tone: "ink" } : { word: "Completed", tone: "" };
}

/** The Support tab: every ticket and feedback the coach sent (or staff opened), newest first; a row opens its chat. */
export function CoachTickets({ coachId, first, rows }: { coachId: number; first: string; rows: TicketRow[] }) {
  const router = useRouter();
  const [writing, setWriting] = useState(false);
  const list = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
  return (
    <>
      <div className="stf-ctix-head">
        <button type="button" className="stf-pill" onClick={() => setWriting(true)}>
          + New ticket
        </button>
      </div>
      <div className="stf-card">
        {list.length === 0 ? (
          <p className="stf-empty">None</p>
        ) : (
          <table className="stf-table stf-ctix">
            <thead>
              <tr>
                <th>Date</th>
                <th>Title</th>
                <th>About</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => {
                const s = stateOf(r);
                return (
                  <tr
                    key={r.id}
                    className="stf-link"
                    tabIndex={0}
                    onClick={() => router.push(hrefOf(r))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") router.push(hrefOf(r));
                    }}
                  >
                    <td>{logDate(r.createdAt)}</td>
                    <td className="stf-ctix-title">
                      <b>{r.title}</b>
                    </td>
                    <td>
                      <TicketTags kind={r.kind} where={r.where} />
                    </td>
                    <td>
                      <span className={`stf-state ${s.tone}`}>{s.word}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <NewTicketDialog open={writing} coachId={coachId} first={first} onClose={() => setWriting(false)} onOpened={(id, kind) => router.push(hrefOf({ id, kind }))} />
    </>
  );
}

/** Staff write to a coach first: a ticket of its own, the coach reading it in their Support. */
function NewTicketDialog({ open, coachId, first, onClose, onOpened }: { open: boolean; coachId: number; first: string; onClose: () => void; onOpened: (id: number, kind: TicketKind) => void }) {
  const [kind, setKind] = useState<TicketKind>("question");
  const [where, setWhere] = useState<string>("");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [onceKey, setOnceKey] = useState<string | null>(null);
  const [seenOpen, setSeenOpen] = useState(open);
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) {
      setKind("question");
      setWhere("");
      setTitle("");
      setText("");
      setError(null);
      setOnceKey(null);
    }
  }
  const ready = !!where && !!title.trim() && !!text.trim();
  const send = () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    // One key for this ticket, kept on a retry, so a dropped signal never opens it twice (lib/once.ts).
    const k = onceKey ?? newOnceKey();
    setOnceKey(k);
    openStaffTicketAction(coachId, { kind, where, title, text }, k)
      .then(
        (r) => {
          if (r.error !== undefined) setError(r.error);
          else onOpened(r.id, kind);
        },
        () => setError("Not sent. Check your connection and try again."),
      )
      .finally(() => setBusy(false));
  };
  return (
    <StaffDialog open={open} onClose={onClose} title={`New ticket for ${first}`}>
      <div className="stf-tix-form">
        <span className="dlh-label">What kind</span>
        <div className="sup-kinds" role="radiogroup" aria-label="What kind">
          {TICKET_KINDS.map((k) => (
            <button key={k.key} type="button" role="radio" aria-checked={kind === k.key} className={`sup-kindtile${kind === k.key ? " on" : ""}`} onClick={() => setKind(k.key)}>
              <KindIcon kind={k.key} />
              {k.tile}
            </button>
          ))}
        </div>
        <span className="dlh-label">Where</span>
        <div className="sup-chips" role="radiogroup" aria-label="Where">
          {TICKET_WHERE.map((w) => (
            <button key={w.key} type="button" role="radio" aria-checked={where === w.key} className={`sup-chip${where === w.key ? " on" : ""}`} onClick={() => setWhere(w.key)}>
              {w.word}
            </button>
          ))}
        </div>
        <label className="dlh-field">
          <span className="dlh-label">Title</span>
          <input className="dlh-line" value={title} maxLength={TICKET_TITLE_MAX} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="dlh-field">
          <span className="dlh-label">Message</span>
          <textarea className="dlh-line stf-tix-msg" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      </div>
      {error && <p className="stf-error">{error}</p>}
      <div className="dlh-foot">
        <button type="button" className="dlh-cancel" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="dlh-go" onClick={send} disabled={busy || !ready}>
          Send
        </button>
      </div>
    </StaffDialog>
  );
}
