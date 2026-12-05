"use server";

import { chatChanged, chatCurrent, chatTyping, timedChatRead } from "./chatBus";
import { once, onceKeyOf, takenKeyOf } from "./once";
import { capWords, clientCap } from "./billing";
import { fetchClientFood, fetchCoachFoodOfClient, foodLinkSpan, noFoodRows, writeFood } from "./food/rows";
import { FOOD_PG } from "./food/mode";
import { CHECKINS_PG } from "./checkins/mode";
import { checkInKey, fetchClientCheckIns, fetchCoachCheckInsOfClient, writeCheckIns } from "./checkins/rows";
import { fetchClientSets, fetchDaySets, isSetsDoorFailure, withClientSetsLocked, type SetRows } from "./sets/rows";
import { SETS_PG } from "./sets/mode";
/** The client's sets fetched first for an action about them (quest 10, app/lib/sets/rows.ts): their whole history. */
const setsOfClient = (clientId: number | null | undefined): Promise<SetRows> => fetchClientSets("action.training", clientId ?? 0);
import { sendChatAs } from "./chatSend";
import { CHAT_PG } from "./chat/mode";
import { createHash } from "crypto";
import { fetchCoachChatOfClient, fetchFoodComments, fetchThread } from "./chat/rows";
import { fetchNoteOwner, notesKeyed } from "./notes/rows";
import { isDialCode, splitTypedPhone } from "./phone";
import { isMeetingTypeId } from "./meetingTypes";
import { isClientCall, takesClient } from "./calendarKinds";
import { newerCallDone, noteFocus, setFocusOnComplete } from "./focus";

import { redirect } from "next/navigation";
import { getData, isStepsMetric, MAX_DAY_STEPS, persist, persistNow, type CoachBusiness, type CoachInvoicing, type CoachNotify, type InvoiceEvery, type InvoiceLine, type MetricAskAt, type PhaseTrack } from "./db";
import { ASK_AT } from "./metricAskAt";
import { syncHealthForClient, type HealthSyncInput, type HealthSyncResult } from "./healthSync";
import { isGymColor, isGymKind } from "./gymColors";
import { listClientGyms } from "./queries";
import { createCoachAccount, onboardingLink, stripeConfigured } from "./stripe";
import { sendPushInBackground } from "./push";
import { openAppIfPhaseLive } from "./appLock";
import { pushCoachMessage, pushCoachNews, pushCoachVideo } from "./coachPush";
import { coachIdOfClient as coachUserIdOf } from "./tenancy";
import { appUrl } from "./passwordReset";
import { lookupOpenFoodFacts, searchOpenFoodFacts } from "./foods/openfoodfacts";
import { revalidatePath } from "next/cache";
import { after as afterResponse } from "next/server";
import {
  canAccessClient,
  coachForClient,
  getSessionUser,
  isOwner,
  findUserByEmail,
  createUser,
  requireClient,
  requireClientAccess,
  requireCoach,
} from "./auth";
import { eraseClient } from "./erase";
import { ADDRESS_KEYS, cleanAddress } from "./address";
import { phaseDays, phaseLastDay } from "./phases";
import { sendInviteEmail } from "./mail";
import { clerkOn, sendClerkInvite } from "./clerk";
import { inviteToken } from "./inviteToken";
import { coachForClientOpen, createPasswordlessUser } from "./auth";
import { parseMessageLink, type MessageLink } from "./messageLinks";
import { headers } from "next/headers";
import {
  clientIdForInvoice,
  clientIdForMeasurementField,
  clientIdForMetricDefinition,
  clientIdForProgramDay,
  clientIdForSkinfold,
  clientIdForTrainingColumn,
  coachOwnsExercise,
  coachOwnsMeeting,
  coachOwnsMetricTemplate,
  coachOwnsMetricTemplateItem,
  meetingIdForNote,
} from "./tenancy";
import {
  listMeetings,
  requestMeeting,
  settleMeetingRequest,
  settleOpenMeetingRequest,
  getClientIdForCardio,
  setCardioDone,
  setCardioSwap,
  setCardioAlternatives,
  addClientGoal,
  listClientGoals,
  updateClientGoal,
  reorderClientGoals,
  setClientGoalStart,
  getClientIdForGoal,
  type GoalTracking,
  addCustomTrainingColumn,
  addExercise,
  addExerciseToDay,
  applyDayChanges,
  programLoggedWeekIndexes,
  type DayChanges,
  addExerciseToRemainingWeeks,
  addInvoice,
  addMeasurementField,
  addMeeting,
  addMeetingSeries,
  setAssignmentVariation,
  setAssignmentDemoHidden,
  setTargetFromNow,
  makeSwapMain,
  setTargetToNow,
  setExerciseVariationVideo,
  addExerciseVariation,
  removeExerciseVariation,
  laterInSeries,
  moveMeetingSeriesFrom,
  updateMeeting,
  completeMeeting,
  getClientIdForMeeting,
  DEFAULT_MEETING_DURATION,
  addMeetingNote,
  addMetricDefinition,
  copyPhaseMetrics,
  deployPhaseNow,
  phaseEmptyReason,
  getPhaseById,
  addMetricTemplateCategory,
  addMetricTemplateItem,
  addPhotoSlot,
  reorderPhotoSlots,
  setPhotoInstructions,
  setPhotoStartDate,
  setPhotoSlotPaused,
  addSkinfoldEntry,
  applyMetricTemplateToClient,
  createClient,
  createProgram,
  deployProgram,
  getClient,
  dismissHomeAction,
  replyToMedia,
  sendFormReview,
  videoReplyTarget,
  setVideoReplyFile,
  chatUsesFile,
  setEngagementParts,
  renameProgram,
  removeProgram,
  removeProgramWeek,
  scheduleProgramDeploy,
  updateProgramTotalWeeks,
  listWeekNumbers,
  listMeasurementFields,
  listMetricDefinitions,
  logCoachActivity,
  dropCoachActivity,
  markAllNotificationsRead,
  markCoachNotesRead,
  markNotificationRead,
  listCoachVideos,
  logSet,
  setExerciseRows,
  setAssignmentUnit,
  OTHER_ITEMS,
  removeAssignment,
  removeClient,
  removeClientGoal,
  removeCustomTrainingColumn,
  removeMeasurementCheckIn,
  removeMeasurementField,
  removeMeeting,
  removeMeetingNote,
  removeMetricDefinition,
  endOpenPhaseBefore,
  setPhaseOpenEnded,
  retireMetricDefinition,
  unretireMetricDefinition,
  metricOnPhase,
  togglePinMetric,
  togglePinMeasurementField,
  removeMetricTemplateCategory,
  removeMetricTemplateItem,
  removePhotoSlot,
  removeSkinfoldEntry,
  getClientProfile,
  saveClientProfile,
  setClientMainGoal,
  patchClientProfile,
  renameClient,
  saveNutritionPlan,
  savePhotoPeriodNote,
  savePhotoUpload,
  removePhotoUpload,
  addClientCardPicture,
  stageClientCardPicture,
  setClientCardPictures,
  discardClientCardPictures,
  clearClientCardCover,
  removeClientCardPicture,
  saveMealPhoto,
  removeMealPhoto,
  requestExerciseVideo,
  setVideoRequestRecurring,
  removeVideoRequest,
  getClientIdForVideoRequest,
  getCoachAvatarPath,
  getCoachDisplayName,
  saveRequestedVideo,
  markVideoSeen,
  markProgramNoteSeen,
  sendVideoReply,
  removeVideoReply,
  markVideoReplySeen,
  saveDemoVideoUpload,
  setAssignmentCustomValue,
  setClientGoalDone,
  setClientPreference,
  setMeasurementFieldVisibleToClient,
  setMetricVisibleToClient,
  setClientUnits,
  setDayLabel,
  copyProgramWeek,
  copyPhaseAt,
  setInvoiceStatus,
  setMeasurementValue,
  setMeetingStatus,
  setMetricEntry,
  setMetricCadence,
  sendChatMessage,
  setChatReaction,
  editChatMessage,
  deleteChatMessage,
  setChatMessageLink,
  setChatMessagePinned,
  addClientEvent,
  fileClientMedia,
  updateClientEvent,
  deleteClientEvent,
  clientOwnsEvent,
  addEventCategory,
  updateEventCategory,
  deleteEventCategory,
  addCalendarEntry,
  saveCoachBusiness,
  saveCoachInvoicing,
  saveCoachNotify,
  saveCoachPreferences,
  createInvoice,
  addInvoiceRepeat,
  deleteInvoiceTemplate,
  listInvoiceTemplates,
  saveInvoiceTemplate,
  setInvoiceRepeatPaused,
  stopInvoiceRepeat,
  setInvoiceStatusFrozen,
  updateInvoiceRepeat,
  planLineIndexOf,
  deleteUnsentInvoice,
  getCoachPayments,
  setCoachPayments,
  getCoachSettings,
  listClientInvoices,
  type NewInvoice,
  updateCalendarEntry,
  getCalendarEntry,
  type CalendarEntryInput,
  describeMessageLink,
  isSessionComplete,
  removeMealComment,
  editMealComment,
  setPhotoCadence,
  setTrainingColumnVisible,
  slugify,
  SUPPLEMENT_ITEMS,
  updateAssignmentFields,
  updateMeasurementField,
  updateMetricDefinition,
  updatePhotoSlot,
  updateTrainingColumn,
  VITAMIN_ITEMS,
  weekStart,
  monthStart,
  phaseCheckInDays,
  setPhaseCheckInDays,
  isRunningLifestylePhase,
  checkInEditable,
  getMetricEntries,
  getClientIdForAssignment,
  setMetricOrder,
  clientSeesAssignment,
  clientSeesPhase,
  clientSeesProgramDay,
  clientSeesTrainingWeek,
  getClientIdForSetLog,
  updateSetLog,
  publishWeek,
  getClientIdForPhotoSlot,
  markExerciseNoteRead,
  setExerciseNoteKind,
  setAssignmentDemoUrl,
  setBuiltinColumnVisible,
  setCardioColumnVisible,
  listPrograms,
  getProgramCurrentWeekIndex,
  addSession,
  removeSession,
  laterSameSlotSessions,
  setNutritionDayTargets,
  setNutritionNote,
  setNutritionWater,
  addSupplementRow,
  applySupplementChanges,
  type SupplementChanges,
  updateSupplementRow,
  removeSupplementRow,
  addMetricsFromLibraryPhased,
  getNutritionPlan,
  addClientPhase,
  updateClientPhase,
  removeClientPhase,
  setNutritionPhaseDraft,
  schedulePhase,
  unschedulePhase,
  getClientIdForPhase,
  PHASE_TRACKS,
  setCalorieLog,
  setCheckInNote,
  setClientExerciseNote,
  addClientGym,
  saveGymLogo,
  removeClientGym,
  restoreClientGym,
  updateClientGym,
  getClientIdForGym,
  pickGymForDay,
  setSessionSkipReason,
  startSession,
  endSession,
  saveProgramWorkoutQuestions,
  saveProgramColumns,
  discardSession,
  reopenSession,
  createFreeSession,
  duplicateSession,
  addFreeExercise,
  addFreeCardio,
  setFreeCardio,
  removeFreeSession,
  getCurrentWeekNumber,
  setExerciseAlternatives,
  setExerciseSwap,
  listExercises,
  setHomeGym,
  markClientEventsSeen,
  setCoachNote,
  setMetricDirection,
  setMetricAskAt,
  setMetricSummary,
  setWarmupSets,
  setClientProgramNote,
  searchFoods,
  addFoodEntry,
  updateFoodEntry,
  removeFoodEntry,
  addCustomFood,
  addFoodMeal,
  removeFoodMeal,
  renameFoodMeal,
  reorderFoodMeals,
  copyFoodMeal,
  copyFoodDay,
  saveDay,
  releaseEmptyRestDay,
  restDayToRelease,
  createBlankSavedDay,
  renameSavedDay,
  addSavedDayCard,
  reorderSavedDayCards,
  renameSavedDayCard,
  removeSavedDayCard,
  addSavedDayFood,
  updateSavedDayFood,
  removeSavedDayFood,
  setSavedDayPicture,
  removeSavedDayPicture,
  setSavedDayCover,
  removeSavedDayCover,
  createSavedMeal,
  deleteSavedDay,
  addSavedDay,
  addSavedMealCard,
  hasFoodMeal,
  getFoodDiary,
  setFoodDayType,
  pushFoodDayToCalorieLog,
  saveMeal,
  updateSavedMealFromSlot,
  deleteSavedMeal,
  renameSavedMeal,
  addSavedMealFood,
  updateSavedMealFood,
  removeSavedMealFood,
  setSavedMealPicture,
  removeSavedMealPicture,
  addSavedMeal,
  rememberOffProducts,
  getOffFoodByCode,
  localDateStr,
  type FoodDiaryView,
  type FoodMeal,
  type FoodOption,
  getClientIdForProgram,
  reorderAssignments,
  reorderSessions,
  copyProgramDay,
  copyProgramDayToLaterWeeks,
  copyProgramDayToNewSession,
  clearProgramDay,
  findProgramById,
  applyDayOrderToLaterWeeks,
  setExerciseVideoUrl,
  saveLibraryVideoUpload,
  getExerciseIdForAssignment,
  saveClientAvatar,
  removeClientAvatar,
  getCoachProfile,
  getCoachProfileView,
  removeCoachPhoto,
  saveCoachPhoto,
  type CoachPhotoKind,
  saveCoachProfile,
  setCoachProfilePublished,
} from "./queries";
import { COACH_PROFILE_LIMITS, COACH_SOCIALS, socialHref, type CoachSocials } from "./coachProfileView";
import { deleteUpload, fitPhoto, keyOf, prepareChatMedia, putUpload, putUploadFromDisk, warmSmallCopies, webVideo } from "./storage";
import fs from "fs";
import { claimUpload, discardUpload, placeUpload, UPLOAD_CAPS, type StagedUpload, type UploadKind } from "./streamUpload";
import { coachBrand, logoAsPng, makeBannerMark, makeLogoMark, removeCoachBanner, removeCoachLogo, saveBrandColour, saveCoachBanner, saveCoachLogo } from "./brandMark";
import { addCoachCardPicture, cardJpeg, removeCoachCardPicture } from "./coachCards";
import { brandColour, normalHex } from "./brandColour";
import { setPhaseObjectives, savePhaseCover, setPhaseCoverPath, editClientChatMessage, deleteClientChatMessage, setPhaseClientNote, chatThreadViews, type ChatThreadView } from "./queries";
import { isStockCover } from "./phaseCovers";
import { FEATURES } from "./features";
import {
  clearPhotoOpenSheet,
  closedPhotoSheet,
  freezePhotoSheetAngles,
  getPhotoCadence,
  getPhotoOpenPeriod,
  getPhotoInstructions,
  getPhotoStartDate,
  listActivePhotoSlots,
  listPhotoSlots,
  listPhotoUploads,
  photoSheetFor,
  photoSheetForClient,
  photoSheetSlots,
  resetPhotoOpenSheet,
} from "./queries";
import { dayMonth } from "./dayMonth";
import { isTimezone, SERVER_TZ, tzShort, zonedToUtc } from "./timezones";
import { askedWeightUnit, removeWeightGoal, saveWeightGoal, type WeightGoalFields, type WeightGoalRefusal } from "./queries";
import { goalWeightText } from "./weightGoal";
import { inZone } from "./viewZone";
import { clientPlanId, clientPlanSeries, listCoachPlans, setClientPlanPrice } from "./coachPlans";
import { canPayOnline } from "./payments";
import { addInvoiceEvent, invoiceStateOf, OWED_STATES, remindedToday } from "./invoiceEvents";
import { sendInvoiceMailNow, type InvoiceMailAnswer } from "./invoiceEmails";
import { checkoutForInvoice, expireOpenCheckouts } from "./invoiceCheckouts";
import { forgetAutopay, refundInvoice, type RefundAnswer } from "./invoiceCharges";
import { clientBillingEmail } from "./invoiceBilling";
import type { InvoicePays } from "./db";
import { dropUnreadBookings } from "./callNotes";

// OWNERSHIP RULE for every coach action below: a coach may only touch their
// own clients (and their own library). Each action works out the client from
// the row it acts on and passes it to coachForClient, which gives back the
// coach or null; on null the action quietly does nothing. See tenancy.ts.

export async function addExerciseAction(formData: FormData) {
  const programDayId = Number(formData.get("programDayId"));
  const exerciseId = Number(formData.get("exerciseId"));
  const coach = await coachForClient(clientIdForProgramDay(programDayId));
  if (!coach || !coachOwnsExercise(coach.id, exerciseId)) return;
  const sets = Number(formData.get("sets")) || 3;
  const reps = String(formData.get("reps") || "8-10");
  const targetWeightRaw = formData.get("targetWeight");
  const targetWeight = targetWeightRaw ? Number(targetWeightRaw) : null;
  const rpeRaw = formData.get("rpe");
  const rpe = rpeRaw ? Number(rpeRaw) : null;
  const tempoRaw = String(formData.get("tempo") || "").trim();
  const tempo = tempoRaw || null;
  const notesRaw = String(formData.get("notes") || "").trim();
  const notes = notesRaw || null;

  addExerciseToDay(programDayId, exerciseId, sets, reps, targetWeight, rpe, tempo, notes);
  // "Also add to the remaining weeks": same prescription, same weekday,
  // every later week of this programme. Opt-in per add, never remembered.
  if (formData.get("applyToRemainingWeeks") === "1") {
    addExerciseToRemainingWeeks(programDayId, exerciseId, sets, reps, targetWeight, rpe, tempo, notes);
  }
  if (clientSeesProgramDay(programDayId)) trainingChange(clientIdForProgramDay(programDayId), programDayId, `Added ${exerciseWords(exerciseId)} to ${dayWords(programDayId)}${formData.get("applyToRemainingWeeks") === "1" ? " and the weeks after" : ""}`);
  revalidatePath("/client");
  revalidatePath("/admin");
}

export async function removeExerciseAction(formData: FormData) {
  const assignmentId = Number(formData.get("assignmentId"));
  const clientId = getClientIdForAssignment(assignmentId);
  if (!(await coachForClient(clientId))) return;
  const seen = clientSeesAssignment(assignmentId);
  const was = assignmentWords(assignmentId);
  await withClientSetsLocked("action.training", clientId ?? 0, (sr) => removeAssignment(sr, assignmentId));
  if (seen) trainingChange(clientId, was.dayId, `Removed ${was.name} from ${was.dayId != null ? dayWords(was.dayId) : "a session"}`);
  revalidatePath("/client");
  revalidatePath("/admin");
}

// One shared action for every editable target field on an already-added
// assignment (sets/reps/targetWeight/rpe/tempo/notes) — each field's input
// submits itself on blur with only its own name present, so this only ever
// touches the one field that changed.
export async function updateAssignmentAction(formData: FormData) {
  const assignmentId = Number(formData.get("assignmentId"));
  if (!(await coachForClient(getClientIdForAssignment(assignmentId)))) return;
  const fields: Parameters<typeof updateAssignmentFields>[2] = {};
  if (formData.has("sets")) fields.sets = Math.max(1, Number(formData.get("sets")) || 1);
  if (formData.has("reps")) fields.reps = String(formData.get("reps") || "");
  if (formData.has("targetWeight")) {
    const raw = String(formData.get("targetWeight") || "").trim();
    fields.target_weight_kg = raw ? Number(raw) : null;
  }
  if (formData.has("rpe")) {
    const raw = String(formData.get("rpe") || "").trim();
    fields.rpe_target = raw ? Number(raw) : null;
  }
  if (formData.has("tempo")) fields.tempo = String(formData.get("tempo") || "").trim() || null;
  if (formData.has("notes")) fields.notes = String(formData.get("notes") || "").trim() || null;
  updateAssignmentFields(await setsOfClient(getClientIdForAssignment(assignmentId)), assignmentId, fields);
  if (formData.has("noteKind")) {
    const raw = String(formData.get("noteKind") || "");
    const kind = raw === "form" || raw === "load" || raw === "tempo" ? raw : null;
    setExerciseNoteKind(assignmentId, kind);
  }
  if (clientSeesAssignment(assignmentId)) {
    const was = assignmentWords(assignmentId);
    const bits = [
      fields.sets != null ? `${fields.sets} sets` : null,
      fields.reps != null ? `${fields.reps} reps` : null,
      "target_weight_kg" in fields ? (fields.target_weight_kg != null ? `${fields.target_weight_kg} kg` : "no weight") : null,
      "rpe_target" in fields ? (fields.rpe_target != null ? `RPE ${fields.rpe_target}` : "no RPE") : null,
      "tempo" in fields ? (fields.tempo ? `tempo ${fields.tempo}` : "no tempo") : null,
      "notes" in fields ? (fields.notes ? "a note" : "no note") : null,
    ].filter(Boolean);
    trainingChange(getClientIdForAssignment(assignmentId), was.dayId, `Changed ${was.name}${bits.length ? ` to ${bits.join(", ")}` : ""} in ${was.dayId != null ? dayWords(was.dayId) : "a session"}`);
  }
  revalidatePath("/client");
  revalidatePath("/admin");
}

// Returns the new exercise so the picker can select it for the row it was
// added from, without waiting for the refreshed library to come back.
export async function addExerciseToLibraryAction(formData: FormData): Promise<{ id: number; name: string } | null> {
  const coach = await requireCoach();
  const name = String(formData.get("name") || "").trim();
  const muscleGroup = String(formData.get("muscleGroup") || "other");
  const videoUrl = String(formData.get("videoUrl") || "").trim() || null;
  if (!name) return null;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the exercise the first made.
  return once(`addExerciseToLibraryAction:${coach.id}`, onceKeyOf(formData), () => {
    const exercise = addExercise(coach.id, name, muscleGroup, videoUrl);
    revalidatePath("/admin");
    return { id: exercise.id, name: exercise.name };
  });
}

export async function updateTrainingColumnAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(clientIdForTrainingColumn(id)))) return;
  const label = String(formData.get("label") || "").trim();
  if (!label) return;
  updateTrainingColumn(id, label);
  revalidatePath("/admin");
}

export async function setTrainingColumnVisibleAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(clientIdForTrainingColumn(id)))) return;
  const visible = formData.get("visible") === "true";
  setTrainingColumnVisible(id, visible);
  revalidatePath("/admin");
}

export async function addTrainingColumnAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const label = String(formData.get("label") || "").trim();
  if (!label) return;
  addCustomTrainingColumn(clientId, label);
  revalidatePath("/admin");
}

export async function removeCustomTrainingColumnAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(clientIdForTrainingColumn(id)))) return;
  removeCustomTrainingColumn(id);
  revalidatePath("/admin");
}

export async function setAssignmentCustomValueAction(formData: FormData) {
  const assignmentId = Number(formData.get("assignmentId"));
  const columnId = Number(formData.get("columnId"));
  const owner = getClientIdForAssignment(assignmentId);
  if (owner !== clientIdForTrainingColumn(columnId) || !(await coachForClient(owner))) return;
  const value = String(formData.get("value") || "");
  setAssignmentCustomValue(assignmentId, columnId, value);
  revalidatePath("/admin");
  revalidatePath("/client");
}

// "Copy week N here" in the builder toolbar — duplicates the previous
// week's plan onto the one being edited so a coach progressing a block
// isn't retyping every session.
export async function copyProgramWeekAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const fromWeek = Number(formData.get("fromWeek"));
  const toWeek = Number(formData.get("toWeek"));
  if (!clientId || !fromWeek || !toWeek) return;
  // Taken once (6 Nov, one-time key): the copy replaces the week, so a second arrival only did the work again. The
  // sessions already logged on are read and kept in one go (withClientSetsLocked).
  return once(`copyProgramWeekAction:${clientId}`, onceKeyOf(formData), () =>
    withClientSetsLocked("action.training", clientId, (sr) => {
      copyProgramWeek(sr, clientId, fromWeek, toWeek);
      revalidatePath("/client");
      revalidatePath("/admin");
    })
  );
}

export async function setLabelAction(formData: FormData) {
  const programDayId = Number(formData.get("programDayId"));
  if (!(await coachForClient(clientIdForProgramDay(programDayId)))) return;
  const label = String(formData.get("label") || "");
  setDayLabel(programDayId, label);
  if (clientSeesProgramDay(programDayId)) trainingChange(clientIdForProgramDay(programDayId), programDayId, `Renamed a session to ${dayWords(programDayId)}`);
  revalidatePath("/client");
  revalidatePath("/admin");
}

// Starts a new program: just a single blank week to begin building right
// away — no name/length upfront. Both get set later, in place, on the
// draft card itself (ProgramNameForm, ProgramWeeksForm) once the coach
// actually knows what they're building. The new program's week lives after
// every week_number the client already has (append-only, same as the old
// week-at-a-time model), but always displays as "Week 1" — see
// programWeekLabel.
export async function createProgramAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const weekLinkBase = String(formData.get("weekLinkBase") || "/admin");
  const existingWeeks = listWeekNumbers(clientId);
  const startWeek = (existingWeeks.length > 0 ? Math.max(...existingWeeks) : 0) + 1;
  createProgram(clientId, "", 1, startWeek);
  revalidatePath("/admin");
  redirect(weekLinkBase || "/admin");
}

/**
 * Appends one week to a programme. Either blank, or a clone of a week that
 * already has a split — the popover offers the last BUILT week rather than
 * the trailing one, so "copy" isn't a no-op right after adding an empty week.
 */
export async function addProgramWeekAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const programId = Number(formData.get("programId"));
  const copyFrom = formData.get("copyFrom") ? Number(formData.get("copyFrom")) : null;

  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it adds no second week. The programme is read
  // inside, so the week counted is the one before the first arrival.
  // The sets read and the week added in one go (withClientSetsLocked: a copy skips sessions already logged on).
  return once(`addProgramWeekAction:${clientId}`, onceKeyOf(formData), () => withClientSetsLocked("action.training", clientId, (sr) => {
    const program = listPrograms(clientId).find((p) => p.id === programId);
    if (!program) return;

    const newTotal = program.total_weeks + 1;
    // "Blank week" means blank: the copy-from-week-1 seeding is only for
    // lengthening from the Plan tab. The copy option overwrites anyway.
    updateProgramTotalWeeks(sr, programId, newTotal, false);

    const newWeekNumber = program.start_week + newTotal - 1;
    if (copyFrom) copyProgramWeek(sr, clientId, copyFrom, newWeekNumber);
    // A week added to a programme the client already has must go out with
    // it: new days are created as drafts, and the client's Training tab shows
    // published days only, so without this the new week arrived empty.
    if (program.status === "deployed") publishWeek(clientId, newWeekNumber);

    if (clientSeesTrainingWeek(clientId, newWeekNumber)) noteChange(clientId, `Added a week to your programme: Week ${newWeekNumber}${copyFrom ? `, a copy of week ${copyFrom}` : ""}`, { tab: "training", label: "See your training", key: "training-week", ref: program.id, detail: `Week ${newWeekNumber}${copyFrom ? `, a copy of week ${copyFrom}` : ""}` });
    revalidatePath("/admin");
    revalidatePath("/client");
  }));
}

// NOTE: there is no updateProgramWeeksAction any more. A programme's length
// used to be a number a coach typed beside its name, which could disagree with
// the weeks actually on the rail; "+ Add week" (addProgramWeekAction above) is
// now the only way to make a programme longer.

export async function renameProgramAction(formData: FormData) {
  const programId = Number(formData.get("programId"));
  if (!(await coachForClient(getClientIdForProgram(programId)))) return;
  const name = String(formData.get("name") || "");
  renameProgram(await setsOfClient(getClientIdForProgram(programId)), programId, name);
  revalidatePath("/admin");
}

export async function deployProgramAction(formData: FormData) {
  const programId = Number(formData.get("programId"));
  if (!(await coachForClient(getClientIdForProgram(programId)))) return;
  // The name is what the client sees as their phase, so an unnamed
  // programme can't go out. The button is disabled too; this is the backstop.
  if (!programHasName(programId)) return;
  deployProgram(await setsOfClient(getClientIdForProgram(programId)), programId);
  // A client still locked opens with their first phase live (19 Nov, Alex: "first phase"; app/lib/appLock.ts).
  await openAppIfPhaseLive(getClientIdForProgram(programId));
  revalidatePath("/client");
  revalidatePath("/admin");
}

// Combines the coach's separate date + time inputs (local to the coach's
// own clock — there's no per-client timezone concept in this app) into an
// ISO instant, comparable against `new Date().toISOString()` in
// applyDueProgramDeployments. Silently no-ops on a missing/invalid date or
// time rather than scheduling for "right now".
export async function scheduleProgramDeployAction(formData: FormData) {
  const programId = Number(formData.get("programId"));
  if (!(await coachForClient(getClientIdForProgram(programId)))) return;
  const date = String(formData.get("date") || "");
  const time = String(formData.get("time") || "");
  if (!programHasName(programId)) return;
  if (date && time) {
    const when = new Date(`${date}T${time}:00`);
    if (!Number.isNaN(when.getTime())) {
      scheduleProgramDeploy(await setsOfClient(getClientIdForProgram(programId)), programId, when.toISOString());
      // A schedule already due opens a client still locked (19 Nov, review; app/lib/appLock.ts).
      await openAppIfPhaseLive(getClientIdForProgram(programId));
    }
  }
  revalidatePath("/admin");
}

function programHasName(programId: number): boolean {
  return !!findProgramById(programId)?.name?.trim();
}

export async function cancelProgramScheduleAction(formData: FormData) {
  const programId = Number(formData.get("programId"));
  if (!(await coachForClient(getClientIdForProgram(programId)))) return;
  scheduleProgramDeploy(await setsOfClient(getClientIdForProgram(programId)), programId, null);
  revalidatePath("/admin");
}

// Only ever offered in the UI for a draft program — deploying moves it out
// of reach of this action entirely, so there's no risk of pulling a program
// out from under a client who's already seen it.
export async function removeProgramAction(formData: FormData) {
  const programId = Number(formData.get("programId"));
  if (!(await coachForClient(getClientIdForProgram(programId)))) return;
  const weekLinkBase = String(formData.get("weekLinkBase") || "/admin");
  // Its sessions' history kept from the sets as they are (withClientSetsLocked: with SETS_STORE=pg read under the client's
  // lock, so a set logged meanwhile is kept with the rest).
  await withClientSetsLocked("action.training", getClientIdForProgram(programId) ?? 0, (sr) => removeProgram(sr, programId));
  revalidatePath("/admin");
  redirect(weekLinkBase || "/admin");
}

// The client's own note on an exercise (machine settings, cues). The
// assignment says which exercise and whose; the note is stored per exercise.
export async function saveExerciseNoteAction(formData: FormData) {
  const assignmentId = Number(formData.get("assignmentId"));
  const owner = getClientIdForAssignment(assignmentId);
  // "My notes" are the client's own and private: only the client writes them,
  // not a coach previewing their app.
  if ((await getSessionUser())?.role !== "client") return;
  if (owner == null || !(await canAccessClient(owner))) return;
  const exerciseId = getExerciseIdForAssignment(assignmentId);
  if (exerciseId == null) return;
  // Notes are per gym; a gym that is not this client's counts as none.
  const gymId = Number(formData.get("gymId")) || null;
  setClientExerciseNote(owner, exerciseId, String(formData.get("text") ?? ""), gymId != null && getClientIdForGym(gymId) === owner ? gymId : null);
  revalidatePath("/client");
}

// The client's note about the whole programme; the programme says whose.
export async function saveProgramNoteAction(formData: FormData) {
  const programId = Number(formData.get("programId"));
  const owner = getClientIdForProgram(programId);
  if (owner == null || !(await canAccessClient(owner))) return;
  setClientProgramNote(owner, programId, String(formData.get("text") ?? ""));
  revalidatePath("/client");
  revalidatePath("/admin");
}

// Kg or lbs for one exercise's logged sets, from the workout's finish list (21 Oct, Alex). The same ownership rule as
// logging a set: the assignment says whose, the session whether the caller may.
export async function setExerciseUnitAction(assignmentId: number, unit: "kg" | "lb") {
  const owner = getClientIdForAssignment(Number(assignmentId));
  if (owner == null || !(await canAccessClient(owner))) return;
  if (unit !== "kg" && unit !== "lb") return;
  await setAssignmentUnit(Number(assignmentId), unit);
  revalidatePath("/client");
  revalidatePath("/admin");
}

export async function logSetAction(formData: FormData) {
  const assignmentId = Number(formData.get("assignmentId"));

  // The assignment decides whose data this is; the session decides whether
  // the caller may write it. A client posting someone else's assignment id
  // gets a silent no-op.
  const owner = getClientIdForAssignment(assignmentId);
  if (owner == null || !(await canAccessClient(owner))) return;

  const setNumber = Number(formData.get("setNumber"));
  // Decimal comma from European keypads is accepted alongside the dot.
  const num = (key: string) => {
    const raw = String(formData.get(key) ?? "").replace(",", ".");
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const weight = num("weight");
  const reps = num("reps");
  const rpe = num("rpe");
  // The gym the session is at; one that is not this client's counts as none.
  const gymId = Number(formData.get("gymId")) || null;

  // Kg or lbs, as the switch stood: the exercise opens in it next time.
  const unitRaw = formData.get("unit");
  const unit = unitRaw === "lb" || unitRaw === "kg" ? unitRaw : null;

  await logSet(assignmentId, setNumber, weight, reps, rpe, gymId != null && getClientIdForGym(gymId) === owner ? gymId : null, unit);
  revalidatePath("/client");
  revalidatePath("/admin");
}

// Corrects a set the client already logged. Same ownership rule as logging:
// the set's assignment decides whose data it is, the session decides whether
// the caller may write it.
export async function updateSetAction(formData: FormData) {
  const setLogId = Number(formData.get("setLogId"));
  const owner = await getClientIdForSetLog(setLogId);
  if (owner == null || !(await canAccessClient(owner))) return;

  const num = (key: string) => {
    const raw = String(formData.get(key) ?? "").replace(",", ".");
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  await updateSetLog(setLogId, num("weight"), num("reps"), num("rpe"));
  revalidatePath("/client");
  revalidatePath("/admin");
}

// ---- New client: the member record and their login, made together --------
// The New client dialog's two steps post here once, on its last button.
// Nothing is written before that, so Cancel leaves no trace.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENDERS = new Set(["Male", "Female", "Other"]);

export type NewClientPayload = {
  firstName: string;
  lastName: string;
  birthdate: string;
  gender: string;
  heightCm: string;
  startingWeightKg: string;
  email: string;
  phoneCode: string;
  phone: string;
  /** The street and number; the rest of the address in parts (23 Oct), absent from the old admin's dialog. */
  address: string;
  postcode?: string;
  city?: string;
  region?: string;
  countryCode?: string;
  country?: string;
  password: string;
  invite: boolean;
};

/** Whether an address already signs someone in: checked as the coach leaves the field, not at save. */
export async function checkLoginEmailAction(email: string): Promise<{ taken: boolean }> {
  await requireCoach();
  const e = String(email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(e)) return { taken: false };
  return { taken: !!findUserByEmail(e) };
}

/** New client opening at the plan's cap (5 Dec, Alex): its words, so the pop-up says it and offers Upgrade in place of
 *  Create; null below the cap or with none. */
export async function clientCapAction(): Promise<{ words: string; full: boolean } | null> {
  const coach = await requireCoach();
  const cap = clientCap(coach.id);
  if (cap?.full) return { words: capWords(cap), full: true };
  // Close to it (5 Dec, Alex): how many of how many, grey, Create as it was.
  if (cap?.near) return { words: `${cap.clients} of ${cap.limit} clients on your ${cap.plan} plan`, full: false };
  return null;
}

export async function createClientWithLoginAction(
  p: NewClientPayload,
  onceKey?: string
): Promise<{ ok: true; clientId: number; invited: boolean; inviteFailed: boolean } | { ok: false; error: string }> {
  const coach = await requireCoach();
  const s = (v: unknown) => String(v ?? "").trim();
  const num = (v: unknown) => {
    const n = Number(s(v).replace(",", "."));
    return s(v) && Number.isFinite(n) && n > 0 ? n : null;
  };
  const first = s(p?.firstName);
  const last = s(p?.lastName);
  const email = s(p?.email).toLowerCase();
  const password = String(p?.password ?? "");
  // A first name is enough (25 Nov, Alex: "it's not necessary to put a last name, just the name"), and so is no email:
  // the client is made for the coach to build their plan, nothing sent and no login made; they come in later by the
  // coach's code, Accept putting them onto this client (acceptJoinRequestAction's linkTo, or by itself when the email on
  // their card is the one they asked with).
  if (!first) return { ok: false, error: "A first name is needed." };
  if (email && !EMAIL_RE.test(email)) return { ok: false, error: "That email doesn't look right." };
  // With Clerk there is no password: the client gets an invite link instead.
  if (!clerkOn() && password && password.length < 8) return { ok: false, error: "The password needs at least 8 characters." };
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the client the first made, never a
  // second client (without an email nothing else would stop one) or "That email already has an account".
  return once(`createClientWithLoginAction:${coach.id}`, onceKeyOf(onceKey), async (): Promise<{ ok: true; clientId: number; invited: boolean; inviteFailed: boolean } | { ok: false; error: string }> => {
    if (email && findUserByEmail(email)) return { ok: false, error: "That email already has an account." };
    // The plan's cap (5 Dec, Alex: "there should be a cap of course depending on plan").
    const cap = clientCap(coach.id);
    if (cap?.full) return { ok: false, error: capWords(cap) };

    // The record, then the login. If the login cannot be made, the record goes
    // too: a client with no way in, that the coach did not ask for, is worse
    // than trying again.
    const client = createClient(`${first} ${last}`.trim(), coach.id);
    try {
      if (clerkOn()) {
        if (email) createPasswordlessUser(email, "client", client.id);
      } else if (password) createUser(email, password, "client", client.id, true);
    } catch (error) {
      await removeClient(client.id);
      return { ok: false, error: error instanceof Error ? error.message : "The login could not be made." };
    }
    const birthdate = s(p.birthdate);
    const phoneCode = s(p.phoneCode);
    patchClientProfile(client.id, {
      birthdate: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(birthdate) ? birthdate : null,
      gender: GENDERS.has(s(p.gender)) ? s(p.gender) : null,
      height_cm: num(p.heightCm),
      starting_weight_kg: num(p.startingWeightKg),
      email: email || null,
      // No login to date them (a first name alone, 25 Nov): their start is today, so Business counts them as joining now.
      ...(clerkOn() && !email ? { coaching_start_date: new Date().toISOString().slice(0, 10) } : {}),
      // The dial code and the national number are kept apart, and joined only
      // for show, so a country is never guessed back out of a typed string.
      phone_code: /^\+[0-9]{1,4}$/.test(phoneCode) ? phoneCode : null,
      phone: s(p.phone) || null,
      // The address in its parts (23 Oct, for invoicing), clipped as Business details are.
      ...cleanAddress({ address: p.address, postcode: p.postcode, city: p.city, region: p.region, country_code: p.countryCode, country: p.country }),
    });
    revalidatePath("/admin");

    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
    const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
    // With Clerk the invite always goes: it is the only way in. Clerk sends it,
    // and the link lands on /invite, which greets them by name.
    if (clerkOn()) {
      if (!email) return { ok: true, clientId: client.id, invited: false, inviteFailed: false };
      const invited = await sendClerkInvite(email, `${proto}://${host}/invite?c=${inviteToken(client.id)}`);
      return { ok: true, clientId: client.id, invited, inviteFailed: !invited };
    }
    if (!p.invite || !password) return { ok: true, clientId: client.id, invited: false, inviteFailed: false };
    const invited = await sendInviteEmail({
      to: email,
      firstName: first,
      coachName: getCoachProfile(coach.id)?.display_name || "Your coach",
      coachEmail: coach.email,
      password,
      signInUrl: `${proto}://${host}/login`,
    });
    return { ok: true, clientId: client.id, invited, inviteFailed: !invited };
  });
}

export async function addInvoiceAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const description = String(formData.get("description") || "").trim();
  const amount = Number(formData.get("amount")) || 0;
  const status = String(formData.get("status") || "unpaid") as
    | "unpaid"
    | "sent"
    | "paid"
    | "due";
  if (!description) return;
  addInvoice(clientId, description, amount, status);
  logCoachActivity(clientId, `Sent a new invoice: "${description}"`, { kind: "general", push: true, actionTab: "invoices", actionLabel: "See your invoices", actionRef: listClientInvoices(clientId).sort((a, b) => b.id - a.id)[0]?.id });
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function setInvoiceStatusAction(formData: FormData) {
  const invoiceId = Number(formData.get("invoiceId"));
  if (!(await coachForClient(clientIdForInvoice(invoiceId)))) return;
  const status = String(formData.get("status")) as "unpaid" | "sent" | "paid" | "due";
  setInvoiceStatus(invoiceId, status);
  revalidatePath("/admin");
}

// Logs every field present on the form for one check-in date at once — the
// client's check-in form submits all of the coach's current columns in a
// single action, same pattern as logMetricPeriodAction for the Trackers.
export async function saveMeasurementCheckInAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const date = String(formData.get("date") || "");
  if (!date) return;
  if (await checkInLocked(date, "daily")) return;

  const fields = listMeasurementFields(clientId);
  const loggedAt = new Date().toISOString();
  fields.forEach((field) => {
    const raw = formData.get(`field_${field.id}`);
    if (raw === null) return;
    // One sent empty is a reading the client cleared (23 Oct): it goes, as a tracker's does, or a cleared Weight came back.
    if (raw === "") {
      if (getData().measurement_values.some((v) => v.field_id === field.id && v.date === date && v.value != null)) setMeasurementValue(field.id, date, null, loggedAt);
      return;
    }
    // Phones on European locales type the decimal comma.
    const value = Number(String(raw).replace(",", "."));
    setMeasurementValue(field.id, date, Number.isFinite(value) ? value : null, loggedAt);
  });
  // The note through the check-ins' door (quest 9). With CHECKINS_STORE=pg the values above are saved first (the store's
  // save waited for), then the note commits, so a crash between loses the note alone, never the values.
  if (formData.has("note")) {
    const p = checkInKey(date);
    const text = checkInKey(String(formData.get("note") ?? "").slice(0, 500));
    if (CHECKINS_PG) await persistNow();
    await writeCheckIns("w.note.measure", clientId, () => ({ defIds: [], span: { periods: [] }, notes: [{ kind: "measurements", period: p }] }), (box) => setCheckInNote(box, clientId, "measurements", p, text));
  }

  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function removeMeasurementCheckInAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const date = String(formData.get("date") || "");
  removeMeasurementCheckIn(clientId, date);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function addMeasurementFieldAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const name = String(formData.get("name") || "").trim();
  const unit = String(formData.get("unit") || "").trim();
  if (!name) return;
  addMeasurementField(clientId, name, unit);
  checkInChange(clientId, `Added ${name}`);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function updateMeasurementFieldAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(clientIdForMeasurementField(id)))) return;
  const name = String(formData.get("name") || "").trim();
  const unit = String(formData.get("unit") || "").trim();
  if (!name) return;
  const was = getData().measurement_fields.find((f) => f.id === id);
  updateMeasurementField(id, name, unit);
  checkInChange(clientIdForMeasurementField(id), was && was.name !== name ? `${was.name} is now ${name}` : `${name} now in ${unit || "no unit"}`);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function removeMeasurementFieldAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(clientIdForMeasurementField(id)))) return;
  const owner = clientIdForMeasurementField(id);
  const was = getData().measurement_fields.find((f) => f.id === id)?.name ?? "a measurement";
  removeMeasurementField(id);
  checkInChange(owner, `Removed ${was}`);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function addSkinfoldEntryAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const date = String(formData.get("date") || "");
  const site = String(formData.get("site") || "");
  if (!date || !site) return;
  const readingRaw = formData.get("readingMm");
  addSkinfoldEntry(clientId, date, site, readingRaw ? Number(readingRaw) : null);
  revalidatePath("/admin");
}

export async function removeSkinfoldEntryAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(clientIdForSkinfold(id)))) return;
  removeSkinfoldEntry(id);
  revalidatePath("/admin");
}

/**
 * Commits every ticked library item in one go. The picks arrive as a single
 * JSON field rather than a checkbox per item, because the dropdown is a
 * client component holding its own selection and one submit is one write.
 */
export async function addMetricsFromLibraryAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  let picks: { name: string; unit: string; group: string; cadence: "daily" | "weekly" | "monthly" }[] = [];
  try {
    picks = JSON.parse(String(formData.get("picks") || "[]"));
  } catch {
    return;
  }
  if (!Array.isArray(picks) || picks.length === 0) return;
  const rawPhase = String(formData.get("phaseId") ?? "");
  addMetricsFromLibraryPhased(clientId, picks, /^\d+$/.test(rawPhase) ? Number(rawPhase) : null);
  checkInChange(clientId, `Added ${picks.map((p) => p.name).join(", ")}${phaseWords(/^\d+$/.test(rawPhase) ? Number(rawPhase) : null)}`);
  revalidatePath("/admin");
  revalidatePath("/client");
}

/**
 * The tracked-metrics draft, applied in one go (MetricsPending): removals,
 * daily / weekly switches, then what was added. True when it landed.
 */
// What sums a metric up on the coach's check-ins table, change or average
// (21 Oct): the coach's view only, so the client hears nothing of it.
export async function setMetricSummaryAction(id: number, summary: "change" | "average"): Promise<boolean> {
  if (!Number.isInteger(id) || (summary !== "change" && summary !== "average")) return false;
  if (!(await coachForClient(clientIdForMetricDefinition(id)))) return false;
  setMetricSummary(id, summary);
  revalidatePath("/admin");
  return true;
}

export async function applyMetricChangesAction(input: {
  clientId: number;
  phaseId: number | null;
  adds: { name: string; unit: string; group: string; cadence: "daily" | "weekly" | "monthly"; source: "library" | "custom"; askAt?: MetricAskAt }[];
  removes: number[];
  /** Taken off with what was logged kept (25 Oct, Alex). */
  retires?: number[];
  cadence: { id: number; value: "daily" | "weekly" | "monthly" }[];
  /** When in the day each changed metric is asked for. */
  askAt?: { id: number; value: MetricAskAt }[];
  /** The metrics on screen in the order the coach dragged them into, when they did. */
  order?: number[] | null;
}): Promise<boolean> {
  const clientId = Number(input?.clientId);
  if (!clientId || !(await coachForClient(clientId))) return false;
  const phaseId = input.phaseId == null ? null : Number(input.phaseId);
  // Only this client's metrics: the ids come from the page.
  const mine = (id: number) => Number.isInteger(id) && clientIdForMetricDefinition(id) === clientId;
  // The changes in words for the client's note, names read before the rows go.
  const metricName = (id: number) => getData().metric_definitions.find((m) => m.id === id)?.name ?? "a metric";
  const said: string[] = [];
  const retires = (Array.isArray(input.retires) ? input.retires : []).filter(mine);
  const removedNames = [...(Array.isArray(input.removes) ? input.removes : []).filter(mine), ...retires].map(metricName);
  for (const id of Array.isArray(input.removes) ? input.removes : []) if (mine(id)) await removeMetricDefinition(id);
  for (const id of retires) retireMetricDefinition(id);
  for (const c of Array.isArray(input.cadence) ? input.cadence : []) {
    if (mine(c.id) && (c.value === "daily" || c.value === "weekly" || c.value === "monthly")) {
      setMetricCadence(c.id, c.value);
      said.push(`${metricName(c.id)} now ${c.value}`);
    }
  }
  const askAtOk = (v: unknown): v is MetricAskAt => ASK_AT.some((a) => a.id === v);
  for (const a of Array.isArray(input.askAt) ? input.askAt : []) {
    if (mine(a.id) && askAtOk(a.value)) {
      setMetricAskAt(a.id, a.value);
      said.push(`${metricName(a.id)} asked ${a.value === "morning" ? "in the morning" : a.value === "evening" ? "in the evening" : "any time"}`);
    }
  }
  if (Array.isArray(input.order) && input.order.length && input.order.every(mine)) setMetricOrder(clientId, input.order);
  const adds = (Array.isArray(input.adds) ? input.adds : [])
    .map((a) => ({ name: String(a.name ?? "").trim().slice(0, 60), unit: String(a.unit ?? "").trim().slice(0, 20), group: String(a.group ?? "other"), cadence: a.cadence === "weekly" ? ("weekly" as const) : a.cadence === "monthly" ? ("monthly" as const) : ("daily" as const), source: a.source }))
    .filter((a) => a.name)
    // Already on this phase's list: not added twice, as when a save is retried (21 Oct). Only its own list (metricOnPhase):
    // the standing set held a draft's adds back as twins (1 Nov, Alex).
    .filter((a) => !getData().metric_definitions.some((m) => m.client_id === clientId && !m.retired_at && metricOnPhase(m, phaseId) && m.name.trim().toLowerCase() === a.name.toLowerCase()))
    // One taken off with its data kept comes back, its history with it (25 Oct, Alex), instead of a new one.
    .filter((a) => {
      const id = unretireMetricDefinition(clientId, a.name, phaseId);
      if (id != null) {
        setMetricCadence(id, a.cadence);
        said.push(`Added ${a.name} back`);
      }
      return id == null;
    });
  // A monthly metric added or moved in, and no monthly check-in yet: it opens on the 1st.
  const toMonthly = adds.some((a) => a.cadence === "monthly") || (Array.isArray(input.cadence) ? input.cadence : []).some((c) => mine(c.id) && c.value === "monthly");
  if (toMonthly && phaseCheckInDays(clientId, phaseId).monthly == null) setPhaseCheckInDays(clientId, phaseId, { monthly: 1 });
  const library = adds.filter((a) => a.source === "library");
  if (library.length) addMetricsFromLibraryPhased(clientId, library.map(({ name, unit, group, cadence }) => ({ name, unit, group, cadence })), phaseId);
  for (const a of adds.filter((x) => x.source !== "library")) addMetricDefinition(clientId, a.group, a.name, a.unit, a.cadence, phaseId);
  // A time set on a new metric: on the one just made under that name.
  for (const a of Array.isArray(input.adds) ? input.adds : []) {
    if (!askAtOk(a.askAt)) continue;
    const name = String(a.name ?? "").trim().toLowerCase();
    const made = getData().metric_definitions.filter((m) => m.client_id === clientId && m.name.trim().toLowerCase() === name).sort((x, y) => y.id - x.id)[0];
    if (made) setMetricAskAt(made.id, a.askAt);
  }
  const parts = [adds.length ? `Added ${adds.map((a) => a.name).join(", ")}` : null, removedNames.length ? `Removed ${removedNames.join(", ")}` : null, ...said, Array.isArray(input.order) && input.order.length ? "Reordered them" : null].filter(Boolean);
  if (parts.length) checkInChange(clientId, `${parts.join(", ")}${phaseWords(phaseId)}`);
  revalidatePath("/admin");
  revalidatePath("/client");
  return true;
}

export async function addMetricDefinitionAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const category = String(formData.get("category") || "").trim();
  const name = String(formData.get("name") || "").trim();
  const unit = String(formData.get("unit") || "").trim();
  const frequency = String(formData.get("frequency") || "daily") as "daily" | "weekly" | "monthly";
  if (!name) return;
  // Set up inside a phase: that phase is what asks for it.
  const rawPhase = String(formData.get("phaseId") ?? "");
  addMetricDefinition(clientId, category, name, unit, frequency, /^\d+$/.test(rawPhase) ? Number(rawPhase) : null);
  checkInChange(clientId, `Added ${name}${phaseWords(/^\d+$/.test(rawPhase) ? Number(rawPhase) : null)}`);
  revalidatePath("/admin");
  revalidatePath("/client");
}

/** Start a phase from what another one asks for, rather than from nothing. */
export async function copyPhaseMetricsAction(clientId: number, fromPhaseId: number | null, toPhaseId: number, fromIsLive: boolean) {
  if (!(await coachForClient(Number(clientId)))) return;
  await copyPhaseMetrics(fromPhaseId == null ? null : Number(fromPhaseId), Number(toPhaseId), Number(clientId), !!fromIsLive);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function updateMetricDefinitionAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(clientIdForMetricDefinition(id)))) return;
  const category = String(formData.get("category") || "").trim();
  const name = String(formData.get("name") || "").trim();
  const unit = String(formData.get("unit") || "").trim();
  if (!name) return;
  const was = getData().metric_definitions.find((m) => m.id === id);
  updateMetricDefinition(id, category, name, unit);
  checkInChange(clientIdForMetricDefinition(id), was && was.name !== name ? `${was.name} is now ${name}` : `${name} now in ${unit || "no unit"}`);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function removeMetricDefinitionAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(clientIdForMetricDefinition(id)))) return;
  const owner = clientIdForMetricDefinition(id);
  const was = getData().metric_definitions.find((m) => m.id === id)?.name ?? "a metric";
  await removeMetricDefinition(id);
  checkInChange(owner, `Removed ${was}`);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function togglePinMetricAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(clientIdForMetricDefinition(id)))) return;
  togglePinMetric(id);
  revalidatePath("/admin");
}

export async function togglePinMeasurementFieldAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(clientIdForMeasurementField(id)))) return;
  togglePinMeasurementField(id);
  revalidatePath("/admin");
}

// ---- Tracker metric templates: coach-level presets applied to a client ----

export async function addMetricTemplateCategoryAction(formData: FormData) {
  const coach = await requireCoach();
  const name = String(formData.get("name") || "").trim();
  // Templates predate monthly and only carry the two original cadences.
  const frequency = String(formData.get("frequency") || "daily") as "daily" | "weekly";
  if (!name) return;
  addMetricTemplateCategory(coach.id, name, frequency);
  revalidatePath("/admin");
}

export async function removeMetricTemplateCategoryAction(formData: FormData) {
  const coach = await requireCoach();
  const id = Number(formData.get("id"));
  if (!coachOwnsMetricTemplate(coach.id, id)) return;
  removeMetricTemplateCategory(id);
  revalidatePath("/admin");
}

export async function addMetricTemplateItemAction(formData: FormData) {
  const coach = await requireCoach();
  const templateCategoryId = Number(formData.get("templateCategoryId"));
  if (!coachOwnsMetricTemplate(coach.id, templateCategoryId)) return;
  const name = String(formData.get("name") || "").trim();
  const unit = String(formData.get("unit") || "").trim();
  if (!name) return;
  addMetricTemplateItem(templateCategoryId, name, unit);
  revalidatePath("/admin");
}

export async function removeMetricTemplateItemAction(formData: FormData) {
  const coach = await requireCoach();
  const id = Number(formData.get("id"));
  if (!coachOwnsMetricTemplateItem(coach.id, id)) return;
  removeMetricTemplateItem(id);
  revalidatePath("/admin");
}

export async function applyMetricTemplateAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  const templateCategoryId = Number(formData.get("templateCategoryId"));
  const coach = await coachForClient(clientId);
  if (!coach || !coachOwnsMetricTemplate(coach.id, templateCategoryId)) return;
  applyMetricTemplateToClient(clientId, templateCategoryId);
  revalidatePath("/admin");
  revalidatePath("/client");
}

// Logs every metric field present on the form for one period at once — the
// "log today" / "log this week" form submits all currently-defined metrics
// in a single action rather than one action per field.
// A client's check-in is theirs to change (or fill in, if the day was
// missed) for a week: today's, and any of the
// seven days before it, the days the Check-in screen's feed lists (a weekly
// reading by the day it was sent from, and this week's as before). From the
// eighth day back it is locked, finished or not (checkInEditable). The coach
// can still correct any day.
async function checkInLocked(date: string, frequency: string) {
  if ((await getSessionUser())?.role !== "client") return false;
  const today = localDateStr();
  if (frequency === "weekly" && /^\d{4}-\d{2}-\d{2}$/.test(date) && weekStart(date) === weekStart(today)) return false;
  if (frequency === "monthly" && /^\d{4}-\d{2}-\d{2}$/.test(date) && monthStart(date) === monthStart(today)) return false;
  return !checkInEditable(date, today);
}

export async function logMetricPeriodAction(formData: FormData) {
  // Ignores the posted client id for clients — they always write their own.
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const frequency = String(formData.get("frequency") || "daily") as "daily" | "weekly" | "monthly";
  const dateRaw = String(formData.get("date") || "");
  if (!dateRaw) return;
  if (await checkInLocked(dateRaw, frequency)) return;
  // As Postgres holds it with CHECKINS_STORE=pg (quest 9: a coach may post any period; memory mode keeps it as typed).
  const period = checkInKey(frequency === "weekly" ? weekStart(dateRaw) : frequency === "monthly" ? monthStart(dateRaw) : dateRaw);
  const span = { periods: [period] };
  const note = formData.has("note") && (frequency === "daily" || frequency === "weekly" || frequency === "monthly") ? checkInKey(String(formData.get("note") ?? "").slice(0, 500)) : null;

  // Every figure of the period and its note in one write (one transaction with CHECKINS_STORE=pg), the metrics found
  // again under the client's lock.
  await writeCheckIns(
    "w.entry.typed",
    clientId,
    () => ({ defIds: listMetricDefinitions(clientId, frequency).map((d) => d.id), span, notes: [{ kind: frequency, period }] }),
    (box) => {
  const definitions = listMetricDefinitions(clientId, frequency);
  const loggedAt = new Date().toISOString();
  // A weekly (or monthly) reading changed from a past day in the feed keeps
  // its stamp: the feed files it under the day it was sent.
  const pastWeekly = frequency !== "daily" && dateRaw < localDateStr();
  const entries = pastWeekly ? getMetricEntries(box, definitions.map((d) => d.id), span) : [];
  definitions.forEach((def) => {
    const raw = formData.get(`metric_${def.id}`);
    // A field not on the form is untouched. One sent empty is a reading the
    // client cleared: it goes (a day sent as all done, one value deleted,
    // used to come back done when the screen was opened again).
    if (raw === null) return;
    if (raw === "") {
      if (getMetricEntries(box, [def.id], span).some((e) => e.period === period && e.value != null)) setMetricEntry(box, def.id, period, null);
      return;
    }
    // Phones on European locales type the decimal comma.
    const value = Number(String(raw).replace(",", "."));
    // A step count past a day's most is a slip, not a reading (24 Oct, Alex): left as it was.
    if (isStepsMetric(def.name) && value > MAX_DAY_STEPS) return;
    // The phone's figure sent back as it was (the check-in posts every row of the day) stays the phone's (16 Nov): only a
    // different figure is the client typing over it, so the phone can still bring the rest of the night or a later reading.
    const was = getMetricEntries(box, [def.id], span).find((e) => e.period === period);
    if (was?.source === "health" && was.value === value) return;
    const stamp = entries.find((e) => e.metric_definition_id === def.id && e.period === period)?.logged_at ?? loggedAt;
    setMetricEntry(box, def.id, period, Number.isFinite(value) ? value : null, stamp);
  });
  if (note != null) setCheckInNote(box, clientId, frequency, period, note);
    }
  );

  revalidatePath("/admin");
  revalidatePath("/client");
}

// What the phone's Apple Health / Health Connect read (the native app, HealthSync.tsx; 16 Nov, Alex): steps, weight,
// sleep, resting heart rate and HRV fill the coach's own metrics of the live lifestyle phase for the periods a check-in
// can still change, flagged as the phone's; the workouts are kept for the coach's Activity (lib/healthSync.ts). Says
// which kinds the coach tracks and how many workouts the phone had, so Settings can say when there is nothing to send.
// The calories a food app wrote there (MyFitnessPal and the like, 17 Nov) are the day's calories where the client logged
// and typed none; how many days the phone had is said too.
export async function syncHealthAction(input: HealthSyncInput): Promise<HealthSyncResult> {
  const { clientId } = await requireClient();
  const r = await syncHealthForClient(clientId, input && typeof input === "object" ? input : {});
  // No revalidatePath (23 Nov, Alex: the app lagged on coming back mid-workout): any revalidatePath in an action makes its
  // answer a whole new render of the screen that called it, sent to the phone. Each caller reads the page again itself
  // when something was saved and nothing is in the way (HealthAutoSync, the Settings switch, the check-in's Connect), and
  // the coach's screens read the store fresh on their next request.
  return { tracked: r.tracked, saved: r.saved, workouts: r.workouts, calories: r.calories ?? 0 };
}

// Steps alone, as the app sent them before 16 Nov ({ date, steps } a day): through the same sync.
export async function syncHealthStepsAction(days: { date: string; steps: number }[]): Promise<{ tracked: boolean; saved: number }> {
  const r = await syncHealthAction({ steps: Array.isArray(days) ? days : [] });
  return { tracked: r.tracked.includes("steps"), saved: r.saved };
}

/** A change to the shape update is news to the client only once one has been asked of them: a sheet open now or photos
 *  sent before (22 Oct, Alex: a new client's app said "Changed your shape update" while the coach was still setting it up). */
function shapeUpdateStarted(clientId: number): boolean {
  const data = getData();
  const slots = new Set(data.photo_slots.filter((x) => x.client_id === clientId).map((x) => x.id));
  if (data.photo_uploads.some((u) => slots.has(u.slot_id))) return true;
  const held = getPhotoOpenPeriod(clientId);
  return !!held && held <= localDateStr();
}

export async function addPhotoSlotAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const label = String(formData.get("label") || "").trim();
  if (!label) return;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it adds no second angle.
  return once(`addPhotoSlotAction:${clientId}`, onceKeyOf(formData), () => {
    // The first angle asked for: the schedule starts afresh from now (nothing held from before).
    if (listActivePhotoSlots(clientId).length === 0) clearPhotoOpenSheet(clientId);
    addPhotoSlot(clientId, label);
    if (shapeUpdateStarted(clientId)) noteChange(clientId, `Changed your shape update: Added a ${label} picture`, { tab: "home", label: "See your tasks", key: "photos", detail: `Added a ${label} picture` });
    revalidatePath("/admin");
    revalidatePath("/client");
  });
}

export async function updatePhotoSlotAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(getClientIdForPhotoSlot(id)))) return;
  const label = String(formData.get("label") || "").trim();
  if (!label) return;
  updatePhotoSlot(id, label);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function removePhotoSlotAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(getClientIdForPhotoSlot(id)))) return;
  removePhotoSlot(id);
  revalidatePath("/admin");
  revalidatePath("/client");
}

// Remove from the Progress pictures tab: the coach confirmed a number of
// photos going with the angle. When the client has uploaded more since the
// tab was read, nothing goes and the real count comes back to ask again.
export async function removePhotoAngleAction(id: number, confirmedPhotos: number): Promise<{ removed: boolean; count: number } | undefined> {
  if (!Number.isInteger(id) || !(await coachForClient(getClientIdForPhotoSlot(id)))) return;
  const count = listPhotoUploads([id]).length;
  if (count > Math.max(0, Number(confirmedPhotos) || 0)) return { removed: false, count };
  removePhotoSlot(id);
  revalidatePath("/admin");
  revalidatePath("/client");
  return { removed: true, count };
}

export async function setPhotoCadenceAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const raw = String(formData.get("cadence") || "weekly");
  const cadence = (["weekly", "biweekly", "monthly", "sixweekly"] as const).find((c) => c === raw);
  if (!cadence) return;
  if (getPhotoCadence(clientId) !== cadence) resetPhotoOpenSheet(clientId, localDateStr());
  setPhotoCadence(clientId, cadence);
  if (shapeUpdateStarted(clientId)) noteChange(clientId, `Changed your shape update: Now every ${CADENCE_WORDS[cadence]}`, { tab: "home", label: "See your tasks", key: "photos", detail: `Now every ${CADENCE_WORDS[cadence]}` });
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function setPhotoSlotPausedAction(id: number, paused: boolean) {
  const clientId = getClientIdForPhotoSlot(id);
  if (!Number.isInteger(id) || !(await coachForClient(clientId))) return;
  if (!paused && clientId != null && listActivePhotoSlots(clientId).length === 0) clearPhotoOpenSheet(clientId);
  setPhotoSlotPaused(id, paused === true);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function reorderPhotoSlotsAction(clientId: number, orderedIds: number[]) {
  if (!Number.isInteger(clientId) || !Array.isArray(orderedIds) || !(await coachForClient(clientId))) return;
  reorderPhotoSlots(clientId, orderedIds.map(Number).filter((n) => Number.isInteger(n)));
  revalidatePath("/admin");
  revalidatePath("/client");
}

// The photo sheet schedule in one save (the Progress pictures tab autosaves it): the day
// the first sheet opens (empty goes back to calendar buckets), how often a
// new one opens, and the note on how to take the pictures.
export async function savePhotoScheduleAction(
  clientId: number,
  schedule: { startDate: string; cadence: string; instructions: string }
) {
  if (!Number.isInteger(clientId) || !schedule || !(await coachForClient(clientId))) return;
  const cadence = (["weekly", "biweekly", "monthly", "sixweekly"] as const).find((c) => c === schedule.cadence);
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(schedule.startDate) ? schedule.startDate : null;
  if (!cadence || (schedule.startDate && !startDate)) return;
  // The tab autosaves (every click, every pause in typing): the client's note
  // changes only when its words would, and says the schedule as it is now,
  // one note a day of its own (not joined onto the angles' changes).
  const wordsFor = (c: keyof typeof CADENCE_WORDS, start: string | null, instr: string) => `Every ${CADENCE_WORDS[c]}${start ? ` from ${dayMonth(start)}` : ""}${instr.trim() ? ", with instructions" : ""}`;
  const before = wordsFor(getPhotoCadence(clientId), getPhotoStartDate(clientId), getPhotoInstructions(clientId) ?? "");
  const moved = getPhotoCadence(clientId) !== cadence || (getPhotoStartDate(clientId) ?? null) !== startDate;
  setPhotoCadence(clientId, cadence);
  setPhotoStartDate(clientId, startDate);
  setPhotoInstructions(clientId, String(schedule.instructions ?? "").slice(0, 600));
  if (moved) resetPhotoOpenSheet(clientId, localDateStr());
  const words = wordsFor(cadence, startDate, String(schedule.instructions ?? ""));
  if (words !== before && shapeUpdateStarted(clientId)) noteChange(clientId, `Changed your shape update: ${words}`, { tab: "home", label: "See your tasks", key: "photos-schedule", replace: true });
  revalidatePath("/admin");
  revalidatePath("/client");
}

/** Sheet setup in one save (21 Oct, Alex: a pop-up, Cancel / Save, as a phase's). Angles in their order;
 *  id null is a new one. `removed` carries the photo count the coach confirmed for each angle that goes: if the client
 *  has sent more since, nothing is saved and the count comes back, so no photo goes unconfirmed. */
export type PhotoSetup = {
  startDate: string;
  cadence: string;
  instructions: string;
  angles: { id: number | null; label: string; hint: string; paused: boolean }[];
  removed: { id: number; photos: number }[];
};
export async function savePhotoSetupAction(clientId: number, setup: PhotoSetup): Promise<{ ok: true } | { ok: false; error: string; recount?: { id: number; photos: number }[] }> {
  if (!Number.isInteger(clientId) || !setup || !Array.isArray(setup.angles) || !(await coachForClient(clientId))) return { ok: false, error: "Not allowed" };
  const cadence = (["weekly", "biweekly", "monthly", "sixweekly"] as const).find((c) => c === setup.cadence);
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(setup.startDate) ? setup.startDate : null;
  if (!cadence || (setup.startDate && !startDate)) return { ok: false, error: "Check the start date" };
  const labels = setup.angles.map((a) => String(a.label ?? "").trim().slice(0, 40));
  if (labels.some((l) => !l)) return { ok: false, error: "Every angle needs a name" };
  if (new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) return { ok: false, error: "Two angles have the same name" };
  const mine = new Map(listPhotoSlots(clientId).map((s) => [s.id, s]));
  const askedBefore = listActivePhotoSlots(clientId).length;
  // Only this client's angles, and only with the photos the coach was shown.
  const removed = (setup.removed ?? []).filter((r) => mine.has(r.id) && !setup.angles.some((a) => a.id === r.id));
  // One short, and every removed angle's count goes back, so one more round settles it.
  const counts = removed.map((r) => ({ id: r.id, photos: listPhotoUploads([r.id]).length }));
  if (counts.some((c, i) => c.photos > Math.max(0, Number(removed[i].photos) || 0))) return { ok: false, error: "New photos came in since", recount: counts };

  // The schedule, and the client's note when its words change (one note a day of its own).
  const wordsFor = (c: keyof typeof CADENCE_WORDS, start: string | null, instr: string) => `Every ${CADENCE_WORDS[c]}${start ? ` from ${dayMonth(start)}` : ""}${instr.trim() ? ", with instructions" : ""}`;
  const before = wordsFor(getPhotoCadence(clientId), getPhotoStartDate(clientId), getPhotoInstructions(clientId) ?? "");
  const moved = getPhotoCadence(clientId) !== cadence || (getPhotoStartDate(clientId) ?? null) !== startDate;
  setPhotoCadence(clientId, cadence);
  setPhotoStartDate(clientId, startDate);
  setPhotoInstructions(clientId, String(setup.instructions ?? "").slice(0, 600));
  // A new start or rhythm: the calendar decides which sheet is open again (21 Oct).
  if (moved) resetPhotoOpenSheet(clientId, localDateStr());
  const words = wordsFor(cadence, startDate, String(setup.instructions ?? ""));
  if (words !== before && shapeUpdateStarted(clientId)) noteChange(clientId, `Changed your shape update: ${words}`, { tab: "home", label: "See your tasks", key: "photos-schedule", replace: true });

  // The angles: gone, changed, new, then the order as listed.
  const said: string[] = [];
  for (const r of removed) {
    said.push(`Removed ${mine.get(r.id)!.label}`);
    removePhotoSlot(r.id);
  }
  const order: number[] = [];
  setup.angles.forEach((a, i) => {
    const label = labels[i];
    const hint = String(a.hint ?? "").trim().slice(0, 200);
    const was = a.id != null ? mine.get(a.id) : undefined;
    if (was) {
      if (was.label !== label || (was.hint ?? "") !== hint) updatePhotoSlot(was.id, label, hint);
      if (!!was.paused !== !!a.paused) setPhotoSlotPaused(was.id, !!a.paused);
      order.push(was.id);
    } else {
      const id = addPhotoSlot(clientId, label, hint);
      if (a.paused) setPhotoSlotPaused(id, true);
      said.push(`Added a ${label} picture`);
      order.push(id);
    }
  });
  reorderPhotoSlots(clientId, order);
  // The first angle asked for: the schedule starts afresh from now.
  if (askedBefore === 0 && setup.angles.some((a) => !a.paused)) clearPhotoOpenSheet(clientId);
  if (said.length && shapeUpdateStarted(clientId)) noteChange(clientId, `Changed your shape update: ${said.join(", ")}`, { tab: "home", label: "See your tasks", key: "photos", detail: said.join(", ") });
  revalidatePath("/admin");
  revalidatePath("/client");
  return { ok: true };
}

export async function savePhotoPeriodNoteAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const period = String(formData.get("period") || "");
  if (!period) return;
  savePhotoPeriodNote({
    client_id: clientId,
    period,
    shape: String(formData.get("shape") || ""),
    strengths: String(formData.get("strengths") || ""),
    improvements: String(formData.get("improvements") || ""),
    next_steps: String(formData.get("next_steps") || ""),
    saved_at: new Date().toISOString(),
  });
  noteChange(clientId, "Left instructions for your shape update", { tab: "home", label: "See your tasks", key: "photos-note" });
  revalidatePath("/admin");
  revalidatePath("/client");
}

// Remind (21 Oct): a nudge about the open sheet, to the lock screen too, once
// a day a sheet (the dedupe key). Nothing when no sheet is open or it is full.
export async function remindProgressPicturesAction(clientId: number) {
  if (!Number.isInteger(clientId) || !(await coachForClient(clientId))) return;
  const today = localDateStr();
  const active = listPhotoSlots(clientId).filter((s) => !s.paused);
  const period = active.length > 0 ? photoSheetFor(clientId, today) : null;
  if (!period) return;
  const uploads = listPhotoUploads(active.map((s) => s.id)).filter((u) => u.period === period);
  const k = active.filter((s) => uploads.some((u) => u.slot_id === s.id)).length;
  const n = active.length;
  if (k >= n) return;
  logCoachActivity(clientId, `Time for your shape update: ${k} of ${n} in`, { kind: "general", push: true, actionTab: "home", actionLabel: "Take them", dedupeKey: `photos-remind:${period}:${today}` });
  revalidatePath("/admin");
  revalidatePath("/client");
}

/** A file sent ahead to /api/upload (4 Nov, Alex: memory was 92% of the bill; lib/streamUpload.ts): the form's
 *  "upload" handle, taken once, only by the user who sent it and for this client. Null when there is none. */
async function takeUpload(formData: FormData, clientId: number | null, kinds: readonly UploadKind[]): Promise<StagedUpload | null> {
  const user = await getSessionUser();
  return user ? claimUpload(formData.get("upload"), { userId: user.id, clientId, kinds }) : null;
}
/** What the saving queries write where the upload then lands: the bytes stay on the disk, never in memory. */
const EMPTY = Buffer.alloc(0);

/** The shape update a client's photo goes on (12 Nov, Alex): the one their screen sent (else the open one, or the one
 *  just finished), when it is the open one or a closed one holding a photo (closedPhotoSheet: never the next one, a
 *  period nothing was sent to, a day to come or a malformed one). Anything else has closed. */
function photoTarget(clientId: number, sent: string): { period: string; closed: boolean } {
  const today = localDateStr();
  const open = photoSheetFor(clientId, today);
  const target = sent || photoSheetForClient(clientId, today);
  if (target && target === open) return { period: target, closed: false };
  if (target && closedPhotoSheet(clientId, target, today)) return { period: target, closed: true };
  throw new Error("That shape update has closed");
}

export async function uploadProgressPhotoAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const slotId = Number(formData.get("slotId"));

  // Belt and braces: the slot must also belong to that same client, so a
  // photo can't be filed into another client's sheet.
  if (getClientIdForPhotoSlot(slotId) !== clientId) return;

  // Only into the update the client's screen shows: the open one, never an angle no longer asked for; or a closed one
  // holding a photo (12 Nov, Alex), only an angle it asked for.
  const target = photoTarget(clientId, String(formData.get("period") ?? ""));
  // The angles it asks, as Home's Today and the screen read them (photoSheetSlots).
  if (!photoSheetSlots(clientId, target.period, !target.closed).some((s) => s.id === slotId))
    throw new Error(target.closed ? "That angle isn't on that shape update" : "That angle isn't asked for any more");
  // Still in the action's body (4 Nov, Alex: memory): shrunk on the phone to a few hundred KB (fitJpeg), well under
  // next.config.ts's 25mb; the big files go through /api/upload.
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return;
  const buffer = Buffer.from(await file.arrayBuffer());
  // Its angles kept as they stand before the first late change, so the photo never moves one on or off it.
  if (target.closed) freezePhotoSheetAngles(clientId, target.period);
  // Saved to the disk, then copied into the storage bucket when it is on; a file it replaced under another name goes.
  const { path: saved, gone } = savePhotoUpload(clientId, slotId, buffer, file.type || "image/jpeg", target.period, target.closed);
  if (gone) await deleteUpload(gone);
  await putUpload(saved, buffer, file.type);
  // Its small copies made from these bytes behind the answer (27 Oct), so the coach's first look is quick.
  if (saved) afterResponse(() => warmSmallCopies(saved, buffer));
  revalidatePath("/admin");
  revalidatePath("/client");
}

/** The client takes a photo off a shape update (17 Oct; a closed one too since 12 Nov): it goes from the data and the bucket. */
export async function removeProgressPhotoAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const slotId = Number(formData.get("slotId"));
  if (getClientIdForPhotoSlot(slotId) !== clientId) return;
  const target = photoTarget(clientId, String(formData.get("period") ?? ""));
  if (target.closed) {
    // Never a closed update's last photo (12 Nov, Alex): it would leave the list, every later Shape update renumbered and
    // its comments and links pointing at nothing. It can be changed.
    const here = listPhotoUploads(listPhotoSlots(clientId).map((s) => s.id)).filter((u) => u.period === target.period);
    if (!here.some((u) => u.slot_id === slotId)) return;
    if (here.length <= 1) throw new Error("Keep one photo on it");
    // The one just finished stays the client's only while it holds a photo on an angle still asked
    // (photoSheetForClient reads those): one is kept, or the screen would jump to the update before it.
    if (target.period === photoSheetForClient(clientId, localDateStr())) {
      const active = new Set(listActivePhotoSlots(clientId).map((s) => s.id));
      if (!here.some((u) => u.slot_id !== slotId && active.has(u.slot_id))) throw new Error("Keep one photo on it");
    }
    freezePhotoSheetAngles(clientId, target.period);
  }
  await deleteUpload(removePhotoUpload(clientId, slotId, target.period));
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function uploadMealPhotoAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const date = String(formData.get("date") ?? "");
  const meal = String(formData.get("meal") ?? "");
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) || !meal) return;

  // Still in the action's body (4 Nov, Alex: memory): a phone photo, a few MB, under next.config.ts's 25mb; the big
  // files go through /api/upload.
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return;
  const original = Buffer.from(await file.arrayBuffer());
  // Kept shrunk, 2048 at most, never the phone's original as well (4 Nov, Alex, fix 2: storage; fitPhoto).
  const fitted = await fitPhoto(original);
  const buffer = fitted?.bytes ?? original;
  const type = fitted?.type ?? (file.type || "image/jpeg");
  // Saved to the disk, then copied into the storage bucket when it is on; on a saved meal it is that meal's picture too.
  const { path: saved, gone } = await writeFood("w.photo.save", clientId, { span: { dates: [date] } }, (box) => saveMealPhoto(box, clientId, date, meal, buffer, type));
  // What it replaced goes, when nothing else shows it (a saved meal may still hold the day's old photo).
  for (const was of gone) await deleteUpload(was);
  await putUpload(saved, buffer, type);
  // Its small copies and preview made before the card is told (10 Nov, Alex: as the chat's), so the first look never waits.
  await prepareChatMedia(saved, "image", buffer);
  revalidatePath("/admin");
}

// ---- Video requests ----------------------------------------------------------

// The coach asks for a video of one exercise in one session (or changes what
// they asked for). Called directly from the builder's dialog.
export async function requestExerciseVideoAction(assignmentId: number, note: string, recurring = false, onceKey?: string) {
  const id = Number(assignmentId);
  if (!Number.isInteger(id) || !(await coachForClient(getClientIdForAssignment(id)))) return;
  // Taken once (6 Nov, one-time key): the ask is one a row already, so a second arrival only told the client twice.
  return once(`requestExerciseVideoAction:${id}`, onceKeyOf(onceKey), () => {
    requestExerciseVideo(id, String(note ?? ""), !!recurring);
    if (clientSeesAssignment(id)) {
      const w = assignmentWords(id);
      noteChange(getClientIdForAssignment(id), `Asked you for a video of ${w.name} in ${w.dayId != null ? dayWords(w.dayId) : "a session"}${recurring ? ", and in every session like it" : ""}`, { tab: "training", label: "See which", key: `video-ask:${id}`, ref: w.dayId ?? undefined });
    }
    revalidatePath("/admin");
    revalidatePath("/client");
  });
}

/** Ask every session on or off (15 Oct); off takes back the unanswered requests it made. */
export async function setVideoRequestRecurringAction(id: number, on: boolean) {
  const owner = getClientIdForVideoRequest(Number(id));
  if (owner == null || !(await coachForClient(owner))) return;
  setVideoRequestRecurring(Number(id), !!on);
  revalidatePath("/admin");
  revalidatePath("/client");
}

// Takes a request back, and the video with it if one came.
export async function removeVideoRequestAction(id: number) {
  if (!Number.isInteger(id) || !(await coachForClient(getClientIdForVideoRequest(id)))) return;
  for (const file of removeVideoRequest(id)) await deleteUpload(file);
  revalidatePath("/admin");
  revalidatePath("/client");
}

// The coach's reply goes out (its video, if any, was uploaded first through
// /api/video-reply): the comment is saved and the client is notified.
export async function sendVideoReplyAction(id: number, note: string): Promise<boolean> {
  if (!Number.isInteger(id) || !(await coachForClient(getClientIdForVideoRequest(id)))) return false;
  const ok = sendVideoReply(id, String(note ?? ""));
  revalidatePath("/admin");
  revalidatePath("/client");
  return ok;
}

export async function removeVideoReplyAction(id: number) {
  if (!Number.isInteger(id) || !(await coachForClient(getClientIdForVideoRequest(id)))) return;
  const file = removeVideoReply(id);
  // Kept while the chat still shows it (a picture reply, a recorded review posted there too).
  if (file && !(await chatUsesFile(file))) await deleteUpload(file);
  revalidatePath("/admin");
  revalidatePath("/client");
}

// The client opened their coach's reply.
/** A client's read marks are theirs (21 Oct): a coach looking at their app (the phone preview, View client app) never sets one. */
async function coachLooking() {
  return (await getSessionUser())?.role === "coach";
}

export async function markVideoReplySeenAction(id: number) {
  if (await coachLooking()) return;
  const owner = getClientIdForVideoRequest(Number(id));
  if (owner == null) return;
  await requireClientAccess(owner);
  markVideoReplySeen(Number(id));
  revalidatePath("/client");
}

/** The coach opened the client's note on a programme (the Training tab). */
export async function markProgramNoteSeenAction(programId: number) {
  if (!Number.isInteger(programId) || !(await coachForClient(getClientIdForProgram(programId)))) return;
  markProgramNoteSeen(programId, await fetchCoachChatOfClient(getClientIdForProgram(programId) ?? 0, "action.markProgramNote"), await fetchCoachFoodOfClient(getClientIdForProgram(programId) ?? 0, "action.markProgramNote"), await fetchCoachCheckInsOfClient(getClientIdForProgram(programId) ?? 0, "action.markProgramNote"), await setsOfClient(getClientIdForProgram(programId)));
  revalidatePath("/admin");
}

export async function markVideoSeenAction(id: number) {
  if (!Number.isInteger(id) || !(await coachForClient(getClientIdForVideoRequest(id)))) return;
  markVideoSeen(id);
  revalidatePath("/admin");
}

// The client's video for a request: 128 MB, two minutes (/api/upload's cap,
// lib/streamUpload.ts); the phone checks length and size
// first and says so, this is the backstop. Returns an error to show, or null.
const MAX_REQUESTED_VIDEO_BYTES = UPLOAD_CAPS.video;
export async function uploadRequestedVideoAction(formData: FormData): Promise<string | null> {
  const id = Number(formData.get("requestId"));
  const owner = getClientIdForVideoRequest(id);
  if (owner == null) return "That request is gone.";
  await requireClientAccess(owner);
  // Sent ahead to /api/upload and written to the disk as it came (4 Nov, Alex: memory): the handle here.
  const up = await takeUpload(formData, owner, ["media"]);
  if (!up) return "Choose a video first.";
  const refuse = (why: string) => (discardUpload(up), why);
  if (!up.type.startsWith("video/")) return refuse("That doesn't look like a video.");
  if (up.size > MAX_REQUESTED_VIDEO_BYTES) return refuse(`That video is ${Math.round(up.size / 1024 / 1024)} MB. The limit is 128 MB: film in 1080p and keep it under two minutes.`);
  const saved = saveRequestedVideo(id, EMPTY, up.type);
  if (!saved) return refuse("That request is gone.");
  const onDisk = placeUpload(up, saved.path);
  if (saved.previous) await deleteUpload(saved.previous);
  await putUploadFromDisk(saved.path, onDisk, up.type);
  // Its poster made now, so the coach's lists show it at once (25 Oct, Alex); then its web copy, as a chat video's,
  // which the row then shows and the coach reviews, the original dropped once it does (4 Nov, Alex, fix 2: storage).
  afterResponse(async () => (await prepareChatMedia(saved.path, "video"), await webVideo(saved.path, { dropOriginal: true })));
  // The coach's phone buzzes (21 Oct, /coach); not for a coach trying the client's app.
  if ((await getSessionUser())?.role === "client") pushCoachVideo(id);
  revalidatePath("/admin");
  revalidatePath("/client");
  return null;
}

/** A photo or video of an exercise from the client, asked for or not (9 Oct): filed on the exercise, the coach sees it on the row. */
export async function sendExerciseMediaAction(formData: FormData): Promise<string | null> {
  const assignmentId = Number(formData.get("assignmentId"));
  const owner = getClientIdForAssignment(assignmentId);
  if (owner == null) return "That exercise is gone.";
  await requireClientAccess(owner);
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers as the first did (its upload was
  // claimed then, so running again would say "Choose a photo or a video first") and files nothing twice.
  return once(`sendExerciseMediaAction:${owner}`, onceKeyOf(formData), async (): Promise<string | null> => {
    // Sent ahead to /api/upload and written to the disk as it came (4 Nov, Alex: memory): the handle here.
    const up = await takeUpload(formData, owner, ["media"]);
    if (!up) return "Choose a photo or a video first.";
    const refuse = (why: string) => (discardUpload(up), why);
    const isImage = up.type.startsWith("image/");
    const isVideo = up.type.startsWith("video/");
    if (!isImage && !isVideo) return refuse("That doesn't look like a photo or a video.");
    if (isVideo && up.size > MAX_REQUESTED_VIDEO_BYTES) return refuse(`That video is ${Math.round(up.size / 1024 / 1024)} MB. The limit is 128 MB: film in 1080p and keep it under two minutes.`);
    if (isImage && up.size > UPLOAD_CAPS.photo) return refuse("That photo is over 20 MB. Send a smaller one.");
    const about = String(formData.get("about") ?? "") === "swap" ? "swap" : null;
    const row = fileClientMedia(assignmentId, { about, note: String(formData.get("note") ?? ""), media: isImage ? "photo" : "video" });
    if (!row) return refuse("That exercise is gone.");
    // A photo (20 MB at most) is read once, kept shrunk (4 Nov, Alex, fix 2: storage; fitPhoto, never the original as
    // well) and its small copies made from those bytes; a video streams to the bucket, never read in.
    const fitted = isImage ? await fitPhoto(fs.readFileSync(up.file)) : null;
    const saved = saveRequestedVideo(row.id, fitted?.bytes ?? EMPTY, fitted?.type ?? up.type);
    if (!saved) return refuse("That exercise is gone.");
    let photo: Buffer | undefined;
    let onDisk = "";
    if (fitted) {
      discardUpload(up);
      photo = fitted.bytes;
    } else {
      onDisk = placeUpload(up, saved.path);
      if (isImage) photo = fs.readFileSync(onDisk);
    }
    if (saved.previous) await deleteUpload(saved.previous);
    if (photo) await putUpload(saved.path, photo, fitted?.type ?? up.type);
    else await putUploadFromDisk(saved.path, onDisk, up.type);
    // Its poster (or a photo's small copies) made now, so the coach's lists show it at once (25 Oct, Alex); a video's
    // web copy after it, the row then showing it and the original dropped once it does (4 Nov, Alex, fix 2: storage).
    if (isImage) afterResponse(() => prepareChatMedia(saved.path, "image", photo));
    else afterResponse(async () => (await prepareChatMedia(saved.path, "video"), await webVideo(saved.path, { dropOriginal: true })));
    if ((await getSessionUser())?.role === "client") pushCoachVideo(row.id);
    revalidatePath("/admin");
    revalidatePath("/client");
    return null;
  });
}

export async function removeMealPhotoAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const date = String(formData.get("date") ?? "");
  const meal = String(formData.get("meal") ?? "");
  if (!date || !meal) return;
  for (const was of await writeFood("w.photo.remove", clientId, { span: { dates: [date] } }, (box) => removeMealPhoto(box, clientId, date, meal))) await deleteUpload(was);
  revalidatePath("/admin");
}

export async function saveNutritionTargetsAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const num = (k: string) => {
    // "2,5" is 2.5; anything not a number is none.
    const raw = String(formData.get(k) ?? "").trim().replace(",", ".");
    const n = raw === "" ? null : Number(raw);
    return n != null && Number.isFinite(n) ? n : null;
  };
  const phaseRaw = Number(formData.get("phaseId"));
  const phaseId = Number.isInteger(phaseRaw) && phaseRaw > 0 ? phaseRaw : null;
  // What the targets were, so the client's note can say what moved
  // ("Protein on training days 180 → 190 g"). A phase without its own
  // targets yet shows the client-level ones, so those are its "before".
  const data = getData();
  const plan = data.nutrition_plans.find((p) => p.client_id === clientId);
  const phase = phaseId ? data.client_phases.find((p) => p.id === phaseId && p.client_id === clientId) : null;
  // A phase that isn't this client's: nothing is saved (never the client-level sheet in its place).
  if (phaseId != null && !phase) return;
  const before = (phase?.nutrition?.day_targets ?? plan?.day_targets) ?? null;
  const waterBefore = plan?.water_l ?? null;
  const training = { protein: num("t_protein"), carbs: num("t_carbs"), fats: num("t_fats") };
  const rest = { protein: num("r_protein"), carbs: num("r_carbs"), fats: num("r_fats") };
  setNutritionDayTargets(clientId, training, rest, phaseId);
  // Water rides along on the same form — it's one row inside the same card,
  // and a second Save button for a single number would be silly.
  if (formData.has("water")) setNutritionWater(clientId, num("water"));
  if (phaseId == null || clientSeesPhase(phaseId)) {
    // One note a day (21 Oct: the tab saves as the coach types, so 180 → 1 → 19 → 190
    // mustn't reach the client as three notes): each figure from how the day began to now.
    const key = `nutrition-targets:${localDateStr()}`;
    // The day's note read and its change written as one step, one at a time per client and day (the notes' door, quest 7).
    await notesKeyed(clientId, key, (notes) => {
    const today = notes.row(key);
    const began = new Map<string, string>();
    for (const part of today ? today.message.slice(today.message.indexOf(": ") + 2).split(" · ") : []) {
      const m = /^(.+) (\S+) → \S+ (?:g|L)$/.exec(part);
      if (m) began.set(m[1], m[2]);
    }
    const moved: string[] = [];
    const say = (v: number | null) => (v == null ? "none" : String(v));
    const figure = (label: string, was: number | null, now: number | null, unit: string) => {
      const from = began.get(label) ?? say(was);
      if (from !== say(now)) moved.push(`${label} ${from} → ${say(now)} ${unit}`);
    };
    for (const [dayKey, dayWord, now] of [
      ["training", "training days", training],
      ["rest", "rest days", rest],
    ] as const) {
      for (const macro of ["protein", "carbs", "fats"] as const) figure(`${macro.charAt(0).toUpperCase() + macro.slice(1)} on ${dayWord}`, before?.[dayKey]?.[macro] ?? null, now[macro], "g");
    }
    figure("Water", waterBefore, formData.has("water") ? num("water") : waterBefore, "L");
    // Back where the day began: nothing to tell the client, and the day's note goes.
    if (moved.length > 0) logCoachActivity(clientId, `Updated your nutrition targets: ${moved.join(" · ")}`, { kind: "general", actionTab: "nutrition", actionLabel: "See your targets", dedupeKey: key, replace: true });
    else if (today) dropCoachActivity(clientId, key);
    }, "action.nutritionTargets");
  }
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function saveWaterGoalAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const raw = String(formData.get("water") ?? "").trim();
  const before = getData().nutrition_plans.find((p) => p.client_id === clientId)?.water_l ?? null;
  const now = raw === "" ? null : Number(raw);
  setNutritionWater(clientId, now);
  if (before !== now) noteChange(clientId, `Updated your water goal: ${before ?? "none"} → ${now ?? "none"} L`, { tab: "nutrition", label: "See your targets", key: "water", detail: `${before ?? "none"} → ${now ?? "none"} L` });
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function applySupplementChangesAction(clientId: number, changes: SupplementChanges) {
  if (!(await coachForClient(clientId))) return;
  const rowsBefore = getData().nutrition_plans.find((p) => p.client_id === clientId)?.supplement_rows ?? [];
  const removedNames = (changes.removedIds ?? []).map((id) => rowsBefore.find((r) => r.id === id)?.name.trim() || "a row");
  const changed = (changes.updated ?? []).filter((u) => rowsBefore.some((r) => r.id === u.id));
  applySupplementChanges(clientId, changes);
  // The sheet always sends the order: only a different one is a reorder.
  const keptBefore = rowsBefore.filter((r) => !(changes.removedIds ?? []).includes(r.id)).map((r) => r.id);
  const reordered = !!changes.order?.length && changes.order.filter((id) => keptBefore.includes(id)).join(",") !== keptBefore.join(",");
  const parts = [
    changes.added?.length ? `Added ${changes.added.map((a) => a.name.trim() || "a row").join(", ")}` : null,
    removedNames.length ? `Removed ${removedNames.join(", ")}` : null,
    // Only rows that are this client's.
    changed.length ? `Changed ${changed.map((u) => u.name.trim() || "a row").join(", ")}` : null,
    reordered ? "Reordered them" : null,
  ].filter(Boolean);
  if (parts.length) supplementChange(clientId, parts.join(", "));
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function addSupplementRowAction(formData: FormData) {
  if (!(await coachForClient(Number(formData.get("clientId"))))) return;
  // The name typed in the footer box starts the row off; an empty box still
  // adds a blank row, which is how "+ Add item" in the band works.
  addSupplementRow(Number(formData.get("clientId")), String(formData.get("name") ?? ""));
  supplementChange(Number(formData.get("clientId")), `Added ${String(formData.get("name") ?? "").trim() || "a row"}`);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function updateSupplementRowAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const rowId = Number(formData.get("rowId"));
  const field = String(formData.get("field") || "");
  if (field !== "name" && field !== "quantity" && field !== "timing" && field !== "notes") return;
  const rowName = getData().nutrition_plans.find((p) => p.client_id === clientId)?.supplement_rows?.find((r) => r.id === rowId)?.name.trim() || "a row";
  const value = String(formData.get("value") ?? "").trim();
  updateSupplementRow(clientId, rowId, field, String(formData.get("value") ?? ""));
  supplementChange(clientId, field === "name" ? `${rowName} is now ${value || "unnamed"}` : `${rowName} ${field} now ${value || "blank"}`);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function removeSupplementRowAction(formData: FormData) {
  if (!(await coachForClient(Number(formData.get("clientId"))))) return;
  const gone = getData().nutrition_plans.find((p) => p.client_id === Number(formData.get("clientId")))?.supplement_rows?.find((r) => r.id === Number(formData.get("rowId")))?.name.trim() || "a row";
  removeSupplementRow(Number(formData.get("clientId")), Number(formData.get("rowId")));
  supplementChange(Number(formData.get("clientId")), `Removed ${gone}`);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function saveCoachNutritionNoteAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const phaseRaw = Number(formData.get("phaseId"));
  const notePhase = Number.isInteger(phaseRaw) && phaseRaw > 0 ? phaseRaw : null;
  setNutritionNote(clientId, String(formData.get("note") ?? ""), notePhase);
  if (notePhase == null || clientSeesPhase(notePhase)) noteChange(clientId, "Left a note on your nutrition", { tab: "nutrition", label: "Read it", key: "nutrition-note", ref: notePhase ?? undefined });
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function saveNutritionPlanAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;

  const num = (name: string) => {
    const raw = formData.get(name);
    if (raw === null || raw === "") return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const str = (name: string) => String(formData.get(name) || "");

  const meals = (prefix: "td" | "rd") =>
    Array.from({ length: 6 }, (_, i) => ({
      protein: num(`${prefix}_p_${i + 1}`),
      fats: num(`${prefix}_f_${i + 1}`),
      carbs: num(`${prefix}_c_${i + 1}`),
    }));

  const vitamins: Record<string, { quantity: string; timing: string }> = {};
  VITAMIN_ITEMS.forEach((item) => {
    const key = slugify(item);
    vitamins[key] = { quantity: str(`vit_qty_${key}`), timing: str(`vit_time_${key}`) };
  });

  const other: Record<string, { amount: string; timing: string }> = {};
  OTHER_ITEMS.forEach((item) => {
    const key = slugify(item);
    other[key] = { amount: str(`other_amt_${key}`), timing: str(`other_time_${key}`) };
  });

  const supplements: Record<string, { quantity: string; timing: string }> = {};
  SUPPLEMENT_ITEMS.forEach((item) => {
    const key = slugify(item);
    supplements[key] = { quantity: str(`supp_qty_${key}`), timing: str(`supp_time_${key}`) };
  });

  saveNutritionPlan({
    client_id: clientId,
    name: str("plan_name").trim() || null,
    maintenance_kcal: num("maintenance"),
    ebf: num("ebf"),
    training_day_meals: meals("td"),
    rest_day_meals: meals("rd"),
    vitamins,
    other,
    supplements,
    coach_notes: str("coach_notes"),
  });
  logCoachActivity(clientId, "Updated your nutrition plan", {
    kind: "general",
    actionTab: "nutrition",
    actionLabel: "View nutrition",
  });

  revalidatePath("/admin");
  revalidatePath("/client");
}

// One-field save from the Measurements tab: the weekday the weekly check-in
// opens, for the lifestyle phase on screen (its own since 1 Oct; with no
// phase, the profile column the full card edit writes). The client hears of
// it only when it is the phase they are in.
export async function setCheckInDayAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  const day = String(formData.get("check_in_day") ?? "").trim();
  const phaseId = formData.get("phaseId") ? Number(formData.get("phaseId")) : null;
  if (!(await coachForClient(clientId))) return;
  setPhaseCheckInDays(clientId, phaseId, { weekly: day || null });
  if (isRunningLifestylePhase(clientId, phaseId)) noteChange(clientId, `Moved your weekly check-in day: ${day ? `Now ${day}` : "No set day now"}`, { tab: "home", label: "See your tasks", key: "checkin-day", detail: day ? `Now ${day}` : "No set day now" });
  revalidatePath("/admin");
  revalidatePath("/client");
}

// The day of the month the monthly check-in opens (1 to 28), from the
// Measurements tab's Monthly view (1 Oct), for the phase on screen.
export async function setMonthlyCheckInDayAction(clientId: number, phaseId: number | null, day: number) {
  if (!(await coachForClient(clientId))) return;
  if (!Number.isInteger(day) || day < 1 || day > 28) return;
  setPhaseCheckInDays(clientId, phaseId, { monthly: day });
  const said = `Now on the ${ordinal(day)} of each month`;
  if (isRunningLifestylePhase(clientId, phaseId)) noteChange(clientId, `Moved your monthly check-in day: ${said}`, { tab: "home", label: "See your tasks", key: "checkin-month-day", detail: said });
  revalidatePath("/admin");
  revalidatePath("/client");
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

export async function saveClientProfileAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const str = (name: string) => String(formData.get(name) || "");
  const numOrNull = (name: string) => {
    const raw = formData.get(name);
    if (raw === null || raw === "") return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const strOrNull = (name: string) => {
    const v = str(name);
    return v || null;
  };

  saveClientProfile({
    client_id: clientId,
    birthdate: strOrNull("birthdate"),
    height_cm: numOrNull("height_cm"),
    starting_weight_kg: numOrNull("starting_weight_kg"),
    coaching_start_date: strOrNull("coaching_start_date"),
    current_week: str("current_week"),
    goal_phase: str("goal_phase"),
    goal_phase_start_date: strOrNull("goal_phase_start_date"),
    goal_date: strOrNull("goal_date"),
    check_in_day: strOrNull("check_in_day"),
    steps_goal: str("steps_goal"),
    cardio_goal: str("cardio_goal"),
    training_goal: str("training_goal"),
    water_goal: str("water_goal"),
  });

  revalidatePath("/admin");
}

// Main goal: one sentence under the client's name on Home. Written from
// the Plan tab; the card's own save leaves it alone.
export async function setClientMainGoalAction(clientId: number, text: string) {
  if (!(await coachForClient(clientId))) return;
  setClientMainGoal(clientId, text);
  noteChange(clientId, text.trim() ? `Set your main goal: ${text.trim()}` : "Cleared your main goal", { tab: "home", label: "See your goals", key: `main-goal:${text.trim()}` });
  revalidatePath("/admin");
  revalidatePath("/client");
}

// The right-hand client card, saved in place.
//
// Distinct from saveClientProfileAction on purpose. That one renders every
// profile field and replaces the whole row; this form shows the subset a coach
// corrects after onboarding (a changed email, a new phase date), so it patches
// and leaves everything it doesn't show alone.
//
// Plan, current week and current weight are NOT here. They're derived from the
// live programme and the client's own logged weight — a typed-over copy would
// just be a second, wrong answer to the same question.
export async function saveClientCardAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;

  const str = (name: string) => String(formData.get(name) ?? "").trim();
  const strOrNull = (name: string) => str(name) || null;
  const numOrNull = (name: string) => {
    const raw = str(name);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };

  // An empty name would leave a nameless row in the client list with no way
  // back to it, so a blank one keeps the name it has.
  const name = str("name");
  if (name) renameClient(clientId, name);

  patchClientProfile(clientId, {
    birthdate: strOrNull("birthdate"),
    gender: strOrNull("gender"),
    height_cm: numOrNull("height_cm"),
    email: strOrNull("email"),
    phone_code: /^\+[0-9]{1,4}$/.test(str("phone_code")) ? str("phone_code") : null,
    phone: strOrNull("phone"),
    // The address in its parts (23 Oct, for invoicing), clipped as Business details are. A page from before the split
    // posts the street alone: the other parts stay as they are.
    ...(ADDRESS_KEYS.every((k) => formData.has(k))
      ? cleanAddress({ address: str("address"), postcode: str("postcode"), city: str("city"), region: str("region"), country_code: str("country_code"), country: str("country") })
      : { address: strOrNull("address") }),
    coaching_start_date: strOrNull("coaching_start_date"),
    goal_phase: str("goal_phase"),
    goal_date: strOrNull("goal_date"),
    check_in_day: strOrNull("check_in_day"),
    starting_weight_kg: numOrNull("starting_weight_kg"),
  });

  revalidatePath("/admin");
}

export async function addClientGoalAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  const coach = await coachForClient(clientId);
  if (!coach) return;
  const text = String(formData.get("text") || "").trim();
  if (!text) return;
  const meetingRaw = Number(formData.get("meetingId"));
  // The meeting a goal was set in must be one of this client's.
  const meetingId = Number.isInteger(meetingRaw) && meetingRaw > 0 && getClientIdForMeeting(meetingRaw) === clientId ? meetingRaw : null;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it adds no second goal.
  return once(`addClientGoalAction:${clientId}`, onceKeyOf(formData), () => {
    addClientGoal(clientId, text, trackingFor(clientId, coach.id, parseGoalTracking(formData.get("tracking"))), meetingId);
    const startRaw = String(formData.get("start") ?? "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(startRaw)) {
      const mine = listClientGoals(clientId);
      const newest = mine[mine.length - 1];
      if (newest) setClientGoalStart(newest.id, startRaw);
    }
    noteChange(clientId, `Set a new goal: ${text}`, { tab: "home", label: "See your goals", key: `goal:${text}`, ref: listClientGoals(clientId).slice(-1)[0]?.id });
    revalidatePath("/admin");
    revalidatePath("/client");
  });
}

// The tracking arrives as JSON from the goal editor; anything malformed
// becomes "text only" rather than a half-tracked goal.
function parseGoalTracking(raw: FormDataEntryValue | null): GoalTracking | null {
  if (!raw) return null;
  try {
    const t = JSON.parse(String(raw));
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const op = (v: unknown) => (v === "<=" || v === ">=" ? v : null);
    if (t?.kind === "metric") {
      const target = num(t.target);
      const o = op(t.op);
      if (typeof t.metricKey !== "string" || target == null || !o || !/^\d{4}-\d{2}-\d{2}$/.test(String(t.byDate))) return null;
      return { kind: "metric", metricKey: t.metricKey, op: o, target, byDate: String(t.byDate) };
    }
    if (t?.kind === "exercise") {
      const exerciseId = num(t.exerciseId);
      const weight = num(t.weight);
      const reps = num(t.reps);
      if (exerciseId == null || weight == null || reps == null) return null;
      return { kind: "exercise", exerciseId, weight, reps, maxRpe: num(t.maxRpe), gymId: num(t.gymId) };
    }
    if (t?.kind === "habit") {
      const metricId = num(t.metricId);
      const value = num(t.value);
      const days = num(t.daysPerWeek);
      const o = op(t.op);
      if (metricId == null || value == null || days == null || !o) return null;
      return { kind: "habit", metricId, op: o, value, daysPerWeek: Math.max(1, Math.min(7, Math.round(days))) };
    }
  } catch {
    /* fall through */
  }
  return null;
}

// A tracked goal may only measure this client's own metrics and the coach's
// own exercises; anything else becomes a plain sentence rather than reading
// another client's numbers into this one's goal.
function trackingFor(clientId: number, coachId: number, tracking: GoalTracking | null): GoalTracking | null {
  if (!tracking) return null;
  if (tracking.kind === "exercise") {
    if (!coachOwnsExercise(coachId, tracking.exerciseId)) return null;
    // A gym that is not this client's counts as the home gym.
    const gymId = tracking.gymId != null && getClientIdForGym(tracking.gymId) === clientId ? tracking.gymId : null;
    return { ...tracking, gymId };
  }
  if (tracking.kind === "habit") return clientIdForMetricDefinition(tracking.metricId) === clientId ? tracking : null;
  const ref = /^(field|metric)-(\d+)$/.exec(tracking.metricKey);
  if (ref) {
    const owner = ref[1] === "field" ? clientIdForMeasurementField(Number(ref[2])) : clientIdForMetricDefinition(Number(ref[2]));
    if (owner !== clientId) return null;
  }
  return tracking;
}

// Called from a drag in the goals list, with no form.
export async function reorderClientGoalsAction(clientId: number, orderedIds: number[]) {
  if (!Number.isInteger(clientId) || !Array.isArray(orderedIds) || !(await coachForClient(clientId))) return;
  reorderClientGoals(clientId, orderedIds.filter((id) => Number.isInteger(id)));
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function updateClientGoalAction(formData: FormData) {
  const id = Number(formData.get("id"));
  const text = String(formData.get("text") || "").trim();
  const clientId = getClientIdForGoal(id);
  const coach = await coachForClient(clientId);
  if (!id || !text || clientId == null || !coach) return;
  updateClientGoal(id, text, trackingFor(clientId, coach.id, parseGoalTracking(formData.get("tracking"))));
  const startRaw = String(formData.get("start") ?? "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(startRaw)) setClientGoalStart(id, startRaw);
  noteChange(clientId, `Updated one of your goals: ${text}`, { tab: "home", label: "See your goals", key: "goal-update", ref: id, detail: text });
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function toggleClientGoalAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(getClientIdForGoal(id)))) return;
  const done = String(formData.get("done")) === "true";
  setClientGoalDone(id, done);
  revalidatePath("/admin");
}

// The Plan tab queues done-ticks on a pending bar and applies them together.
export async function applyGoalDoneChangesAction(changes: { id: number; done: boolean }[]) {
  const coach = await requireCoach();
  if (!Array.isArray(changes)) return;
  for (const c of changes) {
    if (!Number.isInteger(c?.id) || typeof c.done !== "boolean") continue;
    if (await coachForClient(getClientIdForGoal(c.id))) setClientGoalDone(c.id, c.done);
  }
  void coach;
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function removeClientGoalAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(getClientIdForGoal(id)))) return;
  removeClientGoal(id);
  revalidatePath("/admin");
}

export async function addMeetingAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const date = String(formData.get("date") || "");
  const time = String(formData.get("time") || "");
  const duration = Number(formData.get("durationMinutes")) || undefined;
  const topic = String(formData.get("topic") || "").trim();
  const link = String(formData.get("link") || "").trim();
  const tzRaw = String(formData.get("tz") || "").trim();
  if (!date) return;
  const tz = tzRaw && isTimezone(tzRaw) ? tzRaw : null;
  // Repeating: every 1, 2 or 4 weeks, 2 to 26 calls, all made now as one series.
  const repeatWeeks = [1, 2, 4].includes(Number(formData.get("repeatWeeks"))) ? Number(formData.get("repeatWeeks")) : 0;
  const meetingTypeRaw = String(formData.get("meetingType") || "");
  const meetingType = isMeetingTypeId(meetingTypeRaw) ? meetingTypeRaw : null;
  const count = Math.min(26, Math.max(2, Math.round(Number(formData.get("count")) || 0)));
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it books no second call.
  return once(`addMeetingAction:${clientId}`, onceKeyOf(formData), () => {
    if (repeatWeeks) addMeetingSeries(clientId, date, repeatWeeks, count, time, topic, duration, link || null, tz, meetingType);
    else addMeeting(clientId, date, time, topic, duration, link || null, null, tz, meetingType);
    // A call the client asked for is answered by whatever gets booked next (9 Oct).
    const booked = listMeetings(clientId).filter((m) => m.status === "scheduled").sort((a, b) => b.id - a.id)[0];
    settleOpenMeetingRequest(clientId, booked?.id ?? 0);
    // The rhythm in words (12 Nov, Alex: "every-4-weeks" read oddly): weekly, biweekly, monthly.
    const every = repeatWeeks === 1 ? "weekly" : repeatWeeks === 2 ? "biweekly" : "monthly";
    logCoachActivity(clientId, repeatWeeks ? `Scheduled ${count} ${every} meetings${topic ? `: "${topic}"` : ""}` : topic ? `Scheduled a meeting: "${topic}"` : "Scheduled a new meeting", {
      kind: "general",
      push: true,
      actionTab: "home",
      actionLabel: "View schedule",
      actionRef: booked?.id,
    });
    revalidatePath("/admin");
    revalidatePath("/client");
  });
}

// ---- Calls the client asks for (9 Oct) --------------------------------------

/** The client asks for a call: what about, and when suits. The coach hears of it on Home and by push. */
export async function requestMeetingAction(clientId: number, about: string, whenSuits: string, onceKey?: string): Promise<string | null> {
  await requireClientAccess(Number(clientId));
  const topic = about.trim();
  if (!topic) return "Say what the call is about.";
  if (topic.length > 140) return "Keep it to a line.";
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it asks no second time.
  return once(`requestMeetingAction:${Number(clientId)}`, onceKeyOf(onceKey), (): string | null => {
    requestMeeting(Number(clientId), topic, whenSuits.trim().slice(0, 140) || null);
    const client = getClient(Number(clientId));
    const coachId = coachUserIdOf(Number(clientId));
    // Held in the coach's quiet hours, as every push to them (27 Oct).
    if (coachId) pushCoachNews(Number(clientId), { title: `${(client?.name ?? "A client").trim().split(/\s+/)[0]} asked for a call`, body: topic, url: `/clients/${clientId}/meetings`, tag: `meeting-request:${clientId}` });
    revalidatePath("/admin");
    revalidatePath("/client");
    return null;
  });
}

/** The client takes the ask back. */
export async function withdrawMeetingRequestAction(clientId: number, id: number) {
  await requireClientAccess(Number(clientId));
  settleMeetingRequest(Number(clientId), Number(id), "withdrawn");
  revalidatePath("/admin");
  revalidatePath("/client");
}

/** The coach lets the ask go without booking. */
export async function dismissMeetingRequestAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  settleMeetingRequest(clientId, Number(formData.get("id")), "dismissed");
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function setMeetingStatusAction(formData: FormData) {
  const coach = await requireCoach();
  const id = Number(formData.get("id"));
  if (!coachOwnsMeeting(coach.id, id)) return;
  const raw = String(formData.get("status"));
  const status = raw === "completed" || raw === "no-show" || raw === "cancelled" ? raw : "scheduled";
  setMeetingStatus(id, status);
  revalidatePath("/admin");
  revalidatePath("/client");
}

// Autosaves from the Meetings tab (topic, link, prep notes) and a
// reschedule (date, time, duration): only the fields present are written.
export async function updateMeetingAction(formData: FormData) {
  const coach = await requireCoach();
  const id = Number(formData.get("id"));
  if (!id || getClientIdForMeeting(id) == null || !coachOwnsMeeting(coach.id, id)) return;
  const patch: Parameters<typeof updateMeeting>[1] = {};
  if (formData.has("topic")) patch.topic = String(formData.get("topic") ?? "").trim();
  if (formData.has("link")) patch.link = String(formData.get("link") ?? "").trim() || null;
  if (formData.has("prepNotes")) patch.prep_notes = String(formData.get("prepNotes") ?? "");
  if (formData.has("meetingNotes")) patch.meeting_notes = String(formData.get("meetingNotes") ?? "");
  if (formData.has("summary")) patch.summary = String(formData.get("summary") ?? "").trim() || null;
  if (formData.has("summaryTitle")) patch.summary_title = String(formData.get("summaryTitle") ?? "").trim().slice(0, 80) || null;
  // The kind of call, changed on Reschedule (21 Oct).
  if (formData.has("meetingType")) {
    const t = String(formData.get("meetingType") ?? "");
    if (isMeetingTypeId(t)) patch.meeting_type = t;
  }
  if (formData.has("date")) {
    const date = String(formData.get("date") ?? "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) patch.date = date;
  }
  if (formData.has("time")) patch.time = String(formData.get("time") ?? "");
  if (formData.has("tz")) {
    const tz = String(formData.get("tz") ?? "").trim();
    patch.tz = tz && isTimezone(tz) ? tz : null;
  }
  if (formData.has("durationMinutes")) patch.duration_minutes = Number(formData.get("durationMinutes")) || DEFAULT_MEETING_DURATION;
  updateMeeting(id, patch);
  // A moved call is news to the client; a reworded topic or the coach's own notes are not.
  if (patch.date || patch.time) {
    const clientId = getClientIdForMeeting(id);
    const when = patch.date ? new Date(`${patch.date}T00:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" }) : "the same day";
    const zone = patch.tz ?? SERVER_TZ;
    const at = patch.time ? ` at ${patch.time} ${tzShort(zone, zonedToUtc(patch.date ?? localDateStr(), patch.time, zone))}` : "";
    if (clientId != null) logCoachActivity(clientId, `Your call moved to ${when}${at}`, { kind: "general", push: true, actionTab: "home", actionLabel: "View schedule", actionRef: id });
  }
  revalidatePath("/admin");
  revalidatePath("/client");
}

/** A call and the later ones of its series moved as one (11 Nov, Alex): the new weekday, time and rhythm from this call on. */
export async function moveMeetingSeriesAction(formData: FormData) {
  const coach = await requireCoach();
  const id = Number(formData.get("id"));
  if (!id || getClientIdForMeeting(id) == null || !coachOwnsMeeting(coach.id, id)) return;
  const date = String(formData.get("date") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const time = String(formData.get("time") ?? "");
  const tzRaw = String(formData.get("tz") ?? "").trim();
  const tz = tzRaw && isTimezone(tzRaw) ? tzRaw : null;
  const t = String(formData.get("meetingType") ?? "");
  const moved = moveMeetingSeriesFrom(id, {
    date,
    time,
    tz,
    durationMinutes: Number(formData.get("durationMinutes")) || DEFAULT_MEETING_DURATION,
    repeatWeeks: Number(formData.get("repeatWeeks")) || 1,
    topic: String(formData.get("topic") ?? "").trim(),
    link: String(formData.get("link") ?? "").trim() || null,
    meetingType: isMeetingTypeId(t) ? t : null,
  });
  // One word to the client for the whole series, never one a call.
  const clientId = getClientIdForMeeting(id);
  if (clientId != null && moved.length) {
    const day = new Date(`${date}T00:00:00`);
    const weekdays = day.toLocaleDateString("en-GB", { weekday: "long" });
    const zone = tz ?? SERVER_TZ;
    const at = time ? ` at ${time} ${tzShort(zone, zonedToUtc(date, time, zone))}` : "";
    const from = day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    logCoachActivity(clientId, moved.length > 1 ? `Your calls moved to ${weekdays}s${at}, from ${from}` : `Your call moved to ${from}${at}`, { kind: "general", push: true, actionTab: "home", actionLabel: "View schedule", actionRef: id });
  }
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function completeMeetingAction(formData: FormData) {
  const coach = await requireCoach();
  const id = Number(formData.get("id"));
  if (!id || !coachOwnsMeeting(coach.id, id)) return;
  // Closing the call is the moment the coach remembers what was agreed, so
  // the recap is written here. It reaches the client's Home; the prep notes
  // and the notes log stay on the coach's side.
  const summary = formData.has("summary") ? String(formData.get("summary") ?? "").trim() : "";
  if (formData.has("summary")) {
    updateMeeting(id, { summary: summary || null });
  }
  if (formData.has("summaryTitle")) updateMeeting(id, { summary_title: String(formData.get("summaryTitle") ?? "").trim().slice(0, 80) || null });
  const wasDone = getData().meetings.find((m) => m.id === id)?.status === "completed";
  completeMeeting(id);
  // To focus on goes with the call (lib/focus.ts). The Meetings tab sends its list itself right after (`withFocus`);
  // anywhere else (the old admin's Complete) the call's draft goes, else the live list, so no draft is left on it.
  if (!wasDone && !formData.has("withFocus")) {
    const focusClient = getClientIdForMeeting(id);
    // Completed late, after a newer call: that call's list stands (newerCallDone, 2 Nov).
    const r = focusClient != null && !newerCallDone(focusClient, id) ? setFocusOnComplete(focusClient, id) : null;
    if (r && focusClient != null) noteFocus(focusClient, r, id);
  }
  // The recap is what the client takes away: tell them it is there.
  if (summary) {
    const clientId = getClientIdForMeeting(id);
    // action_ref is the meeting (10 Oct): Notifications opens Meetings on that call.
    if (clientId != null) logCoachActivity(clientId, "Your coach wrote up what you agreed on the call", { kind: "general", actionTab: "home", actionLabel: "Read it", actionRef: id });
  }
  revalidatePath("/admin");
  revalidatePath("/client");
}

/** A line of a call's recap as an event on the client's plan (9 Oct), linked to the call. */
export async function addEventFromMeetingNoteAction(formData: FormData) {
  const coach = await requireCoach();
  const meetingId = Number(formData.get("meetingId"));
  if (!meetingId || !coachOwnsMeeting(coach.id, meetingId)) return null;
  const clientId = getClientIdForMeeting(meetingId);
  if (clientId == null) return null;
  const text = String(formData.get("text") ?? "").trim().slice(0, 80);
  const date = String(formData.get("date") ?? "").slice(0, 10);
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the event the first made.
  return once(`addEventFromMeetingNoteAction:${clientId}`, onceKeyOf(formData), () => {
    const row = addClientEvent(clientId, { kind: null, title: text, start: date, end: date, note: "", meetingId });
    noteChange(clientId, `Added to your calendar: ${text}`, { tab: "home", label: "See it", key: `event:${text}`, ref: row?.id });
    revalidatePath("/admin");
    revalidatePath("/client");
    return row?.id ?? null;
  });
}

export async function removeMeetingAction(formData: FormData) {
  const coach = await requireCoach();
  const id = Number(formData.get("id"));
  if (!coachOwnsMeeting(coach.id, id)) return;
  // The old Calendar's day panel removes any entry here: only a call was ever on the client's screens.
  const stored = getCalendarEntry(id);
  const meetingClient = stored && isClientCall(stored.category) ? stored.client_id : null;
  // A repeating call can take the rest of its series with it.
  const later = formData.get("following") === "1" ? laterInSeries(id) : [];
  // Its booking unread goes; booked under two minutes ago, the cancellation is not sent either (22 Nov, callNotes.ts).
  const booking = await dropUnreadBookings(meetingClient, [id, ...later]);
  removeMeeting(id);
  later.forEach(removeMeeting);
  if (booking !== "fresh") noteChange(meetingClient, later.length ? `Cancelled ${later.length + 1} calls` : "Cancelled your call", { tab: "home", label: "See your meetings", key: `meeting-cancel:${id}`, ref: Number(id), push: true });
  revalidatePath("/admin");
  // The Calendar's day panel removes from here too.
  revalidatePath("/admin/redesign/calendar");
}

export async function addMeetingNoteAction(formData: FormData) {
  const coach = await requireCoach();
  const meetingId = Number(formData.get("meetingId"));
  if (!coachOwnsMeeting(coach.id, meetingId)) return;
  const text = String(formData.get("text") || "").trim();
  if (!text) return;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it adds no second note.
  return once(`addMeetingNoteAction:${meetingId}`, onceKeyOf(formData), () => {
    addMeetingNote(meetingId, text);
    revalidatePath("/admin");
  });
}

export async function removeMeetingNoteAction(formData: FormData) {
  const coach = await requireCoach();
  const id = Number(formData.get("id"));
  const meetingId = meetingIdForNote(id);
  if (meetingId == null || !coachOwnsMeeting(coach.id, meetingId)) return;
  removeMeetingNote(id);
  revalidatePath("/admin");
}

export async function sendChatMessageAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  // Who you are is decided by your session, not by a form field. Reading
  // "sender" off the request would let a client post messages that appear
  // to come from their coach.
  const user = await getSessionUser();
  if (!user) return;
  // The send itself (lib/chatSend.ts), shared with the chats' own route (/api/chat/send, 17 Nov).
  const sent = await sendChatAs(user, clientId, formData);
  // The chat screens ask for their own thread after a send ("quiet"): a page
  // read on top sent the whole page back with every message (21 Oct: 211 KB
  // on the client's phone, 96 KB for the coach). Other callers still need it.
  if (sent && formData.get("quiet") !== "1") chatSaved();
}

/** A chat change: both apps' pages are read again, unless the chat screen asked for its own thread only (quiet). */
function chatSaved(quiet = false) {
  if (quiet) return;
  revalidatePath("/admin");
  revalidatePath("/client");
}

/**
 * The conversation as it stands, for the Messages screen to ask for while it
 * is open (every 15 s, and after a send, an edit or a reaction): a few
 * kilobytes, instead of drawing the whole client page again each time.
 */
export async function chatThreadAction(clientId: number, known?: string | null): Promise<{ rev: string; messages: ChatThreadView[] } | null> {
  const id = await requireClientAccess(Number(clientId));
  if (!id) return { rev: "", messages: [] };
  // Nothing changed since the screen's copy (27 Oct): nothing to send.
  if (chatCurrent(id, known)) return null;
  const t0 = performance.now();
  const thread = await fetchThread(id, "action.chatThread");
  // The meals its links name (the food diary's door).
  const food = await fetchClientFood(id, "action.chatThread", foodLinkSpan(thread, id));
  // The revision the rows were read under (the view's), never one read after them.
  return { rev: thread.rev, messages: timedChatRead("chat · client", () => chatThreadViews(thread, food), t0) };
}

/** Typing… (27 Oct, Alex): this side is typing in the chat; nothing is saved. A coach previewing the app is the coach. */
export async function chatTypingAction(clientId: number) {
  const user = await getSessionUser();
  if (!user) return;
  // The chat stays open while read-only (28 Oct, Alex): coachForClientOpen.
  const id = user.role === "coach" ? ((await coachForClientOpen(Number(clientId))) ? Number(clientId) : null) : user.client_id;
  if (id == null) return;
  chatTyping(id, user.role === "coach" ? "coach" : "client");
}

// A thumbs up on a message, from either side. Which side is decided by the
// session, never by the caller; null takes the reaction off again.
// quiet: the chat asks for its own thread after it (chatSaved).
export async function reactToMessageAction(clientId: number, messageId: number, emoji: string | null, quiet = false) {
  const id = await requireClientAccess(Number(clientId));
  if (!id) return;
  const user = await getSessionUser();
  await setChatReaction(id, Number(messageId), user?.role === "coach" ? "coach" : "client", emoji);
  chatSaved(quiet === true);
}

/**
 * A programme with a name and a length in one step, and, when a start is
 * given, the training phase on the plan that carries its dates. Answers with
 * the programme's id. Starts as a draft: only the coach sees it.
 */
export async function createProgramWithAction(clientId: number, name: string, weeks: number, startDate: string | null, onceKey?: string): Promise<number | null> {
  if (!(await coachForClient(Number(clientId)))) return null;
  const n = Math.max(1, Math.min(52, Math.round(Number(weeks) || 1)));
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the programme the first made.
  const sr = await setsOfClient(Number(clientId));
  return once(`createProgramWithAction:${Number(clientId)}`, onceKeyOf(onceKey), () => {
    const existingWeeks = listWeekNumbers(Number(clientId));
    const startWeek = (existingWeeks.length > 0 ? Math.max(...existingWeeks) : 0) + 1;
    const program = createProgram(Number(clientId), String(name ?? "").trim(), n, startWeek);
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      const end = new Date(`${startDate}T00:00:00`);
      end.setDate(end.getDate() + (n - 1) * 7);
      addClientPhase(sr, Number(clientId), "training", String(name ?? "").trim() || "Programme", startDate, end.toISOString().slice(0, 10), program.id);
    }
    revalidatePath("/admin");
    return program.id;
  });
}

// ---- Events on the plan, and the coach's own categories for them.
export type EventInput = { kind?: string | null; title: string; start: string; end?: string | null; note?: string | null; /** Repeating on these weekdays (19 Oct); lib/eventRepeat.ts. */ repeat?: { days: number[]; until: string | null } | null };

export async function addClientEventAction(clientId: number, v: EventInput, onceKey?: string) {
  if (!(await coachForClient(Number(clientId)))) return null;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the event the first made.
  return once(`addClientEventAction:${Number(clientId)}`, onceKeyOf(onceKey), () => {
    const row = addClientEvent(Number(clientId), v);
    noteChange(Number(clientId), `Added to your calendar: ${v.title}`, { tab: "home", label: "See it", key: `event:${v.title}`, ref: row?.id });
    revalidatePath("/admin");
    return row?.id ?? null;
  });
}

export async function updateClientEventAction(clientId: number, eventId: number, v: EventInput) {
  if (!(await coachForClient(Number(clientId)))) return;
  updateClientEvent(Number(clientId), Number(eventId), v);
  revalidatePath("/admin");
}

export async function deleteClientEventAction(clientId: number, eventId: number) {
  if (!(await coachForClient(Number(clientId)))) return;
  deleteClientEvent(Number(clientId), Number(eventId));
  revalidatePath("/admin");
}

// ---- Weight goals (2 Nov, Alex): a weight by a date; the coach sets any, the client their own. A save answers with
// the goal's id, or why it could not be saved, for the screen to say.
export type WeightGoalSaved = { id: number } | { error: WeightGoalRefusal };
// The client reads dates as words, `20 Sep` as everywhere in their app (never the locale's `Sept`).
const GOAL_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const goalWords = (clientId: number, kg: number, byDate: string) => `${goalWeightText(kg, askedWeightUnit(clientId))} by ${Number(byDate.slice(8, 10))} ${GOAL_MONTHS[Number(byDate.slice(5, 7)) - 1]}`;

export async function saveWeightGoalAction(clientId: number, v: WeightGoalFields, goalId?: number, onceKey?: string): Promise<WeightGoalSaved | null> {
  const coach = await coachForClient(Number(clientId));
  if (!coach) return null;
  // The client's weigh-ins first (quest 9): a new goal starts at the latest.
  const ck = await fetchClientCheckIns(Number(clientId), "action.weightGoal");
  // Taken once (6 Nov, one-time key): a new goal sent again after a dropped signal answers the goal the first made,
  // never "one is running already". A change needs none, it lands in the same place.
  return once(`saveWeightGoalAction:${Number(clientId)}`, goalId == null ? onceKeyOf(onceKey) : null, (): WeightGoalSaved => {
    const row = saveWeightGoal(ck, Number(clientId), v, { who: "coach", userId: coach.id }, goalId == null ? undefined : Number(goalId));
    if (typeof row === "string") return { error: row };
    // The client hears of it, landing on the goal (a new one rings; a change rewrites today's note).
    noteChange(Number(clientId), `${goalId == null ? "Set a weight goal" : "Changed your weight goal"}: ${goalWords(Number(clientId), row.target_kg, row.by_date)}`, { tab: "home", label: "See it", key: `weight-goal:${row.id}`, ref: row.id, push: goalId == null, replace: true });
    revalidatePath("/admin");
    revalidatePath("/client");
    return { id: row.id };
  });
}

export async function deleteWeightGoalAction(clientId: number, goalId: number) {
  if (!(await coachForClient(Number(clientId)))) return;
  removeWeightGoal(Number(clientId), Number(goalId));
  revalidatePath("/admin");
  revalidatePath("/client");
}

// The client sees their goals and where they stand, and sets none (2 Nov, Alex: "only coaches are able to add, edit
// and delete weight goals"): there is no client action for them.

/** A category of the coach's own; answers with its id as the events store it ("c12"). */
// The client's own events, from their Home (7 Oct): added as theirs, and only
// theirs can be changed or taken away; the coach's stay the coach's.
// Access, not requireClient (9 Oct): a coach previewing the client's app acts
// as the client here, and requireClient's redirect was throwing them to the
// login page from inside the sheet.
export async function clientAddEventAction(clientId: number, v: EventInput, onceKey?: string) {
  if (!(await canAccessClient(Number(clientId)))) return null;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the event the first made.
  return once(`clientAddEventAction:${Number(clientId)}`, onceKeyOf(onceKey), async () => {
    const row = addClientEvent(Number(clientId), v, "client");
    // The coach hears of it (27 Oct, Alex: "more like a notification", not something owed): a push, and Activity lists
    // it. Not when a coach previews the app.
    if (row && (await getSessionUser())?.role === "client") {
      const first = (getClient(Number(clientId))?.name ?? "A client").trim().split(/\s+/)[0];
      const when = !v.end || v.start === v.end ? dayMonth(v.start) : `${dayMonth(v.start)} – ${dayMonth(v.end)}`;
      pushCoachNews(Number(clientId), { title: `${first} added an event`, body: `${v.title} | ${when}`, url: `/clients/${clientId}/plan`, tag: `event:${row.id}` });
    }
    revalidatePath("/admin");
    revalidatePath("/client");
    return row?.id ?? null;
  });
}
export async function clientUpdateEventAction(clientId: number, eventId: number, v: EventInput) {
  if (!(await canAccessClient(Number(clientId)))) return;
  if (!clientOwnsEvent(Number(clientId), Number(eventId))) return;
  updateClientEvent(Number(clientId), Number(eventId), v);
  revalidatePath("/admin");
  revalidatePath("/client");
}
export async function clientDeleteEventAction(clientId: number, eventId: number) {
  if (!(await canAccessClient(Number(clientId)))) return;
  if (!clientOwnsEvent(Number(clientId), Number(eventId))) return;
  deleteClientEvent(Number(clientId), Number(eventId));
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function addEventCategoryAction(label: string, color: string) {
  const coach = await requireCoach();
  const row = addEventCategory(coach.id, String(label ?? ""), String(color ?? ""));
  revalidatePath("/admin");
  return row ? `c${row.id}` : null;
}

export async function updateEventCategoryAction(id: string, label: string, color: string) {
  const coach = await requireCoach();
  updateEventCategory(coach.id, Number(String(id).replace(/^c/, "")), String(label ?? ""), String(color ?? ""));
  revalidatePath("/admin");
}

export async function deleteEventCategoryAction(id: string) {
  const coach = await requireCoach();
  deleteEventCategory(coach.id, Number(String(id).replace(/^c/, "")));
  revalidatePath("/admin");
}

// ---- The coach's own messages, after sending: reword, re-point, pin, take back.
// All coach-only; the client's side of the chat is theirs to keep.
async function coachOn(clientId: number) {
  const id = await requireClientAccess(Number(clientId));
  const user = await getSessionUser();
  return id && user?.role === "coach" ? id : null;
}
// The chat screens pass quiet: they ask for their own thread after each of
// these, and a page read on top sent the whole page back (chatSaved).
const bothSides = (quiet?: boolean) => chatSaved(quiet === true);

export async function editChatMessageAction(clientId: number, messageId: number, text: string, quiet = false) {
  const id = await coachOn(clientId);
  if (!id) return;
  await editChatMessage(id, Number(messageId), String(text ?? ""));
  bothSides(quiet);
}

export async function deleteChatMessageAction(clientId: number, messageId: number, quiet = false) {
  const id = await coachOn(clientId);
  if (!id) return;
  // Its photo, video or file goes with it (21 Oct: it stayed at its address).
  await deleteUpload(await deleteChatMessage(id, Number(messageId)));
  bothSides(quiet);
}

// The client app's chat: whoever is signed in edits or deletes their OWN
// messages only. A coach previewing the app acts on the coach's; the client
// on theirs. Who you are comes from the session, never from the page.
export async function editMyChatMessageAction(clientId: number, messageId: number, text: string, quiet = false) {
  const id = await requireClientAccess(Number(clientId));
  if (!id) return;
  const user = await getSessionUser();
  if (user?.role === "coach") await editChatMessage(id, Number(messageId), String(text ?? ""));
  else await editClientChatMessage(id, Number(messageId), String(text ?? ""));
  bothSides(quiet);
}

export async function deleteMyChatMessageAction(clientId: number, messageId: number, quiet = false) {
  const id = await requireClientAccess(Number(clientId));
  if (!id) return;
  const user = await getSessionUser();
  await deleteUpload(await (user?.role === "coach" ? deleteChatMessage(id, Number(messageId)) : deleteClientChatMessage(id, Number(messageId))));
  bothSides(quiet);
}

/** A link on a sent message: one that parses and the client can open, or null to take it off. */
export async function setMessageLinkAction(clientId: number, messageId: number, raw: string | null, quiet = false) {
  const id = await coachOn(clientId);
  if (!id) return;
  let link: MessageLink | null = null;
  if (raw) {
    try {
      link = parseMessageLink(JSON.parse(raw));
    } catch {
      link = null;
    }
    const food = link?.kind === "food" && link.meal ? await fetchClientFood(id, "action.setLink", { dates: [link.date] }) : noFoodRows("action.setLink");
    if (!link || describeMessageLink(food, id, link).gone) return;
  }
  await setChatMessageLink(id, Number(messageId), link);
  bothSides(quiet);
}

// Taking a message off the top: the coach or the client, either may (only
// the coach pins).
export async function unpinMessageAction(clientId: number, messageId: number, quiet = false) {
  const id = await requireClientAccess(Number(clientId));
  if (!id) return;
  await setChatMessagePinned(id, Number(messageId), false);
  bothSides(quiet);
}

export async function pinMessageAction(clientId: number, messageId: number, pinned: boolean, quiet = false) {
  const id = await coachOn(clientId);
  if (!id) return;
  await setChatMessagePinned(id, Number(messageId), !!pinned);
  bothSides(quiet);
}

// The coach taking back a comment on a meal (a wrong meal, a typo): it goes
// from the client's diary, their messages and their notifications.
export async function removeMealCommentAction(clientId: number, messageId: number) {
  const id = await requireClientAccess(clientId);
  const user = await getSessionUser();
  if (!id || user?.role !== "coach") return;
  await removeMealComment(id, messageId);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function editMealCommentAction(clientId: number, messageId: number, text: string) {
  const id = await requireClientAccess(clientId);
  const user = await getSessionUser();
  if (!id || user?.role !== "coach") return;
  await editMealComment(id, messageId, String(text).slice(0, 1000));
  revalidatePath("/admin");
  revalidatePath("/client");
}

// Called straight from the notification row rather than through a form —
// tapping one both marks it read and navigates, and a form that unmounts as
// the view changes is a bad place to be mid-submit.
export async function markNotificationReadAction(id: number) {
  if (!id || (await coachLooking())) return;
  const owner = await fetchNoteOwner(id, "action.markRead");
  if (owner == null || !(await canAccessClient(owner))) return;
  markNotificationRead(id, owner);
  revalidatePath("/client");
}

export async function markCoachNotesReadAction(clientId: number) {
  if (await coachLooking()) return;
  const id = await requireClientAccess(clientId);
  if (!id) return;
  markCoachNotesRead(id);
  revalidatePath("/client");
}

export async function markAllNotificationsReadAction(formData: FormData) {
  if (await coachLooking()) return;
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  if (!clientId) return;
  markAllNotificationsRead(clientId);
  revalidatePath("/client");
}

// Coach-side switch for whether a metric/measurement column is deployed to
// the client's check-in screen. History is untouched either way — hiding a
// metric stops it being asked for, it doesn't delete what's already logged.
export async function setMetricVisibleAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!id || !(await coachForClient(clientIdForMetricDefinition(id)))) return;
  setMetricVisibleToClient(id, formData.get("visible") === "true");
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function setMeasurementFieldVisibleAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!id || !(await coachForClient(clientIdForMeasurementField(id)))) return;
  setMeasurementFieldVisibleToClient(id, formData.get("visible") === "true");
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function setClientPreferenceAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const key = String(formData.get("key"));
  if (key !== "coach_notes" && key !== "checkin_reminders" && key !== "weekly_digest") return;
  const value = formData.get("value") === "true";
  setClientPreference(clientId, key, value);
  revalidatePath("/client");
}

export async function setClientUnitsAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const units = String(formData.get("units"));
  if (units !== "metric" && units !== "imperial") return;
  setClientUnits(clientId, units);
  revalidatePath("/client");
}

/**
 * Client-side: clears the unread dot when the athlete first opens a coach's
 * note on an exercise. Reachable from the client app, so it resolves the
 * owning client from the assignment and checks the session can touch it.
 */
// The three demo-video actions return a message on failure rather than
// throwing or returning void. The dialog closes on null and shows the string
// otherwise — an upload that silently did nothing would look like it worked
// until the coach reopened the chip.

export async function setDemoUrlAction(formData: FormData): Promise<string | null> {
  const assignmentId = Number(formData.get("assignmentId"));
  if (!(await coachForClient(getClientIdForAssignment(assignmentId)))) return "That exercise no longer exists.";
  const url = String(formData.get("demoUrl") || "").trim();
  if (!url) return "Paste a link first.";
  // Only ever a link the browser will actually open. Without this, a pasted
  // "javascript:" or "data:" string becomes an anchor href on the client's
  // own screen.
  if (!/^https?:\/\//i.test(url)) return "That needs to start with http:// or https://";
  setAssignmentDemoUrl(assignmentId, url);
  revalidatePath("/admin");
  revalidatePath("/client");
  return null;
}

// The same for an exercise by itself: the demo is the exercise's (the
// library's), so an exercise just added to a session, not applied yet, can
// have one too. Uploads by exercise are uploadExerciseVideoAction.
export async function setExerciseDemoLinkAction(formData: FormData): Promise<string | null> {
  const coach = await requireCoach();
  const exerciseId = Number(formData.get("exerciseId"));
  if (!exerciseId || !coachOwnsExercise(coach.id, exerciseId)) return "That exercise no longer exists.";
  const url = String(formData.get("demoUrl") || "").trim();
  if (!url) return "Paste a link first.";
  // A web link, or one of the coach's own uploaded clips (Your videos in the demo dialog hands over its path).
  const ownClip = listCoachVideos(coach.id).some((v) => v.path === url);
  if (!ownClip && !/^https?:\/\//i.test(url)) return "That needs to start with http:// or https://";
  const variationId = Number(formData.get("variationId"));
  if (variationId > 0) setExerciseVariationVideo(exerciseId, variationId, url);
  else setExerciseVideoUrl(exerciseId, url);
  revalidatePath("/admin");
  revalidatePath("/client");
  return null;
}

export async function clearExerciseDemoAction(formData: FormData) {
  const coach = await requireCoach();
  const exerciseId = Number(formData.get("exerciseId"));
  if (!exerciseId || !coachOwnsExercise(coach.id, exerciseId)) return;
  const variationId = Number(formData.get("variationId"));
  if (variationId > 0) setExerciseVariationVideo(exerciseId, variationId, null);
  else setExerciseVideoUrl(exerciseId, null);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function clearDemoAction(formData: FormData) {
  const assignmentId = Number(formData.get("assignmentId"));
  const coach = await coachForClient(getClientIdForAssignment(assignmentId));
  if (!coach) return;
  const exerciseId = getExerciseIdForAssignment(assignmentId);
  if (exerciseId != null && coachOwnsExercise(coach.id, exerciseId)) setExerciseVideoUrl(exerciseId, null);
  setAssignmentDemoUrl(assignmentId, "");
  revalidatePath("/admin");
  revalidatePath("/client");
}

// 128MB, /api/upload's cap for a video (lib/streamUpload.ts). Checked here
// as well because the upload only refuses the request — this is what turns
// that into a sentence the coach can read.
const MAX_DEMO_BYTES = UPLOAD_CAPS.video;

/** A demo clip sent ahead to /api/upload (4 Nov, Alex: memory): the handle, or why not, in the words it always had. */
async function takeDemoUpload(formData: FormData): Promise<StagedUpload | string> {
  const up = await takeUpload(formData, null, ["video"]);
  if (!up) return "Choose a file first.";
  const refuse = (why: string) => (discardUpload(up), why);
  if (up.size > MAX_DEMO_BYTES) return refuse(`That file is ${(up.size / 1024 / 1024).toFixed(0)}MB. The limit is 128MB. Trim the clip and try again.`);
  if (!up.type.startsWith("video/")) return refuse("That doesn't look like a video file.");
  return up;
}

export async function uploadDemoVideoAction(formData: FormData): Promise<string | null> {
  const assignmentId = Number(formData.get("assignmentId"));

  // The client comes from the assignment, not from the form, and must be one
  // of this coach's; the clip lands on the coach's own library exercise.
  const coach = await coachForClient(getClientIdForAssignment(assignmentId));
  if (!coach) return (discardUpload(await takeUpload(formData, null, ["video"])), "That exercise no longer exists.");

  const up = await takeDemoUpload(formData);
  if (typeof up === "string") return up;

  // Stored against the exercise itself, so every client who is prescribed
  // it gets the same clip. clientId is still checked above so a stale form
  // can't upload against a deleted prescription.
  const exerciseId = getExerciseIdForAssignment(assignmentId);
  if (exerciseId == null || !coachOwnsExercise(coach.id, exerciseId)) return (discardUpload(up), "That exercise no longer exists.");
  // Written by the query as an empty file, the upload then moved onto it and streamed to the bucket.
  const publicPath = saveLibraryVideoUpload(exerciseId, EMPTY, up.type);
  await putUploadFromDisk(publicPath, placeUpload(up, publicPath), up.type);
  setExerciseVideoUrl(exerciseId, publicPath);
  setAssignmentDemoUrl(assignmentId, "");
  revalidatePath("/admin");
  revalidatePath("/client");
  return null;
}

export async function setCardioColumnVisibleAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  setCardioColumnVisible(clientId, String(formData.get("key") || ""), formData.get("visible") === "true");
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function setBuiltinColumnVisibleAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const key = String(formData.get("key") || "");
  const visible = formData.get("visible") === "true";
  setBuiltinColumnVisible(clientId, key, visible);
  revalidatePath("/admin");
  revalidatePath("/client");
}

// The client ticks a cardio entry off (or back on). Same ownership rule as
// logging a set: the entry says whose it is, the session says who may write.
/** The client did another cardio instead: what they did. It ticks the entry off too (setCardioSwap). */
export async function swapCardioAction(entryId: number, name: string) {
  const owner = getClientIdForCardio(Number(entryId));
  if (owner == null || !(await canAccessClient(owner))) return;
  await setCardioSwap(Number(entryId), String(name ?? ""));
  revalidatePath("/client");
  revalidatePath("/admin");
}

/** Takes a cardio swap back; the tick stays until the client undoes it. */
export async function clearCardioSwapAction(entryId: number) {
  const owner = getClientIdForCardio(Number(entryId));
  if (owner == null || !(await canAccessClient(owner))) return;
  await setCardioSwap(Number(entryId), null);
  revalidatePath("/client");
  revalidatePath("/admin");
}

/** The coach's alternatives for a cardio (its row on Training): names, each with an optional note. */
export async function setCardioAlternativesAction(entryId: number, list: { name: string; note: string }[]) {
  const owner = getClientIdForCardio(Number(entryId));
  if (owner == null || !(await coachForClient(owner))) return;
  setCardioAlternatives(Number(entryId), Array.isArray(list) ? list.map((x) => ({ name: String(x?.name ?? ""), note: typeof x?.note === "string" ? x.note : null })) : []);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function setCardioDoneAction(entryId: number, done: boolean) {
  if (!entryId) return;
  const owner = getClientIdForCardio(entryId);
  if (owner == null || !(await canAccessClient(owner))) return;
  await setCardioDone(entryId, done);
  revalidatePath("/client");
  revalidatePath("/admin");
}

export async function markExerciseNoteReadAction(assignmentId: number) {
  if (!assignmentId || (await coachLooking())) return;
  const owner = getClientIdForAssignment(assignmentId);
  if (owner == null || !(await canAccessClient(owner))) return;
  markExerciseNoteRead(assignmentId);
  revalidatePath("/client");
}

// Deletes the client and everything attached to them. The confirm lives in
// the UI (ConfirmDeleteButton); this trusts that the coach meant it.
export async function deleteClientAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  // Their files and push devices too, not only the rows.
  await eraseClient(clientId, { selfDeleted: false });
  revalidatePath("/admin");
  revalidatePath("/client");
  redirect("/admin");
}

// Needs you → Mark as read (12 Oct): the item leaves Home, the Feed and the rail.
export async function dismissHomeActionAction(clientId: number, actionId: string | string[]) {
  if (!(await coachForClient(Number(clientId)))) return;
  const chat = await fetchCoachChatOfClient(Number(clientId), "action.dismissHome");
  dismissHomeAction(Number(clientId), Array.isArray(actionId) ? actionId.map(String) : String(actionId), chat, await fetchCoachFoodOfClient(Number(clientId), "action.dismissHome"), await fetchCoachCheckInsOfClient(Number(clientId), "action.dismissHome"), await setsOfClient(Number(clientId)));
  revalidatePath("/admin");
}

// Keeping up → what counts for this client (12 Oct).
export async function setEngagementPartsAction(clientId: number, ids: string[]) {
  if (!(await coachForClient(Number(clientId)))) return;
  setEngagementParts(Number(clientId), Array.isArray(ids) ? ids.map(String) : []);
  revalidatePath("/admin");
}

// The media review (12 Oct): a text reply, and a recorded form review whose
// file is already up through /api/video-reply.
// Each lands in the chat as a message, so each is taken once (6 Nov, one-time key): sent again after a dropped signal,
// it posts no second message.
// A written reply on a photo carries the photo back (16 Nov, Alex: "the client will get the pic sent back with the
// comment of the coach"): the browser flattens the coach's drawing into it and sends it ahead to /api/upload; `upload`
// is its handle. Kept as a fitted photo (fitPhoto), filed as the reply's file ("photo"), and in the chat with the words.
export async function replyToMediaAction(id: number, text: string, onceKey?: string, upload?: string | null): Promise<boolean> {
  const owner = Number.isInteger(id) ? getClientIdForVideoRequest(id) : null;
  const coach = await coachForClient(owner);
  if (owner == null || !coach) return false;
  return once(`replyToMediaAction:${id}`, onceKeyOf(onceKey), async () => {
    if (!String(text ?? "").trim()) return false;
    let withPicture = false;
    if (upload) {
      const up = claimUpload(upload, { userId: coach.id, clientId: owner, kinds: ["media"] });
      // Thrown, not answered: a failure is never kept against the key, so Send again tries again.
      if (!up) throw new Error("The picture did not come through.");
      if (!up.type.startsWith("image/")) {
        discardUpload(up);
        throw new Error("That isn't a picture.");
      }
      const original = fs.readFileSync(up.file);
      discardUpload(up);
      const fitted = await fitPhoto(original);
      const bytes = fitted?.bytes ?? original;
      const type = fitted?.type ?? "image/jpeg";
      const target = videoReplyTarget(id, type === "image/png" ? "png" : "jpg");
      if (!target) throw new Error("No reply to file the picture under.");
      fs.mkdirSync(target.dir, { recursive: true });
      fs.writeFileSync(target.filePath, bytes);
      await putUpload(target.publicPath, bytes, type);
      const previous = setVideoReplyFile(id, target.publicPath, "photo");
      // The one it replaces goes, unless the chat still shows it (as a recorded review's, videoReplyUpload.ts).
      if (previous && !(await chatUsesFile(previous))) await deleteUpload(previous);
      // Its small copies now, so the client's chat and sheet draw it at once.
      afterResponse(() => prepareChatMedia(target.publicPath, "image", bytes));
      withPicture = true;
    }
    // With CHAT_STORE=pg the chat message carries a key of its own, so a retry after a crash between the two never posts it twice.
    const ok = await replyToMedia(id, String(text ?? ""), withPicture, chatOnceKeyOf("chatReplyMedia", id, onceKey));
    // A failure is thrown, never kept against the key (a plain false would answer every retry of these words).
    if (!ok) throw new Error("The reply did not save.");
    revalidatePath("/admin");
    revalidatePath("/client");
    return ok;
  });
}

/** The client's face and full name for the media review's head (16 Nov, Alex: Training opened it with an initial for a
    client who has a photo, as it hands over none), and the coach's own face for "You asked" (17 Nov, Alex). */
export async function mediaReviewClientAction(id: number): Promise<{ name: string; avatarPath: string | null; coachName: string; coachAvatarPath: string | null } | null> {
  const owner = Number.isInteger(id) ? getClientIdForVideoRequest(id) : null;
  if (owner == null || !(await coachForClientOpen(owner))) return null;
  const c = getClient(owner);
  return c ? { name: c.name, avatarPath: c.avatar_path ?? null, coachName: getCoachDisplayName(owner), coachAvatarPath: getCoachAvatarPath(owner) } : null;
}
export async function sendFormReviewAction(id: number, message: string, meta: { durationMs: number; annotations: number }, onceKey?: string): Promise<boolean> {
  if (!Number.isInteger(id) || !(await coachForClient(getClientIdForVideoRequest(id)))) return false;
  return once(`sendFormReviewAction:${id}`, onceKeyOf(onceKey), async () => {
    const ok = await sendFormReview(id, String(message ?? ""), { durationMs: Number(meta?.durationMs), annotations: Number(meta?.annotations) }, chatOnceKeyOf("chatFormReview", id, onceKey));
    // The clip's size and preview onto its chat message, from the frame made as it came in (videoReplyUpload.ts).
    const clip = ok ? getData().video_requests.find((r) => r.id === id)?.reply_file_path : null;
    if (clip) afterResponse(() => prepareChatMedia(clip, "video"));
    revalidatePath("/admin");
    revalidatePath("/client");
    return ok;
  });
}

// The redesign's Delete client (12 Oct), from the Details dialog on Home:
// the coach types the client's name to confirm, checked here as well. Their
// invoices stay, carrying their name, as on a self-delete. No redirect: the
// page moves on to the Feed itself. Returns an error to show, or null.
export async function deleteClientConfirmedAction(clientId: number, typedName: string): Promise<string | null> {
  if (!(await coachForClient(clientId))) return "That client is not yours.";
  const client = getClient(clientId);
  if (!client) return "That client no longer exists.";
  if (typedName.trim().toLowerCase() !== client.name.trim().toLowerCase()) return "The name does not match.";
  await eraseClient(clientId, { selfDeleted: false, keepInvoices: true });
  revalidatePath("/admin");
  revalidatePath("/client");
  return null;
}

// Removes one week from a programme; later weeks move up. The confirm is in
// the rail's dialog. Live and past weeks of a deployed programme are refused
// here too, not just hidden in the UI, so a stale form can't delete history.
export async function removeProgramWeekAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  if (!(await coachForClient(clientId))) return;
  const programId = Number(formData.get("programId"));
  const week = Number(formData.get("week"));
  const program = listPrograms(clientId).find((p) => p.id === programId);
  if (!program || !week) return;
  // A week with logged sets is training history; it never goes from here. Read and removed in one go on the client's
  // sets (with SETS_STORE=pg under their lock, so a set logged meanwhile is seen: withClientSetsLocked).
  const gone = await withClientSetsLocked("action.training", clientId, (sr) => {
    if (programLoggedWeekIndexes(sr, programId).includes(week)) return false;
    removeProgramWeek(sr, programId, week);
    return true;
  });
  if (!gone) return;
  revalidatePath("/admin");
  revalidatePath("/client");
}

// Name-only save, fired when the coach leaves the Name field on the client
// card, so the rail and panel header update straight away even if the rest
// of the card is never saved. Blank names are ignored, same as the full save.
export async function renameClientAction(clientId: number, name: string) {
  const trimmed = name.trim();
  if (!trimmed || !(await coachForClient(clientId))) return;
  renameClient(clientId, trimmed);
  revalidatePath("/admin");
  revalidatePath("/client");
}

// Daily / Weekly / Monthly toggle on a check-in column row.
export async function setMetricCadenceAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!(await coachForClient(clientIdForMetricDefinition(id)))) return;
  const raw = String(formData.get("frequency") ?? "");
  if (raw !== "daily" && raw !== "weekly" && raw !== "monthly") return;
  setMetricCadence(id, raw);
  revalidatePath("/admin");
  revalidatePath("/client");
}

// An entry made from the calendar's day panel: a client meeting when a
// client is chosen, otherwise the coach's own block of time. Lands back on
// the same day in the calendar.
export async function addCalendarEventAction(formData: FormData) {
  const coach = await requireCoach();
  const date = String(formData.get("date") || "");
  const time = String(formData.get("time") || "");
  const duration = Number(formData.get("durationMinutes")) || undefined;
  const topic = String(formData.get("topic") || "").trim();
  const rawClient = String(formData.get("clientId") || "");
  const clientId = rawClient ? Number(rawClient) : null;
  if (!date || !time) return;
  // A client meeting only for one of this coach's clients; otherwise a block
  // on this coach's own calendar.
  if (clientId != null && !(await coachForClient(clientId))) return;
  addMeeting(clientId, date, time, topic, duration, null, coach.id);
  if (clientId) {
    logCoachActivity(clientId, topic ? `Scheduled a meeting: "${topic}"` : "Scheduled a new meeting", {
      kind: "general",
      push: true,
      actionTab: "home",
      actionLabel: "View schedule",
      actionRef: listMeetings(clientId).filter((m) => m.status === "scheduled").sort((a, b) => b.id - a.id)[0]?.id,
    });
  }
  revalidatePath("/admin");
  revalidatePath("/client");
  // Back to the Calendar (the redesign's since 25 Sep), on the day it went into.
  redirect(`/calendar?month=${date.slice(0, 7)}&day=${date}`);
}

// The redesign's Calendar dialog: the same entry with a category, a note
// (the coach-only prep notes) and all day. Called from the client, which
// refreshes; answers with the entry's id.
export async function addCalendarEntryAction(v: CalendarEntryInput, onceKey?: string) {
  const coach = await requireCoach();
  // Only a Client call or Training takes a client (23 Oct, Alex); any other entry is the coach's own, whatever is sent.
  const clientId = v.clientId == null || !takesClient(v.category) ? null : Number(v.clientId);
  if (clientId != null && !(await coachForClient(clientId))) return null;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the entry the first made.
  return once(`addCalendarEntryAction:${coach.id}`, onceKeyOf(onceKey), () => {
    const id = addCalendarEntry(coach.id, { ...v, clientId });
    // The client hears of a call; a training session with them stays on the coach's Calendar.
    if (id != null && clientId != null && isClientCall(v.category)) {
      const topic = String(v.topic ?? "").trim();
      logCoachActivity(clientId, topic ? `Scheduled a meeting: "${topic}"` : "Scheduled a new meeting", { kind: "general", push: true, actionTab: "home", actionLabel: "View schedule", actionRef: id });
    }
    revalidatePath("/admin");
    revalidatePath("/client");
    return id;
  });
}

export async function updateCalendarEntryAction(id: number, v: CalendarEntryInput) {
  const coach = await requireCoach();
  // Only a Client call or Training takes a client (23 Oct, Alex): one switched to another category loses it.
  const clientId = v.clientId == null || !takesClient(v.category) ? null : Number(v.clientId);
  if (!coachOwnsMeeting(coach.id, Number(id))) return;
  if (clientId != null && !(await coachForClient(clientId))) return;
  // The entry as it stood, in the timezone the new time was typed in, so an
  // unchanged call seen from another timezone doesn't count as moved.
  const stored = getCalendarEntry(Number(id));
  const before = stored && stored.time && !stored.all_day && v.tz && isTimezone(String(v.tz)) ? { ...stored, ...inZone(stored.date, stored.time, stored.tz || SERVER_TZ, String(v.tz)) } : stored;
  updateCalendarEntry(coach.id, Number(id), { ...v, clientId });
  // The client hears when their call moves, not when the coach's note or colour changes. Only calls are theirs to hear
  // of: one that stops being their call (another client, another category) is cancelled for them.
  const wasCallOf = before && before.client_id != null && isClientCall(before.category) ? before.client_id : null;
  const callOf = clientId != null && isClientCall(v.category) ? clientId : null;
  if (wasCallOf != null && wasCallOf !== callOf) {
    // Its booking unread goes; booked under two minutes ago, nothing is sent (22 Nov, callNotes.ts).
    if ((await dropUnreadBookings(wasCallOf, [Number(id)])) !== "fresh") noteChange(wasCallOf, "Cancelled your call", { tab: "home", label: "See your meetings", key: `meeting-cancel:${id}`, ref: Number(id), push: true });
  }
  if (callOf != null && before && wasCallOf !== callOf) {
    // New to this client's screens: as a call added.
    const topic = String(v.topic ?? "").trim();
    logCoachActivity(callOf, topic ? `Scheduled a meeting: "${topic}"` : "Scheduled a new meeting", { kind: "general", push: true, actionTab: "home", actionLabel: "View schedule", actionRef: Number(id) });
  } else if (callOf != null && before && (before.date !== v.date || before.time !== (v.allDay ? "" : v.time))) {
    noteChange(callOf, "Moved your call", { tab: "home", label: "See your meetings", key: `meeting-move:${id}`, ref: Number(id), push: true });
  }
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function removeCalendarEntryAction(id: number) {
  const coach = await requireCoach();
  if (!coachOwnsMeeting(coach.id, Number(id))) return;
  // Only a call was ever on the client's screens, so only a call is cancelled for them.
  const stored = getCalendarEntry(Number(id));
  const meetingClient = stored && isClientCall(stored.category) ? stored.client_id : null;
  // Its booking unread goes; booked under two minutes ago, the cancellation is not sent either (22 Nov, callNotes.ts).
  const booking = await dropUnreadBookings(meetingClient, [Number(id)]);
  removeMeeting(Number(id));
  if (booking !== "fresh") noteChange(meetingClient, "Cancelled your call", { tab: "home", label: "See your meetings", key: `meeting-cancel:${id}`, ref: Number(id), push: true });
  revalidatePath("/admin");
  revalidatePath("/client");
}

/** A Calendar category of the coach's own; answers with its id ("c12"). Rename and remove are the Plan's actions. */
export async function addCalendarCategoryAction(label: string, color: string) {
  const coach = await requireCoach();
  const row = addEventCategory(coach.id, String(label ?? ""), String(color ?? ""), "calendar");
  revalidatePath("/admin");
  return row ? `c${row.id}` : null;
}

// ---- Phase timeline (coach only) ----------------------------------------

function readPhaseForm(formData: FormData) {
  const trackRaw = String(formData.get("track") ?? "");
  const track = PHASE_TRACKS.find((t) => t.id === trackRaw)?.id ?? null;
  const name = String(formData.get("name") ?? "").trim();
  const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
  // A form may send the first and last day (firstDay, lastDay) or any day of
  // the first and last week (start, end); either way the phase snaps to whole
  // Monday-to-Sunday weeks (21 Oct, Alex: every track, see phaseSpanFor), its
  // last week the one its last day falls in, so nothing is cut short.
  const firstDay = String(formData.get("firstDay") ?? "");
  const lastDay = String(formData.get("lastDay") ?? "");
  if (track && name && isDate(firstDay) && isDate(lastDay)) return { track, name, start: firstDay, end: lastDay };
  const start = String(formData.get("start") ?? "");
  const end = String(formData.get("end") ?? "");
  if (!track || !name || !isDate(start) || !isDate(end)) return null;
  return { track, name, start, end };
}

// No end, or back to its dates (26 Oct): only when the form says ("openEnded"), so other forms leave it be.
async function openEndedFrom(id: number, fields: { track: PhaseTrack; start: string }, formData: FormData) {
  const open = formData.get("openEnded");
  if (open !== "1" && open !== "0") return;
  if (open === "1") endOpenPhaseBefore(await setsOfClient(getClientIdForPhase(id)), getClientIdForPhase(id) ?? 0, fields.track, fields.start, id);
  await setPhaseOpenEnded(id, open === "1");
}

// The phase dialog posts its objectives as repeated "objectives" fields, and
// "objectivesSent" so a form without the list leaves them as they are.
// Phase goals off (23 Oct, Alex: To focus on replaces them): the stored ones stay as they are.
function saveObjectivesFrom(phaseId: number, formData: FormData) {
  if (!FEATURES.phaseGoals || formData.get("objectivesSent") !== "1") return;
  setPhaseObjectives(phaseId, formData.getAll("objectives").map(String));
}

export async function addClientPhaseAction(formData: FormData): Promise<{ phaseId: number; programId: number | null } | null> {
  const clientId = Number(formData.get("clientId"));
  const fields = readPhaseForm(formData);
  if (!fields || !(await coachForClient(clientId))) return null;
  const rawProgram = String(formData.get("programId") ?? "");
  // Only one of this client's own programmes can be linked.
  const programId = /^\d+$/.test(rawProgram) && getClientIdForProgram(Number(rawProgram)) === clientId ? Number(rawProgram) : null;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the phase the first made.
  const sr = await setsOfClient(clientId);
  const made = await once(`addClientPhaseAction:${clientId}`, onceKeyOf(formData), async () => {
    // A running phase with no end on this track ends the week before (26 Oct).
    endOpenPhaseBefore(sr, clientId, fields.track, fields.start);
    const added = addClientPhase(sr, clientId, fields.track, fields.name, fields.start, fields.end, programId);
    saveObjectivesFrom(added.id, formData);
    // Its weeks filled in before the answer (and before the lock looks at it), as before the sets' door.
    if (formData.get("openEnded") === "1") await setPhaseOpenEnded(added.id, true);
    revalidatePath("/admin");
    revalidatePath("/client");
    return { phaseId: added.id, programId: added.program_id ?? null };
  });
  // Linked to a programme already out, it can be live at once: a client still locked opens (19 Nov, appLock.ts).
  await openAppIfPhaseLive(clientId);
  return made;
}

/**
 * A phase pasted on its track's timeline (28 Nov, Alex: "copy paste a phase… fully copy the components of the phases";
 * A of docs/boards/phase-copy-mockup.html): a whole copy as a new draft from the week of `start`, as long as the original,
 * named "{name} (copy)" (copyPhaseAt: a training phase's programme with every week, session, row and figure as the coach
 * set it, a nutrition phase's targets, a lifestyle phase's metrics, and its note, objectives and cover). The client's
 * coach only. Refused with a short fact (`Overlaps Hypertrophy block, 23/11 – 20/12.`) when it would sit over another
 * phase on that track. Taken once: sent again after a dropped signal, it answers the copy the first made.
 */
export async function copyPhaseToAction(phaseId: number, start: string, onceKey?: string): Promise<{ phaseId: number } | { error: string }> {
  const src = getPhaseById(Number(phaseId));
  if (!src || !(await coachForClient(src.client_id))) return { error: "That phase no longer exists." };
  return once(`copyPhaseToAction:${src.client_id}`, onceKeyOf(onceKey), async () => {
    const made = await copyPhaseAt(await setsOfClient(src.client_id), src.id, String(start ?? ""));
    if (!made.ok) return { error: made.why };
    revalidatePath("/admin");
    revalidatePath("/client");
    return { phaseId: made.id };
  });
}

/** A copy from next Monday (the old Duplicate), now the same whole copy as a paste (copyPhaseAt). Null when it can't land. */
export async function duplicateClientPhaseAction(phaseId: number, onceKey?: string): Promise<number | null> {
  const nextMonday = new Date(`${weekStart(localDateStr())}T00:00:00`);
  nextMonday.setDate(nextMonday.getDate() + 7);
  const made = await copyPhaseToAction(phaseId, localDateStr(nextMonday), onceKey);
  return "phaseId" in made ? made.phaseId : null;
}

/** The draft is named, dated and sent: the last step of the same flow on every track. */
export async function schedulePhaseAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!id || !(await coachForClient(getClientIdForPhase(id)))) return;
  if (phaseEmptyReason(id)) return;
  const fields = readPhaseForm(formData);
  if (!fields) return;
  schedulePhase(await setsOfClient(getClientIdForPhase(id)), id, fields.name, fields.start, fields.end);
  saveObjectivesFrom(id, formData);
  // Its first day come, a client still locked opens (19 Nov, Alex: "first phase"; app/lib/appLock.ts).
  await openAppIfPhaseLive(getClientIdForPhase(id));
  revalidatePath("/admin");
  revalidatePath("/client");
}

// A draft out on the dates it already has: scheduled for its start week.
// (One whose week has come goes out with deployPhaseNowAction instead.)
export async function schedulePhaseOnItsDatesAction(id: number) {
  const phaseId = Number(id);
  if (!Number.isInteger(phaseId) || !(await coachForClient(getClientIdForPhase(phaseId)))) return;
  if (phaseEmptyReason(phaseId)) return;
  const phase = getPhaseById(phaseId);
  if (!phase) return;
  // Its stored dates, its last week the one its last day falls in.
  schedulePhase(await setsOfClient(getClientIdForPhase(phaseId)), phaseId, phase.name, phase.start_week, phaseLastDay(phase.end_week));
  await openAppIfPhaseLive(phase.client_id);
  revalidatePath("/admin");
  revalidatePath("/client");
}

// Straight out, no dates to pick: the phase goes live this week.
export async function deployPhaseNowAction(id: number): Promise<string | null> {
  if (!Number.isInteger(id) || !(await coachForClient(getClientIdForPhase(id)))) return "That phase no longer exists.";
  // Nothing in it yet: nothing to send, and the coach is told why (5 Oct:
  // it used to return quietly, under a "… is live" toast).
  const empty = phaseEmptyReason(id);
  if (empty) return empty;
  deployPhaseNow(await setsOfClient(getClientIdForPhase(id)), id);
  await openAppIfPhaseLive(getClientIdForPhase(id));
  revalidatePath("/admin");
  revalidatePath("/client");
  return null;
}

// The phase dialog's buttons for a draft: what was changed in the dialog is
// saved and the draft goes out, in one step — on its dates (scheduled, or
// live if its week has come), or now from this week.
/** The form action (the old phase pop-up posts to it): schedules, says nothing. */
export async function saveAndSchedulePhaseAction(formData: FormData): Promise<void> {
  await saveAndSchedulePhaseOrSayWhyAction(formData);
}

/** Scheduled, or why not: an empty phase is saved but doesn't go out (20 Oct: the Plan's toast said "scheduled" anyway). */
export async function saveAndSchedulePhaseOrSayWhyAction(formData: FormData): Promise<string | null> {
  const id = Number(formData.get("id"));
  const fields = readPhaseForm(formData);
  if (!id || !fields || !(await coachForClient(getClientIdForPhase(id)))) return "That phase no longer exists.";
  // A shortened programme keeps every week with logged sets: read and trimmed in one go (withClientSetsLocked).
  await withClientSetsLocked("action.training", getClientIdForPhase(id) ?? 0, (sr) => updateClientPhase(sr, id, fields.track, fields.name, fields.start, fields.end, formData.get("adjustProgram") === "1"));
  saveObjectivesFrom(id, formData);
  await openEndedFrom(id, fields, formData);
  // The edits are kept; an empty draft just doesn't go out, and says why (20 Oct: the toast said "scheduled" anyway).
  const empty = phaseEmptyReason(id);
  if (!empty) schedulePhase(await setsOfClient(getClientIdForPhase(id)), id, fields.name, fields.start, fields.end);
  if (!empty) await openAppIfPhaseLive(getClientIdForPhase(id));
  revalidatePath("/admin");
  revalidatePath("/client");
  return empty;
}

export async function saveAndDeployPhaseNowAction(formData: FormData): Promise<string | null> {
  const id = Number(formData.get("id"));
  const fields = readPhaseForm(formData);
  if (!id || !fields || !(await coachForClient(getClientIdForPhase(id)))) return "That phase no longer exists.";
  // A shortened programme keeps every week with logged sets: read and trimmed in one go (withClientSetsLocked).
  await withClientSetsLocked("action.training", getClientIdForPhase(id) ?? 0, (sr) => updateClientPhase(sr, id, fields.track, fields.name, fields.start, fields.end, formData.get("adjustProgram") === "1"));
  saveObjectivesFrom(id, formData);
  await openEndedFrom(id, fields, formData);
  // Saved either way; live only with something in it, and if not, why not (5 Oct).
  const empty = phaseEmptyReason(id);
  if (!empty) deployPhaseNow(await setsOfClient(getClientIdForPhase(id)), id);
  if (!empty) await openAppIfPhaseLive(getClientIdForPhase(id));
  revalidatePath("/admin");
  revalidatePath("/client");
  return empty;
}

export async function unschedulePhaseAction(id: number) {
  if (!(await coachForClient(getClientIdForPhase(Number(id))))) return;
  unschedulePhase(Number(id));
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function updateClientPhaseAction(formData: FormData) {
  const id = Number(formData.get("id"));
  const fields = readPhaseForm(formData);
  if (!id || !fields || !(await coachForClient(getClientIdForPhase(id)))) return;
  // A shortened programme keeps every week with logged sets: read and trimmed in one go (withClientSetsLocked).
  await withClientSetsLocked("action.training", getClientIdForPhase(id) ?? 0, (sr) => updateClientPhase(sr, id, fields.track, fields.name, fields.start, fields.end, formData.get("adjustProgram") === "1"));
  saveObjectivesFrom(id, formData);
  await openEndedFrom(id, fields, formData);
  // A scheduled phase moved to start this week opens a client still locked (19 Nov, appLock.ts).
  await openAppIfPhaseLive(getClientIdForPhase(id));
  revalidatePath("/admin");
  revalidatePath("/client");
}

// A phase's picture on the client's Home: an upload (already cut to 900×1200
// in the browser), a stock one, or back to the track's default.
export async function uploadPhaseCoverAction(formData: FormData) {
  const id = Number(formData.get("id"));
  const file = formData.get("file") as File | null;
  if (!id || !(await coachForClient(getClientIdForPhase(id)))) return;
  if (!file || file.size === 0 || file.size > 6 * 1024 * 1024 || !file.type.startsWith("image/")) return;
  const body = Buffer.from(await file.arrayBuffer());
  const r = savePhaseCover(id, body, file.type);
  if (!r) return;
  if (r.previous && keyOf(r.previous) !== keyOf(r.saved)) await deleteUpload(r.previous);
  await putUpload(r.saved, body, file.type);
  revalidatePath("/admin");
  revalidatePath("/client");
}

// The coach's goals for a phase, from its tab (Training, Nutrition,
// Measurements): up to three, in order, shown on the client's Home.
export async function setPhaseGoalsAction(phaseId: number, goals: string[]) {
  if (!FEATURES.phaseGoals) return;
  if (!Number.isInteger(phaseId) || !Array.isArray(goals) || !(await coachForClient(getClientIdForPhase(phaseId)))) return;
  setPhaseObjectives(phaseId, goals.map(String));
  revalidatePath("/admin");
  revalidatePath("/client");
}

// The coach's note on a phase, from its tab's Note pill (Training, and
// Lifestyle since 21 Oct): the client reads it at the top of that track's
// screen, a training note on Training, a lifestyle one on the check-in.
export async function savePhaseNoteAction(phaseId: number, text: string) {
  if (!Number.isInteger(phaseId) || !(await coachForClient(getClientIdForPhase(phaseId)))) return;
  const clientId = setPhaseClientNote(phaseId, String(text ?? ""));
  if (clientId != null && String(text ?? "").trim() && clientSeesPhase(phaseId)) {
    if (getPhaseById(phaseId)?.track === "lifestyle") noteChange(clientId, "Left a note on your check-in", { tab: "checkin", label: "Read it", key: "lifestyle-note", ref: phaseId });
    else noteChange(clientId, "Left a note on your training", { tab: "training", label: "Read it", key: "training-note", ref: phaseId });
  }
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function setPhaseCoverAction(id: number, cover: string | null) {
  if (!Number.isInteger(id) || !(await coachForClient(getClientIdForPhase(id)))) return;
  if (cover !== null && !isStockCover(cover)) return;
  await deleteUpload(setPhaseCoverPath(id, cover));
  revalidatePath("/admin");
  revalidatePath("/client");
}

// Deleting a phase deletes what it is (20 Oct, Alex): a training phase's
// programme goes with it, its weeks and sessions and anything logged on
// them (the coach was warned and ticked for that). Other tracks: the phase.
export async function deletePhaseAction(phaseId: number) {
  const id = Number(phaseId);
  if (!Number.isInteger(id) || !(await coachForClient(getClientIdForPhase(id)))) return;
  const phase = getPhaseById(id);
  if (!phase) return;
  // Read and removed in one go on the client's sets (withClientSetsLocked, as removeProgramAction).
  await withClientSetsLocked("action.training", getClientIdForPhase(id) ?? 0, (sr) => {
    if (phase.program_id) removeProgram(sr, phase.program_id);
    removeClientPhase(sr, id);
  });
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function removeClientPhaseAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!id || !(await coachForClient(getClientIdForPhase(id)))) return;
  await withClientSetsLocked("action.training", getClientIdForPhase(id) ?? 0, (sr) => removeClientPhase(sr, id));
  revalidatePath("/admin");
  revalidatePath("/client");
}

// A draft nutrition phase goes out: scheduled when it starts in a later
// week, live when its start week has come. Called directly, not via a form.
export async function deployNutritionPhaseAction(phaseId: number) {
  if (!Number.isInteger(phaseId) || !(await coachForClient(getClientIdForPhase(phaseId)))) return;
  setNutritionPhaseDraft(phaseId, false);
  await openAppIfPhaseLive(getClientIdForPhase(phaseId));
  revalidatePath("/admin");
  revalidatePath("/client");
}

// A scheduled nutrition phase back to draft, off the client's plan again.
export async function draftNutritionPhaseAction(phaseId: number) {
  if (!Number.isInteger(phaseId) || !(await coachForClient(getClientIdForPhase(phaseId)))) return;
  setNutritionPhaseDraft(phaseId, true);
  revalidatePath("/admin");
  revalidatePath("/client");
}

// ---- Calorie log (client's own daily kcal) --------------------------------

export async function logCaloriesAction(formData: FormData) {
  // Clients always write their own; the posted id is ignored for them.
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const date = String(formData.get("date") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const raw = String(formData.get("kcal") ?? "").replace(",", ".").trim();
  const kcal = raw === "" ? null : Math.round(Number(raw));
  if (kcal != null && (!Number.isFinite(kcal) || kcal < 0 || kcal > 20000)) return;
  const note = formData.has("note") ? String(formData.get("note") ?? "").trim().slice(0, 500) || null : undefined;
  // Training or rest, as the client called the day; absent keeps what it was.
  const rawDayType = formData.get("dayType");
  const dayType = rawDayType === "training" || rawDayType === "rest" ? rawDayType : undefined;
  await writeFood("w.calories.typed", clientId, { span: { dates: [date] } }, (box) => setCalorieLog(box, clientId, date, kcal, note, dayType, null));
  revalidatePath("/client");
  revalidatePath("/admin");
}

// ---- Reorder / copy within a day --------------------------------------------

// Called directly from the drag handler with the new order, not via a form.
export async function reorderSessionsAction(clientId: number, week: number, orderedIds: number[]) {
  if (!(await coachForClient(Number(clientId)))) return;
  reorderSessions(Number(clientId), Number(week), (orderedIds ?? []).map(Number).filter((n) => Number.isInteger(n)));
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function reorderAssignmentsAction(programDayId: number, orderedIds: number[]) {
  if (!Number.isInteger(programDayId) || !Array.isArray(orderedIds)) return;
  if (!(await coachForClient(clientIdForProgramDay(programDayId)))) return;
  reorderAssignments(programDayId, orderedIds.map(Number).filter((n) => Number.isInteger(n)));
  revalidatePath("/client");
  revalidatePath("/admin");
}

// Copy a session onto another session of its week, or into a new one
// (toDayId "new"). Opt-in per copy: the same in every later week too.
export async function copyProgramDayAction(formData: FormData) {
  const fromDayId = Number(formData.get("fromDayId"));
  const to = String(formData.get("toDayId") ?? "");
  const owner = clientIdForProgramDay(fromDayId);
  if (!fromDayId || owner == null || !(await coachForClient(owner))) return;
  const laterWeeks = formData.get("applyToRemainingWeeks") === "1";
  // Taken once (6 Nov, one-time key): a copy into a new session, sent again after a dropped signal, adds no second one.
  return once(`copyProgramDayAction:${owner}`, onceKeyOf(formData), () => {
    if (to === "new") {
      copyProgramDayToNewSession(fromDayId, laterWeeks);
    } else {
      const toDayId = Number(to);
      if (!toDayId || clientIdForProgramDay(toDayId) !== owner) return;
      copyProgramDay(fromDayId, toDayId);
      if (laterWeeks) copyProgramDayToLaterWeeks(fromDayId, toDayId);
    }
    if (clientSeesProgramDay(fromDayId)) trainingChange(owner, to === "new" ? fromDayId : Number(to), `Copied ${dayWords(fromDayId)} to ${to === "new" ? "a new session" : dayWords(Number(to))}`);
    revalidatePath("/client");
    revalidatePath("/admin");
  });
}

// A session's ⋯ → "Apply to remaining weeks" (12 Oct): this session, as it is
// this week, into the same slot of every later week of the programme. For a
// programme whose later weeks were laid out before one session was finished.
export async function applyDayToLaterWeeksAction(programDayId: number) {
  const owner = clientIdForProgramDay(programDayId);
  if (!Number.isInteger(programDayId) || owner == null || !(await coachForClient(owner))) return;
  const touched = copyProgramDayToLaterWeeks(programDayId, programDayId);
  if (touched > 0 && clientSeesProgramDay(programDayId)) trainingChange(owner, programDayId, `Applied ${dayWords(programDayId)} to the remaining weeks`);
  revalidatePath("/client");
  revalidatePath("/admin");
}


// ---- Library video straight from the exercise picker's add-new form -------

export async function uploadExerciseVideoAction(formData: FormData): Promise<string | null> {
  const coach = await requireCoach();
  const exerciseId = Number(formData.get("exerciseId"));
  if (!exerciseId || !coachOwnsExercise(coach.id, exerciseId)) return (discardUpload(await takeUpload(formData, null, ["video"])), "That exercise no longer exists.");
  // Sent ahead to /api/upload and written to the disk as it came (4 Nov, Alex: memory).
  const up = await takeDemoUpload(formData);
  if (typeof up === "string") return up;
  const videoPath = saveLibraryVideoUpload(exerciseId, EMPTY, up.type);
  await putUploadFromDisk(videoPath, placeUpload(up, videoPath), up.type);
  const variationId = Number(formData.get("variationId"));
  if (variationId > 0) setExerciseVariationVideo(exerciseId, variationId, videoPath);
  else setExerciseVideoUrl(exerciseId, videoPath);
  revalidatePath("/admin");
  revalidatePath("/client");
  return null;
}

export async function clearProgramDayAction(formData: FormData) {
  const programDayId = Number(formData.get("programDayId"));
  if (!programDayId || !(await coachForClient(clientIdForProgramDay(programDayId)))) return;
  await withClientSetsLocked("action.training", clientIdForProgramDay(programDayId) ?? 0, (sr) => clearProgramDay(sr, programDayId));
  revalidatePath("/client");
  revalidatePath("/admin");
}

// "+ Add session" under a week in the builder.
export async function addSessionAction(formData: FormData) {
  const clientId = Number(formData.get("clientId"));
  const week = Number(formData.get("week"));
  if (!clientId || !week || !(await coachForClient(clientId))) return;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it adds no second session.
  return once(`addSessionAction:${clientId}`, onceKeyOf(formData), () => {
    const made = addSession(clientId, week);
    if (clientSeesTrainingWeek(clientId, week)) trainingChange(clientId, made?.id, `Added a session to week ${week}`);
    revalidatePath("/client");
    revalidatePath("/admin");
  });
}

// Deleting a session from its header; the ones after it move up.
export async function removeSessionAction(formData: FormData): Promise<number> {
  const programDayId = Number(formData.get("programDayId"));
  const clientId = clientIdForProgramDay(programDayId);
  if (!programDayId || !(await coachForClient(clientId))) return 0;
  const seen = clientSeesProgramDay(programDayId);
  const was = dayWords(programDayId);
  // "Also from the weeks after" (20 Oct): found before anything moves up.
  const later = await withClientSetsLocked("action.training", clientId ?? 0, (sr) => {
    const after = formData.get("alsoLater") === "1" ? laterSameSlotSessions(sr, programDayId) : [];
    removeSession(sr, programDayId);
    for (const id of after) removeSession(sr, id);
    return after;
  });
  if (seen) trainingChange(clientId, null, `Removed ${was}${later.length ? " and the weeks after" : ""}`);
  revalidatePath("/client");
  revalidatePath("/admin");
  return later.length;
}

// Called from the reorder bar after a drop, with no form.
export async function applyDayOrderToLaterWeeksAction(programDayId: number) {
  if (!Number.isInteger(programDayId) || !(await coachForClient(clientIdForProgramDay(programDayId)))) return;
  applyDayOrderToLaterWeeks(programDayId);
  revalidatePath("/client");
  revalidatePath("/admin");
}

// The pending-changes bar posts every queued edit on a day card at once.
export type { DayFieldKey } from "./queries";
export type DayChangesPayload = DayChanges;

export async function applyDayChangesAction(
  payload: DayChangesPayload,
  onceKey?: string
): Promise<{ ok: true; skipped: string[] } | { ok: false; error: string }> {
  if (!Number.isInteger(payload?.programDayId)) return { ok: false, error: "Unknown day" };
  const coach = await coachForClient(clientIdForProgramDay(payload.programDayId));
  if (!coach) return { ok: false, error: "Unknown day" };
  // Exercises added to the day must come from this coach's own library.
  if ((payload.added ?? []).some((a) => !coachOwnsExercise(coach.id, a.exerciseId))) return { ok: false, error: "Unknown exercise" };
  if (Object.values(payload.swap ?? {}).some((id) => !Number.isInteger(id) || !coachOwnsExercise(coach.id, id))) return { ok: false, error: "Unknown exercise" };
  // A finished session takes no new exercises (the builder hides the row; this is the backstop).
  const sr = await setsOfClient(clientIdForProgramDay(payload.programDayId));
  if ((payload.added ?? []).length > 0 && isSessionComplete(sr, payload.programDayId)) return { ok: false, error: "This session is completed" };
  try {
    // Taken once (6 Nov, one-time key): its exercises and cardio added, sent again after a dropped signal, are not
    // added twice. Inside the try, so a save that throws is not kept and goes again.
    // The day's sets read again with the change (withClientSetsLocked: with SETS_STORE=pg under the client's lock, so the
    // rows it drops and the weights it pins see every set committed before it).
    return await once(`applyDayChangesAction:${payload.programDayId}`, onceKeyOf(onceKey), () => withClientSetsLocked("action.training", clientIdForProgramDay(payload.programDayId) ?? 0, (sr): { ok: true; skipped: string[] } => {
      // What changed, in words, before the rows go (for the client's note).
      const removedNames = (payload.removed ?? []).map((id) => assignmentWords(id).name);
      const { skipped } = applyDayChanges(sr, {
        programDayId: payload.programDayId,
        alsoRemaining: !!payload.alsoRemaining,
        label: typeof payload.label === "string" ? payload.label.trim() : null,
        rest: typeof payload.rest === "boolean" ? payload.rest : null,
        fields: payload.fields ?? {},
        custom: payload.custom ?? {},
        gyms: payload.gyms ?? {},
        // The coach's own exercise fields (2 Dec); applyDayChanges takes each list as it is checked there.
        own: payload.own && typeof payload.own === "object" ? payload.own : {},
        cardio: {
          fields: payload.cardio?.fields ?? {},
          removed: (payload.cardio?.removed ?? []).filter((id) => Number.isInteger(id)),
          added: payload.cardio?.added ?? [],
          order: Array.isArray(payload.cardio?.order) ? payload.cardio.order.filter((id) => Number.isInteger(id)) : null,
        },
        removed: (payload.removed ?? []).filter((id) => Number.isInteger(id)),
        added: (payload.added ?? []).filter((a) => Number.isInteger(a.exerciseId)).map((a) => ({ exerciseId: a.exerciseId, fields: a.fields, variationId: Number.isInteger(a.variationId) ? a.variationId : null, own: Array.isArray(a.own) ? a.own : [] })),
        order: Array.isArray(payload.order) ? payload.order.filter((id) => Number.isInteger(id)) : null,
        swap: payload.swap ?? {},
      });
      if (clientSeesProgramDay(payload.programDayId)) {
        const addedNames = (payload.added ?? []).map((a) => exerciseWords(a.exerciseId));
        const changed = new Set([...Object.keys(payload.fields ?? {}), ...Object.keys(payload.custom ?? {}), ...Object.keys(payload.gyms ?? {}), ...Object.keys(payload.own ?? {}), ...Object.keys(payload.swap ?? {})]).size;
        const cardioTouched = Object.keys(payload.cardio?.fields ?? {}).length + (payload.cardio?.removed ?? []).length + (payload.cardio?.added ?? []).length;
        const parts = [
          addedNames.length ? `Added ${addedNames.join(", ")}` : null,
          removedNames.length ? `Removed ${removedNames.join(", ")}` : null,
          changed ? `Changed ${changed === 1 ? "an exercise" : `${changed} exercises`}` : null,
          cardioTouched ? "Changed the cardio" : null,
          typeof payload.label === "string" ? "Renamed it" : null,
          payload.order ? "Reordered it" : null,
        ].filter(Boolean);
        trainingChange(clientIdForProgramDay(payload.programDayId), payload.programDayId, `${parts.length ? parts.join(", ") : "Changed"} in ${dayWords(payload.programDayId)}${payload.alsoRemaining ? " and the weeks after" : ""}`);
      }
      revalidatePath("/client");
      revalidatePath("/admin");
      return { ok: true, skipped };
    }));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

// ---- Gyms -----------------------------------------------------------------
// Only the coach keeps a client's gym list: it shapes the builder's weights
// and lanes, so it is not something a client should be able to reshape. The
// client picks one of those gyms per session.

export async function addGymAction(clientId: number, name: string, onceKey?: string): Promise<{ id: number; name: string } | null> {
  if (!(await coachForClient(Number(clientId)))) return null;
  // Taken once (6 Nov, one-time key): a name already there is that gym, so this only answers as the first did.
  const sr = await setsOfClient(Number(clientId));
  return once(`addGymAction:${Number(clientId)}`, onceKeyOf(onceKey), () => {
    const gym = addClientGym(sr, Number(clientId), String(name ?? ""));
    revalidatePath("/client");
    revalidatePath("/admin");
    return gym ? { id: gym.id, name: gym.name } : null;
  });
}

/** The gym the client trains at most: its weights are the plain targets. */
export async function setHomeGymAction(gymId: number) {
  if (!(await coachForClient(getClientIdForGym(Number(gymId))))) return;
  setHomeGym(await setsOfClient(getClientIdForGym(Number(gymId))), Number(gymId));
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function removeGymAction(gymId: number) {
  if (!(await coachForClient(getClientIdForGym(Number(gymId))))) return;
  removeClientGym(await setsOfClient(getClientIdForGym(Number(gymId))), Number(gymId));
  revalidatePath("/client");
  revalidatePath("/admin");
}

/** The client adds a gym from the picker (13 Oct): name, colour, type. Back with the gym, or why not. */
type ClientAddedGym = { id: number; name: string; color: "navy" | "indigo" | "teal" | "rust" | "sand" | "slate"; kind: "gym" | "home" | "hotel" } | { error: string };
export async function clientAddGymAction(programDayId: number, name: string, color: string, kind: string, justOnce = false, onceKey?: string): Promise<ClientAddedGym> {
  const owner = clientIdForProgramDay(Number(programDayId));
  if (owner == null || !(await canAccessClient(owner))) return { error: "Not signed in." };
  return addGymForClient(owner, name, color, kind, justOnce, onceKey);
}

/** The client adds a gym from Settings · Gyms (12 Nov, Alex), in the picker's own form: a regular gym, on the same rules
 *  (the first one home, a deleted one's name bringing it back). */
export async function clientAddGymFromSettingsAction(clientId: number, name: string, color: string, kind: string, onceKey?: string): Promise<ClientAddedGym> {
  const owner = Number(clientId);
  if (!Number.isFinite(owner) || !(await canAccessClient(owner))) return { error: "Not signed in." };
  return addGymForClient(owner, name, color, kind, false, onceKey);
}

async function addGymForClient(owner: number, name: string, color: string, kind: string, justOnce: boolean, onceKey?: string): Promise<ClientAddedGym> {
  const clean = String(name ?? "").trim().replace(/\s+/g, " ");
  if (clean.length < 2) return { error: "Give the gym a name." };
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the gym the first made, never
  // "You already have a gym called X". One key space for the picker and Settings.
  const sr = await setsOfClient(owner);
  return once(`clientAddGymAction:${owner}`, onceKeyOf(onceKey), (): ClientAddedGym => {
    // Just this once (6 Nov, Alex): a name already used once is that gym again; a regular gym's name is that gym.
    const same = listClientGyms(owner).find((g) => g.name.toLowerCase() === clean.toLowerCase());
    if (same && !(justOnce || same.once)) return { error: `You already have a gym called ${clean}` };
    const gym = same && justOnce ? same : addClientGym(sr, owner, clean, isGymColor(color) ? color : "navy", isGymKind(kind) ? kind : "gym", justOnce);
    if (!gym) return { error: "Couldn't add the gym." };
    revalidatePath("/client");
    revalidatePath("/admin");
    return { id: gym.id, name: gym.name, color: isGymColor(gym.color) ? gym.color : "navy", kind: gym.kind ?? "gym" };
  });
}

/** The client deletes one of their gyms from its page in Settings (9 Nov, Alex; held in the picker before). It leaves the
 *  picker and the coach's plans as the coach's Remove does; what was trained there keeps its gym. True once it is gone. */
export async function clientRemoveGymAction(gymId: number): Promise<boolean> {
  const owner = getClientIdForGym(Number(gymId));
  if (owner == null || !(await canAccessClient(owner))) return false;
  removeClientGym(await setsOfClient(owner), Number(gymId));
  revalidatePath("/client");
  revalidatePath("/admin");
  return true;
}

/** The client's home gym, from its page in Settings (10 Nov, Alex). True once it is home. A deleted gym or one trained at once can't be. */
export async function clientMakeHomeGymAction(gymId: number): Promise<boolean> {
  const id = Number(gymId);
  const owner = getClientIdForGym(id);
  if (owner == null || !(await canAccessClient(owner))) return false;
  const gym = listClientGyms(owner).find((g) => g.id === id);
  if (!gym || gym.once) return false;
  setHomeGym(await setsOfClient(owner), id);
  revalidatePath("/client");
  revalidatePath("/admin");
  return true;
}

/** Bring back a deleted gym, from Settings (9 Nov, Alex). True once it is back. */
export async function clientRestoreGymAction(gymId: number): Promise<boolean> {
  const owner = getClientIdForGym(Number(gymId));
  if (owner == null || !(await canAccessClient(owner))) return false;
  const ok = restoreClientGym(await setsOfClient(owner), Number(gymId));
  revalidatePath("/client");
  revalidatePath("/admin");
  return ok;
}

/** The gym's name, colour and type, from its page in Settings (9 Nov, Alex). Back with why not, or null once saved. */
export async function clientUpdateGymAction(gymId: number, name: string, color: string, kind: string): Promise<string | null> {
  const owner = getClientIdForGym(Number(gymId));
  if (owner == null || !(await canAccessClient(owner))) return "Not signed in.";
  const why = updateClientGym(await setsOfClient(owner), Number(gymId), String(name ?? ""), isGymColor(color) ? color : undefined, isGymKind(kind) ? kind : undefined);
  revalidatePath("/client");
  revalidatePath("/admin");
  return why;
}

/** The client's picture for one of their gyms (17 Oct): square, already shrunk in the browser. Back with its path. */
export async function uploadGymLogoAction(formData: FormData): Promise<string | null> {
  const gymId = Number(formData.get("gymId"));
  const owner = getClientIdForGym(gymId);
  if (owner == null || !(await canAccessClient(owner))) return null;
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0 || file.size > 6 * 1024 * 1024 || !file.type.startsWith("image/")) return null;
  const body = Buffer.from(await file.arrayBuffer());
  const r = saveGymLogo(gymId, body, file.type);
  if (!r) return null;
  if (r.previous && keyOf(r.previous) !== keyOf(r.saved)) await deleteUpload(r.previous);
  await putUpload(r.saved, body, file.type);
  revalidatePath("/client");
  revalidatePath("/admin");
  return r.saved;
}

export async function pickGymAction(programDayId: number, gymId: number) {
  const owner = clientIdForProgramDay(Number(programDayId));
  if (owner == null || getClientIdForGym(Number(gymId)) !== owner || !(await canAccessClient(owner))) return;
  await pickGymForDay(Number(programDayId), Number(gymId));
  revalidatePath("/client");
  revalidatePath("/admin");
}

/** Which way a metric is meant to move, for the Change row's colour. */
export async function setMetricDirectionAction(id: number, direction: "up" | "down" | "none") {
  if (!(await coachForClient(clientIdForMetricDefinition(Number(id))))) return;
  setMetricDirection(Number(id), direction);
  revalidatePath("/admin");
}

export async function saveCoachNoteAction(clientId: number, text: string) {
  if (!(await coachForClient(Number(clientId)))) return;
  setCoachNote(Number(clientId), String(text ?? ""));
  revalidatePath("/admin");
}

// The coach has looked at something on a client's Home: it stops being new.
export async function markSeenAction(clientId: number, which: { all: true } | { dayId: number } | { ids: string[] } | { tab: string }) {
  // Read marks are no change to the plan: open while read-only (28 Oct, Alex).
  if (!(await coachForClientOpen(Number(clientId)))) return;
  markClientEventsSeen(Number(clientId), which, await fetchCoachChatOfClient(Number(clientId), "action.markSeen"), await fetchCoachFoodOfClient(Number(clientId), "action.markSeen"), await fetchCoachCheckInsOfClient(Number(clientId), "action.markSeen"), await setsOfClient(Number(clientId)));
  // The chat read: its unread mark goes on every open screen of it (27 Oct).
  if ("tab" in which && which.tab === "messages") chatChanged(Number(clientId));
  revalidatePath("/admin");
}

export async function saveWarmupSetsAction(assignmentId: number, sets: { weight_kg: number | null; reps: number | null }[]) {
  const owner = getClientIdForAssignment(Number(assignmentId));
  if (owner == null || !(await canAccessClient(owner)) || !Array.isArray(sets)) return;
  setWarmupSets(Number(assignmentId), sets);
  revalidatePath("/client");
  revalidatePath("/admin");
}

// Everything the coach changes reaches the client as a notification: one per
// kind per day, so an afternoon of edits reads as one line, not thirty.
// In the app only, unless push says it is a real moment (see logCoachActivity).
function noteChange(clientId: number | null | undefined, message: string, opts: { tab?: "home" | "training" | "nutrition" | "settings" | "invoices" | "checkin"; label?: string; ref?: number; key: string; push?: boolean; detail?: string; replace?: boolean }) {
  if (clientId == null) return;
  logCoachActivity(clientId, message, { kind: "general", actionTab: opts.tab, actionLabel: opts.label, actionRef: opts.ref, dedupeKey: `${opts.key}:${localDateStr()}`, push: opts.push, mergeDetail: opts.detail, replace: opts.replace });
}

// ---- A training change, in words, for Home's "Latest from" card and the
// notifications: "Updated your training: Added Squat to Lower (week 5)".
// The same day's changes join one note (logCoachActivity's mergeDetail), and
// View opens the session the latest one was in (the note's ref).
function dayWords(programDayId: number): string {
  const d = getData().program_days.find((pd) => pd.id === programDayId);
  if (!d) return "a session";
  return `${d.label?.trim() || `Session ${d.day_of_week}`} (week ${d.week_number})`;
}
function exerciseWords(exerciseId: number): string {
  return getData().exercises.find((e) => e.id === exerciseId)?.name ?? "an exercise";
}
function assignmentWords(assignmentId: number): { name: string; dayId: number | null } {
  const a = getData().workout_assignments.find((wa) => wa.id === assignmentId);
  return { name: a ? exerciseWords(a.exercise_id) : "an exercise", dayId: a?.program_day_id ?? null };
}
function trainingChange(clientId: number | null | undefined, programDayId: number | null | undefined, detail: string) {
  // One note a session a day: its changes join, and View opens that session.
  noteChange(clientId, `Updated your training: ${detail}`, { tab: "training", label: "See your training", key: programDayId != null ? `training:${programDayId}` : "training", ref: programDayId ?? undefined, detail });
}
// The same for the check-in's metrics ("Changed what you check in: Added
// Screen time, Removed Mood for hyper") and the supplements.
function checkInChange(clientId: number | null | undefined, detail: string) {
  noteChange(clientId, `Changed what you check in: ${detail}`, { tab: "home", label: "See your tasks", key: "checkin", detail });
}
function supplementChange(clientId: number | null | undefined, detail: string) {
  noteChange(clientId, `Updated your supplements: ${detail}`, { tab: "nutrition", label: "See your supplements", key: "supplements", detail });
}
/** " for hyper": the lifestyle phase a metric change belongs to, when it has one. */
function phaseWords(phaseId: number | null): string {
  if (phaseId == null) return "";
  const name = getData().client_phases.find((p) => p.id === phaseId)?.name?.trim();
  return name ? ` for ${name}` : "";
}
const CADENCE_WORDS: Record<"weekly" | "biweekly" | "monthly" | "sixweekly", string> = { weekly: "week", biweekly: "two weeks", monthly: "month", sixweekly: "six weeks" };

// The session clock: a valid ISO timestamp from the phone, else now.
function stampOrNow(at: unknown) {
  const t = typeof at === "string" ? Date.parse(at) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : new Date().toISOString();
}

/** The client began the session. One live session per client: another one
    still going is named instead, so the app can say "Finish X first". */
export async function startSessionAction(programDayId: number, at?: string): Promise<{ ok: boolean; other?: string }> {
  const owner = clientIdForProgramDay(Number(programDayId));
  if (owner == null || !(await canAccessClient(owner))) return { ok: false };
  const r = startSession(Number(programDayId), stampOrNow(at));
  if (r.ok) {
    revalidatePath("/client");
    revalidatePath("/admin");
    return { ok: true };
  }
  return { ok: false, other: r.other };
}

// answers: the workout questionnaire's. enjoyment / adherence: what an app
// opened before the questionnaire (30 Sep) still sends.
export async function endSessionAction(programDayId: number, opts?: { note?: string; at?: string; answers?: { id: string; value: number | string | null }[]; enjoyment?: number | null; adherence?: number | null }) {
  const owner = clientIdForProgramDay(Number(programDayId));
  if (owner == null || !(await canAccessClient(owner))) return;
  await endSessionFor(await fetchDaySets("action.training", [Number(programDayId)]), owner, Number(programDayId), opts, (await getSessionUser())?.role === "client");
  revalidatePath("/client");
  revalidatePath("/admin");
}

/**
 * The chat message's own once key for a review's reply (CHAT_STORE=pg), from the device's key: `chatReplyMedia<id>:k` or
 * `chatFormReview<id>:k`, never once()'s own (`replyToMediaAction:<id>:k`). once() keeps its key only after the whole
 * save ran and the store has it, so a crash between the chat's commit and the store's save lets the retry run again,
 * putting back the reply's memory side, while this key stops a second message. None in memory mode or without a key.
 */
function chatOnceKeyOf(name: "chatReplyMedia" | "chatFormReview", id: number, key: string | undefined): { key: string; at: number; result: true } | null {
  const k = onceKeyOf(key);
  return CHAT_PG && k ? { key: `${name}${id}:${k}`, at: Date.now(), result: true } : null;
}

/**
 * Ending a session, its caller checked: the note to the chat once per wording, and never from a coach's preview. The
 * note's send is handed back (null when there is none), for the caller to await; the session's end is done either way.
 */
function endSessionFor(sr: SetRows, owner: number, programDayId: number, opts: { note?: string; at?: string; answers?: { id: string; value: number | string | null }[]; enjoyment?: number | null; adherence?: number | null } | undefined, fromClient: boolean): Promise<void> | null {
  const answers = Array.isArray(opts?.answers)
    ? opts.answers
    : [
        { id: "enjoyment", value: opts?.enjoyment ?? null },
        { id: "adherence", value: opts?.adherence ?? null },
      ];
  const before = getData().program_days.find((pd) => pd.id === Number(programDayId))?.session_note ?? "";
  endSession(sr, Number(programDayId), stampOrNow(opts?.at), String(opts?.note ?? ""), answers);
  // The client's note on the workout lands in the chat too, as theirs and
  // pointing at the session (1 Oct): it used to stay on the Training tab,
  // easy to miss. Once per wording, and never from a coach's preview.
  const after = getData().program_days.find((pd) => pd.id === Number(programDayId))?.session_note ?? "";
  if (after && after !== before && fromClient) {
    // Called inside the workout outbox's synchronous apply: in memory the door writes as it is called; with CHAT_STORE=pg
    // the insert commits a moment later. Either way its promise goes back to the caller, who awaits it once the session
    // itself is saved (saveWorkoutAction, endSessionAction); a failure is said and, in Postgres, tried again (below).
    const sent = sendSessionNote(owner, Number(programDayId), after, before);
    pushCoachMessage(owner, { text: after });
    return sent;
  }
  return null;
}

/**
 * The session note into the chat. With CHAT_STORE=pg its once key (the day, and the note before and after this change)
 * makes a retry safe: the same change again (the outbox resending an end whose save was lost) posts once, while a note
 * changed back to earlier words (A, B, then A again) is a new change and posts, as memory mode posts it. Tried again at
 * 2 s, 10 s and 60 s while the client is still here, then Sentry.
 */
function sendSessionNote(owner: number, dayId: number, note: string, before: string): Promise<void> {
  const link = { kind: "session" as const, dayId };
  if (!CHAT_PG)
    return sendChatMessage(owner, "client", note, undefined, link, null, { path: "w.insert.sessionNote" }).then(
      () => undefined,
      (error) => console.error("[chat] the session's note did not reach the chat:", error instanceof Error ? error.message : error)
    );
  // Never the words: a chat error is a clean one (chat/pg.ts ChatPgError); anything else is said by its name alone.
  const said = (error: unknown) => console.error("[chat] the session's note did not reach the chat:", error instanceof Error ? (error.name === "ChatPgError" ? error.message : error.name) : "error");
  const change = createHash("sha1").update(before).update("\u0000").update(note).digest("hex").slice(0, 16);
  const key = { key: `sessionNote${owner}:${dayId}-${change}`, at: Date.now() };
  const send = () => {
    return sendChatMessage(owner, "client", note, undefined, link, null, { path: "w.insert.sessionNote", onceKey: key });
  };
  return send().then(
    () => undefined,
    (error) => {
      said(error);
      // Behind the answer: the workout is saved; the note follows when Postgres answers again (a false back: it went).
      void (async () => {
        for (const wait of [2_000, 10_000, 60_000]) {
          await new Promise((resolve) => setTimeout(resolve, wait));
          // Erased meanwhile: nothing to send (it would leave a chat row of a client no longer here).
          if (!getData().clients.some((c) => c.id === owner)) return;
          try {
            await send();
            return;
          } catch (again) {
            said(again);
          }
        }
        import("@sentry/nextjs")
          .then((S) => S.captureMessage("A session note did not reach the chat", { level: "error", tags: { alert: "chat-session-note-lost" } }))
          .catch(() => {});
      })();
    }
  );
}

/** A training phase's workout questionnaire, in order (the Training tab). */
/** The Training tab's Columns for a programme (2 Dec, Alex): saved at once, as the after-workout check. */
export async function saveProgramColumnsAction(programId: number, columns: unknown) {
  const program = getData().training_programs.find((p) => p.id === Number(programId));
  if (!program || !(await coachForClient(program.client_id))) return;
  saveProgramColumns(program.id, columns);
  revalidatePath("/admin");
}

export async function saveProgramWorkoutQuestionsAction(programId: number, questions: { id: string; label: string; kind?: "scale" | "number" | "text"; unit?: string }[]) {
  const program = getData().training_programs.find((p) => p.id === Number(programId));
  if (!program || !(await coachForClient(program.client_id))) return;
  saveProgramWorkoutQuestions(program.id, Array.isArray(questions) ? questions : []);
  revalidatePath("/admin");
  revalidatePath("/client");
}

/** A finished session back in progress (13 Nov, Alex). Needs signal, as a rogue session does. */
export async function reopenSessionAction(programDayId: number): Promise<{ ok: true; pausedMs: number } | { ok: false; other?: string }> {
  const owner = clientIdForProgramDay(Number(programDayId));
  if (owner == null || !(await canAccessClient(owner))) return { ok: false };
  const r = reopenSession(Number(programDayId));
  revalidatePath("/client");
  revalidatePath("/admin");
  return r.ok ? r : { ok: false, other: r.other || undefined };
}

/** The client threw the session away: its sets, warm-ups and swaps with it. */
export async function discardSessionAction(programDayId: number) {
  const owner = clientIdForProgramDay(Number(programDayId));
  if (owner == null || !(await canAccessClient(owner))) return;
  await discardSession(Number(programDayId));
  revalidatePath("/client");
  revalidatePath("/admin");
}

// ---- Free sessions (19 Oct): see createFreeSession in queries.ts.
/** Starts an empty session in this week, off the plan; refused while another is going. */
export async function createFreeSessionAction(clientId: number, at?: string, onceKey?: string, gymId?: number | null): Promise<{ ok: true; id: number } | { ok: false; other?: string }> {
  if (!(await canAccessClient(Number(clientId)))) return { ok: false };
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the session the first started,
  // never "Finish Rogue session first".
  return once(`createFreeSessionAction:${Number(clientId)}`, onceKeyOf(onceKey), () => {
    const r = createFreeSession(Number(clientId), getCurrentWeekNumber(Number(clientId)), stampOrNow(at), gymId == null ? null : Number(gymId));
    if (r.ok) revalidatePath("/admin");
    return r;
  });
}

/** This week's session again (9 Nov, Alex). Answers with the new session's id. Needs signal, as a rogue session does. */
export async function duplicateSessionAction(programDayId: number, onceKey?: string, name?: string): Promise<{ ok: true; id: number } | { ok: false }> {
  const owner = clientIdForProgramDay(Number(programDayId));
  if (owner == null || !(await canAccessClient(owner))) return { ok: false };
  return once(`duplicateSessionAction:${owner}`, onceKeyOf(onceKey), (): { ok: true; id: number } | { ok: false } => {
    const id = duplicateSession(Number(programDayId), getCurrentWeekNumber(owner), typeof name === "string" ? name : undefined);
    if (id == null) return { ok: false };
    revalidatePath("/client");
    revalidatePath("/admin");
    return { ok: true, id };
  });
}

/** An exercise into a free session; answers with its id, or null. The client's screen draws it at once, so no page rebuild here. */
export async function addFreeExerciseAction(programDayId: number, v: { exerciseId?: number | null; name?: string | null }, onceKey?: string): Promise<number | null> {
  const owner = clientIdForProgramDay(Number(programDayId));
  if (owner == null || !(await canAccessClient(owner))) return null;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the exercise the first added.
  return once(`addFreeExerciseAction:${owner}`, onceKeyOf(onceKey), () => addFreeExercise(Number(programDayId), v)?.id ?? null);
}

/** Cardio into a free session; answers with its id, or null. */
export async function addFreeCardioAction(programDayId: number, name: string, onceKey?: string): Promise<number | null> {
  const owner = clientIdForProgramDay(Number(programDayId));
  if (owner == null || !(await canAccessClient(owner))) return null;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the cardio the first added.
  return once(`addFreeCardioAction:${owner}`, onceKeyOf(onceKey), () => addFreeCardio(Number(programDayId), String(name ?? ""))?.id ?? null);
}

/** What the client did on a free session's cardio: time, distance, pace, incline. */
export async function setFreeCardioAction(cardioId: number, v: Record<string, string | undefined>) {
  const owner = getClientIdForCardio(Number(cardioId));
  if (owner == null || !(await canAccessClient(owner))) return;
  setFreeCardio(Number(cardioId), v);
}

/** A free session left with nothing in it goes. */
export async function removeFreeSessionAction(programDayId: number) {
  const owner = clientIdForProgramDay(Number(programDayId));
  if (owner == null || !(await canAccessClient(owner))) return;
  await removeFreeSession(Number(programDayId));
  revalidatePath("/client");
}

/** The client did another exercise instead: one from the library, or a name they typed. */
export async function swapExerciseAction(assignmentId: number, payload: { libraryExerciseId?: number | null; customName?: string | null }) {
  const owner = getClientIdForAssignment(Number(assignmentId));
  if (owner == null || !(await canAccessClient(owner))) return;
  const lib = payload.libraryExerciseId != null ? Number(payload.libraryExerciseId) : null;
  // A library exercise must be the coach's own.
  const coachId = getClient(owner)?.coach_id ?? null;
  const libOk = lib != null && coachId != null && listExercises(coachId).some((e) => e.id === lib);
  setExerciseSwap(Number(assignmentId), { library_exercise_id: libOk ? lib : null, custom_name: libOk ? null : String(payload.customName ?? "") });
  revalidatePath("/client");
  revalidatePath("/admin");
}

// The coach's alternatives for an exercise (the row's ⋯ menu). Library
// exercises only, the coach's own.
export async function setExerciseAlternativesAction(assignmentId: number, list: { exerciseId: number; note: string }[], libraryOff?: boolean, hidden?: number[]) {
  const id = Number(assignmentId);
  const owner = Number.isInteger(id) ? getClientIdForAssignment(id) : null;
  if (owner == null || !(await coachForClient(owner))) return;
  const coachId = getClient(owner)?.coach_id ?? null;
  const mine = new Set(coachId != null ? listExercises(coachId).map((e) => e.id) : []);
  const clean = (Array.isArray(list) ? list : [])
    .map((x) => ({ exercise_id: Number(x?.exerciseId), note: typeof x?.note === "string" ? x.note : null }))
    .filter((x) => Number.isInteger(x.exercise_id) && mine.has(x.exercise_id));
  const off = Array.isArray(hidden) ? hidden.map(Number).filter((x) => Number.isInteger(x) && mine.has(x)) : undefined;
  setExerciseAlternatives(id, clean, typeof libraryOff === "boolean" ? libraryOff : undefined, off);
  revalidatePath("/admin");
  revalidatePath("/client");
}

/** A new variation on an exercise, typed while adding it to a session; its id and name, or null. */
export async function addExerciseVariationAction(exerciseId: number, name: string): Promise<{ id: number; name: string } | null> {
  const coach = await requireCoach();
  if (!coachOwnsExercise(coach.id, Number(exerciseId))) return null;
  const v = addExerciseVariation(Number(exerciseId), String(name ?? ""));
  if (!v) return null;
  revalidatePath("/admin");
  return { id: v.id, name: v.name };
}

// The demo kept off a row (the row's ⋯ menu): the exercise has one, this client needs no guidance on it.
export async function setRowDemoHiddenAction(assignmentId: number, hidden: boolean) {
  const id = Number(assignmentId);
  const owner = Number.isInteger(id) ? getClientIdForAssignment(id) : null;
  if (owner == null || !(await coachForClient(owner))) return;
  setAssignmentDemoHidden(id, !!hidden);
  revalidatePath("/admin");
  revalidatePath("/client");
}

// The swap made the main exercise (5 Dec, Alex): the row's ⋯ "Make Pec Deck the main exercise" (makeSwapMain).
export async function makeSwapMainAction(assignmentId: number): Promise<{ ok: true; name: string; changed: number } | { ok: false; error: string }> {
  const id = Number(assignmentId);
  const owner = Number.isInteger(id) ? getClientIdForAssignment(id) : null;
  if (owner == null || !(await coachForClient(owner))) return { ok: false, error: "Unknown exercise" };
  try {
    return withClientSetsLocked("action.training", owner, (sr): { ok: true; name: string; changed: number } | { ok: false; error: string } => {
      const r = makeSwapMain(sr, id);
      if (!r) return { ok: false, error: "Nothing to switch" };
      revalidatePath("/admin");
      revalidatePath("/client");
      return { ok: true, ...r };
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

// A target not reached in 3 sessions (24 Nov, Alex: B of docs/boards/target-rule-mockup.html): the row's ⋯ Back to
// 120 kg (the To do panel's is backToTargetsAction, below) puts the figure on every row still asking it, as the coach's typed weight (setTargetFromNow).
// Taken once (one-time key), so sent again after a dropped signal it changes nothing more. `fromKg` is the figure the
// screen showed: a figure changed meanwhile is left as it is, and that is no failure (the page read after it shows what
// is there), so the tab's Retry never meets a save it can't make. The client is told nothing new (24 Nov, Alex: the
// board, "the client's app shows nothing of it"): their next session simply opens on the figure.
export async function backToTargetAction(assignmentId: number, fromKg: number, onceKey?: string): Promise<{ ok: true; changed: number } | { ok: false; error: string }> {
  const id = Number(assignmentId);
  const owner = Number.isInteger(id) ? getClientIdForAssignment(id) : null;
  if (owner == null || !(await coachForClient(owner))) return { ok: false, error: "Unknown exercise" };
  try {
    return await once(`backToTargetAction:${id}`, onceKeyOf(onceKey), () =>
      withClientSetsLocked("action.training", owner, (sr): { ok: true; changed: number } => {
        const r = setTargetFromNow(sr, id, Number(fromKg));
        revalidatePath("/admin");
        revalidatePath("/client");
        return { ok: true, changed: r?.changed ?? 0 };
      })
    );
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

// The To do panel's Back to 120 kg (24 Nov, Alex: B of docs/boards/todo-button-mockup.html, "Build B"): one row a lift,
// so one click puts the figure on every session of it still asking it (its `missed.parts`, dots.ts), each as
// backToTargetAction does, under one lock and one one-time key, so a retry changes nothing more. Every part must be the
// same client's; a part whose figure changed meanwhile is left as it is, and that is no failure.
export async function backToTargetsAction(parts: { assignmentId: number; fromKg: number }[], onceKey?: string): Promise<{ ok: true; changed: number } | { ok: false; error: string }> {
  const list = (Array.isArray(parts) ? parts : [])
    .map((p) => ({ id: Number(p?.assignmentId), fromKg: Number(p?.fromKg) }))
    .filter((p) => Number.isInteger(p.id) && Number.isFinite(p.fromKg));
  if (!list.length) return { ok: false, error: "Unknown exercise" };
  const owners = new Set(list.map((p) => getClientIdForAssignment(p.id)));
  const owner = owners.size === 1 ? [...owners][0] : null;
  if (owner == null || !(await coachForClient(owner))) return { ok: false, error: "Unknown exercise" };
  try {
    return await once(`backToTargetsAction:${list.map((p) => p.id).join(",")}`, onceKeyOf(onceKey), () =>
      withClientSetsLocked("action.training", owner, (sr): { ok: true; changed: number } => {
        let changed = 0;
        for (const p of list) changed += setTargetFromNow(sr, p.id, p.fromKg)?.changed ?? 0;
        revalidatePath("/admin");
        revalidatePath("/client");
        return { ok: true, changed };
      })
    );
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

// The To do's own weight and a word to the client (25 Nov, Alex: docs/boards/todo-popover-mockup.html; "also add the
// option of adding a comment on this so the coach can say i noticed you're struggling with the weight so i thought of
// decreasing it… so it is delivered to the chat and the client is aware that the coach is on top of them"): `kg` on
// every session of the lift still asking its missed figure, as the coach's typed weight (setTargetToNow), under one
// lock and one one-time key; `kg` null (nothing typed) is the row's own action instead, each row's own figure back or
// the best on the rows of its range (setTargetFromNow, as backToTargetsAction). Then, when the note has words, the note
// in the client's chat as the coach's, linked to the exercise, so they read it under that exercise. Only once the
// weight went on (25 Nov, review: a note saying it was lowered while the plan still asked the old figure): a screen out
// of date sets nothing, sends nothing and says so. The weight and the note each under the one-time key, apart, so a
// retry after a note that failed finds the weight taken and sends the note alone, never twice.
export async function setTargetsToAction(
  parts: { assignmentId: number; fromKg: number }[],
  kg: number | null,
  note: string,
  link: { dayId: number; assignmentId: number } | null,
  onceKey?: string
): Promise<{ ok: true; changed: number } | { ok: false; error: string }> {
  const list = (Array.isArray(parts) ? parts : [])
    .map((p) => ({ id: Number(p?.assignmentId), fromKg: Number(p?.fromKg) }))
    .filter((p) => Number.isInteger(p.id) && Number.isFinite(p.fromKg));
  // To the nearest quarter, as the weights are kept.
  const to = kg == null ? null : Math.round(Number(kg) * 4) / 4;
  if (!list.length) return { ok: false, error: "Unknown exercise" };
  if (to != null && (!Number.isFinite(to) || to <= 0 || to >= 1000)) return { ok: false, error: "Not a weight" };
  const owners = new Set(list.map((p) => getClientIdForAssignment(p.id)));
  const owner = owners.size === 1 ? [...owners][0] : null;
  if (owner == null || !(await coachForClient(owner))) return { ok: false, error: "Unknown exercise" };
  const text = String(note ?? "").trim().slice(0, 2000);
  const k = onceKeyOf(onceKey);
  const partsKey = list.map((p) => `${p.id}@${p.fromKg}`).join(",");
  try {
    // Refused (nothing set) is answered, not kept (once.ts), so a retry runs it again.
    const r = await once(`setTargetsToAction:${partsKey}:${to ?? "own"}`, k, () =>
      withClientSetsLocked("action.training", owner, (sr): { ok: true; changed: number } | { ok: false; error: string } => {
        let changed = 0;
        for (const p of list) changed += (to == null ? setTargetFromNow(sr, p.id, p.fromKg) : setTargetToNow(sr, p.id, p.fromKg, to))?.changed ?? 0;
        revalidatePath("/admin");
        revalidatePath("/client");
        return changed > 0 ? { ok: true, changed } : { ok: false, error: "The weight changed meanwhile" };
      })
    );
    if (r.ok === false) return r;
    // The weight is on; a note that fails says so alone, and the same key sends it again (the weight answered as taken).
    if (text) {
      const sent = await once(`setTargetsToActionNote:${owner}:${partsKey}`, k, async () => {
        // Only a link that parses and that the client can open (as a chat send's linkOf): else the note goes unlinked.
        let msgLink: MessageLink | null = link ? parseMessageLink({ kind: "exercise", dayId: link.dayId, assignmentId: link.assignmentId }) : null;
        if (msgLink && describeMessageLink(noFoodRows("action.setLink"), owner, msgLink).gone) msgLink = null;
        // With CHAT_STORE=pg its own once key too, from the device's, so a crash between the chat's commit and the store's
        // save can't post it a second time (as chatOnceKeyOf does for a review's reply).
        await sendChatMessage(owner, "coach", text, undefined, msgLink, null, { path: "w.insert.send", onceKey: CHAT_PG && k ? { key: `targetNote${owner}:${k}`, at: Date.now() } : null });
        revalidatePath("/admin");
        revalidatePath("/client");
        return { ok: true as const };
      }).catch(() => null);
      if (!sent) return { ok: false, error: "The weight is set; the note wasn't sent" };
    }
    return r;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

// Which of the exercise's variations a row asks for (the row's ⋯ menu); null: the exercise as it is.
/** A variation deleted from the library (15 Oct): its rows go back to standard, its demo file goes. */
export async function removeExerciseVariationAction(exerciseId: number, variationId: number): Promise<boolean> {
  const coach = await requireCoach();
  if (!coachOwnsExercise(coach.id, Number(exerciseId))) return false;
  const v = removeExerciseVariation(Number(exerciseId), Number(variationId));
  if (!v) return false;
  // Its demo clip, when it was an upload: the bucket copy here, the disk copy in the query.
  if (v.video_url && v.video_url.startsWith("/uploads/")) await deleteUpload(v.video_url);
  revalidatePath("/admin");
  revalidatePath("/client");
  return true;
}

export async function setRowVariationAction(assignmentId: number, variationId: number | null, scope: "from" | "just" | "all" = "from") {
  const id = Number(assignmentId);
  const owner = Number.isInteger(id) ? getClientIdForAssignment(id) : null;
  if (owner == null || !(await coachForClient(owner))) return;
  setAssignmentVariation(id, variationId == null ? null : Number(variationId), scope === "just" || scope === "all" ? scope : "from");
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function clearSwapAction(assignmentId: number) {
  const owner = getClientIdForAssignment(Number(assignmentId));
  if (owner == null || !(await canAccessClient(owner))) return;
  setExerciseSwap(Number(assignmentId), null);
  revalidatePath("/client");
  revalidatePath("/admin");
}

export async function saveSkipReasonAction(programDayId: number, text: string) {
  const owner = clientIdForProgramDay(Number(programDayId));
  if (owner == null || !(await canAccessClient(owner))) return;
  setSessionSkipReason(Number(programDayId), String(text ?? ""));
  revalidatePath("/client");
  revalidatePath("/admin");
}

// ---- The workout's outbox (7 Nov, Alex: "Build offline saving"; app/components/workoutOutbox.ts). What a client saved
// while training, kept on the phone until it was answered here, in the order made: each change is done as the action it
// stands for would do it, and answered one by one. Sent twice (an answer lost, then a reload) it lands once: a set, a
// note or a gym is a value; a start that has been, an end, a discard are checked against the session as it stands, so a
// late copy never reopens an ended session or brings back the sets of one thrown away. Whoever the old actions let in
// (the client, or their coach in the client's app, whose notes are never written and whose end sends no chat note, as
// before); a page signed out keeps everything for the next try. "done" means written to the database, not only to
// memory: the phone throws its copy away on it, so a restart in between must not lose it.

export type WorkoutSaveResult = "done" | "stale" | { refused: string } | { done: true; startedAt: string };

const OUTBOX_MAX = 200;
const OUTBOX_BACK_MS = 8 * 86_400_000;

export async function saveWorkoutAction(clientId: number, entries: unknown): Promise<{ ok: true; results: WorkoutSaveResult[] } | { ok: false; reason: "signed-out" | "not-client" }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, reason: "signed-out" };
  const owner = Number(clientId);
  if (!Number.isInteger(owner) || !(await canAccessClient(owner))) return { ok: false, reason: "not-client" };
  const fromClient = user.role === "client";
  const list = (Array.isArray(entries) ? entries : []).slice(0, OUTBOX_MAX) as Record<string, unknown>[];
  const data = getData();
  const nowMs = Date.now();
  // The phone's clock, kept to the last eight days and never ahead of the server's.
  const clamped = (at: unknown): Date => {
    const t = typeof at === "string" ? Date.parse(at) : NaN;
    return new Date(Number.isFinite(t) ? Math.min(nowMs, Math.max(nowMs - OUTBOX_BACK_MS, t)) : nowMs);
  };
  const id = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const stamp = (v: unknown) => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);
  const dayById = (dayId: number | null) => (dayId == null ? undefined : data.program_days.find((pd) => pd.id === dayId && pd.client_id === owner));
  const gymOk = (gymId: unknown) => {
    const g = id(gymId);
    return g != null && getClientIdForGym(g) === owner ? g : null;
  };
  // Thrown away or begun again since this was made: it belonged to a session that is no more.
  const stale = (day: { session_started_at?: string | null }, startedAt: string | null) => {
    if (startedAt == null) return false;
    if (!day.session_started_at) return true;
    return Date.parse(day.session_started_at) > Date.parse(startedAt);
  };
  // A start refused (another session going): the rest of that day says the same, never lost without a word.
  const refusedDays = new Map<number, string>();
  const results: WorkoutSaveResult[] = [];
  /** The session notes' sends (endSessionFor), awaited once the batch is saved. */
  const notes: Promise<void>[] = [];

  // Whether an entry changed memory beyond the sets (quest 10: with SETS_STORE=pg a batch of sets alone is in the
  // database once each set's transaction commits; the weight rule's raise it made is the store's, derived, put back by
  // the boot's full pass after a crash).
  let memoryTouched = false;
  // SETS_STORE=pg: memory changed by an earlier entry of this batch and not yet saved (a start, a swap). A set or a Remove
  // a set commits at once, so the store is saved first: a crash never keeps a set while losing the start (or the swap)
  // the phone sent before it; what survives is always the batch's first entries, in order.
  let unsaved = false;
  // Async for the sets' door (each set its own transaction in pg mode); in memory mode every line still runs at once.
  const applyOne = async (e: Record<string, unknown>): Promise<WorkoutSaveResult> => {
    if (SETS_PG && unsaved && (e?.kind === "set" || e?.kind === "rows" || e?.kind === "cardioDone" || e?.kind === "cardioSwap")) {
      try {
        await persistNow();
      } catch {
        // As writeSets says it: the whole action throws (isSetsDoorFailure), the phone keeps the batch and sends it again.
        throw Object.assign(new Error("[sets] the store (its save before a set) is not saved yet"), { name: "NotYetSaved" });
      }
      unsaved = false;
    }
    if (e?.kind !== "set" && e?.kind !== "unit") memoryTouched = unsaved = true;
    const kind = typeof e?.kind === "string" ? e.kind : "";
    const startedAt = stamp(e?.startedAt);
    // The day the change is about, from the thing itself (an exercise's row, a cardio), never from the phone's word.
    const assignment = kind === "set" || kind === "rows" || kind === "warmups" || kind === "note" || kind === "unit" || kind === "swap" ? data.workout_assignments.find((wa) => wa.id === id(e.assignmentId)) : undefined;
    const cardio = kind === "cardioDone" || kind === "cardioSwap" || kind === "cardioFigure" ? (data.cardio_entries ?? []).find((c) => c.id === id(e.cardioId)) : undefined;
    const day = assignment ? dayById(assignment.program_day_id) : cardio ? dayById(cardio.program_day_id) : dayById(id(e?.dayId));
    // Gone (the coach took the exercise out), or not this client's. A rogue session already thrown away has nothing left
    // to throw away.
    if (!day || ((assignment || cardio) == null && !["gym", "start", "end", "discard", "skip"].includes(kind))) return kind === "discard" ? "stale" : { refused: "gone" };
    // A note and a unit are the exercise's, not the session's: a discard never takes them and a refused start doesn't
    // either, so nothing about the session holds them back.
    const outlives = kind === "note" || kind === "unit";
    if (!outlives) {
      const refused = refusedDays.get(day.id);
      if (refused) return { refused };
    }
    if (kind !== "start" && !outlives && stale(day, startedAt)) return "stale";
    switch (kind) {
      case "set": {
        const setNumber = id(e.setNumber);
        if (!assignment || setNumber == null || setNumber > 100) return { refused: "gone" };
        const unit = e.unit === "lb" || e.unit === "kg" ? e.unit : null;
        // SETS_STORE=pg: the session looked at again under the client's lock, so a discard that commits while this set
        // waits on the client's chain keeps it out (memory mode: the check above and the write run in one go).
        const went = await logSet(assignment.id, setNumber, num(e.weight), num(e.reps), num(e.rpe), gymOk(e.gymId), unit, clamped(e.at), () => !stale(day, startedAt));
        return went ? "done" : "stale";
      }
      case "rows": {
        const rows = id(e.rows);
        if (!assignment || rows == null || rows > 100) return { refused: "gone" };
        const went = await setExerciseRows(assignment.id, rows, () => !stale(day, startedAt));
        return went ? "done" : "stale";
      }
      case "warmups":
        if (assignment && Array.isArray(e.sets)) setWarmupSets(assignment.id, (e.sets as { weight_kg?: unknown; reps?: unknown }[]).map((s) => ({ weight_kg: num(s?.weight_kg), reps: num(s?.reps) })));
        return "done";
      case "note": {
        // "My notes" are the client's own: a coach in their app writes none (saveExerciseNoteAction's rule).
        const exerciseId = assignment && fromClient ? getExerciseIdForAssignment(assignment.id) : null;
        if (exerciseId != null) setClientExerciseNote(owner, exerciseId, str(e.text, 2000), gymOk(e.gymId));
        return "done";
      }
      case "unit":
        if (assignment && (e.unit === "kg" || e.unit === "lb")) await setAssignmentUnit(assignment.id, e.unit);
        return "done";
      case "swap": {
        if (!assignment) return { refused: "gone" };
        const lib = id(e.libraryExerciseId);
        const custom = str(e.customName, 200).trim();
        if (lib == null && !custom) {
          setExerciseSwap(assignment.id, null);
          return "done";
        }
        // A library exercise must be the coach's own, as swapExerciseAction has it.
        const coachId = getClient(owner)?.coach_id ?? null;
        const libOk = lib != null && coachId != null && listExercises(coachId).some((x) => x.id === lib);
        setExerciseSwap(assignment.id, { library_exercise_id: libOk ? lib : null, custom_name: libOk ? null : custom });
        return "done";
      }
      case "cardioDone": {
        // Through the sets' door (quest 10): the outbox's "still the session it was ticked in" looked at again inside
        // the write (with SETS_STORE=pg under the client's lock, so a discard committed ahead of it keeps it out).
        const went = cardio ? await setCardioDone(cardio.id, e.done === true, clamped(e.at), () => !stale(day, startedAt)) : true;
        return went ? "done" : "stale";
      }
      case "cardioSwap": {
        // Its tick as cardioDone's: the session looked at again inside the write (SETS_STORE=pg, under the client's lock).
        const went = cardio ? await setCardioSwap(cardio.id, typeof e.name === "string" && e.name.trim() ? e.name : null, () => !stale(day, startedAt)) : true;
        return went ? "done" : "stale";
      }
      case "cardioFigure": {
        // Any field the cardio asks (2 Dec, its own list: cardioFieldsOf); setFreeCardio takes only those.
        const field = typeof e.field === "string" && e.field.trim() ? e.field.trim().slice(0, 40) : null;
        if (cardio && field) setFreeCardio(cardio.id, { [field]: str(e.value, 40) });
        return "done";
      }
      case "gym": {
        const gymId = gymOk(e.gymId);
        if (gymId != null) await pickGymForDay(day.id, gymId);
        return "done";
      }
      case "start": {
        const at = clamped(e.at).toISOString();
        // Already taken (a second copy), or the session ended after it was tapped: nothing to start again.
        if ((day.session_started_at && Date.parse(day.session_started_at) === Date.parse(at)) || (day.session_ended_at && Date.parse(day.session_ended_at) >= Date.parse(at))) return "done";
        const r = startSession(day.id, at);
        if (!r.ok) {
          const why = r.other ? `Finish ${r.other} first` : "Couldn't start";
          refusedDays.set(day.id, why);
          return { refused: why };
        }
        // Already going from another start: the phone moves what waits for it onto that one.
        return { done: true, startedAt: day.session_started_at ?? at };
      }
      case "end": {
        const answers = (Array.isArray(e.answers) ? e.answers : [])
          .slice(0, 50)
          .map((a: { id?: unknown; value?: unknown }) => ({ id: str(a?.id, 40), value: typeof a?.value === "number" || typeof a?.value === "string" ? (a.value as number | string) : null }));
        // An edit keeps the end the session has; a live end is when it was swiped, on the phone. An edit from a phone
        // before Continue workout (2 Dec), arriving once the session was continued, never ends it again at its old end.
        if (e.edit === true && !day.session_ended_at) return "done";
        const at = e.edit === true && day.session_ended_at ? day.session_ended_at : clamped(e.endAt).toISOString();
        const note = endSessionFor(await fetchDaySets("action.training", [day.id]), owner, day.id, { note: str(e.note, 2000), at, answers }, fromClient);
        if (note) notes.push(note);
        return "done";
      }
      case "discard":
        // Only a session the phone knew as begun; a second copy finds it begun no more (stale, above).
        if (startedAt == null) return "stale";
        await discardSession(day.id);
        return "done";
      case "skip":
        setSessionSkipReason(day.id, str(e.text, 300), clamped(e.at));
        return "done";
      default:
        return { refused: "gone" };
    }
  };

  for (const e of list) {
    try {
      results.push(await applyOne(e));
    } catch (err) {
      // One that cannot be done is answered, so it never holds up the rest of the session behind it.
      console.error("saveWorkoutAction", err);
      // With SETS_STORE=pg a failure of the sets' own database (down, a full pool, a lost connection) throws the whole
      // action instead: the phone keeps the batch and tries again ("Not sent yet"), as with no signal, never a rust "Not
      // saved" on a set that was fine. Every entry already applied lands once when sent again (each is a value).
      if (SETS_PG && isSetsDoorFailure(err)) throw err;
      results.push({ refused: "Couldn't save" });
    }
  }
  // Written, not only in memory, before the phone is told so. A failed write throws: the phone keeps the batch and
  // tries again (each change lands once, above), and the next save writes the store's whole difference anyway.
  if (SETS_PG && !memoryTouched) persist();
  else await persistNow();
  // The session notes' sends, once the sessions themselves are saved: their failures are said (and, in Postgres, tried
  // again), never the workout's.
  await Promise.allSettled(notes);
  revalidatePath("/client");
  revalidatePath("/admin");
  return { ok: true, results };
}

// ---- Client avatar --------------------------------------------------------
// The client sets it from Settings; a coach may also set or clear it.
// requireClientAccess pins a client to their own id regardless of the form.

// The client's own picture behind a Home card (12 Oct): from a press-and-hold
// on the card, or Settings · Card pictures. One a track, kept across phases.
const CARD_TRACKS = new Set(["lifestyle", "training", "nutrition"]);
/** One more picture of the client's own (up to six a track). Returns its path, for the sheet to show at once. */
export async function uploadCardCoverAction(formData: FormData): Promise<string | null> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const track = String(formData.get("track") ?? "");
  if (!CARD_TRACKS.has(track)) return null;
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0 || file.size > 6 * 1024 * 1024 || !file.type.startsWith("image/")) return null;
  const body = Buffer.from(await file.arrayBuffer());
  const r = addClientCardPicture(clientId, track as PhaseTrack, body, file.type);
  if (!r) return null;
  await putUpload(r.saved, body, file.type);
  revalidatePath("/client");
  return r.saved;
}

// The card sheet (21 Oct): each picture goes up as it is picked, but the card
// changes only on Done; closing without Done throws the new ones away.
export async function stageCardPictureAction(formData: FormData): Promise<string | null> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const track = String(formData.get("track") ?? "");
  if (!CARD_TRACKS.has(track)) return null;
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0 || file.size > 6 * 1024 * 1024 || !file.type.startsWith("image/")) return null;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the picture the first staged.
  return once(`stageCardPictureAction:${clientId}`, onceKeyOf(formData), async () => {
    const body = Buffer.from(await file.arrayBuffer());
    const saved = stageClientCardPicture(clientId, track as PhaseTrack, body, file.type);
    if (!saved) return null;
    await putUpload(saved, body, file.type);
    return saved;
  });
}

export async function saveCardPicturesAction(clientId: number, track: PhaseTrack, paths: string[]) {
  const id = await requireClientAccess(Number(clientId));
  if (!CARD_TRACKS.has(track) || !Array.isArray(paths)) return;
  for (const p of setClientCardPictures(id, track, paths.map(String))) await deleteUpload(p);
  revalidatePath("/client");
}

export async function discardCardPicturesAction(clientId: number, track: PhaseTrack, paths: string[]) {
  const id = await requireClientAccess(Number(clientId));
  if (!CARD_TRACKS.has(track) || !Array.isArray(paths)) return;
  for (const p of discardClientCardPictures(id, track, paths.map(String))) await deleteUpload(p);
}

export async function removeCardPictureAction(clientId: number, track: PhaseTrack, publicPath: string) {
  const id = await requireClientAccess(Number(clientId));
  if (!CARD_TRACKS.has(track)) return;
  await deleteUpload(removeClientCardPicture(id, track, String(publicPath)));
  revalidatePath("/client");
}

export async function resetCardCoverAction(clientId: number, track: PhaseTrack) {
  const id = await requireClientAccess(Number(clientId));
  if (!CARD_TRACKS.has(track)) return;
  for (const p of clearClientCardCover(id, track)) await deleteUpload(p);
  revalidatePath("/client");
}

export async function uploadClientAvatarAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0 || file.size > 6 * 1024 * 1024) return;
  if (!file.type.startsWith("image/")) return;
  const previous = getClient(clientId)?.avatar_path ?? null;
  const original = Buffer.from(await file.arrayBuffer());
  // Kept shrunk, never the phone's original as well (4 Nov, Alex, fix 2: storage; fitPhoto).
  const fitted = await fitPhoto(original);
  const body = fitted?.bytes ?? original;
  const type = fitted?.type ?? file.type;
  const saved = saveClientAvatar(clientId, body, type);
  // A new extension is a new file; the old one goes from the bucket too.
  if (previous && keyOf(previous) !== keyOf(saved)) await deleteUpload(previous);
  await putUpload(saved, body, type);
  revalidatePath("/client");
  revalidatePath("/admin");
}

// ---- Coach profile ----------------------------------------------------------
// A coach edits their own profile. The owner may edit any coach's, named by
// coachId; for anyone else that field is ignored.

async function profileCoachId(formData: FormData): Promise<number> {
  const coach = await requireCoach();
  const asked = Number(formData.get("coachId"));
  if (isOwner(coach) && Number.isInteger(asked) && asked > 0 && asked !== coach.id && getCoachProfileView(asked)) return asked;
  return coach.id;
}

function revalidateCoachProfile() {
  revalidatePath("/admin/profile");
  revalidatePath("/client");
}

function jsonList(formData: FormData, key: string): unknown[] {
  try {
    const value = JSON.parse(String(formData.get(key) ?? "[]"));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}
const clip = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export async function saveCoachProfileAction(formData: FormData) {
  const coachId = await profileCoachId(formData);
  // A field the form leaves out keeps what is stored (29 Nov: Public profile sends only About and the socials; the
  // name and what they coach are Your details', so an older copy here never puts them back).
  const was = getCoachProfileView(coachId);
  const field = (key: Exclude<keyof typeof COACH_PROFILE_LIMITS, "specialties">) =>
    formData.has(key) ? clip(formData.get(key), COACH_PROFILE_LIMITS[key]) : (was?.[key] ?? "");
  const rawYears = String(formData.get("yearsCoaching") ?? "").trim();
  const years = Number(rawYears);
  saveCoachProfile(coachId, {
    displayName: field("displayName"),
    title: field("title"),
    headline: field("headline"),
    location: field("location"),
    languages: field("languages"),
    yearsCoaching: !formData.has("yearsCoaching") ? (was?.yearsCoaching ?? null) : rawYears === "" || !Number.isFinite(years) || years < 0 ? null : Math.min(80, Math.round(years)),
    intro: field("intro"),
    bio: field("bio"),
    quote: field("quote"),
    outside: field("outside"),
    replyNote: field("replyNote"),
    specialties: !formData.has("specialties") ? (was?.specialties ?? []) : [...new Set(jsonList(formData, "specialties").map((v) => clip(v, 40)).filter(Boolean))].slice(0, COACH_PROFILE_LIMITS.specialties),
    studies: !formData.has("studies") ? (was?.studies ?? []) : jsonList(formData, "studies")
      .map((v) => {
        const o = (v ?? {}) as Record<string, unknown>;
        return { title: clip(o.title, 80), place: clip(o.place, 80), year: clip(o.year, 12) };
      })
      .filter((s) => s.title || s.place)
      .slice(0, 12),
    experience: !formData.has("experience") ? (was?.experience ?? []) : jsonList(formData, "experience")
      .map((v) => {
        const o = (v ?? {}) as Record<string, unknown>;
        return { years: clip(o.years, 20), role: clip(o.role, 80), place: clip(o.place, 80) };
      })
      .filter((r) => r.role || r.place)
      .slice(0, 20),
    // Socials (29 Nov): each as typed, kept only where it opens somewhere (socialHref); absent from the form, untouched.
    socials: formData.has("socials") ? socialsFrom(String(formData.get("socials") ?? "")) : undefined,
  });
  revalidateCoachProfile();
}

function socialsFrom(raw: string): CoachSocials {
  let o: Record<string, unknown> = {};
  try {
    const v = JSON.parse(raw);
    if (v && typeof v === "object") o = v as Record<string, unknown>;
  } catch {}
  const out: CoachSocials = {};
  for (const { key } of COACH_SOCIALS) {
    const v = clip(o[key], 200);
    if (v && socialHref(key, v)) out[key] = v;
  }
  return out;
}

export async function publishCoachProfileAction(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  const coachId = await profileCoachId(formData);
  const ok = setCoachProfilePublished(coachId, formData.get("published") === "1");
  revalidateCoachProfile();
  return ok ? { ok: true } : { ok: false, error: "Add your display name and save before publishing." };
}

function coachPhotoKind(v: FormDataEntryValue | null): CoachPhotoKind {
  return v === "candid" || v === "avatar" ? v : "hero";
}

export async function uploadCoachPhotoAction(formData: FormData) {
  const coachId = await profileCoachId(formData);
  const kind = coachPhotoKind(formData.get("kind"));
  const file = formData.get("file") as File | null;
  // Same checks as the client avatar.
  if (!file || file.size === 0 || file.size > 6 * 1024 * 1024) return;
  if (!file.type.startsWith("image/")) return;
  const current = getCoachProfile(coachId);
  const previous = (kind === "hero" ? current?.hero_path : kind === "candid" ? current?.candid_path : current?.avatar_path) ?? null;
  const original = Buffer.from(await file.arrayBuffer());
  // Kept shrunk, never the camera's original as well (4 Nov, Alex, fix 2: storage; fitPhoto).
  const fitted = await fitPhoto(original);
  const body = fitted?.bytes ?? original;
  const type = fitted?.type ?? file.type;
  const saved = saveCoachPhoto(coachId, kind, body, type);
  if (previous && keyOf(previous) !== keyOf(saved)) await deleteUpload(previous);
  await putUpload(saved, body, type);
  revalidateCoachProfile();
}

/** The coach's logo (Settings, Business details, 28 Oct; lib/brandMark.ts): made into the faint mark behind every
 *  screen of theirs and their clients'. Saved at once; ok, or why not. */
export async function uploadCoachLogoAction(formData: FormData): Promise<{ ok: true } | { ok: false; error: string }> {
  const coach = await requireCoach();
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return { ok: false, error: "Pick a picture first." };
  if (file.size > 10 * 1024 * 1024) return { ok: false, error: `${Math.round(file.size / 1024 / 1024)} MB is over 10 MB.` };
  if (!file.type.startsWith("image/")) return { ok: false, error: "That file isn't a picture." };
  const body = Buffer.from(await file.arrayBuffer());
  const mark = await makeLogoMark(body);
  if (!mark.ok) return mark;
  const original = await logoAsPng(body);
  const saved = saveCoachLogo(coach.id, original, mark.png);
  if (!saved) return { ok: false, error: "Not saved. Try again." };
  for (const old of saved.previous) if (old) await deleteUpload(old);
  await putUpload(saved.mark, mark.png, "image/png");
  await putUpload(saved.logo, original, "image/png");
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Back to the Norcoach star. */
export async function removeCoachLogoAction(): Promise<void> {
  const coach = await requireCoach();
  for (const old of removeCoachLogo(coach.id)) await deleteUpload(old);
  revalidatePath("/", "layout");
}

/** The coach's brand colour (19 Nov, Alex; lib/brandColour.ts): kept as picked, used darkened when white words would
 *  not read on it. Null, back to the ink. Saved at once. */
export async function setBrandColourAction(hex: string | null): Promise<{ ok: true; hex: string | null; changed: boolean } | { ok: false; error: string }> {
  const coach = await requireCoach();
  if (hex == null || hex.trim() === "") {
    if (!saveBrandColour(coach.id, null)) return { ok: false, error: "Not saved. Try again." };
    revalidatePath("/", "layout");
    return { ok: true, hex: null, changed: false };
  }
  const used = brandColour(hex);
  if (!used) return { ok: false, error: "That isn't a colour." };
  // Kept as the coach picked it, written the one way ('#rrggbb'), so a later rule reads their own pick.
  const picked = normalHex(hex);
  if (!picked || !saveBrandColour(coach.id, picked)) return { ok: false, error: "Not saved. Try again." };
  revalidatePath("/", "layout");
  return { ok: true, hex: used.hex, changed: used.changed };
}

/** The coach's banner (19 Nov, Alex): a wide wordmark made one colour as the logo is (makeBannerMark), drawn where
 *  NORCOACH is on their screens and their clients'. Saved at once; the banner as the page draws it, or why not. */
export async function uploadCoachBannerAction(formData: FormData): Promise<{ ok: true; banner: string; ratio: number } | { ok: false; error: string }> {
  const coach = await requireCoach();
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return { ok: false, error: "Pick a picture first." };
  if (file.size > 10 * 1024 * 1024) return { ok: false, error: `${Math.round(file.size / 1024 / 1024)} MB is over 10 MB.` };
  if (!file.type.startsWith("image/")) return { ok: false, error: "That file isn't a picture." };
  const body = Buffer.from(await file.arrayBuffer());
  let made: { png: Buffer; ratio: number };
  try {
    made = await makeBannerMark(body);
  } catch (error) {
    return { ok: false, error: error instanceof Error && error.message ? error.message : "That file isn't a picture we can read." };
  }
  const saved = saveCoachBanner(coach.id, made.png, made.ratio);
  if (!saved) return { ok: false, error: "Not saved. Try again." };
  if (saved.previous) await deleteUpload(saved.previous);
  await putUpload(saved.banner, made.png, "image/png");
  revalidatePath("/", "layout");
  return { ok: true, banner: coachBrand(coach.id).banner ?? saved.banner, ratio: made.ratio };
}

/** One of the coach's own card pictures (19 Nov, Alex: "do up to 5 per track"; lib/coachCards.ts), for all their
 *  clients in place of the stock ones. Saved at once; its path, or why not (a sixth is refused). */
export async function addCoachCardPictureAction(track: PhaseTrack, formData: FormData): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const coach = await requireCoach();
  if (!CARD_TRACKS.has(track)) return { ok: false, error: "Not saved. Try again." };
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return { ok: false, error: "Pick a picture first." };
  if (file.size > 10 * 1024 * 1024) return { ok: false, error: `${Math.round(file.size / 1024 / 1024)} MB is over 10 MB.` };
  if (!file.type.startsWith("image/")) return { ok: false, error: "That file isn't a picture." };
  const jpeg = await cardJpeg(Buffer.from(await file.arrayBuffer()));
  if (!jpeg) return { ok: false, error: "That file isn't a picture we can read." };
  const saved = addCoachCardPicture(coach.id, track, jpeg);
  if (!saved.ok) return saved;
  await putUpload(saved.saved, jpeg, "image/jpeg");
  revalidatePath("/", "layout");
  return { ok: true, path: saved.saved };
}

/** One of them taken off; a client who put it among their own keeps it. */
export async function removeCoachCardPictureAction(track: PhaseTrack, publicPath: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const coach = await requireCoach();
  if (!CARD_TRACKS.has(track)) return { ok: false, error: "Not removed. Try again." };
  const { removed, drop } = removeCoachCardPicture(coach.id, track, String(publicPath));
  if (!removed) return { ok: false, error: "Not removed. Try again." };
  if (drop) await deleteUpload(drop);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Back to the business name, else NORCOACH. */
export async function removeCoachBannerAction(): Promise<{ ok: true } | { ok: false; error: string }> {
  const coach = await requireCoach();
  const old = removeCoachBanner(coach.id);
  if (old) await deleteUpload(old);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removeCoachPhotoAction(formData: FormData) {
  const coachId = await profileCoachId(formData);
  const kind = coachPhotoKind(formData.get("kind"));
  const previous = removeCoachPhoto(coachId, kind);
  await deleteUpload(previous);
  revalidateCoachProfile();
}

export async function removeClientAvatarAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const previous = getClient(clientId)?.avatar_path ?? null;
  removeClientAvatar(clientId);
  await deleteUpload(previous);
  revalidatePath("/client");
  revalidatePath("/admin");
}

// The client's own contact details, edited from Settings. The session decides
// whose profile this is; the clientId in the form is only checked against it.
// The login email is not touched here: this is the contact email the coach
// sees on the member card.
export async function saveMyDetailsAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  if (!clientId) return;
  const field = (name: string) => {
    const v = String(formData.get(name) ?? "").trim();
    return v ? v.slice(0, 200) : null;
  };
  const str = (name: string) => String(formData.get(name) ?? "");
  // The phone as the coach's Details keeps it (6 Nov, Alex): the dial code apart from the number. A number typed with its
  // code in it (+31 6…) is split; a page from before sends no code and leaves the coach's as it is.
  const typed = field("phone");
  const split = typed ? splitTypedPhone(typed) : { code: null, number: "" };
  const pickedCode = str("phone_code").trim();
  const phoneCode = split.code ?? (isDialCode(pickedCode) ? pickedCode : null);
  patchClientProfile(clientId, {
    email: field("email"),
    phone: typed ? split.number || null : null,
    ...(formData.has("phone_code") || split.code ? { phone_code: phoneCode } : {}),
    // The address in its parts (23 Oct), as the coach's card saves it; a page from before the split posts the street alone.
    ...(ADDRESS_KEYS.every((k) => formData.has(k))
      ? cleanAddress({ address: str("address"), postcode: str("postcode"), city: str("city"), region: str("region"), country_code: str("country_code"), country: str("country") })
      : { address: field("address") }),
  });
  revalidatePath("/client");
  revalidatePath("/admin");
}

// ---- Food diary ------------------------------------------------------------

export async function searchFoodsAction(clientId: number, query: string): Promise<FoodOption[]> {
  const owner = await requireClientAccess(Number(clientId));
  return searchFoods(owner, String(query ?? "").slice(0, 80));
}

const gramsOf = (v: FormDataEntryValue | null) => {
  const n = Number(String(v ?? "").replace(",", ".").trim());
  return Number.isFinite(n) && n > 0 && n <= 5000 ? n : null;
};

// The food diary's actions leave /client alone (17 Oct): the diary reads its day back
// itself, and a revalidate re-rendered the whole client page inside every add,
// which made adding food slow and jumpy. Leaving the diary refreshes the page once.
/** The day as it now is comes back (17 Oct), so the diary needs one round trip, not a save and then a read. */
export async function addFoodEntryAction(formData: FormData): Promise<FoodDiaryView | null> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const date = String(formData.get("date") ?? "");
  const meal = String(formData.get("meal") ?? "");
  const foodId = String(formData.get("foodId") ?? "");
  const grams = gramsOf(formData.get("grams"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !hasFoodMeal(await fetchClientFood(clientId, "action.food.add", { dates: [date] }), clientId, meal, date) || !foodId || grams == null) return null;
  const serving = String(formData.get("serving") ?? "").trim().slice(0, 80) || null;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it adds no second food. The day is read after
  // it either way, so the answer is the day as it now is (and no day is kept with the key). Through the food diary's
  // door (quest 8 part 1): with FOOD_STORE=pg the key is claimed in the write's own transaction.
  const addKey = onceKeyOf(formData);
  await once(`addFoodEntryAction:${clientId}`, addKey, async () => {
    await writeFood("w.entry.add", clientId, { span: { dates: [date] } }, (box) => void addFoodEntry(box, clientId, date, meal as FoodMeal, foodId, grams, serving), { once: takenKeyOf(`addFoodEntryAction:${clientId}`, addKey) });
    revalidatePath("/admin");
  });
  const food = await fetchClientFood(clientId, "action.food.add");
  return getFoodDiary(food, clientId, date, await fetchFoodComments(clientId, "action.food.add"));
}

export async function updateFoodEntryAction(formData: FormData): Promise<FoodDiaryView | null> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(formData.get("id"));
  const grams = gramsOf(formData.get("grams"));
  if (!Number.isInteger(id) || grams == null) return null;
  const serving = String(formData.get("serving") ?? "").trim().slice(0, 80) || null;
  await writeFood("w.entry.update", clientId, { entryIds: [id] }, (box) => updateFoodEntry(box, clientId, id, grams, serving));
  revalidatePath("/admin");
  const date = String(formData.get("date") ?? "");
  if (!diaryDateOk(date)) return null;
  const food = await fetchClientFood(clientId, "action.food.update");
  return getFoodDiary(food, clientId, date, await fetchFoodComments(clientId, "action.food.update"));
}

export async function removeFoodEntryAction(formData: FormData): Promise<FoodDiaryView | null> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) return null;
  await writeFood("w.entry.remove", clientId, { entryIds: [id] }, (box) => removeFoodEntry(box, clientId, id));
  revalidatePath("/admin");
  const date = String(formData.get("date") ?? "");
  if (!diaryDateOk(date)) return null;
  const food = await fetchClientFood(clientId, "action.food.remove");
  return getFoodDiary(food, clientId, date, await fetchFoodComments(clientId, "action.food.remove"));
}

/** Returns the new food's id ("custom:12") so the diary can add it straight away. */
export async function addCustomFoodAction(formData: FormData): Promise<string | null> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  const num = (k: string, max: number) => {
    const n = Number(String(formData.get(k) ?? "").replace(",", ".").trim() || "0");
    return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
  };
  const kcal = num("kcal", 2000);
  const protein = num("protein", 100);
  const carbs = num("carbs", 100);
  const fat = num("fat", 100);
  if (!name || kcal == null || protein == null || carbs == null || fat == null) return null;
  const servingLabel = String(formData.get("servingLabel") ?? "").trim().slice(0, 40) || null;
  const servingGrams = gramsOf(formData.get("servingGrams"));
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the food the first made.
  return once(`addCustomFoodAction:${clientId}`, onceKeyOf(formData), () => {
    const row = addCustomFood(clientId, { name, kcal, protein, carbs, fat, servingLabel: servingLabel && servingGrams ? servingLabel : null, servingGrams: servingLabel && servingGrams ? servingGrams : null });
    return `custom:${row.id}`;
  });
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
// The diary steps back through the last month; nothing after today.
function diaryDateOk(date: string, daysBack = 30): boolean {
  if (!DATE.test(date)) return false;
  const today = localDateStr();
  const floor = new Date(`${today}T00:00:00`);
  floor.setDate(floor.getDate() - daysBack);
  return date <= today && date >= localDateStr(floor);
}

export async function getFoodDiaryAction(clientId: number, date: string, opening = false): Promise<FoodDiaryView | null> {
  const owner = await requireClientAccess(Number(clientId));
  // Reading reaches back a year (24 Oct, Alex: a coach's link to an older day opened today); writing keeps its 30 days.
  if (!diaryDateOk(String(date), 366)) return null;
  // A day being opened lets go of an empty Rest pick (a write inside this read, as before: the food diary's door).
  // With FOOD_STORE=pg the day is read first and written only when there is a pick to let go, so opening a day is no
  // transaction (memory mode as before: the write returns at once when there is nothing to let go).
  if (opening && (!FOOD_PG || restDayToRelease(await fetchClientFood(owner, "action.food.diary", { dates: [String(date)] }), owner, String(date))))
    await writeFood("w.day.release", owner, { span: { dates: [String(date)] } }, (box) => releaseEmptyRestDay(box, owner, String(date)));
  const food = await fetchClientFood(owner, "action.food.diary");
  return getFoodDiary(food, owner, String(date), await fetchFoodComments(owner, "action.food.diary"));
}

export async function addFoodMealAction(formData: FormData): Promise<string | null> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const name = String(formData.get("name") ?? "").trim().slice(0, 30);
  const date = String(formData.get("date") ?? "");
  if (!name || !diaryDateOk(date)) return null;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the meal the first made.
  const key = onceKeyOf(formData);
  return once(`addFoodMealAction:${clientId}`, key, () =>
    writeFood("w.meal.add", clientId, { span: { dates: [date] } }, (box) => `m:${addFoodMeal(box, clientId, name, date).id}`, { once: takenKeyOf(`addFoodMealAction:${clientId}`, key) })
  );
}

export async function renameFoodMealAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(String(formData.get("meal") ?? "").replace(/^m:/, ""));
  const name = String(formData.get("name") ?? "").trim().slice(0, 30);
  if (!Number.isInteger(id) || !name) return;
  await writeFood("w.meal.rename", clientId, {}, (box) => renameFoodMeal(box, clientId, id, name));
}

export async function removeFoodMealAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(String(formData.get("meal") ?? "").replace(/^m:/, ""));
  if (!Number.isInteger(id)) return;
  const date = String(formData.get("date") ?? "");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
  // Its rows on any day (whether any still holds it) and that day's photo: one transaction with FOOD_STORE=pg.
  const gone = await writeFood("w.meal.remove", clientId, { span: { dates: day ? [day] : [] }, meals: [`m:${id}`] }, (box) => removeFoodMeal(box, clientId, id, day));
  for (const was of gone ?? []) await deleteUpload(was);
  revalidatePath("/admin");
  revalidatePath("/client");
}

export async function copyFoodMealAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const fromDate = String(formData.get("fromDate") ?? "");
  const fromMeal = String(formData.get("fromMeal") ?? "");
  const toDate = String(formData.get("toDate") ?? "");
  const toMeal = String(formData.get("toMeal") ?? "");
  if (!DATE.test(fromDate) || !diaryDateOk(toDate)) return;
  await writeFood("w.meal.copy", clientId, { span: { dates: [fromDate, toDate] } }, (box) => copyFoodMeal(box, clientId, fromDate, fromMeal, toDate, toMeal));
  revalidatePath("/client");
  revalidatePath("/admin");
}

export async function setFoodDayTypeAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const date = String(formData.get("date") ?? "");
  const dayType = formData.get("dayType");
  if (!diaryDateOk(date) || (dayType !== "training" && dayType !== "rest")) return;
  await writeFood("w.day.type", clientId, { span: { dates: [date] } }, (box) => setFoodDayType(box, clientId, date, dayType));
  revalidatePath("/admin");
}

export async function reorderFoodMealsAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const date = String(formData.get("date") ?? "");
  if (!DATE.test(date)) return;
  const ids = String(formData.get("order") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);
  await writeFood("w.meal.reorder", clientId, { span: { dates: [date] } }, (box) => reorderFoodMeals(box, clientId, date, ids));
}

export async function pushFoodDayAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const date = String(formData.get("date") ?? "");
  if (!diaryDateOk(date)) return;
  await writeFood("w.day.push", clientId, { span: { dates: [date] } }, (box) => pushFoodDayToCalorieLog(box, clientId, date));
  revalidatePath("/admin");
}

export async function saveMealAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const date = String(formData.get("date") ?? "");
  const meal = String(formData.get("meal") ?? "");
  const name = String(formData.get("name") ?? "").trim().slice(0, 40);
  if (!DATE.test(date) || !name) return;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it saves no second meal. Save meal is one
  // transaction with FOOD_STORE=pg: the saved meal, its picture and the slot's rows stamped with it.
  const key = onceKeyOf(formData);
  await once(`saveMealAction:${clientId}`, key, () =>
    writeFood("w.savedMeal.save", clientId, { span: { dates: [date] } }, (box) => void saveMeal(box, clientId, date, meal, name), { once: takenKeyOf(`saveMealAction:${clientId}`, key) })
  );
}

/** A saved meal made what a slot holds that day (11 Nov, Alex), the foods added that day included. */
export async function updateSavedMealFromSlotAction(formData: FormData): Promise<boolean> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const date = String(formData.get("date") ?? "");
  const meal = String(formData.get("meal") ?? "");
  if (!DATE.test(date) || !meal) return false;
  // Taken once (one-time key): sent again after a dropped signal, it changes nothing twice. One transaction (Update {name}).
  const key = onceKeyOf(formData);
  const done = await once(`updateSavedMealFromSlotAction:${clientId}`, key, () =>
    writeFood("w.savedMeal.update", clientId, { span: { dates: [date] } }, (box) => updateSavedMealFromSlot(box, clientId, date, meal), { once: takenKeyOf(`updateSavedMealFromSlotAction:${clientId}`, key) })
  );
  if (done) revalidatePath("/client");
  return !!done;
}

/** Create a meal (10 Nov, Alex): the card named, filled after. Its id, null when it wasn't saved. */
export async function createSavedMealCardAction(formData: FormData): Promise<number | null> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const name = String(formData.get("name") ?? "").trim().slice(0, 40);
  if (!name) return null;
  const slot = String(formData.get("slot") ?? "") || null;
  const key = onceKeyOf(formData);
  const id = await once(`createSavedMealCardAction:${clientId}`, key, () =>
    writeFood("w.savedMeal.create", clientId, {}, (box) => createSavedMeal(box, clientId, name, [], slot)?.id ?? null, { once: takenKeyOf(`createSavedMealCardAction:${clientId}`, key) })
  );
  if (id != null) revalidatePath("/client");
  return id;
}

/** Create a day (10 Nov, Alex): named, the four standard cards on it. Its id, null when it wasn't saved. */
export async function createSavedDayAction(formData: FormData): Promise<number | null> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const name = String(formData.get("name") ?? "");
  const key = onceKeyOf(formData);
  const id = await once(`createSavedDayAction:${clientId}`, key, () =>
    writeFood("w.savedDay.create", clientId, {}, (box) => createBlankSavedDay(box, clientId, name)?.id ?? null, { once: takenKeyOf(`createSavedDayAction:${clientId}`, key) })
  );
  if (id != null) revalidatePath("/client");
  return id;
}

export async function renameSavedDayAction(formData: FormData): Promise<boolean> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) return false;
  const done = await writeFood("w.savedDay.rename", clientId, {}, (box) => renameSavedDay(box, clientId, id, String(formData.get("name") ?? "")));
  if (done) revalidatePath("/client");
  return done;
}

/** The key that means the day's own picture rather than one of its cards'. */
const DAY_COVER = "@cover";

/** A card on a saved day, changed as a day's card is. True once the server has it. */
export async function changeSavedDayCardAction(formData: FormData): Promise<boolean> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(formData.get("id"));
  const op = String(formData.get("op") ?? "");
  const key = String(formData.get("key") ?? "");
  const name = String(formData.get("name") ?? "");
  const index = Number(formData.get("index"));
  const foodId = String(formData.get("foodId") ?? "");
  const grams = Number(formData.get("grams"));
  const serving = String(formData.get("serving") ?? "") || null;
  if (!Number.isInteger(id) || !key) return false;
  let gone: string[] = [];
  const onceKey = onceKeyOf(formData);
  const done = await once(`changeSavedDayCardAction:${clientId}`, onceKey, () =>
    writeFood(
      op === "picture-remove" || op === "card-remove" ? "w.savedDay.picture" : "w.savedDay.card",
      clientId,
      {},
      (box) => {
        switch (op) {
          case "card-add":
            return addSavedDayCard(box, clientId, id, key, name);
          case "card-order":
            return reorderSavedDayCards(box, clientId, id, String(formData.get("order") ?? "").split(","));
          case "card-rename":
            return renameSavedDayCard(box, clientId, id, key, name);
          case "card-remove": {
            const files = removeSavedDayCard(box, clientId, id, key);
            gone = files ?? [];
            return files != null;
          }
          case "food-add":
            return addSavedDayFood(box, clientId, id, key, { foodId, grams, serving });
          case "food-update":
            return Number.isInteger(index) && updateSavedDayFood(box, clientId, id, key, index, foodId, grams, serving);
          case "food-remove":
            return Number.isInteger(index) && removeSavedDayFood(box, clientId, id, key, index, foodId);
          case "picture-remove":
            gone = key === DAY_COVER ? removeSavedDayCover(box, clientId, id) : removeSavedDayPicture(box, clientId, id, key);
            return true;
          default:
            return false;
        }
      },
      { once: takenKeyOf(`changeSavedDayCardAction:${clientId}`, onceKey) }
    )
  );
  for (const was of gone) await deleteUpload(was);
  if (done) revalidatePath("/client");
  return done;
}

export async function uploadSavedDayPictureAction(formData: FormData): Promise<boolean> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(formData.get("id"));
  const key = String(formData.get("key") ?? "");
  const file = formData.get("file") as File | null;
  if (!Number.isInteger(id) || !key || !file || file.size === 0) return false;
  const original = Buffer.from(await file.arrayBuffer());
  const fitted = await fitPhoto(original);
  const buffer = fitted?.bytes ?? original;
  const type = fitted?.type ?? (file.type || "image/jpeg");
  const saved = await writeFood("w.savedDay.picture", clientId, {}, (box) => (key === DAY_COVER ? setSavedDayCover(box, clientId, id, buffer, type) : setSavedDayPicture(box, clientId, id, key, buffer, type)));
  if (!saved) return false;
  for (const was of saved.gone) await deleteUpload(was);
  await putUpload(saved.path, buffer, type);
  await prepareChatMedia(saved.path, "image", buffer);
  revalidatePath("/client");
  return true;
}

export async function deleteSavedMealAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) return;
  // Its picture's file goes only when nothing else shows it.
  for (const was of await writeFood("w.savedMeal.delete", clientId, {}, (box) => deleteSavedMeal(box, clientId, id))) await deleteUpload(was);
  revalidatePath("/client");
}

// A saved meal changed on its own card (10 Nov, Alex). True once the server has it, so the card can say when it hasn't.
export async function renameSavedMealAction(formData: FormData): Promise<boolean> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) return false;
  const done = await writeFood("w.savedMeal.rename", clientId, {}, (box) => renameSavedMeal(box, clientId, id, String(formData.get("name") ?? "")));
  if (done) revalidatePath("/client");
  return done;
}

export async function changeSavedMealFoodAction(formData: FormData): Promise<boolean> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(formData.get("id"));
  const op = String(formData.get("op") ?? "");
  const index = Number(formData.get("index"));
  const foodId = String(formData.get("foodId") ?? "");
  const grams = Number(formData.get("grams"));
  const serving = String(formData.get("serving") ?? "") || null;
  if (!Number.isInteger(id) || !foodId) return false;
  // Its one-time key: sent again, the food goes in once.
  const key = onceKeyOf(formData);
  const done = await once(`changeSavedMealFoodAction:${clientId}`, key, () =>
    writeFood(
      "w.savedMeal.food",
      clientId,
      {},
      (box) => {
        if (op === "add") return addSavedMealFood(box, clientId, id, { foodId, grams, serving });
        if (!Number.isInteger(index)) return false;
        if (op === "update") return updateSavedMealFood(box, clientId, id, index, foodId, grams, serving);
        if (op === "remove") return removeSavedMealFood(box, clientId, id, index, foodId);
        return false;
      },
      { once: takenKeyOf(`changeSavedMealFoodAction:${clientId}`, key) }
    )
  );
  if (done) revalidatePath("/client");
  return done;
}

export async function uploadSavedMealPictureAction(formData: FormData): Promise<boolean> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(formData.get("id"));
  const file = formData.get("file") as File | null;
  if (!Number.isInteger(id) || !file || file.size === 0) return false;
  const original = Buffer.from(await file.arrayBuffer());
  const fitted = await fitPhoto(original);
  const buffer = fitted?.bytes ?? original;
  const type = fitted?.type ?? (file.type || "image/jpeg");
  const saved = await writeFood("w.savedMeal.picture", clientId, {}, (box) => setSavedMealPicture(box, clientId, id, buffer, type));
  if (!saved) return false;
  for (const was of saved.gone) await deleteUpload(was);
  await putUpload(saved.path, buffer, type);
  await prepareChatMedia(saved.path, "image", buffer);
  revalidatePath("/admin");
  revalidatePath("/client");
  return true;
}

export async function removeSavedMealPictureAction(formData: FormData): Promise<boolean> {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) return false;
  for (const was of await writeFood("w.savedMeal.picture", clientId, {}, (box) => removeSavedMealPicture(box, clientId, id))) await deleteUpload(was);
  revalidatePath("/admin");
  revalidatePath("/client");
  return true;
}

export async function addSavedMealAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(formData.get("id"));
  const date = String(formData.get("date") ?? "");
  const meal = String(formData.get("meal") ?? "");
  if (!Number.isInteger(id) || !diaryDateOk(date)) return;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, its foods are not added twice. Using a saved meal
  // is one transaction with FOOD_STORE=pg: all its foods, or none.
  const key = onceKeyOf(formData);
  await once(`addSavedMealAction:${clientId}`, key, () =>
    writeFood("w.savedMeal.use", clientId, { span: { dates: [date] } }, (box) => void addSavedMeal(box, clientId, id, date, meal), { once: takenKeyOf(`addSavedMealAction:${clientId}`, key) })
  );
}

/** Add a meal, Copy a meal (10 Nov, Alex): the saved meal as a new card on the day. */
export async function addSavedMealCardAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(formData.get("id"));
  const date = String(formData.get("date") ?? "");
  if (!Number.isInteger(id) || !diaryDateOk(date)) return;
  // The card and its foods in one transaction with FOOD_STORE=pg.
  const key = onceKeyOf(formData);
  await once(`addSavedMealCardAction:${clientId}`, key, async () => {
    await writeFood("w.savedMeal.useCard", clientId, { span: { dates: [date] } }, (box) => void addSavedMealCard(box, clientId, id, date), { once: takenKeyOf(`addSavedMealCardAction:${clientId}`, key) });
    revalidatePath("/admin");
    revalidatePath("/client");
  });
}

// ---- Open Food Facts ---------------------------------------------------------

/** Packaged products by name. { error } when the service does not answer. */
export async function searchPackagedAction(clientId: number, query: string): Promise<{ rows: FoodOption[]; error?: string }> {
  await requireClientAccess(Number(clientId));
  try {
    const products = await searchOpenFoodFacts(String(query ?? "").slice(0, 80));
    return { rows: rememberOffProducts(products) };
  } catch {
    return { rows: [], error: "Open Food Facts did not answer. Try again in a moment." };
  }
}

/** One product by barcode, from the store when known, else fetched. null: not in Open Food Facts. */
export async function lookupBarcodeAction(clientId: number, barcode: string): Promise<{ food: FoodOption | null; error?: string }> {
  await requireClientAccess(Number(clientId));
  const code = String(barcode ?? "").replace(/\D/g, "").slice(0, 20);
  if (!code) return { food: null };
  const known = getOffFoodByCode(code);
  if (known) return { food: known };
  try {
    const product = await lookupOpenFoodFacts(code);
    if (!product) return { food: null };
    return { food: rememberOffProducts([product])[0] ?? null };
  } catch {
    return { food: null, error: "Open Food Facts did not answer. Try again in a moment." };
  }
}

export async function copyFoodDayAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const fromDate = String(formData.get("fromDate") ?? "");
  const toDate = String(formData.get("toDate") ?? "");
  if (!DATE.test(fromDate) || !diaryDateOk(toDate) || fromDate === toDate) return;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, the day's foods are not copied twice.
  const key = onceKeyOf(formData);
  await once(`copyFoodDayAction:${clientId}`, key, async () => {
    await writeFood("w.day.copy", clientId, { span: { dates: [fromDate, toDate] } }, (box) => void copyFoodDay(box, clientId, fromDate, toDate), { once: takenKeyOf(`copyFoodDayAction:${clientId}`, key) });
    revalidatePath("/admin");
  });
}

export async function saveDayAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const date = String(formData.get("date") ?? "");
  const name = String(formData.get("name") ?? "").trim().slice(0, 40);
  if (!DATE.test(date) || !name) return;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it saves no second day.
  const key = onceKeyOf(formData);
  await once(`saveDayAction:${clientId}`, key, async () => {
    await writeFood("w.savedDay.save", clientId, { span: { dates: [date] } }, (box) => void saveDay(box, clientId, date, name), { once: takenKeyOf(`saveDayAction:${clientId}`, key) });
    revalidatePath("/client");
  });
}

export async function deleteSavedDayAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) return;
  for (const was of await writeFood("w.savedDay.delete", clientId, {}, (box) => deleteSavedDay(box, clientId, id))) await deleteUpload(was);
  revalidatePath("/client");
}

export async function addSavedDayAction(formData: FormData) {
  const clientId = await requireClientAccess(Number(formData.get("clientId")));
  const id = Number(formData.get("id"));
  const date = String(formData.get("date") ?? "");
  if (!Number.isInteger(id) || !diaryDateOk(date)) return;
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, its foods are not added twice. Using a saved
  // day is one transaction with FOOD_STORE=pg (its cards, foods and pictures), the meal order put on the client after.
  const key = onceKeyOf(formData);
  await once(`addSavedDayAction:${clientId}`, key, async () => {
    await writeFood("w.savedDay.use", clientId, { span: { dates: [date] } }, (box) => void addSavedDay(box, clientId, id, date), { once: takenKeyOf(`addSavedDayAction:${clientId}`, key) });
    revalidatePath("/admin");
    revalidatePath("/client");
  });
}

// ---- Settings (the redesign's rail): the coach's business and invoicing ----

export async function saveCoachBusinessAction(b: CoachBusiness) {
  const coach = await requireCoach();
  saveCoachBusiness(coach.id, b ?? {});
  revalidatePath("/admin/redesign/settings");
}

export async function saveCoachInvoicingAction(i: CoachInvoicing) {
  const coach = await requireCoach();
  saveCoachInvoicing(coach.id, i ?? {});
  revalidatePath("/admin/redesign/settings");
}

/** Settings, Notifications (27 Oct): what reaches the coach's phone, and quiet hours. */
export async function saveCoachNotifyAction(n: CoachNotify) {
  const coach = await requireCoach();
  saveCoachNotify(coach.id, n ?? {});
  revalidatePath("/admin/redesign/settings");
}

/** Settings, Preferences (27 Oct): kg or lbs by default, and the coach's time zone. */
export async function saveCoachPreferencesAction(p: { units?: string; timezone?: string }) {
  const coach = await requireCoach();
  saveCoachPreferences(coach.id, p ?? {});
  revalidatePath("/admin/redesign", "layout");
}

// ---- Invoices in the redesign (the client's Invoices tab) ----

/** `pays` (26 Nov, Alex: docs/boards/invoice-new-mockup.html, B): link (card, iDEAL, Apple Pay on the coach's Stripe)
    or bank transfer; `auto`: Charge automatically, on a repeat paid by link. */
export async function createInvoiceAction(clientId: number, v: NewInvoice & { repeat?: InvoiceEvery | null; template?: string | null; planId?: string | null; auto?: boolean | null; /** Start billing from the Billing card (29 Nov): refused, nothing made, when it would not bill their plan. */ startBilling?: boolean }, onceKey?: string) {
  const coach = await coachForClient(Number(clientId));
  if (!coach) return null;
  // The card's Start billing makes the plan's series or nothing (29 Nov, review): never a second invoice and an unlinked
  // series when billing already runs, or the plan was changed under it.
  if (v.startBilling && (!v.planId || v.planId !== clientPlanId(Number(clientId)) || clientPlanSeries(Number(clientId)) || (getData().clients.find((c) => c.id === Number(clientId))?.invoice_repeats?.length ?? 0) > 0)) return null;
  const pays: InvoicePays = v.pays === "bank" ? "bank" : "link";
  // Taken once (6 Nov, one-time key): sent again after a dropped signal, it answers the invoice the first made, never a
  // second invoice (or series) for the same work.
  return once(`createInvoiceAction:${Number(clientId)}`, onceKeyOf(onceKey), () => {
    // Only what the coach types: the series and who made it are this action's to say, never the browser's.
    const id = createInvoice(coach.id, Number(clientId), { issueDate: v.issueDate, lines: v.lines, note: v.note, sent: v.sent, pays });
    if (id != null && v.sent) tellClientAboutInvoice(id, "unpaid");
    // Repeat (21 Oct): this one is the first; the series makes the rest on their days.
    // Start billing (28 Oct): the series bills the client's plan, tied to it while it is still theirs and nothing bills it yet.
    const planId = v.planId && v.planId === clientPlanId(Number(clientId)) && !clientPlanSeries(Number(clientId)) ? v.planId : undefined;
    if (id != null && v.repeat) {
      addInvoiceRepeat(Number(clientId), { every: v.repeat, issueDate: v.issueDate, lines: v.lines, note: v.note, send: !!v.sent, template: v.template ?? undefined, firstInvoiceId: id, planId, pays, auto: pays === "link" && !!v.auto });
      // A price changed on the plan's line is the client's own price (26 Nov, Alex: "the series keeps his"), from this
      // first invoice on; the plan's own price is none.
      const plan = planId ? listCoachPlans(coach.id, true).find((p) => p.id === planId) : undefined;
      const lines = Array.isArray(v.lines) ? v.lines : [];
      const line = plan && lines.length ? lines[planLineIndexOf(lines, plan.name)] : undefined;
      const typed = line ? Math.round((Number(line.unit_price) || 0) * 100) / 100 : null;
      if (plan && typed != null && typed > 0) setClientPlanPrice(coach.id, Number(clientId), typed, { since: v.issueDate });
    }
    revalidatePath("/admin");
    revalidatePath("/client");
    return id;
  });
}

/**
 * A running series changed from its next invoice on (26 Nov, Alex: the Billing card's Edit lines, Switch to bank
 * transfer, Charge automatically): its lines, how often, how it is paid. Invoices already made never change. Answers
 * whether it changed.
 */
export async function updateInvoiceRepeatAction(clientId: number, repeatId: string, v: { lines?: InvoiceLine[]; every?: InvoiceEvery; pays?: InvoicePays; auto?: boolean; next?: string }): Promise<boolean> {
  if (!(await coachForClient(Number(clientId)))) return false;
  const patch: { lines?: InvoiceLine[]; every?: InvoiceEvery; pays?: InvoicePays; auto?: boolean; next?: string } = {};
  if (typeof v?.next === "string") patch.next = v.next;
  if (Array.isArray(v?.lines)) patch.lines = v.lines;
  if (v?.every === "week" || v?.every === "2weeks" || v?.every === "month") patch.every = v.every;
  if (v?.pays === "bank" || v?.pays === "link") patch.pays = v.pays;
  if (typeof v?.auto === "boolean") patch.auto = v.auto;
  // Link only where the coach takes payments online (29 Nov, review): never a Pay button that can't work.
  if (patch.pays === "link" && !canPayOnline(coachUserIdOf(Number(clientId)))) return false;
  const ok = updateInvoiceRepeat(Number(clientId), String(repeatId), patch);
  revalidatePath("/admin");
  return ok;
}

// ---- Invoice templates and recurring invoices (21 Oct, Alex).

/** Saves the lines as a template under a name (the same name replaces it). Whether it saved, and the coach's templates after. */
export async function saveInvoiceTemplateAction(v: { name: string; lines: InvoiceLine[]; note?: string }) {
  const coach = await requireCoach();
  const id = saveInvoiceTemplate(coach.id, v);
  revalidatePath("/admin");
  return { ok: id != null, list: listInvoiceTemplates(coach.id) };
}

export async function deleteInvoiceTemplateAction(id: string) {
  const coach = await requireCoach();
  deleteInvoiceTemplate(coach.id, String(id));
  revalidatePath("/admin");
  return listInvoiceTemplates(coach.id);
}

export async function setInvoiceRepeatPausedAction(clientId: number, id: string, paused: boolean) {
  if (!(await coachForClient(Number(clientId)))) return;
  setInvoiceRepeatPaused(Number(clientId), String(id), !!paused);
  revalidatePath("/admin");
}

export async function stopInvoiceRepeatAction(clientId: number, id: string) {
  if (!(await coachForClient(Number(clientId)))) return;
  stopInvoiceRepeat(Number(clientId), String(id));
  revalidatePath("/admin");
}

export async function setInvoiceStatusByIdAction(invoiceId: number, status: "unpaid" | "sent" | "paid" | "due") {
  if (!(await coachForClient(clientIdForInvoice(Number(invoiceId))))) return;
  if (!["unpaid", "sent", "paid", "due"].includes(status)) return;
  const before = getData().invoices.find((i) => i.id === Number(invoiceId))?.status;
  setInvoiceStatusFrozen(Number(invoiceId), status);
  if (before) tellClientAboutInvoice(Number(invoiceId), before);
  // Paid by hand: its checkout still open can't take the money as well (26 Nov, Alex).
  if (status === "paid" && before !== "paid") void expireOpenCheckouts(Number(invoiceId));
  revalidatePath("/admin");
  revalidatePath("/client");
}

/**
 * Mark paid by hand (26 Nov, Alex: docs/boards/client-invoices-mockup.html, A: "the status pill stops being a menu…
 * the actions are words in the opened row"): a bank transfer, cash or other, on an invoice sent and not paid. Its
 * history says "Marked paid, bank transfer, by Finlay"; its open checkout is closed on Stripe so it can't be paid twice.
 * Answers whether it was marked.
 */
export async function markInvoicePaidAction(invoiceId: number, v: { via: "bank" | "cash" | "other" }): Promise<boolean> {
  const id = Number(invoiceId);
  if (!(await coachForClient(clientIdForInvoice(id)))) return false;
  const inv = getData().invoices.find((i) => i.id === id);
  if (!inv || inv.status === "paid" || inv.status === "unpaid" || inv.refunded_at) return false;
  const method = v?.via === "cash" || v?.via === "other" ? v.via : "bank";
  const before = inv.status;
  setInvoiceStatusFrozen(id, "paid", { method });
  tellClientAboutInvoice(id, before);
  void expireOpenCheckouts(id);
  revalidatePath("/admin");
  revalidatePath("/client");
  return true;
}

/** Not paid (26 Nov, Alex): a paid invoice set back to Sent, as by mistake; its history says so. One paid through
 *  Stripe is set back too (the money is the coach's to refund on Stripe). Answers whether it changed. */
export async function markInvoiceUnpaidAction(invoiceId: number): Promise<boolean> {
  const id = Number(invoiceId);
  if (!(await coachForClient(clientIdForInvoice(id)))) return false;
  const inv = getData().invoices.find((i) => i.id === id);
  if (!inv || inv.status !== "paid" || inv.refunded_at) return false;
  setInvoiceStatusFrozen(id, "sent");
  revalidatePath("/admin");
  revalidatePath("/client");
  return true;
}

/** What Remind or Send link again did: `email` where its email stands (sent, mail off here, no address, failed). */
export type InvoiceNudge = { ok: true; email: InvoiceMailAnswer } | { ok: false; error: "not_owed" | "already_today" | "no_email" | "failed" };

/**
 * Remind (26 Nov, Alex: docs/boards/client-invoices-mockup.html, A, "Reminder sent, by Finlay"): on an invoice sent and
 * not paid, once a day at most. The client is emailed a reminder ("Reminder: invoice 20260004", the invoice email's
 * design, its Pay when paid by link, the bank details when by bank) where invoice emails can go, and gets a bell
 * notification in the Invoices group (its push following their notification switches) whether or not the email went.
 */
export async function remindInvoiceAction(invoiceId: number): Promise<InvoiceNudge> {
  const id = Number(invoiceId);
  if (!(await coachForClient(clientIdForInvoice(id)))) return { ok: false, error: "failed" };
  const inv = getData().invoices.find((i) => i.id === id);
  if (!inv || !OWED_STATES.includes(invoiceStateOf(inv))) return { ok: false, error: "not_owed" };
  if (remindedToday(inv)) return { ok: false, error: "already_today" };
  if (!clientBillingEmail(inv.client_id)) return { ok: false, error: "no_email" };
  // Written first, so a second tap while the email is on its way is already today's.
  addInvoiceEvent(id, { kind: "reminded", by: "coach" });
  const name = inv.number ?? "an invoice";
  noteChange(inv.client_id, `Sent a reminder for invoice ${name}`, { tab: "invoices", label: "See your invoices", key: `invoice-reminder:${id}`, ref: id, push: true });
  const email = await sendInvoiceMailNow(id, "reminder");
  revalidatePath("/admin");
  revalidatePath("/client");
  return { ok: true, email };
}

/** Send link again (26 Nov, Alex): the invoice email once more, on an invoice sent and not paid; "emailed" in its
 *  history when it went. */
export async function sendInvoiceLinkAction(invoiceId: number): Promise<InvoiceNudge> {
  const id = Number(invoiceId);
  if (!(await coachForClient(clientIdForInvoice(id)))) return { ok: false, error: "failed" };
  const inv = getData().invoices.find((i) => i.id === id);
  if (!inv || !OWED_STATES.includes(invoiceStateOf(inv))) return { ok: false, error: "not_owed" };
  if (!clientBillingEmail(inv.client_id)) return { ok: false, error: "no_email" };
  const email = await sendInvoiceMailNow(id, "again");
  revalidatePath("/admin");
  return email === "no_email" ? { ok: false, error: "no_email" } : { ok: true, email };
}

// The client hears about an invoice when it first reaches them (a buzz) and
// when it is marked paid (in the app only). "Not sent" is never theirs to see.
function tellClientAboutInvoice(invoiceId: number, before: string) {
  const inv = getData().invoices.find((i) => i.id === invoiceId);
  if (!inv || inv.status === before) return;
  const name = inv.number ?? "an invoice";
  if (before === "unpaid" && inv.status !== "unpaid" && inv.status !== "paid") {
    noteChange(inv.client_id, `Sent you invoice ${name}`, { tab: "invoices", label: "See your invoices", key: `invoice-sent:${invoiceId}`, ref: invoiceId, push: true });
  } else if (inv.status === "paid") {
    noteChange(inv.client_id, `Marked invoice ${name} paid`, { tab: "invoices", label: "See your invoices", key: `invoice-paid:${invoiceId}`, ref: invoiceId });
  }
}

export async function deleteInvoiceAction(invoiceId: number) {
  if (!(await coachForClient(clientIdForInvoice(Number(invoiceId))))) return false;
  const ok = deleteUnsentInvoice(Number(invoiceId));
  revalidatePath("/admin");
  return ok;
}

// ---- Online payments (lib/stripe.ts, lib/payments.ts) ----

/** The coach starts or finishes connecting Stripe: answers with Stripe onboarding page to go to. */
export async function connectStripeAction(): Promise<{ url?: string; error?: string }> {
  const coach = await requireCoach();
  if (!stripeConfigured()) return { error: "Online payments are not switched on yet." };
  const base = appUrl();
  if (!base) return { error: "The app does not know its own address (APP_URL)." };
  try {
    let account = getCoachPayments(coach.id).stripe_account_id;
    if (!account) {
      const b = getCoachSettings(coach.id).business ?? {};
      account = await createCoachAccount(b.billing_email || coach.email, b.country_code || null);
      setCoachPayments(coach.id, { stripe_account_id: account, stripe_status: "pending" });
    }
    const back = `${base}/settings?stripe=back#invoicing`;
    return { url: await onboardingLink(account, back, `${base}/settings?stripe=retry#invoicing`) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Stripe did not answer. Try again." };
  }
}

/** Forgets the connection here; the Stripe account itself stays the coach own. */
export async function disconnectStripeAction() {
  const coach = await requireCoach();
  setCoachPayments(coach.id, null);
  revalidatePath("/admin/redesign/settings");
}

/**
 * The client pays one of their invoices: answers with the Stripe checkout to go to. Through the one checkout an invoice
 * (26 Nov, Alex: it made a fresh checkout on every tap, with no idempotency, and its way back never confirmed): a
 * second tap gets the same open checkout, and Stripe sends the client back through /invoice/<id>/paid, which confirms
 * the payment with Stripe before the client's own invoice page says Paid. `auto`: "Pay automatically from now on"
 * ticked, the payment kept for the series' next invoices (only where it is offered).
 */
export async function payInvoiceAction(invoiceId: number, opts: { auto?: boolean } = {}): Promise<{ url?: string; error?: string }> {
  const client = await getSessionUser();
  if (!client || client.role !== "client" || client.client_id == null) return { error: "Signed out. Sign in again." };
  const v = listClientInvoices(client.client_id).find((i) => i.id === Number(invoiceId));
  if (!v || v.status === "paid") return { error: "This invoice is already paid." };
  const answer = await checkoutForInvoice(v.id, { save: opts?.auto === true });
  if ("url" in answer) return { url: answer.url };
  if ("paid" in answer) return { error: "This invoice is already paid." };
  return { error: answer.error };
}

/**
 * Refund (26 Nov, Alex: a word in the opened row): the whole payment back to the client, on the coach's own Stripe, for
 * an invoice paid through Stripe; one paid by hand can't be refunded here (Not paid instead). The invoice is Refunded
 * only on Stripe's word (at once, or by charge.refunded when the refund is still on its way).
 */
export async function refundInvoiceAction(invoiceId: number): Promise<RefundAnswer> {
  const id = Number(invoiceId);
  if (!(await coachForClient(clientIdForInvoice(id)))) return { ok: false, error: "failed" };
  const answer = await refundInvoice(id);
  revalidatePath("/admin");
  revalidatePath("/client");
  return answer;
}

/**
 * Forget the client's kept card or mandate (26 Nov, Alex): nothing is charged on it again, and it is taken off the
 * customer on the coach's Stripe. Stopping the charges alone, keeping the card, is the series' Charge automatically
 * switched off (updateInvoiceRepeatAction with auto false). The client can't manage either in their app yet.
 */
export async function forgetAutopayAction(clientId: number): Promise<boolean> {
  if (!(await coachForClient(Number(clientId)))) return false;
  const ok = await forgetAutopay(Number(clientId));
  revalidatePath("/admin");
  return ok;
}

/**
 * Your profile → Your details: the coach's own phone and address (the
 * public profile is saveCoachProfileAction). The owner may fill these in
 * for another coach, as with the profile.
 */
export async function saveCoachContactAction(formData: FormData): Promise<{ ok: boolean }> {
  const coachId = await profileCoachId(formData);
  const user = getData().users.find((u) => u.id === coachId && u.role === "coach");
  if (!user) return { ok: false };
  const clip = (k: string, max: number) => String(formData.get(k) ?? "").trim().slice(0, max);
  const code = clip("phone_code", 6);
  const contact = {
    phone_code: /^\+[0-9]{1,4}$/.test(code) ? code : "",
    phone: clip("phone", 30),
    address: clip("address", 160),
    postcode: clip("postcode", 20),
    city: clip("city", 80),
    country_code: clip("country_code", 3).toUpperCase(),
  };
  user.coach_settings = { ...(user.coach_settings ?? {}), contact: Object.fromEntries(Object.entries(contact).filter(([, v]) => v)) };
  persist();
  revalidatePath("/admin/redesign/profile");
  return { ok: true };
}

/** saveAndDeployPhaseNowAction for a plain form (the old phase dialog), which can't read a reason back. */
export async function saveAndDeployPhaseNowFormAction(formData: FormData): Promise<void> {
  await saveAndDeployPhaseNowAction(formData);
}
