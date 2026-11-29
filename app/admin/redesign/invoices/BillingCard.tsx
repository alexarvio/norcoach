"use client";

import { useEffect, useState } from "react";
import type { InvoiceLine, InvoicePays } from "../../../lib/db";
import PlanPicker from "../../PlanPicker";
import DatePick from "../DatePick";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "../../../components/ui/dropdown-menu";
import { MoreIcon, TrashIcon } from "../../../components/icons";
import { setInvoiceRepeatPausedAction, updateInvoiceRepeatAction } from "../../../lib/actions";
import { setClientPlanPriceAction } from "../../../lib/planActions";
import { autopayWords } from "../../../lib/payWords";
import { dayMonth } from "../../../lib/dayMonth";
import { SepJoin } from "../Sep";
import type { DraftInvoices } from "../loaders";
import { cents, currencySign, daysBetween, everyLong, figure, fill, inDays, money, num, planLineIndex, wholeMoney } from "./invoiceBits";

// The Billing card (26 Nov, Alex: docs/boards/client-invoices-mockup.html, A, "the billing is on the screen"): the rust
// strip and the Recurring table made one card of facts across, each a label over its value: the Plan (its rhythm, since
// when), the Price (the client's own with the plan's struck beside it, typed in place, from the next invoice on), the
// Next invoice (how soon and what it comes to), and how they pay (Automatic and the card, Link, or Bank transfer; a
// declined charge in rust with its next retry). Its state pill after the title, its actions in the ⋯ (a paused one's
// Resume in words on the head). Not billed, the same card with what it would bill and Start billing as its one action.
//
// Since 29 Nov (Alex: A of docs/boards/billing-card-mockup.html, "we should also be able to just select a plan from
// invoices"), the card's boxes are where billing is set, not only read: the Plan is the coach's plans in the floating
// list (the one PlanPicker Home's Details has, + New plan at its foot, a change while billing asking first), the Price
// typed in place, the First (or Next) invoice a date box, Pays by the Link | Bank transfer capsule. Not billed, Start
// billing, the brand pill, starts it from the card itself (no pop-up), once a plan that bills is on and a day is set.

/** What Start billing sends: the first invoice's day, its lines at the price typed, how they pay. */
export type StartBilling = { issueDate: string; lines: InvoiceLine[]; pays: InvoicePays };

type Billing = DraftInvoices["billing"];
type Series = NonNullable<Billing["series"]>;
export type BillingActs = {
  /** Runs a change, reads the page again, and says only a failure. */
  act: (fn: () => Promise<unknown>, failed: string) => void;
  onStart: (v: StartBilling) => void;
  onEditLines: (s: Series) => void;
  onStop: (s: Series | DraftInvoices["repeats"][number]) => void;
  onForget: () => void;
};

export function BillingSection({ clientId, firstName, plan, acts, starting = false }: { clientId: number; firstName: string; plan: DraftInvoices; acts: BillingActs; /** Start billing is on its way: the pill waits. */ starting?: boolean }) {
  const b = plan.billing;
  const cur = b.currency;
  const s = b.series;
  const today = plan.today;
  // The series is the plan's when it bills the plan the client is on: only then is the price theirs to change here.
  const onPlan = !!(s && b.plan && s.planId === b.plan.id);
  // Their price is typed in place on the plan's series, and before billing starts on the plan they are on.
  const priceEditable = onPlan || (!s && !!b.plan);
  // Not billed yet: the first invoice's day and how they pay, held here until Start billing.
  const [firstDay, setFirstDay] = useState(today);
  const [firstPays, setFirstPays] = useState<InvoicePays>(plan.compose.canPayByLink ? "link" : "bank");
  const [editing, setEditing] = useState(false);
  const [price, setPrice] = useState("");
  // Saves still on their way that Start billing must not run ahead of (29 Nov, review): a plan just picked (the card's
  // plan is the old one until the page has read it again) and a price just saved.
  const [pickingPlan, setPickingPlan] = useState<string | null | undefined>(undefined);
  const [savingPrice, setSavingPrice] = useState<number | null | undefined>(undefined);
  const planNow = b.plan?.id ?? null;
  const priceNow = b.ownPrice;
  useEffect(() => {
    if (pickingPlan !== undefined && pickingPlan === planNow) setPickingPlan(undefined);
  }, [pickingPlan, planNow]);
  useEffect(() => {
    if (savingPrice !== undefined && savingPrice === priceNow) setSavingPrice(undefined);
  }, [savingPrice, priceNow]);
  // Switching a running series to Bank transfer while it charges automatically asks first: it ends the automatic payment.
  const [askBank, setAskBank] = useState(false);
  const startEdit = () => {
    setPrice(String(b.price ?? ""));
    setEditing(true);
  };
  const typed = num(price);
  const priceOk = Number.isFinite(typed) && typed > 0;
  const savePrice = (n: number | null) => {
    setEditing(false);
    // Their own price, or none when it is the plan's (the server keeps none for the plan's own figure).
    setSavingPrice(n == null || n === b.plan?.price ? null : n);
    acts.act(async () => {
      if (!(await setClientPlanPriceAction(clientId, n))) {
        setSavingPrice(undefined);
        throw new Error();
      }
    }, "Price not saved");
  };

  // A declined automatic charge on one of their invoices, the latest: the Pays by cell says so in rust.
  const failed = plan.invoices.find((r) => r.state === "charge_failed" && r.charge);
  const others = plan.repeats.filter((r) => r.id !== s?.id);

  const pill = b.state === "active" ? { cls: " live", text: "Active" } : b.state === "paused" ? { cls: "", text: "Paused" } : { cls: "", text: "Not billed" };

  const plans = plan.compose.plans.filter((p) => !p.archived || p.id === b.plan?.id).map(({ id, name, price, every }) => ({ id, name, price, every }));
  // The plan is picked here while nothing bills them, or while the series bills the plan they are on (a series of
  // their own, made by hand before plans, keeps its words).
  const picks = !s || onPlan;
  const bills = !!(b.plan && b.plan.price != null && b.plan.price > 0 && b.plan.every);
  const waiting = starting || editing || pickingPlan !== undefined || savingPrice !== undefined;
  const canStart = !s && b.canStart && bills && !!firstDay && !waiting;
  const start = () => {
    if (!canStart || !b.plan) return;
    const p = b.plan;
    const lines = p.lines.length ? p.lines : [{ description: p.name, quantity: 1, unit_price: b.price ?? p.price ?? 0 }];
    const at = planLineIndex(lines, p.name);
    const priced = lines.map((l, i) => (i === at ? { ...l, unit_price: b.price ?? p.price ?? 0 } : l));
    // Link only while the coach takes payments online, read as it is sent (never the value held since the card opened).
    acts.onStart({ issueDate: firstDay, lines: priced, pays: plan.compose.canPayByLink ? firstPays : "bank" });
  };
  const paysCapsule = (value: InvoicePays, onPick: (v: InvoicePays) => void) => (
    <div className="rd-btn-group riv-cap" role="radiogroup" aria-label={`How ${firstName} pays`}>
      {(["link", "bank"] as const).map((v) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? "on" : ""} disabled={v === "link" && !plan.compose.canPayByLink && value !== "link"} onClick={() => value !== v && onPick(v)}>
          {v === "link" ? "Link" : "Bank transfer"}
        </button>
      ))}
    </div>
  );

  const planFact = picks ? (
    <>
      <PlanPicker clientId={clientId} plans={plans} planId={b.plan?.id ?? null} currency={cur} billedNext={onPlan && s ? s.next : null} className="riv-ctl riv-planpick" empty="Choose a plan" autoBill={false} onPicking={(id) => setPickingPlan(id === "new" ? "new" : id)} />
      {b.plan && (
        <small>
          <SepJoin parts={[everyLong(s?.every ?? b.plan.every), s ? `since ${dayMonth(s.started)}` : null]} />
        </small>
      )}
    </>
  ) : b.plan ? (
    <>
      <b>{b.plan.name}</b>
      <small>
        <SepJoin parts={[everyLong(s?.every ?? b.plan.every), s ? `since ${dayMonth(s.started)}` : null]} />
      </small>
    </>
  ) : (
    // A series of their own with no plan behind it: what it bills.
    <>
      <b>{fill(s!.lines[0]?.description || "Invoice", s!.next)}</b>
      <small>
        <SepJoin parts={[everyLong(s!.every), `since ${dayMonth(s!.started)}`]} />
      </small>
    </>
  );

  const priceShown =
    onPlan || !s ? (
      b.price != null ? (
        <>
          <b>
            {wholeMoney(b.price, cur)}
            {b.ownPrice != null && b.plan?.price != null && b.ownPrice !== b.plan.price && <s>{wholeMoney(b.plan.price, cur)}</s>}
          </b>
          <small>{b.ownPrice != null ? <SepJoin parts={[`${firstName}'s own`, b.ownSince ? `from ${dayMonth(b.ownSince)}` : null]} /> : "Plan price"}</small>
        </>
      ) : (
        <b className="none">—</b>
      )
    ) : (
      <>
        <b>{wholeMoney(s!.total, cur)}</b>
        <small>{s!.lines.length > 1 ? `${s!.lines.length} lines` : "Each invoice"}</small>
      </>
    );

  const payWords = () => {
    if (!s) return b.plan ? paysCapsule(firstPays, setFirstPays) : <b className="none">—</b>;
    const setPays = (v: InvoicePays) => acts.act(() => okOr(updateInvoiceRepeatAction(clientId, s.id, { pays: v })), "Not changed");
    const capsule = askBank ? (
      // Nothing destructive on one click (design rules 4): it ends the automatic payment, so it asks in place.
      <span className="riv-ask">
        <span>Automatic payment stops.</span>
        <button type="button" className="riv-act grey" onClick={() => setAskBank(false)}>
          Cancel
        </button>
        <button
          type="button"
          className="riv-act"
          onClick={() => {
            setAskBank(false);
            setPays("bank");
          }}
        >
          Switch
        </button>
      </span>
    ) : (
      paysCapsule(s.pays === "bank" ? "bank" : "link", (v) => (v === "bank" && (s.auto || b.autopay) ? setAskBank(true) : setPays(v)))
    );
    if (s.pays === "bank")
      return (
        <>
          {capsule}
          <small>Marked by hand</small>
        </>
      );
    if (b.autopay) {
      const card = autopayWords({ ...b.autopay });
      const declined = failed?.charge;
      return (
        <>
          {capsule}
          <small>
            {declined ? (
              <SepJoin parts={[card, <em key="d">Declined</em>, declined.attempt < declined.of && declined.nextAt ? `retry ${declined.attempt + 1} of ${declined.of} on ${dayMonth(new Date(declined.nextAt))}` : `${declined.of} retries failed`]} />
            ) : s.auto ? (
              <SepJoin parts={[card, <span key="a" className="ok">Automatic</span>]} />
            ) : (
              <SepJoin parts={[card, "Automatic off"]} />
            )}
          </small>
        </>
      );
    }
    return (
      <>
        {capsule}
        <small>
          <SepJoin parts={[b.email, s.auto ? "Automatic offered" : null]} />
        </small>
      </>
    );
  };

  const nextFact = () => {
    if (!s) {
      return (
        <>
          <span className="rls-fig-label">First invoice</span>
          {b.plan ? <DatePick value={firstDay} onChange={setFirstDay} label="First invoice" min={today} className="riv-daypick riv-ctlday" /> : <b className="none">—</b>}
          {b.plan && firstDay && <small>{inDays(daysBetween(today, firstDay))}</small>}
        </>
      );
    }
    if (s.paused)
      return (
        <>
          <span className="rls-fig-label">Next invoice</span>
          <b className="none">—</b>
          <small>Paused</small>
        </>
      );
    return (
      <>
        <span className="rls-fig-label">Next invoice</span>
        <DatePick value={s.next} onChange={(d) => d && d >= today && d !== s.next && acts.act(() => okOr(updateInvoiceRepeatAction(clientId, s.id, { next: d })), "Date not saved")} label="Next invoice" min={today} className="riv-daypick riv-ctlday" />
        <small>
          <SepJoin parts={[inDays(daysBetween(today, s.next)), money(s.total, cur)]} />
        </small>
      </>
    );
  };

  return (
    <section className="rls-section" aria-label="Billing">
      <div className="trn-weekhead riv-billhead">
        <div className="riv-billtitle">
          <h2>Billing</h2>
          <span className={`trn-state${pill.cls}`}>{pill.text}</span>
        </div>
        {s && (
          <div className="trn-weekhead-actions">
            {s.paused && (
              <button type="button" className="riv-act" onClick={() => acts.act(() => setInvoiceRepeatPausedAction(clientId, s.id, false), "Not resumed")}>
                Resume
              </button>
            )}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger className="trn-row-more" aria-label="More for billing">
                <MoreIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="pb-menu">
                <DropdownMenuItem onSelect={() => acts.onEditLines(s)}>Edit lines</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => acts.act(() => setInvoiceRepeatPausedAction(clientId, s.id, !s.paused), s.paused ? "Not resumed" : "Not paused")}>{s.paused ? "Resume" : "Pause"}</DropdownMenuItem>
                {s.pays !== "bank" && (
                  <>
                    {s.auto ? (
                      <DropdownMenuItem onSelect={() => acts.act(() => okOr(updateInvoiceRepeatAction(clientId, s.id, { auto: false })), "Not changed")}>Stop automatic payment</DropdownMenuItem>
                    ) : (
                      plan.compose.canPayByLink && <DropdownMenuItem onSelect={() => acts.act(() => okOr(updateInvoiceRepeatAction(clientId, s.id, { auto: true })), "Not changed")}>Charge automatically</DropdownMenuItem>
                    )}
                  </>
                )}
                {b.autopay && <DropdownMenuItem onSelect={acts.onForget}>Forget {autopayWords({ ...b.autopay })}</DropdownMenuItem>}
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => acts.onStop(s)}>
                  <TrashIcon /> Stop
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      <div className={`rls-card riv-bill${s ? "" : " start"}`}>
        <div className="riv-bgrid">
          <div className="riv-bf">
            <span className="rls-fig-label">Plan</span>
            {planFact}
          </div>
          {/* The price typed in place (A): a click on it; Save from the next invoice on, or at once before billing starts. */}
          {priceEditable && editing ? (
            <div className="riv-bf editing">
              <span className="rls-fig-label">Price</span>
              <span className="riv-money big">
                <span className="riv-cur">{currencySign(cur)}</span>
                <input
                  className="riv-in num"
                  inputMode="decimal"
                  value={price}
                  onChange={(e) => setPrice(figure(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && priceOk) savePrice(cents(typed));
                    if (e.key === "Escape") setEditing(false);
                  }}
                  autoFocus
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label={`${firstName}'s price`}
                />
                {b.plan?.price != null && priceOk && cents(typed) !== b.plan.price && <s>{wholeMoney(b.plan.price, cur)}</s>}
              </span>
              <span className="riv-editfoot">
                <span>{s ? `From ${dayMonth(s.next)}` : ""}</span>
                <span className="riv-gap" />
                {b.ownPrice != null && b.plan?.price != null && (
                  <button type="button" className="riv-act grey" onClick={() => savePrice(null)}>
                    Back to {wholeMoney(b.plan.price, cur)}
                  </button>
                )}
                <button type="button" className="riv-act grey" onClick={() => setEditing(false)}>
                  Cancel
                </button>
                <button type="button" className="riv-go" disabled={!priceOk} onClick={() => priceOk && savePrice(cents(typed))}>
                  Save
                </button>
              </span>
            </div>
          ) : priceEditable ? (
            <button type="button" className="riv-bf edit" onClick={startEdit} aria-label={`Change ${firstName}'s price`}>
              <span className="rls-fig-label">Price</span>
              {priceShown}
            </button>
          ) : (
            <div className="riv-bf">
              <span className="rls-fig-label">Price</span>
              {priceShown}
            </div>
          )}
          <div className="riv-bf">{nextFact()}</div>
          <div className="riv-bf">
            <span className="rls-fig-label">Pays by</span>
            {payWords()}
          </div>
        </div>
        {/* Not billed: Start billing, the brand pill, off until a plan that bills and a day are set (29 Nov). */}
        {!s && (
          <button type="button" className="riv-go riv-startbtn" disabled={!canStart} onClick={start}>
            Start billing
          </button>
        )}
      </div>

      {/* Another series of theirs beside the plan's (one made by hand with Repeat): compactly under the card. */}
      {others.length > 0 && (
        <div className="rls-card riv-others">
          {others.map((r) => (
            <div key={r.id} className="riv-other">
              <span className="riv-every">{everyLong(r.every)}</span>
              <span className="riv-what-main">{fill(r.lines[0]?.description ?? "Invoice", r.next)}</span>
              <span className="riv-date">{r.paused ? "—" : `Next ${dayMonth(r.next)}`}</span>
              <span className="riv-total">{money(r.total, r.currency)}</span>
              <span className={`trn-state riv-pill${r.paused ? "" : " live"}`}>{r.paused ? "Paused" : "Active"}</span>
              <span className="riv-othermore">
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger className="trn-row-more" aria-label="More for this series">
                    <MoreIcon />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="pb-menu">
                    <DropdownMenuItem onSelect={() => acts.act(() => setInvoiceRepeatPausedAction(clientId, r.id, !r.paused), r.paused ? "Not resumed" : "Not paused")}>{r.paused ? "Resume" : "Pause"}</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => acts.onStop(r)}>
                      <TrashIcon /> Stop
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

async function okOr(p: Promise<boolean>) {
  if (!(await p)) throw new Error();
}
