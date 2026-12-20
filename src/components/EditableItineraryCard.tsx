"use client";

import {
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  Fragment,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import {
  DndContext,
  closestCenter,
  DragOverlay,
  type DragStartEvent,
  type DragOverEvent,
  type DragEndEvent,
  useSensors,
} from "@dnd-kit/core";
import { useItinerarySensors } from "@/hooks/useItinerarySensors";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { SortableStop } from "@/components/SortableStop";
import { TransitLegRow } from "@/components/TransitLegRow";
import { isTransitStop, transitStopIndex } from "@/lib/transitStop";
import { InlinePriceEditor } from "@/components/InlinePriceEditor";
import { StopDragPreview } from "@/components/StopDragPreview";
import { DayBulkEditPanel } from "@/components/DayBulkEditPanel";
import { AccommodationPicker } from "@/components/AccommodationPicker";
import { MealPicker } from "@/components/MealPicker";
import { MealTimelineRow, MEAL_META } from "@/components/MealTimelineRow";
import { StopPicker } from "@/components/StopPicker";
import { PlacePhotoThumb } from "@/components/PlacePhotoThumb";
import { reusableStopsFor } from "@/lib/reusableStops";
import {
  calculateStopsCost,
  calculateDayTotalCost,
} from "@/lib/costCalculations";
import {
  buildItemMapsUrl,
  buildDirectionsUrl,
  buildNearbySearchUrl,
  buildSearchMapsUrl,
} from "@/lib/googleMapsUrl";
import { formatDuration } from "@/types/itinerary";
import { MEAL_TYPES } from "@/types/itinerary";
import { tourLinks } from "@/lib/tourLinks";
import { isDinnerBeforeStop } from "@/lib/fixedEvents";
import type {
  Itinerary,
  Day,
  Stop,
  Meal,
  MealType,
  Accommodation,
  StopCandidate,
} from "@/types/itinerary";
import {
  buildDayTimeline,
  isMovableMeal,
  MEAL_TIME_OF_DAY,
  MOVABLE_MEALS,
  timeOfDayBetweenMeals,
} from "@/lib/dayTimeline";
import { dropInDay, mealDragId, parseMealDragId } from "@/lib/mealDrag";
import type { PickerRequest } from "@/lib/chat/proposals";
import { skipMeal, unskipMeal } from "@/lib/skippedMeals";
import { SortableMeal } from "@/components/SortableMeal";
import { findRepeatedMeals, slotKey } from "@/lib/mealRepeats";
import {
  daysMissingNames,
  withPlaceNames,
  type PlaceNameBook,
} from "@/lib/placeNamesClient";
import PlaceAttribution from "@/components/PlaceAttribution";
import { OpenMeteoCredit } from "@/components/DataSourceCredits";
import { Button } from "@/components/ui/button";
import { PlaceDetailsButton } from "@/components/PlaceDetailsButton";
import { PlaceTitleLink } from "@/components/PlaceTitleLink";
import { ShownDescription } from "@/components/PlaceDescription";

// One picker of each kind is open at a time; the chat scrolls to it by this id.
const pickerAnchorId = (kind: PickerRequest["picker"]) => `picker-${kind}`;

const TIME_OF_DAY_LABELS: Record<string, string> = {
  morning: "早上",
  afternoon: "下午",
  evening: "晚上",
};

// An empty day has no stops, so dnd-kit's SortableContext has nothing to
// register as a drop target — dragging a stop onto it would silently fail.
// This id namespace lets handleDragOver/handleDragEnd tell "hovering the
// empty-day zone" apart from "hovering an actual stop".
const EMPTY_DAY_DROPZONE_PREFIX = "day-empty:";
const emptyDayDropzoneId = (dayId: string) =>
  `${EMPTY_DAY_DROPZONE_PREFIX}${dayId}`;
const dayIdFromEmptyDropzone = (id: string) =>
  id.startsWith(EMPTY_DAY_DROPZONE_PREFIX)
    ? id.slice(EMPTY_DAY_DROPZONE_PREFIX.length)
    : null;

// A bare useDroppable() zone for an empty day turned out to be unreliable as
// a drop target for an item dragged out of a <SortableContext> — dnd-kit
// would report the drag as cancelled instead of ended when it was dropped
// there (a plain droppable doesn't carry the `sortable` container metadata
// dnd-kit's own drag-end bookkeeping expects). Registering it via
// useSortable's `disabled: { draggable: true, droppable: false }` — not
// draggable itself, but a full sortable-aware drop target — is the pattern
// used for empty containers, and behaves correctly.
function EmptyDayPlaceholder({
  id,
  isTransitDay,
}: {
  id: string;
  isTransitDay: boolean;
}) {
  const { setNodeRef, isOver } = useSortable({
    id,
    disabled: { draggable: true, droppable: false },
  });
  return (
    <div
      ref={setNodeRef}
      className={`rounded-lg border-2 border-dashed px-5 py-6 text-center text-sm transition-colors ${
        isOver
          ? "border-blue-400 bg-blue-50 text-blue-600 dark:border-blue-500 dark:bg-blue-950/30 dark:text-blue-400"
          : "border-zinc-200 text-zinc-400 dark:border-zinc-700 dark:text-zinc-500"
      }`}
    >
      {isTransitDay ? "移動日，無景點安排。" : "尚無景點。"}
      可拖曳景點到這裡，或用下方「新增景點」自行安排行程。
    </div>
  );
}

// Wraps each day's stop list in a stable <SortableContext> that stays
// mounted regardless of stop count, with an EmptyDayPlaceholder standing in
// for the (registered but non-existent) first item when there are none —
// this is what makes an empty day accept a drop at all.
function DayStopsZone({
  dayId,
  stopIds,
  itemIds,
  isTransitDay,
  children,
}: {
  dayId: string;
  stopIds: string[];
  // Stops and the meals that can be dragged, in screen order (ADR-0010).
  itemIds: string[];
  isTransitDay: boolean;
  children: ReactNode;
}) {
  const isEmpty = stopIds.length === 0;
  const items = isEmpty ? [emptyDayDropzoneId(dayId)] : itemIds;
  return (
    <SortableContext items={items} strategy={verticalListSortingStrategy}>
      {isEmpty ? (
        <EmptyDayPlaceholder id={items[0]} isTransitDay={isTransitDay} />
      ) : (
        children
      )}
    </SortableContext>
  );
}

const EMPTY_PLACE_NAMES: PlaceNameBook = {};

// A day with no meals object (an old transit day) gets no meal slots;
// otherwise every meal type gets a slot, empty ones as null — except 小酌,
// which only a traveler who picked 酒 has, and the meals the traveler
// deleted (ADR-0010).
function dayMealSlots(day: Day): Partial<Record<MealType, Meal | null>> {
  if (!day.meals) return {};
  const skipped = new Set(day.skippedMeals ?? []);
  return Object.fromEntries(
    MEAL_TYPES.filter(
      (t) => (t !== "nightcap" || day.meals?.nightcap) && !skipped.has(t),
    ).map((t) => [t, day.meals?.[t] ?? null]),
  );
}

function dayTimelineOf(day: Day) {
  return buildDayTimeline(
    day.stops,
    dayMealSlots(day),
    (s) => s.time_of_day,
    isDinnerBeforeStop,
    {
      positions: day.mealPositions,
    },
  );
}

// The day's draggable items in screen order: its stops, plus lunch, snack
// and dinner (ADR-0010). What a drop is measured against.
function daySortableIds(day: Day): string[] {
  return dayTimelineOf(day).flatMap((item) => {
    if (item.kind === "stop") return item.stop.id ? [item.stop.id] : [];
    return day.id && isMovableMeal(item.mealType)
      ? [mealDragId(day.id, item.mealType)]
      : [];
  });
}

interface EditableItineraryCardProps {
  data: {
    success: boolean;
    id: string;
    data: Itinerary;
  };
  onUpdate?: () => void;
  hideCostSummary?: boolean;
  // Printing: render every day expanded, whatever the user collapsed.
  expandAll?: boolean;
  // A public example viewed by a non-owner: no editing, no dragging, and no
  // automatic enrich calls (those write to the itinerary and bill Google).
  readOnly?: boolean;
  /** Directions links' mode: driving for a self-driver (交通方式), else transit. */
  travelMode?: "driving" | "transit";
  /** 同行者 寵物: a link to vets near each night's lodging. */
  withPet?: boolean;
  /** Place names fetched so far this visit (ADR-0004), by place ID. */
  placeNames?: PlaceNameBook;
  /** Fetches names for days that are about to be shown. */
  onNeedDayNames?: (dayNumbers: number[]) => void;
  /** A picker the chat assistant asked to open (PLAN-004); a new token opens it again. */
  chatPicker?: (PickerRequest & { token: number }) | null;
  /** That picker was picked from (true), or closed without a pick (false). */
  onChatPickerDone?: (picked: boolean) => void;
}

type EditingStop = {
  id: string;
  name: string;
  description: string;
  duration_minutes: number;
  estimated_cost?: number;
};

export default function EditableItineraryCard({
  data,
  onUpdate,
  hideCostSummary = false,
  expandAll = false,
  readOnly = false,
  travelMode = "transit",
  withPet = false,
  placeNames = EMPTY_PLACE_NAMES,
  onNeedDayNames,
  chatPicker,
  onChatPickerDone,
}: EditableItineraryCardProps) {
  const [itinerary, setItinerary] = useState(data.data);
  const [editingStop, setEditingStop] = useState<EditingStop | null>(null);

  useEffect(() => {
    setItinerary({
      ...data.data,
      days: withPlaceNames(data.data.days, placeNames),
    });
    // placeNames is applied by its own effect below; re-running this one for
    // it would replace edits made since data.data arrived.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.data]);
  // Names fetched for newly opened days go into the itinerary in state,
  // so edits already there are kept.
  useEffect(() => {
    setItinerary((prev) => {
      const days = withPlaceNames(prev.days, placeNames);
      return days.every((d, i) => d === prev.days[i])
        ? prev
        : { ...prev, days };
    });
  }, [placeNames]);
  const [loading, setLoading] = useState<string | null>(null);
  // Only the first day starts open: each open day's place names are fetched
  // from Google (ADR-0004), so the rest wait until they're opened.
  const [collapsedDays, setCollapsedDays] = useState<Set<number>>(
    () => new Set(data.data.days.filter((d) => d.day !== 1).map((d) => d.day)),
  );
  // Latest values for the async refresh after enrich-all-stops below, which
  // starts on load but finishes after the reader may have opened more days.
  const collapsedDaysRef = useRef(collapsedDays);
  collapsedDaysRef.current = collapsedDays;
  const placeNamesRef = useRef(placeNames);
  placeNamesRef.current = placeNames;

  const requestNames = (dayNums: number[]) => {
    const missing = daysMissingNames(
      itinerary.days.filter((d) => dayNums.includes(d.day)),
    );
    if (missing.length > 0) onNeedDayNames?.(missing);
  };

  const toggleDayCollapse = (dayNum: number) => {
    if (collapsedDays.has(dayNum)) requestNames([dayNum]);
    setCollapsedDays((prev) => {
      const next = new Set(prev);
      if (next.has(dayNum)) {
        next.delete(dayNum);
      } else {
        next.add(dayNum);
      }
      return next;
    });
  };

  // With only the first day open by default, any collapsed day means the
  // button opens the rest.
  const anyCollapsed = itinerary.days.some((d) => collapsedDays.has(d.day));

  const toggleAll = () => {
    if (!anyCollapsed) {
      setCollapsedDays(new Set(itinerary.days.map((d) => d.day)));
      return;
    }
    requestNames(itinerary.days.map((d) => d.day));
    setCollapsedDays(new Set());
  };

  const scrollToDay = (dayNum: number) =>
    document
      .getElementById(`day-card-${dayNum}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  const [removingWaypoint, setRemovingWaypoint] = useState<string | null>(null);
  const [recalculatingDay, setRecalculatingDay] = useState<string | null>(null);
  const [pickingAccommodationDayId, setPickingAccommodationDayId] = useState<
    string | null
  >(null);
  const [pickingMeal, setPickingMeal] = useState<{
    dayId: string;
    mealType: MealType;
  } | null>(null);
  // Why a meal drag was undone, or a delete failed, shown under that day (ADR-0010).
  const [mealNotice, setMealNotice] = useState<{
    dayId: string;
    text: string;
  } | null>(null);
  const [pickingStopId, setPickingStopId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addingToDay, setAddingToDay] = useState<string | null>(null);
  const [newStopName, setNewStopName] = useState("");
  const [addingStop, setAddingStop] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [snapshotBeforeDrag, setSnapshotBeforeDrag] =
    useState<Itinerary | null>(null);
  const [enrichWarning, setEnrichWarning] = useState<string | null>(null);

  const [bulkEditDayId, setBulkEditDayId] = useState<string | null>(null);
  const [bulkKeepIds, setBulkKeepIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const [deletedStopInfo, setDeletedStopInfo] = useState<{
    stop: Stop;
    dayId: string;
    index: number;
    deletedStopId: string;
  } | null>(null);
  const [restoringStop, setRestoringStop] = useState(false);
  // Tracks which deleted stop the pending "finalize" timeout / actions apply
  // to — a ref (not state) so the timeout callback can check it without
  // being a stale closure over deletedStopInfo.
  const deletedStopIdRef = useRef<string | null>(null);

  // Long stays repeat a restaurant once the candidate pool runs out — label
  // the second and later visits so a repeat is easy to spot and swap.
  const repeatedMeals = useMemo(
    () => findRepeatedMeals(itinerary.days),
    [itinerary.days],
  );
  const repeatNoteFor = (dayNumber: number, mealType: MealType) => {
    const repeat = repeatedMeals.get(slotKey(dayNumber, mealType));
    return repeat
      ? `第 ${repeat.visit} 次・上次在第 ${repeat.previousDay} 天`
      : undefined;
  };

  const duplicateStopInfo = useMemo(() => {
    const firstSeenDay = new Map<string, number>();
    const result = new Map<string, { originDay: number; name: string }>();
    for (const day of itinerary.days) {
      for (const stop of day.stops) {
        const norm = stop.name?.trim().toLowerCase();
        if (!stop.id || !norm) continue;
        const seenAt = firstSeenDay.get(norm);
        if (seenAt === undefined) {
          firstSeenDay.set(norm, day.day);
        } else if (seenAt !== day.day) {
          result.set(stop.id, { originDay: seenAt, name: stop.name });
        }
      }
    }
    return result;
  }, [itinerary.days]);

  const editSensors = useItinerarySensors();
  // No sensors = nothing can start a drag.
  const noSensors = useSensors();
  const sensors = readOnly ? noSensors : editSensors;

  const calculateDayDuration = (stops: Stop[]) =>
    stops.reduce((total, s) => total + (s.duration_minutes || 0), 0);

  const hasCostData = (stops: Stop[]) =>
    stops.some((s) => s.estimated_cost !== undefined);

  const formatCost = (amount: number, currency?: string) =>
    `${currency ?? ""} ${amount.toLocaleString()}`.trim();

  // Same stop/meal order as the day card's timeline. Meals add their address
  // since a restaurant name alone is often ambiguous to Google Maps.
  const buildGoogleMapsUrl = (day: Day, origin?: string) => {
    const timeline = buildDayTimeline(
      day.stops,
      day.meals ?? {},
      (s) => s.time_of_day,
      isDinnerBeforeStop,
      {
        positions: day.mealPositions,
      },
    );
    const points = [
      origin,
      ...timeline.map((item) =>
        item.kind === "stop"
          ? item.stop.name
          : [item.meal?.name, item.meal?.address].filter(Boolean).join(", "),
      ),
    ].filter((p): p is string => !!p);
    return buildDirectionsUrl(points, travelMode);
  };

  // The previous day's accommodation is where the user actually starts this
  // day from (they slept there) — prefer its address over the day's own stops
  // so "導航" doesn't default to "current location".
  const overnightOrigin = (accommodation?: Accommodation | null) =>
    accommodation && accommodation.name !== "無需住宿"
      ? accommodation.address || accommodation.name || accommodation.area
      : undefined;

  const findStopById = useCallback(
    (id: string): Stop | undefined => {
      for (const day of itinerary.days) {
        const stop = day.stops.find((s) => s.id === id);
        if (stop) return stop;
      }
      return undefined;
    },
    [itinerary],
  );

  const findDayIndexByStopId = useCallback(
    (stopId: string): number =>
      itinerary.days.findIndex((day) => day.stops.some((s) => s.id === stopId)),
    [itinerary],
  );

  function handleDragStart(event: DragStartEvent) {
    setActiveId(event.active.id as string);
    setSnapshotBeforeDrag(structuredClone(itinerary));
  }

  function handleDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over) return;

    const activeStopId = active.id as string;
    const overId = over.id as string;
    const emptyDayId = dayIdFromEmptyDropzone(overId);
    const activeDayIndex = findDayIndexByStopId(activeStopId);
    const overDayIndex = emptyDayId
      ? itinerary.days.findIndex((d) => d.id === emptyDayId)
      : findDayIndexByStopId(overId);

    if (activeDayIndex === -1 || overDayIndex === -1) return;
    if (activeDayIndex === overDayIndex) return;

    // Skip the live preview when this move would flip a day's empty/
    // non-empty status (dragging a day's last stop out, or landing on a
    // still-empty target) — that flip swaps a day's rendered content
    // between a placeholder and a real stop list, changing its height.
    // Doing that mid-drag, on every hover tick, feeds back into collision
    // detection: the reflow shifts the target's on-screen position, which
    // flips the collision result, which reflows again — an infinite loop
    // (observed as React's "Maximum update depth exceeded"). Deferring
    // these specific moves to handleDragEnd (see below) avoids the
    // mid-drag reflow entirely; ordinary populated-day-to-populated-day
    // moves are unaffected and still preview live.
    const sourceWouldEmpty = itinerary.days[activeDayIndex].stops.length === 1;
    if (emptyDayId || sourceWouldEmpty) return;

    setItinerary((prev) => {
      const newDays = prev.days.map((d) => ({ ...d, stops: [...d.stops] }));
      const sourceStops = newDays[activeDayIndex].stops;
      const targetStops = newDays[overDayIndex].stops;
      const stopIndex = sourceStops.findIndex((s) => s.id === activeStopId);
      if (stopIndex === -1) return prev;

      const [movedStop] = sourceStops.splice(stopIndex, 1);
      const overIndex = emptyDayId
        ? -1
        : targetStops.findIndex((s) => s.id === overId);
      targetStops.splice(
        overIndex >= 0 ? overIndex : targetStops.length,
        0,
        movedStop,
      );
      return { ...prev, days: newDays };
    });
  }

  // dnd-kit sometimes classifies a drop dead-center in a just-emptied day's
  // placeholder as a *cancel* rather than an end (observed: no native
  // pointercancel fires, but DndContext still resolves to its DragCancel
  // action). DragCancelEvent carries the same active/over payload as
  // DragEndEvent, so onDragCancel is wired to this same handler below —
  // from this app's point of view both mean "the pointer was released, here
  // is where things ended up," and the logic here already tolerates a
  // missing/stale `over` via the drag-start snapshot.
  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveId(null);

    // A meal only moves within its own day (ADR-0010).
    const activeMeal = parseMealDragId(active.id as string);
    if (activeMeal) {
      const dayIndex = itinerary.days.findIndex(
        (d) => d.id === activeMeal.dayId,
      );
      if (dayIndex === -1 || !over || active.id === over.id) {
        setSnapshotBeforeDrag(null);
        return;
      }
      dropWithinDay(dayIndex, active.id as string, over.id as string);
      return;
    }

    const activeStopId = active.id as string;
    const activeDayIndex = findDayIndexByStopId(activeStopId);
    if (activeDayIndex === -1) {
      setSnapshotBeforeDrag(null);
      return;
    }

    // Don't rely on `over` alone to detect a cross-day move: handleDragOver
    // already relocated the stop live, and if the pointer settles without
    // moving again, dnd-kit can report a stale or null `over` here — the
    // snapshot from drag-start is the reliable way to know a move happened.
    const originalDayIndex = snapshotBeforeDrag
      ? snapshotBeforeDrag.days.findIndex((d) =>
          d.stops.some((s) => s.id === activeStopId),
        )
      : activeDayIndex;
    const crossedDay =
      originalDayIndex !== -1 && activeDayIndex !== originalDayIndex;

    if (crossedDay) {
      // handleDragOver already placed the stop in the target day; fine-tune
      // its exact position only if we're still legitimately hovering a real
      // stop within that same day.
      const day = itinerary.days[activeDayIndex];
      const activeIndex = day.stops.findIndex((s) => s.id === activeStopId);
      const overIndex = over
        ? day.stops.findIndex((s) => s.id === over.id)
        : -1;
      const originalDayId = itinerary.days[originalDayIndex]?.id;
      const recalcDayIds = [originalDayId, day.id].filter(
        (id): id is string => !!id,
      );
      const clearMovedStop = (stops: Stop[]) =>
        stops.map((stop) =>
          stop.id === activeStopId
            ? {
                ...stop,
                transport_from_prev: undefined,
                time_of_day: undefined,
              }
            : stop,
        );

      if (overIndex !== -1 && activeIndex !== -1 && overIndex !== activeIndex) {
        const newDays = [...itinerary.days];
        newDays[activeDayIndex] = {
          ...day,
          stops: clearMovedStop(arrayMove(day.stops, activeIndex, overIndex)),
        };
        const newItinerary = { ...itinerary, days: newDays };
        setItinerary(newItinerary);
        persistReorder(newItinerary, recalcDayIds);
      } else {
        const newDays = [...itinerary.days];
        newDays[activeDayIndex] = { ...day, stops: clearMovedStop(day.stops) };
        const newItinerary = { ...itinerary, days: newDays };
        setItinerary(newItinerary);
        persistReorder(newItinerary, recalcDayIds);
      }
      return;
    }

    // handleDragOver deliberately skipped moves that would flip a day's
    // empty/non-empty status (see the comment there) — resolve that here,
    // once, now that the drag is ending and there's no more reflow to
    // feed back into an in-progress collision check.
    const overId = over ? (over.id as string) : null;
    const emptyDayId = overId ? dayIdFromEmptyDropzone(overId) : null;
    const overDayIndex = emptyDayId
      ? itinerary.days.findIndex((d) => d.id === emptyDayId)
      : overId
        ? findDayIndexByStopId(overId)
        : -1;

    if (overDayIndex !== -1 && overDayIndex !== activeDayIndex) {
      const newDays = itinerary.days.map((d) => ({
        ...d,
        stops: [...d.stops],
      }));
      const sourceStops = newDays[activeDayIndex].stops;
      const stopIndex = sourceStops.findIndex((s) => s.id === activeStopId);
      if (stopIndex !== -1) {
        const [movedStop] = sourceStops.splice(stopIndex, 1);
        const targetStops = newDays[overDayIndex].stops;
        const insertAt = emptyDayId
          ? targetStops.length
          : targetStops.findIndex((s) => s.id === overId);
        targetStops.splice(insertAt >= 0 ? insertAt : targetStops.length, 0, {
          ...movedStop,
          transport_from_prev: undefined,
          time_of_day: undefined,
        });
        const newItinerary = { ...itinerary, days: newDays };
        setItinerary(newItinerary);
        const recalcDayIds = [
          newDays[activeDayIndex].id,
          newDays[overDayIndex].id,
        ].filter((id): id is string => !!id);
        persistReorder(newItinerary, recalcDayIds);
        return;
      }
    }

    if (!over || active.id === over.id) {
      setSnapshotBeforeDrag(null);
      return;
    }

    dropWithinDay(activeDayIndex, activeStopId, over.id as string);
  }

  // A stop or meal dropped within its own day: the order on screen is the
  // result, meals included (ADR-0010). Meals keep lunch → snack → dinner; a
  // drop that breaks it is undone with a note on how to get there.
  function dropWithinDay(dayIndex: number, activeId: string, overId: string) {
    const day = itinerary.days[dayIndex];
    const overMeal = parseMealDragId(overId);
    const result =
      day.id && (!overMeal || overMeal.dayId === day.id)
        ? dropInDay(daySortableIds(day), activeId, overId)
        : null;
    if (!result) {
      setSnapshotBeforeDrag(null);
      return;
    }
    if (!result.ok) {
      const moved = MEAL_META[result.moved].label;
      const blocking = MEAL_META[result.blocking].label;
      const side =
        MOVABLE_MEALS.indexOf(result.moved) >
        MOVABLE_MEALS.indexOf(result.blocking)
          ? "後面"
          : "前面";
      setMealNotice({
        dayId: day.id!,
        text: `${moved}要排在${blocking}${side}：可以先移動${blocking}，或刪除${blocking}。`,
      });
      setSnapshotBeforeDrag(null);
      return;
    }
    setMealNotice(null);

    const stopById = new Map(day.stops.map((s) => [s.id, s]));
    const stopsMoved = result.stopIds.some((id, i) => day.stops[i]?.id !== id);
    const stops = result.stopIds.flatMap((id) => {
      const stop = stopById.get(id);
      return stop ? [stop] : [];
    });
    const newDays = [...itinerary.days];
    newDays[dayIndex] = {
      ...day,
      mealPositions: result.mealPositions,
      // New legs come from the recalculation; a meal-only move keeps them and
      // just re-splits the day around the meals, as the reorder route does.
      stops: stopsMoved
        ? stops.map((stop) => ({
            ...stop,
            transport_from_prev: undefined,
            time_of_day: undefined,
          }))
        : stops.map((stop, i) =>
            isTransitStop(stop, day)
              ? stop
              : {
                  ...stop,
                  time_of_day:
                    timeOfDayBetweenMeals(i, result.mealPositions) ??
                    stop.time_of_day,
                },
          ),
    };
    const newItinerary = { ...itinerary, days: newDays };
    setItinerary(newItinerary);
    persistReorder(newItinerary, stopsMoved ? [day.id!] : [], day.id!);
  }

  async function persistReorder(
    target: Itinerary,
    recalcDayIds?: string[],
    mealsMovedOn?: string,
  ) {
    try {
      const affectedDays = target.days
        .filter((day) => day.id)
        .map((day) => ({
          dayId: day.id!,
          stopIds: day.stops.map((s) => s.id!).filter(Boolean),
          ...(day.id === mealsMovedOn && day.mealPositions
            ? { mealPositions: day.mealPositions }
            : {}),
        }));

      const res = await fetch("/api/v1/stops/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itineraryId: data.id, days: affectedDays }),
      });

      if (!res.ok) throw new Error("排序失敗");

      setSnapshotBeforeDrag(null);

      // Skip days left with no stops — nothing to recalculate, and it'd be a
      // wasted AI call.
      const uniqueDayIds = recalcDayIds
        ? Array.from(new Set(recalcDayIds)).filter(
            (dayId) =>
              (target.days.find((d) => d.id === dayId)?.stops.length ?? 0) > 0,
          )
        : [];
      if (uniqueDayIds.length > 0) {
        // Sequential, not Promise.all: the recalculate endpoint does a
        // read-modify-write of the whole itinerary.days blob, so recalculating
        // two days at once would race and one day's write could clobber the
        // other's — delay onUpdate until every recalculation is done.
        for (const dayId of uniqueDayIds) {
          await recalculateTransport(dayId);
        }
        onUpdate?.();
      } else {
        onUpdate?.();
      }
    } catch (err) {
      if (snapshotBeforeDrag) {
        setItinerary(snapshotBeforeDrag);
        setSnapshotBeforeDrag(null);
      }
      setError(err instanceof Error ? err.message : "排序失敗");
      setTimeout(() => setError(null), 3000);
    }
  }

  // Non-drag alternative to cross-day dnd: same optimistic-move + recalc
  // path as handleDragEnd's cross-day branch, but reachable without having
  // to drag across a long, scrolled day list (painful once days are far
  // apart, especially on mobile).
  const handleMoveStop = (
    sourceDayId: string,
    stop: Stop,
    targetDayId: string,
  ) => {
    if (!stop.id || sourceDayId === targetDayId) return;
    setSnapshotBeforeDrag(structuredClone(itinerary));
    setLoading(stop.id);

    const newDays = itinerary.days.map((d) => ({ ...d, stops: [...d.stops] }));
    const sourceDay = newDays.find((d) => d.id === sourceDayId);
    const targetDay = newDays.find((d) => d.id === targetDayId);
    const stopIndex = sourceDay?.stops.findIndex((s) => s.id === stop.id) ?? -1;
    if (!sourceDay || !targetDay || stopIndex === -1) {
      setLoading(null);
      return;
    }

    const [movedStop] = sourceDay.stops.splice(stopIndex, 1);
    targetDay.stops.push({
      ...movedStop,
      transport_from_prev: undefined,
      time_of_day: undefined,
    });

    const newItinerary = { ...itinerary, days: newDays };
    setItinerary(newItinerary);
    persistReorder(newItinerary, [sourceDayId, targetDayId]).finally(() =>
      setLoading(null),
    );
  };

  async function recalculateTransport(dayId: string, afterDone?: () => void) {
    setRecalculatingDay(dayId);
    try {
      const res = await fetch(`/api/v1/days/${dayId}/recalculate-transport`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itineraryId: data.id }),
      });

      if (!res.ok) throw new Error("交通重算失敗");

      const { stops: updatedFields } = (await res.json()) as {
        stops: {
          id: string;
          transport_from_prev: string;
          time_of_day: "morning" | "afternoon" | "evening";
        }[];
      };
      const fieldMap = new Map(updatedFields.map((s) => [s.id, s]));

      setItinerary((prev) => ({
        ...prev,
        days: prev.days.map((day) =>
          day.id !== dayId
            ? day
            : {
                ...day,
                stops: day.stops.map((stop) => {
                  const updated = stop.id ? fieldMap.get(stop.id) : undefined;
                  return updated
                    ? {
                        ...stop,
                        transport_from_prev: updated.transport_from_prev,
                        time_of_day: updated.time_of_day,
                      }
                    : stop;
                }),
              },
        ),
      }));
    } catch {
      // silently ignore — reorder already succeeded; transport stays stale but structurally correct
    } finally {
      setRecalculatingDay(null);
      afterDone?.();
    }
  }

  const handleStartBulkEdit = (dayId: string, stops: Stop[]) => {
    setBulkEditDayId(dayId);
    setBulkKeepIds(new Set(stops.map((s) => s.id!).filter(Boolean)));
    setBulkError(null);
  };

  // The chat assistant's confirmed change that needs a pick (PLAN-004): open
  // the same picker the button would, on its day, and tell the chat how it
  // ended. Only one is open at a time; `kind` says which picker it was.
  const chatPickerOpen = useRef<{
    kind: PickerRequest["picker"];
    added: boolean;
  } | null>(null);
  const [chatMealRequest, setChatMealRequest] = useState<string | null>(null);
  const finishChatPicker = (kind: PickerRequest["picker"], picked: boolean) => {
    if (chatPickerOpen.current?.kind !== kind) return;
    chatPickerOpen.current = null;
    setChatMealRequest(null);
    onChatPickerDone?.(picked);
  };
  useEffect(() => {
    if (!chatPicker) return;
    const day = itinerary.days.find((d) => d.id === chatPicker.dayId);
    if (!day) return onChatPickerDone?.(false);
    chatPickerOpen.current = { kind: chatPicker.picker, added: false };
    requestNames([day.day]);
    setCollapsedDays((prev) => {
      const next = new Set(prev);
      next.delete(day.day);
      return next;
    });
    if (chatPicker.picker === "stop") setPickingStopId(chatPicker.stopId);
    if (chatPicker.picker === "meal") {
      setChatMealRequest(chatPicker.request);
      setPickingMeal({
        dayId: chatPicker.dayId,
        mealType: chatPicker.mealType,
      });
    }
    if (chatPicker.picker === "accommodation")
      setPickingAccommodationDayId(chatPicker.dayId);
    if (chatPicker.picker === "suggestions")
      handleStartBulkEdit(chatPicker.dayId, day.stops);
    // Bring the opened picker into view: the hotel and suggestions sit at
    // the bottom of the day, often off screen. Fall back to the day's top.
    setTimeout(() => {
      const picker = document.getElementById(pickerAnchorId(chatPicker.picker));
      if (picker) picker.scrollIntoView({ behavior: "smooth", block: "start" });
      else scrollToDay(day.day);
    }, 50);
    // Each request carries a new token; the rest is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatPicker?.token]);

  const handleToggleBulkKeep = (stopId: string) => {
    setBulkKeepIds((prev) => {
      const next = new Set(prev);
      if (next.has(stopId)) {
        next.delete(stopId);
      } else {
        next.add(stopId);
      }
      return next;
    });
  };

  const handleCancelBulkEdit = () => {
    setBulkEditDayId(null);
    setBulkKeepIds(new Set());
    setBulkError(null);
  };

  const handleApplyBulkDelete = async (dayId: string) => {
    const day = itinerary.days.find((d) => d.id === dayId);
    if (!day) return;

    const toDelete = day.stops
      .map((s) => s.id!)
      .filter((id) => id && !bulkKeepIds.has(id));

    setBulkBusy(true);
    setBulkError(null);

    try {
      // Sequential, not Promise.all: DELETE does a read-modify-write of the
      // whole itinerary.days blob with no optimistic locking — concurrent
      // calls would race and lose updates.
      for (const stopId of toDelete) {
        const res = await fetch(`/api/v1/stops/${stopId}`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itineraryId: data.id }),
        });
        if (!res.ok) {
          const resData = await res.json();
          throw new Error(resData.error || "刪除失敗");
        }
      }

      if (toDelete.length > 0) {
        setItinerary((prev) => ({
          ...prev,
          days: prev.days.map((d) =>
            d.id === dayId
              ? {
                  ...d,
                  stops: d.stops.filter((s) => !toDelete.includes(s.id!)),
                }
              : d,
          ),
        }));
      }
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : "刪除失敗");
    } finally {
      setBulkBusy(false);
    }
  };

  const handleFinishBulkEdit = (dayId: string) => {
    // Closed without adding (a successful add reported the pick already).
    finishChatPicker("suggestions", false);
    handleCancelBulkEdit();
    recalculateTransport(dayId, onUpdate);
  };

  const handleConfirmBulkAdd = async (
    dayId: string,
    stops: StopCandidate[],
  ) => {
    const res = await fetch(`/api/v1/days/${dayId}/stops`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itineraryId: data.id, stops }),
    });

    if (!res.ok) {
      const resData = await res.json();
      setBulkError(resData.error || "新增失敗");
      return;
    }

    const { stops: newStops } = await res.json();

    setItinerary((prev) => ({
      ...prev,
      days: prev.days.map((d) =>
        d.id === dayId ? { ...d, stops: [...d.stops, ...newStops] } : d,
      ),
    }));

    finishChatPicker("suggestions", true);
    handleFinishBulkEdit(dayId);
  };

  // Toast-driven single-stop delete: removes immediately (optimistic), then
  // gives the user a window to undo or jump straight to candidate
  // suggestions before the day's transport actually gets recalculated —
  // unlike the bulk-edit flow, viewing suggestions here is opt-in, not
  // forced.
  const DELETE_TOAST_MS = 8000;

  const handleDeleteStop = async (dayId: string, stop: Stop) => {
    if (!stop.id) return;
    const day = itinerary.days.find((d) => d.id === dayId);
    if (!day) return;
    const index = day.stops.findIndex((s) => s.id === stop.id);
    if (index === -1) return;
    const stopId = stop.id;

    setItinerary((prev) => ({
      ...prev,
      days: prev.days.map((d) =>
        d.id === dayId
          ? { ...d, stops: d.stops.filter((s) => s.id !== stopId) }
          : d,
      ),
    }));
    deletedStopIdRef.current = stopId;

    try {
      const res = await fetch(`/api/v1/stops/${stopId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itineraryId: data.id }),
      });
      if (!res.ok) throw new Error("刪除失敗");
      const { deletedStopId } = (await res.json()) as { deletedStopId: string };
      setDeletedStopInfo({ stop, dayId, index, deletedStopId });
    } catch (err) {
      setItinerary((prev) => ({
        ...prev,
        days: prev.days.map((d) =>
          d.id === dayId
            ? {
                ...d,
                stops: [
                  ...d.stops.slice(0, index),
                  stop,
                  ...d.stops.slice(index),
                ],
              }
            : d,
        ),
      }));
      if (deletedStopIdRef.current === stopId) {
        deletedStopIdRef.current = null;
        setDeletedStopInfo(null);
      }
      setError(err instanceof Error ? err.message : "刪除失敗");
      setTimeout(() => setError(null), 3000);
      return;
    }

    setTimeout(() => {
      if (deletedStopIdRef.current !== stopId) return;
      deletedStopIdRef.current = null;
      setDeletedStopInfo(null);
      recalculateTransport(dayId, onUpdate);
    }, DELETE_TOAST_MS);
  };

  const dismissDeleteToast = () => {
    if (!deletedStopInfo) return;
    const { dayId } = deletedStopInfo;
    deletedStopIdRef.current = null;
    setDeletedStopInfo(null);
    recalculateTransport(dayId, onUpdate);
  };

  const handleUndoDeleteStop = async () => {
    if (!deletedStopInfo) return;
    const { dayId, index, deletedStopId } = deletedStopInfo;
    deletedStopIdRef.current = null;
    setDeletedStopInfo(null);
    setRestoringStop(true);
    try {
      // Reuse the same trash-restore endpoint the persistent Trash page uses,
      // so an undo brings back the exact original stop (all fields intact)
      // and clears the matching deletedStop record — instead of re-creating
      // the stop from a StopCandidate, which drops fields it doesn't carry
      // (estimated_cost, time_of_day, etc.) and leaves a stale trash entry.
      const res = await fetch(
        `/api/v1/itinerary/${data.id}/trash/${deletedStopId}/restore`,
        {
          method: "POST",
        },
      );
      if (!res.ok) throw new Error("復原失敗");
      const { stop: restoredStop } = (await res.json()) as { stop: Stop };

      const day = itinerary.days.find((d) => d.id === dayId);
      if (!day) return;
      const stops = [...day.stops];
      stops.splice(Math.min(index, stops.length), 0, restoredStop);
      const newDays = itinerary.days.map((d) =>
        d.id === dayId ? { ...d, stops } : d,
      );
      const newItinerary = { ...itinerary, days: newDays };
      setItinerary(newItinerary);
      await persistReorder(newItinerary, [dayId]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "復原失敗");
      setTimeout(() => setError(null), 3000);
    } finally {
      setRestoringStop(false);
    }
  };

  const handleViewSuggestionsForDeleted = () => {
    if (!deletedStopInfo) return;
    const { dayId } = deletedStopInfo;
    deletedStopIdRef.current = null;
    setDeletedStopInfo(null);
    const day = itinerary.days.find((d) => d.id === dayId);
    setBulkKeepIds(
      new Set((day?.stops ?? []).map((s) => s.id!).filter(Boolean)),
    );
    setBulkError(null);
    setBulkEditDayId(dayId);
  };

  const handleEdit = (stop: Stop) => {
    if (!stop.id) return;
    setEditingStop({
      id: stop.id,
      name: stop.name,
      description: stop.description,
      duration_minutes: stop.duration_minutes,
      estimated_cost: stop.estimated_cost,
    });
  };

  const handleSaveEdit = async () => {
    if (!editingStop) return;
    setLoading(editingStop.id);
    setError(null);

    try {
      const res = await fetch(`/api/v1/stops/${editingStop.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editingStop.name,
          description: editingStop.description,
          duration_minutes: editingStop.duration_minutes,
          estimated_cost: editingStop.estimated_cost ?? null,
          itineraryId: data.id,
        }),
      });

      if (!res.ok) {
        const resData = await res.json();
        throw new Error(resData.error || "更新失敗");
      }

      setItinerary((prev) => ({
        ...prev,
        days: prev.days.map((d) => ({
          ...d,
          stops: d.stops.map((s) =>
            s.id === editingStop.id
              ? {
                  ...s,
                  name: editingStop.name,
                  description: editingStop.description,
                  duration_minutes: editingStop.duration_minutes,
                  estimated_cost: editingStop.estimated_cost,
                }
              : s,
          ),
        })),
      }));

      setEditingStop(null);
      onUpdate?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新失敗");
    } finally {
      setLoading(null);
    }
  };

  // These three all patch local state for an instant UI update, then notify
  // the parent (ViewContent) so its own cost summary — kept in sync with the
  // server, not with this component's local state — refetches too. Without
  // onUpdate, that summary stayed stale until a manual page refresh.
  const updateStop = (dayId: string, stopId: string, stop: Stop) => {
    setItinerary((prev) => ({
      ...prev,
      days: prev.days.map((d) =>
        d.id === dayId
          ? { ...d, stops: d.stops.map((s) => (s.id === stopId ? stop : s)) }
          : d,
      ),
    }));
    onUpdate?.();
  };

  const updateDayAccommodation = (
    dayId: string,
    accommodation: Accommodation,
  ) => {
    setItinerary((prev) => ({
      ...prev,
      days: prev.days.map((d) =>
        d.id === dayId ? { ...d, accommodation } : d,
      ),
    }));
    onUpdate?.();
  };

  const updateDayMeal = (dayId: string, mealType: MealType, meal: Meal) => {
    setItinerary((prev) => ({
      ...prev,
      days: prev.days.map((d) =>
        // Picking a place brings back a meal that had been deleted (select route).
        d.id === dayId
          ? unskipMeal(
              { ...d, meals: { ...d.meals, [mealType]: meal } },
              mealType,
            )
          : d,
      ),
    }));
    onUpdate?.();
  };

  // Deleting a meal leaves no slot for it; 「加回」 under the day brings the
  // slot back (ADR-0010). Same rules as the server's skippedMeals.ts.
  const handleDeleteMeal = async (dayId: string, mealType: MealType) => {
    try {
      const res = await fetch(`/api/v1/days/${dayId}/meals/${mealType}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itineraryId: data.id }),
      });
      if (!res.ok)
        throw new Error(
          (await res.json().catch(() => null))?.error || "刪除失敗",
        );
      setMealNotice(null);
      setItinerary((prev) => ({
        ...prev,
        days: prev.days.map((d) =>
          d.id === dayId ? skipMeal(d, mealType) : d,
        ),
      }));
      onUpdate?.();
    } catch (err) {
      setMealNotice({
        dayId,
        text: err instanceof Error ? err.message : "刪除失敗",
      });
    }
  };

  const handleRestoreMeal = async (dayId: string, mealType: MealType) => {
    try {
      const res = await fetch(
        `/api/v1/days/${dayId}/meals/${mealType}/restore`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itineraryId: data.id }),
        },
      );
      if (!res.ok) throw new Error("加回失敗");
      setItinerary((prev) => ({
        ...prev,
        days: prev.days.map((d) =>
          d.id === dayId ? unskipMeal(d, mealType) : d,
        ),
      }));
      onUpdate?.();
    } catch (err) {
      setMealNotice({
        dayId,
        text: err instanceof Error ? err.message : "加回失敗",
      });
    }
  };

  // Both accommodation and meals only expose a "select" endpoint that
  // replaces the whole record — reused here for a cost-only edit. Setting a
  // manual estimated_cost drops any AI-estimated low/high range, since the
  // two would otherwise disagree once the user overrides one number.
  const handleUpdateAccommodationCost = async (
    dayId: string,
    value: number | undefined,
  ) => {
    const accommodation = itinerary.days.find(
      (d) => d.id === dayId,
    )?.accommodation;
    if (!accommodation) return;
    const updated: Accommodation = {
      ...accommodation,
      estimated_cost: value,
      estimated_cost_low: undefined,
      estimated_cost_high: undefined,
    };
    try {
      const res = await fetch(`/api/v1/days/${dayId}/accommodation/select`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itineraryId: data.id, accommodation: updated }),
      });
      if (!res.ok) throw new Error("更新住宿價格失敗");
      updateDayAccommodation(dayId, updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新住宿價格失敗");
      setTimeout(() => setError(null), 3000);
      throw err;
    }
  };

  const handleUpdateMealCost = async (
    dayId: string,
    mealType: MealType,
    value: number | undefined,
  ) => {
    const meal = itinerary.days.find((d) => d.id === dayId)?.meals?.[mealType];
    if (!meal) return;
    // A cost typed in is the traveler's own figure, no longer Google's floor.
    const updated: Meal = {
      ...meal,
      estimated_cost: value,
      estimated_cost_from: undefined,
    };
    try {
      const res = await fetch(
        `/api/v1/days/${dayId}/meals/${mealType}/select`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itineraryId: data.id, meal: updated }),
        },
      );
      if (!res.ok) throw new Error("更新餐費失敗");
      updateDayMeal(dayId, mealType, updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新餐費失敗");
      setTimeout(() => setError(null), 3000);
      throw err;
    }
  };

  useEffect(() => {
    if (readOnly) return;
    async function enrichAll() {
      // Read from data.data (the just-fetched server copy), not the itinerary
      // state var — after a restructure, ViewContent re-fetches and passes a
      // new data.data down, but the local itinerary state hasn't been synced
      // to it yet when this effect runs in the same commit, so it would still
      // point at the pre-restructure days and skip enriching the new ones.
      for (const day of data.data.days) {
        if (
          !day.id ||
          !day.accommodation ||
          day.accommodation.placeId ||
          day.accommodation.noneFound
        )
          continue;
        try {
          const res = await fetch(
            `/api/v1/days/${day.id}/accommodation/enrich`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ itineraryId: data.id }),
            },
          );
          if (res.ok) {
            const result = await res.json();
            updateDayAccommodation(
              day.id,
              result.accommodation as Accommodation,
            );
          }
        } catch {
          // silently skip failed enrich
        }
      }
    }
    enrichAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.data]);

  useEffect(() => {
    if (readOnly) return;
    async function enrichAllStops() {
      try {
        const res = await fetch(
          `/api/v1/itinerary/${data.id}/enrich-all-stops`,
          { method: "POST" },
        );
        if (!res.ok) return;
        const result = await res.json();
        // Re-read only when places were actually filled in, and fetch names
        // (ADR-0004) only for the days that are open; days opened earlier
        // keep the names this visit already has.
        if ((result.enriched ?? 0) + (result.cached ?? 0) > 0) {
          const openDays = data.data.days
            .map((d) => d.day)
            .filter((day) => expandAll || !collapsedDaysRef.current.has(day));
          const refresh = await fetch(
            `/api/v1/itinerary/${data.id}?days=${openDays.join(",") || "1"}`,
          );
          if (refresh.ok) {
            const refreshed = await refresh.json();
            setItinerary({
              ...refreshed.data,
              days: withPlaceNames(refreshed.data.days, placeNamesRef.current),
            });
          }
        }
        if (result.suspicious > 0) {
          const names = (
            result.suspiciousStops as { name: string; day: number }[]
          )
            .map((s) => `第 ${s.day} 天・${s.name}`)
            .join("、");
          setEnrichWarning(
            `${result.suspicious} 個景點地點可能有誤，請點 ↗ 驗證：${names}`,
          );
        }
      } catch {
        // silently skip failed enrich
      }
    }
    enrichAllStops();
    // Re-run whenever the parent re-fetches (e.g. after a restructure adds
    // new cities/stops) — this route is idempotent (it skips already-enriched
    // stops), so re-running on every refresh only ever does new work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.data]);

  const handleRemoveWaypoint = async (transitTo: string) => {
    if (
      !confirm(
        `確定要移除「${transitTo}」的移動日與所有停留天嗎？此操作無法復原。`,
      )
    )
      return;
    setRemovingWaypoint(transitTo);
    setError(null);
    try {
      const res = await fetch(`/api/v1/itinerary/${data.id}/remove-waypoint`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transitTo }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "移除失敗");
      }
      onUpdate?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "移除失敗");
      setTimeout(() => setError(null), 6000);
    } finally {
      setRemovingWaypoint(null);
    }
  };

  const handleAddStop = async (dayId: string) => {
    if (!newStopName.trim()) return;
    setAddingStop(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/days/${dayId}/stops`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itineraryId: data.id,
          stopName: newStopName.trim(),
        }),
      });
      if (!res.ok) {
        const resData = await res.json();
        throw new Error(resData.error || "新增失敗");
      }
      const { stop: newStop } = await res.json();
      setItinerary((prev) => ({
        ...prev,
        days: prev.days.map((d) =>
          d.id === dayId ? { ...d, stops: [...d.stops, newStop] } : d,
        ),
      }));
      setNewStopName("");
      setAddingToDay(null);
      recalculateTransport(dayId, onUpdate);
    } catch (err) {
      setError(err instanceof Error ? err.message : "新增景點失敗");
    } finally {
      setAddingStop(false);
    }
  };

  const activeStop = activeId ? findStopById(activeId) : undefined;
  const activeMeal = (() => {
    const parsed = activeId ? parseMealDragId(activeId) : null;
    if (!parsed) return undefined;
    const day = itinerary.days.find((d) => d.id === parsed.dayId);
    return {
      mealType: parsed.mealType,
      name: day?.meals?.[parsed.mealType]?.name,
    };
  })();

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragEnd}
    >
      {/* data-readonly: globals.css hides every control except data-print-show / data-readonly-keep. */}
      <div className="space-y-6" data-readonly={readOnly || undefined}>
        {/* Which items move and how meals change (#288, ADR-0010). */}
        {!readOnly && (
          <p
            className="text-xs text-zinc-500 dark:text-zinc-400"
            data-print-hidden
          >
            按住圓形圖示拖拉，可以調整景點，以及午餐、點心、晚餐的位置；早餐、小酌的位置固定。餐點可以「換一家」或刪除。
          </p>
        )}
        {/* Pinned to the bottom of the screen: a delete further down the page
            used to put its undo notice (and errors) above the fold (#330). */}
        {(error || deletedStopInfo) && (
          <div
            data-print-hidden
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
          >
            <div className="pointer-events-auto mx-auto max-w-xl space-y-2">
              {error && (
                <div className="rounded-lg shadow-lg border border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950 px-4 py-3 text-sm text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}
              {deletedStopInfo && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg shadow-lg border border-blue-200 bg-blue-50 dark:border-blue-800/60 dark:bg-blue-950 px-4 py-3 text-sm text-blue-800 dark:text-blue-300">
                  <span className="flex-1">
                    已刪除「{deletedStopInfo.stop.name}」
                  </span>
                  <button
                    onClick={handleUndoDeleteStop}
                    disabled={restoringStop}
                    className="py-1 font-medium underline hover:no-underline disabled:opacity-50 shrink-0"
                  >
                    {restoringStop ? "復原中…" : "復原"}
                  </button>
                  <button
                    onClick={handleViewSuggestionsForDeleted}
                    disabled={restoringStop}
                    className="py-1 font-medium underline hover:no-underline disabled:opacity-50 shrink-0"
                  >
                    看候選建議
                  </button>
                  <button
                    onClick={dismissDeleteToast}
                    disabled={restoringStop}
                    className="shrink-0 p-1 text-blue-500 hover:text-blue-700 dark:hover:text-blue-200 disabled:opacity-50"
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        {enrichWarning && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-800/60 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
            <svg
              className="w-4 h-4 mt-0.5 shrink-0"
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path
                fillRule="evenodd"
                d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 5a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 5zm0 9a1 1 0 100-2 1 1 0 000 2z"
                clipRule="evenodd"
              />
            </svg>
            <span className="flex-1">{enrichWarning}</span>
            <button
              onClick={() => setEnrichWarning(null)}
              className="shrink-0 text-amber-500 hover:text-amber-700 dark:hover:text-amber-200"
            >
              ✕
            </button>
          </div>
        )}

        <div className="text-center">
          <h2 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
            {itinerary.title}
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            共 {itinerary.days.length} 天行程
            {!readOnly && <span data-print-hidden>・可拖曳排序景點</span>}
          </p>
        </div>

        <div
          data-print-hidden
          className="sticky top-2 z-20 flex items-center gap-2 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white/90 dark:bg-zinc-900/90 backdrop-blur px-2 sm:px-3 py-1.5 sm:py-2 shadow-sm"
        >
          <button
            data-readonly-keep
            onClick={toggleAll}
            className="shrink-0 rounded-md bg-zinc-100 dark:bg-zinc-800 px-3 py-2.5 sm:px-2.5 sm:py-1 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
          >
            {anyCollapsed ? "展開全部" : "折疊全部"}
          </button>
          <div className="w-px h-4 shrink-0 bg-zinc-200 dark:bg-zinc-700" />
          {itinerary.days.map((day) => (
            <button
              key={day.day}
              data-readonly-keep
              onClick={() => scrollToDay(day.day)}
              className="shrink-0 rounded-md bg-zinc-100 dark:bg-zinc-800 px-3 py-2.5 sm:px-2.5 sm:py-1 text-xs text-zinc-600 dark:text-zinc-400 hover:bg-blue-100 dark:hover:bg-blue-900/40 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
            >
              Day {day.day}
            </button>
          ))}
        </div>

        {!hideCostSummary &&
          (() => {
            const anyHasCost = itinerary.days.some((d) => hasCostData(d.stops));
            if (!anyHasCost) return null;
            const grandTotal = itinerary.days.reduce(
              (sum, d) => sum + calculateDayTotalCost(d),
              0,
            );
            const cur = itinerary.currency ?? "USD";
            return (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden">
                <div className="bg-gradient-to-r from-emerald-500 to-emerald-600 px-5 py-4">
                  <h3 className="text-lg font-bold text-white">財務總覽</h3>
                </div>
                <div className="p-5">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-zinc-100 dark:border-zinc-800">
                        <th className="text-left pb-2 text-zinc-500 dark:text-zinc-400 font-medium">
                          天數
                        </th>
                        <th className="text-right pb-2 text-zinc-500 dark:text-zinc-400 font-medium">
                          ({cur})
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {itinerary.days.map((day) => {
                        const cost = calculateDayTotalCost(day);
                        return (
                          <tr
                            key={day.id || day.day}
                            className="border-b border-zinc-50 dark:border-zinc-800/50"
                          >
                            <td className="py-2 text-zinc-700 dark:text-zinc-300">
                              第 {day.day} 天
                            </td>
                            <td className="py-2 text-right text-zinc-700 dark:text-zinc-300">
                              {cost.toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-zinc-200 dark:border-zinc-700">
                        <td className="pt-2.5 font-bold text-zinc-900 dark:text-zinc-50">
                          合計
                        </td>
                        <td className="pt-2.5 text-right font-bold text-zinc-900 dark:text-zinc-50">
                          {grandTotal.toLocaleString()}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            );
          })()}

        {itinerary.days.map((day, dayIndex) => {
          const prevDay = dayIndex > 0 ? itinerary.days[dayIndex - 1] : null;
          const totalDuration = calculateDayDuration(day.stops);
          const dayCost = calculateStopsCost(day.stops);
          const showCost = hasCostData(day.stops);
          const stopIds = day.stops.map((s) => s.id!).filter(Boolean);

          const dayStopsWithGeo = day.stops.filter(
            (s): s is Stop & { lat: number; lng: number } =>
              typeof s.lat === "number" && typeof s.lng === "number",
          );
          const dayCentroid =
            dayStopsWithGeo.length > 0
              ? {
                  lat:
                    dayStopsWithGeo.reduce((sum, s) => sum + s.lat, 0) /
                    dayStopsWithGeo.length,
                  lng:
                    dayStopsWithGeo.reduce((sum, s) => sum + s.lng, 0) /
                    dayStopsWithGeo.length,
                }
              : null;

          const isCollapsed = !expandAll && collapsedDays.has(day.day);
          const isTransitDay = day.isTransitDay === true;
          const isLocked = day.isLocked === true;

          // Cross-border connector appears before each transit day (when prev day is non-transit)
          const showCrossBorderConnector =
            isTransitDay && prevDay && !prevDay.isTransitDay;
          // Location banner appears before the first non-transit day after a transit day
          const showLocationBanner =
            !isTransitDay && prevDay?.isTransitDay && prevDay.transitTo;

          return (
            <Fragment key={day.id || day.day}>
              {showCrossBorderConnector && (
                <div className="relative py-4">
                  <div className="absolute inset-x-0 top-1/2 h-px bg-gradient-to-r from-transparent via-violet-200 to-transparent dark:via-violet-800/50" />
                  <div className="relative flex items-center justify-center">
                    <div className="flex items-center gap-3 rounded-full border border-violet-200 dark:border-violet-800/50 bg-violet-50 dark:bg-violet-950/20 px-4 py-2 shadow-sm">
                      <svg
                        className="w-4 h-4 text-violet-500 shrink-0"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M13 5l7 7-7 7M5 5l7 7-7 7"
                        />
                      </svg>
                      <span className="text-sm font-medium text-violet-700 dark:text-violet-300">
                        跨國銜接{day.transitTo ? `：前往 ${day.transitTo}` : ""}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {showLocationBanner && (
                <div className="flex items-center gap-2 mb-1">
                  <div className="flex-1 h-px bg-zinc-100 dark:bg-zinc-800" />
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider px-2">
                    <svg
                      className="w-3 h-3"
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path
                        fillRule="evenodd"
                        d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z"
                        clipRule="evenodd"
                      />
                    </svg>
                    {prevDay!.transitTo}
                  </div>
                  <div className="flex-1 h-px bg-zinc-100 dark:bg-zinc-800" />
                </div>
              )}

              <div
                id={`day-card-${day.day}`}
                className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden"
              >
                <div
                  className={`px-5 py-4 bg-gradient-to-r ${
                    isLocked
                      ? "from-purple-500 to-pink-500"
                      : isTransitDay
                        ? "from-amber-500 to-orange-500"
                        : "from-blue-500 to-blue-600"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    {/* The day's title lives inside its collapse toggle, so this
                      button must stay visible when printing (globals.css). */}
                    <button
                      onClick={() => toggleDayCollapse(day.day)}
                      className="flex items-center gap-2 text-left min-w-0"
                      data-print-show
                    >
                      <svg
                        className={`w-4 h-4 text-white/80 shrink-0 transition-transform duration-200 ${isCollapsed ? "-rotate-90" : ""}`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M19 9l-7 7-7-7"
                        />
                      </svg>
                      <div className="text-lg font-bold text-white flex items-center gap-2 flex-wrap min-w-0">
                        <span className="shrink-0">第 {day.day} 天</span>
                        {isLocked && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold bg-white/25 px-2 py-0.5 rounded-full shrink-0">
                            🔒 整天鎖定
                          </span>
                        )}
                        {isTransitDay && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold bg-white/25 px-2 py-0.5 rounded-full shrink-0">
                            <svg
                              className="w-3 h-3"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M13 5l7 7-7 7M5 5l7 7-7 7"
                              />
                            </svg>
                            跨國移動日
                          </span>
                        )}
                        {day.theme && (
                          <span className="text-sm font-normal opacity-90 truncate">
                            · {day.theme}
                          </span>
                        )}
                      </div>
                    </button>
                    {isTransitDay && day.transitTo && (
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-sm text-white/90 flex items-center gap-1.5">
                          <svg
                            className="w-3.5 h-3.5 shrink-0"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                            />
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                            />
                          </svg>
                          前往 {day.transitTo}
                        </div>
                        <button
                          onClick={() => handleRemoveWaypoint(day.transitTo!)}
                          disabled={removingWaypoint === day.transitTo}
                          className="flex items-center gap-1 rounded-md bg-white/20 hover:bg-red-500/60 disabled:opacity-50 transition-colors px-2 py-1 text-xs font-medium text-white"
                          title="移除此城市段落"
                        >
                          {removingWaypoint === day.transitTo ? (
                            <svg
                              className="animate-spin w-3.5 h-3.5"
                              fill="none"
                              viewBox="0 0 24 24"
                            >
                              <circle
                                className="opacity-25"
                                cx="12"
                                cy="12"
                                r="10"
                                stroke="currentColor"
                                strokeWidth="4"
                              />
                              <path
                                className="opacity-75"
                                fill="currentColor"
                                d="M4 12a8 8 0 018-8v8H4z"
                              />
                            </svg>
                          ) : (
                            <svg
                              className="w-3.5 h-3.5"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                              />
                            </svg>
                          )}
                          移除
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="mt-2.5 flex items-center flex-wrap gap-2">
                    {recalculatingDay === day.id && (
                      <div className="flex items-center gap-1.5 text-sm text-white opacity-80">
                        <svg
                          className="animate-spin w-3.5 h-3.5"
                          fill="none"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                          />
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8v8H4z"
                          />
                        </svg>
                        更新交通中…
                      </div>
                    )}
                    {recalculatingDay !== day.id && totalDuration > 0 && (
                      <div className="text-sm text-white opacity-90">
                        總時長：{formatDuration(totalDuration)}
                      </div>
                    )}
                    {recalculatingDay !== day.id && showCost && (
                      <div className="text-sm text-white opacity-90">
                        預估花費：{formatCost(dayCost, itinerary.currency)}
                      </div>
                    )}
                    {day.weatherNote && (
                      <div className="text-sm text-white opacity-90">
                        {day.weatherNote}
                      </div>
                    )}
                    <div className="flex items-center gap-2 ml-auto">
                      <button
                        onClick={() =>
                          day.id && recalculateTransport(day.id, onUpdate)
                        }
                        disabled={recalculatingDay !== null || !day.id}
                        className="flex items-center gap-1 rounded-md bg-white/20 hover:bg-white/30 disabled:opacity-30 transition-colors px-2.5 py-1 text-xs font-medium text-white"
                        title="重新計算本日交通方式與時間"
                      >
                        <svg
                          className={`w-3.5 h-3.5 ${recalculatingDay === day.id ? "animate-spin" : ""}`}
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                          />
                        </svg>
                        重算交通
                      </button>
                      <a
                        data-print-hidden
                        href={buildGoogleMapsUrl(
                          day,
                          overnightOrigin(prevDay?.accommodation),
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 rounded-md bg-white/20 hover:bg-white/30 transition-colors px-2.5 py-1 text-xs font-medium text-white"
                      >
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 20 20"
                          fill="currentColor"
                          className="size-3.5"
                        >
                          <path
                            fillRule="evenodd"
                            d="M9.69 18.933l.003.001C9.89 19.02 10 19 10 19s.11.02.308-.066l.002-.001.006-.003.018-.008a5.741 5.741 0 0 0 .281-.14c.186-.096.446-.24.757-.433.62-.384 1.445-.966 2.274-1.765C15.302 14.988 17 12.493 17 9A7 7 0 1 0 3 9c0 3.492 1.698 5.988 3.355 7.584a13.731 13.731 0 0 0 2.273 1.765 11.842 11.842 0 0 0 .976.544l.062.029.018.008.006.003ZM10 11.25a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5Z"
                            clipRule="evenodd"
                          />
                        </svg>
                        導航
                      </a>
                      <button
                        onClick={() =>
                          bulkEditDayId === day.id
                            ? handleCancelBulkEdit()
                            : day.id && handleStartBulkEdit(day.id, day.stops)
                        }
                        disabled={
                          bulkEditDayId !== null && bulkEditDayId !== day.id
                        }
                        className="flex items-center gap-1 rounded-md bg-white/20 hover:bg-white/30 disabled:opacity-30 transition-colors px-2.5 py-1 text-xs font-medium text-white"
                      >
                        {bulkEditDayId === day.id ? "取消編輯" : "編輯本日"}
                      </button>
                    </div>
                  </div>
                  {day.accommodation &&
                    day.accommodation.name !== "無需住宿" && (
                      <div className="mt-2 flex items-center gap-1.5 text-xs text-white/80">
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 20 20"
                          fill="currentColor"
                          className="size-3.5 shrink-0"
                        >
                          <path d="M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
                          <path
                            fillRule="evenodd"
                            d="M.664 10.59a1.651 1.651 0 0 1 0-1.186A10.004 10.004 0 0 1 10 3c4.257 0 7.893 2.66 9.336 6.41.147.381.146.804 0 1.186A10.004 10.004 0 0 1 10 17c-4.257 0-7.893-2.66-9.336-6.41ZM14 10a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z"
                            clipRule="evenodd"
                          />
                        </svg>
                        住宿建議：
                        {day.accommodation.name || day.accommodation.area}
                        {day.accommodation.name &&
                        day.accommodation.area &&
                        day.accommodation.area !== day.accommodation.name
                          ? `・${day.accommodation.area}`
                          : ""}
                      </div>
                    )}
                </div>

                {!isCollapsed &&
                  onNeedDayNames &&
                  daysMissingNames([day]).length > 0 && (
                    <p className="px-4 pt-3 text-xs text-zinc-400 dark:text-zinc-500">
                      載入地點名稱中…
                    </p>
                  )}

                {!isCollapsed &&
                  (() => {
                    let lastTimeOfDay: string | undefined = undefined;
                    const timeline = dayTimelineOf(day);
                    const itemIds = daySortableIds(day);
                    const mealsDraggable =
                      !readOnly &&
                      !!day.id &&
                      bulkEditDayId !== day.id &&
                      pickingMeal?.dayId !== day.id;
                    // The ride isn't a place, so it takes no number in the day's list.
                    const transitIdx = transitStopIndex(day.stops, day);
                    const timeHeader = (timeOfDay: string | undefined) => {
                      if (
                        timeOfDay === undefined ||
                        timeOfDay === lastTimeOfDay
                      )
                        return null;
                      lastTimeOfDay = timeOfDay;
                      return (
                        <div className="flex items-center gap-2 py-2 mb-1">
                          <span className="text-xs font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
                            {TIME_OF_DAY_LABELS[timeOfDay]}
                          </span>
                          <div className="flex-1 h-px bg-zinc-100 dark:bg-zinc-800" />
                        </div>
                      );
                    };
                    const stopsList = (
                      <div className="space-y-0">
                        {timeline.map((item, i) => {
                          if (item.kind === "meal") {
                            const { mealType, meal } = item;
                            const isPickingThis =
                              day.id != null &&
                              pickingMeal?.dayId === day.id &&
                              pickingMeal.mealType === mealType;
                            const row = (
                              dragHandle?: HTMLAttributes<HTMLDivElement>,
                            ) => (
                              <MealTimelineRow
                                mealType={mealType}
                                meal={meal}
                                currency={itinerary.currency}
                                editable={day.id != null}
                                isPicking={isPickingThis}
                                onPick={() =>
                                  setPickingMeal({ dayId: day.id!, mealType })
                                }
                                onSaveCost={(value) =>
                                  handleUpdateMealCost(day.id!, mealType, value)
                                }
                                repeatNote={repeatNoteFor(day.day, mealType)}
                                dragHandle={dragHandle}
                                onDelete={
                                  bulkEditDayId === day.id
                                    ? undefined
                                    : () => handleDeleteMeal(day.id!, mealType)
                                }
                              />
                            );
                            return (
                              <div key={`meal-${mealType}`} className="py-3">
                                {timeHeader(MEAL_TIME_OF_DAY[mealType])}
                                {day.id && isMovableMeal(mealType) ? (
                                  <SortableMeal
                                    id={mealDragId(day.id, mealType)}
                                    disabled={!mealsDraggable}
                                  >
                                    {row}
                                  </SortableMeal>
                                ) : (
                                  row()
                                )}
                                {isPickingThis && (
                                  <div
                                    id={pickerAnchorId("meal")}
                                    className="scroll-mt-24"
                                  >
                                    <MealPicker
                                      itineraryId={data.id}
                                      dayId={day.id!}
                                      mealType={mealType}
                                      currency={itinerary.currency}
                                      mealLabel={MEAL_META[mealType].label}
                                      request={chatMealRequest}
                                      onCancel={() => {
                                        setPickingMeal(null);
                                        finishChatPicker("meal", false);
                                      }}
                                      onSelected={(picked) => {
                                        updateDayMeal(
                                          day.id!,
                                          mealType,
                                          picked,
                                        );
                                        setPickingMeal(null);
                                        finishChatPicker("meal", true);
                                      }}
                                    />
                                  </div>
                                )}
                              </div>
                            );
                          }

                          const { stop, stopIndex: idx } = item;
                          return (
                            <div key={stop.id || idx}>
                              {timeHeader(stop.time_of_day)}
                              {stop.transport_from_prev && (
                                <div className="flex items-center gap-2 py-1.5 pl-1 mb-1">
                                  <svg
                                    className="w-3.5 h-3.5 text-zinc-300 dark:text-zinc-600 shrink-0"
                                    fill="none"
                                    stroke="currentColor"
                                    viewBox="0 0 24 24"
                                  >
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      strokeWidth={2}
                                      d="M19 14l-7 7m0 0l-7-7m7 7V3"
                                    />
                                  </svg>
                                  <span className="text-xs text-zinc-400 dark:text-zinc-500">
                                    {/* transport_from_prev is computed stop-to-stop, so
                                    after a meal it isn't the leg from the restaurant. */}
                                    {timeline[i - 1]?.kind === "meal"
                                      ? "從上一個景點："
                                      : ""}
                                    {stop.transport_from_prev}
                                  </span>
                                </div>
                              )}
                              {idx === transitIdx ? (
                                <TransitLegRow
                                  stop={stop}
                                  currency={itinerary.currency}
                                />
                              ) : (
                                <SortableStop
                                  stop={stop}
                                  index={
                                    transitIdx >= 0 && idx > transitIdx
                                      ? idx - 1
                                      : idx
                                  }
                                  showTourLinks={!day.tourKeyword}
                                  currency={itinerary.currency}
                                  editingStop={editingStop}
                                  isLoading={loading === stop.id}
                                  bulkMode={bulkEditDayId === day.id}
                                  selected={
                                    !!stop.id && bulkKeepIds.has(stop.id)
                                  }
                                  onToggleSelect={handleToggleBulkKeep}
                                  isDuplicate={
                                    !!stop.id && duplicateStopInfo.has(stop.id)
                                  }
                                  duplicateReason={
                                    stop.id && duplicateStopInfo.has(stop.id)
                                      ? `與第 ${duplicateStopInfo.get(stop.id)!.originDay} 天的「${duplicateStopInfo.get(stop.id)!.name}」重複，建議進行編輯`
                                      : undefined
                                  }
                                  onEdit={handleEdit}
                                  onSaveEdit={handleSaveEdit}
                                  onCancelEdit={() => setEditingStop(null)}
                                  onEditChange={setEditingStop}
                                  onDelete={(s) =>
                                    day.id && handleDeleteStop(day.id, s)
                                  }
                                  deleteDisabled={bulkEditDayId !== null}
                                  onSwap={(s) => s.id && setPickingStopId(s.id)}
                                  isPicking={pickingStopId === stop.id}
                                  onMove={(s, targetDayId) =>
                                    day.id &&
                                    handleMoveStop(day.id, s, targetDayId)
                                  }
                                  moveTargets={itinerary.days
                                    .filter((d) => d.id && d.id !== day.id)
                                    .map((d) => ({
                                      id: d.id!,
                                      label: `第 ${d.day} 天${d.theme ? "・" + d.theme : ""}`,
                                    }))}
                                />
                              )}
                              {pickingStopId === stop.id &&
                                day.id &&
                                stop.id && (
                                  <div
                                    id={pickerAnchorId("stop")}
                                    className="scroll-mt-24"
                                  >
                                    <StopPicker
                                      itineraryId={data.id}
                                      dayId={day.id}
                                      stopId={stop.id}
                                      currency={itinerary.currency}
                                      onCancel={() => {
                                        setPickingStopId(null);
                                        finishChatPicker("stop", false);
                                      }}
                                      onSelected={(updatedStop) => {
                                        updateStop(
                                          day.id!,
                                          stop.id!,
                                          updatedStop,
                                        );
                                        setPickingStopId(null);
                                        finishChatPicker("stop", true);
                                      }}
                                    />
                                  </div>
                                )}
                            </div>
                          );
                        })}
                      </div>
                    );

                    return (
                      <div className="p-4 sm:p-5">
                        {day.tourKeyword && (
                          <p className="mb-3 text-sm text-zinc-500 dark:text-zinc-400">
                            🎫 也可以跟團去：
                            {tourLinks(day.tourKeyword).map((link, i) => (
                              <span key={link.site}>
                                {i > 0 && "・"}
                                <a
                                  href={link.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-blue-600 dark:text-blue-400 hover:underline"
                                >
                                  {link.site}
                                </a>
                              </span>
                            ))}
                          </p>
                        )}
                        {day.id ? (
                          <DayStopsZone
                            dayId={day.id}
                            stopIds={stopIds}
                            itemIds={itemIds}
                            isTransitDay={isTransitDay}
                          >
                            {stopsList}
                          </DayStopsZone>
                        ) : (
                          <SortableContext
                            items={stopIds}
                            strategy={verticalListSortingStrategy}
                          >
                            {stopsList}
                          </SortableContext>
                        )}
                        {mealNotice && mealNotice.dayId === day.id && (
                          <p className="mt-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
                            {mealNotice.text}
                          </p>
                        )}
                        {day.id && (day.skippedMeals?.length ?? 0) > 0 && (
                          <p
                            className="mt-3 flex flex-wrap gap-3 text-sm"
                            data-print-hidden
                          >
                            {day.skippedMeals!.map((mealType) => (
                              <button
                                key={mealType}
                                onClick={() =>
                                  handleRestoreMeal(day.id!, mealType)
                                }
                                className="text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                ＋ 加回{MEAL_META[mealType].label}
                              </button>
                            ))}
                          </p>
                        )}
                        {/* Free: a Google Maps search around the night's lodging, no Places call. */}
                        {day.accommodation?.lat != null &&
                          day.accommodation?.lng != null && (
                            <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
                              🛒{" "}
                              <a
                                href={buildNearbySearchUrl(
                                  "supermarket",
                                  day.accommodation.lat,
                                  day.accommodation.lng,
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                住宿附近的超市
                              </a>
                              （想自己煮，或買熟食、便當回住宿吃也可以）
                            </p>
                          )}
                        {withPet &&
                          day.accommodation?.lat != null &&
                          day.accommodation?.lng != null && (
                            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                              🐾{" "}
                              <a
                                href={buildNearbySearchUrl(
                                  "動物醫院",
                                  day.accommodation.lat,
                                  day.accommodation.lng,
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                住宿附近的動物醫院
                              </a>
                            </p>
                          )}

                        {bulkEditDayId === day.id && day.id && (
                          <div className="mt-4 pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
                            {bulkError && (
                              <p className="text-sm text-red-600 dark:text-red-400">
                                {bulkError}
                              </p>
                            )}
                            <p className="text-sm text-zinc-500 dark:text-zinc-400">
                              保留 {bulkKeepIds.size} 個、刪除{" "}
                              {
                                day.stops.filter(
                                  (s) => s.id && !bulkKeepIds.has(s.id),
                                ).length
                              }{" "}
                              個
                            </p>
                            <div className="flex gap-2">
                              <button
                                onClick={() => handleApplyBulkDelete(day.id!)}
                                disabled={bulkBusy}
                                className="px-4 py-1.5 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
                              >
                                {bulkBusy ? "處理中…" : "套用"}
                              </button>
                              <button
                                onClick={handleCancelBulkEdit}
                                disabled={bulkBusy}
                                className="px-4 py-1.5 bg-zinc-100 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 text-sm rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-600 disabled:opacity-50 transition-colors"
                              >
                                取消
                              </button>
                            </div>
                          </div>
                        )}

                        {bulkEditDayId === day.id && day.id && (
                          <div
                            id={pickerAnchorId("suggestions")}
                            className="scroll-mt-24"
                          >
                            <DayBulkEditPanel
                              itineraryId={data.id}
                              dayId={day.id}
                              reusableStops={reusableStopsFor(
                                itinerary.days,
                                day,
                                dayCentroid,
                              )}
                              onCancel={() => handleFinishBulkEdit(day.id!)}
                              onConfirmAdd={(stops) =>
                                handleConfirmBulkAdd(day.id!, stops)
                              }
                            />
                          </div>
                        )}

                        {/* Add stop */}
                        {day.id && bulkEditDayId !== day.id && (
                          <div className="mt-4 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                            {addingToDay === day.id ? (
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  autoFocus
                                  value={newStopName}
                                  onChange={(e) =>
                                    setNewStopName(e.target.value)
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter")
                                      handleAddStop(day.id!);
                                    if (e.key === "Escape") {
                                      setAddingToDay(null);
                                      setNewStopName("");
                                    }
                                  }}
                                  placeholder="輸入景點名稱，例：環球影城"
                                  disabled={addingStop}
                                  className="flex-1 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                                />
                                <button
                                  onClick={() => handleAddStop(day.id!)}
                                  disabled={addingStop || !newStopName.trim()}
                                  className="px-3 py-1.5 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors shrink-0"
                                >
                                  {addingStop ? (
                                    <svg
                                      className="w-4 h-4 animate-spin"
                                      fill="none"
                                      viewBox="0 0 24 24"
                                    >
                                      <circle
                                        className="opacity-25"
                                        cx="12"
                                        cy="12"
                                        r="10"
                                        stroke="currentColor"
                                        strokeWidth="4"
                                      />
                                      <path
                                        className="opacity-75"
                                        fill="currentColor"
                                        d="M4 12a8 8 0 018-8v8H4z"
                                      />
                                    </svg>
                                  ) : (
                                    "新增"
                                  )}
                                </button>
                                <button
                                  onClick={() => {
                                    setAddingToDay(null);
                                    setNewStopName("");
                                  }}
                                  disabled={addingStop}
                                  className="px-3 py-1.5 bg-zinc-100 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 text-sm rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-600 disabled:opacity-50 transition-colors shrink-0"
                                >
                                  取消
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => {
                                  setAddingToDay(day.id!);
                                  setNewStopName("");
                                }}
                                disabled={!!editingStop || !!loading}
                                className="flex items-center gap-1.5 text-sm text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-30 transition-colors"
                              >
                                <svg
                                  className="w-4 h-4"
                                  fill="none"
                                  stroke="currentColor"
                                  viewBox="0 0 24 24"
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M12 4v16m8-8H4"
                                  />
                                </svg>
                                新增景點
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                {!isCollapsed && day.accommodation?.name !== "無需住宿" && (
                  <div className="px-5 pb-5">
                    <div className="border-t border-zinc-100 dark:border-zinc-800 pt-4">
                      <div className="flex items-center justify-between mb-3">
                        <p className="text-xs font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
                          住宿推薦
                        </p>
                        {day.accommodation &&
                          day.id &&
                          pickingAccommodationDayId !== day.id && (
                            <button
                              onClick={() =>
                                setPickingAccommodationDayId(day.id!)
                              }
                              className="flex items-center gap-1 text-xs text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
                            >
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                viewBox="0 0 20 20"
                                fill="currentColor"
                                className="w-3 h-3"
                              >
                                <path
                                  fillRule="evenodd"
                                  d="M15.312 11.424a5.5 5.5 0 0 1-9.201 2.466l-.312-.311h2.433a.75.75 0 0 0 0-1.5H3.989a.75.75 0 0 0-.75.75v4.242a.75.75 0 0 0 1.5 0v-2.43l.31.31a7 7 0 0 0 11.712-3.138.75.75 0 0 0-1.449-.39Zm1.23-3.723a.75.75 0 0 0 .219-.53V2.929a.75.75 0 0 0-1.5 0V5.36l-.31-.31A7 7 0 0 0 3.239 8.188a.75.75 0 1 0 1.448.389A5.5 5.5 0 0 1 13.89 6.11l.311.31h-2.432a.75.75 0 0 0 0 1.5h4.243a.75.75 0 0 0 .53-.219Z"
                                  clipRule="evenodd"
                                />
                              </svg>
                              換一間
                            </button>
                          )}
                      </div>

                      {day.accommodation ? (
                        <div className="rounded-lg bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 p-3">
                          <div className="flex items-start justify-between gap-3">
                            <PlacePhotoThumb
                              placeId={day.accommodation.placeId}
                              photoName={day.accommodation.photoName}
                              size={56}
                            />
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-zinc-800 dark:text-zinc-200 text-sm leading-snug">
                                <PlaceTitleLink place={day.accommodation}>
                                  {day.accommodation.name ||
                                    day.accommodation.area}
                                </PlaceTitleLink>
                              </p>
                              {day.accommodation.autoPicked &&
                                day.id &&
                                pickingAccommodationDayId !== day.id && (
                                  <Button
                                    variant="link"
                                    size="sm"
                                    onClick={() =>
                                      setPickingAccommodationDayId(day.id!)
                                    }
                                  >
                                    自動挑選，可以換
                                  </Button>
                                )}
                              {day.accommodation.name ? (
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                                  {day.accommodation.area}
                                </p>
                              ) : day.accommodation.reason ? (
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                                  {day.accommodation.reason}
                                </p>
                              ) : null}
                              <ShownDescription
                                item={day.accommodation}
                                className="text-sm text-muted-foreground mt-1 leading-snug"
                              />
                              {day.accommodation.address && (
                                <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-1 leading-snug">
                                  {day.accommodation.address}
                                </p>
                              )}
                              <div className="flex items-center gap-2 mt-1.5">
                                {day.accommodation.rating != null && (
                                  <span className="text-xs text-amber-500 font-medium">
                                    ★ {day.accommodation.rating}
                                  </span>
                                )}
                                {day.accommodation.priceLevel != null &&
                                  day.accommodation.priceLevel > 0 && (
                                    <span className="text-xs text-zinc-400 dark:text-zinc-500">
                                      {"$".repeat(day.accommodation.priceLevel)}
                                    </span>
                                  )}
                                {day.accommodation.estimated_cost !==
                                  undefined &&
                                day.accommodation.estimated_cost_low !==
                                  undefined &&
                                day.accommodation.estimated_cost_high !==
                                  undefined ? (
                                  <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                                    💴{" "}
                                    {[
                                      itinerary.currency,
                                      `${day.accommodation.estimated_cost_low.toLocaleString()}-${day.accommodation.estimated_cost_high.toLocaleString()}`,
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                    /晚
                                  </span>
                                ) : (
                                  day.id && (
                                    <InlinePriceEditor
                                      value={day.accommodation.estimated_cost}
                                      currency={itinerary.currency}
                                      suffix="/晚"
                                      onSave={(value) =>
                                        handleUpdateAccommodationCost(
                                          day.id!,
                                          value,
                                        )
                                      }
                                    />
                                  )
                                )}
                                {day.accommodation.nearestStation && (
                                  <span className="text-xs text-zinc-400 dark:text-zinc-500">
                                    距{day.accommodation.nearestStation.name}{" "}
                                    {day.accommodation.nearestStation
                                      .distanceMeters >= 1000
                                      ? `${(day.accommodation.nearestStation.distanceMeters / 1000).toFixed(1)}km`
                                      : `${day.accommodation.nearestStation.distanceMeters}m`}
                                  </span>
                                )}
                              </div>
                            </div>
                            <PlaceDetailsButton
                              placeId={day.accommodation.placeId}
                              className="shrink-0 self-center"
                            />
                            {day.accommodation.placeId && (
                              <a
                                data-print-hidden
                                href={buildItemMapsUrl({
                                  ...day.accommodation,
                                  placeId: day.accommodation.placeId,
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="shrink-0 rounded-md bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors"
                              >
                                在地圖上查看
                              </a>
                            )}
                          </div>
                        </div>
                      ) : pickingAccommodationDayId !== day.id ? (
                        <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 p-3">
                          <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-2">
                            準備預訂住宿了嗎？
                          </p>
                          <div className="flex items-center gap-3 flex-wrap">
                            <a
                              href={buildSearchMapsUrl(
                                `hotels near ${day.theme ?? ""}`,
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-blue-500 hover:text-blue-600 dark:text-blue-400 underline transition-colors"
                            >
                              搜尋附近飯店 →
                            </a>
                            {day.id && (
                              <button
                                onClick={() =>
                                  setPickingAccommodationDayId(day.id!)
                                }
                                className="text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
                              >
                                選擇住宿
                              </button>
                            )}
                          </div>
                        </div>
                      ) : null}

                      {pickingAccommodationDayId === day.id && day.id && (
                        <div
                          id={pickerAnchorId("accommodation")}
                          className="scroll-mt-24"
                        >
                          <AccommodationPicker
                            itineraryId={data.id}
                            dayId={day.id}
                            currency={itinerary.currency}
                            onCancel={() => {
                              setPickingAccommodationDayId(null);
                              finishChatPicker("accommodation", false);
                            }}
                            onSelected={(acc) => {
                              updateDayAccommodation(day.id!, acc);
                              setPickingAccommodationDayId(null);
                              finishChatPicker("accommodation", true);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </Fragment>
          );
        })}

        {/* Place names here are Google's, shown without a map (also on the PDF). */}
        <PlaceAttribution />
        {itinerary.days.some((d) => d.weatherNote) && (
          <OpenMeteoCredit className="px-2.5" />
        )}
      </div>

      <DragOverlay>
        {activeStop ? (
          <StopDragPreview stop={activeStop} />
        ) : activeMeal ? (
          <div className="bg-white dark:bg-zinc-800 shadow-xl rounded-xl px-4 py-3 border-2 border-amber-400 w-80 flex items-center gap-3">
            <span aria-hidden>{MEAL_META[activeMeal.mealType].icon}</span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                {MEAL_META[activeMeal.mealType].label}
              </p>
              {activeMeal.name && (
                <p className="font-semibold text-zinc-900 dark:text-zinc-50 truncate">
                  {activeMeal.name}
                </p>
              )}
            </div>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
