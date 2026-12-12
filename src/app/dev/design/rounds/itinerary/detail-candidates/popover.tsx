"use client";

import {
  useCallback,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import { cn } from "@/lib/utils";

import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import { ConvergeMerged } from "../converge/merged";
import type { Day, Item } from "../../../mockups/_kit/data";
import type { CandidateSlots } from "./_shared";
import { useDismiss } from "../../../mockups/_kit/ui";
import type { Trip } from "../../../mockups/_kit/useTrip";
import {
  aiTarget,
  Away,
  Facts,
  focusBack,
  itemTarget,
  neighbours,
  NOUN,
  PAPER_CARD,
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
  usePanelFocus,
  withStaySwap,
  type Shown,
  type SwapTarget,
} from "./_shared";

// Variant: popover. A compact list anchored to the row, on the same paper card
// as the stay info card and in the floating composer's spot (under the row,
// right-aligned), so it reads as "about this row" without moving anything.
// The list is a listbox: ↑ / ↓ move, Enter picks, R shows another batch,
// Esc or a press outside closes and focus goes back to the button.

function Popover({
  trip,
  target,
  onClose,
  className,
}: {
  trip: Trip;
  target: SwapTarget;
  onClose: () => void;
  className?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const picked = useRef<string>(undefined);
  usePanelFocus(panel, () => focusBack(target, picked.current));
  useDismiss(panel, onClose);
  const batches = useBatches(trip, target);
  const around = neighbours(trip, target);
  const name = targetName(target);
  const [active, setActive] = useState(0);
  const id = useId();
  const current = Math.min(active, Math.max(0, batches.shown.length - 1));

  const pick = (candidate: Shown) => {
    picked.current = swap(trip, target, candidate);
    onClose();
  };
  const more = () => {
    batches.more();
    setActive(0);
  };
  const askAi = () => {
    onClose();
    trip.openEdit(aiTarget(target));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const count = batches.shown.length;
    const step: Record<string, () => number> = {
      ArrowDown: () => (current + 1) % count,
      ArrowUp: () => (current - 1 + count) % count,
      Home: () => 0,
      End: () => count - 1,
    };
    if (step[event.key]) {
      event.preventDefault();
      setActive(step[event.key]());
    } else if (event.key === "Enter") {
      event.preventDefault();
      const candidate = batches.shown[current];
      if (candidate) pick(candidate);
    } else if (event.key === "r" || event.key === "R") {
      event.preventDefault();
      more();
    }
  };

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label={`「${name}」的候選${NOUN[target.kind]}`}
      className={cn(
        PAPER_CARD,
        "absolute z-30 w-[min(24rem,calc(100vw-3rem))] p-2",
        className,
      )}
    >
      <div className="px-3 pt-2 pb-1">
        <p className={cn(TYPE.body, "font-medium")}>換掉「{name}」</p>
        <RouteLine
          trip={trip}
          target={target}
          className="mt-0.5 text-(--ink-2)"
        />
      </div>

      {batches.empty ? (
        <p
          className={cn(
            TYPE.body,
            "m-2 rounded-xl border border-dashed border-(--paper-3) p-4 text-(--ink-2)",
          )}
        >
          {batches.emptyText}
        </p>
      ) : (
        <ul
          role="listbox"
          tabIndex={0}
          data-autofocus
          aria-label={`附近的${NOUN[target.kind]}（↑ ↓ 選擇，Enter 換成，R 換一批）`}
          aria-activedescendant={`${id}-${current}`}
          onKeyDown={onKeyDown}
          className="mt-1 flex flex-col rounded-xl outline-none focus-visible:outline-2 focus-visible:outline-(--rust)"
        >
          {batches.shown.map((candidate, index) => (
            <li
              key={candidate.id}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === current}
              onPointerMove={() => setActive(index)}
              onClick={() => pick(candidate)}
              // The menu's row style: highlight follows the pointer and the arrow keys alike.
              className={cn(
                "flex cursor-default items-start gap-3 rounded-lg px-3 py-2",
                index === current && "bg-(--paper-2)",
              )}
            >
              <Photo
                className={cn(
                  "mt-0.5 size-12",
                  index === current && "bg-(--paper-3)",
                )}
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={cn(TYPE.body, "truncate font-medium")}>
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
            </li>
          ))}
        </ul>
      )}

      <div className="mx-1 mt-1 flex flex-wrap gap-2 border-t border-(--paper-3) px-2 pt-2 pb-1">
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
          <button type="button" onClick={more} className={PAPER_CHIP}>
            換一批
          </button>
        )}
        <button type="button" onClick={askAi} className={PAPER_CHIP}>
          請 AI 幫我挑
        </button>
      </div>
    </div>
  );
}

/** The variant's state and slots; the two exports below differ only in the entry. */
function usePopover() {
  const [target, setTarget] = useState<SwapTarget>();
  const close = useCallback(() => setTarget(undefined), []);

  const open = (item: Item, day: Day, button: HTMLElement | null) =>
    setTarget(itemTarget(item, day, button));
  const slots: CandidateSlots = {
    // The row's li is the anchor, as for the floating composer.
    rowBelow: ({ item, trip }) =>
      target && target.kind !== "stay" && target.item.id === item.id ? (
        <Popover
          key={target.key}
          trip={trip}
          target={target}
          onClose={close}
          className="top-full right-0 mt-1"
        />
      ) : null,
    stayMenu: ({ lodging, days, items }) =>
      withStaySwap(items, () =>
        setTarget(stayTarget(lodging, days, stayMenuTrigger(lodging))),
      ),
    // A zero-height anchor under the heading; -mt-4 takes back the group's gap so nothing moves.
    stayBelow: ({ lodging, trip }) =>
      target?.kind === "stay" && target.lodging === lodging ? (
        <div className="relative -mt-4 h-0">
          <Popover
            key={target.key}
            trip={trip}
            target={target}
            onClose={close}
            className="top-1 left-0"
          />
        </div>
      ) : null,
  };
  return { target, open, slots };
}

/** On the original tickets mock-up: the swap button sits in the row's hover actions. */
export function CandidatesPopover() {
  const { target, open, slots } = usePopover();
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
export function CandidatesPopoverMerged() {
  const { open, slots } = usePopover();
  return (
    <ConvergeMerged
      extra={{
        onSwap: ({ item, day, trigger }) => open(item, day, trigger),
        ...slots,
      }}
    />
  );
}
