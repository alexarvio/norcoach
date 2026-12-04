"use client";

import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "../../../components/ui/dialog";
import { categoryParts, ticketAbout, ticketCategory, ticketOpen, TICKET_CATEGORIES, TICKET_TITLE_MAX, type CoachSupportData, type SupportLine, type TicketCategory, type TicketRow } from "../../../lib/supportTickets";
import { loadCoachSupportAction, markTicketSeenAction, openTicketAction, replyTicketAction } from "../../../lib/supportActions";
import { newOnceKey } from "../../../lib/onceKey";
import { dayMonth } from "../../../lib/dayMonth";
import { ArrowRightIcon, ChevronLeftIcon, PlusIcon } from "../../../components/icons";
import { Bars } from "../../../client/Bars";
import { OPEN_SUPPORT_EVENT } from "../supportOpen";
import "./support.css";
import "./support-dock.css";

// A coach's Support (23 Oct, Alex: "where the coaches can go in and talk to someone from the company or report an
// issue"), in tickets since 4 Dec, each its own chat with Norcoach. Since 4 Dec too (Alex: "move the whole suport
// thing" into the chat panel; docs/boards/support-in-chats-mockup.html, A revised) it lives in the chat panel behind
// its Clients | Support capsule (ChatList), no longer in Settings. The thread and the ticket's tags are shared with the
// staff admin's Support (app/staff). Prefixes sup- (support.css) and sdk- (support-dock.css).

const POLL_MS = 20_000;

/** Reads `load` every POLL_MS while the tab is visible, and at once when it comes back. */
function usePoll(load: () => void) {
  const ref = useRef(load);
  useEffect(() => {
    ref.current = load;
  });
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") ref.current();
    };
    const t = window.setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
}

/** A line still on its way, drawn faded on the sender's side. */
type Pending = { key: string; text: string };

/** A ticket's chat, oldest first, a heading over each day, the viewer's own words on the right. Scrolls itself to its
 *  newest line, never the page. */
export function SupportThread({ lines, pending = [] }: { lines: SupportLine[]; pending?: Pending[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [big, setBig] = useState<string | null>(null);
  const newest = `${lines.length}:${lines[lines.length - 1]?.id ?? 0}:${pending.length}`;
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [newest]);
  if (lines.length === 0 && pending.length === 0) return null;

  const days: { day: string; items: SupportLine[] }[] = [];
  for (const l of lines) {
    const last = days[days.length - 1];
    if (last && last.day === l.day) last.items.push(l);
    else days.push({ day: l.day, items: [l] });
  }
  return (
    <>
      <div ref={box} className="sup-thread" role="log" aria-label="Ticket">
        {days.map((d, i) => (
          <div key={`${d.day}-${i}`} className="sup-day">
            <span className="sup-dayname">{d.day}</span>
            {d.items.map((l) => (
              <div key={l.id} className={`sup-row${l.mine ? " mine" : ""}`}>
                <div className="sup-bubble">
                  <div className="sup-text">
                    {l.text}
                    <span className="sup-time">{l.time}</span>
                  </div>
                  {l.image && (
                    <button type="button" className="sup-shot" onClick={() => setBig(l.image)} aria-label="Open the screenshot">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a coach's upload, served by the app */}
                      <img src={`${l.image}?w=480`} alt="" loading="lazy" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ))}
        {pending.map((p) => (
          <div key={p.key} className="sup-row mine sending">
            <div className="sup-bubble">
              <div className="sup-text">{p.text}</div>
            </div>
          </div>
        ))}
      </div>
      <Dialog open={big != null} onOpenChange={(o) => !o && setBig(null)}>
        {big && (
          <DialogContent className="sup-big" aria-describedby={undefined}>
            <DialogTitle className="sup-big-title">Screenshot</DialogTitle>
            {/* eslint-disable-next-line @next/next/no-img-element -- a coach's upload, served by the app */}
            <img src={big} alt="Screenshot" />
            <DialogClose className="sup-big-x" aria-label="Close">
              ✕
            </DialogClose>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

/** A ticket's kind and where, as its rows say them: `Broken | Phases`, Broken in rust. */
export function TicketTags({ kind, where }: { kind: string; where: string }) {
  return (
    <span className="sup-tags">
      <span className={kind === "broken" ? "sup-kind broken" : "sup-kind"}>{ticketAbout(kind, where)}</span>
    </span>
  );
}

// As lib/support.ts's SUPPORT_IMAGE_TYPES: no HEIC, which most browsers can't draw (an iPhone hands over a JPEG).
const SCREENSHOT_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const SCREENSHOT_MAX = 20 * 1024 * 1024;

type View = { at: "list" } | { at: "new" } | { at: "ticket"; id: number };

/** Norcoach's lines the coach hasn't read, over every ticket: the Support count in the chat panel's capsule. */
export const supportUnreadOf = (d: CoachSupportData | null) => (d ? d.tickets.reduce((n, t) => n + t.unread, 0) : 0);

/**
 * The coach's Support in the chat panel (4 Dec, Alex: "maybe move the whole suport thing theere i feel like it is more
 * convenient"; "A, revised" of docs/boards/support-in-chats-mockup.html): their tickets under the panel's Clients |
 * Support capsule (`tabs`, drawn by ChatList), Support as the title with + New ticket on its right; a ticket a row, open
 * ones first, its title, then its category and the day it opened grey, Norcoach's unread count or its state on the
 * right. New ticket asks the Title, the Message and the Category (Feedback one of them; no kinds to pick), a screenshot
 * if they like, Cancel and the brand Send; sent, it opens as its chat. `data` is ChatList's, so the capsule's count
 * follows it. Read again every 20 s while on screen; Norcoach's lines are read once their ticket is open on screen.
 */
export function CoachSupport({ data, setData, tabs, onSeen }: { data: CoachSupportData; setData: (d: CoachSupportData) => void; tabs: ReactNode; onSeen?: () => void }) {
  const [view, setView] = useState<View>({ at: "list" });
  const [busy, setBusy] = useState(false);
  // Asked for again (Help's Message us): back on the list.
  useEffect(() => {
    const onOpen = () => setView({ at: "list" });
    window.addEventListener(OPEN_SUPPORT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SUPPORT_EVENT, onOpen);
  }, []);
  usePoll(() => {
    if (busy) return;
    loadCoachSupportAction().then(setData, () => {});
  });
  const onSeenRef = useRef(onSeen);
  useEffect(() => {
    onSeenRef.current = onSeen;
  });
  const seen = useCallback(() => {
    onSeenRef.current?.();
    loadCoachSupportAction().then(setData, () => {});
  }, [setData]);

  const ticket = view.at === "ticket" ? (data.tickets.find((t) => t.id === view.id) ?? null) : null;
  if (view.at === "new")
    return (
      <NewTicket
        busy={busy}
        setBusy={setBusy}
        onCancel={() => setView({ at: "list" })}
        onSent={(next, id) => {
          setData(next);
          setView(id ? { at: "ticket", id } : { at: "list" });
        }}
      />
    );
  if (ticket)
    return (
      <TicketChat
        ticket={ticket}
        lines={data.lines.filter((l) => l.ticketId === ticket.id)}
        busy={busy}
        setBusy={setBusy}
        onBack={() => setView({ at: "list" })}
        onNew={() => setView({ at: "new" })}
        onData={setData}
        onSeen={seen}
      />
    );
  return <TicketList tickets={data.tickets} tabs={tabs} onOpen={(id) => setView({ at: "ticket", id })} onNew={() => setView({ at: "new" })} />;
}

/** Back to the ticket list, as the chats' own ‹ All chats. */
function BackToSupport({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="rd-dock-back sdk-back" onClick={onClick}>
      <ChevronLeftIcon />
      Support
    </button>
  );
}

function TicketList({ tickets, tabs, onOpen, onNew }: { tickets: TicketRow[]; tabs: ReactNode; onOpen: (id: number) => void; onNew: () => void }) {
  const open = tickets.filter((t) => t.status === "active");
  const closed = tickets.filter((t) => t.status !== "active");
  const row = (t: TicketRow) => (
    <button key={t.id} type="button" className={`sdk-row${t.unread > 0 ? " unread" : ""}`} onClick={() => onOpen(t.id)}>
      <span className="sdk-row-main">
        <b>{t.title}</b>
        <small>
          <Bars parts={[ticketCategory(t), t.date]} />
        </small>
      </span>
      {t.unread > 0 ? (
        <span className="sdk-count" aria-label={`${t.unread} new from Norcoach`}>
          {t.unread}
        </span>
      ) : (
        <span className={`sdk-state${t.status === "active" ? " live" : t.kind === "feedback" ? "" : " good"}`}>{t.kind === "feedback" ? (t.status === "active" ? "Sent" : "Seen") : t.status === "active" ? "Active" : "Completed"}</span>
      )}
    </button>
  );
  return (
    <div className="rd-dock-list sdk">
      <header className="rd-head rd-dock-head sdk-head">
        <div className="rd-head-main">
          <span className="rd-eyebrow">Chat</span>
          <h1 className="rd-title">Support</h1>
        </div>
        <button type="button" className="sdk-newpill" onClick={onNew}>
          <PlusIcon />
          New ticket
        </button>
      </header>
      {tabs}
      {tickets.length > 0 && (
        <div className="rd-dock-rows sdk-rows">
          {open.length > 0 && <span className="sdk-group">Open</span>}
          {open.map(row)}
          {closed.length > 0 && <span className="sdk-group">Closed</span>}
          {closed.map(row)}
        </div>
      )}
    </div>
  );
}

function NewTicket({ busy, setBusy, onCancel, onSent }: { busy: boolean; setBusy: (b: boolean) => void; onCancel: () => void; onSent: (data: CoachSupportData, id?: number) => void }) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [category, setCategory] = useState<TicketCategory | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const shown = useRef<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => titleRef.current?.focus({ preventScroll: true }), []);
  const pick = (f: File | null) => {
    if (shown.current) URL.revokeObjectURL(shown.current);
    shown.current = f ? URL.createObjectURL(f) : null;
    setFile(f);
    setPreview(shown.current);
  };
  useEffect(
    () => () => {
      if (shown.current) URL.revokeObjectURL(shown.current);
    },
    []
  );
  const attach = (f: File | null | undefined) => {
    if (!f) return;
    if (!SCREENSHOT_TYPES.includes(f.type)) return setError("The screenshot has to be a picture.");
    if (f.size > SCREENSHOT_MAX) return setError("That screenshot is over 20 MB.");
    setError(null);
    pick(f);
  };
  const paste = (e: ClipboardEvent) => {
    const f = Array.from(e.clipboardData.files).find((x) => x.type.startsWith("image/"));
    if (f) {
      e.preventDefault();
      attach(f);
    }
  };

  const ready = !!title.trim() && !!text.trim() && !!category && !busy;
  const failed = useRef<{ what: string; key: string } | null>(null);
  const send = () => {
    if (!ready || !category) return;
    const { kind, where } = categoryParts(category);
    const fd = new FormData();
    fd.set("kind", kind);
    fd.set("where", where);
    fd.set("title", title.trim());
    fd.set("text", text.trim());
    if (file) fd.set("file", file);
    // One key a ticket; sent again after "Not sent" it keeps the failed one's key, so one that landed isn't opened twice.
    const what = JSON.stringify([category, title.trim(), text.trim(), file ? [file.name, file.size] : null]);
    const key = failed.current?.what === what ? failed.current.key : newOnceKey();
    failed.current = { what, key };
    fd.set("onceKey", key);
    setBusy(true);
    setError(null);
    openTicketAction(fd)
      .then(
        (r) => {
          if (r.ok) {
            failed.current = null;
            onSent(r.data, r.ticketId);
          } else setError(r.error);
        },
        () => setError("Not sent. Check your connection and try again.")
      )
      .finally(() => setBusy(false));
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      send();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    }
  };

  return (
    <div className="rd-dock-list sdk">
      <BackToSupport onClick={onCancel} />
      <h1 className="rd-title sdk-title">New ticket</h1>
      <div className={`sdk-form${busy ? " busy" : ""}`} onPaste={paste} onKeyDown={keys}>
        <div className="sdk-form-body">
          <label className="sdk-field">
            <span className="sdk-label">Title</span>
            <input ref={titleRef} className="sdk-line" value={title} maxLength={TICKET_TITLE_MAX} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="sdk-field">
            <span className="sdk-label">Message</span>
            <textarea className="sdk-line sdk-msg" rows={3} value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="sdk-field">
            <span className="sdk-label" id="sdk-cat">
              Category
            </span>
            <div className="sup-chips sdk-chips" role="radiogroup" aria-labelledby="sdk-cat">
              {TICKET_CATEGORIES.map((c) => (
                <button key={c.key} type="button" role="radio" aria-checked={category === c.key} className={`sup-chip${category === c.key ? " on" : ""}`} onClick={() => setCategory(c.key)}>
                  {c.word}
                </button>
              ))}
            </div>
          </div>
          {error && (
            <p className="sup-err" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="sdk-foot">
          {file ? (
            <span className="sup-file sdk-file">
              {/* eslint-disable-next-line @next/next/no-img-element -- the coach's own file, before it is sent */}
              {preview && <img src={preview} alt="" />}
              <span className="sup-file-name">{file.name || "Screenshot"}</span>
              <button type="button" className="sup-textact" onClick={() => pick(null)}>
                Remove
              </button>
            </span>
          ) : (
            <button type="button" className="sup-textact sdk-attach" onClick={() => picker.current?.click()}>
              <PaperclipIcon />
              Attach screenshot
            </button>
          )}
          <input
            ref={picker}
            type="file"
            accept={SCREENSHOT_TYPES.join(",")}
            hidden
            onChange={(e) => {
              attach(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <span className="sdk-foot-end">
            <button type="button" className="sup-textact" onClick={onCancel}>
              Cancel
            </button>
            <button type="button" className="sdk-send" disabled={!ready} onClick={send}>
              Send
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}

function PaperclipIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m20 11.5-7.8 7.8a4.6 4.6 0 0 1-6.5-6.5l8.2-8.2a3 3 0 0 1 4.3 4.3l-8.2 8.2a1.5 1.5 0 0 1-2.1-2.1l7.6-7.6" />
    </svg>
  );
}

function TicketChat({
  ticket,
  lines,
  busy,
  setBusy,
  onBack,
  onNew,
  onData,
  onSeen,
}: {
  ticket: TicketRow;
  lines: SupportLine[];
  busy: boolean;
  setBusy: (b: boolean) => void;
  onBack: () => void;
  onNew: () => void;
  onData: (d: CoachSupportData) => void;
  onSeen: () => void;
}) {
  const [text, setText] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [error, setError] = useState<string | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const seeing = useRef(false);

  // Norcoach's lines are read once the ticket is on screen in a tab on screen.
  const unread = lines.some((l) => l.unread);
  useEffect(() => {
    const el = card.current;
    if (!el || !unread) return;
    let inView = false;
    const look = () => {
      if (!inView || document.visibilityState !== "visible" || seeing.current) return;
      seeing.current = true;
      markTicketSeenAction(ticket.id)
        .then(onSeen)
        .catch(() => {})
        .finally(() => {
          seeing.current = false;
        });
    };
    const io = new IntersectionObserver(
      (entries) => {
        const e = entries[entries.length - 1];
        inView = e.isIntersecting && e.intersectionRatio > 0;
        look();
      },
      { threshold: [0, 0.1] }
    );
    io.observe(el);
    document.addEventListener("visibilitychange", look);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", look);
    };
  }, [unread, ticket.id, onSeen]);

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
    replyTicketAction(ticket.id, words, onceKey)
      .then(
        (r) => {
          if (r.ok) {
            failed.current = null;
            onData(r.data);
          } else {
            setError(r.error);
            setText(words);
          }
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
  const open = ticketOpen(ticket);

  return (
    <div ref={card} className="rd-dock-list sdk sdk-chat">
      <BackToSupport onClick={onBack} />
      <div className="sdk-chathead">
        <h1 className="rd-title sdk-title">{ticket.title}</h1>
        <small>
          <Bars parts={[ticketCategory(ticket), `Opened ${ticket.date}`]} />
        </small>
      </div>
      <SupportThread lines={lines} pending={pending} />
      {open ? (
        <div className="sdk-compose">
          <textarea
            className="sdk-box"
            rows={1}
            value={text}
            placeholder="Message"
            aria-label="Message to Norcoach"
            maxLength={4000}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button type="button" className="sdk-go" disabled={!text.trim() || busy} onClick={send} aria-label="Send">
            <ArrowRightIcon />
          </button>
        </div>
      ) : (
        <div className="sup-closed sdk-closed">
          <span>{ticket.completedAt ? `Completed ${dayMonth(ticket.completedAt)}` : "Completed"}</span>
          <button type="button" className="sup-textact" onClick={onNew}>
            New ticket
          </button>
        </div>
      )}
      {error && (
        <p className="sup-err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
