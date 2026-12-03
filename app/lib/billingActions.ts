"use server";

import { revalidatePath } from "next/cache";
import { requireCoachAccount } from "./auth";
import { applySubscription, billingOn, canSubscribe, getBilling, keepCheckout, markTrialUsed, membershipOn, priceFor, TRIAL_DAYS, type BillingInterval } from "./billing";
import { billingPortal, customerSubscriptions, expireCheckout, subscriptionCheckout, switchSubscriptionPrice } from "./stripe";
import { membershipPreview, norcoachPlan, norcoachPrice, type NorcoachInterval } from "./norcoachPlans";
import { appUrl } from "./passwordReset";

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
export async function switchNorcoachPlanAction(key: string, interval: NorcoachInterval, attempt: string): Promise<{ ok?: boolean; url?: string; error?: string }> {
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
  if (canSubscribe(b)) return checkoutWith(coach, price);
  if (!b.subscription) return { error: "No subscription yet." };
  if (b.plan === plan.key && b.interval === every) return { ok: true };
  try {
    // One key per press (a double tap answers the first), never per plan: Growth, Starter, Growth again in a day each switch.
    const tag = String(attempt ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 40) || String(Date.now());
    const sub = await switchSubscriptionPrice(b.subscription, price, `switch-${coach.id}-${b.subscription}-${tag}`.slice(0, 200));
    applySubscription(coach.id, sub);
    if (sub.pending_update) return { error: "The payment didn't go through, so your plan didn't change. Check your card in Manage billing." };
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

