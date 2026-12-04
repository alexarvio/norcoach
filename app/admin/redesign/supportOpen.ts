"use client";

// The chat panel's Clients | Support capsule (4 Dec, Alex: docs/boards/support-in-chats-mockup.html): which one is
// showing, kept for the browser tab, and a way for anything to open the panel on Support (Help's Message us; an old
// /settings#support link). The panel lives in two places (ChatDock on the views over every client, RedesignShell on a
// client's screens); both listen.

export type ChatTab = "clients" | "support";
export const CHAT_TAB_KEY = "norcoach:chat-tab";
export const OPEN_SUPPORT_EVENT = "norcoach:open-support";

export function readChatTab(): ChatTab {
  try {
    return window.sessionStorage.getItem(CHAT_TAB_KEY) === "support" ? "support" : "clients";
  } catch {
    return "clients";
  }
}

export function keepChatTab(tab: ChatTab) {
  try {
    window.sessionStorage.setItem(CHAT_TAB_KEY, tab);
  } catch {}
}

/** Opens the chat panel on Support's list. */
export function openSupport() {
  keepChatTab("support");
  window.dispatchEvent(new Event(OPEN_SUPPORT_EVENT));
}
