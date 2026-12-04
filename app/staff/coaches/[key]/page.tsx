import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff, staffCan } from "../../../lib/staff";
import { loadStaffCoach, money as moneyWords } from "../../../lib/staffCoaches";
import { listTickets } from "../../../lib/support";
import { dayMonth, logDate } from "../../../lib/dayMonth";
import { tzShort } from "../../../lib/timezones";
import { daysAgo, lastInWords, lengthSince } from "../../../lib/staffWords";
import { CardIcon, SepJoin, StaffEmpty, StaffFace } from "../../parts";
import { FreeSwitch, RemoveCoach } from "./CoachActs";
import { CoachTabs, CoachTickets } from "./CoachTabs";
import { CopyCode } from "../../CopyCode";
import "../../support/support.css";

// A coach (26 Nov, Alex; since 4 Dec in tabs, docs/boards/staff-support-coach-mockup.html "A coach"):
// `/coaches/<Norcode>`, or `/coaches/id-<id>` with no code. The head (Remove in red words, Remove a coach only, for a
// coach with no clients), the figures, then one tab at a time across the width: Account (who they are, and how they
// use Norcoach), Billing and Transactions (See what coaches pay only), Support (their tickets, Support only). Nothing
// about what their clients pay them (Alex: "it is not our business"). Their plan is theirs to pick in their Settings, so
// it is read here; Uses Norcoach free is the one switch (Change what they pay), asking first.
export const dynamic = "force-dynamic";

const INVOICE_STATE: Record<string, { word: string; tone: string }> = {
  paid: { word: "Paid", tone: "" },
  open: { word: "Not paid", tone: "rust" },
  uncollectible: { word: "Failed", tone: "rust" },
  void: { word: "Void", tone: "grey" },
  draft: { word: "Draft", tone: "grey" },
};

/** A thing they set up or didn't: the green check and its name, or its absence in grey. */
/** A day as day/month/year, the year always: `1/9/2026`. */
function withYear(d: string): string {
  const x = new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00` : d);
  return `${x.getDate()}/${x.getMonth() + 1}/${x.getFullYear()}`;
}

function Has({ on, yes, no }: { on: boolean; yes: string; no: string }) {
  return on ? (
    <span className="stf-has-on">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
      {yes}
    </span>
  ) : (
    <span className="stf-has-off">{no}</span>
  );
}

export default async function StaffCoachPage({ params }: { params: Promise<{ key: string }> }) {
  const m = await requireStaff("coaches");
  const { key } = await params;
  const c = await loadStaffCoach(m, key);
  if (!c) notFound();
  const billing = staffCan(m, "billing_view") ? c.billing : undefined;
  const seesSupport = staffCan(m, "support");
  const last = lastInWords(c.account.lastInAt);
  const late = !!c.account.lastInAt && daysAgo(c.account.lastInAt) > 10;
  const dash = <span className="stf-dash">—</span>;
  const tickets = seesSupport ? listTickets("owner", { coachId: c.id }) : [];
  const zone = c.account.timezone ? [c.account.timezone.split("/").pop()!.replace(/_/g, " "), tzShort(c.account.timezone)].join(", ") : null;

  const kv = (k: string, v: React.ReactNode, end?: React.ReactNode) => (
    <div className="stf-kv">
      <span className="stf-kv-k">{k}</span>
      <span className="stf-kv-v">{v ?? dash}</span>
      {end}
    </div>
  );

  const account = (
    <div className="stf-two">
      <div>
        <div className="stf-lab">Account</div>
        <div className="stf-card stf-rows">
          {kv("Email", c.account.email)}
          {kv("Phone", c.account.phone)}
          {kv("Signs in with", c.account.signIn.length ? <SepJoin parts={c.account.signIn} /> : null)}
          {kv("Country", c.account.country || zone ? <SepJoin parts={[c.account.country, zone]} /> : null)}
          {kv("Devices", c.account.devices.length ? <SepJoin parts={c.account.devices} /> : null)}
        </div>
      </div>
      <div>
        <div className="stf-lab">Using Norcoach</div>
        <div className="stf-card stf-rows">
          {kv("Stripe for invoices", <span className={c.using.stripe === "Connected" ? "stf-green" : undefined}>{c.using.stripe}</span>)}
          {kv(
            "Logo and banner",
            <span className="stf-has">
              <Has on={c.using.logo} yes="Logo" no="No logo" />
              <Has on={c.using.banner} yes="Banner" no="No banner" />
            </span>,
          )}
          {kv(
            "Brand colour",
            c.using.colour ? (
              <span className="stf-colour">
                <i style={{ background: c.using.colour }} aria-hidden="true" />
                {c.using.colour}
              </span>
            ) : (
              "None"
            ),
          )}
          {kv("Onboarding tour", c.using.tour)}
          {kv("Example client", c.using.example)}
        </div>
      </div>
    </div>
  );

  const billingTab = billing && (
    <div className="stf-two">
      <div>
        <div className="stf-lab">Plan</div>
        <div className="stf-card stf-rows">
          {staffCan(m, "billing_change") && !c.ownerAccount
            ? kv("Uses Norcoach free", " ", <FreeSwitch coachId={c.id} name={c.name} first={c.first} free={billing.free} />)
            : kv("Uses Norcoach free", billing.free ? "Yes" : "No")}
          {kv("Plan", billing.free ? <span className="stf-state grey">Free</span> : billing.planLine ? (
            <span className="stf-kv-line">
              <span className={`stf-state ${c.plan.tone}`}>{c.plan.word}</span>
              <SepJoin parts={[billing.price, billing.interval]} />
            </span>
          ) : null)}
          {/* What their Norcoach subscription is doing in Stripe (4 Dec, Alex: "what is state"): Subscription, and no row for a
              coach on free, whose Plan already says Free. */}
          {!billing.free && kv("Subscription", <span className={`stf-state ${billing.state.tone}`}>{billing.state.word}</span>)}
          {kv("Next charge", billing.nextCharge)}
        </div>
      </div>
      <div>
        <div className="stf-lab">Stripe</div>
        <div className="stf-card stf-rows">
          {kv("Card", billing.card)}
          {kv("Trial", billing.trial.used ? <SepJoin parts={["Used", billing.trial.from && billing.trial.to ? `${billing.trial.from} – ${billing.trial.to}` : null]} /> : "Not used")}
          {kv(
            "Customer",
            billing.stripe.link ? "On Stripe" : null,
            billing.stripe.link ? (
              <a className="stf-act" href={billing.stripe.link} target="_blank" rel="noopener noreferrer">
                Open in Stripe
              </a>
            ) : undefined,
          )}
          {kv("Clients", <SepJoin parts={[String(c.clients), billing.limit != null ? `limit ${billing.limit}` : null]} />)}
        </div>
      </div>
    </div>
  );

  const paid = billing?.transactions.filter((t) => t.status === "paid") ?? [];
  const year = String(new Date().getFullYear());
  const thisYear = paid.filter((t) => t.date.startsWith(year));
  const failed = billing?.transactions.filter((t) => t.status === "open" || t.status === "uncollectible") ?? [];
  const cur = paid[0]?.currency ?? billing?.transactions[0]?.currency ?? "EUR";
  const sum = (l: typeof paid) => moneyWords(Math.round(l.reduce((s, t) => s + t.total, 0)), cur);
  const transactions = billing && (
    <>
      <div className="stf-card stf-figs" style={{ ["--stf-figs" as string]: 3, marginTop: 0 }}>
        <div className="stf-fig">
          <small>Paid in all</small>
          <b>{sum(paid)}</b>
          <span>{paid.length === 1 ? "1 payment" : `${paid.length} payments`}</span>
        </div>
        <div className="stf-fig">
          <small>This year</small>
          <b>{sum(thisYear)}</b>
          <span>{thisYear.length ? `since ${dayMonth(thisYear[thisYear.length - 1].date)}` : " "}</span>
        </div>
        <div className="stf-fig">
          <small>Not paid</small>
          <b className={failed.length ? "stf-rust" : undefined}>{failed.length}</b>
          <span>{failed[0] ? `last ${dayMonth(failed[0].date)}` : " "}</span>
        </div>
      </div>
      <div className="stf-card">
        {billing.transactions.length === 0 ? (
          <StaffEmpty icon={<CardIcon />} title="No payments yet" fact="What this coach pays Norcoach through Stripe lands here" />
        ) : (
          <table className="stf-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>What for</th>
                <th className="num">Amount</th>
                <th>State</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {billing.transactions.map((t) => {
                const s = INVOICE_STATE[t.status] ?? { word: t.status || "—", tone: "grey" };
                return (
                  <tr key={t.id}>
                    <td>{logDate(t.date)}</td>
                    <td className="stf-ctix-title">{t.what || "Norcoach"}</td>
                    <td className="num">{moneyWords(t.total, t.currency)}</td>
                    <td>
                      <span className={`stf-state ${s.tone}`}>{s.word}</span>
                    </td>
                    <td className="num">
                      {t.pdf && (
                        <a className="stf-act" href={t.pdf} target="_blank" rel="noopener noreferrer">
                          PDF
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );

  const tabs = [
    { key: "account", word: "Account", node: account },
    ...(billing ? [{ key: "billing", word: "Billing", node: billingTab }, { key: "transactions", word: "Transactions", node: transactions }] : []),
    ...(seesSupport ? [{ key: "support", word: "Support", count: tickets.filter((t) => t.status === "active").length, node: <CoachTickets coachId={c.id} first={c.first} rows={tickets} /> }] : []),
  ];

  return (
    <div className="stf-screen">
      <Link href="/" className="stf-back">
        ‹ Coaches
      </Link>
      <div className="stf-chead">
        <StaffFace name={c.name} photo={c.photo} big />
        <div>
          <h1>{c.name}</h1>
          <div className="stf-facts">
            <SepJoin parts={[c.business, c.country, c.norcode ? <CopyCode code={c.norcode} /> : null]} />
          </div>
        </div>
        {staffCan(m, "remove_coach") && c.removable && (
          <span className="stf-chead-end">
            <RemoveCoach coachId={c.id} name={c.name} facts={[c.business, c.account.email]} />
          </span>
        )}
      </div>

      <div className="stf-card stf-figs">
        <div className="stf-fig">
          <small>Plan</small>
          <b>{c.plan.word}</b>
          <span>{c.planWhen ?? " "}</span>
        </div>
        <div className="stf-fig">
          <small>With us</small>
          <b>{lengthSince(c.joinedAt)}</b>
          {/* The year always (4 Dec, Alex: "have the year also of since date"). */}
          <span>Since {withYear(c.joinedAt)}</span>
        </div>
        <div className="stf-fig">
          <small>Clients</small>
          <b>{c.clients}</b>
          {/* No "in the app" under it (4 Dec, Alex: "take out the 24 in app"); its room kept so the figures line up. */}
          <span> </span>
        </div>
        <div className="stf-fig">
          <small>Last in</small>
          <b className={late ? "stf-rust" : undefined}>{last ?? dash}</b>
          <span>{c.account.region ?? " "}</span>
        </div>
      </div>

      <CoachTabs tabs={tabs} />
    </div>
  );
}
