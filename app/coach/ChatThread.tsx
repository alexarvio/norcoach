"use client";

import { dismissKeyboardOnTap } from "../components/dismissKeyboard";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useChatStream, useChatTyping, useTypingSignal } from "../components/useChatStream";
import { landed, useChatOutbox, useKeptDraft } from "../components/chatOutbox";
import { forgetThread, keepThread, keptThread, threadsReadable } from "./threadCache";
import { fetchChatThread, markChatSeen, postChatMessage, signalChatTyping } from "../components/chatFetch";
import type { DraftMedia, DraftMessage, DraftMessages } from "../admin/redesign/messages/MessagesDraft";
import { deleteChatMessageAction, editChatMessageAction, pinMessageAction, reactToMessageAction } from "../lib/actions";
import VoiceRecordButton from "../components/VoiceRecordButton";
import VoiceNote from "../components/VoiceNote";
import { pic } from "../lib/pic";
import RingEdge from "../components/RingEdge";
import ChatMediaGallery, { exerciseOf } from "../components/ChatMediaGallery";
import { ChatImage, ChatVideo, sized, withVideoFrame } from "../components/ChatMedia";
import { uploadFirstOrThrow } from "../lib/uploadFirst";
import { ChatAttachmentRow, useChatAttachment } from "../components/ChatAttachment";
import { dayMonth } from "../lib/dayMonth";
import { newOnceKey } from "../lib/onceKey";
import { useKeyboardInset } from "../client/useKeyboardInset";
import { useHoldPress } from "../components/useHoldPress";
import { Avatar, Facts, Icon } from "./parts";
import { ChatReview } from "./PhoneReview";
import LastActive from "../components/LastActive";
import ChatNewLine, { newLineOf } from "../components/ChatNewLine";

// One client's chat on the coach's phone (21 Oct): the laptop's thread (its
// loader, through /api/chat/thread, which also keeps this chat's pushes
// quiet while it shows; the send through /api/chat/send and the same actions
// for every reaction, edit, pin and delete), laid out for a thumb. Their messages on the left in white
// with a hairline, the coach's on the right in a neutral tint; hold one to
// react, reply, copy, edit, pin or delete it. + picks a photo, video or file,
// which waits over the box until the ink arrow sends it with the words as one
// message (4 Nov, Alex: "there's no me pressing send. It sends automatically");
// the mic a voice message, which goes as it stops; the ink arrow the words.

const REACTIONS = ["👍", "❤️", "💪", "🔥", "👏", "😂"] as const;
const POLL_MS = 15000;

const dayOf = (when: string) => when.split(", ")[0] ?? when;
const timeOf = (when: string) => when.split(", ")[1] ?? "";
const quoteOf = (m: DraftMessage) => m.text.trim() || (m.media?.type === "image" ? "Photo" : m.media?.type === "video" ? "Video" : m.media?.type === "audio" ? "Voice message" : m.media ? m.media.name ?? "File" : "");
const NOT_SENT = "Not sent. Check the connection and try again.";


export default function ChatThread({ clientId, name, avatarPath, onBack, onRead }: { clientId: number; name: string; avatarPath: string | null; onBack: () => void; onRead: () => void }) {
  // Opening is instant (17 Nov, Alex: "when I open the chat, I can instantly see the components of it inside"): the
  // copy kept this visit at once, else the one kept on the phone before the first paint, then brought up to date under
  // it (threadCache.ts). Read, sent, marked read and typed through the chat's own routes (chatFetch.ts), never a
  // server action, so none of it waits behind another and nothing draws the /coach page again.
  // Opened inside the app, the kept copy is drawn in the first render; opened straight from a link (the page drawn on
  // the server, then hydrated), the phone's copy only once hydrated, so the two first paints match.
  const [plan, setPlan] = useState<DraftMessages | null>(() => (threadsReadable() ? keptThread(clientId) : null));
  const first = name.split(/\s+/)[0] || "them";
  const readRef = useRef(onRead);
  useEffect(() => {
    readRef.current = onRead;
  });
  // The first unread before it is marked read (25 Oct): the kept copy's to begin with, the first fresh read's once in.
  const firstUnread = useRef<number | null | undefined>(plan ? plan.firstUnread ?? null : undefined);
  // The same, for the New message(s) line drawn over it (26 Nov, Alex; ChatNewLine).
  const [newFrom, setNewFrom] = useState<number | null>(plan ? plan.firstUnread ?? null : null);
  useLayoutEffect(() => {
    if (plan) return;
    const kept = keptThread(clientId);
    if (!kept) return;
    if (firstUnread.current === undefined) {
      firstUnread.current = kept.firstUnread ?? null;
      setNewFrom(firstUnread.current);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the phone's copy after hydration, once, before the first paint
    setPlan(kept);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening
  }, []);

  // The thread, now and every 15 s while it shows; anything new from the client is read as it comes in.
  const take = useCallback(
    (next: DraftMessages | null) => {
      if (!next) return;
      setPlan(next);
      keepThread(clientId, next);
      // Read only while it is on screen (27 Oct: Seen must mean seen).
      if (next.unread && document.visibilityState === "visible") {
        void markChatSeen(clientId);
        readRef.current();
      }
    },
    [clientId]
  );
  // The revision the thread on screen is at (chatBus.ts): an unchanged chat sends nothing.
  const revRef = useRef<string | undefined>(plan?.rev);
  useEffect(() => {
    revRef.current = plan?.rev;
  }, [plan?.rev]);
  const read = useCallback(async (): Promise<DraftMessages | null> => {
    const r = await fetchChatThread<DraftMessages>(clientId, "coach", { rev: revRef.current, from: "phone", reading: true });
    if (r === "denied") {
      // Refused (signed out, or no longer this coach's client): the kept copy goes, from the screen and the phone.
      forgetThread(clientId);
      revRef.current = undefined;
      setPlan(null);
      return null;
    }
    return typeof r === "string" ? null : r.data;
  }, [clientId]);
  const refresh = useCallback(async () => take(await read()), [read, take]);
  // In real time (27 Oct, Alex): what the client writes, edits and reacts comes in as it happens.
  useChatStream(clientId, () => void refresh());
  useEffect(() => {
    // The kept copy's revision (none when it was cut to its newest): unchanged, nothing comes back.
    read()
      .then((t) => {
        if (t) {
          firstUnread.current = t.firstUnread ?? null;
          setNewFrom(firstUnread.current);
        }
        else if (firstUnread.current === undefined) firstUnread.current = null;
        take(t);
      })
      .finally(() => {
        // Never in front of a send (17 Nov): its own fire-and-forget route.
        void markChatSeen(clientId).then((ok) => ok && readRef.current());
      });
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const id = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [clientId, read, refresh, take]);

  const messages = plan?.messages ?? [];
  // The New message(s) line over the first message that was unread as the chat opened (26 Nov, Alex; ChatNewLine).
  const newLine = newLineOf(messages, newFrom);
  // Typing… and Seen (27 Oct, Alex): the client typing shows over the box; Seen under the coach's last message once
  // the client has had the chat open since.
  const theyType = useChatTyping(clientId, "client");
  const typed = useTypingSignal(() => signalChatTyping(clientId));
  const lastOwn = messages.find((m) => m.mine);
  const seenId = lastOwn?.seen ? lastOwn.id : null;
  const avatar = plan?.avatarPath ?? avatarPath;

  // ---- The scroll (25 Oct, Alex: "always defaulted to the last message, or if there are unread new ones, to those"):
  // on opening, the first new message from the client, else the newest; held there while pictures and videos settle,
  // until the coach's own finger or wheel moves it; after that it follows the foot only while the coach is at it.
  const scroller = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const placing = useRef(true);
  const loaded = plan != null;
  useLayoutEffect(() => {
    const el = scroller.current;
    const box = inner.current;
    if (!el || !box) return;
    const place = () => {
      const first = firstUnread.current;
      if (placing.current && first != null) {
        // The New message(s) line over it when it shows, so the line is in sight too.
        const row = el.querySelector<HTMLElement>(".chat-new-line") ?? el.querySelector<HTMLElement>(`[data-mid="${first}"]`);
        if (row) {
          el.scrollTop = el.scrollTop + row.getBoundingClientRect().top - el.getBoundingClientRect().top - 12;
          return;
        }
      }
      if (placing.current || atEnd.current) el.scrollTop = el.scrollHeight;
    };
    const touched = () => {
      placing.current = false;
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(box);
    watch.observe(el);
    el.addEventListener("touchstart", touched, { passive: true });
    el.addEventListener("wheel", touched, { passive: true });
    el.addEventListener("pointerdown", touched, { passive: true });
    el.addEventListener("load", place, true);
    el.addEventListener("loadedmetadata", place, true);
    const timers = [80, 300, 800, 1600].map((ms) => window.setTimeout(place, ms));
    return () => {
      watch.disconnect();
      el.removeEventListener("touchstart", touched);
      el.removeEventListener("wheel", touched);
      el.removeEventListener("pointerdown", touched);
      el.removeEventListener("load", place, true);
      el.removeEventListener("loadedmetadata", place, true);
      timers.forEach(clearTimeout);
    };
  }, [loaded]);
  const [flash, setFlash] = useState<number | null>(null);
  const goTo = (id: number) => {
    const el = scroller.current;
    const row = el?.querySelector<HTMLElement>(`[data-mid="${id}"]`);
    if (!el || !row) return;
    atEnd.current = false;
    el.scrollTo({ top: el.scrollTop + row.getBoundingClientRect().top - el.getBoundingClientRect().top - el.clientHeight / 3, behavior: "smooth" });
    setFlash(id);
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 1600);
  };

  // ---- Writing.
  // The words in the box kept on the phone, and what is sending kept until the server has it (27 Oct, step 2).
  const [text, setText] = useKeptDraft(`coach.${clientId}`);
  const [replying, setReplying] = useState<DraftMessage | null>(null);
  const [editing, setEditing] = useState<DraftMessage | null>(null);
  const { outbox: queued, send: queue, retry } = useChatOutbox<DraftMessage>(clientId, "coach", refresh);
  const outbox = queued.filter((o) => !landed(o, messages.filter((m) => m.mine)));
  const [sendingFile, setSendingFile] = useState(false);
  // A pick never sends (4 Nov, Alex): it waits over the box, already going up, until the arrow (ChatAttachment.tsx).
  const att = useChatAttachment(clientId);
  const [sendingAtt, setSendingAtt] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const grow = () => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
    el.style.overflowY = el.scrollHeight > 132 ? "auto" : "hidden";
  };
  const resetBox = () => {
    setText("", !editing);
    requestAnimationFrame(grow);
  };

  const send = async () => {
    const words = text.trim();
    const picked = editing ? null : att.current;
    if (picked) return void sendPicked(words, picked.nonce);
    if (!words) return;
    setError(null);
    if (editing) {
      const m = editing;
      setEditing(null);
      resetBox();
      if (words === m.text) return;
      try {
        await editChatMessageAction(clientId, m.id, words, true);
        await refresh();
      } catch {
        setError("Not saved. Check the connection and try again.");
      }
      return;
    }
    // On screen at once, faint until the server has it (21 Oct: answer fast).
    queue(words, { replyTo: replying?.id ?? null, quote: replying, after: Math.max(0, ...messages.map((m) => m.id)) });
    setReplying(null);
    resetBox();
    atEnd.current = true;
    box.current?.focus();
  };
  // The file picked and the words as one message, as a file with a caption always went (4 Nov, Alex). The arrow waits
  // for the upload begun at the pick; the row and the words stay until the server has it, so nothing is lost. Its
  // one-time key makes a second tap after a lost answer post it once.
  const sendPicked = async (words: string, nonce: string) => {
    if (sendingAtt || att.current?.status === "refused") return;
    setError(null);
    setSendingAtt(true);
    const fd = new FormData();
    fd.set("clientId", String(clientId));
    fd.set("text", words);
    fd.set("nonce", nonce);
    fd.set("quiet", "1");
    if (replying) fd.set("replyTo", String(replying.id));
    try {
      // An upload that failed or was refused says so on its own row (`Not uploaded. Tap to try again`, or the server's
      // words), so nothing more is said here.
      const { upload, poster } = await att.take();
      fd.set("upload", upload);
      if (poster) fd.set("poster", new File([poster], "poster.jpg", { type: "image/jpeg" }));
    } catch {
      setSendingAtt(false);
      return;
    }
    try {
      await postChatMessage(fd);
    } catch {
      setError(NOT_SENT);
      setSendingAtt(false);
      return;
    }
    att.clear();
    setText((t) => (t.trim() === words ? "" : t));
    requestAnimationFrame(grow);
    setReplying(null);
    setSendingAtt(false);
    atEnd.current = true;
    await refresh();
  };
  // A voice message goes as it stops (it never waits over the box).
  const sendFile = async (file: File) => {
    setError(null);
    setSendingFile(true);
    const fd = new FormData();
    fd.set("clientId", String(clientId));
    fd.set("text", "");
    fd.set("file", file);
    fd.set("quiet", "1");
    // Its one-time key (6 Nov): sent again after a dropped signal, it is not posted twice.
    fd.set("nonce", newOnceKey());
    if (replying) fd.set("replyTo", String(replying.id));
    try {
      // The file goes ahead to the server's disk; the send carries its handle (4 Nov, Alex: memory).
      await postChatMessage(await uploadFirstOrThrow(await withVideoFrame(fd, file), "chat", clientId));
      setReplying(null);
      atEnd.current = true;
      await refresh();
    } catch {
      setError(NOT_SENT);
    }
    setSendingFile(false);
  };
  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await refresh();
    } catch {
      setError("Not saved. Check the connection and try again.");
    }
  };

  // ---- Holding a message opens its sheet; a right click too, on a computer.
  const [menuFor, setMenuFor] = useState<DraftMessage | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // The client chat's small menu beside the message (25 Oct, Alex: "why are we doing the same shit differently?"): up
  // from the message, or down when it sits near the top of the screen. Goes on a tap elsewhere or Escape.
  const [menuDown, setMenuDown] = useState(false);
  const menuBox = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!menuFor) return;
    const away = (e: PointerEvent) => {
      if (!menuBox.current?.contains(e.target as Node)) {
        setMenuFor(null);
        setConfirmDelete(false);
      }
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenuFor(null);
      setConfirmDelete(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [menuFor]);
  // Holding the message (or a right click on a computer) opens it: one mechanism with the client's chat (useHoldPress).
  const { bind: bindHold, held } = useHoldPress({ ignore: ".cph-menu" });
  const openMenu = (m: DraftMessage, el?: Element | null) => {
    setConfirmDelete(false);
    setMenuDown((el?.getBoundingClientRect().top ?? 400) < 320);
    setMenuFor(m);
  };
  const pressHandlers = (m: DraftMessage) => bindHold((el) => openMenu(m, el));
  const closeMenu = () => {
    setMenuFor(null);
    setConfirmDelete(false);
  };

  const [viewer, setViewer] = useState<string | null>(null);
  const [gallery, setGallery] = useState(false);
  // A video or photo they sent, reviewed on the recorder (25 Oct, Alex).
  const [reviewing, setReviewing] = useState<DraftMessage | null>(null);
  const reviewable = (m: DraftMessage) => !m.mine && (m.media?.type === "video" || m.media?.type === "image");

  // ---- Oldest first, a label over each day; Today and Yesterday in words.
  const now = new Date();
  const today = dayMonth(now);
  now.setDate(now.getDate() - 1);
  const yesterday = dayMonth(now);
  const days: { day: string; items: DraftMessage[] }[] = [];
  for (const m of [...messages].reverse()) {
    const last = days[days.length - 1];
    const day = dayOf(m.when);
    if (last && last.day === day) last.items.push(m);
    else days.push({ day, items: [m] });
  }
  const dayLabel = (d: string) => (d === today ? "Today" : d === yesterday ? "Yesterday" : d);
  const pinned = messages.filter((m) => m.pinned);
  const [pinAt, setPinAt] = useState(0);
  const pinShown = pinned.length ? pinned[pinAt % pinned.length] : null;

  const kb = useKeyboardInset();

  const messageMenu = (m: DraftMessage) => (
    <span data-back-layer className={`cm-menu-list right${menuDown ? " down" : ""}`} role="menu" onClick={(e) => e.stopPropagation()}>
      {confirmDelete ? (
        <>
          <span className="cm-menu-ask">Delete for both of you?</span>
          <button type="button" role="menuitem" onClick={() => setConfirmDelete(false)}>
            Cancel
          </button>
          <button
            type="button"
            role="menuitem"
            className="danger"
            onClick={() => {
              closeMenu();
              void act(() => deleteChatMessageAction(clientId, m.id, true));
            }}
          >
            Delete
          </button>
        </>
      ) : (
        <>
          <span className="cm-menu-reacts" role="group" aria-label="React">
            {REACTIONS.map((e) => {
              const on = m.reactions?.coach === e;
              return (
                <button
                  key={e}
                  type="button"
                  className={`mr-pick${on ? " on" : ""}`}
                  aria-pressed={on}
                  aria-label={`React ${e}`}
                  onClick={() => {
                    closeMenu();
                    void act(() => reactToMessageAction(clientId, m.id, on ? null : e, true));
                  }}
                >
                  {e}
                </button>
              );
            })}
          </span>
          {reviewable(m) && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setReviewing(m);
                closeMenu();
              }}
            >
              Review
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setEditing(null);
              setReplying(m);
              closeMenu();
              setTimeout(() => box.current?.focus(), 0);
            }}
          >
            Reply
          </button>
          {m.text && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void navigator.clipboard?.writeText(m.text).catch(() => {});
                closeMenu();
              }}
            >
              Copy
            </button>
          )}
          {m.mine && m.text && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setReplying(null);
                setEditing(m);
                setText(m.text, false);
                closeMenu();
                setTimeout(() => {
                  grow();
                  box.current?.focus();
                }, 0);
              }}
            >
              Edit
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              closeMenu();
              void act(() => pinMessageAction(clientId, m.id, !m.pinned, true));
            }}
          >
            {m.pinned ? "Unpin" : "Pin"}
          </button>
          {m.mine && (
            <button type="button" role="menuitem" className="danger" onClick={() => setConfirmDelete(true)}>
              Delete
            </button>
          )}
        </>
      )}
    </span>
  );

  const bubble = (m: DraftMessage) => (
    <div key={m.id} data-mid={m.id} className={`cph-msg ${m.mine ? "mine" : "theirs"}${flash === m.id ? " flash" : ""}`}>
      <div
        className={`cph-bubble${m.media && !m.text ? " bare" : ""}${m.media?.type === "image" || m.media?.type === "video" ? " visual" : ""}`}
        {...pressHandlers(m)}
      >
        {m.replyTo && (
          <button type="button" className={`cph-quote${m.replyTo.mine ? " mine" : ""}`} onClick={() => goTo(m.replyTo!.id)}>
            <b>{m.replyTo.mine ? "You" : first}</b>
            <span>{m.replyTo.text}</span>
          </button>
        )}
        {/* What the message is about, as a small title only (25 Oct, Alex: "we keep the coach app simple"): the phone has no
            Training or Nutrition to open, so it says what it refers to and opens nothing; the laptop opens it. */}
        {m.link && (
          <span className={`cph-link${m.link.gone ? " gone" : ""}`}>
            <Icon name="link" small />
            <span>
              <Facts parts={m.link.label.split(" · ")} />
            </span>
          </span>
        )}
        {m.media && <Media media={m.media} voice={{ face: m.mine ? plan?.coachAvatarPath ?? null : avatar, name: m.mine ? "You" : first, mine: m.mine }} onOpen={(src) => !held.current && setViewer(src)} />}
        {m.text && <span className="cph-text">{m.text}</span>}
        <span className="cph-meta">
          {m.pinned && <Icon name="pin" small size={11} />}
          {m.edited && "Edited "}
          {timeOf(m.when)}
          {/* Its menu in a tap, as the client's chat has it (25 Oct, Alex): react, reply, and the rest. Holding still works. */}
          <span className="cm-menu cph-menu" ref={menuFor?.id === m.id ? menuBox : undefined} onPointerDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={`cph-chev${menuFor?.id === m.id ? " open" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                if (menuFor?.id === m.id) closeMenu();
                else openMenu(m, e.currentTarget);
              }}
              aria-label="More for this message"
              aria-expanded={menuFor?.id === m.id}
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
            {menuFor?.id === m.id && messageMenu(m)}
          </span>
        </span>
      </div>
      {(m.reactions?.client || m.reactions?.coach) && (
        <span className="cph-reacts">
          {m.reactions?.client && <span title={`${first}'s reaction`}>{m.reactions.client}</span>}
          {m.reactions?.coach && (
            <button type="button" onClick={() => void act(() => reactToMessageAction(clientId, m.id, null, true))} aria-label={`Take your ${m.reactions.coach} off`}>
              {m.reactions.coach}
            </button>
          )}
        </span>
      )}
    </div>
  );

  return (
    <section className="cph-thread" style={{ bottom: kb }} aria-label={`Chat with ${name || "client"}`}>
      <header className="cph-thread-head">
        <button data-back type="button" className="cph-icon-btn" onClick={onBack} aria-label="Back to the chats">
          <Icon name="back" size={22} />
        </button>
        <Avatar name={name || "?"} src={avatar} size={34} />
        {/* The name, and under it when they were last in the app (4 Nov, Alex: as WhatsApp); its line's room always
            kept (while the thread loads, and empty when they have never been in since), so the name never moves. */}
        <div className="cph-thread-who">
          <h1>{name}</h1>
          <LastActive at={plan?.lastActiveAt} className="cph-thread-active" keepRoom />
        </div>
        <button type="button" className="cph-icon-btn quiet" onClick={() => setGallery(true)} aria-label="Photos, videos and files in this chat">
          <Icon name="photo" />
        </button>
      </header>
      {pinShown && (
        <button
          type="button"
          className="cph-pinbar"
          onClick={() => {
            goTo(pinShown.id);
            setPinAt((i) => (i + 1) % Math.max(1, pinned.length));
          }}
        >
          <Icon name="pin" small />
          <span>{quoteOf(pinShown) || pinShown.link?.label}</span>
          {pinned.length > 1 && (
            <em>
              {(pinAt % pinned.length) + 1}/{pinned.length}
            </em>
          )}
        </button>
      )}

      <div
        ref={scroller}
        className="cph-thread-scroll"
        onClick={dismissKeyboardOnTap}
        onScroll={(e) => {
          // Only the coach's own scrolling decides it; a placed one never does.
          if (placing.current) return;
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        <div ref={inner} className="cph-thread-inner">
          {plan == null ? null : (
            days.map((d) => (
              <div key={d.day} className="cph-day">
                <span className="cph-day-label">{dayLabel(d.day)}</span>
                {d.items.map((m) => [newLine?.id === m.id ? <ChatNewLine key={`new-${m.id}`} count={newLine.count} /> : null, bubble(m), seenId === m.id && outbox.length === 0 ? <span key={`seen-${m.id}`} className="cph-seen">Seen</span> : null])}
              </div>
            ))
          )}
          {outbox.map((o) => (
            <div key={o.key} className="cph-msg mine">
              <button type="button" className={`cph-bubble out${o.failed ? " failed" : ""}`} disabled={!o.failed} onClick={() => retry(o.key)}>
                {o.quote && (
                  <span className={`cph-quote${o.quote.mine ? " mine" : ""}`}>
                    <b>{o.quote.mine ? "You" : first}</b>
                    <span>{quoteOf(o.quote)}</span>
                  </span>
                )}
                <span className="cph-text">{o.text}</span>
                <span className="cph-meta">{o.failed ? "Not sent. Tap to try again" : "Sending…"}</span>
              </button>
            </div>
          ))}
        </div>
      </div>

      <footer className="cph-compose">
        {theyType && (
          <p className="chat-typing" aria-live="polite">
            {first} is typing<i aria-hidden="true" />
          </p>
        )}
        {error && (
          <p className="cph-error" role="alert">
            {error}
          </p>
        )}
        {sendingFile && <p className="cph-sending">Sending…</p>}
        {(replying || editing) && (
          <div className="cph-replying">
            <span className={`cph-quote static${(editing ?? replying)!.mine ? " mine" : ""}`}>
              <b>{editing ? "Editing" : `Replying to ${replying!.mine ? "yourself" : first}`}</b>
              <span>{quoteOf((editing ?? replying)!)}</span>
            </span>
            <button
              type="button"
              className="cph-icon-btn quiet"
              onClick={() => {
                if (editing) resetBox();
                setEditing(null);
                setReplying(null);
              }}
              aria-label={editing ? "Stop editing" : "Don't reply to it"}
            >
              <Icon name="x" small />
            </button>
          </div>
        )}
        {/* Out of the way while a message is edited (an edit is words alone); back once it is saved or let go. */}
        {!editing && <ChatAttachmentRow att={att} sending={sendingAtt} />}
        <div className="cph-compose-row">
          <button type="button" className="cph-round" onMouseDown={(e) => e.preventDefault()} onClick={() => fileInput.current?.click()} disabled={sendingFile || sendingAtt || !!editing} aria-label="Send a photo, video or file">
            <Icon name="plus" />
            <RingEdge size={40} />
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="image/*,video/*,audio/*,.pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.zip"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              att.pick(f);
              // At a keyboard the box takes it back, so a caption can be typed and Enter sends (4 Nov, review).
              if (!window.matchMedia("(pointer: coarse)").matches) box.current?.focus();
            }}
          />
          <textarea
            ref={box}
            className="cph-box"
            rows={1}
            value={text}
            placeholder={`Message ${first}…`}
            aria-label={`Message ${first}`}
            onChange={(e) => {
              setText(e.target.value, !editing);
              grow();
              if (e.target.value.trim() && !editing) typed();
            }}
            onKeyDown={(e) => {
              // Enter sends on a computer; on a phone it is a new line, and the arrow sends.
              if (e.key === "Enter" && !e.shiftKey && !window.matchMedia("(pointer: coarse)").matches) {
                e.preventDefault();
                void send();
              }
              if (e.key === "Escape" && (replying || editing)) {
                setReplying(null);
                setEditing(null);
              }
            }}
          />
          {text.trim() || (att.current && !editing) ? (
            <button
              type="button"
              className="cph-round ink cph-send"
              onClick={() => void send()}
              disabled={!editing && !!att.current && (sendingAtt || att.current.status === "refused")}
              aria-label={editing ? "Save" : "Send"}
            >
              {editing ? (
                <Icon name="check" />
              ) : (
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
                <path d="M4.5 12h14M13 6.5l5.5 5.5-5.5 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              )}
            </button>
          ) : (
            <VoiceRecordButton className="cph-round cph-mic" onRecorded={(f) => void sendFile(f)} disabled={sendingFile || !!editing} ring={40} />
          )}
        </div>
      </footer>


      {reviewing && reviewing.media && (
        <ChatReview
          clientId={clientId}
          messageId={reviewing.id}
          first={first}
          name={name}
          avatarPath={avatar}
          media={{ kind: reviewing.media.type === "video" ? "video" : "photo", url: reviewing.media.path }}
          words={reviewing.text}
          when={dayLabel(dayOf(reviewing.when))}
          onBack={() => setReviewing(null)}
          onSent={() => {
            atEnd.current = true;
            void refresh();
          }}
        />
      )}
      {gallery && <ChatMediaGallery items={messages.map((m) => ({ id: m.id, who: m.mine ? "You" : first, when: m.when, media: m.media ?? null, text: m.text, about: exerciseOf(m.link?.link, m.link?.label) }))} onShow={goTo} onClose={() => setGallery(false)} />}
      {viewer && (
        <button type="button" className="cph-viewer" onClick={() => setViewer(null)} aria-label="Close the photo">
          {/* eslint-disable-next-line @next/next/no-img-element -- the chat's own upload, served by the app */}
          <img src={viewer} alt="" />
        </button>
      )}
    </section>
  );
}

// A picture shows (tap: big), a video plays behind its poster, a voice message plays in the bubble, a file opens.
function Media({ media, voice, onOpen }: { media: DraftMedia; /** Whose voice message it is (13 Nov): their face on it. */ voice: { face: string | null; name: string; mine: boolean }; onOpen: (src: string) => void }) {
  if (media.type === "video") return <ChatVideo className="cph-video-media" src={media.path} look={media} />;
  if (media.type === "audio") return <VoiceNote src={media.path} face={voice.face ? pic(voice.face, 96) : null} name={voice.name} mine={voice.mine} />;
  if (media.type === "file")
    return (
      <a className="cph-file" href={media.path} target="_blank" rel="noreferrer" download={media.name ?? undefined}>
        <Icon name="file" />
        <span>{media.name ?? "File"}</span>
      </a>
    );
  return (
    <button type="button" className="cph-img" onClick={() => onOpen(sized(media.path, 1080))} aria-label="Open the photo">
      <ChatImage src={media.path} look={media} opens={false} />
    </button>
  );
}

