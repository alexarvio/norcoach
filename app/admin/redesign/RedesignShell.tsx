"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useState, useRef } from "react";
import { useChatStream } from "../../components/useChatStream";
import { usePathname, useSearchParams } from "next/navigation";
import { ChatIcon } from "../../components/icons";
import { OpenChatContext, type OpenChat } from "./ChatPanel";
import { Toaster } from "../../components/ui/toast";
import TrainingDraft, { type CardioMove, type DraftProgram, type Library } from "./training/TrainingDraft";
import NutritionDraft, { type DraftNutrition } from "./nutrition/NutritionDraft";
import MeasurementsDraft, { type DraftMeasurements } from "./measurements/MeasurementsDraft";
import PicturesDraft, { type DraftPictures } from "./pictures/PicturesDraft";
import MeetingsDraft, { type DraftMeetings } from "./meetings/MeetingsDraft";
import PlanDraft, { type DraftPlan } from "./plan/PlanDraft";
import HomeDraft, { type DraftHome } from "./home/HomeDraft";
import NoProgramme from "./training/NoProgramme";
import NoPhase from "./NoPhase";
import MessagesDraft, { type DraftLink, type DraftMessages } from "./messages/MessagesDraft";
import { chatListAction } from "./messages/actions";
import { readChatThread } from "../../components/chatFetch";
import ChatList, { ChatsBack, type DockChat } from "./ChatList";
import InvoicesDraft from "./invoices/InvoicesDraft";
import { useReportHere } from "./RailFrame";
import type { DraftInvoices } from "./loaders";
import { todoRows, type DotTab, type DotTrail } from "./dots";
import { TodoButton, TodoContext, TodoPanel, type TodoHandlers } from "./TodoStrip";
import { useSidePanel } from "./help/sidePanels";
import { useCloseOnEmptyClick } from "./useCloseOnEmptyClick";
import { PopupTabZone, PopupWhoProvider } from "./PopupWho";
import { SHOW_TAB_EVENT } from "./followLink";
import { visitClient, type VisitRoute } from "./visit";
import { forgetPrefetches } from "./RedesignRail";
import { clientScreenOf, clientTab } from "./paths";
import { OPEN_SUPPORT_EVENT } from "./supportOpen";

// The redesign drafts on one page: Training, Nutrition and Measurements all
// loaded, one shown at a time, beside the rail (drawn by the layout since
// 22 Nov, RailFrame: this is the page alone, under its `.rd-frame`).
// A switch is instant and keeps what was typed on the other tab; the
// address follows, so a refresh or a link lands on the tab it names.

const TABS = [
  { key: "home", label: "Home" },
  { key: "plan", label: "Plan" },
  // Lifestyle, Training, Nutrition (20 Oct, Alex), the Plan's lane order.
  { key: "measurements", label: "Lifestyle" },
  { key: "training", label: "Training" },
  { key: "nutrition", label: "Nutrition" },
  { key: "pictures", label: "Shape update" },
  { key: "meetings", label: "Meetings" },
  { key: "invoices", label: "Invoices" },
] as const;
// Messages stopped being a tab (2 Oct): the chat is the panel from the right,
// over any tab. Its address (/admin/redesign/messages) still opens it, on Home.
type PageTab = (typeof TABS)[number]["key"];
export type RedesignTab = PageTab | "messages";
type ChatState = { mounted: boolean; open: boolean; about: DraftLink | null; opened: number; focus: number | null };
/** What the chat panel shows (21 Oct, Alex): this client's thread, every chat, or another client's thread, the page staying put. */
type ChatView = "own" | "list" | "other";
/** Whether the chat is open, across screens: the dock's own key (ChatDock.tsx), so it carries between them too. */
const CHAT_KEPT_KEY = "norcoach:chat-dock";
const CHAT_LIST_POLL_MS = 15000;
const firstOf = (name: string) => name.split(" ")[0];
/** A re-read of the same page (a save's refresh) sends the visit again at most this often: the look moves on a minute at
 *  a time anyway (noteHomeLooked), and the presence board's place is the same. */
const VISIT_AGAIN_MS = 60_000;

// Every tab stays mounted (what was typed on one survives a switch), so a
// page read used to redraw all eight, hidden ones too, after any save: a
// stutter, and scroll and focus moving under the coach's hands. A tab is now
// redrawn only when its own data changed (2 Oct); its callbacks keep one
// identity (show, openChat), so they are left out of the comparison.
const sameData = (a: object, b: object) => {
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return Object.keys({ ...x, ...y }).every((k) => (typeof x[k] === "function" && typeof y[k] === "function") || x[k] === y[k] || JSON.stringify(x[k]) === JSON.stringify(y[k]));
};
const HomeTab = memo(HomeDraft, sameData);
const TrainingTab = memo(TrainingDraft, sameData);
const NutritionTab = memo(NutritionDraft, sameData);
const MeasurementsTab = memo(MeasurementsDraft, sameData);
const PicturesTab = memo(PicturesDraft, sameData);
const MeetingsTab = memo(MeetingsDraft, sameData);
const PlanTab = memo(PlanDraft, sameData);
const InvoicesTab = memo(InvoicesDraft, sameData);

export type RedesignShellProps = {
  clientId: number;
  clientName: string;
  firstName: string;
  /** The coach's weight unit (Settings, Preferences): Training opens in it. The rail carried it before 22 Nov (railBits). */
  units: "kg" | "lbs";
  /** The client's face, for the pop-ups' head (PopupWho). The rail carried it before 22 Nov (railBits). */
  clientPhoto: string | null;
  initialTab: RedesignTab;
  /** The route this page is (home/page.tsx, training/page.tsx…), whatever ?tab= shows: the visit's name on the presence
   *  board, as each page's own render said it before 22 Nov (visitClient). */
  visitRoute: VisitRoute;
  home: DraftHome;
  training: { draft: DraftProgram | null; library: Library; cardioMoves?: CardioMove[]; videos?: { id: number; path: string; name: string; at: string; bytes: number | null }[] };
  nutrition: DraftNutrition;
  measurements: DraftMeasurements;
  pictures: DraftPictures;
  meetings: DraftMeetings;
  plan: DraftPlan;
  messages: DraftMessages;
  invoices: DraftInvoices;
  /** What the coach owes this client, placed (dots.ts): a rust dot on the tab, and down to the thing on it. */
  dots: DotTrail;
};

export default function RedesignShell({ clientId, clientName, firstName, units, clientPhoto, initialTab, visitRoute, home, training, nutrition, measurements, pictures, meetings, plan, messages, invoices, dots }: RedesignShellProps) {
  const pageTab = (t: RedesignTab): PageTab => (t === "messages" ? "home" : t);
  const [tab, setTab] = useState<PageTab>(pageTab(initialTab));
  // The tabs drawn so far for this client (23 Nov, Alex: "0.5 to 1 second while changing screens… from client to
  // client"; live, the browser drew all eight tabs on every switch, seven of them hidden): a tab is drawn the first time
  // it shows and kept from then on, so what was typed on it survives a switch as before; another client starts afresh.
  const [drawn, setDrawn] = useState<{ id: number; tabs: PageTab[] }>(() => ({ id: clientId, tabs: [pageTab(initialTab)] }));
  if (drawn.id === clientId && !drawn.tabs.includes(tab)) setDrawn({ id: clientId, tabs: [...drawn.tabs, tab] });
  const isDrawn = (t: PageTab) => drawn.id === clientId && drawn.tabs.includes(t);
  // The client this page shows, for the rail to mark (a client picked by default has no ?client= to read; RailFrame).
  useReportHere(clientId);
  // The visit (22 Nov): where the coach is (the presence board) and the look Home's Since counts from, written once the
  // page is really on screen, since a rail hover now prefetches it (a render no visit can be told from). Again for another
  // client or route, and on a read of the page from the server (a new `home`, as a save's refresh brings) once a minute
  // has gone (VISIT_AGAIN_MS); a tab switched by the address alone (show) is the same page, as it always was. A plain
  // POST (visit.ts), outside the router's queue of actions and refreshes, so it never holds a save. The ref outlives
  // strict mode's second run of the effect, so that is one visit.
  const sent = useRef<{ key: string; at: number; home: DraftHome } | null>(null);
  useEffect(() => {
    const key = `${clientId}:${visitRoute}`;
    const now = Date.now();
    const was = sent.current;
    // The same page read again (a refresh or a revalidating save): the cache the rail's prefetch times speak of was
    // emptied, so they are forgotten and the next hover records a real fetch (ViewLink's read on landing). Never on mount.
    if (was && was.key === key && was.home !== home) forgetPrefetches();
    if (was && was.key === key && now - was.at < VISIT_AGAIN_MS) {
      sent.current = { ...was, home };
      return;
    }
    sent.current = { key, at: now, home };
    visitClient(clientId, visitRoute);
  }, [clientId, visitRoute, home]);
  // The chat sliding in from the right (ChatPanel.tsx): mounted on first
  // use, then kept, so it slides both ways; `opened` counts the openings,
  // so each one sets what the reply is about (and the message to land on).
  const [chat, setChat] = useState<ChatState>({ mounted: false, open: false, about: null, opened: 0, focus: null });
  const closeChat = () => setChat((c) => ({ ...c, open: false }));
  // The client's To do (24 Nov, Alex: "Build B", B of docs/boards/todo-button-mockup.html): a pop-over under its pill
  // (25 Nov, Alex: docs/boards/todo-popover-mockup.html; was a panel from the right as the chat's), mounted on first use
  // and kept so it fades both ways. One of it, the chat and help at a time: opening one closes the others.
  const [todo, setTodo] = useState<{ mounted: boolean; open: boolean; at: number }>({ mounted: false, open: false, at: 0 });
  const todoPill = useRef<HTMLButtonElement>(null);
  const closeTodo = useCallback(() => setTodo((t) => (t.open ? { ...t, open: false } : t)), []);
  // Rows let go on the screen (the round check, a note read): gone at once, the count with them, while the server lets
  // them go (2 Nov, Alex: "a button to override this").
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
  const onGone = useCallback((keys: string[]) => setGone((g) => new Set([...g, ...keys])), []);
  // A save the server refused brings its rows back (24 Nov, Alex: a failed save never hides a row for good).
  const onBack = useCallback((keys: string[]) => setGone((g) => (keys.some((k) => g.has(k)) ? new Set([...g].filter((k) => !keys.includes(k))) : g)), []);
  // A fresh read that no longer lists a row lets its key go too, so `gone` only ever holds rows still on the page's list
  // (24 Nov, Alex): one owed again later shows again.
  const [seenTodo, setSeenTodo] = useState(dots.todo);
  if (seenTodo !== dots.todo) {
    setSeenTodo(dots.todo);
    const listed = new Set((dots.todo ?? []).flatMap((i) => [i.key, ...(i.keys ?? [])]));
    setGone((g) => ([...g].every((k) => listed.has(k)) ? g : new Set([...g].filter((k) => listed.has(k)))));
  }
  // What each drawn tab does in place for a row (useTodoHandlers), and an action asked of a tab before it was drawn,
  // run once it hands them over (or, failing that, after a moment without).
  const handlers = useRef(new Map<DotTab, TodoHandlers>());
  const parked = useRef<{ tab: DotTab; run: (h: TodoHandlers | undefined) => void; timer: ReturnType<typeof setTimeout> } | null>(null);
  const registerTodo = useCallback((t: DotTab, h: TodoHandlers) => {
    handlers.current.set(t, h);
    const p = parked.current;
    if (p && p.tab === t) {
      parked.current = null;
      clearTimeout(p.timer);
      requestAnimationFrame(() => requestAnimationFrame(() => p.run(h)));
    }
    return () => {
      if (handlers.current.get(t) === h) handlers.current.delete(t);
    };
  }, []);
  const parkTodo = useCallback((t: DotTab, run: (h: TodoHandlers | undefined) => void) => {
    if (parked.current) clearTimeout(parked.current.timer);
    parked.current = null;
    const h = handlers.current.get(t);
    // Two frames, so a tab just brought forward is on screen before its thing is opened and landed on.
    if (h) return void requestAnimationFrame(() => requestAnimationFrame(() => run(h)));
    const timer = setTimeout(() => {
      if (parked.current?.run !== run) return;
      parked.current = null;
      run(handlers.current.get(t));
    }, 1500);
    parked.current = { tab: t, run, timer };
  }, []);
  const handlerOf = useCallback((t: DotTab) => handlers.current.get(t), []);
  // A click on empty space closes it, one on anything with a function doesn't (24 Oct, Alex).
  useCloseOnEmptyClick(chat.open, closeChat);
  // One panel on the right at a time with help too (24 Nov, Alex: docs/boards/help-docked-mockup.html; help/sidePanels.ts).
  useSidePanel("chat", chat.open, closeChat);
  useSidePanel("todo", todo.open, closeTodo);
  const openTodo = () => {
    closeChat();
    // The waits as of now.
    const at = Date.now();
    setTodo((t) => ({ mounted: true, open: t.mounted, at }));
    // In closed first, then open a frame later, so even the first one fades in.
    if (!todo.mounted) requestAnimationFrame(() => requestAnimationFrame(() => setTodo({ mounted: true, open: true, at })));
  };
  // Open stays open (4 Nov, Alex: a click on a week closed it; "if it's open, it stays open"): a week loaded from the
  // server, another tab's screen or the Feed mounts a new page, so whether the chat is open lives in sessionStorage,
  // the same key as the dock's (ChatDock.tsx), and a new screen puts it back in place, no slide.
  const [chatStill, setChatStill] = useState(false);
  const keptRead = useRef(false);
  useEffect(() => {
    let saved: { open?: boolean } | null = null;
    try {
      saved = JSON.parse(window.sessionStorage.getItem(CHAT_KEPT_KEY) ?? "null");
    } catch {}
    keptRead.current = true;
    if (!saved?.open) return;
    const frame = document.querySelector(".rd-frame");
    frame?.setAttribute("data-chat-still", "");
    const t = setTimeout(() => {
      setChatStill(true);
      mountedRef.current = true;
      setChat((c) => ({ ...c, mounted: true, open: true, opened: c.opened + 1 }));
    }, 0);
    const t2 = setTimeout(() => {
      setChatStill(false);
      frame?.removeAttribute("data-chat-still");
    }, 400);
    return () => {
      clearTimeout(t);
      clearTimeout(t2);
      // The frame is the layout's and outlives this page (22 Nov, RailFrame): never leave it still for the pages after.
      frame?.removeAttribute("data-chat-still");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arriving
  }, []);
  // All chats (21 Oct, Alex): the panel can show every chat and another
  // client's thread, so someone else writing is answered without leaving
  // this client's page. This client's thread stays mounted behind (what was
  // typed in it survives); the list asks for itself while the panel is open.
  const [view, setView] = useState<ChatView>("own");
  const [chats, setChats] = useState<DockChat[] | null>(null);
  const [other, setOther] = useState<DockChat | null>(null);
  // The last other client's thread stays mounted behind too (hidden), so a reply half-typed to them survives All chats.
  const [otherThread, setOtherThread] = useState<{ id: number; name: string; plan: DraftMessages } | null>(null);
  const [otherOpened, setOtherOpened] = useState(0);
  const picking = useRef<number | null>(null);
  // When each chat was last left on screen: a dot stays off until something newer.
  const [seenAt, setSeenAt] = useState<Record<number, number>>({});
  // The same function for the life of the page (2 Oct): it reaches every tab
  // through OpenChatContext, and a new one each render redrew them all.
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = chat.mounted;
  }, [chat.mounted]);
  const openChat = useCallback((about?: Parameters<OpenChat>[0], focus: number | null = null) => {
    // Opened from the page (its tab, a reply), it is this client's thread. The To do panel makes way.
    setTodo((t) => (t.open ? { ...t, open: false } : t));
    setView("own");
    picking.current = null;
    const next = (c: ChatState) => ({ mounted: true, open: true, about: about ? { ...about, gone: false } : null, opened: c.opened + 1, focus });
    if (mountedRef.current) setChat(next);
    else {
      // In closed first, then open a frame later, so even the first one slides.
      mountedRef.current = true;
      setChat((c) => ({ ...c, mounted: true }));
      requestAnimationFrame(() => requestAnimationFrame(() => setChat(next)));
    }
  }, []);
  // Support asked for (Help's Message us; supportOpen.ts): the panel open on its list, which shows Support (4 Dec).
  useEffect(() => {
    const onSupport = () => {
      openChat();
      picking.current = null;
      setView("list");
    };
    window.addEventListener(OPEN_SUPPORT_EVENT, onSupport);
    return () => window.removeEventListener(OPEN_SUPPORT_EVENT, onSupport);
  }, [openChat]);
  // Kept for the next screen as it changes (4 Nov), once the saved one has been read, so arriving never wipes it.
  useEffect(() => {
    if (!keptRead.current) return;
    try {
      window.sessionStorage.setItem(CHAT_KEPT_KEY, JSON.stringify({ open: chat.open, chat: chat.open ? clientId : null }));
    } catch {}
  }, [chat.open, clientId]);
  // The chat tab's dot: the chat reads its own thread now, not the page, so
  // opening it clears the dot here, until a newer message from the client.
  const newestFromClient = messages.messages.find((m) => !m.mine)?.id ?? null;
  const [seenNewest, setSeenNewest] = useState<number | null>(null);
  // Seen only while this client's own thread is on screen (not All chats, not another client's thread).
  if (chat.open && view === "own" && seenNewest !== newestFromClient) setSeenNewest(newestFromClient);
  const chatDot = !!messages.unread && seenNewest !== newestFromClient;
  const panelRef = useRef<HTMLElement>(null);
  // Every chat, asked for on opening and every 15 s while open (as the thread polls).
  const pullChats = useCallback(() => {
    chatListAction()
      .then(setChats)
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!chat.open) return;
    pullChats();
    const id = setInterval(pullChats, CHAT_LIST_POLL_MS);
    return () => clearInterval(id);
  }, [chat.open, pullChats]);
  // In real time (27 Oct, Alex): All chats moves as messages come in, while the panel is open.
  useChatStream(chat.open ? "all" : null, pullChats, 400);
  const inOther = view === "other" && other != null && otherThread?.id === other.id;
  const shownId = view === "own" ? clientId : inOther ? other.id : null;
  const isUnread = (c: DockChat) => c.unread && (c.last?.at ?? 0) > (seenAt[c.id] ?? 0);
  const othersUnread = (chats ?? []).filter((c) => c.id !== shownId && isUnread(c)).length;
  const toChatList = () => {
    if (shownId != null) setSeenAt((s) => ({ ...s, [shownId]: Date.now() }));
    picking.current = null;
    setView("list");
    pullChats();
  };
  const pickChat = async (c: DockChat) => {
    setSeenAt((s) => ({ ...s, [c.id]: Date.now() }));
    if (c.id === clientId) {
      picking.current = null;
      setView("own");
      // The list goes, so the keyboard lands in this client's box (no `opened` bump: that would reset the link set).
      requestAnimationFrame(() => panelRef.current?.querySelector<HTMLTextAreaElement>(".rd-chatview.own .rm-box")?.focus({ preventScroll: true }));
      return;
    }
    // The thread kept behind shows at once, with its reply and link, and takes the keyboard; what is new comes in under it.
    const kept = otherThread?.id === c.id;
    picking.current = c.id;
    setOther(c);
    setView("other");
    if (kept) requestAnimationFrame(() => panelRef.current?.querySelector<HTMLTextAreaElement>(".rd-chatview.other .rm-box")?.focus({ preventScroll: true }));
    const plan = await readChatThread<DraftMessages>(c.id, "coach", { from: "laptop" });
    if (picking.current !== c.id) return;
    if (kept) {
      if (plan) setOtherThread({ id: c.id, name: c.name, plan });
      return;
    }
    if (!plan) {
      // Not theirs to open (or the call failed): back on the list.
      setOther(null);
      return;
    }
    setOtherThread({ id: c.id, name: c.name, plan });
    // A new thread lands on its newest message with the box ready.
    setOtherOpened((n) => n + 1);
  };
  // The page makes room beside the open chat (messages.css, `.rd-frame[data-chat="open"]`): the frame is the layout's
  // now (22 Nov, RailFrame), so the page sets it there, as the chat dock does (ChatDock.tsx). Left as it is on leaving:
  // the next page's shell or dock sets it again as it arrives, putting a chat kept open back in place.
  useEffect(() => {
    const frame = document.querySelector(".rd-frame");
    if (!frame) return;
    if (chat.open) frame.setAttribute("data-chat", "open");
    else frame.removeAttribute("data-chat");
  }, [chat.open]);
  // Open, it stays open (9 Oct): across tabs, through clicks on the page.
  // Only Escape and its own X close it. The page makes room beside it (the
  // rd-frame attribute below), so nothing sits behind it.
  useEffect(() => {
    if (!chat.open) return;
    // An Escape something else already used (a menu in the panel, the phone's screen picker) closes that alone.
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role=dialog]") && closeChat();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chat.open]);
  // Another client: land where the address says (Home from the rail), never on the last client's tab.
  const [seenClient, setSeenClient] = useState(clientId);
  if (seenClient !== clientId) {
    setSeenClient(clientId);
    setTab(pageTab(initialTab));
    setDrawn({ id: clientId, tabs: [pageTab(initialTab)] });
    setChat({ mounted: false, open: false, about: null, opened: 0, focus: null });
    setTodo({ mounted: false, open: false, at: 0 });
    setGone(new Set());
    setView("own");
    setOther(null);
    // The page's client now: their thread is the page's own, never a second copy behind it.
    setOtherThread((t) => (t?.id === clientId ? null : t));
  }
  // Another of this client's tabs asked by the address (24 Nov): every tab is one page now (tabs/page.tsx), so a link to
  // another tab (a to-do row, a phase's Open, the Feed) arrives as a new initialTab, not a new page. A save's refresh
  // after the shell's own switch asks for the tab already showing, which changes nothing; one asked before a switch and
  // landing after it is older than the address, and is left alone.
  const pathname = usePathname();
  const [seenTab, setSeenTab] = useState(initialTab);
  if (seenTab !== initialTab) {
    setSeenTab(initialTab);
    if (initialTab !== "messages" && clientScreenOf(pathname)?.tab === initialTab) setTab(pageTab(initialTab));
  }
  // The address asks for the chat: /messages, or ?chat=<message> from the
  // feed or Home (the page under it is what the message is about). It opens
  // once, on that message, and the ask leaves the address.
  const params = useSearchParams();
  const askedChat = params.get("chat");
  const wantChat = askedChat != null || initialTab === "messages";
  const handledAsk = useRef<string | null>(null);
  const askKey = wantChat ? `${clientId}:${askedChat ?? "tab"}` : null;
  useEffect(() => {
    if (!askKey || askKey === handledAsk.current) return;
    handledAsk.current = askKey;
    openChat(null, Number(askedChat) || null);
    if (askedChat != null) {
      const url = new URL(window.location.href);
      url.searchParams.delete("chat");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once an ask
  }, [askKey]);
  // Each tab keeps its own place on the page: leaving one remembers how far
  // down it was, coming back puts it there (a new one opens at the top).
  const scrolls = useRef<Partial<Record<PageTab, number>>>({});
  // The tab showing, for show(): it keeps one identity per client, so Home's
  // copy of it is never a stale one.
  const tabRef = useRef(tab);
  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);
  // The scroll a tab just picked goes back to, set before the browser paints it (show below).
  const restoreTo = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (restoreTo.current == null) return;
    window.scrollTo(0, restoreTo.current);
    restoreTo.current = null;
  }, [tab]);
  const show = useCallback(
    (asked: RedesignTab) => {
      // "Messages" (Home's events) is the chat, over the tab that is open.
      if (asked === "messages") {
        openChat();
        return;
      }
      const t = asked;
      scrolls.current[tabRef.current] = window.scrollY;
      tabRef.current = t;
      // Its own scroll goes back before the tab is first drawn (the layout effect below), never a frame after it: drawn
      // first at the last tab's scroll, the tabs jumped as the scroll caught up (5 Dec, Alex: switching from Home "the nav
      // bar… ticks a bit… not in the same position always"). Once more a frame on, for a tab whose height came in late.
      restoreTo.current = scrolls.current[t] ?? 0;
      setTab(t);
      requestAnimationFrame(() => window.scrollTo(0, scrolls.current[t] ?? 0));
      // The address follows as /clients/<id>/<tab> (24 Nov, Alex: the addresses; was ?tab= on the route mounted, 9 Oct).
      // Every tab is one page (tabs/page.tsx), so the next refresh (any save revalidates) reads this same page again;
      // when each tab was a route of its own, a path changed under a mounted page remounted the shell on that refresh:
      // the chat closed and the tab snapped back. Other tabs' query (week, programme, phase) stays out of the address.
      // The hairline preview's ?look= stays (19 Oct): a reload kept the tab but lost the look.
      const look = new URLSearchParams(window.location.search).get("look");
      window.history.replaceState(null, "", clientTab(t, clientId, look ? `?look=${encodeURIComponent(look)}` : ""));
    },
    [clientId, openChat]
  );
  const openTab = useCallback((t: string) => show(t as RedesignTab), [show]);
  // A link followed inside the admin (followLink.ts) to this screen's own route brings its tab forward, the link setting
  // the address itself (11 Nov: one on Training with Nutrition showing landed behind it, unseen).
  useEffect(() => {
    const onShow = (e: Event) => {
      const t = (e as CustomEvent<string>).detail as PageTab;
      if (!t || t === tabRef.current) return;
      scrolls.current[tabRef.current] = window.scrollY;
      tabRef.current = t;
      setTab(t);
    };
    window.addEventListener(SHOW_TAB_EVENT, onShow);
    return () => window.removeEventListener(SHOW_TAB_EVENT, onShow);
  }, []);
  // A track with no phase and nothing set up yet opens on one button,
  // "Create a … phase" (NoPhase). Anything already there (targets, logs,
  // metrics) keeps the usual screen, phase or not.
  const hasPhase = (track: string) => plan.phases.some((p) => p.track === track);
  const noMacros = (m: { protein: number | null; carbs: number | null; fats: number | null }) => m.protein == null && m.carbs == null && m.fats == null;
  const nutritionBlank = !hasPhase("nutrition") && noMacros(nutrition.training) && noMacros(nutrition.rest) && nutrition.waterL == null && !nutrition.note.trim() && nutrition.supplements.length === 0 && nutrition.logged.days.length === 0;
  // A metric line with no phase and nothing logged is no lifestyle set up (22 Oct, Alex: "has to be completely empty").
  // The dot trail's rows for the tabs (Lifestyle's check-ins read theirs) and the handing over of what each tab does in
  // place, one object per read of the page.
  const todoValue = useMemo(() => ({ clientId, items: dots.todo ?? [], register: registerTodo }), [clientId, dots.todo, registerTodo]);
  // The To do's rows and its count (24 Nov, Alex: "Build B"): every row the strips showed, on every tab, less those let go.
  const owed = useMemo(() => todoRows(dots, gone), [dots, gone]);
  // Nothing owed any more: the pill goes, and the panel with it.
  if (todo.open && owed.length === 0) setTodo((t) => ({ ...t, open: false }));
  const measurementsBlank =!hasPhase("lifestyle") && measurements.daily.periods.length === 0 && measurements.weekly.periods.length === 0 && (measurements.monthly?.periods.length ?? 0) === 0 && measurements.notes.length === 0;
  return (
    <OpenChatContext.Provider value={openChat}>
    <TodoContext.Provider value={todoValue}>
    <>
      <div className="rd-page">
        {/* The tabs, then the client's To do at their end (24 Nov, Alex: B of docs/boards/todo-button-mockup.html), beside
            the tabs' track and never inside it (SlidePills takes each child of the track as a tab). */}
        <div className="rd-navrow">
          <nav className="rd-nav" aria-label="Redesign drafts">
            {TABS.map((t) => (
              <button key={t.key} type="button" className={t.key === tab ? "on" : ""} data-label={t.label} aria-current={t.key === tab ? "page" : undefined} onClick={() => show(t.key)}>
                {t.label}
                {/* Something owed on this tab (22 Oct, Alex: the dot trail from the rail's number down to the thing). */}
                {dots.tabs.includes(t.key as DotTab) && <i className="rd-due rd-nav-due" role="img" aria-label="needs you" />}
              </button>
            ))}
          </nav>
          {owed.length > 0 && <TodoButton anchor={todoPill} count={owed.length} open={todo.open} onClick={() => (todo.open ? closeTodo() : openTodo())} />}
        </div>
        <PopupWhoProvider id={clientId} name={clientName} photo={clientPhoto}>
        <PopupTabZone tab="home" hidden={tab !== "home"}>
          {isDrawn("home") && (
            <>
          {/* Keyed per client: Home's own state (What counts, rows marked read, the filter) is one client's. */}
          <HomeTab key={clientId} clientId={clientId} firstName={firstName} home={home} onOpenTab={openTab} dueUnlock={dots.unlock} />
            </>
          )}
        </PopupTabZone>
        <PopupTabZone tab="training" hidden={tab !== "training"}>
          {isDrawn("training") && (
            <>
          {training.draft ? (
            <TrainingTab key={training.draft.id} clientId={clientId} firstName={firstName} lbsFirst={units === "lbs"} program={training.draft} library={training.library} cardioMoves={training.cardioMoves} coachVideos={training.videos} dots={dots} />
          ) : hasPhase("training") ? (
            <NoProgramme clientId={clientId} firstName={firstName} />
          ) : (
            <NoPhase clientId={clientId} firstName={firstName} track="training" plan={plan} />
          )}
            </>
          )}
        </PopupTabZone>
        <PopupTabZone tab="nutrition" hidden={tab !== "nutrition"}>
          {isDrawn("nutrition") && (
            <>
          {nutritionBlank ? <NoPhase clientId={clientId} firstName={firstName} track="nutrition" plan={plan} /> : <NutritionTab key={`${clientId}:${nutrition.id}`} clientId={clientId} firstName={firstName} plan={nutrition} dueFood={dots.food} />}
            </>
          )}
        </PopupTabZone>
        <PopupTabZone tab="measurements" hidden={tab !== "measurements"}>
          {isDrawn("measurements") && (
            <>
          {measurementsBlank ? <NoPhase clientId={clientId} firstName={firstName} track="lifestyle" plan={plan} /> : <MeasurementsTab key={`${clientId}:${measurements.id}`} clientId={clientId} firstName={firstName} plan={measurements} />}
            </>
          )}
        </PopupTabZone>
        <PopupTabZone tab="pictures" hidden={tab !== "pictures"}>
          {isDrawn("pictures") && (
            <>
          <PicturesTab clientId={clientId} firstName={firstName} plan={pictures} />
            </>
          )}
        </PopupTabZone>
        <PopupTabZone tab="meetings" hidden={tab !== "meetings"}>
          {isDrawn("meetings") && (
            <>
          <MeetingsTab clientId={clientId} firstName={firstName} plan={meetings} />
            </>
          )}
        </PopupTabZone>
        <PopupTabZone tab="plan" hidden={tab !== "plan"}>
          {isDrawn("plan") && (
            <>
          <PlanTab clientId={clientId} firstName={firstName} plan={plan} />
            </>
          )}
        </PopupTabZone>
        <PopupTabZone tab="invoices" hidden={tab !== "invoices"}>
          {isDrawn("invoices") && (
            <>
          <InvoicesTab clientId={clientId} firstName={firstName} clientName={clientName} plan={invoices} />
            </>
          )}
        </PopupTabZone>
        </PopupWhoProvider>
      </div>
      {/* The chat's tab on the window's right edge, on every screen of a
          client: it slides the chat out. A dot while there is something from
          them not opened yet. */}
      {/* It stays out while the chat is open (12 Oct), on the panel's edge, and closes it. */}
      {/* The chat's tab alone (19 Nov, Alex: the client's phone tab under it taken out, "leaving only the chat"). */}
      <button
        type="button"
        className={`rd-chattab${chat.open ? " open" : ""}`}
        onClick={() => (chat.open ? closeChat() : openChat())}
        aria-label={chat.open ? "Close the chat" : `Chat with ${firstName}${chatDot ? ", new message" : ""}`}
        title={chat.open ? "Close the chat" : `Chat with ${firstName}`}
        aria-expanded={chat.open}
      >
        <ChatIcon />
        {chatDot && <i className="rd-chattab-dot" aria-hidden="true" />}
      </button>
      {chat.mounted && (
        <aside ref={panelRef} className={`rd-chatpanel rd-chatdock${chat.open ? " open" : ""}${chatStill ? " still" : ""}`} aria-label={view === "own" ? `Chat with ${firstName}` : inOther ? `Chat with ${firstOf(other.name)}` : "Chats"} aria-hidden={!chat.open} inert={chat.open ? undefined : true}>
          <div className="rd-panelpart">
          {/* All chats (21 Oct, Alex): the list, or a way back to it over a thread. */}
          {view === "own" || inOther ? (
            <ChatsBack unread={othersUnread} onClick={toChatList} />
          ) : (
            // Mounted only from ‹ All chats: the keyboard lands in its search.
            <ChatList chats={chats} title={view === "other" && other ? `Opening ${firstOf(other.name)}…` : "Chats"} here={clientId} isUnread={isUnread} onPick={(c) => void pickChat(c)} onClose={closeChat} autoFocus />
          )}
          <div className="rd-chatview own" hidden={view !== "own"}>
            <MessagesDraft clientId={clientId} firstName={firstName} plan={messages} active={chat.open && view === "own"} panel={{ about: chat.about, opened: chat.opened, onClose: closeChat, focus: chat.focus }} />
          </div>
          {otherThread && otherThread.id !== clientId && (
            <div className="rd-chatview other" hidden={!inOther}>
              <MessagesDraft key={otherThread.id} clientId={otherThread.id} firstName={firstOf(otherThread.name)} plan={otherThread.plan} active={chat.open && inOther} panel={{ about: null, opened: otherOpened, onClose: closeChat, focus: null }} />
            </div>
          )}
          </div>
        </aside>
      )}
      {/* The client's To do under its pill (25 Nov, Alex: docs/boards/todo-popover-mockup.html), over the page: it never
          makes room, so nothing moves. */}
      {todo.mounted && (
        <PopupWhoProvider id={clientId} name={clientName} photo={clientPhoto}>
          <TodoPanel open={todo.open} now={todo.at} onClose={closeTodo} clientId={clientId} clientName={clientName} items={owed} tab={tab} show={show} handler={handlerOf} park={parkTodo} onGone={onGone} onBack={onBack} units={units} anchor={todoPill} />
        </PopupWhoProvider>
      )}
      <Toaster />
    </>
    </TodoContext.Provider>
    </OpenChatContext.Provider>
  );
}
