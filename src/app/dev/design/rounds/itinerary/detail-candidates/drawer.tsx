"use client";

import { useCallback, useRef, useState, type KeyboardEvent } from "react";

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
  PanelHeader,
  PAPER_CHIP,
  Photo,
  revealRow,
  RouteLine,
  RowMark,
  SidePanel,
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

// Variant: side drawer. The candidates take over the right-hand panel (where
// the AI already answers questions about the trip), so the ticket keeps its
// full width and the row being replaced stays visible, outlined, beside the
// list. Phones get the same list as a bottom sheet, with the row scrolled up
// above it. Esc, ✕ or a press outside closes; focus goes back to the button.

/** ↑ / ↓ between the candidates, like a menu. */
function moveFocus(event: KeyboardEvent<HTMLUListElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const buttons = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>("button"),
  );
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (index === -1) return;
  event.preventDefault();
  buttons[
    (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) %
      buttons.length
  ]?.focus();
}

function Drawer({
  trip,
  target,
  onClose,
}: {
  trip: Trip;
  target: SwapTarget;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const picked = useRef<string>(undefined);
  usePanelFocus(panel, () => focusBack(target, picked.current));
  useDismiss(panel, onClose);
  const batches = useBatches(trip, target);
  const around = neighbours(trip, target);
  const name = targetName(target);

  const pick = (candidate: Shown) => {
    picked.current = swap(trip, target, candidate);
    onClose();
  };
  const askAi = () => {
    onClose();
    trip.openEdit(aiTarget(target));
  };

  return (
    <SidePanel
      panel={panel}
      label={`「${name}」的候選${NOUN[target.kind]}`}
      tone="paper"
    >
      <div className="border-b border-(--paper-3) px-5 pt-5 pb-4">
        <PanelHeader title={`換掉「${name}」`} onClose={onClose} tone="paper">
          <RouteLine
            trip={trip}
            target={target}
            className="mt-1 text-(--ink-2)"
          />
        </PanelHeader>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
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
            aria-label={`附近的${NOUN[target.kind]}`}
            onKeyDown={moveFocus}
            className="flex flex-col gap-1"
          >
            {batches.shown.map((candidate, index) => (
              <li key={candidate.id}>
                <button
                  type="button"
                  data-autofocus={index === 0 || undefined}
                  onClick={() => pick(candidate)}
                  className="flex w-full gap-3 rounded-xl p-2 text-left transition-colors hover:bg-(--paper-2) focus-visible:outline-2 focus-visible:outline-(--rust)"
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
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-(--paper-3) px-5 py-4">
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
        <button type="button" onClick={askAi} className={PAPER_CHIP}>
          請 AI 幫我挑
        </button>
      </div>
    </SidePanel>
  );
}

/** The variant's state and slots; the two exports below differ only in the entry. */
function useDrawer() {
  const [target, setTarget] = useState<SwapTarget>();
  const close = useCallback(() => setTarget(undefined), []);

  const open = (item: Item, day: Day, button: HTMLElement | null) => {
    revealRow(button);
    setTarget(itemTarget(item, day, button));
  };
  const slots: CandidateSlots = {
    rowBelow: ({ item }) =>
      target && target.kind !== "stay" && target.item.id === item.id ? (
        <RowMark />
      ) : null,
    stayMenu: ({ lodging, days, items }) =>
      withStaySwap(items, () =>
        setTarget(stayTarget(lodging, days, stayMenuTrigger(lodging))),
      ),
    overlay: ({ trip }) =>
      target ? (
        <Drawer key={target.key} trip={trip} target={target} onClose={close} />
      ) : null,
  };
  return { target, open, slots };
}

/** On the original tickets mock-up: the swap button sits in the row's hover actions. */
export function CandidatesDrawer() {
  const { target, open, slots } = useDrawer();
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
export function CandidatesDrawerMerged() {
  const { open, slots } = useDrawer();
  return (
    <ConvergeMerged
      extra={{
        onSwap: ({ item, day, trigger }) => open(item, day, trigger),
        ...slots,
      }}
    />
  );
}
