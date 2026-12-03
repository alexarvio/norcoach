"use client";

import { useEffect, useState } from "react";
import { useRoomState } from "../../components/call/useRoomState";
import { clockRange } from "../../lib/clientDates";
import { roomPhase } from "../../lib/meetingDates";
import { Bars } from "../Bars";
import { useOpenCall } from "./CallLayer";
import "./client-call.css";

// Join on the locked app (3 Dec review of phase 1a, docs/calls-plan.md: the client side "works over the locked app"): a
// client's first call with their coach usually comes before their first phase is live, while Home and its Today row lie
// blurred under the lock sheet. So while a call's room is open, the sheet carries it: the call's name, its time and
// `Finlay is in` in green once the coach is, and Join, the screen's main pill, opening the lobby inside the tap (the
// call layer sits over the lock). Only while the room is open, by the phone's clock and then the room's own word (ended
// or completed is closed); before and after, nothing. With rooms off the call layer has no calls, and nothing draws.

export default function LockCallJoin() {
  const calls = useOpenCall();
  // The phone's clock, for which room is open now.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const t = window.setInterval(tick, 30000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const call =
    now == null || !calls
      ? null
      : (calls.calls.find((c) => {
          const s = Date.parse(c.startIso);
          const e = Date.parse(c.endIso);
          return Number.isFinite(s) && Number.isFinite(e) && roomPhase(s, Math.max(0, Math.round((e - s) / 60000)), now) === "open";
        }) ?? null);
  const { state, off } = useRoomState(call?.id ?? null, 10_000, { as: "client", enabled: !!call });
  if (!calls || !call || off || (state && state.phase !== "open")) return null;
  const id = call.id;
  const when = clockRange(new Date(call.startIso), new Date(call.endIso));
  return (
    <div className="ccl-lockcall">
      <span className="ccl-lockcall-text">
        <b>{call.title}</b>
        <span className="ccl-lockcall-fact">
          {state?.coachIn ? <Bars parts={[when, <span key="in" className="ccl-lockcall-in">{`${calls.coachFirst} is in`}</span>]} /> : when}
        </span>
      </span>
      {/* Inside the tap: the lobby's camera and mic start here, as an iPhone wants. */}
      <button type="button" className="ccl-lockcall-join" onClick={() => calls.openCall(id)}>
        Join
      </button>
    </div>
  );
}
