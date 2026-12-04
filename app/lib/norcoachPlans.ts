// Norcoach's own plans, what a coach pays Norcoach (29 Nov, Alex: A of docs/boards/norcoach-membership-mockup.html,
// "Build it, hidden until ready"). The one place they are written: Settings' Membership section draws these, and each
// plan's Stripe prices come from the server's environment (STRIPE_PRICE_<PLAN>_MONTHLY / _YEARLY). The names, figures,
// client limits and lines below are PLACEHOLDERS until Alex sets the real ones; the section stays hidden until billing
// is switched on with a price for every plan (billing.ts membershipOn), so no coach sees them before then.

export type NorcoachPlanKey = "starter" | "growth" | "scale";
export type NorcoachInterval = "month" | "year";
export type NorcoachPlan = {
  key: NorcoachPlanKey;
  name: string;
  /** Clients it holds; null for no limit. */
  clients: number | null;
  /** What it costs, in whole euros: a month, and a year. */
  month: number;
  year: number;
  /** What is in it, a short line each (the first says what it builds on). */
  features: string[];
};

export const NORCOACH_CURRENCY = "EUR";

// PLACEHOLDERS (29 Nov): set the real plans here before switching billing on. Named Starter, Growth and Scale since
// 4 Dec (Alex, on the staff admin: "if it's starter, if it's growth, if it's scaled, different colors"); were Pro and Studio.
export const NORCOACH_PLANS: NorcoachPlan[] = [
  { key: "starter", name: "Starter", clients: 10, month: 29, year: 290, features: ["Everything in the app", "Your logo and colour", "Invoices and payments"] },
  { key: "growth", name: "Growth", clients: 25, month: 59, year: 590, features: ["Everything in Starter", "Your own banner", "Priority support"] },
  { key: "scale", name: "Scale", clients: null, month: 119, year: 1190, features: ["Everything in Growth", "More coaches in one business", "Help moving your clients over"] },
];

export const norcoachPlan = (key: string | null | undefined): NorcoachPlan | null => NORCOACH_PLANS.find((p) => p.key === key) ?? null;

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
