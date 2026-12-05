// Norcoach's own plans, what a coach pays Norcoach (29 Nov, Alex: A of docs/boards/norcoach-membership-mockup.html,
// "Build it, hidden until ready"). The one place they are written: Settings' Membership section draws these, and each
// plan's Stripe prices come from the server's environment (STRIPE_PRICE_<PLAN>_MONTHLY / _YEARLY). The names, figures
// and client limits are Alex's (3 Dec); each plan's lines are still placeholders. The section stays hidden until billing
// is switched on with a price for every plan (billing.ts membershipOn), so no coach sees them before then. A Custom plan
// past 60 clients is for later (3 Dec, Alex: "something to focus on in the future").

export type NorcoachPlanKey = "starter" | "growth" | "scale";
export type NorcoachInterval = "month" | "year";
export type NorcoachPlan = {
  key: NorcoachPlanKey;
  name: string;
  /** Clients it holds; null for no limit. */
  clients: number | null;
  /** What it costs, in NORCOACH_CURRENCY (cents allowed): a month, and a year. Stripe's prices must match. */
  month: number;
  year: number;
  /** What is in it, a short line each (the first says what it builds on). */
  features: string[];
};

export const NORCOACH_CURRENCY = "USD";

// Alex's plans (3 Dec, in USD): Starter up to 15 clients, Growth up to 35, Scale up to 60. The lines are placeholders.
export const NORCOACH_PLANS: NorcoachPlan[] = [
  { key: "starter", name: "Starter", clients: 15, month: 89.99, year: 890, features: ["Everything in the app", "Your logo and colour", "Invoices and payments"] },
  { key: "growth", name: "Growth", clients: 35, month: 169.99, year: 1690, features: ["Everything in Starter", "Your own banner", "Priority support"] },
  { key: "scale", name: "Scale", clients: 60, month: 239.99, year: 2390, features: ["Everything in Growth", "More coaches in one business", "Help moving your clients over"] },
];

export const norcoachPlan = (key: string | null | undefined): NorcoachPlan | null => NORCOACH_PLANS.find((p) => p.key === key) ?? null;

/** Whether a switch may happen now, paying the difference for the days left (5 Dec, Alex: "upgrade immediately… or
 *  wait until the next month"): to a bigger plan, or the same plan paid yearly instead of monthly. A smaller plan, or
 *  yearly to monthly, waits for the next payment date: no refund to work out. */
export function switchCanBeNow(from: { key: string; interval: NorcoachInterval } | null, to: { key: string; interval: NorcoachInterval }): boolean {
  if (!from) return true;
  if (from.interval === "year" && to.interval === "month") return false;
  const rank = (k: string) => NORCOACH_PLANS.findIndex((p) => p.key === k);
  const a = rank(from.key);
  const b = rank(to.key);
  return b > a || (b === a && from.interval === "month" && to.interval === "year");
}

const envName = (key: NorcoachPlanKey, interval: NorcoachInterval) => `STRIPE_PRICE_${key.toUpperCase()}_${interval === "year" ? "YEARLY" : "MONTHLY"}`;

/** A plan's Stripe price for the interval, from the environment; null while it isn't set. */
export function norcoachPrice(key: NorcoachPlanKey, interval: NorcoachInterval): string | null {
  return process.env[envName(key, interval)]?.trim() || null;
}

/** Every plan has both its prices. */
export function norcoachPricesSet(): boolean {
  return NORCOACH_PLANS.every((p) => !!norcoachPrice(p.key, "month") && !!norcoachPrice(p.key, "year"));
}

/** Which plan and interval a Stripe price is, from the subscription's item. */
export function planOfPrice(price: string | null | undefined): { key: NorcoachPlanKey; interval: NorcoachInterval } | null {
  if (!price) return null;
  for (const p of NORCOACH_PLANS) for (const interval of ["month", "year"] as const) if (norcoachPrice(p.key, interval) === price) return { key: p.key, interval };
  return null;
}

/** The test copy's look at the section before billing is on (MEMBERSHIP_PREVIEW=1, or =trial to see it mid-trial). Never
 *  set on the live server; nothing in it can be bought. */
export function membershipPreview(): "" | "on" | "trial" {
  const v = process.env.MEMBERSHIP_PREVIEW?.trim();
  return v === "trial" ? "trial" : v === "1" || v === "on" ? "on" : "";
}
