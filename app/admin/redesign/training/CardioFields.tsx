"use client";

// A cardio row's own fields on the coach's Training tab (2 Dec, Alex: a coach's "if I add the rowing machine we don't
// need incline, we need damper setting, recovery time, intervals, sets…"; A of docs/boards/cardio-fields-mockup.html;
// app/lib/cardioFields.ts). Each field its small caps name over its figure typed in place on a clean line, a ✕ on the
// name's hover taking it off the row; then + Field, the white hairline pill, opening one floating list in the ⋯ look:
// a plain search line, every usual field and every one of the coach's own, its unit grey on the right and a check while
// it is on the row. Several are picked in one go (Alex: "have it also that I can select multiple… I can leave the thing
// if I click outside of it"): a click turns one on or off and the list stays; a click outside or Esc closes it.
// Create "…" pinned at its foot adds a field of the coach's own, its unit in brackets (`Calories (kcal)`, the unit grey
// on the row as it is typed). Eight at most, the rest greyed. The list hangs where + Field was as it opened, so ticking
// fields on never moves it. A done week reads its
// fields as words, nothing to add or take off.

import { useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "../../../components/ui/popover";
import { CheckIcon, PlusIcon, SearchIcon } from "../../../components/icons";
import { CARDIO_FIELD_PRESETS, MAX_CARDIO_FIELD_LABEL, MAX_CARDIO_FIELD_UNIT, MAX_CARDIO_FIELDS, ownCardioFieldKey, splitOwnCardioField, type CardioFieldDef } from "../../../lib/cardioFields";

type Props = {
  /** The cardio's name, for the fields' labels to a screen reader. */
  name: string;
  /** The session the row is in: its autosave waits while the list is open (TrainingDraft's `blocked`). */
  session: number;
  /** What the row asks, in its order. */
  fields: CardioFieldDef[];
  /** A field's figure as it shows, by key. */
  figure: (key: string) => string;
  onFigure: (key: string, value: string) => void;
  /** The row's whole new list (a field put on goes last; one taken off takes its figure with it). */
  onFields: (next: CardioFieldDef[]) => void;
  /** The coach's own fields from their other cardio, offered after the usual ones. */
  own?: CardioFieldDef[];
  /** A done week: the figures as words, no + Field and no ✕. */
  locked?: boolean;
};

/** The row's own keys (Enter puts a figure down, Esc takes a new row off) are for its figures alone: a key on a button
 *  here, or in the list (a portal, but its React events still reach the row), stops at it. Radix's Esc listens on the
 *  document in the capture phase, so the list still closes on it. */
const keep = (e: React.KeyboardEvent) => e.stopPropagation();

export default function CardioFields({ name, session, fields, figure, onFigure, onFields, own = [], locked = false }: Props) {
  // Every field the row has had while on screen stays offered, so one taken off by mistake is a click away.
  // Adjusted while rendering when the row's keys change (React's "storing information from previous renders").
  const [seen, setSeen] = useState<CardioFieldDef[]>(() => fields.map((f) => ({ ...f })));
  const keys = fields.map((f) => f.key).join("\u0000");
  const [seenKeys, setSeenKeys] = useState(keys);
  if (seenKeys !== keys) {
    setSeenKeys(keys);
    const add = fields.filter((f) => !seen.some((x) => x.key === f.key));
    if (add.length) setSeen([...seen, ...add.map((f) => ({ ...f }))]);
  }
  const take = (key: string) => onFields(fields.filter((f) => f.key !== key));
  return (
    <span className="rd-cfields">
      {fields.map((f) => {
        const v = figure(f.key);
        return (
          <span key={f.key} className="rd-cf">
            <small className="rd-cf-l">
              <span>{f.label}</span>
              {!locked && (
                <button type="button" className="rd-cf-x" onClick={() => take(f.key)} onKeyDown={keep} title={`Take ${f.label} off`} aria-label={`Take ${f.label} off ${name}`}>
                  ✕
                </button>
              )}
            </small>
            <span className="rd-cell">
              {locked ? (
                <span className={`rd-cell-box rd-cell-ro${v.trim() ? "" : " none"}`} title={v.trim().length > 10 ? v.trim() : undefined}>
                  {v.trim() || "—"}
                </span>
              ) : (
                <input className="rd-cell-box" value={v} onChange={(e) => onFigure(f.key, e.target.value)} aria-label={`${f.label} of ${name}`} maxLength={40} />
              )}
            </span>
          </span>
        );
      })}
      {!locked && <AddField session={session} fields={fields} offered={[...seen, ...own]} onFields={onFields} />}
    </span>
  );
}

function AddField({ session, fields, offered, onFields }: { session: number; fields: CardioFieldDef[]; offered: CardioFieldDef[]; onFields: (next: CardioFieldDef[]) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const search = useRef<HTMLInputElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  // Where the list hangs, fixed as it opens (+ Field moves along the row with every field ticked on, and the list must
  // not move under the pointer): an unseen mark where the button was then, laid in the row's fields cell, which never
  // moves, so the list still follows the page as it scrolls. (A virtual anchor measured 0 × 0 here, 2 Dec: the list sat
  // in the window's top left.)
  const [at, setAt] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  // Closed by Esc, focus goes back to + Field; closed by a click elsewhere, it stays where the coach clicked.
  const byEsc = useRef(false);
  // The usual ones in their order, then the coach's own (this row's and their other cardio's), each once.
  const all = useMemo(() => {
    const out: CardioFieldDef[] = CARDIO_FIELD_PRESETS.map((f) => ({ ...f }));
    for (const f of [...fields, ...offered]) if (!out.some((o) => o.key === f.key)) out.push({ ...f });
    return out;
  }, [fields, offered]);
  // `Calories (kcal)`: the label Calories and its unit kcal (splitOwnCardioField); the list is searched by the label.
  const { label, unit } = splitOwnCardioField(q);
  const needle = label.toLowerCase();
  const list = needle ? all.filter((f) => f.label.toLowerCase().includes(needle)) : all;
  const full = fields.length >= MAX_CARDIO_FIELDS;
  const onRow = (key: string) => fields.some((f) => f.key === key);
  // Create "…" while the words typed name none of the fields offered.
  const canCreate = !!label && !all.some((f) => f.label.toLowerCase() === label.toLowerCase());
  const createKey = canCreate ? ownCardioFieldKey(label) : "";
  const createOff = full || (canCreate && onRow(createKey));
  const toggle = (f: CardioFieldDef) => {
    if (onRow(f.key)) onFields(fields.filter((x) => x.key !== f.key));
    else if (!full) onFields([...fields, { ...f }]);
  };
  const create = () => {
    if (!canCreate || createOff) return;
    onFields([...fields, { key: createKey, label, unit }]);
    setQ("");
    setCursor(0);
    search.current?.focus();
  };
  // The cursor's row kept in sight as the arrows move it.
  useEffect(() => {
    pop.current?.querySelector(".rd-cfpop-item.on")?.scrollIntoView({ block: "nearest" });
  }, [cursor]);
  const rows = list.length + (canCreate ? 1 : 0);
  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        if (v) {
          byEsc.current = false;
          const b = trigger.current;
          setAt(b && b.offsetParent ? { left: b.offsetLeft, top: b.offsetTop, width: b.offsetWidth, height: b.offsetHeight } : null);
        }
        setOpen(v);
        if (!v) {
          setQ("");
          setCursor(0);
        }
      }}
    >
      <PopoverTrigger ref={trigger} className={`rd-cf-add${open ? " on" : ""}`} aria-label="Add a field" onKeyDown={keep}>
        <PlusIcon /> Field
      </PopoverTrigger>
      {/* Always there (adding it would draw + Field anew and lose its focus), and after + Field: the last anchor drawn is the one the list hangs from (before it, the list took the button's first copy, gone from the page, and sat in the window's top left). Placed as the list opens. */}
      <PopoverAnchor className="rd-cf-anchor" style={at ? { left: at.left, top: at.top, width: at.width, height: at.height } : undefined} />
      <PopoverContent
        ref={pop}
        className="rd-cfpop"
        data-session={session}
        onKeyDown={keep}
        align="start"
        sideOffset={6}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          search.current?.focus();
        }}
        onEscapeKeyDown={() => {
          byEsc.current = true;
        }}
        onCloseAutoFocus={(e) => {
          if (!byEsc.current) e.preventDefault();
        }}
      >
        <label className="rd-cfpop-search">
          <SearchIcon />
          <input
            ref={search}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setCursor(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setCursor((i) => Math.min(i + 1, Math.max(0, rows - 1)));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setCursor((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (cursor < list.length) {
                  if (list[cursor]) toggle(list[cursor]);
                } else create();
              }
            }}
            aria-label="Find a field"
            maxLength={MAX_CARDIO_FIELD_LABEL + MAX_CARDIO_FIELD_UNIT + 3}
          />
        </label>
        {list.length > 0 && (
          <div className="rd-cfpop-scroll" role="listbox" aria-multiselectable="true" aria-label="Fields">
            {list.map((f, i) => {
              const on = onRow(f.key);
              const off = !on && full;
              return (
                <button
                  key={f.key}
                  type="button"
                  role="option"
                  aria-selected={on}
                  aria-disabled={off || undefined}
                  className={`rd-cfpop-item${i === cursor ? " on" : ""}${off ? " off" : ""}`}
                  onMouseEnter={() => setCursor(i)}
                  onClick={() => toggle(f)}
                >
                  <span className="rd-cfpop-name">{f.label}</span>
                  {f.unit ? <small>{f.unit}</small> : null}
                  <span className="rd-cfpop-tick" aria-hidden="true">
                    {on ? <CheckIcon /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {canCreate && (
          <button
            type="button"
            className={`rd-cfpop-item create${list.length === 0 ? " solo" : ""}${cursor === list.length ? " on" : ""}${createOff ? " off" : ""}`}
            aria-disabled={createOff || undefined}
            onMouseEnter={() => setCursor(list.length)}
            onClick={create}
          >
            <PlusIcon />
            <span className="rd-cfpop-name">Create &ldquo;{label}&rdquo;</span>
            {unit ? <small>{unit}</small> : null}
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
