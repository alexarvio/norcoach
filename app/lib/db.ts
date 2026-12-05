import type { CardioFieldDef, ProgramColumns } from "./cardioFields";
import type { MessageLink } from "./messageLinks";
import fs from "fs";
import type { GoalTracking } from "./goalView";
import type { HelpGuide } from "./guides";
import type { StaffRecord, StaffSettings } from "./staffTypes";
import type { CoachApplication } from "./staffSignups";
import path from "path";
import { CHAT_PG } from "./chat/mode";
import { NOTES_PG } from "./notes/mode";
import { FOOD_PG } from "./food/mode";
import { CHECKINS_PG } from "./checkins/mode";
import { SETS_PG } from "./sets/mode";
import { SHOULDER_NAME } from "./muscleGroups";

// Pure-JS JSON file store — no native module, no compiler, works identically
// on any machine. Swap this file for a real database later without touching
// any page or server action; queries.ts is the only other file that reads it.

// In production this points at a mounted persistent volume (e.g. /data) so
// the JSON store and uploaded files survive redeploys/restarts; unset in
// local dev, so both default to the project directory as before.
export const DATA_DIR = process.env.DATA_DIR ?? process.cwd();
const DB_PATH = path.join(DATA_DIR, "ironline.json");

type Client = {
  id: number;
  name: string;
  // What the client did, kept when a coach edit removes it (a session, an
  // exercise, a metric): the calendar shows it for good (28 Sep).
  kept_activity?: KeptActivity[];
  // Set once the coach drags the Tracked metrics into an order of their own:
  // from then on that order (order_index) is the order, instead of grouped
  // by category (listAllMetrics).
  metrics_custom_order?: boolean;
  // The coach account (users.id) this client belongs to. Coaches only ever
  // see their own clients. Optional only for rows from before multi-coach;
  // claimUnownedRows fills it when the store loads.
  coach_id?: number;
  // Set by the client from their Settings tab; shown wherever the coach sees
  // them. Absent on rows written before this field existed.
  avatar_path?: string | null;
  /** The client's own picture behind a Home card, a track at a time (12 Oct):
      an upload ("/uploads/covers/..."). Absent, the coach's phase cover shows. */
  card_covers?: Partial<Record<PhaseTrack, string>>;
  /** Several of their own (14 Oct), taking turns on the card and behind the track's banner. Supersedes card_covers. */
  card_pictures?: Partial<Record<PhaseTrack, string[]>>;
  /** The food diary's meals in the client's own order (meal ids); absent: the standard order, added meals after. */
  meal_order?: string[] | null;
  // What the coach has already looked at on this client's Home: feed event
  // id to the event's time when it was seen. An event is new to the coach
  // while it is missing here or has moved on since (a note edited again).
  coach_seen?: Record<string, number>;
  // When the coach last opened this client's chat (25 Oct, Alex: "whenever I open that chat it clears the
  // notification"; an "ok" needs no answer): Needs you's message item counts only what came in after it.
  coach_chat_read_at?: string;
  // Seen (27 Oct, Alex): when the coach last had this chat open, and when the client last had it open. A message
  // the other side sent before it reads Seen under it; set only by the chat itself (never a "mark all" or a preview).
  chat_seen_by_coach_at?: string;
  chat_seen_by_client_at?: string;
  // When the client last used the app (4 Nov, Alex: the coach knows whether they are using it), ISO: set by their own
  // requests alone (presence.ts noteClientActive), at most once every 5 minutes, never by a coach looking at their app.
  last_active_at?: string;
  // Needs-you items the coach marked as read (12 Oct): action id to when.
  // An item comes back once something newer stands behind it.
  coach_dismissed?: Record<string, number>;
  // What Keeping up counts for this client (12 Oct), by part id; unset is
  // the default three (sessions, check-ins, food logged).
  engagement_parts?: string[];
  // The coach's own standing note about this client, on their Home. Theirs
  // alone: the client never sees it.
  coach_note?: string;
  coach_note_at?: string;
  // Invoices that make themselves again (21 Oct, Alex): each a series, every week, two weeks or month.
  invoice_repeats?: InvoiceRepeat[];
  /** The client's saved way to pay automatically (26 Nov, Alex: docs/boards/client-invoices-mockup.html, A): a card or
      a SEPA mandate kept on the coach's own Stripe account once they ticked "Pay automatically from now on". Written
      by the payments code, read by the Invoices tab's Billing card. Absent: none. */
  autopay?: ClientAutopay;
  /** The client as a customer on each coach Stripe account they have paid through with a way kept (26 Nov, Alex): the
      account (acct_…) to its customer (cus_…), made once (lib/invoiceCharges.ts, ensureCustomer). */
  stripe_customers?: Record<string, string>;
  // When the coach last had this client on screen (epoch ms) and the visit before it, 30 minutes apart being one visit: the Home board's "Since" line (21 Oct).
  home_looked?: { at: number; prev: number | null };
  /** When the client's app first opened (19 Nov, Alex: B of docs/boards/locked-app-mockup.html, "first phase"), ISO: until
      then a client let in sees Home locked under the coach's sheet. Set once, by a phase going live or the coach's Open
      {First}'s app, and never cleared, so removing phases later never locks it again (app/lib/appLock.ts). */
  app_opened_at?: string;
  app_opened_by?: "coach" | "phase" | "before";
  /** When their welcome email went (25 Nov, Alex; lib/welcomeEmails.ts): once a client, whichever way they came in. */
  welcome_sent_at?: string;
  /** The example client a new coach finds already there (25 Nov, Alex: docs/boards/coach-onboarding-mockup.html; lib/
   *  exampleClient.ts): never a real person, so never counted, offered, billed or told anything. */
  example?: boolean;
};
// Each coach has their own library (seeded from presets.ts), so coach_id is
// the owner. Optional only for rows from before multi-coach.
type Exercise = { id: number; name: string; muscle_tags: string | null; video_url: string | null; coach_id?: number; /** The coach's default cue, pre-filled as the note when the exercise is added to a session (5 Oct). */ cue?: string | null; /** Taken out of the library (5 Oct): gone from the pickers, kept wherever it is already prescribed. */ archived?: boolean; /** Versions of it (close grip, wide grip…), each with its own demo (6 Oct). */ variations?: ExerciseVariation[]; /** What to do instead when the machine is taken (14 Oct): up to three others of the library, each with a note. A prescription with no alternatives of its own offers these. */ substitutes?: { exercise_id: number; note: string | null; /** One of that exercise's variations (close grip…), when the substitute is that specifically. */ variation_id?: number | null }[] };
/** A version of an exercise: its name and its own demo (a coach video or a link); null falls back to the exercise's. */
type ExerciseVariation = { id: number; name: string; video_url: string | null; /** Its own default cue; absent: the exercise's. */ cue?: string | null };
// One training session in a programme week. Sessions are not tied to a
// weekday: the coach sets N sessions a week and the client does them when
// they can. `day_of_week` is the session's place in its week (1 = Session 1),
// kept under its old name from when a week was seven weekday slots.
type ProgramDay = {
  id: number;
  client_id: number;
  week_number: number;
  day_of_week: number;
  label: string | null;
  status: "draft" | "published";
  // A day with no exercises already reads as a rest day; this is the coach
  // saying so deliberately, so an empty day can be marked "Rest" rather than
  // "nothing built yet". Only settable while the day IS empty, so toggling it
  // can never discard programming. Missing on rows written before this field
  // existed, so callers treat absent as false.
  is_rest?: boolean;
  // The client saying why they could not do this session (holiday, sick,
  // work trip…), in their own words. Absent or empty means nothing was said.
  skip_reason?: string;
  skip_reason_at?: string;
  // The client's session on the app: when they opened it to train and when
  // they pressed "End session". Absent until they do; ended sets the
  // session's duration for the row and the coach.
  session_started_at?: string;
  session_ended_at?: string;
  /** Continue workout (2 Dec, Alex): how long it sat ended before being continued, every time, in ms, so its clock picks
      up where it stopped (active time = end − start − this), and the latest moment it was continued. */
  session_paused_ms?: number;
  session_resumed_at?: string;
  /** The gym picked for it (6 Nov, Alex), before a set says so: a gym trained at once is never the next session's. */
  gym_id?: number;
  // What the client wrote to the coach on ending the session.
  session_note?: string;
  // How the session was, asked before ending it, each 1 to 10 and each
  // optional: how much they enjoyed it, how closely they kept to it.
  session_enjoyment?: number;
  session_adherence?: number;
  // The workout questionnaire's answers (30 Sep), 1 to 10 each, with the
  // question as it was asked so a later rename leaves history alone. Absent
  // on sessions ended before it: those read the two fields above.
  session_answers?: SessionAnswer[];
  /** A free session (19 Oct): one the client made to train off the plan, not one the coach planned. Left out of every week's plan (getWeek, getPublishedWeek); see createFreeSession. */
  free?: boolean;
  /** A duplicate of this planned session (9 Nov, Alex: "do a workout twice in a week"): `free` too, so the plan counts it
      in nothing, but it has the session's own exercises and targets (`isRogue` in queries.ts tells the two apart). */
  copy_of?: number;
  /** The "still going" pushes sent for it (19 Nov, Alex: "I forget to complete the workout"): key is its start and last
      activity, n how many went for that key (two at most), so new sets or a reopen can be reminded again. workoutReminders.ts. */
  finish_reminders?: { key: string; n: number };
};
// A multi-week training program — the coach picks a name and a length
// (total_weeks) up front; program_days for weeks [start_week, start_week +
// total_weeks) are created immediately so every week is reachable right
// away, not "unlocked" one at a time. Internally weeks are numbered
// globally-uniquely per client (program_days.week_number), but the UI only
// ever shows a week's position WITHIN its program ("Week 1".."Week N" —
// see programWeekLabel in queries.ts), so a client's second program starts
// back at "Week 1" even though its underlying week_numbers continue on.
//
// "draft"/"deployed" is a property of the whole program, not any one day —
// deploying publishes every week in the range at once. There's no
// background job runner in this app, so scheduled_at is enforced lazily:
// applyDueProgramDeployments() (called once per request from the root
// layout) deploys any program whose scheduled_at has passed the moment
// anyone next loads the app, rather than firing at the exact second.
type TrainingProgram = {
  id: number;
  client_id: number;
  name: string | null;
  start_week: number;
  total_weeks: number;
  status: "draft" | "deployed";
  deployed_at: string | null;
  scheduled_at: string | null;
  // The coach deleted this programme's Plan-tab phase: don't draw it again.
  phase_removed?: boolean;
  // What the client is asked as they end a workout in this programme (the
  // Training tab, 30 Sep). Absent: the client's own list, else the default two.
  workout_questions?: WorkoutQuestion[];
  // The Training tab's Columns for this programme (2 Dec, Alex: "that should be built into columns in the cardio
  // section"): which exercise columns show, and the cardio fields every cardio of it asks, in order. Absent: as before.
  table_columns?: ProgramColumns;
  // The programme this one was copied from, as a phase is copied on the Plan (29 Nov, Alex: "Start at latest"): to the
  // weight rule the copy goes on from it (lib/targetRule.ts ruleProgram), so what was lifted there raises the copy.
  copied_from?: number;
};
// One block on the coach's phase timeline: "Bulk" on the nutrition track
// from one week to another. Weeks are Monday dates (YYYY-MM-DD); end_week
// is the Monday of the last week the phase covers. The coach's planning
// sheet has a row per track and a coloured bar per phase; this is that.
export type PhaseTrack = "nutrition" | "training" | "lifestyle";
// One day's calories as the client reports them on the Nutrition tab. One
// row per client per date; re-logging a day overwrites it.
export type CalorieLog = {
  id: number;
  client_id: number;
  date: string; // YYYY-MM-DD
  kcal: number;
  // When it was last saved (ISO); drives the coach's feed row.
  logged_at?: string;
  /** A line for the coach: "ate out, estimate". */
  note?: string | null;
  /** The kind of day the client said it was when logging. Absent on older
      logs, which fall back to whether a set was logged that date. */
  day_type?: "training" | "rest" | null;
  /** "diary" when the food diary wrote the figure; "health" when the phone's Apple Health / Health Connect did (a food
      app such as MyFitnessPal writing its calories there; lib/healthSync.ts, 17 Nov); a typed figure has none. */
  source?: "diary" | "health" | null;
};
// One food logged in a client's food diary: what, how much, and the
// calories and macros that amount came to (a snapshot, so a later change to
// the food does not rewrite the past). The day's kcal sum is mirrored into
// calorie_logs so the coach's side reads it as before.
export type FoodEntry = {
  id: number;
  client_id: number;
  date: string; // YYYY-MM-DD
  /** "breakfast" | "lunch" | "dinner" | "snacks", or "m:<id>" for a meal the client added. */
  meal: string;
  /** "usda:171077" for the catalog, "custom:12" for the client's own food. */
  food_id: string;
  name: string;
  grams: number;
  /** The serving the client picked, when they did not type grams: "1 large". */
  serving: string | null;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  logged_at: string;
  /** The saved meal this row came in with (9 Nov, Alex: a meal card knows which saved meal filled it). */
  saved_meal_id?: number | null;
};
// One picture of one meal, taken by the client from their food diary. The
// coach sees a camera on that meal's row in the nutrition log and opens it
// from there; nobody else can. One picture per meal — taking another
// replaces it, which is what "photograph your dinner" means in practice.
export type MealPhoto = {
  id: number;
  client_id: number;
  date: string; // YYYY-MM-DD, the diary day it belongs to
  /** The same key as FoodEntry.meal: "breakfast" … or "m:<id>". */
  meal: string;
  file_path: string; // public URL path, e.g. /uploads/meals/5/2026-09-21/breakfast.jpg
  uploaded_at: string;
  /** A tiny blurry preview as a data URI, made with its small copies (10 Nov, Alex: as the chat's). */
  thumb?: string | null;
};
// The coach asking for a video of one exercise in one session, and the
// client's answer. One per prescription: a request is for that session only,
// and asking next week is asking on next week's row. The video lives under
// /uploads/videos/<clientId>/ behind the same per-client check as the rest.
export type VideoRequest = {
  id: number;
  client_id: number;
  /** The prescription (workout_assignments row) the video is of. */
  assignment_id: number;
  /** What the coach wants to see ("film from the side, top set"). */
  note: string | null;
  requested_at: string;
  file_path: string | null;
  submitted_at: string | null;
  /** When the coach first opened the video; null while it is new to them. */
  seen_at: string | null;
  /** The coach's reply: a comment, a video (often a screen recording drawn
      over theirs), or both. The video can be long: it is uploaded through
      /api/video-reply, not a server action. */
  reply_note?: string | null;
  reply_file_path?: string | null;
  /** What reply_file_path is (16 Nov, Alex): "photo" for a written reply on a photo, sent back as the photo with the
      coach's drawing flattened in; absent for a recorded review (a video). */
  reply_media?: "video" | "photo" | null;
  replied_at?: string | null;
  /** When the client first opened the reply. */
  reply_seen_at?: string | null;
  /** CHAT_STORE=pg only (Step 5's cut-over): the one-time key of the review that sent the current reply, so the same send
      arriving again after its chat message failed doesn't log and push the reply twice (sendVideoReply). Kept in extra. */
  reply_once?: string | null;
  /** Marked done by the coach without a reply (25 Oct, Alex: "maybe we won't review and send back… so it doesn't stay
      there for ever"): no longer waiting anywhere; a new file from the client opens it again. */
  closed_at?: string | null;
  /** Ask every session (15 Oct): this request renews on every later session of the same name that has this exercise, until turned off. */
  recurring?: boolean;
  /** Made from a recurring request: the one it came from. */
  recur_parent?: number | null;
  /** A recorded form review (12 Oct): how long, and how many drawings were on it. */
  reply_duration_ms?: number | null;
  reply_annotations?: number | null;
  /** The client sent it without being asked (9 Oct). */
  from_client?: boolean;
  /** What the file is; absent on rows from before photos: a video. */
  media?: "video" | "photo" | null;
  /** "swap": a picture of what they used instead. */
  about?: "swap" | null;
  /** What the client wrote with it. */
  client_note?: string | null;
};
// A whole day a client saved to log again ("Training day"): every meal's
// foods and amounts as they were. Only they can use it.
export type SavedDay = {
  id: number;
  client_id: number;
  name: string;
  /** Training or rest, as the day was when saved. */
  day_type?: "training" | "rest" | null;
  /** Its cards (10 Nov, Alex), each item's `meal` a `key`: a standard meal's id, or `c:<n>`. Absent on a day saved before and not changed since: one card a meal it holds. */
  cards?: { key: string; name: string; picture?: string | null; picture_thumb?: string | null }[];
  /** The client dragged its cards: used, they land in this order. */
  ordered?: boolean;
  /** The picture on the day's own card in the list (10 Nov, Alex). */
  picture?: string | null;
  picture_thumb?: string | null;
  items: { meal: string; food_id: string; name: string; grams: number; serving: string | null; kcal: number; protein: number; carbs: number; fat: number; saved_meal_id?: number | null; /** The name of a meal of the client's own deleted since (10 Nov, Alex). */ meal_name?: string }[];
  created_at: string;
};
// A packaged product fetched from Open Food Facts, kept so it is instant
// next time and there when they are down. Shared by every client.
export type OffFood = {
  id: number;
  /** The barcode. */
  code: string;
  name: string;
  brand: string | null;
  quantity: string | null;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  serving_label: string | null;
  serving_grams: number | null;
  fetched_at: string;
};
// A meal a client saved to add again ("My breakfast"): the foods and
// amounts as they were, with their kcal and macros. Only they can use it.
export type SavedMeal = {
  id: number;
  client_id: number;
  name: string;
  items: { food_id: string; name: string; grams: number; serving: string | null; kcal: number; protein: number; carbs: number; fat: number }[];
  created_at: string;
  /** The meal's own picture (9 Nov, Alex): a public path, the same file as the day's photo it was taken from; it comes back every day the meal is added. */
  picture?: string | null;
  /** Its tiny blurry preview, as MealPhoto.thumb. */
  picture_thumb?: string | null;
  /** The standard meal it was saved from (10 Nov, Alex): used again, it goes back there. Absent on one created from nothing. */
  slot?: string | null;
  /** Its foods as they stood before it was edited (10 Nov, Alex), so a day it filled then is still that saved meal. */
  was_foods?: string[];
};
// Training day or rest day, as the client set it on the food diary for a
// date: which targets the day counts down from. Absent: a training day.
export type FoodDay = {
  id: number;
  client_id: number;
  date: string;
  day_type: "training" | "rest";
};
// A meal a client added beside the four standard ones ("Pre-workout").
export type FoodMealSlot = {
  id: number;
  client_id: number;
  name: string;
  /** The day it was added for; it shows on that day only. Absent on the first ones made, which show nowhere unless they hold food. */
  date?: string | null;
  created_at: string;
};
// A food a client made themselves ("Mum's lasagne"), per 100 g, with one
// optional serving. Only they can find it.
export type CustomFood = {
  id: number;
  client_id: number;
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  serving_label: string | null;
  serving_grams: number | null;
  created_at: string;
};
// A client's note on a check-in: why yesterday's steps were low, what
// the weekly numbers don't say. One per section per period.
// The client's own note on an exercise: machine settings, technical cues.
// Keyed by exercise, not by assignment, so it follows the exercise across
// weeks and programmes. Private to the client; the coach does not read it.
export type ClientExerciseNote = {
  id: number;
  client_id: number;
  exercise_id: number;
  text: string;
  updated_at: string;
  // Seat heights differ between gyms, so a note belongs to one. Missing or
  // null is the home gym, which is where every note written before gyms
  // existed was about.
  gym_id?: number | null;
};

// A gym the client trains at. Machines differ from gym to gym, so logged
// sets, weight targets and "My notes" each belong to one, and each gym's
// weights move forward on their own. One gym is the home gym: the one the
// coach marked, else the first the client had (lowest id). Sets, notes and
// goals with no gym on them count as there, and it is the gym the coach's
// Weight column speaks for. Removing a gym only hides it, so its history
// stays readable.
// A coach's profile, written by the coach at /admin/profile and read by their
// clients from the Account tab. One row per coach user. Photos live under
// /uploads/coaches/{coach_id}/.
export type CoachProfile = {
  coach_id: number;
  display_name: string | null;
  title: string | null;
  headline: string | null;
  location: string | null;
  languages: string | null;
  years_coaching: number | null;
  hero_path: string | null;
  candid_path: string | null;
  /** The small round picture shown wherever the coach's initial used to be. */
  avatar_path: string | null;
  intro: string | null;
  bio: string | null;
  quote: string | null;
  specialties: string[] | null;
  studies: { title: string; place: string; year: string }[] | null;
  /** Newest first. */
  experience: { years: string; role: string; place: string }[] | null;
  outside: string | null;
  reply_note: string | null;
  /** Unpublished, the client sees only a minimal card. */
  published: boolean | null;
  updated_at: string | null;
  /** Their socials on their profile (29 Nov, coachProfileView.ts CoachSocials); kept in the table's extra. */
  socials?: Partial<Record<"instagram" | "tiktok" | "youtube" | "website", string>> | null;
};

export type ClientGym = {
  id: number;
  client_id: number;
  name: string;
  created_at: string;
  // Picking a gym stamps it; a new session starts on the latest one.
  last_used_at: string | null;
  archived: boolean;
  /** Set by the coach's "Make home"; missing on a client who never switched. */
  is_home?: boolean;
  /** The picker's colour (13 Oct, lib/gymColors.ts); missing, navy. */
  color?: string;
  /** Gym, home or hotel: for the icon and history only. */
  kind?: "gym" | "home" | "hotel";
  /** A logo on the badge instead of the initials; none yet. */
  logo_path?: string | null;
  /** Trained at once (6 Nov, Alex: a day pass on holiday): out of the picker's list and never where a session starts. */
  once?: boolean;
  /** Deleted while it was home: the gym that took over, so Bring back can make it home again (9 Nov, Alex). */
  home_to?: number;
  /** When it was deleted: it can be brought back for 30 days (9 Nov, Alex). None on a gym deleted before that was kept. */
  archived_at?: string;
};

// The client's note about a whole programme, for the coach. One per
// programme; edited in place.
// Cardio on a programme day, beside the exercises: what to do and for how
// long, at what pace, on what incline. Free text throughout, since a
// treadmill walk, a bike and a swim all measure differently. The client
// reads it; nothing is logged against it yet.
export type CardioEntry = {
  id: number;
  program_day_id: number;
  name: string;
  time: string;
  pace: string;
  incline: string;
  /** Added after the first cardio rows existed; older rows read as "". */
  distance?: string;
  notes: string;
  order_index: number;
  /** The client did something else instead (the bike was taken): what, in their words or one of the coach's alternatives. The prescription stays, so the coach sees asked against done. */
  swap?: { name: string; at: string };
  /** What the coach offers instead, each with an optional note. Names, as cardio is typed, not picked from the library. */
  alternatives?: { name: string; note: string | null }[];
  /** What it asks, in order (2 Dec, Alex: a rower asks Damper, not Incline; app/lib/cardioFields.ts): absent on a row from
      before, which asks the four above. The four keep their figures in their columns; any other field's is in `values`. */
  fields?: CardioFieldDef[];
  values?: Record<string, string>;
  /** When the coach last set `fields` (ISO), so a new row of the same name starts from the list they set last. Never
      copied with a row (a week copied is not the coach setting it). */
  fields_at?: string;
};

/** The client ticked a cardio entry off. One row per entry; removing the
    row un-ticks it. The entry belongs to one programme week, so the week
    is implied. */
export type CardioLog = {
  id: number;
  cardio_entry_id: number;
  client_id: number;
  done_at: string;
};

export type ClientProgramNote = {
  id: number;
  client_id: number;
  program_id: number;
  text: string;
  updated_at: string;
  // The version the coach last opened (its updated_at): the note is new to
  // them only once the client writes after that (30 Sep).
  coach_seen_at?: string;
};

export type CheckInNote = {
  id: number;
  client_id: number;
  kind: "daily" | "weekly" | "monthly" | "measurements";
  period: string;
  text: string;
  created_at: string;
};
// Something in the client's life the plan has to live with: a trip, an
// injury, the day they started creatine. A stretch has end_date after
// start_date; a single day has both the same. kind is a category id
// (an event_categories row of the coach's, or a built-in key) or null.
export type ClientEvent = {
  id: number;
  client_id: number;
  kind: string | null;
  title: string;
  start_date: string;
  end_date: string;
  note: string;
  created_at: string;
  /** "client": the client added it from their Home (7 Oct); otherwise the coach. */
  added_by?: "client" | null;
  /** Made from a call's note (9 Oct): the meeting it came out of. */
  meeting_id?: number | null;
  /** Comes back on these weekdays from its start (19 Oct); see lib/eventRepeat.ts. */
  repeat?: { days: number[]; until: string | null } | null;
};

// A coach's own event category beside the built-in ones: a name and one of
// the palette's colours, shown on every client of theirs.
export type EventCategory = {
  id: number;
  coach_id: number;
  label: string;
  color: string;
  created_at: string;
  /** "calendar": one of the Calendar's categories, not the Plan events'. */
  scope?: "calendar" | null;
};

export type ClientPhase = {
  id: number;
  client_id: number;
  track: PhaseTrack;
  name: string;
  // The phase's first day, and its last day minus 6 (so end_week + 6 is
  // always the last day; lib/phases.ts reads them). A training phase runs in
  // whole Monday-to-Sunday weeks, so these are the Mondays of its first and
  // last week, as every phase's were before nutrition and lifestyle phases
  // could start and end on any day (Sept 2026).
  start_week: string;
  end_week: string;
  /** No end (26 Oct, Alex): the phase runs on a week at a time. end_week is its last week so far, moved on each Monday
      (extendOpenPhases); a training phase's programme gets the week as a copy of the one before, its weights moved on
      by what was lifted in it. Ending it: an end date, or the next phase on its track. */
  open_ended?: boolean;
  // A nutrition phase's own daily targets and note, so the coach can set a
  // future block's numbers before it starts. The client sees the running
  // phase's; a phase without them shows the client-level plan.
  nutrition?: {
    day_targets: { training: MealMacros; rest: MealMacros };
    coach_notes: string;
  } | null;
  // A nutrition phase is a draft until the coach deploys it: only the coach
  // sees it. Once deployed its dates make it scheduled, then live. Phases
  // from before drafts existed have no flag and count as deployed.
  draft?: boolean;
  // Set when this phase IS a training programme: created from a deploy or
  // schedule, or from the Plan tab (which makes the draft). Name and length
  // follow the programme; the programme's dates follow the phase until it
  // is deployed or scheduled.
  program_id?: number | null;
  // What the client's Home phase card shows: the coach's objectives for the
  // phase, in order (max 3, 80 characters each), and its picture: an upload
  // ("/uploads/phases/...") or one of the stock covers ("/phase/..."). None
  // set: a default for the track (lib/phaseCovers.ts).
  objectives?: string[];
  cover_path?: string | null;
  // The coach's note to the client on this phase, read at the top of its tab
  // (Training; a nutrition phase keeps its note in nutrition.coach_notes).
  client_note?: string;
  client_note_at?: string;
  // A lifestyle phase's own check-in days (1 Oct), so one phase's never
  // carries into the next: the weekday the weekly check-in opens, and the
  // day of the month (1 to 28) the monthly one does. null: none set for
  // this phase. Absent (phases from before): the client's profile days.
  check_in_day?: string | null;
  monthly_check_in_day?: number | null;
};
type WorkoutAssignment = {
  id: number;
  program_day_id: number;
  exercise_id: number;
  order_index: number;
  sets: number;
  // Sets of `sets` the client took off for this session (10 Nov, Alex: `− Remove a set`, the coach's −1). `sets` stays the
  // coach's; what the row asks is setsDue. Never carried to another week or a copy.
  sets_removed?: number;
  reps: string;
  target_weight_kg: number | null;
  rpe_target: number | null;
  rest_seconds: number | null;
  tempo: string | null;
  // Distance and time as the coach types them ("5 km", "20 min"): free
  // text, because a run is in km and a plank is in seconds. Optional: rows
  // written before these columns existed have no key.
  distance?: string | null;
  time?: string | null;
  // The coach's own fields on this row (2 Dec, Alex: Columns' Add a field on Exercises), in the programme's order, and
  // their figures by key, as typed with their unit (`15 cm`, `Red`). Only a field with a figure is on the row, so the
  // client sees what was filled in. Copied with the row; never shared (a write replaces the object). In `extra`.
  own_fields?: { key: string; label: string; unit: string }[];
  own_values?: Record<string, string>;
  // The coach's note on this exercise for this week. `notes` is the text and
  // long predates the rest; the three fields beside it turn that plain string
  // into something the client app can present properly — a labelled, dated,
  // collapsible panel that shows an unread dot until it's first opened.
  // Deliberately on the assignment rather than a table of its own: an
  // assignment is already "this exercise, this day, this week", which is
  // exactly the scope a note has.
  notes: string | null;
  // A movement demo for THIS prescription, not for the exercise in general:
  // the coach may want a different cue for the same lift in a different block,
  // and the exercise library's own video_url stays the fallback. The client
  // taps it in their app to watch the movement.
  demo_url: string | null;
  note_kind: "form" | "load" | "tempo" | null;
  note_at: string | null;
  note_read: boolean;
  // When the coach last set target_weight_kg by hand (ISO). The weight goal
  // only writes itself forward from sets logged after this, so a target the
  // coach lowers stays lowered. Missing on rows never edited by hand.
  target_set_at?: string | null;
  // The coach typed this target while the client was already logging the
  // exercise (15 Oct): it holds. Sets from earlier weeks never move it; the
  // weight goal counts on from it for the weeks after. A reset point (23 Oct):
  // its number goes on to the later rows, and lifts from before it never move
  // them (lib/targetRule.ts). A copy of the row never carries it.
  target_pinned?: boolean;
  // The coach's own weight from before the rule first raised target_weight_kg
  // (4 Nov, Alex: a raised figure read as the coach's, so Apply offered
  // "70 → 55"). Null: the coach had none. Set once at the first raise, never
  // by a later one; gone when the coach types the weight (or a reset is
  // carried to it). Absent while the weight is the coach's own. Lives in the
  // Postgres row's `extra`.
  coach_kg?: number | null;
  // Weight targets for the client's other gyms, by gym id. The home gym's
  // target is target_weight_kg; a gym with no entry here starts from it.
  // `set_at` marks one the coach typed, as target_set_at does; `pinned`, one
  // typed while the client was logging the exercise, as target_pinned does
  // (23 Oct: a reset point for that gym, see lib/targetRule.ts); `coach_kg`,
  // the coach's own beside a raised one, as coach_kg above (null: the gym
  // followed the home weight).
  gym_targets?: Record<string, { kg: number | null; set_at?: string | null; pinned?: boolean; coach_kg?: number | null }>;
  // Warm-up sets the client did before the working sets. Optional, theirs to
  // fill in, and kept off set_logs so progression, goals and the set counts
  // never see them. Not carried along when a day or week is copied.
  warmup_sets?: { weight_kg: number | null; reps: number | null }[];
  // The client did something else instead (machine taken): a library
  // exercise or a name they typed. Sets logged after the swap belong to it;
  // the prescription stays, so the coach sees what was asked against what
  // was done. Absent when nothing was swapped.
  swap?: { library_exercise_id: number | null; custom_name: string | null; at: string };
  // The ids of the sets logged while a swap was on the row, marked as the
  // server takes each one (logSet, online or from the phone's outbox), so they
  // stay the substitute's once the swap is taken back (24 Nov, Alex: Smith
  // machine sets raised the chest press once the swap was undone): the weight
  // rule, last time and personal bests leave them out (lib/targetRule.ts
  // underSwap). Never a window of time: an offline set carries the phone's
  // clock, the swap the server's. Gone with the sets when the session is
  // discarded; never copied. Lives in the Postgres row's `extra`.
  swap_set_ids?: number[];
  // The coach made this row's swap the main exercise later on (5 Dec, Alex: "changing the swapped exercise as the main
  // one… the data from it transferred too"; makeSwapMain): its swapped sets count as the swap's own history, its last
  // time on the rows that now ask it. Never copied.
  swap_made_main?: boolean;
  /** In a free session, an exercise the client named that is not in the library (exercise_id 0). */
  custom_name?: string | null;
  // What the coach offers instead when the machine is taken: exercises from
  // their library, each with an optional note. The client picks one from the
  // swap sheet. Absent or empty: the sheet offers only "write it down".
  alternatives?: { exercise_id: number; note: string | null }[];
  /** The library's substitutes for this exercise kept off this session (14 Oct); absent, they are offered along with the alternatives above. */
  library_substitutes_off?: boolean;
  /** Library substitutes the coach switched off on this session (15 Oct): exercise ids. Everything else the library offers is offered. */
  library_substitutes_hidden?: number[];
  // Which of the exercise's variations is asked for (close grip…): its name
  // goes after the exercise's, its demo before the exercise's. Absent: the
  // exercise as it is. Sets still count for the exercise.
  variation_id?: number | null;
  // The coach keeping the demo off this prescription (the client needs no
  // guidance on it) although the exercise has one. Absent: shown.
  demo_hidden?: boolean;
};
type SetLog = {
  id: number;
  workout_assignment_id: number;
  set_number: number;
  weight_kg: number | null;
  reps: number | null;
  rpe_actual: number | null;
  logged_at: string;
  // Where the set was done. Missing or null is the home gym.
  gym_id?: number | null;
  // What the client had the Kg | Lbs switch on when they logged it (the
  // weight itself is always kg). The exercise opens in it the next time.
  // Missing on sets from before 29 Sep: not known.
  unit?: "kg" | "lb";
};
type Invoice = {
  id: number;
  client_id: number;
  description: string;
  amount: number;
  status: "unpaid" | "sent" | "paid" | "due";
  created_at: string;
  updated_at: string;
  // Set when the client deleted their account: invoices are business records
  // the coach must keep (7 years in the Netherlands), so they stay, carrying
  // only who they were for. client_id then points at no client.
  client_name?: string;
  coach_id?: number | null;
  // Invoices made since 25 Sep carry the rest (older ones are just a line and
  // an amount). amount stays the total the client pays, VAT included.
  number?: string;
  issue_date?: string;
  due_date?: string;
  currency?: string;
  /** "VAT", "Sales tax", "GST": what the tax was called where it was issued. */
  tax_label?: string;
  lines?: InvoiceLine[];
  vat_rate?: number;
  prices_include_vat?: boolean;
  subtotal?: number;
  vat?: number;
  /** Printed under the lines. */
  note?: string;
  /** Who it is from, frozen once it leaves "Not sent" (until then the coach's settings are read live). */
  from?: InvoiceParty;
  /** Who it is for, frozen with `from`. */
  to?: InvoiceRecipient;
  /** When it was paid, and how: the coach marking it, or Stripe telling us. */
  paid_at?: string;
  paid_via?: "manual" | "stripe";
  /** The Stripe checkout it was paid through. */
  stripe_session_id?: string;
  /** How it was paid (26 Nov, Alex): card, iDEAL, Apple Pay, a SEPA debit (Stripe), or bank, cash, other (by hand). */
  paid_method?: InvoicePayMethod;
  /** Refunded (26 Nov, Alex): when. A refunded invoice counts as neither paid nor owed. Written by the payments code. */
  refunded_at?: string;
  /** How the client pays it (26 Nov, Alex): by our page's link (Stripe on the coach's account) or by bank transfer,
      marked paid by hand. Absent: link, as every invoice before. */
  pays?: InvoicePays;
  /** The series that made it (InvoiceRepeat.id), its first one included. */
  repeat_id?: string;
  /** When the next automatic retry of a failed charge is due, ISO (written by the payments code; else a day after the
      last failure). */
  charge_next_at?: string;
  /** The automatic charge being made (26 Nov, Alex; lib/invoiceCharges.ts): which try (0 the first, 1 to 3 the
      retries), when it was sent, whether Stripe answered, and its PaymentIntent. Written before the charge goes, so a
      restart mid-call never sends a second one for the same try. */
  charge_try?: { n: number; at: string; done?: boolean; intent?: string };
  /** The PaymentIntent that paid it (pi_…), through a checkout or an automatic charge: what a refund is made on. */
  stripe_payment_intent?: string;
  /** How much of it Stripe has refunded, in the currency minor units (charge.refunded), so a refund is counted once. */
  refunded_minor?: number;
  /** What happened to it, oldest first (26 Nov, Alex: every invoice tells what happened to it; lib/invoiceEvents.ts).
      Older invoices have none: the view derives made, sent and paid from their own fields. */
  events?: InvoiceEvent[];
};
/** How the client pays an invoice or a series (26 Nov, Alex): our page's link (card, iDEAL, Apple Pay) or bank transfer. */
export type InvoicePays = "link" | "bank";
/** How an invoice was paid: through Stripe (card, ideal, apple_pay, sepa_debit) or marked by hand (bank, cash, other). */
export type InvoicePayMethod = "card" | "ideal" | "apple_pay" | "sepa_debit" | "bank" | "cash" | "other";
/**
 * One thing that happened to an invoice (26 Nov, Alex: docs/boards/client-invoices-mockup.html, A: the row opens on its
 * history). `via`: card, ideal, apple_pay, sepa_debit, bank, cash, other, app, browser, email. `detail`: "Visa •••• 4242",
 * "insufficient funds", the address emailed. `by`: who did it, the series or the payments code being "auto".
 * A failed automatic charge is `charge_failed` (its first try), then `retry` for each retry that failed (three at most,
 * a day apart), then `coach_told` once the third failed; one that goes through is `paid`. `pending`: a bank debit on
 * its way (paid later by the webhook).
 */
export type InvoiceEvent = { at: string; kind: InvoiceEventKind; via?: string; detail?: string; by?: "coach" | "client" | "auto" };
export type InvoiceEventKind = "made" | "sent" | "emailed" | "opened" | "reminded" | "paid" | "auto_on" | "charge_failed" | "retry" | "coach_told" | "marked_paid" | "marked_unpaid" | "refunded" | "paid_twice" | "paid_wrong_amount" | "pending" | "receipt_emailed";
/** A client's saved way to pay automatically (26 Nov, Alex), on their coach's own Stripe account. */
export type ClientAutopay = {
  kind: "card" | "sepa_debit";
  /** "Visa", "Mastercard"; the bank's name for a SEPA mandate. */
  brand?: string;
  last4?: string;
  /** When it was turned on, ISO. */
  since: string;
  /** The coach's Stripe account it lives on, and the customer and payment method there. */
  account?: string;
  customer?: string;
  payment_method?: string;
  /** A SEPA debit mandate (mandate_…), made by an iDEAL payment saved for later; sent with every charge on it. */
  mandate?: string;
};
export type InvoiceLine = { description: string; quantity: number; unit_price: number };
/** Who an invoice is billed to: the client's name, email and address in parts (23 Oct; older ones have `address` alone). */
export type InvoiceRecipient = { name: string; email?: string; address?: string; postcode?: string; city?: string; region?: string; country_code?: string; country?: string };
/** A saved invoice to start from (21 Oct, Alex): its lines and note, the coach's for any client. "{month}" in them is the issue date's month. */
export type InvoiceTemplate = { id: string; name: string; lines: InvoiceLine[]; note?: string };
/** How often a recurring invoice comes back. */
export type InvoiceEvery = "week" | "2weeks" | "month";
/**
 * An invoice that makes itself again (21 Oct, Alex): the same lines every week, two weeks or month, from `next`.
 * `send`: each one goes to the client as it is made (Sent); otherwise it waits as a draft (Not sent) for the coach.
 * `anchor_day`: the day of the month a monthly one keeps to (31 lands on a shorter month's last day, then back).
 */
/** `plan_id`: the coaching plan it bills (28 Oct, Alex; coachPlans.ts). Its lines are the plan's as it was when billing
    started, so a later price is for new clients only; a switch of plan moves it, picking none stops it. */
/** `pays` (26 Nov, Alex: docs/boards/invoice-new-mockup.html, B): how the client pays each one, link unless bank.
    `auto`: Charge automatically, on a series paid by link: once the client saves a way to pay (Client.autopay), each
    invoice it makes is charged by itself. `started`: the day its first invoice was issued (the Billing card's "since"). */
export type InvoiceRepeat = { id: string; every: InvoiceEvery; next: string; anchor_day: number; lines: InvoiceLine[]; note?: string; send: boolean; template?: string; paused?: boolean; created_at: string; last_invoice_id?: number; plan_id?: string; pays?: InvoicePays; auto?: boolean; started?: string };
export type InvoiceParty = CoachBusiness & Pick<CoachInvoicing, "iban" | "bic" | "sort_code" | "routing_number" | "bsb" | "account_number" | "bank_details" | "account_holder" | "tax_note" | "footer">;

type MealMacros = { protein: number | null; fats: number | null; carbs: number | null };
type NutritionPlan = {
  client_id: number;
  // What the coach calls this phase's plan ("Lean bulk", "Cut A"). One plan
  // per client, renamed as the phase changes; absent on rows written before
  // this field existed.
  name?: string | null;
  maintenance_kcal: number | null;
  ebf: number | null;
  training_day_meals: MealMacros[];
  rest_day_meals: MealMacros[];
  vitamins: Record<string, { quantity: string; timing: string }>;
  other: Record<string, { amount: string; timing: string }>;
  supplements: Record<string, { quantity: string; timing: string }>;
  coach_notes: string;

  // ---- Day-level targets (the current model) ----
  // The coach sets one set of macros per day type and the kcal is derived,
  // rather than filling in six meals. The meal arrays above are kept so
  // existing plans still read, but nothing writes them any more; the summary
  // prefers these whenever they're set.
  day_targets?: {
    training: { protein: number | null; carbs: number | null; fats: number | null };
    rest: { protein: number | null; carbs: number | null; fats: number | null };
  } | null;
  // A stated goal, not a tracker — deliberately just a number.
  water_l?: number | null;
  // A reference list, not a checklist: no state, no ticking.
  supplement_rows?: { id: number; name: string; quantity: string; timing: string; notes: string }[];
};

// Coach-defined check-in columns (default: Weight/kg, Waist/cm) — the coach
// decides what the client is asked to log at each check-in, and can rename,
// add, or remove columns at any time. Values are keyed by field + date so
// adding/removing a column never touches historical data for the others.
type MeasurementFieldDef = {
  id: number;
  client_id: number;
  name: string;
  unit: string;
  order_index: number;
  // Same "deployed to the client" switch as MetricDefinition above.
  visible_to_client?: boolean;
  // Same pin as MetricDefinition: one of the six figures surfaced on the
  // coach's rail. Shared across metrics and measurements so the coach picks
  // six things total, not six of each.
  pinned?: boolean;
};
type MeasurementValue = {
  id: number;
  client_id: number;
  field_id: number;
  date: string;
  value: number | null;
  // When the client last saved it from their check-in (ISO); drives the
  // coach's feed. Missing on values saved before the stamp existed.
  logged_at?: string;
};
type SkinfoldEntry = {
  id: number;
  client_id: number;
  date: string;
  site: string;
  reading_mm: number | null;
};

type MetricCadence = "daily" | "weekly" | "monthly";
export type MetricAskAt = "morning" | "anytime" | "evening";
export type KeptActivity =
  | { kind: "training"; date: string; day_id: number; title: string; minutes: number | null; exercises: number; gym: string | null; finished: boolean }
  | { kind: "checkin"; date: string; name: string };

type MetricDefinition = {
  id: number;
  client_id: number;
  category: string;
  name: string;
  unit: string;
  /** Taken off the check-in with what was logged kept (25 Oct, Alex: "why can I not remove this thing if I don't want
      to delete the whole data"): out of every list and every ask, its entries untouched; adding it again brings it back. */
  retired_at?: string | null;
  // The rhythm the client is asked for this on. "monthly" is what the
  // old separate measurements sheet became: cadence is a property of a
  // metric, which is why Daily Tracker and Weekly Tracker stopped being
  // their own screens.
  frequency: MetricCadence;
  // Which way this metric is meant to move, for the Change row's colour.
  // Absent on rows written before it existed, and on those the change is
  // shown without a colour rather than guessed at.
  good_direction?: "up" | "down" | "none";
  // When in the day the client is asked for it: the morning (weight), all
  // day (steps), or the evening (energy). Absent: guessed from the name
  // (metricAskAt), 28 Sep.
  ask_at?: MetricAskAt;
  // What sums it up on the coach's check-ins table: the change over the days
  // shown, or their average (21 Oct). Absent: the unit decides (metricSummary).
  summary?: "change" | "average";
  // The lifestyle phase that asks for this metric. Absent on everything
  // written before phases owned metrics: those are the client's standing
  // set, asked for whatever phase is running, so nothing was lost when this
  // arrived. A metric made inside a phase carries that phase's id.
  phase_id?: number | null;
  order_index: number;
  // Up to 5 per client, surfaced at the top of their Start Page — see
  // PINNED_METRIC_LIMIT in queries.ts. Optional so existing saved data
  // without this field just reads as unpinned.
  pinned?: boolean;
  // Whether this metric is deployed to the client's check-in screen. The
  // coach can build a metric and keep it off the client app (or retire one
  // without deleting its history). Optional and read as "!== false", so
  // every metric saved before this field existed stays visible.
  visible_to_client?: boolean;
};
type MetricEntry = {
  id: number;
  metric_definition_id: number;
  period: string; // exact date for a daily metric; Monday of the week for a weekly one
  value: number | null;
  // Same stamp as MeasurementValue.logged_at.
  logged_at?: string;
  /** "health": filled from the phone's Apple Health / Health Connect, not typed (13 Nov): never a check-in on Activity. */
  source?: "health";
};

// Coach-level (not tied to any one client) reusable metric presets — build a
// category + its metrics once (e.g. "Stress": Work/Private/Social stress),
// then apply the whole set to any client's Daily/Weekly Tracker in one click
// instead of retyping it from scratch every time a new client signs up.
type MetricTemplateCategory = {
  id: number;
  name: string;
  // The rhythm the client is asked for this on. "monthly" is what the
  // old separate measurements sheet became: cadence is a property of a
  // metric, which is why Daily Tracker and Weekly Tracker stopped being
  // their own screens.
  frequency: MetricCadence;
  order_index: number;
  // Owning coach; items belong to it through template_category_id.
  coach_id?: number;
};
type MetricTemplateItem = {
  id: number;
  template_category_id: number;
  name: string;
  unit: string;
  order_index: number;
};

type PhotoSlot = {
  id: number;
  client_id: number;
  label: string;
  order_index: number;
  // A paused angle is left off new sheets but still shows on the sheets it
  // was already part of. Missing on older rows, which means asking.
  paused?: boolean;
  /** How to take this one (21 Oct, Alex): shown to the client when they add it. Kept in the row's extra jsonb. */
  hint?: string;
  /** When it was first asked for (6 Nov, Alex: angles added on the fourth update showed as missing on the first three).
   *  Absent on older angles: those count from their first photo. Kept in the row's extra jsonb. */
  added_at?: string;
};
// "period" is the start-date of whatever bucket the coach's chosen upload
// cadence puts this photo in — a Monday for weekly/biweekly, the 1st of the
// month for monthly. See photoPeriodFor() in queries.ts.
type PhotoUpload = {
  id: number;
  slot_id: number;
  period: string;
  file_path: string; // public URL path, e.g. /uploads/progress/1/3/2026-08-24.jpg
  uploaded_at: string;
  /** A photo the client added to a shape update after it closed (12 Nov, Alex): when. Kept in the row's extra jsonb. */
  late_at?: string;
  /** A closed update's photo changed (12 Nov): when; uploaded_at keeps the original send. Kept in the row's extra jsonb. */
  replaced_at?: string;
};

// How often a client gets a fresh, empty photo sheet to fill in — one
// setting per client, applying to all of their photo slots at once. Default
// is weekly when no row exists yet (mirrors every other coach-configurable
// default in this file).
type PhotoCadence = "weekly" | "biweekly" | "monthly" | "sixweekly";
type PhotoSettings = {
  client_id: number;
  cadence: PhotoCadence;
  // The day the first sheet opens; every later sheet opens a cadence step on
  // from it. Missing on older rows, which keeps the calendar buckets.
  photo_start_date?: string | null;
  // The coach's note on how to take the pictures (light, distance, pose),
  // shown on the client's open sheet.
  photo_instructions?: string | null;
  /** The sheet open now, by the day it opened (21 Oct, Alex): it stays open until every photo asked for is in, and only
   *  then does the next one open, on its own day. Missing until a sheet first opens. Kept in the row's extra jsonb. */
  photo_open_period?: string | null;
  /** A closed update's angles by its period, frozen before its first late change (12 Nov, Alex), so adding or removing a
   *  photo on it never moves an angle on or off it. Kept in the row's extra jsonb. */
  photo_sheet_angles?: Record<string, number[]>;
  /** When a closed update's last on-time photo came in, by its period, kept with its angles (12 Nov), so its own row in
   *  the coach's Activity keeps its day whatever is taken off or added late. Kept in the row's extra jsonb. */
  photo_sheet_sent_at?: Record<string, string>;
};

// The coach's written feedback on one period's photo set — shape, what's
// strong, what to improve, next steps. One per (client, period); shown to
// both the coach (editable, in the expanded row) and the client (read-only,
// in their own progress history).
type PhotoPeriodNote = {
  client_id: number;
  period: string;
  shape: string;
  strengths: string;
  improvements: string;
  next_steps: string;
  // When the coach last saved these notes. Missing on notes saved before
  // the stamp existed.
  saved_at?: string | null;
};

// Start Page: the coach's "Startpagina" tab — member info, coaching info, and goals.
type ClientProfile = {
  client_id: number;
  /** The plan they are on, one of the coach's (CoachSettings.plans, coachPlans.ts; 23 Oct). Absent: none picked. */
  coaching_plan_id?: string | null;
  /** Their own price on that plan, VAT as the plan's (26 Nov, Alex: docs/boards/plans-redesign-mockup.html, A): their
      plan series bills it from its next invoice on, and a new price on the plan never moves them. Absent or null: the
      plan's price. Cleared when they move to another plan. */
  coaching_plan_price?: number | null;
  /** The day their own price applies from, YYYY-MM-DD ("Alex's own from 26/11"). */
  coaching_plan_price_since?: string | null;
  birthdate: string | null;
  // Contact details for the right-hand Member info block. Nullable because a
  // coach may never fill them in, and the panel shows an em dash rather than
  // a blank row so the shape of the block stays stable.
  // Optional so the profile rows written before these existed still satisfy
  // the type — getData()'s schema patch back-fills missing tables, not
  // missing columns. Read them with ?? null.
  gender?: string | null;
  email?: string | null;
  phone?: string | null;
  // The dial code ("+31") for `phone`, which then holds the national number
  // alone. Absent on phones typed before the two were split: those are shown
  // exactly as typed, never parsed for a country.
  phone_code?: string | null;
  // The street and number (on rows before the split, the whole address as typed). The rest of it in parts, as the
  // coach's business address (23 Oct, Alex: for invoicing): lib/address.ts writes and cleans them.
  address?: string | null;
  postcode?: string | null;
  city?: string | null;
  /** State or province, where the country has them. */
  region?: string | null;
  /** ISO code ("NL"); absent is none, or Other with `country` typed. */
  country_code?: string | null;
  /** The country's name: from the list, or typed for one not on it. */
  country?: string | null;
  height_cm: number | null;
  starting_weight_kg: number | null;
  coaching_start_date: string | null;
  current_week: string;
  goal_phase: string;
  // When the current phase began. The client's measurement deltas are
  // phase-to-date, so they need a start that moves when the coach switches
  // phase; unset falls back to coaching_start_date, which is right for a
  // client still in their first one.
  goal_phase_start_date: string | null;
  goal_date: string | null;
  // The one headline goal the coach writes for the client, shown under
  // their name on Home. Set from the Plan tab, not the card, so the card's
  // save must not touch it (see saveClientProfile). Optional: older
  // profiles have no key.
  main_goal?: string | null;
  // When the coach last saved main_goal on the Plan tab.
  main_goal_saved_at?: string | null;
  check_in_day: string | null;
  // The day of the month (1 to 28) the monthly check-in opens. Absent: no
  // monthly check-in, whatever monthly metrics exist (1 Oct).
  monthly_check_in_day?: number | null;
  steps_goal: string;
  cardio_goal: string;
  training_goal: string;
  water_goal: string;
  // What the client is asked, 1 to 10 each, before ending a workout; set on
  // Measurements (30 Sep). Absent: Enjoyment and Adherence, as before.
  workout_questions?: WorkoutQuestion[];
};
// kind: how it is answered, 1 to 10 (absent too), a number with an optional
// unit, or words (30 Sep).
export type WorkoutQuestion = { id: string; label: string; kind?: "scale" | "number" | "text"; unit?: string };
// value for a 1 to 10 or a number; text for words.
export type SessionAnswer = { id: string; label: string; kind?: "scale" | "number" | "text"; unit?: string; value?: number; text?: string };
type ClientGoal = {
  id: number;
  client_id: number;
  term: "short" | "long";
  text: string;
  done: boolean;
  order_index: number;
  /** ISO date the goal was written; the tracking's starting line. */
  created_at?: string;
  /** What the app measures it by, or null for a plain sentence. */
  tracked_by?: GoalTracking | null;
  /** The meeting it was set in, when added from one. */
  meeting_id?: number | null;
};

// Meetings: coach-scheduled check-in calls, each with its own running notes log.
type Meeting = {
  id: number;
  // null for the coach's own calendar entries (a block of admin time, a gym
  // visit) that don't belong to any client.
  client_id: number | null;
  // The coach whose calendar a personal block (client_id null) sits on. A
  // client meeting belongs to the client's coach, so it is not needed there.
  coach_id?: number | null;
  date: string;
  time: string;
  /** The timezone date and time are in (IANA). Absent: the server's, Europe/Amsterdam. */
  tz?: string | null;
  duration_minutes: number;
  topic: string;
  status: "scheduled" | "completed" | "no-show" | "cancelled";
  /** Any call URL; the provider is read off its host. */
  link?: string | null;
  /** The recap's one-line title, over its body (summary), on the client's Home. */
  summary_title?: string | null;
  /** Coach-only notes written before the call. Never sent to the client. */
  prep_notes?: string | null;
  /** Coach-only notes typed while the call happens (6 Oct). Never sent; the summary is what the client gets. */
  meeting_notes?: string | null;
  /** The coach's recap of what was covered and agreed, written FOR the
      client and shown on their Home under the next meeting. Distinct from
      prep_notes and from the meeting_notes log, both of which are the
      coach's own. */
  summary?: string | null;
  /** Reminder pushes sent to the client, each against the start (ISO) it was
      for, so a moved call is reminded again (lib/meetingReminders.ts). */
  reminders_sent?: { day?: string; hour?: string };
  /** The Calendar's colour: a preset id ("call", "admin"…) or a coach's own ("c12"). */
  category?: string | null;
  /** The whole day, no time (time is ""); the Calendar lists it above the hours. */
  all_day?: boolean;
  /** A repeating call: every meeting scheduled together shares the first one's id. */
  series_id?: number | null;
  /** To focus on (23 Oct, Alex; lib/focus.ts), on a call still to come: the next list as drafted on its To focus on tab.
      Never sent; completing the call sends it. Kept in the row's extra jsonb. */
  focus_draft?: string[] | null;
  /** On a completed call: the list it set, with the client's ticks as they stood when the next call replaced it. Kept in
      the row's extra jsonb. */
  focus_goals?: { text: string; done: boolean }[] | null;
};
type MeetingNote = {
  id: number;
  meeting_id: number;
  text: string;
  created_at: string;
};
/** What the client is to focus on until their next call (23 Oct, Alex; lib/focus.ts): one list a client, up to three
    goals the coach sets (completing a call, or Meetings' To focus on) and the client ticks on Home. */
/** A workout from the phone's Apple Health / Health Connect (16 Nov, Alex; lib/healthSync.ts): read for the coach's
 *  Activity alone, never a Norcoach session (no Consistency, adherence or week bars). One a store and `platform_id`. */
export type HealthWorkout = {
  id: number;
  client_id: number;
  /** Which phone store it came from: "apple" (Apple Health) or "google" (Health Connect). */
  store: "apple" | "google";
  /** The store's own id (HealthKit UUID, Health Connect metadata id), else its type and start. */
  platform_id: string;
  /** The store's workout type: "running", "traditionalStrengthTraining"… */
  type: string;
  /** ISO moments. */
  start: string;
  end: string;
  seconds: number;
  kcal: number | null;
  meters: number | null;
  /** The app that recorded it ("Strava", "Apple Watch"…), when the store says. */
  source: string | null;
  synced_at: string;
};
/** A weight goal (2 Nov, Alex): a weight by a date, from where the client was when it was set; several make
 *  milestones. Stored in kg; `unit` is how it was typed, to show it back as typed. */
export type WeightGoal = {
  id: number;
  client_id: number;
  target_kg: number;
  unit: "kg" | "lbs";
  by_date: string;
  /** Where the planned line starts: the weight and day it was set from (a milestone after another: that one's goal and date). */
  start_kg: number;
  start_date: string;
  added_by: "coach" | "client";
  /** The coach's or the client's user id, for the face. */
  added_by_id: number | null;
  note: string;
  created_at: string;
  updated_at: string;
};

export type ClientFocus = {
  id: number;
  client_id: number;
  goals: { id: number; text: string; done: boolean; done_at: string | null }[];
  /** When the coach last set or changed the list (ISO). */
  set_at: string;
  /** The call it came from; null when set outside one. */
  meeting_id: number | null;
};

// Per-client customization of the Training exercise table: which columns
// show, in what order, and whether they're a built-in (backed by a real
// WorkoutAssignment field) or a coach-defined custom column (backed by
// AssignmentCustomValue). Mirrors the same coach-configurable-fields pattern
// used for Measurements and Trackers elsewhere in the app.
type TrainingColumn = {
  id: number;
  client_id: number;
  key: string; // builtin: "sets"|"reps"|"weight_goal"|"rpe"|"tempo"|"notes"; custom: "custom_<id>"
  label: string;
  kind: "builtin" | "custom";
  visible: boolean;
  order_index: number;
};
type AssignmentCustomValue = {
  id: number;
  workout_assignment_id: number;
  column_id: number;
  value: string;
};

// A simple message thread between one client and their coach — no threads,
// no attachments, just text in order. "sender" is which side wrote it, so
// the UI can align/color bubbles without a separate participants table.
/** A call the client asked for (9 Oct): what about and when suits them, in
    their words. Open until the coach books a call (booked, with the
    meeting) or lets it go (dismissed), or the client withdraws it. */
export type MeetingRequest = {
  id: number;
  client_id: number;
  about: string;
  when_suits: string | null;
  created_at: string;
  status: "open" | "booked" | "dismissed" | "withdrawn";
  meeting_id?: number | null;
  settled_at?: string | null;
};

type ChatMessage = {
  id: number;
  client_id: number;
  sender: "client" | "coach";
  text: string;
  media_path: string | null;
  /** A picture, a video, a voice message, or any other file. */
  media_type: "image" | "video" | "audio" | "file" | null;
  /** The file's own name, kept for a "file" so the download reads right. */
  media_name?: string | null;
  /** A picture's or video's look before it loads (25 Oct, Alex: "as WhatsApp"): a tiny blurry preview as a data URI,
      and its width and height, so the bubble has its size and a picture at once. Made with its small copies. */
  media_thumb?: string | null;
  media_w?: number | null;
  media_h?: number | null;
  created_at: string;
  /** What in the client's app the message is about, when the coach linked it (see messageLinks.ts). */
  link?: MessageLink | null;
  /** One emoji from each side. */
  reactions?: { coach?: string; client?: string };
  /** Kept at the top of the chat by the coach. */
  pinned?: boolean;
  /** When the coach last reworded it; the client sees "edited". */
  edited_at?: string | null;
  /** The message this one answers (a WhatsApp-style reply, 2 Oct): its id. */
  reply_to?: number | null;
};
/** A chat row as the door (app/lib/chat/rows.ts) hands it out. */
export type ChatRow = ChatMessage;
declare const CHAT_DOOR: unique symbol;
/** The store's chat list, sealed (18 Nov, Step 5): only app/lib/chat/ opens it, so tsc refuses any other reach for it. */
export type ChatStoreRows = { readonly [CHAT_DOOR]: "app/lib/chat/rows.ts" };

/** A line between a coach and the company (23 Oct, Alex: Settings' Support, the owner's inbox on Coaches;
    lib/support.ts). One thread a coach; a problem is a line with where it happened and a screenshot. */
/** A save taken once (lib/once.ts): its key, when, and what it answered, so a second arrival answers the same. */
export type OnceKey = {
  key: string;
  at: number;
  /** The save's answer as JSON; absent when it answered nothing. */
  result?: unknown;
  /** The save answered by sending the browser elsewhere: where, so a second arrival goes there too. */
  redirect?: string;
};

export type SupportMessage = {
  id: number;
  /** The coach the thread is with (never the owner's own account). */
  coach_id: number;
  from: "coach" | "owner";
  kind: "message" | "problem";
  text: string;
  /** A problem's screen, as the coach typed it. */
  where?: string | null;
  /** "/uploads/support/<coachId>/<file>", served by /api/support/<id>. */
  image_path?: string | null;
  created_at: string;
  seen_by_owner: boolean;
  seen_by_coach: boolean;
  /** A problem the owner closed. */
  done?: boolean;
  done_at?: string | null;
  /** Who on Norcoach's staff wrote an owner-side line (26 Nov, Alex; the staff admin): their name, shown on the staff
   *  side alone; the coach reads every such line as Norcoach, as before. None from the coach admin's Coaches screen. */
  by?: string | null;
  /** The ticket it belongs to (4 Dec, Alex: "each request should open up a chat"; lib/support.ts). A line from before
   *  tickets is given one the first time support is read (`ticketsFromThreads`). */
  ticket_id?: number;
};

/** One thing a coach asked Norcoach (4 Dec, Alex: docs/boards/staff-support-coach-mockup.html): its own chat of
 *  support_messages, what kind it is and where in Norcoach, the title the coach gave it, and whether staff completed it.
 *  Feedback is a kind of its own, read on the staff admin's Feedback screen, never in Support: active is New there,
 *  completed is Seen. */
export type SupportTicket = {
  id: number;
  coach_id: number;
  kind: "broken" | "question" | "feedback";
  /** Where in Norcoach (support.ts TICKET_WHERE): signin, clients, phases, training, nutrition, checkins, calls,
   *  payments, app, other. */
  where: string;
  title: string;
  status: "active" | "completed";
  /** Who opened it: the coach, or staff writing to a coach first. */
  opened_by: "coach" | "staff";
  created_at: string;
  completed_at?: string | null;
  /** Who on staff completed it (their name), or saw it for feedback. */
  completed_by?: string | null;
};

// A log of coach-side changes worth surfacing to the client — "your coach
// updated your nutrition plan" and the like. Doubles as the client's
// notification feed (Chat and Notifications screen): the client Home tab
// still only ever shows the single latest entry (Latest from, client/page.tsx),
// while the notification list reads the whole thing grouped/unread.
// Read and written only through app/lib/notes/rows.ts (quest 7).
// "reminder" entries are the one kind not written by a coach action — they're
// generated by applyDueClientReminders() on a one-minute timer
// (instrumentation.ts, since 17 Nov), and use dedupe_key so the same due
// condition doesn't spawn a new row on every run.
type CoachActivityKind = "coach_note" | "report" | "programme" | "reminder" | "general";
// "video": a reply to a video the client sent; action_ref is the video_requests id.
type CoachActivityActionTab = "home" | "training" | "nutrition" | "settings" | "chat" | "video" | "invoices" | "checkin";
type CoachActivity = {
  id: number;
  client_id: number;
  message: string;
  created_at: string;
  kind: CoachActivityKind;
  read: boolean;
  action_tab: CoachActivityActionTab | null;
  action_label: string | null;
  // The row the action tab should open on arrival — currently only a
  // client_reports id, for "your coach sent you a progress report", which
  // deep-links to Settings with that report expanded.
  action_ref: number | null;
  dedupe_key: string | null;
  /** A coach message's note (kind coach_note): the message it carried, so an edit or a delete finds it by id (Step 5's
   *  cut-over; written only with CHAT_STORE=pg or NOTES_STORE=pg, kept in `extra`, which older builds carry along untouched). */
  message_id?: number;
};
/** A notification row as the door (app/lib/notes/rows.ts) handles it (quest 7). */
export type NoteRow = CoachActivity;
export type NoteKind = CoachActivityKind;
export type NoteActionTab = CoachActivityActionTab;
declare const NOTES_DOOR: unique symbol;
/** The store's notifications, sealed (19 Nov, quest 7): only app/lib/notes/ opens them, so tsc refuses any other reach. */
export type NotesStoreRows = { readonly [NOTES_DOOR]: "app/lib/notes/rows.ts" };
declare const FOOD_DOOR: unique symbol;
/** The store's food diary lists, sealed (19 Nov, quest 8 part 1): only app/lib/food/ opens them, so tsc refuses any other reach. */
export type FoodStoreRows = { readonly [FOOD_DOOR]: "app/lib/food/rows.ts" };
declare const CHECKINS_DOOR: unique symbol;
/** The store's check-in figures and notes, sealed (20 Nov, quest 9): only app/lib/checkins/ opens them, so tsc refuses any other reach. */
export type CheckInStoreRows = { readonly [CHECKINS_DOOR]: "app/lib/checkins/rows.ts" };
/** A check-in figure as the door (app/lib/checkins/rows.ts) handles it. */
export type CheckInEntry = MetricEntry;
declare const SETS_DOOR: unique symbol;
/** The store's logged sets, sealed (22 Nov, quest 10): only app/lib/sets/ opens them, so tsc refuses any other reach. */
export type SetStoreRows = { readonly [SETS_DOOR]: "app/lib/sets/rows.ts" };
/** A logged set as the door (app/lib/sets/rows.ts) handles it. */
export type SetLogRow = SetLog;
declare const CARDIO_TICKS_DOOR: unique symbol;
/** The store's cardio ticks, sealed (22 Nov, quest 10: they moved with the sets): only app/lib/sets/ opens them. */
export type CardioTickStoreRows = { readonly [CARDIO_TICKS_DOOR]: "app/lib/sets/rows.ts" };
/** A cardio tick as the sets' door (app/lib/sets/rows.ts) handles it. */
export type CardioTickRow = CardioLog;
/**
 * Of two twin sets (one assignment, one set number), whether `a` is the one kept: the newer stamp read as text (JS string
 * compare, so on one day an ISO stamp reads newer than a local one), then the higher id. The memory boot's twin drop
 * (prepareStore) and the pg boot's twin pass (sets/boot.ts) keep the same row by this alone.
 */
export function newerSetTwin(a: SetLog, b: SetLog): boolean {
  return a.logged_at > b.logged_at || (a.logged_at === b.logged_at && a.id > b.id);
}

// Coach-level, reusable report templates (mirrors the metric_template_*
// pattern) — a template is just an ordered set of sections; applying it to
// a client just means generating a report using that section list, nothing
// is copied/instantiated onto the client ahead of time.
type ReportSectionType = "training" | "nutrition" | "measurements" | "tracker_metric" | "photos" | "goals";
type ReportTemplate = {
  id: number;
  name: string;
  created_at: string;
  // Owning coach; sections belong to it through template_id.
  coach_id?: number;
};
type ReportTemplateSection = {
  id: number;
  template_id: number;
  type: ReportSectionType;
  label: string;
  // Only meaningful for type "tracker_metric" — matched by name against
  // whichever client the template is applied to (metric_definitions aren't
  // shared across clients, so a template can't reference an id directly).
  metric_name: string | null;
  order_index: number;
};

// One generated report for one client over one period. sections_snapshot
// freezes the computed numbers at generation time (JSON-stringified) so a
// past report keeps reading the same even as new data comes in later —
// only the coach's summary text is editable after generation.
type ClientReport = {
  id: number;
  client_id: number;
  template_id: number | null;
  template_name: string;
  period_start: string;
  period_end: string;
  status: "draft" | "approved" | "sent";
  summary: string;
  ai_generated: boolean;
  sections_snapshot: string;
  generated_at: string;
  approved_at: string | null;
  sent_at: string | null;
  // Set the first time the client expands the report in Settings. Reports
  // are client-visible only there, and one stays flagged "New" until this is
  // set. Missing on rows written before this field existed, so callers treat
  // absent as "not opened yet".
  opened_at: string | null;
};


// Per-client Settings preferences. No row means defaults (see
// DEFAULT_CLIENT_PREFERENCES in queries.ts) — only written once the client
// actually changes something, same "no row = default" pattern as the rest
// of this coach-configurable-fields file.
type ClientPreferences = {
  client_id: number;
  coach_notes: boolean;
  checkin_reminders: boolean;
  weekly_digest: boolean;
  units: "metric" | "imperial";
  /** Settings · Notifications (19 Nov, Alex): a group's push switched off; a group missing is on (app/lib/notifPrefs.ts). */
  push_groups?: Partial<Record<import("./notifGroups").NotifGroup, boolean>>;
  /** Quiet hours, in the phone's own zone (`tz`, IANA): pushes held until they end. */
  quiet?: { on: boolean; from: string; to: string; tz: string };
};

// Login accounts. Deliberately separate from Client: a Client is the coach's
// record of a person and exists from the moment the coach creates them (long
// before, or entirely without, that person ever logging in). A User is a set
// of credentials. role="client" rows carry the single client_id they're
// allowed to see — that field is the whole basis of client data isolation, so
// nothing client-facing may ever take a client id from user input instead.
type User = {
  id: number;
  /** The coach's library groups (14 Oct): a built-in slug with the coach's own label, or a group of their own ("g-…"). */
  library_groups?: { slug: string; label: string }[];
  email: string; // stored lowercased — this is the login lookup key
  password_hash: string; // scrypt, stored as "salt:derivedKey" in hex
  role: "coach" | "client";
  client_id: number | null; // set only for role="client"
  // Set when a coach hands out a temporary password; the client is forced
  // through a password change before they can reach any real page.
  must_change_password: boolean;
  created_at: string;
  /** A coach's settings (Settings in the rail): who bills, and how. Kept in the row's extra jsonb. */
  coach_settings?: CoachSettings;
  /** The Clerk account this row is linked to, once they have signed in through Clerk (lib/clerk.ts). */
  clerk_user_id?: string;
  /** A coach who signed up themselves and waits for the owner: their name and business, until approved. */
  pending?: { name: string; business: string | null; at: string };
  /** A coach let in by the owner who has not been through the welcome steps yet (/welcome). */
  onboarding?: boolean;
  /** A coach's own video library (Library page, 5 Oct): clips uploaded in bulk, handed to exercises as demos. */
  video_library?: { id: number; path: string; name: string; at: string; /** File size in bytes (from 6 Oct; absent before). */ bytes?: number }[];
  /** When the coach last had Business on screen (epoch ms) and the visit before it, 30 minutes apart being one visit: the Business board's "Since" line (21 Oct). */
  business_looked?: { at: number; prev: number | null };
  /** When the coach last had the Feed on screen (epoch ms) and the visit before it, 30 minutes apart being one visit: the Feed's "Since" line and its New rows (21 Oct). */
  feed_looked?: { at: number; prev: number | null };
};

/** What a coach's invoices say about who sends them. Every field optional: filled in over time.
    The country (lib/countries.ts) names the rest: company_number is its registration
    number (KvK, Company number, ACN…), vat_number its tax number (VAT, EIN, ABN…). */
export type CoachBusiness = {
  business_name?: string;
  legal_name?: string;
  company_number?: string;
  vat_number?: string;
  address?: string;
  postcode?: string;
  city?: string;
  /** State or province, where the country has them. */
  region?: string;
  /** ISO code ("NL", "US"); "" or absent is Other. */
  country_code?: string;
  /** The country's name, as typed before country_code (still printed for Other). */
  country?: string;
  billing_email?: string;
  phone?: string;
  website?: string;
};
/** How a coach's invoices are numbered, priced and paid. */
export type CoachInvoicing = {
  /** ISO 4217 ("EUR", "USD", "SEK"). */
  currency?: string;
  vat_rate?: number;
  prices_include_vat?: boolean;
  payment_terms_days?: number;
  number_prefix?: string;
  next_number?: number;
  iban?: string;
  bic?: string;
  /** The UK's sort code, the US routing number, Australia's BSB: the bank's own number where there is no IBAN. */
  sort_code?: string;
  routing_number?: string;
  bsb?: string;
  account_number?: string;
  /** Anywhere else: how to pay, in the coach's own words. */
  bank_details?: string;
  account_holder?: string;
  /** Printed under the totals: "VAT exempt under article 25", "Reverse charge". */
  tax_note?: string;
  footer?: string;
  /** Saved invoices to start a new one from (21 Oct). */
  templates?: InvoiceTemplate[];
};
/** The coach's own Stripe account (lib/stripe.ts), once they start connecting it. */
export type CoachPayments = { stripe_account_id?: string; stripe_status?: "pending" | "active"; stripe_checked_at?: string };
/** A plan the coach offers (23 Oct, Alex: picked on a client's Details; 28 Oct: made in Settings, Plans): a name, a
    price in the coach's currency (VAT as Invoicing says) and how often it bills. Never deleted while a client is on it:
    archived, the clients on it staying and billed, out of the picker. */
export type CoachPlan = { id: string; name: string; price?: number | null; every?: InvoiceEvery | null; archived?: boolean; created_at: string };
export type CoachSettings = { /** The plans the coach offers (coachPlans.ts). */ plans?: CoachPlan[]; business?: CoachBusiness; invoicing?: CoachInvoicing; payments?: CoachPayments; /** The coach's own time zone (IANA): new meetings start in it. Set at onboarding. */ timezone?: string; /** The coach's own contact details (Your profile, Your details): not the business on invoices. */ contact?: CoachContact; /** What reaches the coach's phone (Settings, Notifications, 27 Oct): each kind on unless false; quiet hours hold them. */ notify?: CoachNotify; /** Weights shown in, by default (Settings, Preferences, 27 Oct). */ units?: "kg" | "lbs"; /** The coach's logo (Settings, Business details, 28 Oct; lib/brandMark.ts): `logo` the upload as a PNG, `mark` its one-colour silhouette drawn faint behind every screen in place of the star. `banner` a wide wordmark made the same way, drawn where NORCOACH is, `bannerRatio` its width over its height; `color` the brand colour as the coach picked it, '#rrggbb' (19 Nov, Alex; lib/brandColour.ts makes it fit white words). */ brand?: { logo?: string; mark?: string; banner?: string; bannerRatio?: number; color?: string; /** The coach's own card pictures, up to five a track, in place of the stock ones for all their clients (19 Nov, Alex: "do up to 5 per track"; lib/coachCards.ts). */ cards?: Partial<Record<PhaseTrack, string[]>>; /** Default chosen over their own (22 Nov, Alex: "a toggle for card pics if we want default or not"): the stock pictures show to their clients, their own kept. */ cardsDefault?: boolean }; /** What the coach pays Norcoach (28 Oct, Alex; lib/billing.ts). */ billing?: CoachBilling; /** The Norcode a client types to ask to join them (18 Nov, Alex; lib/norcode.ts, lib/joinRequests.ts): its eight letters and digits, made for the coach, unique across coaches. */ join_code?: string; /** The name code they had on the first day (FINLAY), which a link they shared may still carry. */ join_code_old?: string; /** Set once the code is one made for them (a Norcode), so a code they once chose is never taken for one. */ join_code_made?: boolean; /** The coach's date of birth, YYYY-MM-DD, asked at sign-up (18 Nov, Alex; About you). */ birthdate?: string; /** The help guides they have watched, by id (24 Nov, Alex; lib/guides.ts). */ guides_watched?: number[]; /** When their welcome email went (25 Nov, Alex; lib/welcomeEmails.ts): once a coach. */ welcome_sent_at?: string; /** When their example client was made (25 Nov, Alex; lib/exampleClient.ts): once a coach, so deleting it never brings it back. */ example_made_at?: string; /** When that build finished: one started and never finished (a restart mid-build) is built again. */ example_ready_at?: string; /** When they first saw the welcome to the tour, started or not (25 Nov, Alex): it opens by itself once. */ tour_seen_at?: string; /** How the tour last ended (4 Dec, for the staff admin): the step they were on when it closed, out of how many; `step` 0 is Not now on the welcome, `step` equal to `of` is Done on the last. */ tour_end?: { at: string; step: number; of: number } };
/** The coach's Norcoach subscription, as Stripe last told it (lib/billing.ts). `required` is set when the owner lets a
 *  coach in, or by the owner on Coaches; without it the coach uses Norcoach free (the owner, the coaches from before). */
export type CoachBilling = {
  required?: boolean;
  status?: "needed" | "trialing" | "active" | "past_due" | "unpaid" | "canceled" | "incomplete" | "incomplete_expired" | "paused";
  customer?: string;
  subscription?: string;
  interval?: "month" | "year";
  trial_end?: string | null;
  period_end?: string | null;
  cancel_at_period_end?: boolean;
  /** When it stopped being paid; read-only from a week after. Cleared once it is paid again. */
  lapsed_at?: string | null;
  /** A coach has one trial. */
  trial_used?: boolean;
  /** The checkout they were last sent to; a new one closes it. */
  checkout?: string | null;
  /** Which of Norcoach's plans the subscription is on (norcoachPlans.ts), read from its price (29 Nov). */
  plan?: string | null;
  /** A switch waiting for the next payment date (5 Dec): the plan, how often, and the day it happens. Gone once it has
   *  happened or is called off. */
  next?: { plan: string; interval: "month" | "year"; from: string } | null;
};
/** The coach's phone notifications (27 Oct): messages and videos, each on unless false; quiet hours (HH:MM, the coach's time zone) hold them. */
export type CoachNotify = { chat?: boolean; video?: boolean; quiet?: boolean; quietFrom?: string; quietTo?: string };
/** A coach's phone and address, as on any account profile. Every field optional. */
export type CoachContact = { phone_code?: string; phone?: string; address?: string; postcode?: string; city?: string; country_code?: string };

/** A client asking to join a coach by their code (18 Nov, Alex): who they are, as they gave it, until the coach says yes
 *  or no. Kept by their Clerk account, as they have no account of ours until Accept makes them the coach's client. */
export type JoinRequest = {
  id: number;
  coach_id: number;
  clerk_user_id: string;
  email: string;
  first_name: string;
  last_name: string;
  /** YYYY-MM-DD. */
  birthdate: string;
  status: "open" | "accepted" | "declined" | "withdrawn";
  created_at: string;
  settled_at?: string;
  /** The client Accept made. */
  client_id?: number;
  /** Their own profile picture, when their account has one (Apple or Google, or one they set; 25 Nov, Alex: "show
   *  profile pic if they add it"): shown on the Feed's row and the Accept pop-up. */
  image_url?: string;
  /** Their phone as they typed it, with its country code (25 Nov, Alex): shown to the coach, put on the client on Accept. */
  phone?: string;
};

export type Data = {
  users: User[];
  clients: Client[];
  exercises: Exercise[];
  program_days: ProgramDay[];
  workout_assignments: WorkoutAssignment[];
  // The logged sets (quest 10): sealed, opened by the door alone (app/lib/sets/rows.ts); absent with SETS_STORE=pg, where
  // they live in Postgres alone.
  set_logs?: SetStoreRows;
  invoices: Invoice[];
  nutrition_plans: NutritionPlan[];
  measurement_fields: MeasurementFieldDef[];
  measurement_values: MeasurementValue[];
  skinfold_entries: SkinfoldEntry[];
  metric_definitions: MetricDefinition[];
  // The check-in figures and notes (quest 9): sealed, opened by the door alone (app/lib/checkins/rows.ts); absent with
  // CHECKINS_STORE=pg, where they live in Postgres alone.
  metric_entries?: CheckInStoreRows;
  metric_template_categories: MetricTemplateCategory[];
  metric_template_items: MetricTemplateItem[];
  photo_slots: PhotoSlot[];
  photo_uploads: PhotoUpload[];
  photo_settings: PhotoSettings[];
  photo_period_notes: PhotoPeriodNote[];
  // The food diary's seven lists (quest 8 part 1): sealed, opened by the door alone (app/lib/food/rows.ts); absent with
  // FOOD_STORE=pg, where they live in Postgres alone.
  meal_photos?: FoodStoreRows;
  video_requests: VideoRequest[];
  client_profiles: ClientProfile[];
  client_goals: ClientGoal[];
  meetings: Meeting[];
  meeting_notes: MeetingNote[];
  training_columns: TrainingColumn[];
  assignment_custom_values: AssignmentCustomValue[];
  // Absent with CHAT_STORE=pg (Step 5's cut-over): the rows live in Postgres alone, read and written by the door.
  chat_messages?: ChatStoreRows;
  // Absent with NOTES_STORE=pg (quest 7): the rows live in Postgres alone, read and written by the door (notes/rows.ts).
  coach_activity?: NotesStoreRows;
  report_templates: ReportTemplate[];
  report_template_sections: ReportTemplateSection[];
  client_reports: ClientReport[];
  training_programs: TrainingProgram[];
  client_preferences: ClientPreferences[];
  client_phases: ClientPhase[];
  client_events: ClientEvent[];
  meeting_requests?: MeetingRequest[];
  // To focus on (23 Oct, lib/focus.ts): a client's goals until their next call. Not a Postgres table of its own: kept in `kv`.
  client_focus?: ClientFocus[];
  // Weight goals (2 Nov, lib/weightGoal.ts): a weight on a date the coach or client set. Not a Postgres table of its own: kept in `kv`.
  weight_goals?: WeightGoal[];
  // Workouts from the phone's health store (16 Nov, lib/healthSync.ts), for the coach's Activity. A Postgres table of its own since 19 Nov (pg/healthWorkouts.ts), still in memory; kept whole in `kv` too, for a rollback.
  health_workouts?: HealthWorkout[];
  event_categories: EventCategory[];
  calorie_logs?: FoodStoreRows;
  food_entries?: FoodStoreRows;
  custom_foods: CustomFood[];
  food_meals?: FoodStoreRows;
  food_days?: FoodStoreRows;
  saved_meals?: FoodStoreRows;
  off_foods: OffFood[];
  saved_days?: FoodStoreRows;
  check_in_notes?: CheckInStoreRows;
  client_exercise_notes: ClientExerciseNote[];
  client_program_notes: ClientProgramNote[];
  client_gyms: ClientGym[];
  coach_profiles: CoachProfile[];
  cardio_entries: CardioEntry[];
  // The cardio ticks (22 Nov, quest 10): sealed, opened by the sets' door alone (app/lib/sets/rows.ts); absent with
  // SETS_STORE=pg, where they live in Postgres alone beside the sets.
  cardio_logs?: CardioTickStoreRows;
  // The last COACH_RESET_TOKEN value that was acted on (see
  // resetCoachFromEnv in lib/auth.ts), so a reset token left sitting in the
  // environment only ever fires once.
  coach_reset_applied?: string;
  // Same idea for WORKSPACE_RESET_TOKEN (see resetWorkspaceFromEnv): the last
  // token value that wiped the client data, so it only ever fires once.
  workspace_reset_applied?: string;
  // When weekday slots became sessions (migrateDaysToSessions), so the
  // one-time move never runs again and never deletes an empty session a
  // coach has just added.
  sessions_migrated?: string;
  // When Shoulders became a built-in library group and each coach's shoulder movements moved to it from Arms (4 Dec,
  // prepareStore below), so the one-time move never runs again and an exercise filed back under Arms stays there.
  shoulders_group_at?: string;
  // When every client from before the locked app was marked opened (19 Nov, app/lib/appLock.ts), so the one-time sweep
  // never runs again and never opens a client let in after it.
  app_lock_swept?: string;
  // The first full pass of the fresh weight rule (24 Nov, lib/targetRule.ts freshLane: a raise no set backs any more
  // goes): when, how many rows it changed, and every lane it changed (the first 1000), its weight before and after and
  // the coach's own figure kept beside it before, so what it took back can be read and put back by hand. Written once
  // (queries.ts noteTargetsRecomputed); the pass itself runs as every full pass does, flag or not.
  targets_recomputed_v1?: {
    at: string;
    rows: number;
    lanes: number;
    changes: { rowId: number; lane: number | null; before: number | null; after: number | null; coach_kg_before?: number | null }[];
  };
  // Sign-in locks as they started (lib/loginLockout.ts), oldest first, the
  // last 200 kept. Shown to the coach and the owner in the Feed.
  login_lock_events?: { id: number; at: string; email: string; ip: string; scope: "device" | "account"; cleared?: boolean }[];
  // Clients who deleted their own account, so their coach's Feed can say so.
  // The name and when, nothing else: everything of theirs is gone.
  account_deletions?: { id: number; at: string; coach_id: number | null; client_id: number; name: string }[];
  // Every client who left (21 Oct), deleted by the coach or by themselves: the name, when they started (as the
  // Business board reads a start: the card's coaching start, else their login, else their first programme) and when
  // they went. For the Business board's clients by month and how long clients stay. Kept when their rows go.
  client_departures?: { id: number; coach_id: number | null; client_id: number; name: string; start: string | null; at: string; by: "coach" | "client" }[];
  // The coaches' threads with the company (23 Oct, lib/support.ts). Not a Postgres table of its own: kept in `kv`.
  support_messages?: SupportMessage[];
  support_tickets?: SupportTicket[];
  // A client asking to join a coach by their code (18 Nov, Alex; lib/joinRequests.ts), before they are a client. Not a
  // Postgres table of its own: kept in `kv`.
  join_requests?: JoinRequest[];
  // The guides for coaches (24 Nov, Alex; lib/guides.ts), made by the owner. Not a Postgres table of its own: kept in `kv`.
  help_guides?: HelpGuide[];
  // Norcoach's staff and the staff admin's settings (26 Nov, Alex; lib/staff.ts), and what the website's Apply form sent
  // (lib/staffSignups.ts). Not Postgres tables of their own: kept in `kv`.
  staff_members?: StaffRecord[];
  staff_settings?: StaffSettings;
  coach_applications?: CoachApplication[];
  // Saves already taken, by their one-time key (6 Nov, lib/once.ts): a save sent again after the signal dropped answers
  // as the first did instead of adding twice. Kept a day. A Postgres table of its own since 18 Nov (pg/onceKeys.ts),
  // with a copy in `kv` for a rollback.
  once_keys?: OnceKey[];
  // The chat shadow week's counts across restarts (18 Nov, Step 5; app/lib/chat/shadow.ts keepTotals): names and counts
  // only, no ids or words. Not a Postgres table of its own: kept in `kv`. Written only while CHAT_SHADOW is on.
  chat_shadow_totals?: unknown;
  // The notifications' writes not yet in their table (NOTES_STORE=pg, quest 7; app/lib/notes/outbox.ts), saved with the
  // change they describe; writes the table refused five times; the notes shadow's counts across restarts. In `kv`.
  notes_outbox?: unknown;
  notes_outbox_dead?: unknown;
  notes_shadow_totals?: unknown;
  // A client's pushes held in their quiet hours (19 Nov, Alex; lib/push.ts holdPush), the newest of each tag a user,
  // sent when the hours end. In `kv`.
  notif_held?: unknown;
  _seq: Record<string, number>;
};

function emptyData(): Data {
  return {
    users: [],
    clients: [],
    training_programs: [],
    client_preferences: [],
    client_phases: [],
    client_events: [],
    meeting_requests: [],
    weight_goals: [],
    event_categories: [],
    // Not with FOOD_STORE=pg (quest 8 part 1): the food diary lives in Postgres alone, and neither prepareStore nor
    // getData's self-heal may put an empty list back into the store.
    ...(FOOD_PG ? {} : { calorie_logs: [] as unknown as FoodStoreRows, food_entries: [] as unknown as FoodStoreRows }),
    custom_foods: [],
    ...(FOOD_PG ? {} : { food_meals: [] as unknown as FoodStoreRows, food_days: [] as unknown as FoodStoreRows, saved_meals: [] as unknown as FoodStoreRows }),
    off_foods: [],
    ...(FOOD_PG ? {} : { saved_days: [] as unknown as FoodStoreRows }),
    // Not with CHECKINS_STORE=pg (quest 9): the figures and notes live in Postgres alone, and neither prepareStore nor
    // getData's self-heal may put an empty list back into the store.
    ...(CHECKINS_PG ? {} : { check_in_notes: [] as unknown as CheckInStoreRows }),
    client_exercise_notes: [],
    client_program_notes: [],
    client_gyms: [],
    coach_profiles: [],
    cardio_entries: [],
    ...(SETS_PG ? {} : { cardio_logs: [] as unknown as CardioTickStoreRows }),
    exercises: [],
    program_days: [],
    workout_assignments: [],
    ...(SETS_PG ? {} : { set_logs: [] as unknown as SetStoreRows }),
    invoices: [],
    nutrition_plans: [],
    measurement_fields: [],
    measurement_values: [],
    skinfold_entries: [],
    metric_definitions: [],
    ...(CHECKINS_PG ? {} : { metric_entries: [] as unknown as CheckInStoreRows }),
    metric_template_categories: [],
    metric_template_items: [],
    photo_slots: [],
    photo_uploads: [],
    photo_settings: [],
    photo_period_notes: [],
    ...(FOOD_PG ? {} : { meal_photos: [] as unknown as FoodStoreRows }),
    video_requests: [],
    client_profiles: [],
    client_goals: [],
    meetings: [],
    meeting_notes: [],
    training_columns: [],
    assignment_custom_values: [],
    // Not with CHAT_STORE=pg: the rows live in Postgres alone, and neither prepareStore nor getData's self-heal may put
    // an empty list back into the store (Step 5's cut-over).
    ...(CHAT_PG ? {} : { chat_messages: [] as unknown as ChatStoreRows }),
    support_messages: [],
    // Not with NOTES_STORE=pg (quest 7): the rows live in Postgres alone, and neither prepareStore nor getData's self-heal
    // may put an empty list back into the store.
    ...(NOTES_PG ? {} : { coach_activity: [] as unknown as NotesStoreRows }),
    report_templates: [],
    report_template_sections: [],
    client_reports: [],
    _seq: {},
  };
}

/** The JSON file's contents, or null when there is no file or it can't be read. */
export function readJsonFile(): Partial<Data> | null {
  if (!fs.existsSync(DB_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(DB_PATH, "utf-8")) as Partial<Data>;
  } catch {
    return null;
  }
}

function load(): Data {
  const parsed = readJsonFile();
  if (!parsed) return emptyData();
  const { data, changed } = prepareStore(parsed);
  if (changed) save(data);
  return data;
}

/**
 * Turns stored data into the store the app works on: fills in collections
 * added since it was written and runs the one-time tidies. Both stores load
 * through this, the JSON file and Postgres; `changed` says whether the
 * result needs saving back.
 */
export function prepareStore(parsed: Partial<Data>): { data: Data; changed: boolean } {
  {
    let changed = false;
    // Fill in any fields added since this file was last written.
    const data: Data = { ...emptyData(), ...parsed };
    // One-time tidy: until Sept 2026 every client was auto-seeded with Weight
    // and Waist measurement fields on first open. Rows that never received a
    // value are pure leftovers of that, and made a brand-new client's graph
    // picker list two figures nobody chose. Drop them; anything with data
    // stays. Safe to run on every load — it only ever removes empty rows.
    const used = new Set(data.measurement_values.map((v) => v.field_id));
    const seededNames = new Set(["weight", "waist"]);
    const before = data.measurement_fields.length;
    data.measurement_fields = data.measurement_fields.filter(
      (f) => used.has(f.id) || !seededNames.has(f.name.trim().toLowerCase())
    );
    if (data.measurement_fields.length !== before) changed = true;
    // One-time rename: the library item "Self satisfaction during the week"
    // became "Satisfaction with the week" (Sept 2026). Metrics already added
    // under the old name follow, so the coach's list and the client's
    // check-in read the new wording without anyone retyping it.
    let renamed = false;
    for (const list of [data.metric_definitions, data.metric_template_items] as { name: string }[][]) {
      for (const row of list) {
        if (row.name === "Self satisfaction during the week") {
          row.name = "Satisfaction with the week";
          renamed = true;
        }
      }
    }
    if (renamed) changed = true;
    // Goals written before tracking existed: dated today, tracked by nothing.
    let dated = false;
    const todayIso = (() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    })();
    for (const g of data.client_goals) {
      if (!g.created_at) {
        g.created_at = todayIso;
        dated = true;
      }
      if (g.tracked_by === undefined) {
        g.tracked_by = null;
        dated = true;
      }
    }
    if (dated) changed = true;
    // "canceled" became "cancelled" when no-show joined the statuses.
    let respelled = false;
    for (const m of data.meetings as { status: string }[]) {
      if (m.status === "canceled") {
        m.status = "cancelled";
        respelled = true;
      }
    }
    if (respelled) changed = true;
    // Shoulders became a built-in library group (4 Dec, Alex: "do we have shoulders as a muscle group to add an
    // exercise to"). Once: the shoulder movements every library kept under Arms, there being nowhere else for them, go
    // to it, and a group a coach made themselves and named Shoulders becomes the built-in one, its exercises with it,
    // so no library shows two. Marked on the store: an exercise a coach files back under Arms afterwards stays there.
    if (!data.shoulders_group_at) {
      const ownShoulders = new Set<string>();
      for (const u of data.users) {
        const groups = u.library_groups ?? [];
        const mine = groups.filter((g) => g.slug.startsWith("g-") && /^shoulders?$/i.test(g.label.trim()));
        if (!mine.length) continue;
        for (const g of mine) ownShoulders.add(`${u.id}:${g.slug}`);
        u.library_groups = groups.filter((g) => !mine.includes(g));
      }
      for (const e of data.exercises) {
        const tags = (e.muscle_tags ?? "").split(",");
        const first = (tags[0] ?? "").trim().toLowerCase();
        if ((first === "arms" && SHOULDER_NAME.test(e.name ?? "")) || ownShoulders.has(`${e.coach_id}:${first}`)) {
          tags[0] = "shoulders";
          e.muscle_tags = tags.join(",");
        }
      }
      data.shoulders_group_at = new Date().toISOString();
      changed = true;
    }
    // Twin set logs (same assignment, same set number) from double taps:
    // keep the most recent row for each set, drop the rest.
    // With SETS_STORE=pg the sets are in Postgres: the pg boot's twin pass keeps the same row (sets/boot.ts, newerSetTwin).
    // chat-door: notes-door: food-door: checkins-door: sets-door: the sets' one list by its own name, never a walk.
    const sets = data as unknown as { set_logs?: SetLog[] };
    if (!SETS_PG && Array.isArray(sets.set_logs)) {
      const latestBySet = new Map<string, SetLog>();
      for (const sl of sets.set_logs) {
        const key = `${sl.workout_assignment_id}:${sl.set_number}`;
        const cur = latestBySet.get(key);
        if (!cur || newerSetTwin(sl, cur)) latestBySet.set(key, sl);
      }
      if (latestBySet.size !== sets.set_logs.length) {
        const keep = new Set([...latestBySet.values()].map((sl) => sl.id));
        sets.set_logs = sets.set_logs.filter((sl) => keep.has(sl.id));
        changed = true;
      }
    }
    if (claimUnownedRows(data) > 0) changed = true;
    // With CHECKINS_STORE=pg the figures are in Postgres: the merge runs there, at the pg boot (checkins/boot.ts), on this
    // prepared store.
    if (!CHECKINS_PG && mergeDuplicateMetricDefinitions(data, storeEntries(data)) > 0) changed = true;
    return { data, changed };
  }
}

/**
 * Two metrics with one name in the same place (a client's standing set, or
 * one lifestyle phase) are one metric: the client was asked twice. This
 * happened when a phase copied the standing set and then, going live, took
 * the originals in too. Keeps the one with the most readings (the older on
 * a tie), moves the other's readings onto it where it has none for that
 * day, and drops the twin. Returns how many were dropped.
 */
export function mergeDuplicateMetricDefinitions(data: { metric_definitions: MetricDefinition[] }, box: { entries: MetricEntry[] }): number {
  const groups = new Map<string, MetricDefinition[]>();
  for (const m of data.metric_definitions) {
    // A retired metric never merges with a live one of its name (25 Oct): its history waits for it to come back.
    const key = `${m.client_id}:${m.phase_id ?? "standing"}:${m.frequency}:${m.name.trim().toLowerCase()}:${m.retired_at ? "retired" : "live"}`;
    const list = groups.get(key) ?? [];
    list.push(m);
    groups.set(key, list);
  }
  const entriesOf = (id: number) => box.entries.filter((e) => e.metric_definition_id === id);
  const gone = new Set<number>();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const keeper = [...list].sort((a, b) => entriesOf(b.id).length - entriesOf(a.id).length || a.id - b.id)[0];
    for (const dup of list) {
      if (dup.id === keeper.id) continue;
      const have = new Set(entriesOf(keeper.id).map((e) => e.period));
      for (const e of entriesOf(dup.id)) {
        if (have.has(e.period)) continue;
        e.metric_definition_id = keeper.id;
        have.add(e.period);
      }
      box.entries = box.entries.filter((e) => e.metric_definition_id !== dup.id);
      gone.add(dup.id);
    }
  }
  if (gone.size) data.metric_definitions = data.metric_definitions.filter((m) => !gone.has(m.id));
  return gone.size;
}

/** A store's own figures as a box (memory mode: the store's list, read and replaced in place; this file only). */
function storeEntries(data: Data): { entries: MetricEntry[] } {
  const d = data as unknown as { metric_entries?: MetricEntry[] };
  return {
    get entries() {
      return (d.metric_entries ??= []);
    },
    set entries(rows: MetricEntry[]) {
      d.metric_entries = rows;
    },
  };
}

function save(data: Data) {
  // On a fresh volume the mount point exists but nothing under it does.
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

// Multi-coach ownership for rows that have none: clients, library exercises,
// template packs, report templates and personal calendar blocks from before
// coach_id existed, and those the seed scripts write. They go to the first
// coach account (Finlay on the existing install). Runs when the store loads
// and when a coach account is created, not on every write: app code sets the
// owner itself, so a row that misses one stays a visible bug rather than
// quietly landing in the wrong coach's account.
export function claimUnownedRows(data: Data = globalForDb._jsonDb!): number {
  const firstCoach = data.users
    .filter((u) => u.role === "coach")
    .map((u) => u.id)
    .sort((a, b) => a - b)[0];
  if (firstCoach == null) return 0;
  let claimed = 0;
  const claim = (row: { coach_id?: number | null }) => {
    if (row.coach_id == null) {
      row.coach_id = firstCoach;
      claimed += 1;
    }
  };
  data.clients.forEach(claim);
  data.exercises.forEach(claim);
  data.metric_template_categories.forEach(claim);
  data.report_templates.forEach(claim);
  data.meetings.forEach((m) => m.client_id == null && claim(m));
  return claimed;
}

// Where the data lives between restarts. Postgres only when STORE=postgres
// AND DATABASE_URL are both set (production, staging, and local dev with
// DATABASE_URL=pglite:<folder>); the JSON file otherwise (the scripts in
// scripts/, which don't read .env.local). Either way the app works on one
// in-memory copy through getData().
//
// Never during `next build`: Railway hands the service's variables to the
// build too, but instrumentation.ts (which loads the Postgres store) only runs
// when the server starts. Pages rendered while building therefore read the
// JSON store, which is empty in the build container, as it always was.
const BUILDING = process.env.NEXT_PHASE === "phase-production-build";
export const STORE_MODE: "json" | "postgres" =
  !BUILDING && process.env.STORE === "postgres" && process.env.DATABASE_URL ? "postgres" : "json";

// Reuse one in-memory copy across hot reloads in dev, always synced to disk on write.
const globalForDb = globalThis as unknown as { _jsonDb?: Data; _ownersClaimed?: boolean; _stepsChecked?: boolean; _pgSave?: (data: Data) => Promise<void> };

/** The most steps a day can hold (the steps sync's own cap): more is a slip of the keyboard, never a walk. */
export const MAX_DAY_STEPS = 200_000;
/** A Steps metric, by its name (as the steps sync finds it). */
export const isStepsMetric = (name: string) => /\bsteps?\b/i.test(name);

/** Step counts past MAX_DAY_STEPS, already stored, go (24 Oct, Alex: one read 9,626,292,922,929 and made the average
    253 billion). How many went. */
function dropImpossibleSteps(data: Data): number {
  const steps = new Set(data.metric_definitions.filter((d) => isStepsMetric(d.name)).map((d) => d.id));
  if (!steps.size) return 0;
  const box = storeEntries(data);
  const before = box.entries.length;
  box.entries = box.entries.filter((e) => !(steps.has(e.metric_definition_id) && e.value != null && e.value > MAX_DAY_STEPS));
  return before - box.entries.length;
}
// JSON: the file loads right here. Postgres: pg/runtime.ts loads the data
// (asynchronously) from instrumentation.ts before the first request and
// hands it over with installStore().
if (!globalForDb._jsonDb && STORE_MODE === "json") {
  globalForDb._jsonDb = load();
  globalForDb._ownersClaimed = true;
}

/** Postgres mode: the loaded store, and how a save reaches the database (its promise settles once that save, and any
    asked for while it ran, is written; it already logs its own failure). */
export function installStore(data: Data, pgSave: (data: Data) => Promise<void>) {
  globalForDb._jsonDb = data;
  globalForDb._ownersClaimed = true;
  globalForDb._pgSave = pgSave;
}

/**
 * Postgres mode: where the tables with a sequence draw their ids (18 Nov, step 4: pg/ids.ts). Given the table and its
 * `_seq`, an id above it, or null to count from `_seq` as before.
 */
export function installIdSource(take: (table: string, counter: number) => number | null) {
  (globalForDb as { _takeId?: typeof take })._takeId = take;
}

function nextId(table: string): number {
  const data = getData();
  const counter = data._seq[table] ?? 0;
  const id = (globalForDb as { _takeId?: (table: string, counter: number) => number | null })._takeId?.(table, counter) ?? counter + 1;
  // Always raised to the id handed out, whichever gave it: a build that counts from `_seq` alone (a rollback) never
  // hands it out again.
  data._seq[table] = Math.max(counter, id);
  return id;
}

export function getData(): Data {
  const data = globalForDb._jsonDb;
  if (!data) {
    throw new Error("The store isn't loaded yet: in Postgres mode, initStore() (instrumentation.ts) has to finish before anything reads data.");
  }
  // Self-heal: a dev server keeps this object in memory across hot reloads
  // (Node's globalThis survives module swaps), so a field added to the
  // schema after the server started would otherwise be missing until a full
  // restart. Patch in any defaults that aren't there yet, every call — cheap,
  // and it means "add a field, sync the file, refresh the browser" always
  // works without asking anyone to restart their dev server.
  const defaults = emptyData();
  (Object.keys(defaults) as (keyof Data)[]).forEach((key) => {
    if (data[key] === undefined) {
      (data as Record<keyof Data, unknown>)[key] = defaults[key];
    }
  });
  // A dev server that was running before ownership existed holds rows with
  // no coach in memory; claim them once rather than asking for a restart.
  if (!globalForDb._ownersClaimed) {
    globalForDb._ownersClaimed = true;
    if (claimUnownedRows(data) > 0) persist();
  }
  // Once a server: impossible step counts go (24 Oct).
  if (!globalForDb._stepsChecked) {
    globalForDb._stepsChecked = true;
    // With CHECKINS_STORE=pg the pg boot keeps them aside instead (checkins/boot.ts).
    if (!CHECKINS_PG && dropImpossibleSteps(data) > 0) persist();
  }
  return data;
}

export function persist() {
  const data = getData();
  // Postgres mode writes to Postgres only. The JSON file was kept up to date
  // as a safety copy for the first days after the switch; the nightly backup
  // (lib/backup.ts) has covered that since, so the file is left as it was.
  if (STORE_MODE === "json") save(data);
  void globalForDb._pgSave?.(data);
}

/**
 * persist(), and wait until the database holds it: for an answer that lets the phone throw its copy away (the workout's
 * outbox), so a restart between the answer and the write never loses what was logged. Rejects when the write fails.
 */
export async function persistNow(): Promise<void> {
  const data = getData();
  if (STORE_MODE === "json") save(data);
  await globalForDb._pgSave?.(data);
}

export function allocId(table: string): number {
  return nextId(table);
}

export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
// The client app spells days out in full on its Training day cards; the
// admin's dense week grid keeps the short forms above.
export const DAY_NAMES_FULL = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
