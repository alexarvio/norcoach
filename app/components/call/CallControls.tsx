"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DevicePicker } from "./DevicePicker";
import { CameraIcon, CameraOffIcon, ChevronDownIcon, FlipIcon, HangUpIcon, MicIcon, MicOffIcon, ShareScreenIcon } from "./icons";
import "./call.css";

// The call's controls (3 Dec, Alex: docs/boards/call-room-in-mockup.html, "Mic and camera are white while on and dark
// glass, slashed, while off… each has a small ⌄ to switch the device"): round 48px buttons on the dark (56 on the
// client's phone), the one exception to Norcoach's toggles (docs/DESIGN-RULES.md §6): white with the icon in ink while
// on, dark glass with a soft white edge and the icon slashed while off. Share screen (the coach's laptop) is the glass
// one until sharing; flip (a phone) is a plain glass action. Last, the way out, and it asks in place, never on one
// click (Esc only takes the question back, never ends anything): the coach's End, the one red thing on the screen,
// "End the call?"; the client's Leave in rust, "Leave the call?", which only takes them out.

export type DeviceChoice = {
  devices: MediaDeviceInfo[];
  /** The device in use. */
  value?: string;
  onPick: (deviceId: string) => void;
};

export function CallControls({
  micOn,
  onMic,
  micDevices,
  camOn,
  onCamera,
  cameraDevices,
  screenOn,
  onScreen,
  onFlip,
  hangUp,
  size = 48,
  children,
  className,
}: {
  micOn: boolean;
  onMic: () => void;
  /** With two or more, the ⌄ on the mic opens them. */
  micDevices?: DeviceChoice;
  camOn: boolean;
  onCamera: () => void;
  cameraDevices?: DeviceChoice;
  /** Share screen, the coach's laptop alone. */
  screenOn?: boolean;
  onScreen?: () => void;
  /** Flip, a phone alone. */
  onFlip?: () => void;
  /** End (the coach: ends it for both) or Leave (the client: takes them out); asked in place before onConfirm. */
  hangUp?: { kind: "end" | "leave"; onConfirm: () => void; busy?: boolean };
  /** The round buttons' size: 48 in the room, 56 on the client's phone. */
  size?: number;
  /** More round buttons, after share and flip, before the way out (phase 2's panel button). */
  children?: ReactNode;
  className?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [picker, setPicker] = useState<"mic" | "camera" | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  // The question has the keyboard on Cancel; Esc takes it back (and goes no further, so it never closes a screen).
  useEffect(() => {
    if (!asking) return;
    cancelRef.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setAsking(false);
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [asking]);

  const style = { "--crm-size": `${size}px` } as CSSProperties;

  if (asking && hangUp) {
    const end = hangUp.kind === "end";
    return (
      <div className={`crm-ctrls crm-ask ${end ? "crm-ask-end" : "crm-ask-leave"} ${className ?? ""}`} style={style} role="group" aria-label={end ? "End the call?" : "Leave the call?"}>
        <span className="crm-ask-q">{end ? "End the call?" : "Leave the call?"}</span>
        <button ref={cancelRef} type="button" className="crm-ask-cancel" onClick={() => setAsking(false)}>
          Cancel
        </button>
        <button
          type="button"
          className={`crm-ask-go ${end ? "crm-red" : "crm-rust"}`}
          disabled={hangUp.busy}
          onClick={() => {
            setAsking(false);
            hangUp.onConfirm();
          }}
        >
          {end ? "End" : "Leave"}
        </button>
      </div>
    );
  }

  const ddFor = (which: "mic" | "camera", choice: DeviceChoice | undefined) =>
    choice && choice.devices.length > 1 ? (
      <>
        <button
          type="button"
          className="crm-dd"
          aria-label={which === "mic" ? "Microphones" : "Cameras"}
          aria-expanded={picker === which}
          onClick={(e) => {
            e.stopPropagation();
            setPicker((p) => (p === which ? null : which));
          }}
        >
          <ChevronDownIcon size={12} />
        </button>
        {picker === which ? (
          <DevicePicker
            devices={choice.devices}
            value={choice.value}
            onPick={choice.onPick}
            onClose={() => setPicker(null)}
            placement="above"
            align="center"
            label={which === "mic" ? "Microphones" : "Cameras"}
          />
        ) : null}
      </>
    ) : null;

  return (
    <div className={`crm-ctrls ${className ?? ""}`} style={style} role="group" aria-label="Call controls">
      <span className="crm-slot">
        <button type="button" className={`crm-rb${micOn ? "" : " crm-off"}`} aria-pressed={micOn} aria-label="Microphone" onClick={onMic}>
          {micOn ? <MicIcon /> : <MicOffIcon />}
        </button>
        {ddFor("mic", micDevices)}
      </span>
      <span className="crm-slot">
        <button type="button" className={`crm-rb${camOn ? "" : " crm-off"}`} aria-pressed={camOn} aria-label="Camera" onClick={onCamera}>
          {camOn ? <CameraIcon /> : <CameraOffIcon />}
        </button>
        {ddFor("camera", cameraDevices)}
      </span>
      {onScreen ? (
        <button type="button" className={`crm-rb${screenOn ? "" : " crm-off"}`} aria-pressed={!!screenOn} aria-label="Share screen" onClick={onScreen}>
          <ShareScreenIcon />
        </button>
      ) : null}
      {onFlip ? (
        <button type="button" className="crm-rb crm-act" aria-label="Flip camera" onClick={onFlip}>
          <FlipIcon />
        </button>
      ) : null}
      {children}
      {hangUp ? (
        hangUp.kind === "end" ? (
          <button type="button" className="crm-end" disabled={hangUp.busy} onClick={() => setAsking(true)}>
            <HangUpIcon size={18} />
            End
          </button>
        ) : (
          <button type="button" className="crm-rb crm-leave" aria-label="Leave" disabled={hangUp.busy} onClick={() => setAsking(true)}>
            <HangUpIcon size={22} />
          </button>
        )
      ) : null}
    </div>
  );
}
