"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cancelNextSwitchAction, openBillingPortalAction, previewNorcoachSwitchAction, switchNorcoachPlanAction } from "../../../lib/billingActions";
import type { BillingView } from "../../../lib/billing";
import { switchCanBeNow, type NorcoachInterval, type NorcoachPlan, type NorcoachPlanKey } from "../../../lib/norcoachPlans";
import type { NorcoachInvoice } from "../../../lib/stripe";
import { dayMonth, logDate } from "../../../lib/dayMonth";
import { planMoney } from "../../../lib/planText";
import { Dialog, DialogClose, DialogContent } from "../../../components/ui/dialog";
import { PopupTitle } from "../PopupWho";
import { ConfirmText, ConfirmThing } from "../ConfirmParts";
import { SepJoin } from "../Sep";
import { Capsule, Part, Pill, Row, State, Word } from "./Rows";
import "./membership.css";

// Settings › Membership (29 Nov, Alex: A of docs/boards/norcoach-membership-mockup.html): what a coach pays Norcoach.
// On top an identity card as Branding's and Profile's, in Norcoach's own dark (never the coach's colour: it is
// Norcoach's): the plan's name and price big, its state as a pill (Trial, 9 days left), the date that matters and the
// card; the paper under it with how many clients the plan holds as a thin bar, and Manage billing (Stripe's own page).
// Then Norcoach's plans as three cards under Monthly | Yearly, the one they are on outlined with Current; Choose (no live
// plan: Stripe's checkout, with the trial when not had) or Switch (asks first, then moves the subscription, Stripe
// charging or crediting the difference) in the coach's colour, as every action in their admin. A coach Norcoach lets use
// it free sees their plan as Free and the plans with no action. Then From Norcoach, the invoices Stripe has, a log row
// each with its PDF. The plans are norcoachPlans.ts's; the section shows only once billing is on (membershipOn).

export type MembershipData = {
  view: BillingView;
  /** The plan they are on and how often, from Stripe's word (null: none yet, or the single price from before). */
  current: { key: NorcoachPlanKey; interval: NorcoachInterval } | null;
  /** A switch waiting for the next payment date (5 Dec): the plan, how often and the day. */
  next: { key: NorcoachPlanKey; interval: NorcoachInterval; from: string } | null;
  plans: NorcoachPlan[];
  currency: string;
  /** Their clients now (the example client left out). */
  clients: number;
  card: { brand: string; last4: string; expMonth?: number | null; expYear?: number | null } | null;
  invoices: NorcoachInvoice[];
  /** The test copy's preview: shown, nothing can be bought. */
  preview: boolean;
};

const BRANDS: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "Amex", discover: "Discover", jcb: "JCB", unionpay: "UnionPay", diners: "Diners" };
const cardWords = (c: { brand: string; last4: string }) => `${BRANDS[c.brand] ?? "Card"} •••• ${c.last4}`;
/** The card's brand as a small word on its tile (no logos of theirs). */
const BRAND_MARK: Record<string, string> = { visa: "VISA", mastercard: "MC", amex: "AMEX", discover: "DISC", jcb: "JCB", unionpay: "UPAY", diners: "DINERS" };
const daysUntil = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
const INVOICE_STATE: Record<string, { word: string; tone?: "good" | "ink" | "rust" }> = { paid: { word: "Paid", tone: "good" }, open: { word: "Due", tone: "ink" }, uncollectible: { word: "Failed", tone: "rust" }, void: { word: "Void" }, draft: { word: "Draft" } };

export default function MembershipSettings({ data }: { data: MembershipData }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const { view, current, next, plans, currency, clients, card, invoices, preview } = data;
  const [interval, setInterval] = useState<NorcoachInterval>(current?.interval ?? "month");
  const [asking, setAsking] = useState<NorcoachPlan | null>(null);
  // The pop-up's When (5 Dec, Alex: A of docs/boards/plan-upgrade-mockup.html): now, paying the difference today, or on
  // the next payment date, nothing today. Stripe's figure for now is read as the pop-up opens.
  const [when, setWhen] = useState<"now" | "next">("now");
  const [quote, setQuote] = useState<{ today: number | null; at: number; nextDate: string | null } | null>(null);
  const plan = plans.find((p) => p.key === current?.key) ?? null;
  const free = view.status === "free";
  // Choose with no live plan; Switch while one runs; nothing for a free account.
  const live = !free && !view.canSubscribe;
  const trialing = view.status === "trialing";
  const money = (n: number) => planMoney(n, currency);
  const nextPlan = next ? (plans.find((p) => p.key === next.key) ?? null) : null;

  const go = (p: NorcoachPlan, w: "now" | "next" = "now", at?: number) =>
    start(async () => {
      const r = await switchNorcoachPlanAction(p.key, interval, typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()), w, at);
      if (r.url) window.location.href = r.url;
      else if (r.error) toast.error(r.error);
      else router.refresh();
    });
  const ask = (p: NorcoachPlan) => {
    setAsking(p);
    setWhen(switchCanBeNow(current, { key: p.key, interval }) ? "now" : "next");
    setQuote(null);
    void previewNorcoachSwitchAction(p.key, interval).then((q) => setQuote({ today: q.today, at: q.at, nextDate: q.nextDate }));
  };
  const cancelNext = () =>
    start(async () => {
      const r = await cancelNextSwitchAction();
      if (r.error) toast.error(r.error);
      else router.refresh();
    });
  const manage = () =>
    start(async () => {
      const r = await openBillingPortalAction();
      if (r.url) window.location.href = r.url;
      else toast.error(r.error ?? "Stripe did not answer. Try again.");
    });
  // Payment method's Change: Stripe's page straight on the card (3 Dec, Alex).
  const changeCard = () =>
    start(async () => {
      const r = await openBillingPortalAction(true);
      if (r.url) window.location.href = r.url;
      else toast.error(r.error ?? "Stripe did not answer. Try again.");
    });

  // The date that matters now, as Account's row said it.
  const dateLine =
    view.access.state === "grace" && view.access.until
      ? `Read-only from ${dayMonth(view.access.until)}`
      : view.status === "trialing" && view.trialEnd
        ? `First payment ${dayMonth(view.trialEnd)}`
        : view.status === "active" && view.periodEnd
          ? `${view.cancelAtPeriodEnd ? "Ends" : "Next payment"} ${dayMonth(view.periodEnd)}`
          : null;
  const pillWord = view.status === "trialing" && view.trialEnd ? <SepJoin parts={["Trial", `${daysUntil(view.trialEnd)} days left`]} /> : view.pill.word;
  const limit = plan?.clients ?? null;

  return (
    <>
      <Part label="Your plan" bare>
        <div className="rmb-card">
          <div className="rmb-band">
            <span className="rmb-state">{pillWord}</span>
            <span className="rmb-eyebrow">Norcoach</span>
            <div className="rmb-big">
              <b>{free ? "Free" : (plan?.name ?? "Norcoach")}</b>
              {plan && current && <span>{current.interval === "year" ? `${money(plan.year)} a year` : `${money(plan.month)} a month`}</span>}
            </div>
            <div className="rmb-facts">
              <SepJoin parts={[dateLine, card ? cardWords(card) : null]} />
            </div>
          </div>
          <div className="rmb-paper">
            {/* A switch waiting for the next payment date, with Cancel to stay on the plan they have (5 Dec, Alex). */}
            {next && nextPlan && (
              <div className="rmb-next">
                <span>
                  Switching to <b>{nextPlan.name}{next.interval !== current?.interval ? (next.interval === "year" ? " yearly" : " monthly") : ""}</b> on {dayMonth(next.from)}
                </span>
                {!preview && (
                  <button type="button" className="rmb-word" onClick={cancelNext} disabled={busy}>
                    Cancel
                  </button>
                )}
              </div>
            )}
            <div className="rmb-meter">
              <span>
                <b>{clients}</b> {limit != null ? `of ${limit} clients` : clients === 1 ? "client" : "clients"}
              </span>
              {view.hasCustomer && !preview && (
                <button type="button" className="rmb-word" onClick={manage} disabled={busy}>
                  {busy ? "Opening Stripe…" : "Manage billing"}
                </button>
              )}
            </div>
            {limit != null && (
              <div className="rmb-track" aria-hidden="true">
                <i style={{ width: `${Math.min(100, (clients / limit) * 100)}%` }} className={clients >= limit - 2 ? "over" : ""} />
              </div>
            )}
          </div>
        </div>
      </Part>

      {/* The card they pay Norcoach with (3 Dec, Alex: C of docs/boards/subscribe-and-card-mockup.html, "to edit delete or
          add a card"): one row, its brand and last four, its expiry grey, Default, and Change (Add a card with none), which
          opens Stripe's own card page and comes back here; adding, removing and the default are done there. */}
      {view.hasCustomer && !free && (
        <Part label="Payment method">
          <Row
            name={card ? cardWords(card) : "No card"}
            fact={card?.expMonth && card.expYear ? `Expires ${String(card.expMonth).padStart(2, "0")}/${String(card.expYear).slice(-2)}` : undefined}
            icon={
              card && BRAND_MARK[card.brand] ? (
                // The network's own logo (3 Dec, Alex: "download the visa mastercard, etc icons"; public/brand/cards).
                // eslint-disable-next-line @next/next/no-img-element
                <img className="rmb-brand-img" src={`/brand/cards/${card.brand}.svg`} alt="" width={38} height={24} />
              ) : (
                <span className={`rmb-brand${card ? "" : " none"}`} aria-hidden="true">{card ? "CARD" : ""}</span>
              )
            }
          >
            {card && <State tone="good">Default</State>}
            {!preview && (
              <Word onClick={changeCard} disabled={busy}>
                {busy ? "Opening Stripe…" : card ? "Change" : "Add a card"}
              </Word>
            )}
          </Row>
        </Part>
      )}

      <Part label="Plans" action={<Capsule value={interval} options={[{ value: "month", label: "Monthly" }, { value: "year", label: "Yearly" }]} onChange={setInterval} label="How often" />} bare>
        <div className="rmb-tiles">
          {plans.map((p) => {
            const here = !!current && current.key === p.key && current.interval === interval;
            const price = interval === "year" ? p.year : p.month;
            return (
              <div key={p.key} className={`rmb-tile${current?.key === p.key ? " cur" : ""}`}>
                {current?.key === p.key && <State tone="ink">Current</State>}
                <b className="rmb-name">{p.name}</b>
                <div className="rmb-price">
                  <b>{money(price)}</b>
                  <span>{interval === "year" ? "a year" : "a month"}</span>
                </div>
                <small className="rmb-cap">{p.clients != null ? `Up to ${p.clients} clients` : "No client limit"}</small>
                <ul className="rmb-list">
                  {p.features.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
                {/* A plan too small for their clients (5 Dec, Alex: "we just tell them to delete x amount of clients
                    before downgrading"): the count to delete over the pill, which stays greyed until they fit. */}
                {!free && !here && p.clients != null && clients > p.clients && (
                  <small className="rmb-fit">{`You have ${clients} clients. Delete ${clients - p.clients} to switch to ${p.name}.`}</small>
                )}
                {!free && !here && (
                  <Pill go className="rmb-go" disabled={busy || preview || (p.clients != null && clients > p.clients)} onClick={() => (live ? ask(p) : go(p))}>
                    {live ? "Switch" : "Choose"}
                  </Pill>
                )}
              </div>
            );
          })}
        </div>
      </Part>

      {invoices.length > 0 && (
        <Part label="From Norcoach" fact="Invoices" bare>
          <div className="rmb-log">
            {invoices.map((i) => {
              const st = INVOICE_STATE[i.status] ?? { word: i.status };
              return (
                <div key={i.id} className="rmb-lrow">
                  <span className="rd-logdate">{logDate(i.date)}</span>
                  <span className="rmb-what">{i.what || "Norcoach"}</span>
                  <span className="rmb-amt">{planMoney(i.total, i.currency)}</span>
                  <State tone={st.tone}>{st.word}</State>
                  {i.pdf ? (
                    <a className="rmb-word" href={i.pdf} target="_blank" rel="noreferrer">
                      PDF
                    </a>
                  ) : (
                    <span />
                  )}
                </div>
              );
            })}
          </div>
        </Part>
      )}

      {/* Switch asks first (design rules 4: the confirm anatomy): the plan itself, what changes, Cancel and the verb. */}
      <Dialog open={!!asking} onOpenChange={(o) => !o && setAsking(null)}>
        {asking && (
          <DialogContent className="dlh">
            <div className="dlh-head">
              <PopupTitle>{`Switch to ${asking.name}?`}</PopupTitle>
              <DialogClose className="dlh-x" aria-label="Close">
                ✕
              </DialogClose>
            </div>
            <ConfirmThing name={asking.name} facts={[asking.clients != null ? `Up to ${asking.clients} clients` : "No client limit", interval === "year" ? "Yearly" : "Monthly"]} aside={`${money(interval === "year" ? asking.year : asking.month)} ${interval === "year" ? "a year" : "a month"}`} />
            {(() => {
              const price = `${money(interval === "year" ? asking.year : asking.month)} ${interval === "year" ? "a year" : "a month"}`;
              const day = quote?.nextDate ?? view.periodEnd;
              const dayWord = day ? dayMonth(day) : "your next payment date";
              if (trialing) return <ConfirmText>From today. Nothing is charged until your trial ends.</ConfirmText>;
              // A smaller plan, or yearly to monthly: on the next payment date only, nothing to choose.
              if (!switchCanBeNow(current, { key: asking.key, interval })) return <ConfirmText>{`You keep ${plan?.name ?? "your plan"} until ${dayWord}. ${asking.name} is ${price} from then.`}</ConfirmText>;
              const today = quote == null ? "…" : quote.today == null ? "—" : money(quote.today);
              return (
                <>
                  <div className="rmb-when-lab">When</div>
                  <div className="rmb-when" role="radiogroup" aria-label="When">
                    <button type="button" role="radio" aria-checked={when === "now"} className={`rmb-ch${when === "now" ? " on" : ""}`} onClick={() => setWhen("now")}>
                      <span className="rmb-ch-dot" aria-hidden="true" />
                      <span className="rmb-ch-name">Now</span>
                      <span className="rmb-ch-fact">{asking.clients != null ? `Up to ${asking.clients} clients from today` : "From today"}</span>
                      <span className="rmb-ch-pay">
                        {today}
                        <small>today</small>
                      </span>
                    </button>
                    <button type="button" role="radio" aria-checked={when === "next"} className={`rmb-ch${when === "next" ? " on" : ""}`} onClick={() => setWhen("next")}>
                      <span className="rmb-ch-dot" aria-hidden="true" />
                      <span className="rmb-ch-name">{day ? `On ${dayMonth(day)}` : "Next payment"}</span>
                      <span className="rmb-ch-fact">{`${plan?.name ?? "Your plan"} until then`}</span>
                      <span className="rmb-ch-pay">
                        {money(0)}
                        <small>today</small>
                      </span>
                    </button>
                  </div>
                </>
              );
            })()}
            <div className="dlh-foot">
              <DialogClose className="dlh-cancel">Cancel</DialogClose>
              <button
                type="button"
                className="dlh-go"
                disabled={busy || (when === "now" && !trialing && switchCanBeNow(current, { key: asking.key, interval }) && quote == null)}
                onClick={() => {
                  const p = asking;
                  setAsking(null);
                  go(p, trialing ? "now" : when, quote?.at);
                }}
              >
                Switch
              </button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
