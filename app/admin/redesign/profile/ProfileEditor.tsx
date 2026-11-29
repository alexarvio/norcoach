"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import CoachCardScreen, { SocialMark } from "../../../client/CoachCardScreen";
import AvatarCropDialog from "../../AvatarCropDialog";
import ProfileDetails, { type ProfileDetailsData } from "./ProfileDetails";

import { removeCoachPhotoAction, saveCoachProfileAction, uploadCoachPhotoAction } from "../../../lib/actions";
import { COACH_SOCIALS, socialHref, type CoachProfileView, type CoachSocialKey, type CoachSocials } from "../../../lib/coachProfileView";
import Picker from "../Picker";
import { Sep } from "../Sep";
import { Part, SectionStatus } from "../settings/Rows";
import { SaveStatus } from "../SaveStatus";
import { useHoldWhile, useSaveQueue } from "../useSaveQueue";
import { settingsHref } from "../settingsNav";
import { Dialog } from "../../../components/ui/dialog";
import { ConfirmDialog } from "../training/TrainingDraft";

// The coach's profile editor, the Profile section of the one Settings page (23 Oct, Alex; root "rd trn rls rst rpf"):
// Your details | Public profile as the capsule with whose profile (the owner) on its right. Your details saves with the
// page's one bar (ProfileDetails); Public profile saves itself (29 Nov), its parts on the left (the cover, About, the
// socials) and the client's own profile screen in a phone on the right, fed from what is typed, so the coach sees
// exactly what their clients will. Photos upload the moment they are dropped.

/** About on the client's profile: a few lines (29 Nov, the mockup's 300). */
const ABOUT_MAX = 300;

/** Why a social typed opens nowhere, under its line. */
const badSocialWords = (key: CoachSocialKey, label: string) => (key === "website" ? "Not a web address" : `Not ${key === "instagram" ? "an" : "a"} ${label} handle or link`);

export default function ProfileEditor({ profile, coaches, details, countries, joinCode = "" }: { profile: CoachProfileView; /** The owner's Whose profile picker: every coach; else none. */ coaches: { id: number; email: string }[]; /** Your details: email, phone, address (the other tab). */ details: ProfileDetailsData; countries: { code: string; name: string }[]; /** The code clients join with (18 Nov; lib/joinRequests.ts). */ joinCode?: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<"details" | "public">("details");
  // Public profile saves itself (29 Nov, Alex: "can we just not also add here the thing that tells us all changes saved,
  // or saving… like in the phases"): what is typed goes a moment after the typing stops, and on leaving the field, through
  // one queue; its status after the section's title, as a tab's (✓ All changes saved, Saving…, Not saved | Retry). No
  // Save button and nothing on the page's bar.
  const [bio, setBio] = useState(profile.bio);
  const [socials, setSocials] = useState<CoachSocials>(profile.socials ?? {});
  // What the server has: moved on only once a save is in.
  const saved = useRef({ bio: profile.bio, socials: { ...(profile.socials ?? {}) } as CoachSocials });
  const queue = useSaveQueue(() => {});
  const timer = useRef<number | null>(null);
  // Typed and not yet sent (the moment after the typing stops): leaving the page asks first, as a save on its way does.
  const [waiting, setWaiting] = useState(false);
  useHoldWhile(waiting || queue.saving || queue.failed);
  // The latest drafts, for the timer, for leaving a field and for each save as it runs.
  const latest = useRef({ bio, socials });
  useEffect(() => {
    latest.current = { bio, socials };
  }, [bio, socials]);

  /** The socials as they are worth saving: each one typed that opens somewhere, else what the server has for it. */
  const worthSaving = (draft: CoachSocials): CoachSocials => {
    const out: CoachSocials = {};
    for (const { key } of COACH_SOCIALS) {
      const v = (draft[key] ?? "").trim();
      const keep = v === "" || socialHref(key, v) ? v : (saved.current.socials[key] ?? "");
      if (keep) out[key] = keep;
    }
    return out;
  };
  // Each save works out what to send as it runs, from the newest drafts against what the server has then, so one
  // queued behind another (or run again by Retry) never sends something older or misses a change.
  const job = async () => {
    const want = { bio: latest.current.bio, socials: worthSaving(latest.current.socials) };
    const bioChanged = want.bio !== saved.current.bio;
    const socialsChanged = JSON.stringify(want.socials) !== JSON.stringify(saved.current.socials);
    if (!bioChanged && !socialsChanged) return true;
    const fd = new FormData();
    fd.set("coachId", String(profile.coachId));
    // Only this tab's own: the server keeps every field the form leaves out, so this never puts an older name back.
    if (bioChanged) fd.set("bio", want.bio);
    if (socialsChanged) fd.set("socials", JSON.stringify(want.socials));
    await saveCoachProfileAction(fd);
    saved.current = { bio: bioChanged ? want.bio : saved.current.bio, socials: socialsChanged ? want.socials : saved.current.socials };
    return true;
  };
  const flush = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setWaiting(false);
    queue.save(job);
  };
  const soon = () => {
    if (timer.current) window.clearTimeout(timer.current);
    setWaiting(true);
    timer.current = window.setTimeout(flush, 800);
  };
  const now = () => {
    if (timer.current) flush();
  };
  // Typed and not yet gone when the page is left or put away: it goes on the way out.
  useEffect(() => {
    const away = () => {
      if (timer.current) flush();
    };
    window.addEventListener("pagehide", away);
    return () => {
      window.removeEventListener("pagehide", away);
      away();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on leaving only
  }, []);

  // The client's screen, fed from what is typed, so the coach sees exactly what their clients will.
  const preview: CoachProfileView = { ...profile, published: true, bio, socials };
  // A social typed that opens nowhere isn't saved, and the status says so rather than all saved (its fact under its row).
  const holding = COACH_SOCIALS.some((sc) => (socials[sc.key] ?? "").trim() !== "" && !socialHref(sc.key, socials[sc.key]));
  return (
    <>
      {tab === "public" && (
        <SectionStatus>
          {holding && !queue.saving && !queue.failed ? (
            <span className="trn-allsaved failed" role="status">
              Not saved
            </span>
          ) : (
            <SaveStatus busy={queue.saving} failed={queue.failed} onRetry={queue.retry} />
          )}
        </SectionStatus>
      )}
      {/* Two parts (26 Sep): the account basics, and the public profile clients read. Two short options: the capsule
          (design rules 5). Both stay drawn, the other one hidden. Whose profile (the owner) on the right of the row. */}
      <div className="rpf-top">
        <div className="rd-btn-group rpf-tabs" role="tablist" aria-label="Profile">
          {(["details", "public"] as const).map((t) => (
            <button key={t} type="button" role="tab" id={`rpf-tab-${t}`} aria-controls={`rpf-panel-${t}`} aria-selected={tab === t} data-state={tab === t ? "active" : "inactive"} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
              {t === "details" ? "Your details" : "Public profile"}
            </button>
          ))}
        </div>
        {coaches.length > 1 && (
          <Picker value={String(profile.coachId)} onChange={(v) => router.push(settingsHref("profile", { coachId: v }))} label="Whose profile" className="rpf-who" options={coaches.map((c) => ({ value: String(c.id), label: c.email }))} />
        )}
      </div>

      <div role="tabpanel" id="rpf-panel-details" aria-labelledby="rpf-tab-details" hidden={tab !== "details"}>
        <ProfileDetails coachId={profile.coachId} data={details} countries={countries} joinCode={joinCode} photo={profile.avatarPath} fallbackName={profile.displayName} />
      </div>
      <div role="tabpanel" id="rpf-panel-public" aria-labelledby="rpf-tab-public" hidden={tab !== "public"}>
        <div className="rpf-cols">
          {/* Only what the client's profile of the coach shows (29 Nov, Alex: A of docs/boards/coach-profile-admin-mockup.html),
              drawn as every Settings part (Rows.tsx): the cover, a few lines about them, their socials. Their face, name,
              what they coach and their business are Your details' (and Business details'), never typed twice. */}
          <div className="rpf-form rpf-public">
            <Part label="Cover" fact="Behind the top of your profile">
              <PhotoSlot coachId={profile.coachId} kind="hero" label="Cover photo" fact={<>Wide, 1600 px or more<Sep />up to 6 MB</>} path={profile.heroPath} />
            </Part>

            <Part
              label="About"
              action={
                <span className={`rpf-count${bio.length > ABOUT_MAX ? " full" : ""}`}>
                  {bio.length} / {ABOUT_MAX}
                </span>
              }
            >
              <div className="rpf-about">
                <textarea
                  className="dlh-line rpf-text"
                  aria-label="About you"
                  rows={3}
                  value={bio}
                  maxLength={ABOUT_MAX}
                  onChange={(e) => {
                    const v = e.target.value;
                    // A longer About from before is never cut: only shortened.
                    setBio(v.length <= ABOUT_MAX || v.length < bio.length ? v : bio);
                    soon();
                  }}
                  onBlur={now}
                />
              </div>
            </Part>

            {/* No lines between the rows (29 Nov, Alex: "so many lines dividing… make it clean and pleasant to read"): each
                its mark and name, the handle or link typed on the rest of the row, its line showing only under the pointer
                and ink while typed in. */}
            <Part label="Socials" fact="Shown to your clients" cardClassName="rpf-soc-card">
              {COACH_SOCIALS.map((sc) => {
                const v = socials[sc.key] ?? "";
                const bad = v.trim() !== "" && !socialHref(sc.key, v);
                return (
                  <label key={sc.key} className={`rpf-soc-row${bad ? " bad" : ""}`}>
                    <span className="rpf-soc-name">
                      <SocialMark kind={sc.key} />
                      {sc.label}
                    </span>
                    <input
                      className="rpf-soc-input"
                      value={v}
                      maxLength={200}
                      aria-label={sc.label}
                      aria-invalid={bad || undefined}
                      onChange={(e) => {
                        setSocials((s) => ({ ...s, [sc.key]: e.target.value }));
                        soon();
                      }}
                      onBlur={now}
                    />
                    {bad && <small className="rpf-soc-bad">{badSocialWords(sc.key, sc.label)}</small>}
                  </label>
                );
              })}
            </Part>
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
