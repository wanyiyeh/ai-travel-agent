"use client";

import { useCallback, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import { ConvergeMerged } from "../converge/merged";
import { FloatingComposer } from "../converge/TicketsMerged";
import { NorthStar } from "../../../mockups/_kit/icons";
import type { Day, Item } from "../../../mockups/_kit/data";
import type { CandidateSlots } from "./_shared";
import type { Trip } from "../../../mockups/_kit/useTrip";
import { Sheet, useCompact } from "../detail-mobile-actions/_shared";
import {
  aiTarget,
  Away,
  Facts,
  focusBack,
  itemTarget,
  neighbours,
  NOUN,
  PanelHeader,
  PAPER_CHIP,
  Photo,
  RouteLine,
  stayMenuTrigger,
  stayTarget,
  swap,
  SwapButton,
  targetName,
  TYPE,
  useBatches,
  useEscape,
  usePanelFocus,
  withStaySwap,
  type Shown,
  type SwapTarget,
} from "./_shared";

// Variant: inline. The row opens up in place into a strip of small cards, so
// the rows before and after stay in view while choosing: the route is judged
// on the ticket itself. A stay opens the same strip under its heading, on a
// sheet of paper (the heading sits on the table). Esc or ✕ folds it back;
// outside clicks don't, since it is part of the page rather than a layer.

function Strip({
  trip,
  target,
  onClose,
  askInline = false,
  sheet = false,
}: {
  trip: Trip;
  target: SwapTarget;
  onClose: () => void;
  /**
   * Converge-2, below lg: the same panel inside a bottom sheet, the
   * candidates stacked as a list (a sideways strip ran off a narrow screen).
   */
  sheet?: boolean;
  /**
   * Converge-2: the AI entry asks for a different kind of place and opens the
   * AI input right under the cards, keeping them open (instead of closing the
   * strip and opening the row's composer).
   */
  askInline?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const picked = useRef<string>(undefined);
  const askKey = `swap-${target.key}`;
  const asking = trip.editing?.key === askKey;
  usePanelFocus(panel, () => focusBack(target, picked.current));
  // Esc first closes the AI input when it is open (it handles that itself), then the strip.
  useEscape(() => {
    if (!asking) onClose();
  });
  const batches = useBatches(trip, target);
  const around = neighbours(trip, target);
  const name = targetName(target);
  const stay = target.kind === "stay";

  // Closing the strip takes its AI input with it, so no stale target is left open.
  const closeStrip = () => {
    if (asking) trip.closeEdit();
    onClose();
  };
  const pick = (candidate: Shown) => {
    picked.current = swap(trip, target, candidate);
    closeStrip();
  };
  const askAi = () => {
    if (askInline) {
      trip.openEdit({ key: askKey, label: name });
      return;
    }
    onClose();
    trip.openEdit(aiTarget(target));
  };

  return (
    <div
      ref={panel}
      role="region"
      aria-label={`「${name}」的候選${NOUN[target.kind]}`}
      // Rows: indented to the name column on wider screens, so the strip reads as belonging to its row.
      className={cn(
        sheet
          ? "px-3 pt-2 pb-2"
          : stay
            ? "rounded-2xl bg-(--paper) p-4 text-(--ink) sm:p-5"
            : "pt-1 pb-4 sm:pl-16",
      )}
    >
      <PanelHeader
        title={
          stay
            ? `換掉「${name}」：附近的住宿`
            : `換掉「${name}」：附近的${NOUN[target.kind]}`
        }
        onClose={closeStrip}
        tone="paper"
      >
        <RouteLine
          trip={trip}
          target={target}
          className="mt-0.5 text-(--ink-2)"
        />
      </PanelHeader>

      {batches.empty ? (
        <p
          className={cn(
            TYPE.body,
            "mt-3 rounded-xl border border-dashed border-(--paper-3) p-4 text-(--ink-2)",
          )}
        >
          {batches.emptyText}
        </p>
      ) : sheet ? (
        <ul aria-label="候選" className="-mx-2 mt-3 flex flex-col">
          {batches.shown.map((candidate, index) => (
            <li key={candidate.id}>
              <button
                type="button"
                data-autofocus={index === 0 || undefined}
                onClick={() => pick(candidate)}
                className="flex w-full items-start gap-3 rounded-xl p-2 text-left transition-colors hover:bg-(--paper-2) focus-visible:outline-2 focus-visible:outline-(--rust)"
              >
                <Photo className="size-16" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={cn(TYPE.body, "truncate font-medium")}>
                    <span className="sr-only">換成</span>
                    {candidate.name}
                  </span>
                  <Facts
                    candidate={candidate}
                    kind={target.kind}
                    className="text-(--ink-2)"
                  />
                  <Away
                    candidate={candidate}
                    around={around}
                    strong="text-(--ink)"
                    className="text-(--ink-2)"
                  />
                  <span className={cn(TYPE.meta, "text-(--ink-2)")}>
                    {candidate.why}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        // Its own horizontal scroll: the page never scrolls sideways.
        <ul
          aria-label="候選"
          className="-mx-1 mt-3 flex snap-x gap-2 overflow-x-auto px-1 pb-1"
        >
          {batches.shown.map((candidate, index) => (
            <li key={candidate.id} className="snap-start">
              <button
                type="button"
                data-autofocus={index === 0 || undefined}
                onClick={() => pick(candidate)}
                className="flex w-40 shrink-0 flex-col gap-1 rounded-xl p-2 text-left ring-1 ring-transparent transition-colors hover:ring-(--paper-3) focus-visible:outline-2 focus-visible:outline-(--rust) sm:w-44"
              >
                <Photo className="mb-1 h-20 w-full" />
                <span className={cn(TYPE.body, "truncate font-medium")}>
                  <span className="sr-only">換成</span>
                  {candidate.name}
                </span>
                <Facts
                  candidate={candidate}
                  kind={target.kind}
                  className="text-(--ink-2)"
                />
                <Away
                  candidate={candidate}
                  around={around}
                  strong="text-(--ink)"
                  className="text-(--ink-2)"
                />
                <span className={cn(TYPE.meta, "line-clamp-2 text-(--ink-2)")}>
                  {candidate.why}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-2 flex flex-wrap gap-2">
        {batches.empty ? (
          batches.canRestart && (
            <button
              type="button"
              data-autofocus
              onClick={batches.restart}
              className={PAPER_CHIP}
            >
              從頭再看
            </button>
          )
        ) : (
          <button type="button" onClick={batches.more} className={PAPER_CHIP}>
            換一批
          </button>
        )}
        {askInline ? (
          <button
            type="button"
            aria-expanded={asking}
            onClick={askAi}
            className={cn(PAPER_CHIP, "gap-1.5 [&_svg]:size-3.5")}
          >
            <NorthStar aria-hidden />
            沒有想要的？描述想找的地方
          </button>
        ) : (
          <button type="button" onClick={askAi} className={PAPER_CHIP}>
            請 AI 幫我挑
          </button>
        )}
      </div>
      {askInline && asking && (
        <div className="mt-3">
          <FloatingComposer trip={trip} kind="swap" inline />
        </div>
      )}
    </div>
  );
}

/** The variant's state and slots; the two exports below differ only in the entry. */
function useInline({ askInline = false }: { askInline?: boolean } = {}) {
  const [target, setTarget] = useState<SwapTarget>();
  const close = useCallback(() => setTarget(undefined), []);
  // Converge-2 below lg: the panel opens as a bottom sheet instead of inside the ticket.
  const compact = useCompact() && askInline;
  const render = (trip: Trip, swapTarget: SwapTarget) => {
    const strip = (
      <Strip
        key={swapTarget.key}
        trip={trip}
        target={swapTarget}
        onClose={close}
        askInline={askInline}
        sheet={compact}
      />
    );
    if (!compact) return strip;
    const asking = trip.editing?.key === `swap-${swapTarget.key}`;
    return (
      <Sheet
        label={`換掉「${targetName(swapTarget)}」`}
        // Esc or the backdrop: close the AI input first when it is open, then the sheet.
        onClose={() => (asking ? trip.closeEdit() : close())}
      >
        {strip}
      </Sheet>
    );
  };
  const toggle = (next: SwapTarget | undefined) =>
    setTarget((current) => (current?.key === next?.key ? undefined : next));

  const open = (item: Item, day: Day, button: HTMLElement | null) =>
    toggle(itemTarget(item, day, button));
  const slots: CandidateSlots = {
    rowBelow: ({ item, trip }) =>
      target && target.kind !== "stay" && target.item.id === item.id
        ? render(trip, target)
        : null,
    stayMenu: ({ lodging, days, items }) =>
      withStaySwap(items, () =>
        setTarget(stayTarget(lodging, days, stayMenuTrigger(lodging))),
      ),
    stayBelow: ({ lodging, trip }) =>
      target?.kind === "stay" && target.lodging === lodging
        ? render(trip, target)
        : null,
  };
  return { target, open, slots };
}

/** On the original tickets mock-up: the swap button sits in the row's hover actions. */
export function CandidatesInline() {
  const { target, open, slots } = useInline();
  return (
    <TicketsFrame
      slots={{
        rowActions: ({ item, day }) => (
          <SwapButton
            item={item}
            active={target?.key === `item-${item.id}`}
            onOpen={(button) => open(item, day, button)}
          />
        ),
        ...slots,
      }}
    />
  );
}

/** On the converged page: its own entry (the ⇄ icon beside the AI icon, 換一個 in the phone's ⋯ sheet). */
/** For the converged page itself (converge-2): the inline strip with the AI input opening inside it. */
export function useInlineCandidateSlots() {
  const { open, slots } = useInline({ askInline: true });
  return {
    onSwap: ({
      item,
      day,
      trigger,
    }: {
      item: Item;
      day: Day;
      trigger: HTMLElement | null;
    }) => open(item, day, trigger),
    ...slots,
  };
}

export function CandidatesInlineMerged() {
  const { open, slots } = useInline();
  return (
    <ConvergeMerged
      extra={{
        onSwap: ({ item, day, trigger }) => open(item, day, trigger),
        ...slots,
      }}
    />
  );
}
