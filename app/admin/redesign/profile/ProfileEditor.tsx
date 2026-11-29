"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import CoachCardScreen, { SocialMark } from "../../../client/CoachCardScreen";
import AvatarCropDialog from "../../AvatarCropDialog";
import ProfileDetails, { type ProfileDetailsData } from "./ProfileDetails";

/** Public profile: locked from 23 Nov, opened again on 29 Nov (Alex: "bringing back the public profile part, but keep it
 *  simple"; A of docs/boards/coach-profile-admin-mockup.html) with only what the client's profile of the coach shows. */
const PUBLIC_LOCKED = false;
import { removeCoachPhotoAction, saveCoachProfileAction, uploadCoachPhotoAction } from "../../../lib/actions";
import { COACH_SOCIALS, socialHref, type CoachProfileView, type CoachRole, type CoachSocials, type CoachStudy } from "../../../lib/coachProfileView";
import Picker from "../Picker";
import { Sep } from "../Sep";
import { useSaveSlot } from "../settings/SaveHost";
import { settingsHref } from "../settingsNav";
import { Dialog } from "../../../components/ui/dialog";
import { ConfirmDialog } from "../training/TrainingDraft";

// The coach's profile editor, the Profile section of the one Settings page (23 Oct, Alex; root "rd trn rls rst rpf",
// Settings' parts; the section's title, its Published tag and its fold are the page's, SettingsBoard): Your details |
// Public profile as the capsule with whose profile (the owner) on its right, then the form's parts on the left (a small
// caps label over one hairline card each, fields on clean lines) and the client's own profile screen in a phone on the
// right, fed from what is typed, so the coach sees exactly what their clients will. Text saves with the page's one
// Save (SaveHost), and waits there while the section is folded; photos upload the moment they are dropped.
// Published, at the form's foot, decides whether clients get the full profile or only the minimal card. Same actions
// as the old editor (CoachProfileEditor).

type Fields = {
  displayName: string;
  title: string;
  headline: string;
  location: string;
  languages: string;
  years: string;
  intro: string;
  bio: string;
  quote: string;
  outside: string;
  replyNote: string;
};
type StudyRow = CoachStudy & { key: number };
type RoleRow = CoachRole & { key: number };

/** About on the client's profile: a few lines (29 Nov, the mockup's 300). */
const ABOUT_MAX = 300;

const snapshotOf = (fields: Fields, specialties: string[], studies: StudyRow[], experience: RoleRow[], socials: CoachSocials) =>
  JSON.stringify({
    fields,
    socials,
    specialties,
    studies: studies.map(({ title, place, year }) => ({ title, place, year })),
    experience: experience.map(({ years, role, place }) => ({ years, role, place })),
  });

/** A part of the profile: its small caps label (and one quiet fact) over its content in one hairline card. */
function Section({ title, fact, children }: { title: string; fact?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rls-section rst-sub">
      <div className="trn-weekhead">
        <div>
          <h3>{title}</h3>
          {fact != null && (
            <>
              <Sep />
              <span>{fact}</span>
            </>
          )}
        </div>
      </div>
      <div className="rls-card rst-card">{children}</div>
    </section>
  );
}

export default function ProfileEditor({ profile, coaches, details, countries, joinCode = "" }: { profile: CoachProfileView; /** The owner's Whose profile picker: every coach; else none. */ coaches: { id: number; email: string }[]; /** Your details: email, phone, address (the other tab). */ details: ProfileDetailsData; countries: { code: string; name: string }[]; /** The code clients join with (18 Nov; lib/joinRequests.ts). */ joinCode?: string }) {
  const router = useRouter();
  const initialFields: Fields = {
    displayName: profile.published || profile.updatedAt ? profile.displayName : "",
    title: profile.title,
    headline: profile.headline,
    location: profile.location,
    languages: profile.languages,
    years: profile.yearsCoaching != null ? String(profile.yearsCoaching) : "",
    intro: profile.intro,
    bio: profile.bio,
    quote: profile.quote,
    outside: profile.outside,
    replyNote: profile.replyNote,
  };
  const [tab, setTab] = useState<"details" | "public">("details");
  const [fields, setFields] = useState<Fields>(initialFields);
  const [specialties, setSpecialties] = useState<string[]>(profile.specialties);
  const [studies, setStudies] = useState<StudyRow[]>(() => profile.studies.map((s, i) => ({ ...s, key: i + 1 })));
  const [experience, setExperience] = useState<RoleRow[]>(() => profile.experience.map((r, i) => ({ ...r, key: i + 1 })));
  const [socials, setSocials] = useState<CoachSocials>(profile.socials ?? {});
  const [savedSnapshot, setSavedSnapshot] = useState(() => snapshotOf(initialFields, profile.specialties, studies, experience, profile.socials ?? {}));
  const [error, setError] = useState<string | null>(null);

  const snapshot = snapshotOf(fields, specialties, studies, experience, socials);
  const dirty = snapshot !== savedSnapshot;
  // What was last saved, for Cancel and the bar's count.
  const [savedState, setSavedState] = useState(() => ({ fields: initialFields, specialties: profile.specialties, studies, experience, socials: profile.socials ?? {} }));
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const changeCount =
    (Object.keys(fields) as (keyof Fields)[]).filter((k) => fields[k] !== savedState.fields[k]).length +
    (same(specialties, savedState.specialties) ? 0 : 1) +
    (same(studies, savedState.studies) ? 0 : 1) +
    (same(experience, savedState.experience) ? 0 : 1) +
    COACH_SOCIALS.filter((s) => (socials[s.key] ?? "") !== (savedState.socials[s.key] ?? "")).length;
  // A social typed that opens nowhere stops Save and says which (on the page's bar).
  const badSocial = COACH_SOCIALS.find((s) => (socials[s.key] ?? "").trim() && !socialHref(s.key, socials[s.key]));
  const discard = () => {
    setFields(savedState.fields);
    setSpecialties(savedState.specialties);
    setStudies(savedState.studies);
    setExperience(savedState.experience);
    setSocials(savedState.socials);
    setError(null);
  };
  const set = (key: keyof Fields) => (value: string) => setFields((f) => ({ ...f, [key]: value }));
  const parsedYears = fields.years.trim() === "" ? null : Number(fields.years);

  const writeProfile = async () => {
    const fd = new FormData();
    fd.set("coachId", String(profile.coachId));
    // Only what this tab owns (29 Nov): the name and what they coach are Your details', saved there; the server keeps
    // every field the form leaves out, so this save never puts an older name back.
    fd.set("bio", fields.bio);
    fd.set("socials", JSON.stringify(socials));
    await saveCoachProfileAction(fd);
    setSavedSnapshot(snapshot);
    setSavedState({ fields, specialties, studies, experience, socials });
  };
  const save = async () => {
    setError(null);
    await writeProfile();
  };
  // Changed: on the page's one bar, the count (or what stands in the way), Cancel and Save.
  useSaveSlot("profile", { dirty, count: changeCount, blocked: !!badSocial, problem: error ?? (badSocial ? `${badSocial.label} isn't a ${badSocial.key === "website" ? "web address" : "handle or link"}` : null), save, cancel: discard });
  // The client's screen, fed from the form: always the full profile here, so
  // it can be seen before publishing.
  const preview: CoachProfileView = {
    ...profile,
    published: true,
    displayName: fields.displayName.trim() || profile.displayName,
    title: fields.title,
    headline: fields.headline,
    location: fields.location,
    languages: fields.languages,
    yearsCoaching: parsedYears != null && Number.isFinite(parsedYears) && parsedYears >= 0 ? Math.round(parsedYears) : null,
    intro: fields.intro,
    bio: fields.bio,
    quote: fields.quote,
    outside: fields.outside,
    replyNote: fields.replyNote,
    specialties,
    studies: studies.filter((s) => s.title || s.place).map(({ title, place, year }) => ({ title, place, year })),
    experience: experience.filter((r) => r.role || r.place).map(({ years, role, place }) => ({ years, role, place })),
    socials,
  };
  return (
    <>
      {/* Two parts (26 Sep): the account basics, and the public profile, the write-up clients read (and, one day,
          people looking for a coach). Two short options: the capsule (design rules 5). Both stay drawn, the other one
          hidden, so what is typed in one waits on the page's bar while the other is open. Whose profile (the owner)
          on the right of the same row. */}
      <div className="rpf-top">
        {/* Public profile is built and locked for now (23 Nov, Alex: "build it as well, but just keep it locked for now"):
            its option shows a lock, can't be picked, and its panel never shows, for every coach and the owner. */}
        <div className="rd-btn-group rpf-tabs" role="tablist" aria-label="Profile">
          {(["details", "public"] as const).map((t) =>
            t === "public" && PUBLIC_LOCKED ? (
              <button key={t} type="button" role="tab" id={`rpf-tab-${t}`} aria-controls={`rpf-panel-${t}`} aria-selected={false} aria-disabled="true" data-state="inactive" className="rpf-locked" title="Soon">
                Public profile
                {/* The lock at 1.6, as every icon here (the shared LockIcon draws 1.7). */}
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="4" y="11" width="16" height="10" rx="2" />
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
              </button>
            ) : (
              <button key={t} type="button" role="tab" id={`rpf-tab-${t}`} aria-controls={`rpf-panel-${t}`} aria-selected={tab === t} data-state={tab === t ? "active" : "inactive"} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
                {t === "details" ? "Your details" : "Public profile"}
              </button>
            ),
          )}
        </div>
        {coaches.length > 1 && (
          <Picker value={String(profile.coachId)} onChange={(v) => router.push(settingsHref("profile", { coachId: v }))} label="Whose profile" className="rpf-who" options={coaches.map((c) => ({ value: String(c.id), label: c.email }))} />
        )}
      </div>

      <div role="tabpanel" id="rpf-panel-details" aria-labelledby="rpf-tab-details" hidden={tab !== "details"}>
        <ProfileDetails coachId={profile.coachId} data={details} countries={countries} joinCode={joinCode} photo={profile.avatarPath} fallbackName={profile.displayName} />
      </div>
      <div role="tabpanel" id="rpf-panel-public" aria-labelledby="rpf-tab-public" hidden={tab !== "public" || PUBLIC_LOCKED}>
        <div className="rpf-cols">
          <div className="rpf-form">
            {/* Only what the client's profile of the coach shows (29 Nov, Alex: A of docs/boards/coach-profile-admin-mockup.html):
                the cover behind its top, a few lines about them, their socials. Their face, name, what they coach and their
                business are Your details' (and Business details'), never typed twice. The older parts (story, studies,
                experience) stay stored, not shown. */}
            <Section title="Cover" fact="Behind the top of your profile">
              <div className="rst-rows">
                <PhotoSlot coachId={profile.coachId} kind="hero" label="Cover photo" fact={<>Wide, 1600 px or more<Sep />up to 6 MB</>} path={profile.heroPath} />
              </div>
            </Section>

            <Section title="About">
              <div className="rst-grid">
                <TextField label="About you" value={fields.bio} onChange={(v) => set("bio")(v.length <= ABOUT_MAX || v.length < fields.bio.length ? v : fields.bio)} max={ABOUT_MAX} multiline counted wide />
              </div>
            </Section>

            <Section title="Socials" fact="Shown to your clients">
              <div className="rpf-socials">
                {COACH_SOCIALS.map((sc) => {
                  const v = socials[sc.key] ?? "";
                  const bad = v.trim() !== "" && !socialHref(sc.key, v);
                  return (
                    <label key={sc.key} className="rpf-soc-row">
                      <span className="rpf-soc-mark" aria-hidden="true">
                        <SocialMark kind={sc.key} />
                      </span>
                      <span className="rpf-soc-name">{sc.label}</span>
                      <input className={`dlh-line${bad ? " bad" : ""}`} value={v} maxLength={200} aria-label={sc.label} aria-invalid={bad || undefined} onChange={(e) => setSocials((o) => ({ ...o, [sc.key]: e.target.value }))} />
                      {bad && <small className="rpf-soc-bad">{sc.key === "website" ? "Not a web address" : `Not an ${sc.label} handle or link`.replace("an TikTok", "a TikTok").replace("an YouTube", "a YouTube")}</small>}
                    </label>
                  );
                })}
              </div>
            </Section>
          </div>

          <aside className="rpf-preview" aria-label="What your clients see">
            <div className="cpe-phone">
              <CoachCardScreen profile={preview} preview onMessage={() => {}} />
            </div>
            <span className="rpf-preview-note">What your clients see</span>
          </aside>
        </div>
      </div>
    </>
  );
}

function TextField({
  label,
  value,
  onChange,
  max,
  multiline = false,
  counted = false,
  wide = false,
  placeholder,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  max?: number;
  multiline?: boolean;
  counted?: boolean;
  wide?: boolean;
  placeholder?: string;
  inputMode?: "numeric";
}) {
  const id = useId();
  return (
    <div className={`rst-field${wide ? " wide" : ""}`}>
      <span className="rpf-label-row">
        <label className="dlh-label" htmlFor={id}>
          {label}
        </label>
        {counted && max != null && (
          <span className={`rpf-count${value.length >= max ? " full" : ""}`}>
            {value.length} / {max}
          </span>
        )}
      </span>
      {multiline ? (
        <textarea id={id} className="dlh-line rpf-text" rows={3} value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} className="dlh-line" value={value} maxLength={max} placeholder={placeholder} inputMode={inputMode} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

// One photo: drop a file on it or click to pick; uploads straight away. The
// profile picture is framed in a dialog first.
function PhotoSlot({ coachId, kind, label, fact, path }: { coachId: number; kind: "hero" | "candid" | "avatar"; label: string; fact: React.ReactNode; path: string | null }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, start] = useTransition();
  const [framing, setFraming] = useState<File | null>(null);
  const [removing, setRemoving] = useState(false);
  const send = (file: File) => {
    const fd = new FormData();
    fd.set("coachId", String(coachId));
    fd.set("kind", kind);
    fd.set("file", file);
    start(() => uploadCoachPhotoAction(fd));
  };
  const upload = (file: File | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    if (kind === "avatar") setFraming(file);
    else send(file);
  };
  const remove = () => {
    const fd = new FormData();
    fd.set("coachId", String(coachId));
    fd.set("kind", kind);
    start(() => removeCoachPhotoAction(fd));
  };
  // A row, not a picture (26 Sep): the phone beside the form already shows
  // every photo, so here it is only its name, whether it is in, and the buttons.
  return (
    <div
      className={`rst-row rpf-photo${over ? " over" : ""}${busy ? " busy" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        upload(e.dataTransfer.files[0]);
      }}
    >
      <span className="rst-row-main">
        <b>{label}</b>
        <small>{fact}</small>
      </span>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {path && (
        <button type="button" className="rst-danger rst-hover" onClick={() => setRemoving(true)} disabled={busy}>
          Remove
        </button>
      )}
      {/* Nothing destructive on one click (rule 4): Remove asks first. */}
      <Dialog open={removing} onOpenChange={setRemoving}>
        {removing && (
          <ConfirmDialog
            title={`Remove your ${label.toLowerCase()}?`}
            confirm="Remove"
            danger
            onConfirm={() => {
              setRemoving(false);
              remove();
            }}
          />
        )}
      </Dialog>
      <span className={`trn-state rst-state${path && !busy ? " good" : ""}`}>{busy ? "Uploading…" : path ? "Uploaded" : "None yet"}</span>
      <button type="button" className="trn-pill rst-pill rpf-up" onClick={() => inputRef.current?.click()} disabled={busy}>
        {path ? "Replace" : "Upload"}
      </button>
      {framing && (
        <AvatarCropDialog
          file={framing}
          onCancel={() => setFraming(null)}
          onUse={(cropped) => {
            setFraming(null);
            send(cropped);
          }}
        />
      )}
    </div>
  );
}
