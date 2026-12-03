// The lock-screen pill's tap, handed inside the app (21 Nov, Alex: "pressing on the pill… makes the whole app refresh"):
// NativeLinks (and a tapped "still going" push, NativePush) send a link to /client?workout= here when the app's shell is
// open and listening, and the shell opens the workout in place (AppShell) instead of the page loading again. Before the
// shell listens (a cold start), they load the page as they always did.
//
// A call's link the same (3 Dec, Alex: docs/calls-plan.md, phase 1a): /client?call=<meetingId> opens the call's lobby in
// place when the call layer is listening (app/client/call/CallLayer.tsx: a client with rooms on), never a reload; with
// nothing listening the page loads and its own arrival opens it (page.tsx arrivalFrom).

const WORKOUT_ARRIVE = "norcoach:workout-arrive";
const CALL_ARRIVE = "norcoach:call-arrive";
let listening = 0;
let callListening = 0;

export type WorkoutArrive = { workout: number; finish: boolean };
export type CallArrive = { call: number };

/** The workout a link names, when it is the app's own /client?workout=, else null. */
export function workoutArriveOf(url: URL): WorkoutArrive | null {
  if (url.pathname !== "/client") return null;
  const workout = Number(url.searchParams.get("workout"));
  if (!url.searchParams.has("workout") || !Number.isInteger(workout)) return null;
  return { workout, finish: url.searchParams.get("finish") === "1" };
}

/** The call a link names, when it is the app's own /client?call=, else null. */
export function callArriveOf(url: URL): CallArrive | null {
  if (url.pathname !== "/client") return null;
  const call = Number(url.searchParams.get("call"));
  if (!url.searchParams.has("call") || !Number.isInteger(call) || call <= 0) return null;
  return { call };
}

/** Hands the link to the open shell; false when it isn't one, or nothing is listening on /client (load it instead). */
export function arriveInPlace(url: URL): boolean {
  if (typeof window === "undefined" || window.location.pathname !== "/client") return false;
  const call = callArriveOf(url);
  if (call) {
    if (!callListening) return false;
    window.dispatchEvent(new CustomEvent<CallArrive>(CALL_ARRIVE, { detail: call }));
    return true;
  }
  const arrive = workoutArriveOf(url);
  if (!arrive || !listening) return false;
  window.dispatchEvent(new CustomEvent<WorkoutArrive>(WORKOUT_ARRIVE, { detail: arrive }));
  return true;
}

/** The shell's ear for it; the returned function stops listening. */
export function listenWorkoutArrive(handler: (arrive: WorkoutArrive) => void): () => void {
  const on = (e: Event) => {
    const d = (e as CustomEvent<WorkoutArrive>).detail;
    if (d && Number.isInteger(d.workout)) handler(d);
  };
  window.addEventListener(WORKOUT_ARRIVE, on);
  listening++;
  return () => {
    window.removeEventListener(WORKOUT_ARRIVE, on);
    listening--;
  };
}

/** The call layer's ear for a call's link; the returned function stops listening. */
export function listenCallArrive(handler: (arrive: CallArrive) => void): () => void {
  const on = (e: Event) => {
    const d = (e as CustomEvent<CallArrive>).detail;
    if (d && Number.isInteger(d.call)) handler(d);
  };
  window.addEventListener(CALL_ARRIVE, on);
  callListening++;
  return () => {
    window.removeEventListener(CALL_ARRIVE, on);
    callListening--;
  };
}
