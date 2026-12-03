"use client";

import { useState, useTransition } from "react";
import { AuthShell } from "../../login/SignInScreens";
import { startSubscriptionAction } from "../../lib/billingActions";
import { planMoney } from "../../lib/planText";
import "./subscribe.css";

// The subscribe screen (28 Oct, Alex), in the sign-in screens' voice (docs/DESIGN-RULES.md §9, `.au-card`): the
// title, Monthly | Yearly as the capsule (its pill slides, SlidePills), the trial in a grey line, the ink pill to Stripe,
// Sign out in words. With Norcoach's plans set up (3 Dec, Alex: A of docs/boards/subscribe-and-card-mockup.html), every
// plan a row under the capsule, its name, its client limit grey and its price on the right, the one picked ringed in
// ink, Starter to begin with; else the one price big, as before.

type Price = { amount: number; currency: string; interval: string } | null;
export type SubscribePlan = { key: string; name: string; clients: number | null; month: NonNullable<Price>; year: NonNullable<Price> };

// One money format with Settings' (planMoney): dollars as `$89.99`, never `US$89.99` (3 Dec).
const money = (p: NonNullable<Price>) => planMoney(p.amount, p.currency);

/** Yearly against twelve months, as a whole per cent; 0 when it isn't cheaper or the currencies differ. */
const savesOf = (m: Price, y: Price) => (m && y && y.currency === m.currency && m.amount * 12 > y.amount ? Math.round((1 - y.amount / (m.amount * 12)) * 100) : 0);

export default function SubscribeScreen({ month, year, trialDays, plans }: { month: Price; year: Price; trialDays: number; plans?: SubscribePlan[] }) {
  const [interval, setPicked] = useState<"month" | "year">("month");
  const [planKey, setPlanKey] = useState<string | null>(plans?.[0]?.key ?? null);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const price = interval === "year" ? year : month;
  // The capsule's −18%: the plans' least saving, so it never promises more than every plan gives.
  const saves = plans?.length ? Math.min(...plans.map((p) => savesOf(p.month, p.year))) : savesOf(month, year);
  const go = () =>
    start(async () => {
      const r = await startSubscriptionAction(interval, planKey ?? undefined);
      if (r.url) window.location.href = r.url;
      else setError(r.error ?? "Stripe did not answer. Try again.");
    });
  return (
    <AuthShell>
      <h1 className="auth-title">{trialDays ? `Start your ${trialDays}-day trial` : "Choose your plan"}</h1>
      <div className="au-plan">
        <div className="au-plan-cap" role="radiogroup" aria-label="Billed">
          {(["month", "year"] as const).map((i) => (
            <button key={i} type="button" role="radio" aria-checked={interval === i} className={interval === i ? "on" : undefined} onClick={() => setPicked(i)}>
              {i === "month" ? "Monthly" : "Yearly"}
              {i === "year" && saves > 0 && <small>−{saves}%</small>}
            </button>
          ))}
        </div>
        {plans?.length ? (
          <div className="au-plans" role="radiogroup" aria-label="Plan">
            {plans.map((p) => {
              const pr = interval === "year" ? p.year : p.month;
              return (
                <button key={p.key} type="button" role="radio" aria-checked={planKey === p.key} className={`au-planrow${planKey === p.key ? " on" : ""}`} onClick={() => setPlanKey(p.key)}>
                  <span className="au-planrow-name">
                    <b>{p.name}</b>
                    <small>{p.clients != null ? `Up to ${p.clients} clients` : "No client limit"}</small>
                  </span>
                  <span className="au-planrow-price">
                    <b>{money(pr)}</b>
                    <small>a {interval === "year" ? "year" : "month"}</small>
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="au-plan-price">
            {price ? (
              <>
                <b>{money(price)}</b>
                <span>a {interval === "year" ? "year" : "month"}</span>
              </>
            ) : (
              <span>Price on the next page</span>
            )}
          </div>
        )}
        {trialDays > 0 && <p className="au-plan-trial">Free for {trialDays} days, then billed {interval === "year" ? "yearly" : "monthly"}. Cancel any time.</p>}
      </div>
      {error && <p className="auth-error au-error">{error}</p>}
      <button type="button" className="btn auth-submit" onClick={go} disabled={busy}>
        {busy ? "Opening Stripe…" : "Continue"}
      </button>
      <p className="auth-note">
        <a href="/auth/signout">Sign out</a>
      </p>
    </AuthShell>
  );
}
