"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { checkLoginEmailAction, clientCapAction, createClientWithLoginAction } from "../lib/actions";
import { adminView } from "./redesign/paths";
import { newOnceKey } from "../lib/onceKey";
import { ageFrom, DEFAULT_DIAL, GenderPills, InfoRow, PhoneInput, Suffixed } from "./InfoRow";
import DatePick from "./redesign/DatePick";

// New client: the Member info card, the same rows (InfoRow) the coach edits
// later. No login yet: the coach builds the client's plan first, then gives
// them access from their Home (App access) when it is ready for them.
// With Clerk sign-in the redesign asks the name and email alone and sends the invite link at once; the old admin
// keeps its second step.
//
// Nothing is written until the last button. Cancel, Escape or the × drop
// the lot. On success the dialog closes onto the new client's Home.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// No O/0 or I/1/l: a password read out on a call has to survive it.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newTempPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  // 32 letters, so byte % 32 is unbiased.
  return `Iron-${Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("")}`;
}

export type Draft = {
  firstName: string;
  lastName: string;
  birthdate: string;
  gender: string;
  heightCm: string;
  startingWeightKg: string;
  email: string;
  phoneCode: string;
  phone: string;
  /** The street and number; the rest of the address in parts (23 Oct, Alex: for invoicing), typed in the hairline look. */
  address: string;
  postcode: string;
  city: string;
  region: string;
  countryCode: string;
  country: string;
};

const EMPTY: Draft = { firstName: "", lastName: "", birthdate: "", gender: "", heightCm: "", startingWeightKg: "", email: "", phoneCode: DEFAULT_DIAL, phone: "", address: "", postcode: "", city: "", region: "", countryCode: "", country: "" };

/** The draft, what is still missing, the age and the email check, in one place. */
function useNewClientForm(start: Partial<Draft> | undefined, requireEmail: boolean, firstNameOnly = false) {
  const [draft, setDraft] = useState<Draft>({ ...EMPTY, ...start });
  // The address the uniqueness check last answered for, and its answer.
  const [checked, setChecked] = useState<{ email: string; taken: boolean } | null>(null);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  /** Several at once: the address's parts, as AddressFields gives them. */
  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
  const email = draft.email.trim().toLowerCase();
  const emailTaken = !!checked && checked.email === email && checked.taken;
  const checkEmail = async () => {
    if (!EMAIL_RE.test(email)) return;
    const { taken } = await checkLoginEmailAction(email);
    setChecked({ email, taken });
  };

  // The redesign asks a first name alone (25 Nov, Alex: "it's not necessary to put a last name, just the name"): no email,
  // the client is made with nothing sent, joining later by the coach's code. The old admin asks as it did.
  const missing = [
    !draft.firstName.trim() && "first name",
    !firstNameOnly && !draft.lastName.trim() && "last name",
    // With Clerk the email is where the invite goes now; otherwise it can wait for App access.
    !firstNameOnly && requireEmail && !email && "email",
  ].filter(Boolean) as string[];
  const emailBad = !!email && !EMAIL_RE.test(email);
  const step1Ok = missing.length === 0 && !emailBad && !emailTaken;
  const name = `${draft.firstName.trim()} ${draft.lastName.trim()}`.trim();
  return { draft, set, patch, missing, emailBad, emailTaken, checkEmail, step1Ok, name, age: ageFrom(draft.birthdate) };
}

/** The onboarding board's copy: opens on a step with a draft filled in, and never creates anyone. */
export type NewClientPreview = { step: 1 | 2; draft?: Partial<Draft> };

export default function NewClientDialog({
  onClose,
  preview = null,
  clerk = false,
  look,
}: {
  onClose: () => void;
  inviteReady?: boolean;
  preview?: NewClientPreview | null;
  /** Sign-in through Clerk: no password, the invite link goes straight away. */
  clerk?: boolean;
  /** "hairline": the redesign's look (22 Oct, the rail's): the .dlh card's voice, no hints or explanations (design rules 1, 4). The old admin keeps its own. */
  look?: "hairline";
}) {
  const hl = look === "hairline";
  const router = useRouter();
  const form = useNewClientForm(preview?.draft, clerk, hl);
  const { draft, set } = form;
  // The email left (hairline look): only then is an address that doesn't look right a problem worth a line, never mid-typing.
  const [emailLeft, setEmailLeft] = useState(false);
  // The hairline look is one step (22 Nov, Alex): the name and the email, then Send invite. The old admin keeps its two.
  const [step, setStep] = useState<1 | 2>(clerk && !hl ? (preview?.step ?? 1) : 1);
  const [error, setError] = useState<string | null>(null);
  // Made, but the invite did not go.
  const [made, setMade] = useState<number | null>(null);
  const [saving, start] = useTransition();
  // At the plan's cap (5 Dec, Alex: "there should be a cap of course depending on plan"): the fact in the foot and
  // Upgrade in Create's place, opening Settings, Membership. The server refuses a client past it whatever this says.
  const [capInfo, setCapInfo] = useState<{ words: string; full: boolean } | null>(null);
  const cap = capInfo?.full ? capInfo.words : null;
  useEffect(() => {
    if (preview) return;
    let live = true;
    void clientCapAction()
      .then((c) => live && setCapInfo(c))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [preview]);

  useEffect(() => {
    // An open list (the dial code, the country) takes its Escape first and marks it handled: only the list closes.
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const open = (id: number) => {
    onClose();
    router.push(`/clients/${id}/home`);
  };
  // A one-time key a tap (6 Nov); Create again on the same form after a failure keeps the failed one's key, so a client
  // that in fact got made is not made twice.
  const tried = useRef<{ what: string; key: string } | null>(null);
  const create = () => {
    if (preview || saving) return;
    const what = JSON.stringify(draft);
    const onceKey = tried.current?.what === what ? tried.current.key : newOnceKey();
    tried.current = { what, key: onceKey };
    start(async () => {
      setError(null);
      const res = await createClientWithLoginAction({ ...draft, password: "", invite: false }, onceKey);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (res.inviteFailed) setMade(res.clientId);
      else open(res.clientId);
    });
  };

  const status = (() => {
    if (cap) return { text: cap, bad: true };
    if (made != null) return { text: "Created, but the invite email didn't go out.", bad: true };
    if (error) return { text: error, bad: true };
    // Close to the cap (5 Dec, Alex): how many of how many, grey, before anything else is said.
    if (capInfo && !capInfo.full && !form.emailTaken && !(form.emailBad && emailLeft)) return { text: capInfo.words, bad: false };
    if (step === 1) {
      if (form.missing.length && !hl) return { text: `Still needed: ${form.missing.join(", ")}`, bad: true };
      if (form.emailBad) return { text: "That email doesn't look right", bad: true };
      if (form.emailTaken) return { text: "That email already has an account", bad: true };
      if (clerk) return { text: "Ready for step 2", bad: false };
    }
    if (!form.step1Ok) return { text: "Step 1 still needs a name and an email", bad: true };
    if (saving) return { text: "Creating…", bad: false };
    return { text: clerk ? `${form.name} will appear in your client list straight away` : `${form.name} can't sign in yet: give them access from their Home when you're ready`, bad: false };
  })();
  // The hairline look says only a real problem (design rules 1: no footer hints): a failure, an email already taken, or
  // one that doesn't look right once it is left. What is still missing just holds the button back.
  const hlProblem = !!capInfo || made != null || !!error || form.emailTaken || (form.emailBad && emailLeft);
  const statusShown = !hl || hlProblem;
  // The invite goes only with an email typed (25 Nov): Send invite then, Create without one.
  const inviting = clerk && !!draft.email.trim();
  const createLabel = hl ? (inviting ? (saving ? "Sending…" : "Send invite") : saving ? "Creating…" : "Create") : clerk ? "Create and invite" : "Create client";

  return createPortal(
    <div className={`nc-scrim${hl ? " nc-hl-scrim" : ""}`} role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`nc-dialog${hl ? " nc-hl" : ""}`} role="dialog" aria-modal="true" aria-label="New client">
        <header className="nc-head">
          {hl ? (
            // In C (22 Nov, Alex: "new client pop up still needs the rework"): the coach's dark, the face that will be theirs
            // (their initial once a first name is typed, else a person), the name as it is typed over New client.
            <div className="dlh-whohead">
              <span className="dlh-whoface nc-face" aria-hidden="true">
                {draft.firstName.trim() ? draft.firstName.trim().charAt(0).toUpperCase() : <PersonIcon />}
              </span>
              <div>
                <span className="dlh-whoeye">{form.name ? "New client" : "Clients"}</span>
                <div className="nc-title">{form.name || "New client"}</div>
              </div>
            </div>
          ) : (
          <div>
            <div className="nc-title">New client</div>
            {clerk && !hl && <div className="nc-sub">{step === 1 ? "Step 1 of 2 · who they are" : "Step 2 of 2 · how they get into the app"}</div>}
          </div>
          )}
          <button type="button" className="cc-dialog-x" onClick={onClose} aria-label="Close">
            {hl ? "✕" : "×"}
          </button>
        </header>

        {/* Both steps can be clicked, so a coach can go back and correct
            something without losing what is typed. Step 2 once step 1 has
            what it needs. */}
        {/* Hairline: the two steps are the capsule under the title (design rules 5), the names alone. */}
        {clerk && !hl && (
          <div className="nc-steps" role="tablist">
            {[
              { n: 1 as const, name: "Member info", hint: "Name, birthdate, contact" },
              { n: 2 as const, name: "App access", hint: "Their invite link" },
            ].map((t) => (
              <button
                key={t.n}
                type="button"
                role="tab"
                aria-selected={step === t.n}
                className={`nc-step${step === t.n ? " on" : ""}`}
                onClick={() => setStep(t.n)}
                disabled={t.n === 2 && !form.step1Ok}
              >
                {hl ? (
                  t.name
                ) : (
                  <>
                    <span className={`nc-step-n${step >= t.n ? " reached" : ""}`}>{t.n}</span>
                    <span>
                      <b>{t.name}</b>
                      <small>{t.hint}</small>
                    </span>
                  </>
                )}
              </button>
            ))}
          </div>
        )}

        <div className="nc-body">
          {hl ? (
            // New client slimmed (22 Nov, Alex): the name and the email alone. The rest the coach fills in on Details, or the
            // client brings with the account they make; the payload still carries those fields, empty.
            <div className="nc-grid">
              <InfoRow label="First name">
                <input className="nc-input" value={draft.firstName} onChange={(e) => set("firstName", e.target.value)} onKeyDown={(e) => e.key === "Enter" && form.step1Ok && create()} placeholder="Alex" autoFocus autoComplete="off" maxLength={40} />
              </InfoRow>
              <InfoRow label="Last name">
                <input className="nc-input" value={draft.lastName} onChange={(e) => set("lastName", e.target.value)} onKeyDown={(e) => e.key === "Enter" && form.step1Ok && create()} placeholder="Arvio" autoComplete="off" maxLength={40} />
              </InfoRow>
              <InfoRow label="Email" full bad={form.emailTaken || (form.emailBad && emailLeft)}>
                <input
                  className="nc-input"
                  type="email"
                  value={draft.email}
                  onChange={(e) => set("email", e.target.value)}
                  onFocus={() => setEmailLeft(false)}
                  onBlur={() => {
                    setEmailLeft(true);
                    void form.checkEmail();
                  }}
                  onKeyDown={(e) => e.key === "Enter" && form.step1Ok && create()}
                  placeholder="name@example.com"
                  autoComplete="off"
                />
              </InfoRow>
            </div>
          ) : step === 1 ? (
            <div className="nc-grid">
              <InfoRow label="First name">
                <input className="nc-input" value={draft.firstName} onChange={(e) => set("firstName", e.target.value)} placeholder="Alex" autoFocus autoComplete="off" maxLength={40} />
              </InfoRow>
              <InfoRow label="Last name">
                <input className="nc-input" value={draft.lastName} onChange={(e) => set("lastName", e.target.value)} placeholder="Arvio" autoComplete="off" maxLength={40} />
              </InfoRow>
              <InfoRow label="Birthdate" aside={form.age != null ? `${form.age} years old` : null}>
                <DatePick value={draft.birthdate} onChange={(v) => set("birthdate", v)} label="Birthdate" clearable className="nc-input nc-date" />
              </InfoRow>
              <InfoRow label="Gender" as="div">
                <GenderPills value={draft.gender} onChange={(v) => set("gender", v)} />
              </InfoRow>
              <InfoRow label="Height">
                <Suffixed unit="cm">
                  <input className="nc-input" type="number" inputMode="decimal" min={0} value={draft.heightCm} onChange={(e) => set("heightCm", e.target.value)} placeholder="180" />
                </Suffixed>
              </InfoRow>
              <InfoRow label="Starting weight">
                <Suffixed unit="kg">
                  <input className="nc-input" type="number" inputMode="decimal" min={0} step="0.1" value={draft.startingWeightKg} onChange={(e) => set("startingWeightKg", e.target.value)} placeholder="82.5" />
                </Suffixed>
              </InfoRow>
              <InfoRow label="Email" full bad={form.emailTaken || (form.emailBad && !!draft.email)}>
                <input
                  className="nc-input"
                  type="email"
                  value={draft.email}
                  onChange={(e) => set("email", e.target.value)}
                  onBlur={() => void form.checkEmail()}
                  placeholder="name@example.com"
                  autoComplete="off"
                />
              </InfoRow>
              <InfoRow label="Phone" as="div">
                <PhoneInput code={draft.phoneCode} number={draft.phone} onCode={(v) => set("phoneCode", v)} onNumber={(v) => set("phone", v)} />
              </InfoRow>
              <InfoRow label="Address">
                <input className="nc-input" value={draft.address} onChange={(e) => set("address", e.target.value)} placeholder="Street, city" autoComplete="off" />
              </InfoRow>
            </div>
          ) : (
            <div className="nc-access">
              <p className="nc-explain">
                <b>{form.name || "They"}</b> get{form.name ? "s" : ""} an email with a link to join. They sign in with Apple, Google or a code sent to their email: no password to hand over.
              </p>
              <div className="nc-card">
                <span className="nc-icon" aria-hidden="true">
                  <MailIcon />
                </span>
                <span className="nc-card-main">
                  <span className="nc-label">Invite goes to</span>
                  {draft.email.trim() ? <b className="nc-card-value">{draft.email.trim().toLowerCase()}</b> : <span className="nc-card-empty">Add an email on step 1</span>}
                </span>
              </div>
            </div>
          )}
        </div>

        <footer className="nc-foot">
          {statusShown && <span className={`nc-status${status.bad ? " bad" : ""}`}>{status.text}</span>}
          {cap ? (
            <>
              <button type="button" className="pl-text-btn nc-btn nc-secondary" onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="pl-primary nc-btn"
                onClick={() => {
                  onClose();
                  router.push(adminView("settings", "#membership"));
                }}
              >
                Upgrade
              </button>
            </>
          ) : made != null ? (
            <button type="button" className="pl-primary nc-btn" onClick={() => open(made)}>
              Open client
            </button>
          ) : step === 1 && clerk && !hl ? (
            <>
              <button type="button" className="pl-text-btn nc-btn nc-secondary" onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="pl-primary nc-btn" onClick={() => setStep(2)} disabled={!form.step1Ok}>
                Next
              </button>
            </>
          ) : (
            <>
              <button type="button" className="pl-text-btn nc-btn nc-secondary" onClick={clerk && !hl ? () => setStep(1) : onClose} disabled={saving}>
                {clerk && !hl ? "Back" : "Cancel"}
              </button>
              <button type="button" className="pl-primary nc-btn" onClick={create} disabled={!form.step1Ok || saving}>
                {createLabel}
              </button>
            </>
          )}
        </footer>
      </div>
    </div>,
    document.body
  );
}

/** Nobody yet: a person, in the face's place in the head (22 Nov, Alex: "the icon only to be the person… without the plus
 *  sign"); centred in its box. */
function PersonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5.5 19.5c1.2-3.3 3.6-5 6.5-5s5.3 1.7 6.5 5" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3.5 6.5 8.5 6.5 8.5-6.5" />
    </svg>
  );
}
