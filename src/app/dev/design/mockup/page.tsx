"use client";

import { useState, type ReactNode } from "react";

import { ChatComposer } from "@/components/conversation/ChatComposer";
import { ChatMessage } from "@/components/conversation/ChatMessage";
import { QuickReplies } from "@/components/conversation/QuickReplies";
import { DayCard, DayHeaderAction } from "@/components/itinerary/DayCard";
import { DayNav } from "@/components/itinerary/DayNav";
import { SpendingCard } from "@/components/itinerary/SpendingCard";
import { StopItem } from "@/components/itinerary/StopItem";
import { TimeOfDayDivider } from "@/components/itinerary/TimelineParts";
import { TransitLeg } from "@/components/itinerary/TransitLeg";
import { TrashDropZone } from "@/components/itinerary/TrashDropZone";
import { TripHeader } from "@/components/itinerary/TripHeader";
import { Button } from "@/components/ui/Button";

import { CHAT_CONTEXT, CHAT_QUICK_REPLIES } from "../_preview/chatFixtures";
import { TripActions } from "../_preview/docs/TripHeaderDoc";
import {
  DELETE_ICON,
  DetailsLink,
  EDIT_ICON,
  Icon,
  TRIP,
  TRIP_CURRENCY,
  TRIP_STOPS,
  TRIP_TRANSIT,
} from "../_preview/itineraryFixtures";

// Mock-up of the generated-itinerary page from travel-agent-ui.af: chat on the
// left, the itinerary in the middle, spending and the trash folder on the
// right. Built only from design-system components and sample data; nothing
// here calls an API, and /dev/design is a 404 in production.

type Stop = { id: string; name: string; description: string; durationMinutes: number; cost: number; rating: number };
type Slot = { id: string; timeOfDay: "morning" | "afternoon"; stop?: Stop; transit?: boolean };

const [LUXEMBOURG, SAINT_GERMAIN, PISA] = TRIP_STOPS;

function stop(id: string, data: (typeof TRIP_STOPS)[number]): Stop {
  return { id, ...data };
}

const INITIAL_SLOTS: Record<number, Slot[]> = {
  1: [
    { id: "1a", timeOfDay: "morning", stop: stop("1a", LUXEMBOURG) },
    { id: "1b", timeOfDay: "morning", stop: stop("1b", SAINT_GERMAIN) },
    { id: "1c", timeOfDay: "afternoon", stop: stop("1c", LUXEMBOURG) },
  ],
  2: [{ id: "2a", timeOfDay: "morning", stop: stop("2a", SAINT_GERMAIN) }],
  3: [{ id: "3a", timeOfDay: "afternoon", stop: stop("3a", LUXEMBOURG) }],
  4: [
    { id: "4a", timeOfDay: "morning", stop: stop("4a", LUXEMBOURG) },
    { id: "4b", timeOfDay: "morning", stop: stop("4b", SAINT_GERMAIN) },
    { id: "4c", timeOfDay: "afternoon", stop: stop("4c", LUXEMBOURG) },
    { id: "4t", timeOfDay: "afternoon", transit: true },
    { id: "4d", timeOfDay: "afternoon", stop: stop("4d", PISA) },
  ],
  5: [{ id: "5a", timeOfDay: "morning", stop: stop("5a", PISA) }],
};

type Message = { id: number; role: "user" | "assistant"; text: string; context?: string; replies?: boolean };

const INITIAL_MESSAGES: Message[] = [
  { id: 1, role: "user", text: "這天行程我不喜歡", context: CHAT_CONTEXT },
  { id: 2, role: "assistant", text: "沒問題，你想怎麼調整？", replies: true },
];

const MOCK_REPLY = "（mockup：這裡不會呼叫 AI）收到，我會照這個方向重新規劃。";

function ChatColumn() {
  const [messages, setMessages] = useState(INITIAL_MESSAGES);
  const [draft, setDraft] = useState("");

  const send = (text: string) => {
    setMessages((list) => [
      ...list.map((message) => ({ ...message, replies: false })),
      { id: list.length + 1, role: "user", text },
      { id: list.length + 2, role: "assistant", text: MOCK_REPLY },
    ]);
    setDraft("");
  };

  return (
    <aside
      className="flex flex-col border-border lg:sticky lg:top-12 lg:h-[calc(100dvh-3rem)] lg:self-start lg:border-r"
      aria-label="AI 助理"
    >
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-6 overflow-y-auto px-5 pt-6 pb-4">
        {messages.map((message) => (
          <ChatMessage key={message.id} role={message.role} context={message.context}>
            {message.role === "assistant" ? <p>{message.text}</p> : message.text}
            {message.replies && (
              <QuickReplies options={CHAT_QUICK_REPLIES} onSelect={(option) => send(option.label)} onOther={() => setDraft("")} />
            )}
          </ChatMessage>
        ))}
      </div>
      <div className="px-5 pb-5">
        <ChatComposer value={draft} onValueChange={setDraft} onSubmit={send} />
      </div>
    </aside>
  );
}

function DayActions({ onDelete }: { onDelete: () => void }) {
  return (
    <>
      <DayHeaderAction aria-label="編輯本日" title="編輯本日">
        <Icon d={EDIT_ICON} />
      </DayHeaderAction>
      <DayHeaderAction aria-label="刪除這一天" title="刪除這一天" onClick={onDelete}>
        <Icon d={DELETE_ICON} />
      </DayHeaderAction>
    </>
  );
}

function ItemActions({ onDelete }: { onDelete: () => void }) {
  return (
    <>
      <Button variant="soft" size="icon-sm" shape="round" aria-label="編輯">
        <Icon d={EDIT_ICON} />
      </Button>
      <Button variant="soft" size="icon-sm" shape="round" aria-label="刪除" onClick={onDelete}>
        <Icon d={DELETE_ICON} />
      </Button>
    </>
  );
}

export default function ItineraryMockupPage() {
  const [slots, setSlots] = useState(INITIAL_SLOTS);
  const [days, setDays] = useState(TRIP.days);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set([1]));
  const [activeDay, setActiveDay] = useState(1);
  const [spendingOpen, setSpendingOpen] = useState(false);
  const [dragging, setDragging] = useState<string>();
  const [overTrash, setOverTrash] = useState(false);
  const [floatingDraft, setFloatingDraft] = useState("");

  const removeSlot = (id: string) =>
    setSlots((all) => Object.fromEntries(Object.entries(all).map(([day, list]) => [day, list.filter((slot) => slot.id !== id)])));

  const toggleDay = (day: number) => {
    setActiveDay(day);
    setExpanded((set) => {
      const next = new Set(set);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  };

  const jumpTo = (day: number) => {
    setActiveDay(day);
    setExpanded((set) => new Set(set).add(day));
    document.getElementById(`mock-day-${day}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const dragProps = (id: string) => ({
    draggable: true,
    onDragStart: () => setDragging(id),
    onDragEnd: () => {
      setDragging(undefined);
      setOverTrash(false);
    },
  });

  const renderSlots = (list: Slot[]) => {
    const rows: ReactNode[] = [];
    let lastTime: Slot["timeOfDay"] | undefined;
    let stopNumber = 0;
    for (const slot of list) {
      if (slot.timeOfDay !== lastTime) {
        rows.push(<TimeOfDayDivider key={`divider-${slot.id}`} timeOfDay={slot.timeOfDay} />);
        lastTime = slot.timeOfDay;
      }
      rows.push(
        slot.transit ? (
          <TransitLeg
            key={slot.id}
            {...TRIP_TRANSIT}
            currency={TRIP_CURRENCY}
            details={<DetailsLink />}
            actions={<ItemActions onDelete={() => removeSlot(slot.id)} />}
          />
        ) : slot.stop ? (
          <StopItem
            key={slot.id}
            index={++stopNumber}
            name={slot.stop.name}
            description={slot.stop.description}
            durationMinutes={slot.stop.durationMinutes}
            cost={slot.stop.cost}
            currency={TRIP_CURRENCY}
            rating={slot.stop.rating}
            details={<DetailsLink />}
            actions={<ItemActions onDelete={() => removeSlot(slot.id)} />}
            handleProps={dragProps(slot.id)}
            state={dragging === slot.id ? "dragging" : "idle"}
          />
        ) : null,
      );
    }
    return rows;
  };

  const spendingDays = days.map((day) => ({ label: `第 ${day.day} 天`, cost: day.cost }));

  return (
    <div className="grid flex-1 lg:grid-cols-[22rem_1fr]">
      <ChatColumn />

      <main className="min-w-0 px-5 py-8 md:px-10">
        <div className="mx-auto grid max-w-6xl gap-8 xl:grid-cols-[1.5rem_minmax(0,1fr)_18rem]">
          <DayNav
            days={days.length}
            active={activeDay}
            onSelect={jumpTo}
            className="sticky top-1/3 hidden self-start pt-28 xl:flex"
          />

          <div className="min-w-0">
            <TripHeader title={TRIP.title} meta={TRIP.meta} className="mb-6" actions={<TripActions />} />
            <div className="border-t border-foreground/40">
              {days.map((day) => (
                  <DayCard
                    key={day.day}
                    id={`mock-day-${day.day}`}
                    day={day.day}
                    theme={day.theme}
                    kind={day.kind ?? "default"}
                    transitTo={day.transitTo}
                    cost={day.cost}
                    currency={TRIP_CURRENCY}
                    collapsed={!expanded.has(day.day)}
                    onToggleCollapsed={() => toggleDay(day.day)}
                    actions={<DayActions onDelete={() => setDays((list) => list.filter((item) => item.day !== day.day))} />}
                    className="scroll-mt-6"
                  >
                    {renderSlots(slots[day.day] ?? [])}
                  </DayCard>
              ))}
            </div>
          </div>

          <aside className="flex flex-col gap-6 xl:sticky xl:top-20 xl:self-start xl:pt-20" aria-label="行程摘要">
            <SpendingCard
              total={spendingDays.reduce((sum, day) => sum + day.cost, 0)}
              currency={TRIP_CURRENCY}
              days={spendingDays}
              expanded={spendingOpen}
              onToggleExpanded={() => setSpendingOpen((value) => !value)}
            />
            <ChatComposer
              placement="floating"
              value={floatingDraft}
              onValueChange={setFloatingDraft}
              onSubmit={() => setFloatingDraft("")}
            />
            <TrashDropZone
              active={overTrash}
              label={dragging ? "放開以刪除" : "把景點拖到這裡刪除"}
              onDragOver={(event) => {
                if (!dragging) return;
                event.preventDefault();
                setOverTrash(true);
              }}
              onDragLeave={() => setOverTrash(false)}
              onDrop={() => {
                if (dragging) removeSlot(dragging);
                setDragging(undefined);
                setOverTrash(false);
              }}
            />
          </aside>
        </div>
      </main>
    </div>
  );
}
