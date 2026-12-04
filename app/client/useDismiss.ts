"use client";

import { useEffect, useRef } from "react";

// Closes an open ⋯ menu on a tap anywhere outside it, or when anything
// scrolls. The see-through scrim behind the workout menus only covers part
// of the page and scrolls away with it, so a tap elsewhere used to leave the
// menu open. The menu itself (.wo-menu) and its own ⋯ button (aria-expanded,
// which toggles it) are left alone.
export function useDismiss(open: boolean, close: () => void) {
  // The latest close, so callers can pass a plain arrow function.
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      // The scrim closes the menu on its own click, once the tap is over. Closing it here, as the finger lands, took the
      // scrim away mid-tap, so the click fell through to the button under it, the gym pill or the ⋯, and opened the menu
      // again (4 Dec, Alex: "if I press on it, the options deploy but I can't press on it again and have it collapse").
      if (t?.closest(".wo-menu, .wo-menu-scrim, [aria-expanded]")) return;
      closeRef.current();
    };
    const onScroll = () => closeRef.current();
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);
}
