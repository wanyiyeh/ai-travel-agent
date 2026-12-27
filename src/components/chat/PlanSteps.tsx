"use client";

import {
  PlaceFacts,
  PlaceOptions,
} from "@/components/conversation/PlaceOptions";
import { Button } from "@/components/ui/button";
import type { PlanPlaces } from "@/hooks/usePlanPlaces";
import { PICKER_REQUEST_MAX_LENGTH } from "@/lib/inputLimits";

/**
 * A pending change plan whose steps have places to choose from (PLAN-018).
 * One such step lists them at once; with several, each shows its chosen
 * place until 「換一個」 opens the list.
 */
export function PlanSteps({
  rows,
  firstStep,
  places,
  disabled,
  blocked,
}: {
  rows: { before: string; after: string }[];
  /** The row of the plan's step 0. */
  firstStep: number;
  places: PlanPlaces;
  disabled: boolean;
  /** Why no new search is allowed today. */
  blocked?: string;
}) {
  const collapsible = places.choices.size > 1;
  return (
    <ol className="mt-1.5 space-y-3">
      {rows.map((row, i) => {
        const step = i - firstStep;
        const choice = places.choices.get(step);
        const draft = places.drafts[step] ?? {};
        const value = choice && places.valueOf(step);
        const chosen = choice?.options.find((o) => o.placeId === value);
        const open = !collapsible || Boolean(draft.expanded);
        const after = choice ? choice.verb : row.after;
        const toggle = choice && collapsible && (
          <Button
            variant="outline"
            size="sm"
            aria-expanded={open}
            aria-label={`${open ? "收起" : "換一個"}：${row.before}`}
            disabled={disabled || places.searchingStep === step}
            // Closing drops an unsent request, which would block the confirm unseen.
            onClick={() =>
              places.update(
                step,
                open
                  ? {
                      expanded: false,
                      searchOpen: false,
                      text: "",
                      message: undefined,
                    }
                  : { expanded: true },
              )
            }
            className="h-11 sm:h-8"
          >
            {open ? "收起" : "換一個"}
          </Button>
        );
        return (
          <li key={i} className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="flex min-w-0 gap-1.5 text-xs">
                {rows.length > 1 && (
                  <span className="text-muted-foreground tabular-nums">
                    {i + 1}.
                  </span>
                )}
                <span className="min-w-0 text-foreground">
                  {row.before}
                  {after && (
                    <span className="text-muted-foreground"> → {after}</span>
                  )}
                </span>
              </p>
              {open && toggle}
            </div>
            {chosen && !open && (
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-foreground">
                    {chosen.name}
                  </span>
                  <PlaceFacts facts={chosen.facts} />
                </span>
                {toggle}
              </div>
            )}
            {choice && value && open && (
              <PlaceOptions
                label={`${row.before} → ${choice.verb}`}
                options={choice.options.map((o) => ({
                  id: o.placeId,
                  name: o.name,
                  facts: o.facts,
                }))}
                value={value}
                onValueChange={(placeId) => places.update(step, { placeId })}
                disabled={disabled}
                search={{
                  open: Boolean(draft.searchOpen),
                  onOpen: () => places.update(step, { searchOpen: true }),
                  text: draft.text ?? "",
                  onTextChange: (text) =>
                    places.update(step, { text, message: undefined }),
                  onSearch: () => void places.search(step),
                  searching: places.searchingStep === step,
                  disabled:
                    disabled ||
                    Boolean(blocked) ||
                    (places.searching && places.searchingStep !== step),
                  message: blocked
                    ? `${blocked}還是可以選上面的地點再確認。`
                    : draft.message,
                  maxLength: PICKER_REQUEST_MAX_LENGTH,
                  placeholder:
                    choice.kind === "meal" ? "例：壽司" : "例：美術館",
                }}
              />
            )}
            {draft.notes?.map((note) => (
              <p key={note} className="text-xs text-muted-foreground">
                {note}
              </p>
            ))}
          </li>
        );
      })}
    </ol>
  );
}
