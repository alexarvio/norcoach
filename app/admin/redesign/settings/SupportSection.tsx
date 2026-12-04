"use client";

import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "../../../components/ui/dialog";
import { kindTag, ticketOpen, TICKET_KINDS, TICKET_WHERE, whereWord, type CoachSupportData, type SupportLine, type TicketKind, type TicketRow, type TicketWhere } from "../../../lib/supportTickets";
import { loadCoachSupportAction, markTicketSeenAction, openTicketAction, replyTicketAction } from "../../../lib/supportActions";
import { newOnceKey } from "../../../lib/onceKey";
import { dayMonth } from "../../../lib/dayMonth";
import { Part } from "./Rows";
import { KindIcon } from "./KindIcon";
import "./support.css";

// Settings' Support (23 Oct, Alex: "where the coaches can go in and talk to someone from the company or report an
// issue"), in tickets since 4 Dec (Alex: docs/boards/staff-support-coach-mockup.html, "Yes, build it"): the coach's
// tickets, each its own chat with Norcoach. `New ticket` asks what kind (Something's broken, A question, Feedback, three
// tiles), where in Norcoach (one chip), a title, the message and a screenshot if they like (a pasted picture too). Their
// tickets as rows, newest first: the title, its kind and where grey, the state pill (Active ink, Completed green) or the
// unread count. A ticket opens on its chat: theirs on the right on the neutral tint, Norcoach's white with a hairline on
// the left, the reply line and Send while it is active; completed, one grey line saying so and New ticket. With no
// tickets yet the form alone. The same in Help's Message us (`look="panel"`). Read again every 20 s while on screen;
// Norcoach's lines are read once their ticket is open on screen. Prefix sup- (support.css).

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
      <span className={kind === "broken" ? "sup-kind broken" : "sup-kind"}>{kindTag(kind)}</span>
      <span className="sup-tagsep" aria-hidden="true" />
      <span className="sup-kind">{whereWord(where)}</span>
    </span>
  );
}

/** The Support section's body (SettingsBoard draws the section and its title). */
export default function SupportSection(data: CoachSupportData) {
  return <CoachSupport initial={data} />;
}

// As lib/support.ts's SUPPORT_IMAGE_TYPES: no HEIC, which most browsers can't draw (an iPhone hands over a JPEG).
const SCREENSHOT_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const SCREENSHOT_MAX = 20 * 1024 * 1024;

type View = { at: "list" } | { at: "new" } | { at: "ticket"; id: number };

/** The coach's tickets. `look`: "settings", Settings' part round it; "panel", the help panel's Message us
 *  (help/HelpButton.tsx). `onSeen` in place of drawing the page again once Norcoach's lines are read. */
export function CoachSupport({ initial, look = "settings", onSeen }: { initial: CoachSupportData; look?: "settings" | "panel"; onSeen?: () => void }) {
  const panel = look === "panel";
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [view, setView] = useState<View>(initial.tickets.length ? { at: "list" } : { at: "new" });
  const [busy, setBusy] = useState(false);
  usePoll(() => {
    if (busy) return;
    loadCoachSupportAction().then(setData, () => {});
  });
  const onSeenRef = useRef(onSeen);
  useEffect(() => {
    onSeenRef.current = onSeen;
  });
  const seen = useCallback(() => (onSeenRef.current ? onSeenRef.current() : router.refresh()), [router]);

  const ticket = view.at === "ticket" ? (data.tickets.find((t) => t.id === view.id) ?? null) : null;
  const body =
    view.at === "new" ? (
      <NewTicket
        canCancel={data.tickets.length > 0}
        busy={busy}
        setBusy={setBusy}
        onCancel={() => setView({ at: "list" })}
        onSent={(next, id) => {
          setData(next);
          setView(id ? { at: "ticket", id } : { at: "list" });
        }}
      />
    ) : ticket ? (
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
    ) : (
      <TicketList tickets={data.tickets} onOpen={(id) => setView({ at: "ticket", id })} onNew={() => setView({ at: "new" })} />
    );
  const card = <div className={`sup-card${panel ? " sup-panel" : ""}`}>{body}</div>;
  return panel ? card : <Part label={view.at === "new" ? "New ticket" : "Your tickets"}>{card}</Part>;
}

function TicketList({ tickets, onOpen, onNew }: { tickets: TicketRow[]; onOpen: (id: number) => void; onNew: () => void }) {
  const active = tickets.filter((t) => t.status === "active" && t.kind !== "feedback").length;
  return (
    <div className="sup-list">
      <div className="sup-listhead">
        <span className="sup-count">{active ? `${active} active` : "None active"}</span>
        <button type="button" className="sup-newpill" onClick={onNew}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          New ticket
        </button>
      </div>
      {tickets.map((t) => (
        <button key={t.id} type="button" className="sup-tk" onClick={() => onOpen(t.id)}>
          <span className="sup-tk-main">
            <b>{t.title}</b>
            <small>
              <TicketTags kind={t.kind} where={t.where} />
              <span className="sup-tagsep" aria-hidden="true" />
              <span>{t.date}</span>
            </small>
          </span>
          {t.unread > 0 ? (
            <span className="sup-unread" aria-label={`${t.unread} new from Norcoach`}>
              {t.unread}
            </span>
          ) : (
            <span className={`trn-state ${t.status === "active" ? "live" : "good"} sup-state`}>{t.kind === "feedback" ? (t.status === "active" ? "Sent" : "Seen") : t.status === "active" ? "Active" : "Completed"}</span>
          )}
        </button>
      ))}
    </div>
  );
}

function NewTicket({ canCancel, busy, setBusy, onCancel, onSent }: { canCancel: boolean; busy: boolean; setBusy: (b: boolean) => void; onCancel: () => void; onSent: (data: CoachSupportData, id?: number) => void }) {
  const [kind, setKind] = useState<TicketKind | null>(null);
  const [where, setWhere] = useState<TicketWhere | null>(null);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const shown = useRef<string | null>(null);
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

  const ready = !!kind && !!where && !!title.trim() && !!text.trim() && !busy;
  const failed = useRef<{ what: string; key: string } | null>(null);
  const send = () => {
    if (!ready || !kind || !where) return;
    const fd = new FormData();
    fd.set("kind", kind);
    fd.set("where", where);
    fd.set("title", title.trim());
    fd.set("text", text.trim());
    if (file) fd.set("file", file);
    // One key a ticket; sent again after "Not sent" it keeps the failed one's key, so one that landed isn't opened twice.
    const what = JSON.stringify([kind, where, title.trim(), text.trim(), file ? [file.name, file.size] : null]);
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
    } else if (e.key === "Escape" && canCancel) {
      e.preventDefault();
      onCancel();
    }
  };

  return (
    <div className={`sup-new${busy ? " busy" : ""}`} onPaste={paste} onKeyDown={keys}>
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
      <label className="sup-field">
        <span className="dlh-label">Title</span>
        <input className="dlh-line" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="sup-field">
        <span className="dlh-label">Message</span>
        <textarea className="dlh-line sup-line sup-msg" rows={2} value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="sup-foot">
        {file ? (
          <span className="sup-file">
            {/* eslint-disable-next-line @next/next/no-img-element -- the coach's own file, before it is sent */}
            {preview && <img src={preview} alt="" />}
            <span className="sup-file-name">{file.name || "Screenshot"}</span>
            <button type="button" className="sup-textact" onClick={() => pick(null)}>
              Remove
            </button>
          </span>
        ) : (
          <button type="button" className="sup-textact sup-attach" onClick={() => picker.current?.click()}>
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
        <span className="sup-foot-end">
          {canCancel && (
            <button type="button" className="sup-textact" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button type="button" className="dlh-go sup-go" disabled={!ready} onClick={send}>
            Send
          </button>
        </span>
      </div>
      {error && (
        <p className="sup-err" role="alert">
          {error}
        </p>
      )}
    </div>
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
    <div ref={card} className="sup-chat">
      <div className="sup-chathead">
        <button type="button" className="sup-back" onClick={onBack}>
          ‹ Your tickets
        </button>
        <b>{ticket.title}</b>
        <small>
          <TicketTags kind={ticket.kind} where={ticket.where} />
          <span className="sup-tagsep" aria-hidden="true" />
          <span>{ticket.date}</span>
        </small>
      </div>
      <SupportThread lines={lines} pending={pending} />
      {open ? (
        <div className="sup-compose">
          <textarea
            className="dlh-line sup-line"
            rows={1}
            value={text}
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
          <button type="button" className="dlh-go sup-send" disabled={!text.trim() || busy} onClick={send}>
            Send
          </button>
        </div>
      ) : (
        <div className="sup-closed">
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
