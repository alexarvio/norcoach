import { countryCodeFromName, countryOf } from "./countries";

// How to pay an invoice by bank transfer, one way for every place it is shown (2 Dec, Alex: the invoice as sent, A of
// docs/boards/invoice-sheet-mockup.html): the printed sheet (components/InvoiceSheet.tsx), our own invoice page
// (app/invoice/[id]) and the invoice email (lib/invoiceEmails.ts). A row a fact, as the coach's country names it: the
// account holder first, then the routing number, BSB or sort code with the account (the US, Australia, the UK), else
// the IBAN and BIC; the coach's own words when they typed nothing else; the invoice's number as the reference last.

type BankParty = {
  country?: string;
  country_code?: string;
  account_holder?: string;
  legal_name?: string;
  business_name?: string;
  iban?: string;
  bic?: string;
  routing_number?: string;
  account_number?: string;
  bsb?: string;
  sort_code?: string;
  bank_details?: string;
};

export type BankRow = { label: string; value: string };

const spaced = (s: string) => s.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();

/** The bank's facts as rows, and the coach's own words when they wrote them instead; none, both empty. The reference
 *  (the invoice's number) only with `reference`. */
export function bankRowsOf(f: BankParty, reference?: string): { rows: BankRow[]; words: string | null } {
  const country = countryOf(f.country_code || countryCodeFromName(f.country));
  const rows: BankRow[] = [];
  if (country.bank === "us" && f.routing_number) rows.push({ label: "Routing number", value: f.routing_number }, { label: "Account", value: f.account_number ?? "" });
  else if (country.bank === "au" && f.bsb) rows.push({ label: "BSB", value: f.bsb }, { label: "Account", value: f.account_number ?? "" });
  else if (country.bank === "uk" && f.sort_code) rows.push({ label: "Sort code", value: f.sort_code }, { label: "Account", value: f.account_number ?? "" });
  if (f.iban) rows.push({ label: "IBAN", value: spaced(f.iban) }, ...(f.bic ? [{ label: "BIC", value: f.bic }] : []));
  const words = !rows.length && f.bank_details?.trim() ? f.bank_details.trim() : null;
  if (!rows.length && !words) return { rows: [], words: null };
  const holder = f.account_holder || f.legal_name || f.business_name;
  if (holder) rows.unshift({ label: "Account holder", value: holder });
  if (reference) rows.push({ label: "Reference", value: reference });
  return { rows: rows.filter((r) => r.value), words };
}
