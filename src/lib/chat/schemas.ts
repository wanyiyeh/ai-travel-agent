import { z } from "zod";
import { MEAL_TYPES } from "@/types/itinerary";

// The chat assistant's reply shapes (PLAN-004, ADR-0016). The server first
// classifies a message; one about the trip gets a single reply that may
// answer, point at stops and offer one change plan. Nothing the model writes
// is applied before the owner confirms it.

export const CHAT_CATEGORIES = [
  "trip",
  "travel_knowledge",
  "off_topic",
] as const;
export type ChatCategory = (typeof CHAT_CATEGORIES)[number];

export const ChatClassificationSchema = z.object({
  category: z.enum(CHAT_CATEGORIES),
  // An unsure call is treated as trip: everything it proposes waits for the
  // owner's confirm (ADR-0016).
  confident: z.boolean(),
  // For travel_knowledge, one English query to search the English articles
  // with (ADR-0046); empty for the rest. A plain string, as mustSee is.
  searchQuery: z.string(),
});

// The model points at places by position, the way it sees them in the trip
// summary: day N, stop K (1-based). The server turns these into IDs.
const DayNumber = z.number().int().min(1);
const StopNumber = z.number().int().min(1);

const MealType = z.enum(MEAL_TYPES);

export const EditActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("remove_stop"),
    dayNumber: DayNumber,
    stopNumber: StopNumber,
  }),
  z.object({
    action: z.literal("move_stop"),
    dayNumber: DayNumber,
    stopNumber: StopNumber,
    toPosition: StopNumber,
  }),
  // What the new place should be, in the owner's words ("室內的"); empty for
  // any. A plain string, as mustSee is: it keeps the strict grammar small.
  z.object({
    action: z.literal("replace_stop"),
    dayNumber: DayNumber,
    stopNumber: StopNumber,
    request: z.string(),
  }),
  // The owner's own words for what to add ("室內的"), or null.
  z.object({
    action: z.literal("suggest_stops"),
    dayNumber: DayNumber,
    request: z.string().nullable(),
  }),
  // The owner's own words for what to eat ("拉麵"), or null for any other.
  z.object({
    action: z.literal("replace_meal"),
    dayNumber: DayNumber,
    mealType: MealType,
    request: z.string().nullable(),
  }),
  z.object({
    action: z.literal("remove_meal"),
    dayNumber: DayNumber,
    mealType: MealType,
  }),
  z.object({
    action: z.literal("restore_meal"),
    dayNumber: DayNumber,
    mealType: MealType,
  }),
  z.object({
    action: z.literal("replace_accommodation"),
    dayNumber: DayNumber,
  }),
]);
export type EditAction = z.infer<typeof EditActionSchema>;
export type EditActionName = EditAction["action"];

const StopPosition = z.object({ dayNumber: DayNumber, stopNumber: StopNumber });

// The route after a change of cities, in order (#372, #407). Which days to
// keep and what to regenerate is the server's.
const RouteCity = z.object({
  name: z.string(),
  days: z.number().int().min(1),
  isNew: z.boolean(),
  // An existing city's stay, by its first day now: tells two stays in the
  // same city apart. Null for a new city.
  firstDay: z.number().int().min(1).nullable(),
  // Days of this stay the traveler asked to keep, as the trip numbers them
  // now (#532); null when they didn't say, or for a new city.
  keepDays: z.array(DayNumber).nullable(),
  // Places the traveler wants to see in a new city, as they named them,
  // separated by 「、」 (ADR-0037); the server finds them in the trip's place
  // file. Empty when they didn't say, for an existing city, or on a Google
  // trip. A plain string: a nullable array made the reply's strict grammar
  // too large for the API.
  mustSee: z.string(),
});

/** A reply about the trip: an answer, cards, and at most one change plan. */
export const TripReplySchema = z.object({
  reply: z.string(),
  // "How long from stop 1 to stop 2": the screen shows the stored transport
  // line for that stop; the model never sees it (ADR-0013).
  transportCards: z.array(StopPosition),
  // Places whose 「照片與詳情」 to offer; the facts themselves come from
  // Google on screen, not from the model (v1.5 is #363).
  places: z.array(StopPosition),
  // The change plan's day steps, in order; empty when nothing changes or the
  // model asks first.
  actions: z.array(EditActionSchema),
  // The whole route when the cities or their days change, else null.
  cities: z.array(RouteCity).nullable(),
});
export type TripReply = z.infer<typeof TripReplySchema>;

/**
 * An answer from the retrieved passages (#551). The model cites passages by
 * number; the server turns them into links, so it never writes one itself.
 */
export const KnowledgeReplySchema = z.object({
  // False when the passages don't answer: the similarity cut lets some
  // off-topic questions through (MIN_SIMILARITY), so the model decides.
  answered: z.boolean(),
  reply: z.string(),
  sources: z.array(z.number().int().min(1)),
});
export type KnowledgeReply = z.infer<typeof KnowledgeReplySchema>;
