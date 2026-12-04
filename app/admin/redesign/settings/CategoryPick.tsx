"use client";

import Picker from "../Picker";
import { TICKET_CATEGORIES, type TicketCategory } from "../../../lib/supportTickets";
import "./category-pick.css";

// A ticket's one category as a dropdown (4 Dec, Alex: "get rid of what kind, where change it for category and make it a
// nice clean dropdown, also on the coach side"): a clean line reading the category picked (`Choose` grey until one is),
// its chevron on the right, the floating list in the ⋯ menu's look as wide as the line, six rows then it scrolls. The
// coach's New ticket in the chat panel, and the staff admin's New ticket and Complete.
export function CategoryPick({ value, onChange }: { value: TicketCategory | null; onChange: (c: TicketCategory) => void }) {
  return (
    <Picker<string>
      value={value ?? ""}
      options={TICKET_CATEGORIES.map((c) => ({ value: c.key, label: c.word }))}
      onChange={(v) => onChange(v as TicketCategory)}
      label="Category"
      empty="Choose"
      className={`sup-catpick${value ? "" : " empty"}`}
      menuClassName="sup-catmenu"
    />
  );
}
