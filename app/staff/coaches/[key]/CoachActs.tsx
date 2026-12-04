"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { staffRemoveCoachAction, staffSetCoachPaysAction } from "../../coachActions";
import { StaffConfirm, StaffSwitch } from "../../parts";

// A coach's page's two actions, each asking first in the confirm anatomy (26 Nov, Alex; 4 Dec, Alex:
// docs/boards/staff-support-coach-mockup.html): Uses Norcoach free as a switch on Billing (the plan itself is theirs to
// pick, "we cant decide what the coach pays"), Remove in red words on the head.

/** Uses Norcoach free: on lets them in for nothing (a live subscription ends), off asks them to subscribe. */
export function FreeSwitch({ coachId, name, first, free }: { coachId: number; name: string; first: string; free: boolean }) {
  const pays = !free;
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const word = pays ? "Make it free" : "Stop";
  const go = () =>
    start(async () => {
      const res = await staffSetCoachPaysAction(coachId, !pays);
      if (res.error) {
        setError(res.error);
        return;
      }
      setAsking(false);
      router.refresh();
    });
  return (
    <>
      <span className="stf-kv-acts">
        <StaffSwitch on={free} label="Uses Norcoach free" disabled={busy} onChange={() => (setError(null), setAsking(true))} />
      </span>
      <StaffConfirm
        open={asking}
        onClose={() => setAsking(false)}
        title={pays ? `Make Norcoach free for ${first}?` : `Stop Norcoach being free for ${first}?`}
        thing={{ name }}
        description={pays ? "A subscription they have on Stripe ends now, so nothing more is charged." : "They pick a plan and subscribe the next time they sign in."}
        confirm={word}
        busy={busy}
        error={error}
        onConfirm={go}
      />
    </>
  );
}

/** Remove a coach with no clients. */
export function RemoveCoach({ coachId, name, facts }: { coachId: number; name: string; facts: (string | null)[] }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const go = () =>
    start(async () => {
      const res = await staffRemoveCoachAction(coachId);
      if (res.error) {
        setError(res.error);
        return;
      }
      setAsking(false);
      router.push("/");
      router.refresh();
    });
  return (
    <>
      <button type="button" className="stf-act red" onClick={() => (setError(null), setAsking(true))}>
        Remove
      </button>
      <StaffConfirm
        open={asking}
        onClose={() => setAsking(false)}
        title={`Remove ${name}?`}
        thing={{ name, facts }}
        description="Their account, library and Support thread are deleted, their example client with them."
        confirm="Remove"
        danger
        busy={busy}
        error={error}
        onConfirm={go}
      />
    </>
  );
}
