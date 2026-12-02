// What a cardio asks (2 Dec, Alex: a coach's "if I add the rowing machine we don't need incline, we need damper setting,
// recovery time, intervals, sets, or add the option for the coach to add or modify what's needed"; option A of
// docs/boards/cardio-fields-mockup.html). Each cardio row has its own fields, in its own order: the usual ones below or
// the coach's own, each a label and a unit. A row from before has none stored and asks the four it always did.
//
// Storage, on CardioEntry (app/lib/db.ts): `fields` the row's list (absent: the four), the four first fields' figures in
// their old columns (time, pace, incline, distance, so every older reader still reads them), any other field's figure
// in `values` by its key. Pure: the server, the coach's Training tab and the client app all read it.

export type CardioFieldDef = { key: string; label: string; unit: string };

/** The four every cardio row had before (in their own columns). */
export const LEGACY_CARDIO_KEYS = ["time", "pace", "incline", "distance"] as const;
export type LegacyCardioKey = (typeof LEGACY_CARDIO_KEYS)[number];
export const isLegacyCardioKey = (key: string): key is LegacyCardioKey => (LEGACY_CARDIO_KEYS as readonly string[]).includes(key);

/** The usual ones, in the order the picker lists them. */
export const CARDIO_FIELD_PRESETS: readonly CardioFieldDef[] = [
  { key: "time", label: "Time", unit: "min" },
  { key: "distance", label: "Distance", unit: "km" },
  { key: "pace", label: "Pace", unit: "km/h" },
  { key: "incline", label: "Incline", unit: "%" },
  { key: "damper", label: "Damper", unit: "" },
  { key: "intervals", label: "Intervals", unit: "" },
  { key: "recovery", label: "Recovery", unit: "s" },
  { key: "sets", label: "Sets", unit: "" },
  { key: "watts", label: "Watts", unit: "W" },
  { key: "stroke_rate", label: "Stroke rate", unit: "spm" },
  { key: "level", label: "Level", unit: "" },
  { key: "heart_rate", label: "Heart rate", unit: "bpm" },
];

/** The four a row from before asks, in the order it always showed them. */
export const LEGACY_CARDIO_FIELDS: readonly CardioFieldDef[] = LEGACY_CARDIO_KEYS.map((k) => CARDIO_FIELD_PRESETS.find((p) => p.key === k)!);

/** What a cardio the coach has never set before starts with (the board: Time and Distance). */
export const NEW_CARDIO_FIELDS: readonly CardioFieldDef[] = ["time", "distance"].map((k) => CARDIO_FIELD_PRESETS.find((p) => p.key === k)!);

export const MAX_CARDIO_FIELDS = 8;
export const MAX_CARDIO_FIELD_LABEL = 24;
export const MAX_CARDIO_FIELD_UNIT = 8;
/** A figure as typed, kept to this (the old columns kept 40 on the coach's side). */
export const MAX_CARDIO_FIGURE = 40;

/** The key of a field of the coach's own, from its label (`own-` and the label in lower case, letters and digits). */
export function ownCardioFieldKey(label: string): string {
  const slug = label
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return `own-${slug || "field"}`;
}

/** A key that may name a figure in `values`: never one an object already has (`constructor`, `__proto__`…). */
export const isSafeCardioKey = (key: string): boolean => key !== "__proto__" && key !== "constructor" && key !== "prototype" && !(key in Object.prototype);

/** `Calories (kcal)` typed for a field of the coach's own: the label and the unit in its brackets (cut to their
    lengths); no brackets, the words are the label and there is no unit. */
export function splitOwnCardioField(typed: string): { label: string; unit: string } {
  const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(typed.trim());
  const label = (m ? m[1] : typed).trim().slice(0, MAX_CARDIO_FIELD_LABEL);
  const unit = m ? m[2].trim().slice(0, MAX_CARDIO_FIELD_UNIT) : "";
  return label ? { label, unit } : { label: typed.trim().slice(0, MAX_CARDIO_FIELD_LABEL), unit: "" };
}

/** A list cleaned as it is saved: known keys, labels and units trimmed and cut, no key twice, eight at most. Null for a
    list that isn't one (then the row keeps what it had). */
export function cleanCardioFields(list: unknown): CardioFieldDef[] | null {
  if (!Array.isArray(list)) return null;
  const out: CardioFieldDef[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const label = typeof r.label === "string" ? r.label.trim().slice(0, MAX_CARDIO_FIELD_LABEL) : "";
    const key = typeof r.key === "string" && r.key.trim() ? r.key.trim().slice(0, 40) : label ? ownCardioFieldKey(label) : "";
    if (!key || !label || !isSafeCardioKey(key) || out.some((f) => f.key === key)) continue;
    const unit = typeof r.unit === "string" ? r.unit.trim().slice(0, MAX_CARDIO_FIELD_UNIT) : "";
    out.push({ key, label, unit });
    if (out.length >= MAX_CARDIO_FIELDS) break;
  }
  return out;
}

type Figures = { time?: string | null; pace?: string | null; incline?: string | null; distance?: string | null; fields?: CardioFieldDef[] | null; values?: Record<string, string> | null };

/** The fields a row asks, in its order: its own list, else the four. */
export const cardioFieldsOf = (row: { fields?: CardioFieldDef[] | null }): CardioFieldDef[] => (row.fields ? row.fields : [...LEGACY_CARDIO_FIELDS]);

/** A field's figure on a row: one of the four from its column, any other from `values`; "" for none. */
export function cardioFigure(row: Figures, key: string): string {
  if (isLegacyCardioKey(key)) return (row[key] ?? "").toString();
  const values = row.values;
  if (!values || !Object.prototype.hasOwnProperty.call(values, key)) return "";
  const v = values[key];
  return typeof v === "string" ? v : "";
}

/** A field's figure as it reads, one way everywhere (the band, the sheet's line, the swap's summary): a bare number with
    the field's unit, as the coach's side saves it (`20` → `20 min`), anything else as typed. */
export function cardioFigureWords(row: Figures, f: CardioFieldDef): string {
  return withCardioUnit(cardioFigure(row, f.key), f.unit);
}

/** A row's figures to show, label and figure, in its order, only those filled in (the client's target band and line). */
export function cardioTargetFigures(row: Figures): [string, string][] {
  return cardioFieldsOf(row)
    .map((f): [string, string] => [f.label, cardioFigureWords(row, f)])
    .filter(([, v]) => !!v);
}

/**
 * A cardio's target as one line's parts, parted by the drawn bar where it is drawn (2 Dec, Alex: A of
 * docs/boards/cardio-fields-mockup.html, `20 min | Damper 6 | 8 × 500 m | Recovery 90 s`): the sheet's target line and
 * the swap's summary. A row asking the four, as every row from before, reads as it always did (`Time 20 min | Pace
 * 8 km/h`). A row of its own fields: Time and Distance by their figure alone (their unit says it), an interval
 * (`8 × 500 m`) alone too, and any other figure after its label, so a level or a setting never stands as a bare number.
 */
export function cardioLineParts(row: Figures): string[] {
  const fields = cardioFieldsOf(row);
  const four = fields.length === LEGACY_CARDIO_KEYS.length && fields.every((f, i) => f.key === LEGACY_CARDIO_KEYS[i]);
  const out: string[] = [];
  for (const f of fields) {
    const v = cardioFigureWords(row, f);
    if (!v) continue;
    out.push(!four && (f.key === "time" || f.key === "distance" || /\d\s*[×x*]\s*\d/i.test(v)) ? v : `${f.label} ${v}`);
  }
  return out;
}

/** A bare number gets its unit as it is saved (`20` → `20 min`, `8` → `8%`); anything else stays as typed. */
export function withCardioUnit(value: string, unit: string): string {
  const v = value.trim();
  if (!unit || !/^\d+(?:[.,]\d+)?$/.test(v)) return v;
  return unit === "%" ? `${v}%` : `${v} ${unit}`;
}

/** The fields a new row of this cardio starts with: what the coach's latest cardio of the same name asks (one from
    before fields, the four), else Time and Distance. `earlier` is the coach's cardio rows newest first. */
export function startingCardioFields(name: string, earlier: readonly { name: string; fields?: CardioFieldDef[] | null }[]): CardioFieldDef[] {
  const n = name.trim().toLowerCase();
  const hit = n ? earlier.find((r) => r.name.trim().toLowerCase() === n) : undefined;
  return (hit ? cardioFieldsOf(hit) : NEW_CARDIO_FIELDS).map((f) => ({ ...f }));
}

/** The exercise columns the Training tab's Columns menu turns on and off. */
export const EXERCISE_COLUMN_KEYS = ["sets", "weight", "reps", "rpe", "tempo", "rest"] as const;
export type ExerciseColumnKey = (typeof EXERCISE_COLUMN_KEYS)[number];

/** A programme's Columns (2 Dec, Alex: the cardio fields are set in Columns, once for the programme, not on each row):
    the exercise columns the coach turned on or off (one not set follows the default and what is in use), and the cardio
    fields every cardio of the programme asks, in order (absent: the four, as before). */
export type ProgramColumns = {
  exercise?: Partial<Record<ExerciseColumnKey, boolean>>;
  cardio?: CardioFieldDef[];
  /** The coach's own exercise fields (2 Dec, Alex: "Add a field" on Exercises too), in order; `hidden` one ticked off,
      its column gone from the table, nothing deleted. */
  exerciseOwn?: OwnExerciseField[];
};
export type OwnExerciseField = CardioFieldDef & { hidden?: boolean };

/** At most this many exercise columns on at once, the coach's own among them (the table's width on a laptop). */
export const MAX_EXERCISE_COLUMNS = 8;

/** A figure of the coach's own exercise field as it is saved: trimmed, cut, a bare number its unit. */
export const ownExerciseFigure = (value: string, unit: string) => withCardioUnit(value.trim().slice(0, MAX_CARDIO_FIGURE), unit).slice(0, MAX_CARDIO_FIGURE);

/** A row's own fields that have a figure, in their order, label and figure (the client's band and line). */
export function ownExerciseFigures(row: { own_fields?: CardioFieldDef[] | null; own_values?: Record<string, string> | null }): [string, string][] {
  const values = row.own_values ?? {};
  return (row.own_fields ?? [])
    .map((f): [string, string] => [f.label, Object.prototype.hasOwnProperty.call(values, f.key) && typeof values[f.key] === "string" ? values[f.key].trim() : ""])
    .filter(([, v]) => !!v);
}

/** Columns as they are saved: known exercise keys only, the cardio list cleaned (cleanCardioFields). */
export function cleanProgramColumns(raw: unknown): ProgramColumns {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: ProgramColumns = {};
  if (r.exercise && typeof r.exercise === "object") {
    const ex: Partial<Record<ExerciseColumnKey, boolean>> = {};
    for (const k of EXERCISE_COLUMN_KEYS) {
      const v = (r.exercise as Record<string, unknown>)[k];
      if (typeof v === "boolean") ex[k] = v;
    }
    out.exercise = ex;
  }
  const cardio = cleanCardioFields(r.cardio);
  if (cardio && cardio.length) out.cardio = cardio;
  // The coach's own exercise fields: never a built-in column's key, an own key each (`own-…`).
  if (Array.isArray(r.exerciseOwn)) {
    const own: OwnExerciseField[] = [];
    for (const x of r.exerciseOwn) {
      if (!x || typeof x !== "object") continue;
      const o = x as Record<string, unknown>;
      const label = typeof o.label === "string" ? o.label.trim().slice(0, MAX_CARDIO_FIELD_LABEL) : "";
      if (!label) continue;
      const key = ownCardioFieldKey(label);
      if (own.some((f) => f.key === key) || own.length >= 12) continue;
      const unit = typeof o.unit === "string" ? o.unit.trim().slice(0, MAX_CARDIO_FIELD_UNIT) : "";
      own.push(o.hidden === true ? { key, label, unit, hidden: true } : { key, label, unit });
    }
    if (own.length) out.exerciseOwn = own;
  }
  return out;
}
