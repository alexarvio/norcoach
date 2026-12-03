// The call's shared parts (3 Dec, Alex: docs/calls-plan.md, phase 1a), for the coach's room (app/admin/redesign/call),
// the client's call (app/client/call) and, later, the coach's phone and the public room. One import:
//   import { useLocalPreview, useCallRoom, CallVideo, CallControls, MicLevel } from "@/app/components/call";
export { useLocalPreview, audioConstraints, videoConstraints, CALL_AUDIO, previewErrorWords } from "./useLocalPreview";
export type { LocalPreview, CallLobby, PreviewStatus, PreviewError, FacingMode } from "./useLocalPreview";
export { useCallRoom } from "./useCallRoom";
export type { CallRoomApi, CallConnection, CallEndReason, CallRemote, CallTrack } from "./useCallRoom";
export { useRoomState } from "./useRoomState";
export { useMediaDevices, deviceName, canPickSpeaker } from "./devices";
export type { DeviceKind, DeviceLists, DeviceIds } from "./devices";
export { CallVideo } from "./CallVideo";
export { CallControls } from "./CallControls";
export type { DeviceChoice } from "./CallControls";
export { DevicePicker } from "./DevicePicker";
export { MicLevel } from "./MicLevel";
export * from "./icons";
export type { CallRole, CallStage, CallRoomState, CallTokenReply, CallRefusal } from "../../lib/callTypes";
