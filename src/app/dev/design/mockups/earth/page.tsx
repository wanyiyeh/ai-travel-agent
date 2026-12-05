"use client";

import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
  pointerWithin,
  defaultDropAnimationSideEffects,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { ChatComposer } from "@/components/conversation/ChatComposer";
import { ChatMessage } from "@/components/conversation/ChatMessage";
import { QuickReplies } from "@/components/conversation/QuickReplies";
import { DayCard, DayHeaderAction } from "@/components/itinerary/DayCard";
import { DayNav } from "@/components/itinerary/DayNav";
import { SpendingCard } from "@/components/itinerary/SpendingCard";
import { TimeOfDayDivider } from "@/components/itinerary/TimelineParts";
import { TrashDropZone } from "@/components/itinerary/TrashDropZone";
import { TripHeader } from "@/components/itinerary/TripHeader";
import { SquarePen, Trash2 } from "@/components/ui/icons";

import { CHAT_CONTEXT, CHAT_QUICK_REPLIES } from "../../_preview/chatFixtures";
import { TripActions } from "../../_preview/docs/TripHeaderDoc";
import { TRIP, TRIP_CURRENCY } from "../../_preview/itineraryFixtures";
import { COLLAPSE_MS, INITIAL_SLOTS, slotLabel, SlotCard, SortableSlot, type Slot, type Slots } from "./slots";
import { UndoToast } from "./UndoToast";

// Mock-up of the generated-itinerary page from travel-agent-ui.af: chat on the
// left, the itinerary in the middle, spending and the trash folder on the
// right. Built only from design-system components and sample data; nothing
// here calls an API, and /dev/design is a 404 in production.
//
// Each column scrolls on its own. Items can be dragged within a day, to
// another day, or onto the trash folder; edit buttons open the floating
// composer next to the item, and what is sent there shows up in the chat.

type Day = (typeof TRIP.days)[number];
type Message = { id: number; role: "user" | "assistant"; text: string; context?: string; replies?: boolean };
/** What the floating composer is about: an item or a whole day. */
type EditTarget = { key: string; label: string };

const INITIAL_MESSAGES: Message[] = [
  { id: 1, role: "user", text: "這天行程我不喜歡", context: CHAT_CONTEXT },
  { id: 2, role: "assistant", text: "沒問題，你想怎麼調整？", replies: true },
];

const MOCK_REPLY = "（mockup：這裡不會呼叫 AI）收到，我會照這個方向重新規劃。";
const TRASH_ID = "trash";
const DAY_PREFIX = "day-";
/** How long the dragged card takes to settle into its new place, or shrink into the trash. */
const DROP_MS = 240;

/** Dropped anywhere but the folder: dnd-kit's default, the card settles into its row. */
const SETTLE_DROP_ANIMATION: DropAnimation = {
  duration: DROP_MS,
  sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: "0.3" } } }),
};

/** Dropped on the folder: the card shrinks and fades into it instead of flying back. */
const TRASH_DROP_ANIMATION: DropAnimation = {
  duration: DROP_MS,
  easing: "ease-in",
  keyframes: ({ transform }) => [
    { transform: CSS.Transform.toString(transform.initial), opacity: 1 },
    { transform: `${CSS.Transform.toString(transform.initial)} scale(0.2)`, opacity: 0 },
  ],
};

function dayOf(slots: Slots, id: string): number | undefined {
  if (id.startsWith(DAY_PREFIX)) return Number(id.slice(DAY_PREFIX.length));
  const entry = Object.entries(slots).find(([, list]) => list.some((slot) => slot.id === id));
  return entry ? Number(entry[0]) : undefined;
}

function findSlot(slots: Slots, id: string): Slot | undefined {
  return Object.values(slots)
    .flat()
    .find((slot) => slot.id === id);
}

function ChatColumn({ messages, onSend }: { messages: Message[]; onSend: (text: string) => void }) {
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  return (
    <aside className="flex min-h-0 flex-col border-border lg:border-r" aria-label="AI 助理">
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-5 pt-6 pb-4">
        {/* Pushes a short conversation to the bottom, next to the composer. */}
        <div className="flex-1" />
        {messages.map((message) => (
          <ChatMessage key={message.id} role={message.role} context={message.context}>
            {message.role === "assistant" ? <p>{message.text}</p> : message.text}
            {message.replies && (
              <QuickReplies
                options={CHAT_QUICK_REPLIES}
                onSelect={(option) => onSend(option.label)}
                onOther={() => setDraft("")}
              />
            )}
          </ChatMessage>
        ))}
        <div ref={end} />
      </div>
      <div className="px-5 pb-5">
        <ChatComposer
          value={draft}
          onValueChange={setDraft}
          onSubmit={(text) => {
            onSend(text);
            setDraft("");
          }}
        />
      </div>
    </aside>
  );
}

/**
 * The composer that opens beside an item when its edit button is pressed.
 * Esc or a click elsewhere closes it; sending hands the text to the chat.
 */
function FloatingComposer({
  target,
  onSend,
  onClose,
}: {
  target: EditTarget;
  onSend: (text: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textarea.current?.focus();
    const onPointerDown = (event: PointerEvent) => {
      // The edit button toggles the composer itself.
      if (!box.current?.contains(event.target as Node) && !(event.target as Element).closest("[data-edit-trigger]")) onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [onClose]);

  return (
    <div
      ref={box}
      role="dialog"
      aria-label={`請 AI 調整：${target.label}`}
      className="absolute top-full right-0 z-30 mt-2 w-full max-w-sm"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <ChatComposer
        placement="floating"
        textareaRef={textarea}
        placeholder={`想怎麼調整「${target.label}」？`}
        value={draft}
        onValueChange={setDraft}
        onSubmit={onSend}
      />
    </div>
  );
}

/** A day as a drop target, so items can land on a collapsed or empty day. */
function DroppableDay({ day, children }: { day: number; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: `${DAY_PREFIX}${day}` });
  return (
    <div ref={setNodeRef} className="relative">
      {children}
    </div>
  );
}

function DroppableTrash({ active, dragging }: { active: boolean; dragging: boolean }) {
  const { setNodeRef } = useDroppable({ id: TRASH_ID });
  return <TrashDropZone ref={setNodeRef} active={active} label={dragging ? "放開以刪除" : "把景點拖到這裡刪除"} />;
}

export default function ItineraryMockupPage() {
  const [slots, setSlots] = useState<Slots>(INITIAL_SLOTS);
  const [days, setDays] = useState<Day[]>(TRIP.days);
  const [messages, setMessages] = useState(INITIAL_MESSAGES);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set([1, 4]));
  const [activeDay, setActiveDay] = useState(1);
  const [spendingOpen, setSpendingOpen] = useState(false);
  const [dragging, setDragging] = useState<Slot>();
  const [overTrash, setOverTrash] = useState(false);
  const [editing, setEditing] = useState<EditTarget>();
  const [undo, setUndo] = useState<{ id: number; label: string; slots: Slots; days: Day[] }>();
  /**
   * The dragged item is over the chat or the summary (trash included). Only
   * onDragOver sets it: at the start of a drag nothing has been measured yet,
   * and treating that as "outside" would fold the placeholder for a moment.
   */
  const [outside, setOutside] = useState(false);
  const [leaving, setLeaving] = useState<Set<string>>(() => new Set());
  /** Rows brought back by 復原: they unfold when they reappear. */
  const [restored, setRestored] = useState<Set<string>>(() => new Set());
  const scroller = useRef<HTMLElement>(null);
  /** The slots as they were when the drag started, to undo moves into other days. */
  const dragOrigin = useRef<Slots>(undefined);

  // The trash counts only when the pointer is inside it; outside the
  // itinerary (the chat, the summary) nothing is under the item, so the rows
  // it pushed apart close up again; inside, the nearest row wins.
  const collisionDetection = useCallback<CollisionDetection>((args) => {
    const inTrash = pointerWithin(args).filter((hit) => hit.id === TRASH_ID);
    if (inTrash.length > 0) return inTrash;
    const area = scroller.current?.getBoundingClientRect();
    const pointer = args.pointerCoordinates;
    if (area && pointer) {
      const inside = pointer.x >= area.left && pointer.x <= area.right && pointer.y >= area.top && pointer.y <= area.bottom;
      if (!inside) return [];
    }
    return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => c.id !== TRASH_ID) });
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // The day in view: the last one whose heading has scrolled past the top third.
  useEffect(() => {
    const element = scroller.current;
    // The itinerary scrolls on its own at xl, together with the summary below it at lg.
    const scrollers = [element, element?.parentElement].filter((node): node is HTMLElement => !!node);
    if (!element) return;
    const onScroll = () => {
      const line = window.innerHeight / 3;
      let current = days[0]?.day ?? 1;
      for (const { day } of days) {
        const top = document.getElementById(`mock-day-${day}`)?.getBoundingClientRect().top;
        if (top !== undefined && top <= line) current = day;
      }
      setActiveDay(current);
    };
    for (const node of scrollers) node.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      for (const node of scrollers) node.removeEventListener("scroll", onScroll);
    };
  }, [days]);

  const send = (text: string, context?: string) => {
    setMessages((list) => [
      ...list.map((message) => ({ ...message, replies: false })),
      { id: list.length + 1, role: "user", text, context },
      { id: list.length + 2, role: "assistant", text: MOCK_REPLY },
    ]);
  };

  const remove = (label: string, next: { slots?: Slots; days?: Day[] }) => {
    setUndo((last) => ({ id: (last?.id ?? 0) + 1, label, slots, days }));
    if (next.slots) setSlots(next.slots);
    if (next.days) setDays(next.days);
  };

  // Fold the row first so the ones below slide up, then drop it from the data.
  const removeSlot = (id: string) => {
    const slot = findSlot(slots, id);
    if (!slot) return;
    setUndo((last) => ({ id: (last?.id ?? 0) + 1, label: slotLabel(slot), slots, days }));
    setLeaving((set) => new Set(set).add(id));
    setTimeout(() => {
      setSlots((all) => Object.fromEntries(Object.entries(all).map(([day, list]) => [day, list.filter((item) => item.id !== id)])));
      setLeaving((set) => {
        const next = new Set(set);
        next.delete(id);
        return next;
      });
    }, COLLAPSE_MS);
  };

  const toggleEdit = (target: EditTarget) => setEditing((current) => (current?.key === target.key ? undefined : target));
  const closeEdit = useCallback(() => setEditing(undefined), []);
  const dismissUndo = useCallback(() => setUndo(undefined), []);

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
    setExpanded((set) => new Set(set).add(day));
    document.getElementById(`mock-day-${day}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const onDragStart = ({ active }: DragStartEvent) => {
    setEditing(undefined);
    setDragging(findSlot(slots, String(active.id)));
    dragOrigin.current = slots;
  };

  // Moving into another day happens while dragging, so the gap opens there.
  const onDragOver = ({ active, over }: DragOverEvent) => {
    setOverTrash(over?.id === TRASH_ID);
    setOutside(!over || over.id === TRASH_ID);
    if (!over || over.id === TRASH_ID) {
      // Out of the itinerary: put back any move into another day, so no day keeps a gap for it.
      if (dragOrigin.current) setSlots(dragOrigin.current);
      return;
    }
    const from = dayOf(slots, String(active.id));
    const to = dayOf(slots, String(over.id));
    if (from === undefined || to === undefined || from === to) return;
    setExpanded((set) => (set.has(to) ? set : new Set(set).add(to)));
    setSlots((all) => {
      const moving = all[from].find((slot) => slot.id === active.id);
      if (!moving) return all;
      const target = all[to] ?? [];
      const overIndex = target.findIndex((slot) => slot.id === over.id);
      const index = overIndex === -1 ? target.length : overIndex;
      const timeOfDay = target[overIndex]?.timeOfDay ?? target.at(-1)?.timeOfDay ?? moving.timeOfDay;
      return {
        ...all,
        [from]: all[from].filter((slot) => slot.id !== active.id),
        [to]: [...target.slice(0, index), { ...moving, timeOfDay }, ...target.slice(index)],
      };
    });
  };

  const endDrag = () => {
    setDragging(undefined);
    setOverTrash(false);
    setOutside(false);
    dragOrigin.current = undefined;
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    // DragOverlay picks its drop animation when it starts, after this handler:
    // keep overTrash set until the card has shrunk into the folder, or it
    // would get the default fly-back-to-the-row animation.
    const inTrash = over?.id === TRASH_ID;
    endDrag();
    if (inTrash) {
      setOverTrash(true);
      setTimeout(() => setOverTrash(false), DROP_MS);
    }
    if (!over) return;
    const id = String(active.id);
    if (over.id === TRASH_ID) {
      // The row is already folded; the card shrinks into the folder meanwhile.
      removeSlot(id);
      return;
    }
    const day = dayOf(slots, id);
    if (day === undefined || dayOf(slots, String(over.id)) !== day) return;
    setSlots((all) => {
      const list = all[day];
      const from = list.findIndex((slot) => slot.id === id);
      const to = list.findIndex((slot) => slot.id === over.id);
      if (from === -1 || to === -1 || from === to) return all;
      const moved = arrayMove(list, from, to);
      // Take the part of the day of the item it landed next to.
      moved[to] = { ...moved[to], timeOfDay: list[to].timeOfDay };
      return { ...all, [day]: moved };
    });
  };

  const announcements: Announcements = {
    onDragStart: ({ active }) => `拿起「${slotLabel(findSlot(slots, String(active.id)))}」。`,
    onDragOver: ({ over }) =>
      over?.id === TRASH_ID ? "在垃圾桶上方，放開會刪除。" : over ? `移到第 ${dayOf(slots, String(over.id))} 天。` : undefined,
    onDragEnd: ({ over }) => (over?.id === TRASH_ID ? "已刪除。" : "已放下。"),
    onDragCancel: () => "已取消拖拉。",
  };

  const renderSlots = (day: Day, list: Slot[]) => {
    const rows: ReactNode[] = [];
    let lastTime: Slot["timeOfDay"] | undefined;
    for (const slot of list) {
      if (slot.timeOfDay !== lastTime) {
        rows.push(<TimeOfDayDivider key={`divider-${slot.id}`} timeOfDay={slot.timeOfDay} />);
        lastTime = slot.timeOfDay;
      }
      const label = slotLabel(slot);
      const key = `slot-${slot.id}`;
      rows.push(
        <SortableSlot
          key={slot.id}
          slot={slot}
          index={list.filter((item) => item.stop).indexOf(slot) + 1}
          onEdit={() => toggleEdit({ key, label: `第 ${day.day} 天・${label}` })}
          onDelete={() => removeSlot(slot.id)}
          collapsed={leaving.has(slot.id) || (dragging?.id === slot.id && outside)}
          animateEnter={restored.has(slot.id)}
          composer={
            editing?.key === key && (
              <FloatingComposer
                target={editing}
                onClose={closeEdit}
                onSend={(text) => {
                  send(text, `已將對「${editing.label}」的調整建議傳送給 AI 助理。`);
                  closeEdit();
                }}
              />
            )
          }
        />,
      );
    }
    return rows;
  };

  const spendingDays = days.map((day) => ({ label: `第 ${day.day} 天`, cost: day.cost }));

  return (
    // Phones: one scrolling page. lg: chat | itinerary with the summary under
    // it. xl: chat | itinerary | summary. Every column scrolls on its own.
    <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[22rem_minmax(0,1fr)] lg:overflow-hidden">
      <ChatColumn messages={messages} onSend={(text) => send(text)} />

      <DndContext
        // A fixed id keeps dnd-kit's aria-describedby the same on the server and the client.
        id="itinerary-mockup"
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          if (dragOrigin.current) setSlots(dragOrigin.current);
          endDrag();
        }}
        accessibility={{
          announcements,
          screenReaderInstructions: { draggable: "按空白鍵拿起，方向鍵移動，再按空白鍵放下；Esc 取消。" },
        }}
      >
        <div className="min-h-0 min-w-0 lg:overflow-y-auto lg:overscroll-contain xl:grid xl:grid-cols-[minmax(0,1fr)_20rem] xl:overflow-hidden">
          <main ref={scroller} className="min-w-0 px-5 py-8 md:px-10 xl:overflow-y-auto xl:overscroll-contain">
            {/* The header sits over the itinerary column, so the dots start level with the line under it. */}
            <div className="mx-auto grid max-w-4xl gap-x-8 xl:grid-cols-[1.5rem_minmax(0,1fr)]">
              <TripHeader title={TRIP.title} meta={TRIP.meta} className="mb-6 xl:col-start-2" actions={<TripActions />} />
              <DayNav
                days={days.length}
                themes={days.map((day) => day.theme)}
                active={activeDay}
                onSelect={jumpTo}
                className="sticky top-0 hidden self-start xl:flex"
              />

              <div className="min-w-0">
                <div className="border-t border-foreground/40">
                  {days.map((day) => {
                    const list = slots[day.day] ?? [];
                    const key = `day-${day.day}`;
                    const label = `第 ${day.day} 天：${day.theme}`;
                    return (
                      <DroppableDay key={day.day} day={day.day}>
                        <DayCard
                          id={`mock-day-${day.day}`}
                          day={day.day}
                          theme={day.theme}
                          kind={day.kind ?? "default"}
                          transitTo={day.transitTo}
                          cost={day.cost}
                          currency={TRIP_CURRENCY}
                          collapsed={!expanded.has(day.day)}
                          onToggleCollapsed={() => toggleDay(day.day)}
                          notice={list.length === 0 ? "這天還沒有行程，把景點拖到這裡。" : undefined}
                          actions={
                            <>
                              <DayHeaderAction
                                aria-label="編輯本日"
                                title="編輯本日"
                                aria-expanded={editing?.key === key}
                                data-edit-trigger
                                onClick={() => toggleEdit({ key, label })}
                              >
                                <SquarePen />
                              </DayHeaderAction>
                              <DayHeaderAction
                                aria-label="刪除這一天"
                                title="刪除這一天"
                                onClick={() => remove(label, { days: days.filter((item) => item.day !== day.day) })}
                              >
                                <Trash2 />
                              </DayHeaderAction>
                            </>
                          }
                          className="scroll-mt-6"
                        >
                          <SortableContext items={list.map((slot) => slot.id)} strategy={verticalListSortingStrategy}>
                            {renderSlots(day, list)}
                          </SortableContext>
                        </DayCard>
                        {editing?.key === key && (
                          <div className="absolute top-14 right-0 left-0">
                            <FloatingComposer
                              target={editing}
                              onClose={closeEdit}
                              onSend={(text) => {
                                send(text, `已將對「${label}」行程的調整建議傳送給 AI 助理。`);
                                closeEdit();
                              }}
                            />
                          </div>
                        )}
                      </DroppableDay>
                    );
                  })}
                </div>
              </div>
            </div>
          </main>

          <aside
            className="flex flex-col justify-between gap-6 px-5 py-8 xl:overflow-y-auto xl:overscroll-contain"
            aria-label="行程摘要"
          >
            <SpendingCard
              total={spendingDays.reduce((sum, day) => sum + day.cost, 0)}
              currency={TRIP_CURRENCY}
              days={spendingDays}
              expanded={spendingOpen}
              onToggleExpanded={() => setSpendingOpen((value) => !value)}
            />
            <DroppableTrash active={overTrash} dragging={dragging !== undefined} />
          </aside>
        </div>

        <DragOverlay dropAnimation={overTrash ? TRASH_DROP_ANIMATION : SETTLE_DROP_ANIMATION}>
          {dragging && <SlotCard slot={dragging} index={1} lifted />}
        </DragOverlay>
      </DndContext>

      {undo && (
        <UndoToast
          key={undo.id}
          message={`已刪除「${undo.label}」`}
          onUndo={() => {
            const current = new Set(Object.values(slots).flat().map((slot) => slot.id));
            setRestored(new Set(Object.values(undo.slots).flat().filter((slot) => !current.has(slot.id)).map((slot) => slot.id)));
            setSlots(undo.slots);
            setDays(undo.days);
            setUndo(undefined);
          }}
          onDismiss={dismissUndo}
        />
      )}
    </div>
  );
}
