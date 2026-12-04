"use client";

import { useEffect, useRef, useState } from "react";
import "./copy-value.css";

// A fact the client copies to pay by bank transfer (2 Dec, Alex: "copy paste the bank account easily… if i am about to
// do a bank transfer"): the value with a small copy mark after it, a tap anywhere on it copying `copy` (an IBAN without
// its spaces) and the mark turning to the green check for a moment. On the invoice page and the printed sheet's bank
// well; printed, the value alone.
export default function CopyValue({ value, copy, label }: { value: string; copy?: string; label: string }) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const run = async () => {
    const text = copy ?? value;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // An older web view without the clipboard API: a hidden field and the old copy command.
      const t = document.createElement("textarea");
      t.value = text;
      t.setAttribute("readonly", "");
      t.style.position = "fixed";
      t.style.opacity = "0";
      document.body.appendChild(t);
      t.select();
      try {
        document.execCommand("copy");
      } finally {
        t.remove();
      }
    }
    setDone(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), 1600);
  };

  return (
    <button type="button" className={`cpv${done ? " done" : ""}`} onClick={run} aria-label={`Copy ${label}`}>
      <span className="cpv-value">{value}</span>
      <svg className="cpv-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
        {done ? (
          <path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <>
            <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" stroke="currentColor" strokeWidth={1.6} />
            <path d="M15.5 5.5v-.5a2 2 0 0 0-2-2H6a2.5 2.5 0 0 0-2.5 2.5v7.5a2 2 0 0 0 2 2h.5" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
          </>
        )}
      </svg>
      <span className="cpv-said" aria-live="polite">
        {done ? "Copied" : ""}
      </span>
    </button>
  );
}
