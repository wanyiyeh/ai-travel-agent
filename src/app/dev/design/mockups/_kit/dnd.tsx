"use client";

import {
  closestCenter,
  defaultDropAnimationSideEffects,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  PointerSensor,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

import { itemLabel, type Item } from "./data";
import { FOLD_MS, type Items, type Trip } from "./useTrip";

// Drag and drop shared by the mock-ups, wrapping dnd-kit: sort within a
// day, move to another day (over its items, or over anything registered
// with useDayDrop), drop on the trash. Behaviour carried over from the
// earth mock-up: outside the itinerary nothing is under the item, so no
// day keeps a gap for it and its own row folds; dropping on the trash
// shrinks the card into it instead of flying back.

export const TRASH_ID = "trash";
const DAY_PREFIX = "day-";
const DROP_MS = 240;

const SETTLE: DropAnimation = {
  duration: DROP_MS,
  sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: "0.3" } } }),
};

const INTO_TRASH: DropAnimation = {
  duration: DROP_MS,
  easing: "ease-in",
  keyframes: ({ transform }) => [
    { transform: CSS.Transform.toString(transform.initial), opacity: 1 },
    { transform: `${CSS.Transform.toString(transform.initial)} scale(0.2)`, opacity: 0 },
  ],
};

interface DragState {
  dragging?: Item;
  overTrash: boolean;
  outside: boolean;
  trip: Trip;
}

const DragContext = createContext<DragState | null>(null);

export function useDragState() {
  const state = useContext(DragContext);
  if (!state) throw new Error("useDragState needs <TripDnd>");
  return state;
}

function dayOf(items: Items, id: string): number | undefined {
  // "day-3", and the extra targets "day-3-target" (rail, tabs).
  if (id.startsWith(DAY_PREFIX)) return Number.parseInt(id.slice(DAY_PREFIX.length), 10);
  const entry = Object.entries(items).find(([, list]) => list.some((item) => item.id === id));
  return entry ? Number(entry[0]) : undefined;
}

export function TripDnd({
  trip,
  area,
  renderOverlay,
  children,
}: {
  trip: Trip;
  /** The itinerary's box: pointer outside it (and off the trash) means "nowhere". */
  area: RefObject<HTMLElement | null>;
  renderOverlay: (item: Item) => ReactNode;
  children: ReactNode;
}) {
  const [dragging, setDragging] = useState<Item>();
  const [overTrash, setOverTrash] = useState(false);
  const [outside, setOutside] = useState(false);
  const origin = useRef<Items>(undefined);
  const { items, setItems, removeItem, findItem, closeEdit } = trip;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const collision = useCallback<CollisionDetection>(
    (args) => {
      const within = pointerWithin(args);
      const trash = within.filter((hit) => hit.id === TRASH_ID);
      if (trash.length > 0) return trash;
      // Day targets outside the list (a tab, a rail entry) win when the pointer is on them.
      const dayTarget = within.filter((hit) => String(hit.id).startsWith(DAY_PREFIX) && hit.data?.droppableContainer?.data?.current?.target);
      if (dayTarget.length > 0) return dayTarget;
      const box = area.current?.getBoundingClientRect();
      const pointer = args.pointerCoordinates;
      if (box && pointer && (pointer.x < box.left || pointer.x > box.right || pointer.y < box.top || pointer.y > box.bottom)) return [];
      // Measure from the pointer, not the overlay's center, so the row lands where the pointer is.
      const collisionRect = pointer ? { top: pointer.y, bottom: pointer.y, left: pointer.x, right: pointer.x, width: 0, height: 0 } : args.collisionRect;
      // Day targets only count while the pointer is on them (above).
      const lists = args.droppableContainers.filter((c) => c.id !== TRASH_ID && !c.data.current?.target);
      const hits = closestCenter({ ...args, collisionRect, droppableContainers: lists });
      // A day's whole list has its center in the middle of its rows, so it used to beat
      // them there: the sortable then saw no row under the item and kept it where it
      // entered the day (the top). Narrow a list hit down to that day's rows.
      const first = hits[0] ? String(hits[0].id) : undefined;
      if (first?.startsWith(DAY_PREFIX)) {
        const day = dayOf(items, first);
        const ids = new Set((day === undefined ? [] : (items[day] ?? [])).map((item) => item.id));
        const rows = lists.filter((c) => ids.has(String(c.id)));
        if (rows.length > 0) return closestCenter({ ...args, collisionRect, droppableContainers: rows });
      }
      return hits;
    },
    [area, items],
  );

  const end = () => {
    setDragging(undefined);
    setOutside(false);
    origin.current = undefined;
  };

  const onDragStart = ({ active }: DragStartEvent) => {
    closeEdit();
    setDragging(findItem(String(active.id)));
    origin.current = items;
  };

  const onDragOver = ({ active, over }: DragOverEvent) => {
    setOverTrash(over?.id === TRASH_ID);
    const away = !over || over.id === TRASH_ID;
    setOutside(away);
    if (away) {
      if (origin.current) setItems(origin.current);
      return;
    }
    const from = dayOf(items, String(active.id));
    const to = dayOf(items, String(over.id));
    if (from === undefined || to === undefined || from === to) return;
    setItems((all) => {
      const moving = all[from]?.find((item) => item.id === active.id);
      if (!moving) return all;
      const target = all[to] ?? [];
      const overIndex = target.findIndex((item) => item.id === over.id);
      // Take the slot of the row under the pointer, as sorting within a day does, so the
      // next collision lands on the item itself instead of flipping it past that row.
      const index = overIndex === -1 ? target.length : overIndex;
      return {
        ...all,
        [from]: all[from].filter((item) => item.id !== active.id),
        [to]: [...target.slice(0, index), moving, ...target.slice(index)],
      };
    });
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const id = String(active.id);
    const inTrash = over?.id === TRASH_ID;
    end();
    // The overlay picks its drop animation after this handler: keep overTrash
    // until the card has shrunk into the trash.
    if (inTrash) {
      setOverTrash(true);
      setTimeout(() => setOverTrash(false), DROP_MS);
      removeItem(id);
      return;
    }
    setOverTrash(false);
    if (!over) return;
    const day = dayOf(items, id);
    if (day === undefined || dayOf(items, String(over.id)) !== day) return;
    setItems((all) => {
      const list = all[day];
      const fromIndex = list.findIndex((item) => item.id === id);
      const toIndex = list.findIndex((item) => item.id === over.id);
      if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return all;
      return { ...all, [day]: arrayMove(list, fromIndex, toIndex) };
    });
  };

  const onDragCancel = () => {
    if (origin.current) setItems(origin.current);
    setOverTrash(false);
    end();
  };

  const label = (id: string) => itemLabel(findItem(id));

  return (
    <DragContext.Provider value={{ dragging, overTrash, outside, trip }}>
      <DndContext
        id={useId()}
        sensors={sensors}
        collisionDetection={collision}
        // Rows move between days and tickets open and fold mid-drag: keep every target's box current.
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
        accessibility={{
          screenReaderInstructions: { draggable: "按空白鍵拿起，方向鍵移動，再按空白鍵放下；Esc 取消。" },
          announcements: {
            onDragStart: ({ active }) => `拿起「${label(String(active.id))}」。`,
            onDragOver: ({ over }) =>
              over?.id === TRASH_ID ? "在刪除區上方，放開會刪除。" : over ? `移到第 ${dayOf(items, String(over.id))} 天。` : undefined,
            onDragEnd: ({ over }) => (over?.id === TRASH_ID ? "已刪除。" : "已放下。"),
            onDragCancel: () => "已取消拖拉。",
          },
        }}
      >
        {children}
        <DragOverlay dropAnimation={overTrash ? INTO_TRASH : SETTLE}>{dragging && renderOverlay(dragging)}</DragOverlay>
      </DndContext>
    </DragContext.Provider>
  );
}

/** The sortable list of one day, rendered as an <ol> (or `as`) holding that day's rows. */
export function DayList({
  day,
  items,
  children,
  className,
  as: Tag = "ol",
  droppable = true,
}: {
  day: number;
  items: Item[];
  children: ReactNode;
  className?: string;
  as?: "ol" | "ul" | "div";
  /** Off for a second list of the same day (a travel day split in two): only one may register the day. */
  droppable?: boolean;
}) {
  const { setNodeRef } = useDroppable({ id: `${DAY_PREFIX}${day}${droppable ? "" : "-part"}`, disabled: !droppable });
  return (
    <SortableContext id={`list-${day}-${droppable ? "main" : "part"}`} items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
      <Tag ref={setNodeRef as (node: HTMLElement | null) => void} className={className}>
        {children}
      </Tag>
    </SortableContext>
  );
}

/** A day target outside its list (a tab, a rail row): hovering it moves the item to the end of that day. */
export function useDayDrop(day: number) {
  const { setNodeRef, isOver } = useDroppable({ id: `${DAY_PREFIX}${day}-target`, data: { target: true, day } });
  return { setNodeRef, isOver };
}

/**
 * One draggable row. Returns the ref and style for the row, props for its
 * grip, and refs for the fold: the row folds (height and the gap above it,
 * `gap` px) while it is being deleted or dragged outside the itinerary.
 */
export function useTripItem(item: Item, { gap = 12, disabled = false }: { gap?: number; disabled?: boolean } = {}) {
  const { trip, dragging, outside } = useDragState();
  const sortable = useSortable({ id: item.id, disabled: disabled || item.kind === "transit" });
  const collapsed = trip.leaving.has(item.id) || (dragging?.id === item.id && outside);
  const enter = trip.restored.has(item.id);

  const row = useRef<HTMLElement | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const folds = useRef<Animation[]>([]);
  const first = useRef(true);

  useLayoutEffect(() => {
    const isFirst = first.current;
    first.current = false;
    if (isFirst && !collapsed && !enter) return;
    if (!row.current || !box.current) return;
    for (const animation of folds.current) animation.cancel();
    const open = { height: `${box.current.scrollHeight}px`, opacity: 1 };
    const shut = { height: "0px", opacity: 0 };
    const options: KeyframeAnimationOptions = {
      duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : FOLD_MS,
      easing: "ease-out",
      fill: "forwards",
    };
    const margins = [{ marginTop: "0px" }, { marginTop: `-${gap}px` }];
    folds.current = [
      box.current.animate(collapsed ? [open, shut] : [shut, open], options),
      row.current.animate(collapsed ? margins : [...margins].reverse(), options),
    ];
    if (!collapsed) for (const animation of folds.current) animation.finished.then(() => animation.cancel()).catch(() => {});
  }, [collapsed, enter, gap]);

  const setRowRef = (node: HTMLElement | null) => {
    row.current = node;
    sortable.setNodeRef(node);
  };

  return {
    rowRef: setRowRef,
    rowStyle: { transform: CSS.Translate.toString(sortable.transform), transition: sortable.transition },
    /** Put on the fold box: a div directly inside the row that wraps the card. */
    foldRef: box,
    handleProps:
      item.kind === "transit" || disabled
        ? undefined
        : {
            ...sortable.attributes,
            ...sortable.listeners,
            ref: sortable.setActivatorNodeRef,
            "aria-label": `拖拉調整「${itemLabel(item)}」的位置`,
          },
    isDragging: sortable.isDragging,
    collapsed,
  };
}

/**
 * One spot for "delete" and "undo": while an item is being
 * dragged it is the drop target, and after a delete the undo offer appears in
 * the same place, so the eye stays where the item went.
 */
export function useDeleteDock() {
  const { setNodeRef, isOver } = useDroppable({ id: TRASH_ID });
  const { dragging, overTrash, trip } = useDragState();
  const mode: "drag" | "over" | "undo" | "notice" | null = dragging
    ? isOver || overTrash
      ? "over"
      : "drag"
    : trip.undo
      ? "undo"
      : trip.notice
        ? "notice"
        : null;
  return {
    setNodeRef,
    mode,
    undo: trip.undo,
    restore: trip.restore,
    notice: trip.notice,
    dismiss: mode === "notice" ? trip.dismissNotice : trip.dismissUndo,
  };
}
