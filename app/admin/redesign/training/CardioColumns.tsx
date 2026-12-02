"use client";

// The cardio side of the Training tab's Columns menu (2 Dec, Alex: "that should be built now into columns in the cardio
// section"; C of docs/boards/cardio-fields-mockup.html). The fields every cardio of the programme asks, kept with the
// programme: the usual ones (Time, Distance, Pace, Incline, Damper, Intervals, Recovery, Sets, Watts, Stroke rate, Level,
// Heart rate) and the coach's own, two across under the menu's Cardio toggle, each ticked on or off with the menu
// staying open, eight at most; under them a line
// to add one of the coach's own, `Calories (kcal)` giving its unit, Enter adding it.

import { useState } from "react";
import type React from "react";
import { DropdownMenuCheckboxItem } from "../../../components/ui/dropdown-menu";
import { CARDIO_FIELD_PRESETS, MAX_CARDIO_FIELD_LABEL, MAX_CARDIO_FIELD_UNIT, MAX_CARDIO_FIELDS, ownCardioFieldKey, splitOwnCardioField, type CardioFieldDef } from "../../../lib/cardioFields";

/** The line under a part's fields to add one of the coach's own (2 Dec): typed, Enter adding it, `Calories (kcal)`
    giving its unit. The Exercises part has it too (2 Dec, Alex: "put the option as add a field… just like in cardio"). */
export function AddFieldLine({ full, onAdd, label: aria }: { full: boolean; onAdd: (label: string, unit: string) => void; label: string }) {
  const [typed, setTyped] = useState("");
  const { label, unit } = splitOwnCardioField(typed);
  const add = () => {
    if (!label || full) return;
    onAdd(label, unit);
    setTyped("");
  };
  return (
    <label className={`rd-colmenu-add${full ? " off" : ""}`}>
      <span aria-hidden="true">+</span>
      <input
        value={typed}
        disabled={full}
        onChange={(e) => setTyped(e.target.value)}
        // The menu's own keys (typeahead, arrows) are the list's; typed letters stay in the line.
        onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
          if (e.key !== "Escape") e.stopPropagation();
        }}
        maxLength={MAX_CARDIO_FIELD_LABEL + MAX_CARDIO_FIELD_UNIT + 3}
        placeholder="Add a field"
        aria-label={aria}
      />
      {unit && <small className="rd-colmenu-unit">{unit}</small>}
    </label>
  );
}

export default function CardioColumns({ cols, own, onChange }: { cols: CardioFieldDef[]; own: CardioFieldDef[]; onChange: (next: CardioFieldDef[]) => void }) {
  // The usual ones in their order, then the coach's own (this programme's and their other cardio's), each once.
  const offered: CardioFieldDef[] = CARDIO_FIELD_PRESETS.map((f) => ({ ...f }));
  for (const f of [...cols, ...own]) if (!offered.some((o) => o.key === f.key)) offered.push({ ...f });
  const full = cols.length >= MAX_CARDIO_FIELDS;
  const on = (key: string) => cols.some((f) => f.key === key);
  const add = (label: string, unit: string) => {
    const known = offered.find((f) => f.label.toLowerCase() === label.toLowerCase());
    const field = known ?? { key: ownCardioFieldKey(label), label, unit };
    if (!on(field.key)) onChange([...cols, { ...field }]);
  };
  return (
    <>
      <div className="rd-colmenu-grid" style={{ gridTemplateRows: `repeat(${Math.ceil(offered.length / 2)}, auto)` }}>
      {offered.map((f) => (
        <DropdownMenuCheckboxItem
          key={f.key}
          checked={on(f.key)}
          disabled={!on(f.key) && full}
          onCheckedChange={(v) => onChange(v ? [...cols, { ...f }] : cols.filter((x) => x.key !== f.key))}
          onSelect={(e) => e.preventDefault()}
        >
          {f.label}
          {f.unit && <small className="rd-colmenu-unit">{f.unit}</small>}
        </DropdownMenuCheckboxItem>
      ))}
      </div>
      <AddFieldLine full={full} onAdd={add} label="Add a cardio field of your own" />
    </>
  );
}
