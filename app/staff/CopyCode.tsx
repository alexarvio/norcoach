"use client";

import CopyValue from "../components/CopyValue";

// A coach's Norcode with the copy mark after it (4 Dec, Alex: "a clipboard button next to the norcode of each coach so i
// can copy it fast"): the invoice page's CopyValue, the mark grey and the green check for a moment once copied. On the
// Coaches list it sits in a row that opens the coach, so a click or Enter on it copies and opens nothing.
export function CopyCode({ code }: { code: string }) {
  return (
    <span className="stf-copycode" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <CopyValue value={code} label="Norcode" />
    </span>
  );
}
