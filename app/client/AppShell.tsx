"use client";

import { ownTab } from "../lib/tabMemory";
import { RESUME_KEY, TAB_COOKIE, TAB_KEY } from "../lib/appMemory";
import { ReactNode, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition, type CSSProperties, type SyntheticEvent } from "react";
import { brandVars } from "../lib/brandColour";
import { QUIET_COOKIE } from "../lib/quietLoad";
import { pic } from "../lib/pic";
import "./gyms.css";
import "./locked.css";
import { appLockNowAction } from "../lib/appLockActions";
import { useRouter } from "next/navigation";
import { markCoachNotesReadAction, markNotificationReadAction } from "../lib/actions";
import { useWorkoutOutboxRunner } from "../components/workoutOutbox";
import { useLiveActivitySync } from "./useLiveActivitySync";
import { liveEnd, type LiveNow } from "../lib/liveActivity";
import type { NotificationCategory } from "../lib/notificationTypes";
import { goalItemId } from "../lib/weightGoal";
import { logoutAction } from "../lib/auth-actions";
import { BrandLogo } from "../components/BrandLogo";
import { NotifBell } from "./NotifBell";
import { CalendarIcon, CameraIcon, ChevronLeftIcon, GearIcon, HeartIcon, MenuIcon, ChatIcon, ReceiptIcon } from "../components/icons";
import CheckInScreen, { CheckInProps } from "./CheckInScreen";
import PreviewBar from "./PreviewBar";
import ProgressPicturesScreen, { type ProgressPicturesProps, warmShapeUpdateBanner } from "./ProgressPicturesScreen";
import CoachCardScreen from "./CoachCardScreen";
import { HealthAutoSync } from "./HealthSync";
import MarkAnchor from "./MarkAnchor";
import StableInset from "./StableInset";
import { NativePush } from "./NativePush";
import { NativeStatusBar } from "./NativeStatusBar";
import { useKeyboardReveal } from "./keyboard";
import CoachMessagesScreen, { type CoachMessagesProps } from "./CoachMessagesScreen";
import EventsScreen from "./events/EventsScreen";
import type { HomeEvents } from "./EventsCard";
import type { FoodDiaryProps } from "./FoodDiaryScreen";
import MeetingsScreen, { type MeetingsProps } from "./meetings/MeetingsScreen";
import InvoicesScreen, { type InvoicesProps } from "./InvoicesScreen";
import type { CoachProfileView } from "../lib/coachProfileView";
import {
  CheckInProvider,
  CoachIdentityProvider,
  CoachProvider,
  FocusRefProvider,
  TabActiveProvider,
  LinkProvider,
  MessagesProvider,
  NavigateProvider,
  NotificationsProvider,
  PhotosProvider,
  BackProvider,
  MeetingsProvider,
  EventsProvider,
  TrainingFocusProvider,
  FoodFocusProvider,
  TabShownProvider,
  type FoodFocus,
  type TrainingFocus,
} from "./CheckInContext";
import type { LinkView, MessageAbout } from "../lib/messageLinks";
import { Bars } from "./Bars";
import NotifPopup, { useLastInStamp, type PopupNote } from "./NotifPopup";
import VideoReplySheet, { type VideoReplyView } from "./VideoReplySheet";
import { workoutArrivalAction } from "../lib/liveSessionActions";
import { listenWorkoutArrive } from "../lib/workoutArrive";
import { CallLayer, CallProvider } from "./call/CallLayer";
import LockCallJoin from "./call/LockCallJoin";
import type { ClientCallRooms } from "./call/types";

/** The app locked until the coach's first phase goes live, or they open it (19 Nov, Alex: B of
    docs/boards/locked-app-mockup.html; lib/appLock.ts). */
export type AppLockView = { coachFirst: string; coachName: string; business: string | null; avatarPath: string | null };
// The blur lifting as it opens, on the fold's curve (locked.css).
const LOCK_LIFT_MS = 600;
// Read again this often while it is locked, besides on coming back to the front.
const LOCK_POLL_MS = 20_000;

export type AppTab = {
  id: string;
  label: string;
  icon: ReactNode;
  content: ReactNode;
  footer?: ReactNode;
  /** The tab draws its own banner (Training, Nutrition): the top bar floats
      over it, see-through until the page scrolls, then off-white. */
  bare?: boolean;
  /** The banner is dark, so the see-through top bar is white. */
  darkBanner?: boolean;
};

type PushView = "notifications" | "checkin" | "photos" | "coach" | "messages" | "meetings" | "invoices" | "settings" | "events" | null;
// The screen on top kept on the phone as the app leaves the screen, to open on again (17 Nov; RESUME_KEY, lib/appMemory.ts,
// forgotten on the sign-in page, so signing in always lands on Home).
const RESUME_MS = 10 * 60 * 1000;
const RESUMABLE = new Set<PushView>(["notifications", "checkin", "photos", "messages", "meetings", "invoices", "settings", "events"]);
/** The screens the coach's phone preview can be asked for (21 Oct): the three tabs, and the pushed screens. */
export type PhoneScreen = "home" | "training" | "nutrition" | "checkin" | "photos" | "messages" | "meetings" | "invoices" | "events";
const PHONE_TABS = new Set<string>(["home", "training", "nutrition"]);
/** What the admin's panel posts to the preview: a screen to show, or to read the page again after a save. */
export type PhoneMessage = { norcoach: "phone"; screen?: PhoneScreen; refresh?: boolean };
// Taps, keys and form posts stop at the frame in the preview; the wheel still scrolls.
const stopEvent = (e: SyntheticEvent) => {
  e.preventDefault();
  e.stopPropagation();
};

// The active bottom tab lives in sessionStorage, not just React state. A full
// page load — a form that posts before hydration finishes on a slow phone, a
// pull-to-refresh, the home-screen app being reopened — would otherwise drop
// the client back on Home mid-workout. Read through useSyncExternalStore so
// the server render and the first client render agree (first tab), then the
// remembered tab applies (TAB_KEY, lib/appMemory.ts; forgotten on the sign-in page).
// The pushed food diary was kept across a reload under this key; the diary is the Nutrition tab now (12 Nov), whose
// tab memory brings it back, so the key is only cleared.
const OLD_PUSH_KEY = "ironline.client.push";
const TAB_EVENT = "ironline:tab";
// The tab, for the server (page.tsx reads it): TAB_COOKIE, lib/appMemory.ts.

// Whose tab it is: kept as "{client}:{tab}", only the signed-in client's own read back (lib/tabMemory.ts).
let tabOwner: number | null = null;
function readTab(): string | null {
  try {
    return ownTab(window.sessionStorage.getItem(TAB_KEY), tabOwner);
  } catch {
    return null;
  }
}

function subscribeTab(onChange: () => void) {
  window.addEventListener(TAB_EVENT, onChange);
  return () => window.removeEventListener(TAB_EVENT, onChange);
}

function writeTab(id: string) {
  try {
    window.sessionStorage.setItem(TAB_KEY, `${tabOwner}:${id}`);
  } catch {
    /* blocked storage: the tab still switches for this page */
  }
  // And in a cookie for this visit, so a reload is drawn on this tab by the
  // server instead of Home first and then this one.
  try {
    document.cookie = `${TAB_COOKIE}=${encodeURIComponent(`${tabOwner}:${id}`)}; path=/; samesite=lax`;
  } catch {}
  window.dispatchEvent(new Event(TAB_EVENT));
}

// Top bar is the brand plus a single notifications bell (not a per-tab
// greeting). Chat is deliberately absent: it's cut from the first beta, so
// the bell is the only header action and Notifications is the only pushed
// view besides the check-in flow.
/** What a phone push asks the app to open (24 Oct): a notification, as the list would open it, or a meeting reminder's call. */
export type Arrival =
  | { notificationId: number; category: NotificationCategory; actionTab: string | null; actionRef: number | null; link: LinkView | null }
  | { meetingId: number }
  /** A "still going" reminder (19 Nov, Alex): into the workout while it runs, as the resume pill; once over, its overview. */
  | { workoutDayId: number; week: number; live: boolean; /** The lock-screen pill's Finish (19 Nov, Alex: C): its wrap-up open. */ finish?: boolean }
  /** A call's link, /client?call=<id> (3 Dec, Alex: docs/calls-plan.md): its lobby, over the lock too (CallLayer). */
  | { callId: number };

export default function AppShell({
  clientName,
  tabs,
  notificationsContent,
  hasCoachUpdate,
  unreadNotifications = 0,
  clientId,
  checkIn,
  photos,
  coachMessages,
  helpEmail = "",
  coachProfile = null,
  coachAvatarPath = null,
  clientAvatarPath = null,
  foodDiary = null,
  meetings = null,
  invoices = null,
  initialPush = null,
  arrival = null,
  initialTab = null,
  preview = null,
  readOnly = false,
  settingsContent = null,
  chatUnread = false,
  events = null,
  brand = {},
  liveNow = null,
  lock = null,
  popup = null,
  callRooms = null,
}: {
  /** The calls with a room this client can join from the app (3 Dec, Alex: docs/calls-plan.md, phase 1a; page.tsx
      clientCallRooms). Null with rooms off, for a coach looking at the app and in the coach's phone preview: nothing of
      the call layer then. */
  callRooms?: ClientCallRooms | null;
  /** A push's notification as the pop-up (19 Nov, Alex: A of docs/boards/notification-popup-mockup.html): the one tapped,
      then the other unread ones that buzzed (app/lib/notifPopup.ts). Null in the coach's preview and while locked. */
  popup?: PopupNote[] | null;
  /** Locked (19 Nov, Alex: B of docs/boards/locked-app-mockup.html): Home blurred under the coach's face and Message
      {First}; null when open, and always in the coach's preview. */
  lock?: AppLockView | null;
  /** The session going, for the lock-screen pill (19 Nov, Alex; useLiveActivitySync); null in the coach's preview. */
  liveNow?: LiveNow | null;
  /** The client's coach's brand (19 Nov, Alex; lib/brandMark.ts coachBrand): their banner or business name where
      NORCOACH is, their colour on the main pills. Nothing set, the app as it was. `mark` only in the coach's phone
      preview: the client's coach's faint mark, as the client sees it. */
  brand?: { color?: string; banner?: string; bannerRatio?: number; businessName?: string; mark?: string };
  /** The client's events, for the Events screen (8 Oct); null, no screen. */
  events?: HomeEvents | null;
  /** Settings, opened from the burger (7 Oct: the chat took its place on the bottom nav). */
  settingsContent?: ReactNode;
  /** Something from the coach in the chat not yet read: the dot on the Messages tab. */
  chatUnread?: boolean;
  /** The coach's phone preview (21 Oct), in the admin's panel: the app as the client sees it, read-only. Nothing can be
      tapped and nothing is written (no read marks, no tab memory, no push or health sync); the admin says which screen
      to show and when to read the page again (PhoneMessage). */
  readOnly?: boolean;
  /** A coach looking at this client's app: whose it is, and the others to switch to. */
  preview?: { current: { id: number; name: string }; clients: { id: number; name: string }[] } | null;
  clientName: string;
  tabs: AppTab[];
  notificationsContent: ReactNode;
  hasCoachUpdate?: boolean;
  /** How many notifications are unread: the bell carries the number (28 Nov). */
  unreadNotifications?: number;
  clientId: number;
  checkIn: CheckInProps;
  photos: ProgressPicturesProps;
  /** The coach's one-way messages, read from Home's card or a notification. */
  coachMessages: CoachMessagesProps;
  /** Where the menu's Help row writes to: the coach's email. */
  helpEmail?: string;
  /** The client's coach, opened from the Account tab's Coach row. */
  coachProfile?: CoachProfileView | null;
  /** The coach's profile picture, in front of anything they wrote. */
  coachAvatarPath?: string | null;
  /** The client's own photo from Settings (9 Oct): on the Events rows they added. */
  clientAvatarPath?: string | null;
  /** Today's food diary (the Nutrition tab draws it): its meal pictures are fetched ahead. */
  foodDiary?: FoodDiaryProps | null;
  /** Every call with the coach: to come and past, for the Meetings screen. */
  meetings?: MeetingsProps | null;
  /** The coach's invoices that reached the client; null, none yet (the menu leaves the row out). */
  invoices?: InvoicesProps | null;
  /** A screen to open on arrival: a lock-screen notification's link (/client?open=invoices), or the preview's screen. */
  initialPush?: Exclude<PhoneScreen, "home" | "training" | "nutrition"> | null;
  /** What a phone push asks to open (24 Oct): its notification, done as a tap on it in the list does, or a call. */
  arrival?: Arrival | null;
  /** The tab the client was on (its cookie), so the server draws that one. */
  initialTab?: string | null;
}) {
  if (!readOnly) tabOwner = clientId;
  // A colour of the coach's own (not today's ink): the client's own chat bubbles take it, white words on it (19 Nov,
  // Alex: option C). Ink or none, they stay the neutral tint they are.
  const brandOn = !!brand.color && brand.color !== "#141a24";
  // Locked (19 Nov, Alex: B): what the page said, until a read again says it is open; then the sheet drops and the blur
  // lifts (`lifting`) before it goes. Once open it stays open (app_opened_at, lib/appLock.ts).
  const [lockNow, setLockNow] = useState<AppLockView | null>(readOnly ? null : lock);
  const [lifting, setLifting] = useState(false);
  const [lockSeen, setLockSeen] = useState(lock);
  if (!readOnly && lockSeen !== lock) {
    setLockSeen(lock);
    if (lock) {
      setLockNow(lock);
      setLifting(false);
    } else if (lockNow) setLifting(true);
  }
  // While locked only the chat and Settings open over it (and nothing a link or a resumed screen asks for).
  const lockedOut = (v: PushView) => !!lockNow && !!v && v !== "messages" && v !== "settings";
  const storedTab = useSyncExternalStore(subscribeTab, readTab, () => initialTab);
  // The keyboard, one source for the app (--kb and kb-open on <html>), and the field being typed in kept in sight.
  useKeyboardReveal(!readOnly);
  // The preview keeps its tab to itself: the coach's own tab memory (storage, cookie) is the coach's.
  const [ownTab, setOwnTab] = useState(initialTab);
  const tabNow = readOnly ? ownTab : storedTab;
  // Locked, Home is what lies under the blur, whichever tab was last (19 Nov, Alex: B).
  const activeId = lockNow && tabs.some((t) => t.id === "home") ? "home" : tabNow && tabs.some((t) => t.id === tabNow) ? tabNow : tabs[0]?.id;
  const setActiveId = (id: string) => {
    // A tab comes back at its top (11 Nov, Alex: "defaulted to always be at the top"): the one left goes back up while it
    // is still showing, since a hidden box can't be scrolled.
    if (id !== activeId) {
      const left = activeId ? scrollers.current[activeId] : null;
      if (left) left.scrollTop = 0;
    }
    if (readOnly) setOwnTab(id);
    else writeTab(id);
  };
  // Pushed views start closed on a reload, since they hang off something on the tab underneath.
  useEffect(() => {
    try {
      window.sessionStorage.removeItem(OLD_PUSH_KEY);
    } catch {
      /* blocked storage: nothing kept there */
    }
  }, []);
  // A pushed screen opens only when this client has it (no invoices, no Invoices).
  // Today's meal pictures and the saved meals' fetched ahead (10 Nov, Alex: as the chat's), a moment after the app is up, so
  // the food diary opens on them.
  const mealPictures = foodDiary && !readOnly ? [...new Set([...foodDiary.meals.map((m) => m.picture), ...foodDiary.saved.map((s) => s.picture)].filter((p): p is string => !!p))].slice(0, 24).join("\n") : "";
  useEffect(() => {
    if (!mealPictures) return;
    const t = setTimeout(() => {
      for (const p of mealPictures.split("\n")) new window.Image().src = pic(p, 1080);
    }, 1200);
    return () => clearTimeout(t);
  }, [mealPictures]);
  const canPush = (v: PushView) => !lockedOut(v) && !(v === "invoices" && !invoices) && !(v === "meetings" && !meetings) && !(v === "events" && !events);
  const [chosenPush, setChosenPush] = useState<PushView | undefined>(initialPush && canPush(initialPush) ? initialPush : undefined);
  // The link has done its job: a reload opens the app as usual. (The preview keeps its address: it is read again in place.)
  // Arriving on the chat (a message's lock-screen notification, 21 Oct) reads it, as opening it from the nav does.
  useEffect(() => {
    if (!initialPush || readOnly) return;
    window.history.replaceState(null, "", "/client");
    if (initialPush === "messages") void markCoachNotesReadAction(clientId).catch(() => {});
  }, [initialPush, readOnly, clientId]);
  const pushView: PushView = chosenPush ?? null;
  // Back where it was (17 Nov, Alex: shape update → the camera → back, and the app "reloads itself again… goes to the
  // home screen"): the app reloads onto a new build as it comes back, and the phone can drop it from memory while the
  // camera is open. The screen on top is kept on the phone with when the app left the screen; a load within ten minutes
  // of that opens on it again, and without the opening (the quiet cookie, read by page.tsx and loading.tsx).
  useLayoutEffect(() => {
    if (readOnly || initialPush) return;
    try {
      const raw = window.localStorage.getItem(RESUME_KEY);
      if (!raw) return;
      const r = JSON.parse(raw) as { owner: number; push: PushView; at: number };
      if (r.owner !== clientId || !r.push || Date.now() - r.at > RESUME_MS) return;
      if (!RESUMABLE.has(r.push) || !canPush(r.push) || (r.push === "settings" && !settingsContent)) return;
      setChosenPush(r.push);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on loading
  }, []);
  const pushNow = useRef(pushView);
  pushNow.current = pushView;
  useEffect(() => {
    if (readOnly) return;
    const keep = () => {
      try {
        window.localStorage.setItem(RESUME_KEY, JSON.stringify({ owner: clientId, push: pushNow.current, at: Date.now() }));
      } catch {}
    };
    const away = () => {
      if (document.visibilityState !== "hidden") return;
      keep();
      document.cookie = `${QUIET_COOKIE}=1; path=/; max-age=${RESUME_MS / 1000}; samesite=lax`;
    };
    document.addEventListener("visibilitychange", away);
    window.addEventListener("pagehide", keep);
    return () => {
      document.removeEventListener("visibilitychange", away);
      window.removeEventListener("pagehide", keep);
    };
  }, [readOnly, clientId]);
  // The workout's saves kept on the phone go from here (7 Nov, workoutOutbox.ts): on opening, the signal back, the app
  // back in front. Never in the coach's phone preview: there nothing is read, shown or sent.
  useWorkoutOutboxRunner(clientId, !readOnly);
  // The session going on the phone's lock screen (19 Nov, Alex): the client's own app alone, never a coach looking.
  useLiveActivitySync(clientId, !readOnly && coachMessages.viewerIsClient, liveNow);
  // The event Events opens on, from a notification (10 Oct); cleared when the screen closes.
  const [eventFocus, setEventFocus] = useState<number | null>(null);
  const openEventsAt = events
    ? (eventId?: number) => {
        setEventFocus(eventId ?? null);
        setPushView("events");
      }
    : null;
  // The call Meetings opens on, from a notification (10 Oct); cleared when the screen closes.
  const [meetingFocus, setMeetingFocus] = useState<number | null>(null);
  const openMeetingsAt = meetings
    ? (meetingId?: number) => {
        setMeetingFocus(meetingId ?? null);
        setPushView("meetings");
      }
    : null;
  const setPushView = (v: PushView) => {
    if (lockedOut(v)) return;
    setChosenPush(v);
  };
  // The coach's profile opened from Settings goes back to Settings.
  // Which check-in section to land on, set by whichever due item opened it.
  const [checkInSection, setCheckInSection] = useState("daily");
  // … and, from a coach's message about one day, week or month of it, that one (21 Oct).
  const [checkInPeriod, setCheckInPeriod] = useState<string | null>(null);
  const openCheckIn = (section: string, period: string | null = null) => {
    setCheckInSection(section);
    setCheckInPeriod(period);
    setPushView("checkin");
  };
  // The burger's drawer. A row closes it and then does its thing.
  const [menuOpen, setMenuOpen] = useState(false);
  const go = (then: () => void) => {
    setMenuOpen(false);
    then();
  };
  // Opening the coach's feed reads every message, so the bell clears.
  const [, startTransition] = useTransition();
  // Opened from an exercise in the workout: the next message is about it.
  const [messageAbout, setMessageAbout] = useState<MessageAbout | null>(null);
  // Read here the moment the chat opens (17 Nov): the dot stays off while the page as a whole is read again, and comes
  // back only for a message the page says came in since.
  const [chatReadHere, setChatReadHere] = useState(false);
  const [unreadSeen, setUnreadSeen] = useState(chatUnread);
  if (unreadSeen !== chatUnread) {
    setUnreadSeen(chatUnread);
    if (!chatUnread) setChatReadHere(false);
  }
  const openMessages = (about?: MessageAbout) => {
    setMessageAbout(about && "link" in about ? about : null);
    setPushView("messages");
    // The client reading them, not a coach looking.
    if (readOnly) return;
    setChatReadHere(true);
    startTransition(() => {
      markCoachNotesReadAction(clientId);
    });
  };
  // Every tab opened stays mounted, hidden while another shows, each with its
  // own scroll: switching back finds it as it was left, with no entrance
  // animations replaying and no carousel, week or open session reset. It is
  // rebuilt only when a link sends the client to something inside it.
  const [visited, setVisited] = useState<string[]>(() => (activeId ? [activeId] : []));
  if (activeId && !visited.includes(activeId)) setVisited([...visited, activeId]);
  const [rebuilt, setRebuilt] = useState<Record<string, number>>({});
  const scrollers = useRef<Record<string, HTMLElement | null>>({});
  // Shape update's banner photo, fetched once the page has loaded so it never competes with Home's own pictures, and
  // there the moment the screen opens (4 Nov, Alex).
  useEffect(() => {
    const warm = () => setTimeout(warmShapeUpdateBanner, 300);
    if (document.readyState === "complete") {
      const t = warm();
      return () => clearTimeout(t);
    }
    let t: ReturnType<typeof setTimeout> | undefined;
    const onLoad = () => (t = warm());
    window.addEventListener("load", onLoad, { once: true });
    return () => {
      window.removeEventListener("load", onLoad);
      if (t) clearTimeout(t);
    };
  }, []);
  // The phone's timezone, for the server: Home's greeting and a call's time
  // are drawn in it from the first paint instead of changing a moment later.
  // A new zone (12 Nov, Alex: landing in Tokyo with a call on Sunday) reads the page again, so what the server words in
  // it (a notification's time, the greeting) follows at once; checked again each time the app comes back to the front.
  useEffect(() => {
    if (readOnly) return;
    const check = () => {
      try {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (!zone) return;
        const had = document.cookie.split("; ").find((c) => c.startsWith("ironline_tz="))?.slice("ironline_tz=".length);
        if (had === encodeURIComponent(zone)) return;
        document.cookie = `ironline_tz=${encodeURIComponent(zone)}; path=/; max-age=31536000; samesite=lax`;
        if (had) router.refresh();
      } catch {}
    };
    check();
    const back = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
    // Once; router is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Which row the tab we're switching to should open on arrival, set only by
  // a notification's deep link and cleared by any ordinary nav tap.
  const [focusRef, setFocusRef] = useState<number | null>(null);
  // The invoice a notification opened Invoices on.
  const [invoiceFocus, setInvoiceFocus] = useState<number | null>(null);
  // With a link into Training: the week to land on and the exercise to open.
  const [trainingFocus, setTrainingFocus] = useState<TrainingFocus | null>(null);
  // Where a link into Nutrition lands: its day and meal (12 Nov, Alex: Nutrition is the food diary).
  const [foodFocus, setFoodFocus] = useState<FoodFocus | null>(null);
  // With a link to a sheet of pictures: the sheet to open.
  const [photosPeriod, setPhotosPeriod] = useState<string | null>(null);
  const active = tabs.find((t) => t.id === activeId) ?? tabs[0];
  // Whether the tab has scrolled off its top, which turns a banner tab's
  // see-through top bar solid. A new tab starts at the top.
  const [scrolled, setScrolled] = useState(false);
  const clearBar = !!active?.bare && !scrolled;
  // Over Home's dark the bar turns solid as the page scrolls, by how far it has (29 Nov, Alex: back at the top "the
  // transition from white to green is sudden"): --bar-fade from 0 at the top to 1 a bar's height down, written on the
  // header as the finger moves, no render (globals.css, "Home's bar follows the scroll").
  const headerRef = useRef<HTMLElement>(null);
  const fadeBar = (top: number) => headerRef.current?.style.setProperty("--bar-fade", String(Math.min(1, Math.max(0, top) / 56)));
  useEffect(() => {
    fadeBar(scrollers.current[activeId]?.scrollTop ?? 0);
  });

  const goToTab = (tab: string, ref?: number, focus?: TrainingFocus, keep = false) => {
    // Not a tab: the invoice notification opens the Invoices screen.
    if (tab === "invoices") {
      if (invoices) {
        // On that invoice (24 Oct, Alex: a link lands on its thing).
        setInvoiceFocus(ref ?? null);
        setPushView("invoices");
      }
      return;
    }
    // Settings left the bottom nav for the burger (7 Oct): a notification about it still gets there, on its row
    // (24 Oct, Alex: the id never reached it). Reports, which landed here, are gone (18 Nov, Alex).
    if (tab === "settings") {
      if (settingsContent) {
        setFocusRef(ref ?? null);
        setPushView("settings");
      }
      return;
    }
    // The coach's note on the lifestyle phase (21 Oct) sits at the top of the check-in.
    if (tab === "checkin") {
      openCheckIn("daily");
      return;
    }
    if (!tabs.some((t) => t.id === tab)) return;
    // Already there (26 Nov, Alex: the lock-screen pill made the workout on screen "jump, like a little glitch"): only
    // the focus moves, the tab and what is open in it stay as they are.
    if (keep) {
      setFocusRef(ref ?? null);
      setTrainingFocus(focus ?? null);
      return;
    }
    setScrolled(false);
    setPushView(null);
    setActiveId(tab);
    setFocusRef(ref ?? null);
    setTrainingFocus(focus ?? null);
    setFoodFocus(null);
    // Sent to something inside it: that tab comes up fresh, at its top.
    setRebuilt((r) => ({ ...r, [tab]: (r[tab] ?? 0) + 1 }));
  };

  // A coach message's link: straight to the thing it is about, from Home's
  // card or the messages feed. One that can no longer open does nothing.
  // Opened from the chat, Back comes back to the chat instead of the tab
  // underneath: this names the screen that should (a session in Training
  // carries it in its focus instead).
  const [chatReturn, setChatReturn] = useState<"checkin" | "photos" | "nutrition" | null>(null);
  const openLink = (view: LinkView) => {
    if (view.gone) return;
    const l = view.link;
    const fromChat = pushView === "messages";
    const returnTo = (v: NonNullable<typeof chatReturn>) => setChatReturn(fromChat ? v : null);
    switch (l.kind) {
      case "session":
      case "exercise":
        setChatReturn(null);
        goToTab("training", l.dayId, { week: view.week, exercise: l.kind === "exercise" ? l.assignmentId : null, fromChat });
        return;
      case "nutrition":
        goToTab("nutrition");
        returnTo("nutrition");
        return;
      case "food":
        // Nutrition is the diary (12 Nov, Alex): it comes up fresh on the day, the meal open, lit. Set after goToTab,
        // which clears it.
        goToTab("nutrition");
        setFoodFocus({ date: l.date, meal: l.meal ?? null });
        returnTo("nutrition");
        return;
      case "checkin":
        openCheckIn(l.section, l.period ?? null);
        returnTo("checkin");
        return;
      case "photos":
        setPhotosPeriod(l.period ?? null);
        setPushView("photos");
        returnTo("photos");
        return;
    }
  };
  // A phone push's arrival (24 Oct, Alex: a push lands on its thing): once, what a tap on its notification does, then
  // the address goes back to plain /client so a reload opens the app as usual.
  const arrived = useRef(false);
  // The pop-up (19 Nov, Alex: A): View reads that one alone and lands on it; Close reads none. Either way it and the
  // rest go, the rest staying unread in the bell. Never while locked (the locked sheet stays) or in the preview.
  const [popupNotes, setPopupNotes] = useState<PopupNote[] | null>(readOnly || lock ? null : popup);
  const [watchingReply, setWatchingReply] = useState<VideoReplyView | null>(null);
  useLastInStamp(!readOnly);
  useEffect(() => {
    if (!arrival || readOnly || arrived.current) return;
    arrived.current = true;
    const t = setTimeout(() => {
      window.history.replaceState(null, "", "/client");
      // A call's link (3 Dec, Alex): the call layer opens its lobby itself (CallProvider's arriveAt), over the lock too.
      if ("callId" in arrival) return;
      // Locked (19 Nov, Alex: B): only a message from the coach opens, on the chat; the rest waits for the app.
      if (lockNow) {
        if ("notificationId" in arrival && (arrival.actionTab === "chat" || arrival.actionTab === "video")) openMessages();
        return;
      }
      if ("meetingId" in arrival) {
        openMeetingsAt?.(arrival.meetingId);
        return;
      }
      if ("workoutDayId" in arrival) {
        goToTab("training", arrival.workoutDayId, { week: arrival.week, exercise: null, resume: arrival.live, ...(arrival.live && arrival.finish ? { finish: true } : {}) });
        return;
      }
      // The pop-up holds it (19 Nov, Alex: A): nothing read or opened until View.
      if (popupNotes?.length && popupNotes[0].id === arrival.notificationId) return;
      void markNotificationReadAction(arrival.notificationId).catch(() => {});
      openNote(arrival);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arriving
  }, []);
  // The lock-screen pill tapped while the app is open (21 Nov, Alex: "pressing on the pill… makes the whole app refresh"):
  // NativeLinks sends its ?workout= here instead of loading the page again, and the workout opens in place as the page's
  // arrival does (its week and whether it still runs read from the server; with no signal, the week on screen and into it).
  const goToTabNow = useRef(goToTab);
  goToTabNow.current = goToTab;
  const lockedNow = useRef(lockNow);
  lockedNow.current = lockNow;
  const tabNowRef = useRef(activeId);
  tabNowRef.current = activeId;
  useEffect(() => {
    if (readOnly) return;
    return listenWorkoutArrive((d) => {
      if (lockedNow.current) return;
      // That workout already on screen (the client locked the phone mid-session): it stays exactly as it was, never
      // drawn again (26 Nov, Alex: "the app screen jumps"); Finish still opens its wrap-up over it.
      let onScreen = false;
      try {
        const v = JSON.parse(window.sessionStorage.getItem("ironline.client.session-view") ?? "null") as { dayId?: number; screen?: string } | null;
        onScreen = tabNowRef.current === "training" && pushNow.current == null && v?.dayId === d.workout && v?.screen === "workout";
      } catch {}
      if (onScreen && !d.finish) return;
      const open = (week: number | null, live: boolean) =>
        goToTabNow.current("training", d.workout, { week, exercise: null, resume: live, ...(live && d.finish ? { finish: true } : {}) }, onScreen);
      workoutArrivalAction(clientId, d.workout)
        .then((r) => {
          if (r) open(r.week, r.live);
        })
        .catch(() => open(null, true));
    });
  }, [readOnly, clientId]);
  // What a tap on a notification opens, as the bell list does: its exact thing, else its screen.
  function openNote(n: { category: NotificationCategory; actionTab: string | null; actionRef: number | null; link: LinkView | null; videoReply?: VideoReplyView | null }) {
    const { category, actionTab, actionRef, link } = n;
    if (link && !link.gone) openLink(link);
    // A video reply plays in its sheet, as in the list (the pop-up's View); a push straight in opens the chat, as before.
    else if (actionTab === "video" && n.videoReply) setWatchingReply(n.videoReply);
    else if (actionTab === "chat" || actionTab === "video") openMessages();
    else if (category === "event_added" || category === "event_changed") openEventsAt?.(actionRef ?? undefined);
    // A weight goal (2 Nov, Alex): the Events screen on the goal's row, as a tap in the list does.
    else if (category === "weight_goal") openEventsAt?.(actionRef != null ? goalItemId(actionRef) : undefined);
    else if (category === "meeting_booked" || category === "meeting_changed" || category === "meeting_notes") openMeetingsAt?.(actionRef ?? undefined);
    else if (category === "checkin_comment") openCheckIn("daily");
    else if (actionTab) goToTab(actionTab, actionTab === "training" ? undefined : actionRef ?? undefined);
  }
  const viewPopupNote = (n: PopupNote) => {
    setPopupNotes(null);
    void markNotificationReadAction(n.id).catch(() => {});
    openNote(n);
  };
  const backToChat = () => {
    setChatReturn(null);
    setMessageAbout(null);
    setPushView("messages");
  };
  // Back on a pushed screen: to the chat when that is where it came from.
  const backFrom = (v: NonNullable<typeof chatReturn>) => () => (chatReturn === v ? backToChat() : setPushView(null));

  // The preview, told by the admin's panel which screen to show (it follows the coach's tab), and to read the page
  // again after a save: in place, so the screen keeps its scroll. Only from this site's own pages.
  const router = useRouter();
  // Locked (19 Nov, Alex: B): read again on coming back to the front and every 20 s; open, the page is read again so
  // Home holds the plan, the sheet drops and the blur lifts.
  const locked = !!lockNow && !lifting && !readOnly;
  useEffect(() => {
    if (!locked) return;
    let gone = false;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      appLockNowAction()
        .then((r) => {
          if (gone || !r) return;
          // Only an explicit open lifts it (19 Nov, Alex): a read with no session says nothing.
          if (r.open) {
            setLifting(true);
            return;
          }
          const l = r.lock;
          // Still locked as it was: no new object, so Home under the blur isn't drawn again every 20 s.
          setLockNow((p) =>
            p && p.coachFirst === l.coachFirst && p.coachName === l.coachName && (p.business ?? "") === (l.business ?? "") && p.avatarPath === l.avatarPath ? p : l,
          );
        })
        .catch(() => {});
    };
    const timer = window.setInterval(check, LOCK_POLL_MS);
    const back = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", back);
    return () => {
      gone = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [locked]);
  useEffect(() => {
    if (!lifting) return;
    router.refresh();
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => {
      setLockNow(null);
      setLifting(false);
      // Home stays the tab under it as it opens.
      writeTab("home");
    }, reduced ? 0 : LOCK_LIFT_MS);
    return () => window.clearTimeout(t);
    // router is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lifting]);
  useEffect(() => {
    if (!readOnly) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const m = e.data as PhoneMessage | null;
      if (m?.norcoach !== "phone") return;
      if (m.refresh) router.refresh();
      // The food diary is Nutrition now (12 Nov): an older admin asking for it gets Nutrition.
      const s = (m.screen as string) === "food" ? "nutrition" : m.screen;
      if (!s) return;
      if (PHONE_TABS.has(s)) {
        setChosenPush(null);
        setOwnTab(s);
        setScrolled((scrollers.current[s]?.scrollTop ?? 0) > 4);
        return;
      }
      if (s === "checkin") setCheckInSection("daily");
      if (s === "photos") setPhotosPeriod(null);
      if (canPush(s as PushView)) setChosenPush(s as PushView);
    };
    window.addEventListener("message", onMessage);
    // Listening now: the panel sends the screen it wants (it may have changed while this loaded).
    window.parent?.postMessage({ norcoach: "phone-ready" }, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
    // canPush reads which screens this client has; re-armed when that changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly, router, !!invoices, !!foodDiary, !!meetings, !!events]);

  const pushedLayer =
    pushView === "checkin" ? (
      <div className="app-layer app-layer-push cn-screen">
        <CheckInScreen
          clientId={clientId}
          dateLabel={checkIn.dateLabel}
          today={checkIn.today}
          sections={checkIn.sections}
          initialSection={checkInSection}
          focusPeriod={checkInPeriod}
          dueSections={checkIn.dueSections}
          weeklyOpen={checkIn.weeklyOpen}
          monthlyOpen={checkIn.monthlyOpen}
          objectives={checkIn.objectives}
          coachNote={checkIn.coachNote}
          history={checkIn.history}
          stats={checkIn.stats}
          calendar={checkIn.calendar}
          pictures={checkIn.pictures}
          onBack={backFrom("checkin")}
        />
      </div>
    ) : pushView === "coach" && coachProfile ? (
      <div className="app-layer app-layer-push cpf-layer">
        {/* The coach's profile (29 Nov, Alex: A of docs/boards/coach-profile-socials-mockup.html): Message opens their chat. */}
        <CoachCardScreen
          profile={coachProfile}
          onBack={() => setPushView(null)}
          onMessage={() => {
            setPushView(null);
            openMessages();
          }}
        />
      </div>
    ) : pushView === "photos" ? (
      <div className="app-layer app-layer-push pp-app-screen">
        <ProgressPicturesScreen data={photos} initialPeriod={photosPeriod} onBack={backFrom("photos")} />
      </div>
    ) : pushView === "meetings" && meetings ? (
      <div className="app-layer app-layer-push cn-screen">
        <MeetingsScreen {...meetings} clientId={clientId} coachName={coachMessages.coachName} focusId={meetingFocus} onBack={() => (setMeetingFocus(null), setPushView(null))} />
      </div>
    ) : pushView === "invoices" && invoices ? (
      <div className="app-layer app-layer-push cn-screen">
        <InvoicesScreen {...invoices} focusId={invoiceFocus} onBack={() => setPushView(null)} />
      </div>
    ) : pushView === "messages" ? (
      // cm-screen: lifted by the keyboard in its first frame (13 Nov, Alex: the box followed a second later).
      <div className="app-layer app-layer-push cn-screen cm-screen">
        <CoachMessagesScreen {...coachMessages} clientId={clientId} onBack={() => setPushView(null)} about={messageAbout} onClearAbout={() => setMessageAbout(null)} />
      </div>
    ) : pushView === "events" && events ? (
      <div className="app-layer app-layer-push cn-screen">
        <EventsScreen clientId={clientId} events={events} coachName={coachMessages.coachName.trim().split(/\s+/)[0] || "Coach"} today={checkIn.today} me={{ name: clientName.trim().split(/\s+/)[0] ?? "", photoPath: clientAvatarPath }} focusId={eventFocus} onBack={() => (setEventFocus(null), setPushView(null))} />
      </div>
    ) : pushView === "settings" && settingsContent ? (
      <div className="app-layer app-layer-push cn-screen">
        <header className="cn-header">
          <button data-back type="button" className="cn-icon-btn" onClick={() => setPushView(null)} aria-label="Back">
            <ChevronLeftIcon />
          </button>
          <div className="cn-header-titles">
            <h1 className="cn-title">Settings</h1>
          </div>
          <span className="cn-icon-spacer" aria-hidden="true" />
        </header>
        <main className="cn-body cn-body-settings">
          <MessagesProvider value={openMessages}>
              {/* Settings' Progress pictures row (17 Oct): it sat outside the photos bridge, so the tap did nothing. */}
              <PhotosProvider
                value={() => {
                  setPhotosPeriod(null);
                  setPushView("photos");
                }}
              >
                <NavigateProvider value={goToTab}>
                  <FocusRefProvider value={focusRef}>{settingsContent}</FocusRefProvider>
                </NavigateProvider>
              </PhotosProvider>
          </MessagesProvider>
        </main>
      </div>
    ) : pushView ? (
      <div className="app-layer app-layer-push cn-screen">
        {/* The screen draws its own header (Back, the title, Mark all read; 9 Oct). A row opens the chat, an event, a call, or a tab. */}
        <BackProvider value={() => setPushView(null)}>
          <MessagesProvider value={openMessages}>
            <EventsProvider value={openEventsAt}>
              <MeetingsProvider value={openMeetingsAt}>
                <CheckInProvider value={openCheckIn}>
                  <NavigateProvider value={goToTab}>{notificationsContent}</NavigateProvider>
                </CheckInProvider>
              </MeetingsProvider>
            </EventsProvider>
          </MessagesProvider>
        </BackProvider>
      </div>
    ) : null;

  return (
    // The call layer (3 Dec, Alex: docs/calls-plan.md, phase 1a): its way in for Home's row, its lobby and call drawn
    // over everything below (CallLayer). The client's own app alone: never the coach's phone preview or a coach looking.
    <CallProvider
      rooms={readOnly ? null : callRooms}
      coachPhoto={coachAvatarPath}
      arriveAt={!readOnly && arrival && "callId" in arrival ? arrival.callId : null}
      // Never Meetings over the lock: only the chat and Settings open over it (3 Dec review).
      onNotRoom={(id) => {
        if (!lockNow) openMeetingsAt?.(id);
      }}
    >
    <CoachIdentityProvider value={{ name: coachMessages.coachName, photoPath: coachAvatarPath }}>
      <LinkProvider value={openLink}>
      {!readOnly && <HealthAutoSync sessionStartedMs={liveNow?.session?.startedMs ?? null} />}
      <MarkAnchor />
      <StableInset />
      {!readOnly && <NativeStatusBar />}
      {!readOnly && <NativePush />}
      {popupNotes && !lockNow && !readOnly && (
        <NotifPopup notes={popupNotes} coachName={coachMessages.coachName} coachPhoto={coachAvatarPath} onView={viewPopupNote} onClose={() => setPopupNotes(null)} />
      )}
      {watchingReply && <VideoReplySheet reply={watchingReply} coachName={coachMessages.coachName.trim().split(/\s+/)[0] || "Coach"} onClose={() => setWatchingReply(null)} />}
      <div
        className={`phone-frame${preview ? " previewing" : ""}${readOnly ? " phone-readonly" : ""}${brandOn ? " brand-on" : ""}`}
        // The coach's phone preview wears the client's coach's colour, not the viewer's (the owner looking at another
        // coach's client), and their faint mark with it; the client's own app has both on the page already (app/layout.tsx).
        style={readOnly ? ({ "--brand": brand.color ?? "#141a24", ...brandVars(brand.color), "--brand-mark": brand.mark ? `url("${brand.mark}")` : "initial" } as CSSProperties) : undefined}
        {...(readOnly ? { onClickCapture: stopEvent, onPointerDownCapture: stopEvent, onMouseDownCapture: stopEvent, onKeyDownCapture: stopEvent, onSubmitCapture: stopEvent, onDragStartCapture: stopEvent, onContextMenuCapture: stopEvent } : {})}
      >
        {preview && <PreviewBar current={preview.current} clients={preview.clients} />}
        <div className="app-screen app-stack">
          {/* The tab stays mounted under a pushed view, so closing the view
              comes back to the same scroll and the same open day. inert keeps
              it out of reach of taps and the keyboard while covered. */}
          {/* Locked (19 Nov, Alex: B), Home is blurred under the sheet, out of reach, the burger and the tabs with it. */}
          <div
            className={`app-layer app-layer-main${lockNow ? " lk-under" : ""}${lifting ? " lk-lifting" : ""}`}
            inert={pushView || lockNow ? true : undefined}
            aria-hidden={pushView || lockNow ? true : undefined}
          >
          <header
            ref={headerRef}
            className={`app-header dark${active?.bare ? " overlay" : ""}${clearBar ? " clear" : ""}${clearBar && active?.darkBanner ? " on-dark" : ""}`}
          >
            <button type="button" className="app-header-icon-btn" onClick={() => setMenuOpen(true)} aria-label="Menu" aria-expanded={menuOpen}>
              <MenuIcon />
            </button>
            <BrandLogo className="app-header-brand" word banner={brand.banner} bannerRatio={brand.bannerRatio} name={brand.businessName} />
            <div className="app-header-actions">
              <button type="button" className="app-header-icon-btn" onClick={() => setPushView("notifications")} aria-label={unreadNotifications > 0 ? `Notifications, ${unreadNotifications} unread` : "Notifications"}>
                <NotifBell count={unreadNotifications} />
              </button>
            </div>
          </header>

            <CheckInProvider value={openCheckIn}>
              <PhotosProvider
                value={() => {
                  setPhotosPeriod(null);
                  setPushView("photos");
                }}
              >
                <MessagesProvider value={openMessages}>
                <MeetingsProvider value={openMeetingsAt}>
                <EventsProvider value={openEventsAt}>
                <CoachProvider value={coachProfile ? () => setPushView("coach") : null}>
                    <NotificationsProvider value={() => setPushView("notifications")}>
                      <NavigateProvider value={goToTab}>
                        {tabs
                          .filter((t) => visited.includes(t.id))
                          .map((t) => (
                            <main
                              key={`${t.id}-${rebuilt[t.id] ?? 0}`}
                              ref={(el) => {
                                scrollers.current[t.id] = el;
                              }}
                              className="app-content dark"
                              style={t.id === activeId ? undefined : { display: "none" }}
                              aria-hidden={t.id === activeId ? undefined : true}
                              onScroll={t.bare ? (e) => { if (t.id !== activeId) return; setScrolled(e.currentTarget.scrollTop > 4); fadeBar(e.currentTarget.scrollTop); } : undefined}
                            >
                              {/* A deep link's target is for the tab it was sent to only. */}
                              <FocusRefProvider value={t.id === activeId ? focusRef : null}>
                                <TabActiveProvider value={t.id === activeId && !pushView}>
                                  <TabShownProvider value={t.id === activeId}>
                                    <FoodFocusProvider value={t.id === activeId ? foodFocus : null}>
                                      <TrainingFocusProvider value={t.id === activeId ? trainingFocus : null}>{t.content}</TrainingFocusProvider>
                                    </FoodFocusProvider>
                                  </TabShownProvider>
                                </TabActiveProvider>
                              </FocusRefProvider>
                            </main>
                          ))}
                      </NavigateProvider>
                    </NotificationsProvider>
                  </CoachProvider>
                </EventsProvider>
                </MeetingsProvider>
                </MessagesProvider>
              </PhotosProvider>
            </CheckInProvider>

          {active?.footer && <div className="app-sticky-footer">{active.footer}</div>}
          <nav className="app-bottom-nav dark">
            {/* A tab has no Back of its own: sent here from the chat, this takes the client back to it. */}
            {chatReturn === "nutrition" && activeId === "nutrition" && (
              <button data-back-tab type="button" className="app-chat-return" onClick={backToChat}>
                <ChevronLeftIcon />
                Back to chat
              </button>
            )}
            {tabs.map((t, i) => (
              <button
                key={t.id}
                type="button"
                className={`app-tab-btn${t.id === activeId ? " active" : ""}`}
                // Android's back goes to the first tab (Home) before it leaves the app (app/lib/androidBack.ts).
                data-home-tab={i === 0 ? (t.id === activeId ? "on" : "off") : undefined}
                onClick={() => {
                  // A tap on the tab already showing does nothing. It used to
                  // rebuild the tab, which read as the screen jumping to the top.
                  if (t.id === activeId) return;
                  // The tab at its top (setActiveId takes the one left back up).
                  setChatReturn(null);
                  setScrolled(false);
                  setActiveId(t.id);
                  setFocusRef(null);
                  setFoodFocus(null);
                }}
              >
                <span className="app-tab-icon" aria-hidden="true">
                  {t.icon}
                </span>
                <span className="app-tab-label">{t.label}</span>
              </button>
            ))}
            {/* The chat, fourth (7 Oct): it opens over the tab underneath and
                keeps its own Back, so the tab is found as it was left. */}
            <button type="button" className={`app-tab-btn${pushView === "messages" ? " active" : ""}`} onClick={() => pushView !== "messages" && openMessages()}>
              <span className="app-tab-icon" aria-label={`Messages with ${coachMessages.coachName}`}>
                <ChatIcon />
              </span>
              <span className="app-tab-label">Chat</span>
              {chatUnread && !chatReadHere && pushView !== "messages" && <span className="app-tab-badge" aria-hidden="true" />}
            </button>
          </nav>
          </div>
          {/* The lock (19 Nov, Alex: B of docs/boards/locked-app-mockup.html): the join's dark as a sheet from the
              bottom, carrying on from You're in. The chat and Settings open over it. */}
          {lockNow && (
            <div className={`app-layer lk${lifting ? " lifting" : ""}`} inert={pushView || lifting ? true : undefined} aria-hidden={pushView ? true : undefined}>
              <div className="lk-veil" aria-hidden="true" />
              <section className="lk-sheet" role="dialog" aria-modal="true" aria-labelledby="lk-title">
                <span className="jn-face-wrap lk-face-wrap">
                  <span className="jn-face big lk-face" aria-hidden="true">
                    {lockNow.avatarPath ? (
                      // eslint-disable-next-line @next/next/no-img-element -- the coach's own picture
                      <img src={pic(lockNow.avatarPath, 480)} alt="" decoding="async" />
                    ) : (
                      lockNow.coachFirst.charAt(0).toUpperCase()
                    )}
                  </span>
                  <i className="jn-ring" aria-hidden="true" />
                  <i className="lk-badge" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="5" y="11" width="14" height="10" rx="2.5" />
                      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                    </svg>
                  </i>
                </span>
                <h1 className="jn-sent-title lk-title" id="lk-title">
                  You’re in
                  <span>{lockNow.coachFirst} is setting up your plan</span>
                </h1>
                <p className="jn-facts lk-facts">
                  <Bars parts={[<b key="n">{lockNow.coachName}</b>, lockNow.business ? <span key="b">{lockNow.business}</span> : null]} />
                </p>
                {/* A call's room open now: Join over the lock (3 Dec review; nothing with rooms off). */}
                <LockCallJoin />
                <button type="button" className="jn-ghost lk-msg" onClick={() => openMessages()}>
                  <ChatIcon />
                  Message {lockNow.coachFirst}
                </button>
                <span className="jn-out lk-foot">
                  <Bars
                    parts={[
                      settingsContent ? (
                        <button key="s" type="button" className="jn-word" onClick={() => (setFocusRef(null), setPushView("settings"))}>
                          Settings
                        </button>
                      ) : null,
                      // As the burger's Log out, the lock-screen pill going with it.
                      <form key="o" action={logoutAction} onSubmit={() => liveEnd()}>
                        <button type="submit" className="jn-word">
                          Log out
                        </button>
                      </form>,
                    ]}
                  />
                </span>
              </section>
            </div>
          )}
          {pushedLayer}

          {/* The burger's drawer: the screens that are not on the bottom nav.
              Tapping the scrim or a row closes it. */}
          {menuOpen && (
            <>
              <button data-back data-back-layer type="button" className="app-menu-scrim" onClick={() => setMenuOpen(false)} aria-label="Close menu" />
              <nav className="app-menu" aria-label="Menu">
                <div className="app-menu-head">
                  <BrandLogo className="app-header-brand app-menu-brand" banner={brand.banner} bannerRatio={brand.bannerRatio} name={brand.businessName} />
                </div>
                {/* The coach first in the menu (29 Nov, Alex: "bringing back the public profile part, but keep it simple";
                    A of docs/boards/coach-profile-socials-mockup.html; parked since 17 Nov): their face, name and business,
                    a tap their profile with their socials. */}
                {coachProfile && (
                  <button type="button" className="app-menu-coach" onClick={() => go(() => setPushView("coach"))}>
                    <span className="app-menu-coach-face" aria-hidden="true">
                      {coachProfile.avatarPath ? (
                        // eslint-disable-next-line @next/next/no-img-element -- the coach's own upload, served by the app
                        <img src={pic(coachProfile.avatarPath, 96)} alt="" />
                      ) : (
                        (coachProfile.displayName.trim().charAt(0) || "C").toUpperCase()
                      )}
                    </span>
                    <span className="app-menu-coach-words">
                      <b>{coachProfile.displayName}</b>
                      {coachProfile.business && <small>{coachProfile.business}</small>}
                    </span>
                    <svg className="app-menu-coach-chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                  </button>
                )}
                <div className="app-menu-list">
                  {meetings && (
                    <button type="button" className="app-menu-item" onClick={() => go(() => setPushView("meetings"))}>
                      <span className="app-menu-ico"><CalendarIcon /></span>
                      Meetings
                    </button>
                  )}
                  {/* Events (9 Oct): the deliberate way in; the Home card is the quick one. */}
                  {events && (
                    <button type="button" className="app-menu-item" onClick={() => go(() => setPushView("events"))}>
                      {/* A ticket, not a flag: the flag is a phase's (4 Nov, Alex: option D of docs/boards/events-icon-mockup.html). */}
                      <span className="app-menu-ico">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M3.5 8a2 2 0 0 0 0 4a2 2 0 0 1 0 4V18a1.5 1.5 0 0 0 1.5 1.5h14A1.5 1.5 0 0 0 20.5 18v-2a2 2 0 0 1 0-4a2 2 0 0 1 0-4V6A1.5 1.5 0 0 0 19 4.5H5A1.5 1.5 0 0 0 3.5 6z" />
                          <path d="M14.5 4.5v15" strokeDasharray="2 2.4" />
                        </svg>
                      </span>
                      {/* Timeline (26 Nov, Alex: "change the Events name to Timeline"). */}
                      Timeline
                    </button>
                  )}
                  {/* Lifestyle (22 Nov, Alex: "change that to lifestyle"; was Check-in, 12 Nov, A of docs/boards/hidden-ways-mockup.html): the whole screen, Entries,
                      Progress and Calendar, which before only an unmarked tap on Home opened. Always (14 Nov, Alex): with no
                      lifestyle phase it opens on the black-and-white screen. */}
                  <button type="button" className="app-menu-item" onClick={() => go(() => openCheckIn("daily"))}>
                    <span className="app-menu-ico"><HeartIcon /></span>
                    Lifestyle
                  </button>
                  {/* Shape update: here alone, always (10 Nov, Alex: out of Settings). */}
                  <button
                    type="button"
                    className="app-menu-item"
                    onClick={() =>
                      go(() => {
                        setPhotosPeriod(null);
                        setPushView("photos");
                      })
                    }
                  >
                    <span className="app-menu-ico"><CameraIcon /></span>
                    Shape update
                  </button>
                  {invoices && (
                    <button type="button" className="app-menu-item" onClick={() => go(() => {
                      setInvoiceFocus(null);
                      setPushView("invoices");
                    })}>
                      <span className="app-menu-ico"><ReceiptIcon /></span>
                      Invoices
                    </button>
                  )}
                  {settingsContent && (
                    <button type="button" className="app-menu-item" onClick={() => go(() => {
                      // From the menu: Settings at its top, not on a report a notification opened earlier.
                      setFocusRef(null);
                      setPushView("settings");
                    })}>
                      <span className="app-menu-ico"><GearIcon /></span>
                      Settings
                    </button>
                  )}
                  {/* Help writes to the coach: the person who can actually do something. */}
                  {helpEmail && (
                    <a
                      className="app-menu-item app-menu-item-link"
                      href={`mailto:${helpEmail}?subject=${encodeURIComponent("Norcoach app")}`}
                      onClick={() => setMenuOpen(false)}
                    >
                      <span className="app-menu-ico">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <circle cx="12" cy="12" r="9" />
                          <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01" />
                        </svg>
                      </span>
                      Help
                    </a>
                  )}
                </div>
                <div className="app-menu-foot">
                  {/* The lock-screen pill goes with the client (19 Nov): never the last one's session for the next. */}
                  <form action={logoutAction} onSubmit={() => liveEnd()}>
                    <button type="submit" className="app-menu-logout">
                      Log out
                    </button>
                  </form>
                  {/* A quiet Norcoach credit, then the client's own coach's business (19 Nov: it read Full Potential
                      Coaching for every coach's clients); none set, Norcoach alone. */}
                  <span className="app-menu-footnote"><Bars parts={["Norcoach", brand.businessName]} /></span>
                </div>
              </nav>
            </>
          )}
          {/* A call's lobby and the call (3 Dec, Alex): outside the inert layers, so a locked client can join, and last,
              over everything, the lock and the menu included. */}
          <CallLayer />
        </div>
      </div>
      </LinkProvider>
    </CoachIdentityProvider>
    </CallProvider>
  );
}
