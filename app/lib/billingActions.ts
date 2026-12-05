"use server";

import { revalidatePath } from "next/cache";
import { requireCoachAccount } from "./auth";
import { applySubscription, billingOn, canSubscribe, getBilling, keepCheckout, keepNextSwitch, markTrialUsed, membershipOn, priceFor, TRIAL_DAYS, type BillingInterval } from "./billing";
import { billingPortal, customerSubscriptions, expireCheckout, previewSwitch, releaseSwitch, scheduleSwitch, subscriptionCheckout, switchSubscriptionPrice } from "./stripe";
import { membershipPreview, norcoachPlan, norcoachPrice, switchCanBeNow, type NorcoachInterval } from "./norcoachPlans";
import { appUrl } from "./passwordReset";
import { getData } from "./db";

// What coaches pay Norcoach (28 Oct, Alex; lib/billing.ts). These open when nothing else does (requireCoachAccount):
// a coach who has to subscribe, or whose plan lapsed, can always reach Stripe.

/** The subscribe screen's Continue: Stripe's checkout for the plan picked, the trial with it when not had before.
 *  Never a second live subscription: one already on Stripe is taken up instead, and an earlier open checkout closed. */
export async function startSubscriptionAction(interval: BillingInterval, planKey?: string): Promise<{ url?: string; error?: string }> {
  const coach = await requireCoachAccount();
  if (!billingOn()) return { error: "Subscriptions are not switched on yet." };
  const every = interval === "year" ? "year" : "month";
  // The plan picked on the screen (3 Dec, Alex), its own price; none picked (or a server without the plans' prices), the one price.
  const plan = planKey ? norcoachPlan(planKey) : null;
  const price = plan ? norcoachPrice(plan.key, every) : priceFor(every);
  if (planKey && !price) return { error: "That plan isn't set up." };
  return checkoutWith(coach, price);
}

/**
 * Settings › Membership's Choose or Switch (29 Nov, Alex): with no live subscription, Stripe's checkout for that plan
 * (the trial with it when not had); with one, the subscription moved to that plan's price, Stripe charging or crediting
 * the difference. Refused in the preview, for a coach who uses Norcoach free, and on the plan they are on.
 */
export async function switchNorcoachPlanAction(key: string, interval: NorcoachInterval, attempt: string, when: "now" | "next" = "now", prorationDate?: number): Promise<{ ok?: boolean; url?: string; error?: string }> {
  const coach = await requireCoachAccount();
  // Nothing is bought in the test copy's preview, whatever else is set there.
  if (membershipPreview()) return { error: "Not in this preview." };
  if (!billingOn() || !membershipOn()) return { error: "Subscriptions are not switched on yet." };
  const plan = norcoachPlan(key);
  const every = interval === "year" ? "year" : "month";
  const price = plan ? norcoachPrice(plan.key, every) : null;
  if (!plan || !price) return { error: "That plan isn't set up." };
  const b = getBilling(coach.id);
  if (!b.required) return { error: "Your account is free." };
  // A plan too small for their clients waits until they fit (5 Dec, Alex), the example client never counted.
  const clients = getData().clients.filter((c) => c.coach_id === coach.id && !c.example).length;
  if (plan.clients != null && clients > plan.clients) return { error: `You have ${clients} clients. Delete ${clients - plan.clients} to switch to ${plan.name}.` };
  if (canSubscribe(b)) return checkoutWith(coach, price);
  if (!b.subscription) return { error: "No subscription yet." };
  if (b.plan === plan.key && b.interval === every) {
    // Back to the plan they are on: a switch waiting for the next payment date is called off.
    if (b.next) return cancelNextSwitchAction();
    return { ok: true };
  }
  // One key per press (a double tap answers the first), never per plan: Growth, Starter, Growth again in a day each switch.
  const tag = String(attempt ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 40) || String(Date.now());
  const from = b.plan ? { key: b.plan, interval: (b.interval === "year" ? "year" : "month") as NorcoachInterval } : null;
  // In a trial nothing is charged, so the switch is now; a smaller plan, or yearly to monthly, waits for the next payment date.
  const now = b.status === "trialing" || (when === "now" && switchCanBeNow(from, { key: plan.key, interval: every }));
  try {
    if (!now) {
      const { from: day } = await scheduleSwitch(b.subscription, price, `next-${coach.id}-${b.subscription}-${tag}`.slice(0, 200));
      keepNextSwitch(coach.id, { plan: plan.key, interval: every, from: day });
      revalidatePath("/admin/redesign/settings");
      return { ok: true };
    }
    // The figure the pop-up showed was worked out at prorationDate; within the hour Stripe charges that, else now.
    const at = prorationDate && Math.abs(Date.now() / 1000 - prorationDate) < 3600 ? Math.floor(prorationDate) : undefined;
    const sub = await switchSubscriptionPrice(b.subscription, price, `switch-${coach.id}-${b.subscription}-${tag}`.slice(0, 200), at);
    keepNextSwitch(coach.id, null);
    applySubscription(coach.id, sub);
    if (sub.pending_update) return { error: "The payment didn't go through, so your plan didn't change. Check your card in Manage billing." };
    revalidatePath("/admin/redesign/settings");
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Stripe did not answer. Try again." };
  }
}

/** The switch pop-up's figures (5 Dec, Alex: A of docs/boards/plan-upgrade-mockup.html): whether it can be now, what
 *  now costs today (Stripe's preview, worked out at `at`, which the switch then charges), and the next payment date. */
export async function previewNorcoachSwitchAction(key: string, interval: NorcoachInterval): Promise<{ canNow: boolean; today: number | null; at: number; nextDate: string | null; error?: string }> {
  const coach = await requireCoachAccount();
  const at = Math.floor(Date.now() / 1000);
  const b = getBilling(coach.id);
  const plan = norcoachPlan(key);
  const every = interval === "year" ? "year" : "month";
  const price = plan ? norcoachPrice(plan.key, every) : null;
  const nextDate = b.period_end ?? null;
  if (!plan || !price) return { canNow: false, today: null, at, nextDate, error: "That plan isn't set up." };
  const from = b.plan ? { key: b.plan, interval: (b.interval === "year" ? "year" : "month") as NorcoachInterval } : null;
  const canNow = switchCanBeNow(from, { key: plan.key, interval: every });
  if (!canNow || membershipPreview() || !b.customer || !b.subscription || b.status === "trialing") return { canNow, today: null, at, nextDate };
  try {
    const p = await previewSwitch(b.customer, b.subscription, price, at);
    return { canNow, today: p ? p.amount : null, at, nextDate };
  } catch {
    return { canNow, today: null, at, nextDate };
  }
}

/** Your plan's Cancel on a switch waiting for the next payment date: they stay on the plan they have. */
export async function cancelNextSwitchAction(): Promise<{ ok?: boolean; error?: string }> {
  const coach = await requireCoachAccount();
  if (membershipPreview()) return { error: "Not in this preview." };
  const b = getBilling(coach.id);
  try {
    if (b.subscription) await releaseSwitch(b.subscription);
    keepNextSwitch(coach.id, null);
    revalidatePath("/admin/redesign/settings");
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Stripe did not answer. Try again." };
  }
}

/** Stripe's checkout for one price, as the subscribe screen sends it. */
async function checkoutWith(coach: { id: number; email: string }, price: string | null): Promise<{ url?: string; error?: string }> {
  const base = appUrl();
  if (!price || !base) return { error: "Subscriptions are not set up on this server." };
  const b = getBilling(coach.id);
  if (!canSubscribe(b)) return { url: `${base}/clients` };
  try {
    // Stripe's own word on this customer: a live one (from another tab, or a webhook not here yet) is theirs already.
    if (b.customer) {
      const subs = await customerSubscriptions(b.customer);
      const live = subs.find((s) => s.status === "trialing" || s.status === "active" || s.status === "past_due");
      if (live) {
        applySubscription(coach.id, live);
        return { url: `${base}/clients` };
      }
      if (subs.some((s) => s.trial_end)) markTrialUsed(coach.id);
    }
    if (b.checkout) await expireCheckout(b.checkout).catch(() => {});
    const s = await subscriptionCheckout({
      price,
      coachId: coach.id,
      email: coach.email,
      customer: b.customer,
      trialDays: getBilling(coach.id).trial_used ? 0 : TRIAL_DAYS,
      successUrl: `${base}/auth/subscribe?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${base}/auth/subscribe`,
    });
    keepCheckout(coach.id, s.id);
    return { url: s.url };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Stripe did not answer. Try again." };
  }
}

/** Settings, Billing (and the rail's warning): Stripe's own page for the card, the plan, receipts and cancelling. With
 *  `card`, straight on changing the card (3 Dec, Alex: Membership's Payment method, Change). Back to Membership when it
 *  shows, else to Account's Norcoach part. */
export async function openBillingPortalAction(card = false): Promise<{ url?: string; error?: string }> {
  const coach = await requireCoachAccount();
  const b = getBilling(coach.id);
  const base = appUrl();
  if (!b.customer) return { error: "No subscription yet." };
  if (!base) return { error: "The app does not know its own address (APP_URL)." };
  try {
    return { url: await billingPortal(b.customer, `${base}/settings#${membershipOn() ? "membership" : "billing"}`, !!card) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Stripe did not answer. Try again." };
  }
}

