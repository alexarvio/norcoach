import type { CSSProperties } from "react";
import { getData } from "../lib/db";
import { getCoachProfile, type InvoiceView } from "../lib/queries";
import { countryCodeFromName, countryOf, formatMoney } from "../lib/countries";
import { addressLines } from "../lib/address";
import { sellerOf } from "../lib/invoicePayPage";
import { bankRowsOf } from "../lib/invoiceBank";
import { invoiceEventsOf, invoiceStateOf, paidHowOf } from "../lib/invoiceEvents";
import { brandVars } from "../lib/brandColour";
import { coachMark } from "../lib/brandMark";
import { dayWords } from "../lib/clientDates";
import { Bars } from "../client/Bars";
import DoneCheck from "./DoneCheck";
import CopyValue from "./CopyValue";
import { NorCoachLogo } from "./NorCoachLogo";
import "./invoice-sheet.css";

// One invoice as an A4 sheet, as it prints and as the PDF saves (2 Dec, Alex: A of docs/boards/invoice-sheet-mockup.html,
// "once that is sent to a client… i want them clean and with the design we have now, with the norcoach logo and the one
// from the coach if there is one"). Our invoice page (app/invoice/[id]) laid out on A4: the coach's head (their brand
// colour, else #1c1c1e; their logo faint and big a third past its right edge, else the Norcoach star) with the number in
// small caps, the business big and the coach under it; the paper rising over its foot with 28px corners; Amount due big
// with Due and Issued on its right; From and Billed to side by side, each line of an address on its own (lib/address.ts);
// the lines with their sums; the bank transfer in a soft grey well, a row a fact, Reference last (lib/invoiceBank.ts);
// the registration facts and Powered by Norcoach at the foot. Paid, it says so at a glance (2 Dec, Alex: "a check mark
// … on the right side of the price, and the price in green"): `Paid` over the amount in green with the done check after
// it, Paid and Issued on its right, and the well becomes Payment (when, how, the reference, the amount). The coach's
// page (/invoices/<id>) and the client app's (/client/invoices/<id>) draw this same sheet.

const longDay = (d: string) => dayWords(d, { weekday: "short", year: true });

export default function InvoiceSheet({ v }: { v: InvoiceView }) {
  const f = v.from;
  const country = countryOf(f.country_code || countryCodeFromName(f.country));
  const money = (n: number) => formatMoney(n, v.currency, country.code);
  const seller = sellerOf(v);
  const coach = v.coachId != null ? getData().users.find((u) => u.id === v.coachId && u.role === "coach") : undefined;
  const coachName = v.coachId != null ? getCoachProfile(v.coachId)?.display_name?.trim() || "" : "";
  const mark = coachMark(v.coachId);
  const style = { ...brandVars(coach?.coach_settings?.brand?.color), ...(mark ? { "--bg-mark": `url("${mark}")` } : {}) } as CSSProperties;

  const inv = getData().invoices.find((i) => i.id === v.id);
  const events = inv ? invoiceEventsOf(inv) : [];
  const state = inv ? invoiceStateOf(inv, undefined, events) : v.status === "paid" ? "paid" : "sent";
  const paid = state === "paid";
  const refunded = state === "refunded";
  const paidHow = paid && inv ? paidHowOf(inv, events) : "";
  const byBank = paidHow === "Bank transfer" || v.paidMethod === "bank";

  const fromLines = addressLines(f);
  const toLines = addressLines(v.to);
  const bank = bankRowsOf(f, v.number);
  const hasBank = bank.rows.length > 0 || !!bank.words;
  const regs = [f.company_number && `${country.registration ?? "Registration"} ${f.company_number}`, f.vat_number && `${country.taxId} ${f.vat_number}`].filter(Boolean) as string[];

  return (
    <article className="ivp-sheet" style={style}>
      <header className="ivp-dark">
        <div className="ivp-label">Invoice {v.number}</div>
        <div className="ivp-business">{seller}</div>
        {coachName && coachName !== seller && <div className="ivp-coach">{coachName}</div>}
      </header>

      <div className="ivp-paper">
        <section className="ivp-top">
          <div>
            <div className="ivp-small">{paid ? "Paid" : refunded ? "Refunded" : "Amount due"}</div>
            <div className={`ivp-amount${paid ? " paid" : refunded ? " refunded" : ""}`}>
              {money(v.total)}
              {paid && <DoneCheck size={36} label="Paid" />}
            </div>
          </div>
          <div className="ivp-dates">
            {paid && v.paidAt ? (
              <span>
                Paid <b>{longDay(v.paidAt)}</b>
              </span>
            ) : refunded && v.refundedAt ? (
              <span>
                Refunded <b>{longDay(v.refundedAt)}</b>
              </span>
            ) : v.dueDate ? (
              <span className={state === "overdue" ? "ivp-late" : undefined}>
                Due <b>{longDay(v.dueDate)}</b>
              </span>
            ) : null}
            <span>Issued {longDay(v.issueDate)}</span>
          </div>
        </section>

        <section className="ivp-parties">
          <div className="ivp-party">
            <span className="ivp-small">From</span>
            <b>{seller}</b>
            {f.legal_name && f.legal_name !== seller && <span>{f.legal_name}</span>}
            {fromLines.map((l, i) => (
              <span key={i}>{l}</span>
            ))}
            {f.billing_email && <span>{f.billing_email}</span>}
            {f.phone && <span>{f.phone}</span>}
            {f.website && <span>{f.website}</span>}
          </div>
          <div className="ivp-party">
            <span className="ivp-small">Billed to</span>
            <b>{v.to.name}</b>
            {toLines.map((l, i) => (
              <span key={i}>{l}</span>
            ))}
            {v.to.email && <span>{v.to.email}</span>}
          </div>
        </section>

        <section className="ivp-lines">
          {v.lines.map((l, i) => (
            <div key={i} className="ivp-line">
              <span>
                {l.description}
                <small>{`${l.quantity} × ${money(l.unit_price)}`}</small>
              </span>
              <b>{money(l.quantity * l.unit_price)}</b>
            </div>
          ))}
          <div className="ivp-sums">
            {v.vatRate > 0 || v.vat > 0 ? (
              <>
                <div className="ivp-sum">
                  <span>{`Subtotal${v.pricesIncludeVat ? ` excl. ${v.taxLabel}` : ""}`}</span>
                  <b>{money(v.subtotal)}</b>
                </div>
                <div className="ivp-sum">
                  <span>{`${v.taxLabel} ${v.vatRate}%`}</span>
                  <b>{money(v.vat)}</b>
                </div>
              </>
            ) : null}
            <div className="ivp-sum total">
              <span>Total</span>
              <b>{money(v.total)}</b>
            </div>
            {(f.tax_note || v.vatRate === 0) && <p className="ivp-taxnote">{f.tax_note || `No ${v.taxLabel} charged`}</p>}
          </div>
        </section>

        {v.note && <p className="ivp-note">{v.note}</p>}

        {paid ? (
          <section className="ivp-well">
            <div className="ivp-wellhead">
              <span className="ivp-small">Payment</span>
            </div>
            {v.paidAt && <Row label="Paid" value={longDay(v.paidAt)} />}
            {paidHow && <Row label="How" value={paidHow} />}
            {byBank && <Row label="Reference" value={v.number} />}
            <Row label="Amount" value={money(v.total)} />
          </section>
        ) : refunded ? (
          <section className="ivp-well">
            <div className="ivp-wellhead">
              <span className="ivp-small">Refund</span>
            </div>
            {v.refundedAt && <Row label="Refunded" value={longDay(v.refundedAt)} />}
            <Row label="Amount" value={money(v.total)} />
          </section>
        ) : hasBank ? (
          <section className="ivp-well">
            <div className="ivp-wellhead">
              <span className="ivp-small">Bank transfer</span>
              {v.dueDate && <span>{`by ${dayWords(v.dueDate, { weekday: "short" })}`}</span>}
            </div>
            {bank.rows.map((r) => (
              <Row key={r.label} label={r.label} value={r.value} copy />
            ))}
            {bank.words && <p className="ivp-words">{bank.words}</p>}
          </section>
        ) : null}

        <footer className="ivp-foot">
          {f.footer && <p className="ivp-footer">{f.footer}</p>}
          {regs.length > 0 && (
            <p className="ivp-regs">
              <Bars parts={regs} />
            </p>
          )}
          <p className="ivp-powered">
            <span>Powered by</span>
            <NorCoachLogo word />
          </p>
        </footer>
      </div>
    </article>
  );
}

/** A fact of the well; a bank fact copies with a tap (2 Dec, Alex), an IBAN without its spaces. */
function Row({ label, value, copy = false }: { label: string; value: string; copy?: boolean }) {
  return (
    <div className="ivp-row">
      <span>{label}</span>
      <b>{copy ? <CopyValue value={value} copy={label === "IBAN" ? value.replace(/\s+/g, "") : undefined} label={label} /> : value}</b>
    </div>
  );
}
