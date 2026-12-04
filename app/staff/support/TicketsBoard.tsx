"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { newOnceKey } from "../../lib/onceKey";
import DoneCheck from "../../components/DoneCheck";
import { ChatIcon } from "../../components/icons";
import { dayMonth } from "../../lib/dayMonth";
import { categoryOf, categoryParts, TICKET_WHERE, ticketOpen, whereWord, type SupportLine, type TicketCategory, type TicketRow } from "../../lib/supportTickets";
import { TicketTags } from "../../admin/redesign/settings/SupportSection";
import { CategoryPick } from "../../admin/redesign/settings/CategoryPick";
import { SepJoin, StaffDialog, StaffFace, StaffPick } from "../parts";
import { completeStaffTicketAction, loadStaffTicketAction, loadStaffTicketLinesAction, loadStaffTicketsAction, markStaffTicketSeenAction, replyStaffTicketAction } from "./actions";
import "../../admin/redesign/measurements/measurements.css";
import "../../admin/redesign/settings/support.css";
import "./support.css";

// The staff admin's Support (4 Dec, Alex: A of docs/boards/staff-support-coach-mockup.html, "yes a is good"): every
// ticket, Feedback one category among the rest since 4 Dec (Alex: "feedback can go away right, since we have it as a
// support category"), the tickets on the left, the open one as a chat beside them, Active | Completed. A row: the
// coach's face, the title, its category alone and the coach grey, when, the unread count. The chat: the face, the title,
// its facts; the coach's lines white with the hairline on the left, Norcoach's on the right on the neutral tint, who
// wrote them under them; the reply line and the ink Send. On an active ticket `Complete`, the white pill, asks for its
// title and category once more (the coach's, to fix if they picked wrong) and completes it. Read again every 20 seconds
// while the tab is visible. (The `feedback` mode was the Feedback view's, gone on 4 Dec; /feedback goes on to Support.)

const POLL_MS = 20_000;

export function TicketsBoard({ mode, initial, openId }: { mode: "support" | "feedback"; initial: TicketRow[]; openId: number | null }) {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const first = openId != null ? initial.find((r) => r.id === openId) : undefined;
  const [state, setState] = useState<"active" | "completed">(first?.status ?? "active");
  const [where, setWhere] = useState<string>("all");
  const shown = useMemo(() => rows.filter((r) => r.status === state && (where === "all" || r.where === where)), [rows, state, where]);
  const [picked, setPicked] = useState<number | null>(first?.id ?? null);
  const selected = picked != null ? (rows.find((r) => r.id === picked) ?? null) : (shown[0] ?? null);
  const activeCount = rows.filter((r) => r.status === "active").length;

  const reload = useCallback(
    () =>
      loadStaffTicketsAction(mode).then(
        (r) => {
          if (r.error === undefined) setRows(r.rows);
        },
        () => {}
      ),
    [mode]
  );
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void reload();
    };
    const t = window.setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [reload]);

  // Every listed ticket's chat read ahead in one go, again with each read of the list (4 Dec, Alex: a switch "takes the
  // chat like 0.3 seconds to appear"): a click draws the chat kept here at once, its own read refreshing it behind.
  const [kept, setKept] = useState<Record<number, SupportLine[]>>({});
  // Read again whenever a ticket’s newest line moves (its `at`), never for nothing.
  const stamp = rows.map((r) => `${r.id}@${r.at}`).join(",");
  useEffect(() => {
    if (!stamp) return;
    loadStaffTicketLinesAction(stamp.split(",").map((s) => Number(s.split("@")[0]))).then(
      (r) => {
        if (r.error === undefined) setKept((k) => ({ ...k, ...r.lines }));
      },
      () => {}
    );
  }, [stamp]);
  const keep = useCallback((id: number, lines: SupportLine[]) => setKept((k) => (k[id] === lines ? k : { ...k, [id]: lines })), []);

  // A ticket as its chat now stands keeps its row in step.
  const step = (row: TicketRow | null) => {
    if (!row) return;
    setRows((rs) => (rs.some((r) => r.id === row.id) ? rs.map((r) => (r.id === row.id ? row : r)) : [row, ...rs]));
  };
  const words = mode === "feedback" ? { active: "New", completed: "Seen" } : { active: "Active", completed: "Completed" };

  return (
    <div className="stf-screen stf-tix">
      <div className="stf-head">
        <h1 className="stf-title">{mode === "feedback" ? "Feedback" : "Support"}</h1>
        <div className="stf-head-right">
          {mode === "feedback" && (
            <StaffPick
              label="Where"
              value={where}
              options={[{ key: "all", word: "Everywhere" }, ...TICKET_WHERE]}
              onChange={(k) => {
                setWhere(k);
                setPicked(null);
              }}
            />
          )}
          <div className="rd-btn-group" role="tablist">
            {(["active", "completed"] as const).map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={state === s}
                className={state === s ? "on" : undefined}
                onClick={() => {
                  setState(s);
                  setPicked(null);
                }}
              >
                {words[s]}
                {s === "active" && activeCount > 0 && <span className="stf-tix-n">{activeCount}</span>}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="stf-tix-split">
        <div className="stf-card stf-tix-list">
          {shown.length === 0 ? (
            <TixEmpty mode={mode} state={state} where={where === "all" ? null : whereWord(where)} />
          ) : (
            shown.map((r) => (
              <button key={r.id} type="button" className={`stf-tk${selected?.id === r.id ? " on" : ""}`} onClick={() => setPicked(r.id)}>
                <StaffFace name={r.coachName} photo={r.coachPhoto} />
                <span className="stf-tk-main">
                  <b>{r.title}</b>
                  <small>
                    <TicketTags kind={r.kind} where={r.where} />
                    <span className="sup-tagsep" aria-hidden="true" />
                    <span className="stf-tk-who">{r.coachName}</span>
                  </small>
                </span>
                <span className="stf-tk-end">
                  <span>{r.when}</span>
                  {r.unread > 0 && <span className="stf-count">{r.unread}</span>}
                </span>
              </button>
            ))
          )}
        </div>
        <div className="stf-card stf-tix-chat">
          {selected ? (
            <TicketChat
              key={selected.id}
              row={selected}
              kept={kept[selected.id] ?? null}
              onLines={keep}
              onRow={(r) => {
                step(r);
                router.refresh();
              }}
            />
          ) : (
            <ChatEmpty mode={mode} none={shown.length === 0} />
          )}
        </div>
      </div>
    </div>
  );
}

/** The list with nothing in it (4 Dec, Alex: "something a bit more elaborate… that it shows that it is not lazy"): in the
 *  middle of the card, nothing waiting the done check in green over `All caught up`, an empty history the chat mark in a
 *  grey ring; under it one grey fact. */
function TixEmpty({ mode, state, where }: { mode: "support" | "feedback"; state: "active" | "completed"; where: string | null }) {
  const waiting = state === "active";
  const title = waiting ? "All caught up" : mode === "feedback" ? "Nothing seen yet" : "Nothing completed yet";
  const fact = waiting
    ? mode === "feedback"
      ? where
        ? `No new feedback on ${where}`
        : "No new feedback from coaches"
      : "No open tickets from coaches"
    : mode === "feedback"
      ? "Feedback you have read lands here"
      : "Tickets you complete land here";
  return (
    <div className="stf-tix-empty">
      {waiting ? (
        <DoneCheck size={36} />
      ) : (
        <span className="stf-tix-emptyring" aria-hidden="true">
          <ChatIcon />
        </span>
      )}
      <b>{title}</b>
      <span>{fact}</span>
    </div>
  );
}

/** The chat side with no ticket open (4 Dec, Alex: "build the empty state for the chat also"): the Norcoach star big and
 *  faint in its middle, as behind every chat, the chat mark in a grey ring over what will be here and one grey fact. */
function ChatEmpty({ mode, none }: { mode: "support" | "feedback"; none: boolean }) {
  const what = mode === "feedback" ? "feedback" : "ticket";
  return (
    <div className="stf-chat-empty">
      <span className="stf-tix-emptyring" aria-hidden="true">
        <ChatIcon />
      </span>
      <b>{none ? `No ${what} open` : `Pick a ${what}`}</b>
      <span>{none ? (mode === "feedback" ? "When a coach sends feedback, it opens here" : "When a coach opens a ticket, its chat opens here") : `Its chat opens here`}</span>
    </div>
  );
}

type Pending = { key: string; text: string };

/** One ticket's chat on the staff side, its Complete pop-up with it. */
function TicketChat({ row, kept, onLines, onRow }: { row: TicketRow; /** Its chat as the list last read it, drawn until its own read lands. */ kept: SupportLine[] | null; onLines: (id: number, lines: SupportLine[]) => void; onRow: (r: TicketRow | null) => void }) {
  const [own, setLines] = useState<SupportLine[] | null>(null);
  const lines = own ?? kept;
  useEffect(() => {
    if (own) onLines(row.id, own);
  }, [own, row.id, onLines]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  const report = useRef(onRow);
  useEffect(() => {
    busyRef.current = busy;
    report.current = onRow;
  });

  const load = useCallback(
    () =>
      loadStaffTicketAction(row.id).then(
        (r) => {
          if (r.error !== undefined) return;
          setLines(r.lines);
        },
        () => {}
      ),
    [row.id]
  );
  useEffect(() => {
    void load();
    const tick = () => {
      if (document.visibilityState === "visible" && !busyRef.current) void load();
    };
    const t = window.setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load]);

  // Read once on screen: the coach's lines (feedback too; it stays active until completed, as every ticket since 4 Dec).
  const needsSeen = row.unread > 0;
  useEffect(() => {
    if (!needsSeen) return;
    void markStaffTicketSeenAction(row.id).then(
      (r) => {
        if (!r.error) report.current({ ...row, unread: 0 });
      },
      () => {}
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.id, needsSeen]);

  const newest = `${lines?.length ?? 0}:${pending.length}`;
  useEffect(() => {
    const el = thread.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [newest]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  const failed = useRef<{ words: string; key: string } | null>(null);
  const send = () => {
    const words = text.trim();
    if (!words || busy) return;
    const onceKey = failed.current?.words === words ? failed.current.key : newOnceKey();
    failed.current = { words, key: onceKey };
    const key = `p${Date.now()}`;
    setBusy(true);
    setError(null);
    setPending((p) => [...p, { key, text: words }]);
    setText("");
    replyStaffTicketAction(row.id, words, onceKey)
      .then(
        (r) => {
          if (r.error !== undefined) {
            setError(r.error === "This ticket is completed" ? r.error : "Not sent. Try again.");
            setText(words);
            return;
          }
          failed.current = null;
          setLines(r.lines);
          onRow(r.ticket);
        },
        () => {
          setError("Not sent. Check your connection and try again.");
          setText(words);
        }
      )
      .finally(() => {
        setBusy(false);
        setPending((p) => p.filter((x) => x.key !== key));
      });
  };

  const shown = lines ?? [];
  const open = ticketOpen(row);
  return (
    <div className="stf-tix-pane">
      <div className="stf-tix-head">
        <StaffFace name={row.coachName} photo={row.coachPhoto} />
        <div className="stf-tix-title">
          <b>{row.title}</b>
          <small>
            <TicketTags kind={row.kind} where={row.where} />
            <span className="sup-tagsep" aria-hidden="true" />
            <span>{row.coachName}</span>
            <span className="sup-tagsep" aria-hidden="true" />
            <span>{row.openedBy === "staff" ? `Started by Norcoach ${dayMonth(row.createdAt)}` : `Opened ${row.date}`}</span>
          </small>
        </div>
        {row.status === "active" && (
          <button type="button" className="stf-pill small stf-tix-complete" onClick={() => setCompleting(true)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 12.5l4 4 8-9" />
            </svg>
            Complete
          </button>
        )}
      </div>
      <div ref={thread} className="stf-thread stf-tix-thread">
        {shown.map((l, i) => {
          const newDay = i === 0 || shown[i - 1].day !== l.day;
          const by = l.mine && l.by ? l.by.split(/\s+/)[0] : null;
          return (
            <Fragment key={l.id}>
              {newDay && <p className="stf-day">{l.day}</p>}
              <div className={`stf-bub ${l.mine ? "us" : "them"}`}>
                {l.text}
                {l.image && (
                  <a href={l.image} target="_blank" rel="noreferrer" aria-label="Open the screenshot">
                    {/* eslint-disable-next-line @next/next/no-img-element -- the coach's screenshot, served by /api/support */}
                    <img src={`${l.image}?w=480`} alt="" loading="lazy" decoding="async" />
                  </a>
                )}
                <small>
                  <SepJoin parts={[by, l.time]} />
                </small>
              </div>
            </Fragment>
          );
        })}
        {pending.map((p) => (
          <div key={p.key} className="stf-bub us stf-sup-pending">
            {p.text}
          </div>
        ))}
      </div>
      {open ? (
        <div className="stf-compose">
          <textarea
            ref={box}
            className="stf-line"
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Reply"
            aria-label={`Reply to ${row.coachName}`}
            maxLength={4000}
          />
          <button type="button" className="stf-pill ink small" onClick={send} disabled={!text.trim() || busy}>
            Send
          </button>
        </div>
      ) : (
        <div className="stf-tix-closed">
          <SepJoin parts={[row.completedAt ? `Completed ${dayMonth(row.completedAt)}` : "Completed", row.completedBy ? `by ${row.completedBy.split(/\s+/)[0]}` : null]} />
        </div>
      )}
      {error && (
        <p className="stf-error stf-sup-err" role="alert">
          {error}
        </p>
      )}
      <CompleteDialog
        open={completing}
        row={row}
        onClose={() => setCompleting(false)}
        onDone={(r, next) => {
          setLines(next);
          onRow(r);
          setCompleting(false);
        }}
      />
    </div>
  );
}

/** Complete: the title and the category as the coach gave them, to fix if they picked wrong, then Complete. */
function CompleteDialog({ open, row, onClose, onDone }: { open: boolean; row: TicketRow; onClose: () => void; onDone: (r: TicketRow | null, lines: SupportLine[]) => void }) {
  const [title, setTitle] = useState(row.title);
  const [category, setCategory] = useState<TicketCategory>(categoryOf(row));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seenOpen, setSeenOpen] = useState(open);
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) {
      setTitle(row.title);
      setCategory(categoryOf(row));
      setError(null);
    }
  }
  const complete = () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    setError(null);
    // One category since 4 Dec (Alex: "only show the cateogry"): Feedback, else a question about that place.
    const { kind, where } = categoryParts(category);
    completeStaffTicketAction(row.id, { title, kind, where })
      .then(
        (r) => {
          if (r.error !== undefined) setError("Not saved. Try again.");
          else onDone(r.ticket, r.lines);
        },
        () => setError("Not saved. Check your connection and try again.")
      )
      .finally(() => setBusy(false));
  };
  return (
    <StaffDialog open={open} onClose={onClose} title="Complete this ticket?">
      <div className="stf-tix-form">
        <label className="dlh-field">
          <span className="dlh-label">Title</span>
          <input className="dlh-line" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <span className="dlh-label">Category</span>
        <CategoryPick value={category} onChange={setCategory} />
      </div>
      {error && <p className="stf-error">{error}</p>}
      <div className="dlh-foot">
        <button type="button" className="dlh-cancel" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="dlh-go" onClick={complete} disabled={busy || !title.trim()}>
          Complete
        </button>
      </div>
    </StaffDialog>
  );
}
