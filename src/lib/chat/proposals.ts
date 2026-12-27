import { z } from "zod";
import { prisma, j } from "@/lib/db";
import type { OwnedItinerary } from "@/lib/auth/ownership";
import { PICKER_REQUEST_MAX_LENGTH } from "@/lib/inputLimits";
import { proposalProblem } from "@/lib/chat/proposalRules";
import { planRestructure } from "@/lib/chat/restructureProposal";
import {
  applyChangePlan,
  applyDirect,
  baselineProblem,
  mergePlanDays,
  paidEditCount,
  withChoices,
  type ChangePlanParams,
  type PlaceChoice,
} from "@/lib/chat/changePlan";
import {
  droppedBookedDay,
  mustSeeLeftOut,
  restructureItinerary,
  type CityInput,
  type RestructureResult,
} from "@/lib/restructureItinerary";
import { retitleForDayCount } from "@/lib/tripTitle";
import { autoPicker } from "@/lib/chat/autoPick";
import {
  canSearchAgain,
  withStepSearchedAgain,
} from "@/lib/chat/requestedPlaces";
import { departureDateOf } from "@/lib/chat/conversation";
import { internalErrorResponse } from "@/lib/apiError";
import {
  chargePaidEdits,
  chatAllowance,
  quotaExceededResponse,
  recordUsage,
} from "@/lib/quota";
import { requestFingerprint } from "@/lib/requestFingerprint";
import type { Actor } from "@/lib/auth/actor";
import type { ChatProposalDraft } from "@/lib/chat/assistant";
import type { MealType } from "@/types/itinerary";
import {
  citiesOutsideOsmTrip,
  OSM_NEW_CITY_LIMIT,
} from "@/lib/osm/itinerarySources";

// Confirming or cancelling a chat proposal (PLAN-004, ADR-0013).
//
// A change plan (ADR-0016) is applied here on confirm, all its steps in one
// write; one that changes the route is rebuilt here too, after its day
// steps (#407). So are the older one-step cards (remove or move a stop, remove or
// restore a meal), which may still be pending. Changes that need a pick (another stop, more
// stops, another restaurant, another hotel) open the existing picker
// instead, and a restructure returns the request for restructure/route.ts
// with a preview; either counts as applied once the screen reports it done
// ("picked"), and the picker's or restructure's own route charges its quota.
//
// A proposal leaves "pending" only through a conditional update, so two
// confirms of the same card apply the change once. A pending change plan can
// also have one step's places searched again (PLAN-018); that write, and the
// confirm, only go through while the card is still as it was read.

export const ProposalDecisionSchema = z.object({
  decision: z.enum(["confirm", "cancel", "picked"]),
  /** With "confirm" on a change plan: the options chosen instead of the first (PLAN-018). */
  choices: z
    .array(
      z.object({ step: z.number().int().nonnegative(), placeId: z.string() }),
    )
    .optional(),
});
export type ProposalDecision = z.infer<
  typeof ProposalDecisionSchema
>["decision"];

/** 「其他」: find one step's places again for the traveler's own words (PLAN-018). */
export const ProposalSearchSchema = z.object({
  decision: z.literal("search"),
  /** The step's place in the plan's `steps`, from 0. */
  step: z.number().int().nonnegative(),
  request: z.string().trim().min(1).max(PICKER_REQUEST_MAX_LENGTH),
});
export type ProposalSearch = z.infer<typeof ProposalSearchSchema>;

export const ProposalRequestSchema = z.discriminatedUnion("decision", [
  ProposalDecisionSchema,
  ProposalSearchSchema,
]);

type Rec = Record<string, unknown>;
type Days = Rec[];

/** What the screen opens for a change that needs a pick. */
export type PickerRequest =
  | { picker: "stop"; dayId: string; stopId: string }
  | { picker: "suggestions"; dayId: string; request: string | null }
  | {
      picker: "meal";
      dayId: string;
      mealType: MealType;
      request: string | null;
    }
  | { picker: "accommodation"; dayId: string };

const shortRequest = (request: string | null) =>
  request ? request.trim().slice(0, PICKER_REQUEST_MAX_LENGTH) || null : null;

function pickerFor(proposal: ChatProposalDraft): PickerRequest | null {
  switch (proposal.action) {
    case "replace_stop":
      return {
        picker: "stop",
        dayId: proposal.params.dayId,
        stopId: proposal.params.stopId,
      };
    case "suggest_stops":
      return {
        picker: "suggestions",
        dayId: proposal.params.dayId,
        request: shortRequest(proposal.params.request),
      };
    case "replace_meal":
      return {
        picker: "meal",
        ...proposal.params,
        request: shortRequest(proposal.params.request),
      };
    case "replace_accommodation":
      return { picker: "accommodation", dayId: proposal.params.dayId };
    default:
      return null;
  }
}

class AlreadyResolved extends Error {}

function conflict(body: Rec) {
  return Response.json(body, { status: 409 });
}

/**
 * Moves a pending proposal to `status`; false when it had already left
 * "pending", or when its stored params are no longer `asRead`.
 */
async function claim(
  proposalId: string,
  status: "pending" | "applied" | "cancelled" | "stale" | "failed" | "applying",
  from: "pending" | "applying" = "pending",
  asRead?: string,
): Promise<boolean> {
  const { count } = await prisma.chatProposal.updateMany({
    where: { id: proposalId, status: from, params: asRead },
    data: {
      status,
      resolvedAt:
        status === "pending" || status === "applying" ? null : new Date(),
    },
  });
  return count === 1;
}

const alreadyResolved = () =>
  conflict({ error: "這個提案已經處理過了", code: "proposal_resolved" });

/** The response when a card isn't as it was read: resolved, or its options searched again. */
async function cardMovedOn(proposalId: string): Promise<Response> {
  const now = await prisma.chatProposal.findUnique({
    where: { id: proposalId },
    select: { status: true },
  });
  return now?.status === "pending"
    ? conflict({
        error: "這個提案的選項剛剛更新過，請重新整理後再試一次。",
        code: "proposal_changed",
      })
    : alreadyResolved();
}

const invalidChoice = () =>
  Response.json(
    { error: "這個地點不在提案的選項裡", code: "invalid_choice" },
    { status: 400 },
  );

type Trashed = {
  dayId: string;
  dayNumber: number;
  originalIndex: number;
  stop: Rec;
};

/** Writes the changed days, the trash and the applied status at once; false when the card was already resolved. */
async function writeApplied(
  itineraryId: string,
  proposalId: string,
  days: Days,
  trashed: Trashed[],
): Promise<boolean> {
  try {
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.chatProposal.updateMany({
        where: { id: proposalId, status: "pending" },
        data: { status: "applied", resolvedAt: new Date() },
      });
      if (count !== 1) throw new AlreadyResolved();
      await tx.itinerary.update({
        where: { id: itineraryId },
        data: { days: j(days) },
      });
      for (const t of trashed) {
        await tx.deletedStop.create({
          data: { itineraryId, ...t, stop: j(t.stop) },
        });
      }
    });
    return true;
  } catch (error) {
    if (error instanceof AlreadyResolved) return false;
    throw error;
  }
}

class TripMovedOn extends Error {}

/**
 * Confirms a change plan (ADR-0016). The card leaves "pending" first, so a
 * second confirm can't pick (and pay) again; the picks are charged at once,
 * all or none; then every step is applied in memory and written in one go.
 * A pick that finds nothing marks the card failed and writes nothing.
 * The traveler's choices are kept on the card, which shows what was applied.
 */
async function confirmChangePlan(
  itinerary: OwnedItinerary,
  proposalId: string,
  storedParams: string,
  choices: PlaceChoice[],
  context: DecisionContext,
): Promise<Response> {
  // Checked while the card is still pending, so a refused choice costs nothing.
  const params = withChoices(
    JSON.parse(storedParams) as ChangePlanParams,
    choices,
  );
  if (!params) return invalidChoice();
  // Only the plan as read: a search may have changed its places meanwhile.
  if (!(await claim(proposalId, "applying", "pending", storedParams)))
    return cardMovedOn(proposalId);
  const paid = paidEditCount(params);
  if (paid > 0) {
    const charged = await chargePaidEdits(
      context.request,
      context.actor,
      itinerary.id,
      paid,
    );
    if (charged) {
      // Not enough quota today: nothing was picked, so the card stays to confirm later.
      await claim(proposalId, "pending", "applying");
      return charged;
    }
  }

  const giveUp = async (status: "stale" | "failed", problem: string) => {
    await claim(proposalId, status, "applying");
    return conflict({
      status,
      error: `${problem}，請重新問一次。`,
      code: status === "stale" ? "proposal_stale" : "proposal_failed",
    });
  };

  const applied = await applyChangePlan(
    itinerary.days,
    params,
    autoPicker(itinerary),
  );
  if (!applied.ok)
    return giveUp(applied.stale ? "stale" : "failed", applied.problem);

  // The route is rebuilt from the trip the day steps left: they only edit
  // days it carries over as they are.
  let route: RestructureResult | undefined;
  let routeCities: CityInput[] = [];
  if (params.cities?.length) {
    const plan = planRestructure(applied.days, itinerary.config, params.cities);
    if (!plan.ok) return giveUp("stale", plan.problem);
    const outside = await citiesOutsideOsmTrip(
      params.cities.filter((c) => c.isNew).map((c) => c.name.trim()),
    );
    if (outside.length > 0) return giveUp("stale", OSM_NEW_CITY_LIMIT);
    const dropped = droppedBookedDay(
      applied.days,
      itinerary.config,
      plan.request.cities,
    );
    if (dropped) return giveUp("stale", dropped);
    routeCities = plan.request.cities;
    try {
      route = await restructureItinerary(
        applied.days,
        itinerary.config,
        plan.request.cities,
        itinerary.id,
      );
    } catch (error) {
      console.error("[Chat] restructure failed:", itinerary.id, error);
      return giveUp("failed", "城市的修改沒有完成");
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.chatProposal.updateMany({
        where: { id: proposalId, status: "applying" },
        data: {
          status: "applied",
          resolvedAt: new Date(),
          ...(choices.length > 0 && { params: JSON.stringify(params) }),
        },
      });
      if (count !== 1) throw new AlreadyResolved();
      const fresh = await tx.itinerary.findUniqueOrThrow({
        where: { id: itinerary.id },
        select: { days: true },
      });
      const freshDays =
        typeof fresh.days === "string" ? JSON.parse(fresh.days) : fresh.days;
      const days = mergePlanDays(freshDays, applied.days, params);
      if (!days) throw new TripMovedOn();
      // A rebuilt route replaces every day; the baseline held for all of them.
      await tx.itinerary.update({
        where: { id: itinerary.id },
        data: route
          ? {
              days: j(route.days),
              config: j(route.config),
              title: retitleForDayCount(
                itinerary.title,
                applied.days.length,
                route.days.length,
              ),
            }
          : { days: j(days) },
      });
      if (route?.discarded.length) {
        await tx.deletedDay.createMany({
          data: route.discarded.map(({ originalIndex, day }) => ({
            itineraryId: itinerary.id,
            originalIndex,
            day: j(day),
          })),
        });
      }
      for (const t of applied.trashed) {
        await tx.deletedStop.create({
          data: { itineraryId: itinerary.id, ...t, stop: j(t.stop) },
        });
      }
    });
  } catch (error) {
    if (error instanceof AlreadyResolved) return alreadyResolved();
    if (error instanceof TripMovedOn)
      return giveUp("stale", "行程在套用途中改過了");
    throw error;
  }
  // A must-see place the new city's days couldn't take (ADR-0037).
  const notes = route ? mustSeeLeftOut(routeCities, route.days) : [];
  return Response.json({
    status: "applied",
    recalculateDayIds: applied.recalculateDayIds,
    ...(applied.then && { picker: applied.then }),
    ...(notes.length > 0 && { notes }),
  });
}

/** Who is asking, for the quota a decision or a search charges. */
export interface DecisionContext {
  request: Request;
  actor: Actor;
}

const NO_MATCH_HINT = "可以換個條件；要做別的修改，請在下方輸入。";

/**
 * Finds one step's places again and puts them on the card (PLAN-018); the
 * plan's other steps stay. Finding some counts as one chat message; finding
 * none, or a failed model call, changes and charges nothing.
 */
export async function searchProposalStep(
  itinerary: OwnedItinerary,
  proposalId: string,
  { step, request: wanted }: ProposalSearch,
  { request, actor }: DecisionContext,
): Promise<Response> {
  const stored = await prisma.chatProposal.findFirst({
    where: { id: proposalId, message: { itineraryId: itinerary.id } },
  });
  if (!stored)
    return Response.json({ error: "Proposal not found" }, { status: 404 });
  if (stored.status !== "pending") return alreadyResolved();
  const params =
    stored.action === "change_plan"
      ? (JSON.parse(stored.params) as ChangePlanParams)
      : null;
  if (!params || !canSearchAgain(params.steps[step]))
    return Response.json(
      { error: "這個步驟不能重新找地點", code: "invalid_step" },
      { status: 400 },
    );

  const fingerprint = requestFingerprint(request);
  const { blocked } = await chatAllowance(actor, fingerprint);
  if (blocked) return quotaExceededResponse(blocked);

  const problem = baselineProblem(itinerary.days, params.baseline);
  if (problem) {
    if (!(await claim(proposalId, "stale"))) return alreadyResolved();
    return conflict({
      status: "stale",
      error: `${problem}，請重新問一次。`,
      code: "proposal_stale",
    });
  }

  let found: Awaited<ReturnType<typeof withStepSearchedAgain>>;
  try {
    found = await withStepSearchedAgain(
      itinerary.days,
      params.steps,
      step,
      wanted,
      {
        config: itinerary.config,
        departureDate: departureDateOf(itinerary.config),
        signal: request.signal,
      },
    );
  } catch (error) {
    return internalErrorResponse(
      "Chat proposal search",
      error,
      "暫時無法重新找地點，請稍後再試。",
      502,
    );
  }
  if (!found.ok)
    return Response.json(
      { error: `${found.problem}。${NO_MATCH_HINT}`, code: "no_match" },
      { status: 422 },
    );

  const next: ChangePlanParams = { ...params, steps: found.steps };
  const { count } = await prisma.chatProposal.updateMany({
    where: { id: proposalId, status: "pending", params: stored.params },
    data: { params: JSON.stringify(next) },
  });
  if (count !== 1) return cardMovedOn(proposalId);
  if (!actor.isAdmin)
    await recordUsage(
      "chat",
      { userId: actor.userId, isGuest: actor.kind === "guest" },
      fingerprint,
      itinerary.id,
    );
  return Response.json({
    status: "pending",
    params: next,
    ...(found.notes.length > 0 && { notes: found.notes }),
    allowance: await chatAllowance(actor, fingerprint),
  });
}

export async function decideProposal(
  itinerary: OwnedItinerary,
  proposalId: string,
  decision: ProposalDecision,
  context: DecisionContext,
  choices: PlaceChoice[] = [],
): Promise<Response> {
  const stored = await prisma.chatProposal.findFirst({
    where: { id: proposalId, message: { itineraryId: itinerary.id } },
  });
  if (!stored)
    return Response.json({ error: "Proposal not found" }, { status: 404 });
  if (stored.status !== "pending") return alreadyResolved();
  const proposal = {
    action: stored.action,
    params: JSON.parse(stored.params),
  } as ChatProposalDraft;

  // Only confirming a change plan has options to choose from.
  if (
    choices.length > 0 &&
    (decision !== "confirm" || proposal.action !== "change_plan")
  )
    return invalidChoice();

  if (decision === "cancel") {
    return (await claim(proposalId, "cancelled"))
      ? Response.json({ status: "cancelled" })
      : alreadyResolved();
  }
  if (decision === "picked") {
    // The pick (or the restructure) was made through its own route, so the
    // trip has already moved past the card: checking it again would call
    // the change it just made stale. Only record it.
    if (
      proposal.action === "change_plan" ||
      (proposal.action !== "restructure" && !pickerFor(proposal))
    ) {
      return Response.json({ error: "這個提案不需要挑選" }, { status: 400 });
    }
    return (await claim(proposalId, "applied"))
      ? Response.json({ status: "applied" })
      : alreadyResolved();
  }
  if (proposal.action === "change_plan") {
    return confirmChangePlan(
      itinerary,
      proposalId,
      stored.params,
      choices,
      context,
    );
  }
  if (proposal.action === "restructure") {
    // Like a picker: the screen shows the preview, then sends the request to
    // restructure/route.ts (which charges its own quota) and reports back.
    const plan = planRestructure(
      itinerary.days,
      itinerary.config,
      proposal.params.cities,
    );
    if (!plan.ok) {
      await claim(proposalId, "stale");
      return conflict({
        status: "stale",
        error: `${plan.problem}，請重新問一次。`,
        code: "proposal_stale",
      });
    }
    return Response.json({
      status: "pending",
      restructure: { request: plan.request, preview: plan.preview },
    });
  }

  const days = (Array.isArray(itinerary.days) ? itinerary.days : []) as Days;
  const problem = proposalProblem(days, proposal);
  if (problem) {
    await claim(proposalId, "stale");
    return conflict({
      status: "stale",
      error: `${problem}，請重新問一次。`,
      code: "proposal_stale",
    });
  }

  const picker = pickerFor(proposal);
  if (picker) {
    // Nothing changes until the owner picks; then the screen reports it.
    return Response.json({ status: "pending", picker });
  }

  const applied = applyDirect(days, proposal)!;
  const written = await writeApplied(
    itinerary.id,
    proposalId,
    applied.days,
    applied.trashed ? [applied.trashed] : [],
  );
  if (!written) return alreadyResolved();
  return Response.json({
    status: "applied",
    recalculateDayId: applied.recalculateDayId ?? null,
    ...(applied.then && { picker: applied.then }),
  });
}
