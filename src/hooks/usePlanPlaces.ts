"use client";

import { useState } from "react";
import type { ChatProposalView } from "@/lib/chat/conversation";
import type { PlaceChoice } from "@/lib/chat/changePlan";
import {
  planStepChoice,
  type PlanChoice,
  type ProposalLike,
} from "@/lib/chat/display";
import type { useItineraryChat } from "@/hooks/useItineraryChat";
import type { Day } from "@/types/itinerary";

// What the traveler has chosen on a change plan's card before confirming
// (PLAN-018). Kept here only: a reload goes back to each step's first place.

interface StepDraft {
  placeId?: string;
  expanded?: boolean;
  searchOpen?: boolean;
  text?: string;
  /** The last request searched, so its text no longer waits for a search. */
  searched?: string;
  message?: string;
  notes?: string[];
}

export type PlanPlaces = ReturnType<typeof usePlanPlaces>;

export function usePlanPlaces(
  proposal: ChatProposalView,
  days: Day[],
  departureDate: string | undefined,
  chat: Pick<ReturnType<typeof useItineraryChat>, "searchPlaces" | "allowance">,
) {
  const [drafts, setDrafts] = useState<Record<number, StepDraft>>({});
  // One search at a time: two would each replace the other's stored plan.
  const [searchingStep, setSearchingStep] = useState<number | null>(null);
  const params = (
    proposal.action === "change_plan" ? proposal.params : null
  ) as { steps?: ProposalLike[]; cities?: unknown[] } | null;
  const steps = params?.steps ?? [];

  // A route change can move the days, so it says nothing about opening.
  const date = params?.cities?.length ? undefined : departureDate;
  const choices = new Map<number, PlanChoice>();
  steps.forEach((step, i) => {
    const choice = planStepChoice(step, days, date);
    if (choice) choices.set(i, choice);
  });

  const update = (step: number, patch: StepDraft) =>
    setDrafts((prev) => ({ ...prev, [step]: { ...prev[step], ...patch } }));

  /** The chosen place, or the first when the choice left the card. */
  const valueOf = (step: number): string => {
    const options = choices.get(step)?.options ?? [];
    const chosen = drafts[step]?.placeId;
    return (options.find((o) => o.placeId === chosen) ?? options[0])?.placeId;
  };
  // Every step with places, chosen or not: one that is left out would write
  // whatever another tab's search has put there since.
  const chosen: PlaceChoice[] = [...choices.keys()].map((step) => ({
    step,
    placeId: valueOf(step),
  }));
  const unsearched =
    !chat.allowance?.blocked &&
    [...choices.keys()].some((step) => {
      const text = drafts[step]?.text?.trim();
      return Boolean(text) && text !== drafts[step]?.searched;
    });

  const search = async (step: number) => {
    const request = drafts[step]?.text?.trim();
    if (!request || searchingStep !== null) return;
    setSearchingStep(step);
    update(step, { message: undefined, notes: undefined });
    const result = await chat.searchPlaces(proposal.id, step, request);
    setSearchingStep(null);
    update(
      step,
      result.ok
        ? {
            placeId: undefined,
            searchOpen: false,
            text: "",
            notes: result.notes,
          }
        : { searched: request, message: result.error },
    );
  };

  return {
    choices,
    drafts,
    stepCount: steps.length,
    valueOf,
    chosen,
    unsearched,
    searchingStep,
    searching: searchingStep !== null,
    update,
    search,
  };
}
