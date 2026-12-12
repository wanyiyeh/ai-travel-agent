"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { ArrowUp, X } from "../../../mockups/_kit/icons";
import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import { ConvergeMerged } from "../converge/merged";
import type { Day, Item } from "../../../mockups/_kit/data";
import type { CandidateSlots } from "./_shared";
import { ComposerField, useDismiss } from "../../../mockups/_kit/ui";
import type { Trip } from "../../../mockups/_kit/useTrip";
import {
  aiTarget,
  Away,
  batchOf,
  candidateList,
  emptyText,
  Facts,
  focusBack,
  itemTarget,
  neighbours,
  ON_TABLE_BTN,
  Photo,
  revealRow,
  RouteLine,
  RowMark,
  SidePanel,
  stayMenuTrigger,
  stayTarget,
  swap,
  SwapButton,
  TABLE_CHIP,
  targetName,
  TYPE,
  usePanelFocus,
  withStaySwap,
  type Shown,
  type SwapKind,
  type SwapTarget,
} from "./_shared";

// Variant: through the chat. 換一個 asks the AI panel, and the answer comes
// back as candidate cards inside the conversation. Picking one by hand,
// asking for another batch, narrowing (近一點、便宜一點) or typing a request
// all happen in the same thread, so manual choice and the AI are one place.
// Wide screens: the thread takes over the assistant column; phones: the
// assistant as a bottom sheet, the row scrolled up above it.

type Order = "default" | "near" | "cheap" | "rating";

const SORT: Record<Order, (list: Shown[]) => Shown[]> = {
  default: (list) => list,
  near: (list) => [...list].sort((a, b) => a.away - b.away),
  cheap: (list) => [...list].sort((a, b) => a.cost - b.cost),
  rating: (list) => [...list].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)),
};

/** What the user is shown asking, one per kind (the floating composer's own first suggestion). */
const FIRST_ASK: Record<SwapKind, string> = {
  stop: "換一個類似的景點",
  meal: "換一家餐廳",
  stay: "換一間住宿",
};

const FOLLOW_UPS: { ask: string; order: Order | "more" }[] = [
  { ask: "再給我幾個", order: "more" },
  { ask: "近一點的", order: "near" },
  { ask: "便宜一點的", order: "cheap" },
  { ask: "評分高一點的", order: "rating" },
];

const LEAD: Record<Order, string> = {
  default: "這幾個在附近，換過去不會打亂路線：",
  near: "照離原地點的距離排：",
  cheap: "照價格由低到高：",
  rating: "照評分由高到低：",
};

/** One exchange in the thread: what was asked, and which batch of which order answers it. */
type Turn = { id: number; ask: string; order: Order; batch: number };

function Thread({
  trip,
  target,
  onClose,
}: {
  trip: Trip;
  target: SwapTarget;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const picked = useRef<string>(undefined);
  usePanelFocus(panel, () => focusBack(target, picked.current));
  useDismiss(panel, onClose);
  const [turns, setTurns] = useState<Turn[]>([
    { id: 1, ask: FIRST_ASK[target.kind], order: "default", batch: 0 },
  ]);
  const around = neighbours(trip, target);
  const name = targetName(target);
  const { label } = aiTarget(target);

  // Each new answer scrolls into view, the way a chat does.
  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [turns.length]);

  const pick = (candidate: Shown) => {
    picked.current = swap(trip, target, candidate);
    onClose();
  };
  const follow = (ask: string, order: Order | "more") =>
    setTurns((list) => {
      const last = list[list.length - 1];
      const next =
        order === "more"
          ? { order: last.order, batch: last.batch + 1 }
          : { order, batch: 0 };
      return [...list, { id: last.id + 1, ask, ...next }];
    });
  // Anything typed goes to the real assistant; the thread closes so its answer is what shows.
  const send = (text: string) => {
    trip.send(text, label);
    onClose();
  };

  return (
    <SidePanel panel={panel} label={`AI 助理：換掉「${name}」`} tone="table">
      <div className="flex items-center justify-between gap-3 border-b border-(--table-3) px-6 py-4">
        <p className={cn(TYPE.body, "font-medium")}>AI 助理</p>
        <button
          type="button"
          aria-label="回到對話"
          title="回到對話（Esc）"
          onClick={onClose}
          className={cn(ON_TABLE_BTN, "-mr-2 size-8 max-sm:size-11")}
        >
          <X />
        </button>
      </div>

      <div
        ref={scroller}
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-6 py-5"
      >
        {turns.map((turn, index) => {
          const shown = batchOf(
            candidateList(trip, target, SORT[turn.order]),
            turn.batch,
          );
          return (
            <div key={turn.id} className="flex flex-col gap-5">
              {/* The user's side, as the assistant draws it. */}
              <div className="ml-8 self-end text-right">
                {index === 0 && (
                  <p className={cn(TYPE.meta, "mb-1.5 text-(--on-table-2)")}>
                    關於 {label}
                  </p>
                )}
                <p
                  className={cn(
                    TYPE.body,
                    "inline-block rounded-2xl rounded-br-md bg-(--paper) px-4 py-2.5 text-left text-(--ink)",
                  )}
                >
                  {turn.ask}
                </p>
              </div>
              <div className="flex flex-col gap-3">
                {shown.length === 0 ? (
                  <p className={cn(TYPE.body, "leading-relaxed")}>
                    {emptyText(target)}
                  </p>
                ) : (
                  <>
                    <p className={cn(TYPE.body, "leading-relaxed")}>
                      {turn.batch > 0 ? "再來幾個：" : LEAD[turn.order]}
                    </p>
                    {index === 0 && (
                      <RouteLine
                        trip={trip}
                        target={target}
                        className="-mt-1 text-(--on-table-2)"
                      />
                    )}
                    <ul aria-label="候選" className="flex flex-col gap-2">
                      {shown.map((candidate, at) => (
                        <li key={candidate.id}>
                          <button
                            type="button"
                            data-autofocus={
                              (index === 0 && at === 0) || undefined
                            }
                            onClick={() => pick(candidate)}
                            className="flex w-full gap-3 rounded-2xl bg-(--paper) p-3 text-left text-(--ink) ring-1 ring-transparent transition-shadow hover:ring-(--on-table-2) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--paper)"
                          >
                            <Photo className="size-14" />
                            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <span
                                className={cn(
                                  TYPE.body,
                                  "truncate font-medium",
                                )}
                              >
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
                  </>
                )}
              </div>
            </div>
          );
        })}
        <div className="flex flex-wrap gap-1.5">
          {FOLLOW_UPS.map((entry) => (
            <button
              key={entry.ask}
              type="button"
              onClick={() => follow(entry.ask, entry.order)}
              className={TABLE_CHIP}
            >
              {entry.ask}
            </button>
          ))}
        </div>
      </div>

      <div className="px-6 pb-6">
        <ComposerField
          placeholder={`想怎麼換「${name}」？`}
          onSubmit={send}
          className="flex items-end gap-2 rounded-2xl bg-(--table-3) p-3 focus-within:ring-2 focus-within:ring-(--on-table-2)"
          fieldClassName="text-sm placeholder:text-(--on-table-2)"
          buttonClassName="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-(--paper) text-(--ink) disabled:opacity-40 [&_svg]:size-4"
          button={<ArrowUp />}
        />
      </div>
    </SidePanel>
  );
}

/** The variant's state and slots; the two exports below differ only in the entry. */
function useChat() {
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
        <Thread key={target.key} trip={trip} target={target} onClose={close} />
      ) : null,
  };
  return { target, open, slots };
}

/** On the original tickets mock-up: the swap button sits in the row's hover actions. */
export function CandidatesChat() {
  const { target, open, slots } = useChat();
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
export function CandidatesChatMerged() {
  const { open, slots } = useChat();
  return (
    <ConvergeMerged
      extra={{
        onSwap: ({ item, day, trigger }) => open(item, day, trigger),
        ...slots,
      }}
    />
  );
}
