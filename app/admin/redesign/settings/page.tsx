import { isOwner, requireCoach } from "../../../lib/auth";
import { clerkOn } from "../../../lib/clerk";
import { getCoachProfile, getCoachProfileView, getCoachSettings, listCoachEmails } from "../../../lib/queries";
import { fetchChatDock } from "../../../lib/chat/rows";
import { getData } from "../../../lib/db";
import { COUNTRIES, invoicingFor, taxFact } from "../../../lib/countries";
import { billingView, getBilling, membershipOn } from "../../../lib/billing";
import { membershipPreview, NORCOACH_CURRENCY, NORCOACH_PLANS, norcoachPlan, norcoachPrice, type NorcoachPlanKey } from "../../../lib/norcoachPlans";
import { customerCard, customerInvoices, readPrice } from "../../../lib/stripe";
import MembershipSettings, { type MembershipData } from "./MembershipSettings";
import { nameParts } from "../../../lib/coachNames";
import { LEGAL } from "../../../lib/legal";
import { paymentsState, refreshCoachStripe, type PaymentsState } from "../../../lib/payments";
import { dayMonth } from "../../../lib/dayMonth";
import { loadSupportSection } from "../../../lib/support";
import { startTiming } from "../../../lib/timing";
import { loadChatDock } from "../loaders";
import ChatDock from "../ChatDock";
import "../messages/messages.css";
import { AccountSettings, BusinessSettings, InvoicingSettings, PrivacySettings } from "./SettingsForms";
import { coachBrandInline } from "../../../lib/brandMark";
import { coachCardPictures, coachCardsDefault } from "../../../lib/coachCards";
import BrandingSection from "./BrandingSection";
import { PHASE_COVERS } from "../../../lib/phaseCovers";
import SupportSection from "./SupportSection";
import BillingSettings from "./BillingSettings";
import PlansSettings from "./PlansSettings";
import { listCoachPlans, planBoard, planClientCounts, planPickList } from "../../../lib/coachPlans";
import { DataSettings, NotificationsSettings, PreferencesSettings } from "./MoreSettings";
import { loadAccountSecurity } from "../../../lib/accountSecurity";
import { passwordsOnHint } from "../../../lib/clerkPasswords";
import { ensureJoinCode } from "../../../lib/joinRequests";
import ProfileEditor from "../profile/ProfileEditor";
import SettingsBoard, { type SettingsSection } from "./SettingsBoard";
import { getInvoiceAuto } from "../../../lib/invoiceAuto";
import { stripeConfigured } from "../../../lib/stripe";
import "../../../components/ui/ui.css";
import "../training/draft.css";
import "../training/trn.css";
import "../measurements/measurements.css";
import "../rail.css";
import "./settings.css";
import "../profile/profile.css";

// Settings in the redesign, opened from the coach at the foot of the rail: the sections listed on the left, each with
// one fact, and the one picked on the right (27 Oct, Alex: mockup B; SettingsBoard). The rail keeps its own look here.
// Nine sections since 23 Nov (Alex: docs/boards/settings-harmony-mockup.html): Profile (the owner opens any coach's
// with ?coachId=), Account (sign-in and what the coach pays Norcoach), Business details, Branding, Plans, Invoicing &
// payments, Preferences (units, the time zone, then notifications), Data & privacy (the export, then the legal), and
// for a coach (not the owner) Support. One bar at the foot saves every section changed (SaveHost). #<key> opens a
// section; the old #billing, #notifications and #data land on the part of the section that holds them now
// (settingsNav's SETTINGS_ALIASES). The old addresses redirect here (settings/[section], /admin/redesign/profile).
//   /settings#profile | account | business | branding | plans | invoicing | preferences | privacy | support
export const dynamic = "force-dynamic";

/** When Stripe was last asked about a coach's unfinished account (the page's own memory, per server). */
const stripeAsked = new Map<number, number>();
const STRIPE_ASK_MS = 60_000;

/** Where a coach's Stripe account stands: asked of Stripe when just back from it, and while unfinished once a minute
    at most (every save draws this page again); else what is known. */
async function stripeState(coachId: number, back: boolean): Promise<PaymentsState> {
  const known = paymentsState(coachId);
  const now = Date.now();
  if (!back && (known.status !== "pending" || now - (stripeAsked.get(coachId) ?? 0) < STRIPE_ASK_MS)) return known;
  stripeAsked.set(coachId, now);
  return refreshCoachStripe(coachId);
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** "25 September 2026" (lib/legal.ts) as the admin writes a date, 25/9 (dayMonth); as it is when it won't read. */
function legalDate(words: string): string {
  const m = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(words.trim());
  const month = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1;
  return m && month >= 0 ? dayMonth(new Date(Number(m[3]), month, Number(m[1]))) : words;
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ coachId?: string; stripe?: string }> }) {
  // Each loader timed (app/lib/timing.ts, /api/timing): measuring only, the props are what they were.
  const t = startTiming("settings");
  const coach = await t.time("auth", () => requireCoach());
  // The chat first (Step 5, app/lib/chat/rows.ts): the chat list's alone (the rail reads its own, in the layout).
  const chat = { dock: await t.time("chat", () => fetchChatDock(coach.id, "page.settings")) };
  const params = await searchParams;

  // Profile: the coach's own, or for the owner any coach's (?coachId=).
  const owner = isOwner(coach);
  const asked = Number(params.coachId);
  const coachId = owner && Number.isInteger(asked) && asked > 0 && t.time("profileView", () => getCoachProfileView(asked)) ? asked : coach.id;
  const profile = t.time("profileView", () => getCoachProfileView(coachId));
  // Their ids and emails alone (Step 5: no coach's feed built for them).
  const coaches = owner ? t.time("coachAccounts", () => listCoachEmails()) : [];
  // Your details (23 Nov, Alex: A of docs/boards/settings-profile-mockup.html): who they are, the account basics and the
  // address; the name split back into first and last (as the sign-up's About you asked them), only a name they gave.
  const whose = t.time("coachSettings", () => getCoachSettings(coachId));
  const contact = whose.contact ?? {};
  // As typed (a first name of two words stays one), else the display name cut at its first space (coachNames.ts).
  const given = nameParts(whose, getCoachProfile(coachId)?.display_name);
  const details = {
    first: given.first,
    last: given.last,
    birthdate: whose.birthdate ?? "",
    title: profile?.title ?? "",
    business: whose.business?.business_name?.trim() ?? "",
    email: getData().users.find((u) => u.id === coachId)?.email ?? "",
    phoneCode: contact.phone_code ?? "",
    phone: contact.phone ?? "",
    address: contact.address ?? "",
    postcode: contact.postcode ?? "",
    city: contact.city ?? "",
    countryCode: contact.country_code ?? "",
  };
  const countries = COUNTRIES.map((c) => ({ code: c.code, name: c.name }));

  // Back from Stripe (?stripe=back, which the page then drops from its address), or still unfinished.
  const payments = await t.time("stripe", () => stripeState(coach.id, !!params.stripe));
  const settings = t.time("coachSettings", () => getCoachSettings(coach.id));
  const business = settings.business ?? {};
  // The banner inside the page, for its preview (19 Nov).
  const brandNow = await coachBrandInline(coach.id);
  const invoicing = settings.invoicing ?? {};
  const support = t.time("support", () => loadSupportSection(coach));
  // Account & security's logins and devices, from Clerk (27 Oct); null with Clerk off or not answering. Handed on as a
  // promise, not awaited (26 Nov, Alex: "I just clicked on my profile picture, and it took 0.7 seconds… it needs to be
  // instant"): Clerk took about 230 ms of every render, so the page now answers without it and Account fills in as it
  // comes (AccountSettings' Suspense). Its time lands after the render's timing line, so that line no longer counts it.
  const security = loadAccountSecurity();
  const passwordsHint = clerkOn() ? await passwordsOnHint() : null;
  const notify = settings.notify ?? {};
  const units = settings.units === "lbs" ? "lbs" : "kg";
  const timezone = settings.timezone || process.env.TZ || "Europe/Amsterdam";
  const clientCount = getData().clients.filter((cl) => cl.coach_id === coach.id).length;
  // Plans (28 Oct, Alex): each with how many clients are on it, priced in the coach's currency, VAT as Invoicing says.
  const planCounts = planClientCounts(coach.id);
  // And (26 Nov, Alex: docs/boards/plans-redesign-mockup.html, A) who is on it, what each pays (their own price or the
  // plan's) and when their next invoice comes, how many pay their own, and its month's worth (coachPlans.ts planBoard).
  const board = planBoard(coach.id);
  const plans = listCoachPlans(coach.id, true).map((p) => ({ id: p.id, name: p.name, price: p.price ?? null, every: p.every ?? null, archived: !!p.archived, clients: planCounts.get(p.id) ?? 0, members: board.get(p.id)?.clients ?? [], ownCount: board.get(p.id)?.ownCount ?? 0, monthWorth: board.get(p.id)?.monthWorth ?? 0 }));
  const eff = invoicingFor(business, invoicing);
  // Plans' tax line follows the business country (23 Nov, Alex, decision d; taxFact): none for the US or before a
  // country is set, Canada's GST/HST without a rate (the province's).
  const planTax = eff.rate > 0 ? taxFact(eff.country, eff.rate) : null;

  // What they pay Norcoach (28 Oct): Account's Norcoach part while subscriptions are on (not the owner's).
  const billing = t.time("billing", () => billingView(coach.id, owner));
  const billingOn = billing.on && !owner;
  // Membership (29 Nov, Alex): its own section once billing is on with Norcoach's plans priced, Account's row going then;
  // the owner, who never pays, has none (the test copy's preview shows it to them too, nothing to buy).
  const preview = membershipPreview();
  const membership = membershipOn() && (!owner || preview !== "");
  let membershipData: MembershipData | null = null;
  if (membership) {
    const b = getBilling(coach.id);
    const known = norcoachPlan(b.plan);
    const customer = b.customer && !preview ? b.customer : null;
    // Stripe's word on the card, the invoices and each plan's real price, time-boxed: a slow or failed answer leaves
    // them out (the plan's own figures shown), never the section or the page.
    const within = <T,>(p: Promise<T>, d: T): Promise<T> => Promise.race([p.catch(() => d), new Promise<T>((r) => setTimeout(() => r(d), 1200))]);
    const live = !preview;
    const [card, invoices, prices] = await Promise.all([
      customer ? within(customerCard(customer), null) : Promise.resolve(null),
      customer ? within(customerInvoices(customer), []) : Promise.resolve([]),
      live ? within(Promise.all(NORCOACH_PLANS.flatMap((p) => (["month", "year"] as const).map(async (i) => [p.key, i, await readPrice(norcoachPrice(p.key, i) ?? "")] as const))), []) : Promise.resolve([]),
    ]);
    // What a coach is charged is Stripe's price: its amount shown, the plan's figure only where Stripe gave none.
    const charged = (key: string, i: "month" | "year", fallback: number) => prices.find(([k, ii]) => k === key && ii === i)?.[2]?.amount ?? fallback;
    const plansShown = NORCOACH_PLANS.map((p) => ({ ...p, month: charged(p.key, "month", p.month), year: charged(p.key, "year", p.year) }));
    const clientsNow = getData().clients.filter((cl) => cl.coach_id === coach.id && !cl.example).length;
    // The preview's mid-trial look (MEMBERSHIP_PREVIEW=trial, the test copy alone): Pro, nine days left, a card on file.
    const trial = preview === "trial";
    const trialEnd = new Date(Date.now() + 9 * 86_400_000).toISOString();
    membershipData = {
      view: trial ? { ...billing, status: "trialing", trialEnd, pill: { word: "Trial", tone: "live" }, hasCustomer: false, canSubscribe: false } : billing,
      current: trial ? { key: "pro" as NorcoachPlanKey, interval: "month" } : known ? { key: known.key, interval: b.interval === "year" ? "year" : "month" } : null,
      plans: plansShown,
      currency: NORCOACH_CURRENCY,
      clients: clientsNow,
      card: trial ? { brand: "visa", last4: "4242" } : card,
      invoices: trial ? [{ id: "preview", date: new Date().toISOString(), total: 0, currency: NORCOACH_CURRENCY, status: "paid", url: null, pdf: null, what: "Trial started" }] : invoices,
      preview: preview !== "",
    };
  }
  // Invoicing's two switches (lib/invoiceAuto.ts) and whether card payments through Stripe are on at all here.
  const auto = getInvoiceAuto(coach.id);
  const stripeReady = stripeConfigured();

  // In the rail's order, a section a line (its label from settingsNav's SETTINGS unless given; no body, left out).
  const sections: SettingsSection[] = [
    {
      key: "profile",
      // The owner on another coach's: whose it is.
      label: profile && coachId !== coach.id ? `${profile.displayName}'s profile` : undefined,
      tag: profile && <span className={`trn-state${profile.published ? " good" : ""}`}>{profile.published ? "Published" : "Not published"}</span>,
      body: profile ? <ProfileEditor key={coachId} profile={profile} coaches={coaches} details={details} countries={countries} joinCode={ensureJoinCode(coachId)} /> : <p className="rpf-empty">No coach profile</p>,
    },
    {
      // Sign-in, then what the coach pays Norcoach (23 Nov, Alex: Billing joined Account; off until subscriptions are set
      // up on the server, and the owner has none). Its part is `billing`: #billing lands on it.
      key: "account",
      body: (
        <>
          <AccountSettings email={coach.email} passwordless={clerkOn()} security={security} passwordsHint={passwordsHint} />
          {billingOn && !membership && (
            <div id="rst-part-billing" className="rst-stack">
              <BillingSettings view={billing} />
            </div>
          )}
        </>
      ),
    },
    // What they pay Norcoach and Norcoach's plans; no body while hidden, so no section and no row in the list.
    { key: "membership", body: membershipData ? <MembershipSettings data={membershipData} /> : undefined },
    {
      key: "business",
      body: <BusinessSettings key={JSON.stringify(business)} initial={business} />,
    },
    {
      // Branding, a section of its own (22 Nov, Alex: "right now it lives inside of business but i want its own section"):
      // the logo, the banner and the brand colour (19 Nov, Alex: docs/boards/coach-brand-mockup.html), and the card pictures.
      key: "branding",
      // C's identity card and A's card pictures (22 Nov, Alex: "have the branding like in c and the card pictures like in a";
      // docs/boards/settings-branding-mockup.html): the coach's brand drawn as it shows, edited in place.
      body: (
        <BrandingSection
          mark={settings.brand?.mark ?? null}
          banner={brandNow.banner ?? null}
          bannerRatio={brandNow.bannerRatio ?? null}
          colour={settings.brand?.color ?? null}
          cards={coachCardPictures(coach.id)}
          cardsDefault={coachCardsDefault(coach.id)}
          stock={PHASE_COVERS}
        />
      ),
    },
    // The VAT in each price, grey under it (26 Nov, Alex: docs/boards/plans-redesign-mockup.html, A): the business's rate
    // and whether its prices hold it; none where there is no tax line (the US, no country yet).
    { key: "plans", body: <PlansSettings plans={plans} clients={planPickList(coach.id)} branded={!!brandNow.color} currency={eff.currency} vatFact={planTax ? `Prices ${eff.pricesIncludeVat ? "include" : "exclude"} ${planTax}` : null} vat={planTax ? { rate: eff.rate, included: eff.pricesIncludeVat, label: eff.taxLabel } : null} /> },
    // Keyed on the business's country too: a new one there brings its own defaults here.
    // auto: Invoices by email and When a plan is assigned (lib/invoiceAuto.ts); stripeReady: card payments are offered.
    { key: "invoicing", body: <InvoicingSettings key={JSON.stringify([invoicing, business.country_code ?? null, business.country ?? null])} initial={invoicing} business={business} payments={payments} auto={auto} stripeReady={stripeReady} coachEmail={coach.email ?? undefined} /> },
    {
      // Units and the time zone, then notifications (23 Nov, Alex: Notifications joined Preferences). Its part
      // `notifications`: #notifications lands on it.
      key: "preferences",
      body: (
        <>
          <PreferencesSettings key={`${units}|${timezone}`} units={units} timezone={timezone} />
          <div id="rst-part-notifications" className="rst-stack">
            <NotificationsSettings key={JSON.stringify(notify)} initial={notify} timezone={timezone} />
          </div>
        </>
      ),
    },
    {
      // The export, then the legal (23 Nov, Alex: Your data and Privacy & legal, one section). Its part `data`: #data
      // lands on it.
      key: "privacy",
      body: (
        <>
          <div id="rst-part-data" className="rst-stack">
            <DataSettings clients={clientCount} />
          </div>
          <PrivacySettings updated={legalDate(LEGAL.updated)} />
        </>
      ),
    },
    // A coach's thread with the company; the owner answers from Coaches and has none (null leaves it out).
    { key: "support", label: "Support", body: support && <SupportSection {...support} /> },
  ];

  return t.end(
    <>
      {/* The chat tab and its 60px on the right, as every coach-level page (16 Nov, Alex: the audit). */}
      <ChatDock chats={t.time("chatDock", () => loadChatDock(coach, chat.dock))} />
      <div className="rd-page">
        <SettingsBoard className="rd trn rls rst rpf" sections={sections} />
      </div>
    </>
  );
}
