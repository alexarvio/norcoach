"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addClientPlanAction, setClientPlanAction } from "../lib/planActions";
import { billPlanIfAutoAction } from "../lib/planBillingActions";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import { ChevronDownIcon } from "../components/icons";
import type { InvoiceEvery } from "../lib/db";
import { dayMonth } from "../lib/dayMonth";
import { newOnceKey } from "../lib/onceKey";
import { PLAN_EVERY, planFacts, type PlanChoice } from "../lib/planText";
import { SepJoin } from "./redesign/Sep";

// The plan a client is on (23 Oct, Alex; 28 Oct: prices): one of the coach's, picked from the floating list (design
// rules 6), each with its price and rhythm grey on its right, None to take it off; + New plan pinned at its foot opens
// the name, the price and how often in the same panel, Cancel in words and an ink Add, and puts the client on the new
// plan. While a series bills their plan, a pick that changes it asks in the panel first: billing moves to the new plan
// from its next day, or stops (none, or a plan with no price). Shown at once; the page re-reads after the save.
// Shared since 29 Nov (Alex: "we should also be able to just select a plan from invoices"): Home's Details and the
// Invoices tab's Billing card (BillingCard.tsx) draw this one picker, each its own button look (`className`, `empty`).
export default function PlanPicker({ clientId, plans, planId, currency, billedNext, className = "cc-cell-v cc-plan", empty = "Pick", autoBill = true, onPicking }: { clientId: number; plans: PlanChoice[]; planId: string | null; currency: string; billedNext: string | null; /** The button's look. */ className?: string; /** Its words with no plan. */ empty?: string; /** Start billing on a pick when the coach's switch says so (Details); the Billing card has its own Start billing. */ autoBill?: boolean; /** The plan being saved (a new one's id once made), so a caller can wait for it. */ onPicking?: (id: string | null) => void }) {
  const router = useRouter();
  const [, startSaving] = useTransition();
  const [open, setOpen] = useState(false);
  const [making, setMaking] = useState(false);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [every, setEvery] = useState<InvoiceEvery>("month");
  // A pick waiting on the billing question: a plan's id, or null for None.
  const [asking, setAsking] = useState<{ id: string | null } | null>(null);
  // What is shown follows a pick at once, and the server's value whenever that changes (by content, not identity).
  const [picked, setPicked] = useState<{ value: string | null; base: string | null } | null>(null);
  const shown = picked && picked.base === planId ? picked.value : planId;
  const setShown = (value: string | null) => setPicked({ value, base: planId });
  const [added, setAdded] = useState<PlanChoice[]>([]);
  const list = [...plans, ...added.filter((a) => !plans.some((p) => p.id === a.id))];
  const current = list.find((p) => p.id === shown) ?? null;
  const priceNum = price.trim() === "" ? null : Number(price.replace(",", "."));
  const priceBad = priceNum != null && !(Number.isFinite(priceNum) && priceNum >= 0);
  const bills = (p: Pick<PlanChoice, "price" | "every"> | null) => !!p && p.price != null && p.price > 0 && !!p.every;
  const billed = billedNext != null && shown === planId;
  // What a change does to billing, said before it is made.
  const moveWords = (to: Pick<PlanChoice, "name" | "price" | "every"> | null) => (to && bills(to) ? `Billing moves to ${to.name} from ${dayMonth(billedNext ?? "")}.` : "Billing stops.");
  const close = () => {
    setOpen(false);
    setMaking(false);
    setAsking(null);
    setName("");
    setPrice("");
    setEvery("month");
  };
  const save = (id: string | null) => {
    close();
    setShown(id);
    onPicking?.(id);
    startSaving(async () => {
      const ok = await setClientPlanAction(clientId, id);
      // Start billing when a client gets a plan (23 Nov, Alex: Settings, Invoicing & payments): the coach's switch
      // decides on the server, and only while nothing bills the client yet.
      if (ok && id != null && autoBill) await billPlanIfAutoAction(clientId).catch(() => null);
      router.refresh();
    });
  };
  const pick = (id: string | null) => {
    if (id === shown) return close();
    if (billed) return setAsking({ id });
    save(id);
  };
  const create = () => {
    const clean = name.trim();
    if (!clean || priceBad) return;
    const v = { name: clean, price: priceNum, every };
    const onceKey = newOnceKey();
    close();
    onPicking?.("new");
    startSaving(async () => {
      const made = await addClientPlanAction(clientId, v, onceKey);
      if (made) {
        setAdded((a) => [...a, made]);
        setShown(made.id);
        onPicking?.(made.id);
        if (autoBill) await billPlanIfAutoAction(clientId).catch(() => null);
      }
      router.refresh();
    });
  };
  const asked = asking ? (asking.id == null ? null : (list.find((p) => p.id === asking.id) ?? null)) : null;
  const lit = asking ? asking.id : shown;
  return (
    <Popover open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <PopoverTrigger asChild>
        <button type="button" className={`${className}${current ? "" : " add"}`} aria-label={current ? `Plan: ${current.name}. Change` : "Pick a plan"}>
          <span>{current ? current.name : empty}</span>
          <ChevronDownIcon />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="cc-plan-pop">
        {making ? (
          <form
            className="cc-plan-new"
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              create();
            }}
          >
            <span className="dlh-label">New plan</span>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Name" aria-label="Name of the new plan" />
            <input className={priceBad ? "bad" : ""} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.,]/g, ""))} placeholder={`Price in ${currency}`} aria-label="Price" />
            <div className="rd-btn-group cc-plan-every" role="radiogroup" aria-label="How often">
              {PLAN_EVERY.map((e) => (
                <button key={e.value} type="button" role="radio" aria-checked={every === e.value} className={every === e.value ? "on" : ""} onClick={() => setEvery(e.value)}>
                  {e.label}
                </button>
              ))}
            </div>
            {billed && <span className="cc-plan-ask-words">{moveWords({ name: name.trim() || "it", price: priceNum, every })}</span>}
            <span className="cc-plan-new-foot">
              <button type="button" className="cc-plan-cancel" onClick={() => setMaking(false)}>
                Cancel
              </button>
              <button type="submit" className="cc-plan-add" disabled={!name.trim() || priceBad}>
                Add
              </button>
            </span>
          </form>
        ) : (
          <>
            <div className="cc-plan-list" role="listbox" aria-label="Plans">
              {list.length === 0 && <p className="cc-plan-empty">No plans yet</p>}
              {list.map((p) => (
                <button key={p.id} type="button" role="option" aria-selected={p.id === lit} className={`cc-plan-row${p.id === lit ? " on" : ""}`} onClick={() => pick(p.id)}>
                  <span>{p.name}</span>
                  <small>
                    <SepJoin parts={planFacts(p, currency)} />
                  </small>
                </button>
              ))}
              {current && (
                <button type="button" role="option" aria-selected={!!asking && asking.id == null} className={`cc-plan-row none${asking && asking.id == null ? " on" : ""}`} onClick={() => pick(null)}>
                  <span>None</span>
                </button>
              )}
            </div>
            {asking ? (
              // The billing question, in the panel itself (design rules 4: nothing destructive on one click).
              <div className="cc-plan-ask">
                <span className="cc-plan-ask-words">{moveWords(asked)}</span>
                <span className="cc-plan-new-foot">
                  <button type="button" className="cc-plan-cancel" onClick={() => setAsking(null)}>
                    Cancel
                  </button>
                  {bills(asked) ? (
                    <button type="button" className="cc-plan-add" onClick={() => save(asking.id)}>
                      Move
                    </button>
                  ) : (
                    <button type="button" className="cc-plan-stop" onClick={() => save(asking.id)}>
                      Stop
                    </button>
                  )}
                </span>
              </div>
            ) : (
              <button type="button" className="cc-plan-make" onClick={() => setMaking(true)}>
                + New plan
              </button>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
