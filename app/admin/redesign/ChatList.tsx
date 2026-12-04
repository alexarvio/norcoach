"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeftIcon, SearchIcon } from "../../components/icons";
import ChatLastLine from "../../components/ChatLastLine";
import { dayMonth } from "../../lib/dayMonth";
import { pic } from "../../lib/pic";
import type { DockChat } from "./loaders";
import type { CoachSupportData } from "../../lib/supportTickets";
import { loadCoachSupportAction } from "../../lib/supportActions";
import { CoachSupport, supportUnreadOf } from "./settings/SupportSection";
import { keepChatTab, OPEN_SUPPORT_EVENT, readChatTab, type ChatTab } from "./supportOpen";

// Every chat this coach has, newest word first: the dock's list on the
// screens without a client (12 Oct), and since 21 Oct (Alex) the chat
// panel's All chats on a client's screens too, so someone else writing is
// a tap away without leaving the page. One row a client: the face, the
// name, the last line in grey, when, and a dot while what they wrote is
// unread. The client the page is on wears a ring, as the rail marks them.
// Since 4 Dec (Alex: docs/boards/support-in-chats-mockup.html) a Clients |
// Support capsule under the title: Support is the coach's tickets with
// Norcoach (SupportSection's CoachSupport), its count Norcoach's lines not
// read; the one showing is kept for the browser tab (supportOpen.ts).

export type { DockChat };

/** The time today, else the day as day/month numerals. */
export function chatWhen(at: number, now: Date): string {
  const d = new Date(at);
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return dayMonth(d);
}

export default function ChatList({ chats, title, here = null, isUnread, onPick, autoFocus = false }: { chats: DockChat[] | null; title: string; /** The client the page is on. */ here?: number | null; isUnread: (c: DockChat) => boolean; onPick: (c: DockChat) => void; onClose: () => void; /** Mounted in place of a thread (‹ All chats): the keyboard lands in the search, not on the page behind. */ autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const search = useRef<HTMLInputElement>(null);
  // The panel is drawn in the browser alone (mounted on its first open), so the kept tab is read as it mounts.
  const [tab, setTabState] = useState<ChatTab>(() => (typeof window === "undefined" ? "clients" : readChatTab()));
  const [support, setSupport] = useState<CoachSupportData | null>(null);
  const setTab = (t: ChatTab) => {
    keepChatTab(t);
    setTabState(t);
  };
  useEffect(() => {
    if (autoFocus && tab === "clients") search.current?.focus({ preventScroll: true });
    loadCoachSupportAction().then(setSupport, () => setSupport((s) => s ?? { tickets: [], lines: [] }));
    const onOpen = () => setTabState("support");
    window.addEventListener(OPEN_SUPPORT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SUPPORT_EVENT, onOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);
  const supportUnread = supportUnreadOf(support);
  const tabs = (
    <div className="rd-dock-tabs" data-slide="" role="tablist" aria-label="Chats">
      <button type="button" role="tab" aria-selected={tab === "clients"} className={tab === "clients" ? "on" : ""} onClick={() => setTab("clients")}>
        Clients
      </button>
      <button type="button" role="tab" aria-selected={tab === "support"} className={tab === "support" ? "on" : ""} onClick={() => setTab("support")}>
        Support
        {supportUnread > 0 && (
          <span className="rd-dock-tabn" aria-label={`${supportUnread} unread`}>
            {supportUnread}
          </span>
        )}
      </button>
    </div>
  );
  if (tab === "support")
    return support ? (
      <CoachSupport data={support} setData={setSupport} tabs={tabs} />
    ) : (
      <div className="rd-dock-list">
        <header className="rd-head rd-dock-head">
          <div className="rd-head-main">
            <span className="rd-eyebrow">Chat</span>
            <h1 className="rd-title">Support</h1>
          </div>
        </header>
        {tabs}
      </div>
    );
  const needle = q.trim().toLowerCase();
  const shown = (chats ?? []).filter((c) => !needle || c.name.toLowerCase().includes(needle));
  const now = new Date();
  return (
    <div className="rd-dock-list">
      <header className="rd-head rd-dock-head">
        <div className="rd-head-main">
          <span className="rd-eyebrow">Chat</span>
          <h1 className="rd-title">{title}</h1>
        </div>
      </header>
      {tabs}
      {/* The one search shape (16 Nov, Alex, the audit: §6), the rail's and the Library's: the magnifier, then the words. */}
      <label className="rd-dock-search">
        <SearchIcon />
        <input ref={search} type="search" value={q} placeholder="Search clients" aria-label="Search clients" onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="rd-dock-rows">
        {chats == null ? null : shown.length === 0 ? (
          <p className="rd-dock-empty">{needle ? "No match" : "None yet"}</p>
        ) : (
          shown.map((c) => {
            const unread = isUnread(c);
            const isHere = c.id === here;
            return (
              <button key={c.id} type="button" className={`rd-dock-row${unread ? " unread" : ""}${isHere ? " here" : ""}`} onClick={() => onPick(c)} aria-current={isHere ? "page" : undefined} title={isHere ? "On this page" : undefined}>
                <span className="rd-dock-avatar" aria-hidden="true">
                  {c.avatarPath ? (
                    // eslint-disable-next-line @next/next/no-img-element -- the client's own upload, served by the app
                    <img src={pic(c.avatarPath, 96)} alt="" loading="lazy" decoding="async" />
                  ) : (
                    c.name.charAt(0).toUpperCase()
                  )}
                </span>
                <span className="rd-dock-main">
                  <span className="rd-dock-top">
                    <b>{c.name}</b>
                    <span className="rd-dock-when">{c.last ? chatWhen(c.last.at, now) : ""}</span>
                  </span>
                  <span className="rd-dock-bottom">
                    <small>
                      <ChatLastLine last={c.last} />
                    </small>
                    {unread && <i className="rd-dock-dot" role="img" aria-label="Unread" />}
                  </span>
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

/** Back to the list, over a thread; the count is the other chats with something unread. */
export function ChatsBack({ unread, onClick }: { unread: number; onClick: () => void }) {
  return (
    <button type="button" className="rd-dock-back" onClick={onClick} aria-label={unread ? `All chats, ${unread} unread` : "All chats"}>
      <ChevronLeftIcon />
      All chats
      {unread > 0 && <span className="rd-dock-back-n">{unread}</span>}
    </button>
  );
}
