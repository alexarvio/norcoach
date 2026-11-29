"use client";

import { pic } from "../lib/pic";
import { shownSocials, type CoachProfileView, type CoachSocialKey } from "../lib/coachProfileView";
import { Bars } from "./Bars";
import "./coach-card.css";

// The coach's profile, from the top of the client's burger (29 Nov, Alex: A of docs/boards/coach-profile-socials-mockup.html,
// "bringing back the public profile part, but keep it simple"): their cover photo behind the top (the coach's colour
// when there is none), COACH as the top bar's title over it with the back arrow; on the paper rising over its foot their
// face over its edge, the name, what they coach and their business after the drawn bar, a few lines about them, then
// Follow with their socials as round marks (line drawings at 1.6, never the platforms' coloured logos), each opening the
// platform (the phone hands the link to its browser, which opens the app when it is there); Message {First} at the foot,
// the main pill. A part with nothing in it isn't drawn. The admin's Public profile shows this same screen as its preview.

const MARKS: Record<CoachSocialKey, React.ReactNode> = {
  instagram: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r=".6" />
    </>
  ),
  tiktok: (
    <>
      <path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5" />
      <path d="M14 4c.6 2.6 2.4 4.3 5 4.5" />
    </>
  ),
  youtube: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="4" />
      <path d="M10.5 9.6v4.8l4-2.4z" />
    </>
  ),
  website: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17" />
    </>
  ),
};

export function SocialMark({ kind }: { kind: CoachSocialKey }) {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {MARKS[kind]}
    </svg>
  );
}

export default function CoachCardScreen({ profile, onBack, onMessage, preview = false }: { profile: CoachProfileView; onBack?: () => void; onMessage?: () => void; /** The admin's preview: nothing opens. */ preview?: boolean }) {
  const first = profile.displayName.trim().split(/\s+/)[0] || "your coach";
  const socials = shownSocials(profile.socials);
  const cover = profile.heroPath ? pic(profile.heroPath, 1080) : null;
  const face = profile.avatarPath ? pic(profile.avatarPath, 480) : null;
  return (
    <div className={`cpc${preview ? " preview" : ""}${cover ? "" : " nocover"}`}>
      <div className="cpc-cover" style={cover ? { backgroundImage: `url("${cover}")` } : undefined} />
      <header className="cpc-bar">
        {onBack && (
          <button type="button" data-back className="cpc-back" onClick={onBack} aria-label="Back">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        )}
        <span className="cpc-title">Coach</span>
      </header>
      <div className="cpc-paper">
        <span className="cpc-face" aria-hidden="true">
          {face ? (
            // eslint-disable-next-line @next/next/no-img-element -- the coach's own upload, served by the app
            <img src={face} alt="" />
          ) : (
            (profile.displayName.trim().charAt(0) || "C").toUpperCase()
          )}
        </span>
        <h1 className="cpc-name">{profile.displayName}</h1>
        {(profile.title || profile.business) && (
          <p className="cpc-facts">
            <Bars parts={[profile.title || null, profile.business || null]} />
          </p>
        )}
        {profile.bio.trim() && <p className="cpc-bio">{profile.bio.trim()}</p>}
        {socials.length > 0 && (
          <>
            <h2 className="cpc-label">Follow</h2>
            <div className="cpc-socials">
              {socials.map((s) =>
                preview ? (
                  <span key={s.key} className="cpc-soc" title={s.label}>
                    <SocialMark kind={s.key} />
                  </span>
                ) : (
                  <a key={s.key} className="cpc-soc" href={s.href} target="_blank" rel="noopener noreferrer" aria-label={`${first} on ${s.label}`}>
                    <SocialMark kind={s.key} />
                  </a>
                ),
              )}
            </div>
          </>
        )}
        {onMessage && (
          <button type="button" className="cpc-msg" onClick={onMessage}>
            Message {first}
          </button>
        )}
      </div>
    </div>
  );
}
