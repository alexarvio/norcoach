// A call going on (3 Dec, Alex: docs/calls-plan.md, "Nothing reloads the app during a call"): while the room is connected
// <html> carries data-call-live (app/components/call/useCallRoom.ts). A push tapped or a link opened mid-call would load
// the page again and drop the call, so NativePush and NativeLinks hand what they would do to afterCall: done at once
// with no call, else kept, the address and all, and done the moment the call is over (the attribute goes). Only the
// latest is kept: two pushes tapped during one call open the second, as the second tap would have. FreshBuild keeps its
// own reload the same way. Browser only.

/** A call is on in this page. */
export function callLive(): boolean {
  return typeof document !== "undefined" && !!document.documentElement.dataset.callLive;
}

let held: (() => void) | null = null;
let watch: MutationObserver | null = null;

/** Runs `go` now with no call on, else once the call is over (replacing anything held before). */
export function afterCall(go: () => void): void {
  if (!callLive()) {
    go();
    return;
  }
  held = go;
  if (watch) return;
  watch = new MutationObserver(() => {
    if (callLive()) return;
    watch?.disconnect();
    watch = null;
    const run = held;
    held = null;
    run?.();
  });
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-call-live"] });
}
