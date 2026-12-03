"use client";

import { useEffect, useRef } from "react";
import { deviceName } from "./devices";
import { CheckIcon } from "./icons";
import "./call.css";

// The list of cameras, mics or speakers (3 Dec, Alex: docs/boards/call-room-before-mockup.html, "the camera, mic and
// speaker each a floating list"; the controls' ⌄ in the call), in the admin's floating lists' look (docs/DESIGN-RULES-
// ADMIN.md §6, the ⋯ menu's: radius 10, 5px of padding, the soft shadow and no edge, rows 34px at 13.5px/600): white on
// the room's dark as on paper. It floats from its parent (which must be positioned), never pushing anything; the one
// in use carries the check. A press outside or Esc closes it, and Esc goes no further: it never reaches the call.

export function DevicePicker({
  devices,
  value,
  onPick,
  onClose,
  placement = "below",
  align = "left",
  label,
  className,
}: {
  devices: MediaDeviceInfo[];
  /** The device in use. */
  value?: string;
  onPick: (deviceId: string) => void;
  onClose: () => void;
  /** Under its parent, or over it (the call's controls sit at the screen's foot). */
  placement?: "below" | "above";
  align?: "left" | "right" | "center";
  /** What the list is, for a screen reader ("Cameras"). */
  label?: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  // The latest onClose, so a parent drawing again (the call changes often) never re-runs the list's setup.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  // The one in use, else the first, has the keyboard as the list opens.
  useEffect(() => {
    const rows = ref.current ? [...ref.current.querySelectorAll<HTMLButtonElement>("button[role=option]")] : [];
    (rows.find((r) => r.getAttribute("aria-selected") === "true") ?? rows[0])?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      // Its parent holds the button that opened it: a press there is that button's (it closes the list itself).
      const host = ref.current?.parentElement ?? ref.current;
      if (host && e.target instanceof Node && host.contains(e.target)) return;
      close.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close.current();
        return;
      }
      if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || !ref.current?.contains(document.activeElement)) return;
      const all = ref.current ? [...ref.current.querySelectorAll<HTMLButtonElement>("button[role=option]")] : [];
      if (!all.length) return;
      e.preventDefault();
      const at = all.indexOf(document.activeElement as HTMLButtonElement);
      const next = e.key === "ArrowDown" ? (at + 1) % all.length : (at - 1 + all.length) % all.length;
      all[next]?.focus();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", key, true);
    };
  }, []);

  return (
    <div ref={ref} className={`crm-picker crm-${placement} crm-align-${align} ${className ?? ""}`} role="listbox" aria-label={label}>
      {devices.map((d, i) => {
        const on = !!value && d.deviceId === value;
        return (
          <button
            key={d.deviceId || i}
            type="button"
            role="option"
            aria-selected={on}
            className={`crm-pick-row${on ? " crm-on" : ""}`}
            onClick={() => {
              onPick(d.deviceId);
              onClose();
            }}
          >
            <span>{deviceName(d, i)}</span>
            {on ? <CheckIcon size={14} /> : null}
          </button>
        );
      })}
    </div>
  );
}
