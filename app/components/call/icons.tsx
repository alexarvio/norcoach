// The call's icons (3 Dec, Alex: docs/boards/call-room-before-mockup.html and call-room-in-mockup.html), drawn as the
// boards draw them: one 24 grid, stroke 1.6, round caps and joins, no fills (docs/DESIGN-RULES.md §5). Off is the same
// drawing slashed. One file for the coach's room, the client's call and the controls they share.

import type { ReactNode } from "react";

type P = { size?: number; className?: string };

const Svg = ({ size = 20, className, children }: P & { children: ReactNode }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.6}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
    focusable="false"
  >
    {children}
  </svg>
);

export const MicIcon = (p: P) => (
  <Svg {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </Svg>
);

export const MicOffIcon = (p: P) => (
  <Svg {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 4l16 16" />
  </Svg>
);

export const CameraIcon = (p: P) => (
  <Svg {...p}>
    <path d="M3 7h12v10H3zM15 10.5l6-3.5v10l-6-3.5" />
  </Svg>
);

export const CameraOffIcon = (p: P) => (
  <Svg {...p}>
    <path d="M3 7h12v10H3zM15 10.5l6-3.5v10l-6-3.5M4 4l16 16" />
  </Svg>
);

/** Share screen: a screen with an arrow up out of it. */
export const ShareScreenIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="4.5" width="18" height="12" rx="2" />
    <path d="M8 20h8M12 13.5v-6M9.5 10l2.5-2.5 2.5 2.5" />
  </Svg>
);

/** Hang up: the receiver put down (End, Leave). */
export const HangUpIcon = (p: P) => (
  <Svg {...p}>
    <path d="M3.5 14.5c4.7-4.2 12.3-4.2 17 0l-1.8 2.6-3.6-1.4v-2.4a9.8 9.8 0 0 0-6.2 0v2.4l-3.6 1.4z" />
  </Svg>
);

/** Flip: the phone's other camera (to show a squat on the back camera). */
export const FlipIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4 8h3l1.5-2h7L17 8h3v11H4z" />
    <path d="M9 13.5a3 3 0 0 1 5.2-2M15 12.5a3 3 0 0 1-5.2 2M14.2 10v1.5h-1.5M9.8 16v-1.5h1.5" />
  </Svg>
);

export const SpeakerIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </Svg>
);

/** The small ⌄ on a control that opens its devices. */
export const ChevronDownIcon = (p: P) => (
  <Svg {...p}>
    <path d="M6 9.5l6 6 6-6" />
  </Svg>
);

export const CheckIcon = (p: P) => (
  <Svg {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
);
