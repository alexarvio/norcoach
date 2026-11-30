"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Sep } from "../Sep";
import { useHoldWhile } from "../useSaveQueue";
import { sectionOf } from "../settingsNav";

// Settings saves itself (29 Nov, Alex: "Yes, all of Settings", after Public profile: "the thing that tells us all changes
// saved, or saving… like in the phases"). Each form puts its working copy here (useSaveSlot), under its section's key
// ("business") or a part of one ("profile:details"). What is typed goes a moment after the typing stops (800ms), at once
// when a field is left, and on the way out of the page; each section says where it stands right after its title, as a
// tab does (SectionSaveStatus: ✓ All changes saved, Saving…, Not saved | Retry, or Not saved | what stands in the way).
// No bar, no Save and no toast. Once what was changed is in, the page reads itself again once.

/** What a form hands over each time it draws: whether it differs from what the server has (as the form knows it, its own
 *  saves included), its working copy as a string, what stops it saving (`blocked`, with `problem` saying why), and its
 *  save. A `problem` without `blocked` saves what it can and still says it (a social that opens nowhere). */
type SlotIn = { dirty: boolean; sig: string; blocked?: boolean; problem?: string | null; save: () => Promise<boolean | void> };
type State = "idle" | "waiting" | "saving" | "failed" | "held";
type Entry = { state: State; problem: string | null };
type Host = { touch: (key: string, slot: SlotIn) => void; drop: (key: string) => void; retry: (key: string) => void; flushAll: () => void; settle: (keys: readonly string[]) => Promise<boolean> };

const HostContext = createContext<Host | null>(null);
const EntriesContext = createContext<Record<string, Entry>>({});

const WAIT_MS = 800;
/** The sections holding forms that save themselves (the rest save each row as it is pressed). */
const SAVING_SECTIONS = new Set(["profile", "business", "invoicing", "preferences"]);

/** Per form: as it last drew, the copy the server took last (`savedSig`), the copy it refused (`failedSig`, not tried by
 *  itself again until it changes or Retry), its timer, and whether a save is running. */
type Live = { slot: SlotIn; savedSig: string | null; failedSig: string | null; timer: number | null; running: boolean };

/** Whether the form holds something the server doesn't: decided by the copy the server took once it took one, so a value
 *  put back right after a save (before the page reads itself again) still goes. */
const needs = (l: Live, s: SlotIn) => (l.savedSig == null ? s.dirty : s.sig !== l.savedSig);

/** Where a form stands with nothing running or waiting. */
function restOf(l: Live): [State, string | null] {
  const s = l.slot;
  const problem = s.problem ?? null;
  if (l.failedSig != null && s.sig === l.failedSig) return ["failed", problem];
  // Held only while something typed is kept back by it, never for a value already stored before (nothing typed).
  if (problem && (s.dirty || needs(l, s))) return ["held", problem];
  return ["idle", null];
}

/** The saving itself, made once per page. It tells the page each form's state (`publish`) and asks for the page to be
 *  read again once all is in (`refresh`). */
function makeEngine(publish: (entries: Record<string, Entry>) => void, refresh: () => void): Host {
  const live: Record<string, Live> = {};
  const state: Record<string, Entry> = {};
  let refreshTimer: number | null = null;
  // Whoever waits for some forms to be in (Connect Stripe): told once none of them is waiting or on its way.
  let waiters: { keys: readonly string[]; resolve: (ok: boolean) => void }[] = [];
  const quiet = (keys: readonly string[]) => keys.every((k) => state[k]?.state !== "waiting" && state[k]?.state !== "saving");
  // In once quiet: none of them refused or kept back.
  const inOk = (keys: readonly string[]) => keys.every((k) => state[k]?.state !== "failed" && state[k]?.state !== "held");
  const settled = () => !Object.values(live).some((l) => l.running || l.timer != null);
  const mark = (key: string, s: State, problem: string | null = null) => {
    if (state[key]?.state === s && state[key]?.problem === problem) return;
    state[key] = { state: s, problem };
    publish({ ...state });
    const ready = waiters.filter((w) => quiet(w.keys));
    waiters = waiters.filter((w) => !quiet(w.keys));
    ready.forEach((w) => w.resolve(inOk(w.keys)));
  };
  const refreshSoon = (): void => {
    if (refreshTimer != null) window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(() => {
      refreshTimer = null;
      // Once nothing is on its way: the page reads what was saved, once.
      if (!settled()) return refreshSoon();
      refresh();
    }, 600);
  };
  const run = async (key: string): Promise<void> => {
    const l = live[key];
    if (!l) return;
    if (l.timer != null) window.clearTimeout(l.timer);
    l.timer = null;
    if (l.running) return; // what changes meanwhile is looked at when it is back
    const s = l.slot;
    if (!needs(l, s) || s.blocked) return mark(key, ...restOf(l));
    l.running = true;
    mark(key, "saving");
    let ok = true;
    try {
      ok = (await s.save()) !== false;
    } catch {
      ok = false;
    }
    l.running = false;
    // The form went (another coach's profile picked, the page left) while this was out: nothing of it to tell.
    if (live[key] !== l) return;
    if (ok) {
      l.savedSig = s.sig;
      l.failedSig = null;
      refreshSoon();
    } else l.failedSig = s.sig;
    // Changed again while it went: that goes too.
    const now = l.slot;
    if (needs(l, now) && !now.blocked && now.sig !== l.failedSig) return run(key);
    mark(key, ...restOf(l));
  };
  return {
    touch: (key, slot) => {
      const known = key in live;
      // A form drawn as the server has it starts from that copy.
      const l = (live[key] ??= { slot, savedSig: slot.dirty ? null : slot.sig, failedSig: null, timer: null, running: false });
      const sigChanged = !known || l.slot.sig !== slot.sig;
      const unblocked = !!l.slot.blocked && !slot.blocked;
      l.slot = slot;
      // The form says it matches the server: that copy is what the server has.
      if (!slot.dirty && !l.running) l.savedSig = slot.sig;
      if (l.running) return;
      // Only a change in what is typed (or what stood in the way going) starts the wait; a new problem alone never
      // tries again, so a refused save is not sent over and over.
      if ((sigChanged || unblocked) && needs(l, slot) && !slot.blocked && slot.sig !== l.failedSig) {
        if (l.timer != null) window.clearTimeout(l.timer);
        l.timer = window.setTimeout(() => void run(key), WAIT_MS);
        mark(key, "waiting");
        return;
      }
      if (l.timer != null && (!needs(l, slot) || slot.blocked)) {
        window.clearTimeout(l.timer);
        l.timer = null;
      }
      if (l.timer == null) mark(key, ...restOf(l));
    },
    drop: (key) => {
      const l = live[key];
      if (l?.timer != null) window.clearTimeout(l.timer);
      delete live[key];
      if (key in state) {
        delete state[key];
        publish({ ...state });
      }
    },
    retry: (key) => {
      const l = live[key];
      if (l) l.failedSig = null;
      void run(key);
    },
    // Typed and waiting goes at once: when a field is left, and on the way out of the page.
    flushAll: () => {
      for (const [key, l] of Object.entries(live)) if (l.timer != null) void run(key);
    },
    settle: (keys) => new Promise<boolean>((resolve) => (quiet(keys) ? resolve(inOk(keys)) : void waiters.push({ keys, resolve }))),
  };
}

/** The page's root (its classes given) and what is in it, saving every form in it by itself. */
export function SaveHost({ className, children }: { className: string; children: ReactNode }) {
  const router = useRouter();
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [engine] = useState(() => makeEngine(setEntries, () => router.refresh()));
  useEffect(() => {
    window.addEventListener("pagehide", engine.flushAll);
    return () => {
      window.removeEventListener("pagehide", engine.flushAll);
      engine.flushAll();
    };
  }, [engine]);
  // Something typed not in yet (waiting, on its way, refused, or kept back): leaving asks first, and the page doesn't
  // read itself again meanwhile (RefreshOnReturn).
  useHoldWhile(Object.values(entries).some((e) => e.state !== "idle"));
  return (
    <HostContext.Provider value={engine}>
      <EntriesContext.Provider value={entries}>
        <div className={className} onBlur={engine.flushAll}>
          {children}
        </div>
      </EntriesContext.Provider>
    </HostContext.Provider>
  );
}

/** The keys holding something typed not in yet ("business", "profile:details"), for the sections' dots. */
export const useUnsaved = () => {
  const entries = useContext(EntriesContext);
  return Object.keys(entries).filter((k) => entries[k].state !== "idle");
};

/** Sends what is waiting at once and resolves once these forms are quiet: true when all of it is in, false when some
 *  was refused or kept back (Connect Stripe, before it leaves the page). */
export const useSettleSettings = () => {
  const host = useContext(HostContext);
  return async (keys: readonly string[]) => {
    if (!host) return true;
    host.flushAll();
    return host.settle(keys);
  };
};

/** A form that saves itself on this page, under its key. It draws ✓ All changes saved from the start. */
export function useSaveSlot(key: string, slot: SlotIn & { /** Kept for the forms' own counts; nothing reads it here. */ count?: number; cancel?: () => void }) {
  const host = useContext(HostContext);
  const { dirty, sig, blocked = false, problem = null, save } = slot;
  // Save reads the form as it is when it runs, not as it was when the timer started.
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  useEffect(() => {
    host?.touch(key, { dirty, sig, blocked, problem, save: () => latest.current() });
  }, [host, key, dirty, sig, blocked, problem]);
  useEffect(() => () => host?.drop(key), [host, key]);
}

/** Where a section stands, right after its title (SettingsBoard), from every form in it; nothing for a section with
 *  none (its rows save as they are pressed). One Retry sends again every part that was refused. */
export function SectionSaveStatus({ section }: { section: string }) {
  const entries = useContext(EntriesContext);
  const host = useContext(HostContext);
  const mine = Object.entries(entries).filter(([k]) => sectionOf(k) === section);
  // Drawn from the first paint for the sections with forms, before those forms have said where they stand.
  if (mine.length === 0) return SAVING_SECTIONS.has(section) ? <span className="trn-allsaved" role="status">All changes saved</span> : null;
  const failed = mine.filter(([, e]) => e.state === "failed");
  const going = mine.some(([, e]) => e.state === "saving" || e.state === "waiting");
  const held = mine.find(([, e]) => e.state === "held");
  if (going) return <span className="trn-allsaved saving" role="status">Saving…</span>;
  if (failed.length) {
    const why = failed.find(([, e]) => e.problem)?.[1].problem;
    return (
      <span className="trn-allsaved failed" role="alert">
        Not saved
        {why && (
          <>
            <Sep />
            {why}
          </>
        )}
        <Sep />
        <button type="button" onClick={() => failed.forEach(([k]) => host?.retry(k))}>
          Retry
        </button>
      </span>
    );
  }
  if (held)
    return (
      <span className="trn-allsaved failed" role="status">
        Not saved
        {held[1].problem && (
          <>
            <Sep />
            {held[1].problem}
          </>
        )}
      </span>
    );
  return <span className="trn-allsaved" role="status">All changes saved</span>;
}
