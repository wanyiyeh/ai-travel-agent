"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  DAYS,
  INITIAL_ITEMS,
  INITIAL_MESSAGES,
  itemLabel,
  MOCK_REPLY,
  retime,
  type Day,
  type Item,
  type Message,
} from "./data";

// State and actions the mock-ups share: the days and their items, the
// chat, the floating composer's target, deletes with undo. Each design only
// decides how to draw them.

/** How long a deleted row takes to fold away before it leaves the data. */
export const FOLD_MS = 220;

export type Items = Record<number, Item[]>;
/** What an edit button asked the assistant about: an item or a whole day. */
export type EditTarget = { key: string; label: string };
/** `text` replaces the dock's default 「已刪除「label」」 (e.g. after a swap or an add). */
type Snapshot = {
  id: number;
  label: string;
  text?: string;
  days: Day[];
  items: Items;
};

function retimeAll(days: Day[], items: Items): Items {
  return Object.fromEntries(
    days.map((day) => [day.day, retime(items[day.day] ?? [], day.start)]),
  ) as Items;
}

const INITIAL = retimeAll(DAYS, INITIAL_ITEMS);

/**
 * `replyMs`: how long the assistant "thinks" before its reply lands, so a
 * page can show that it is working (the phone's chat pill). 0, the default,
 * answers at once as the older mock-ups expect.
 */
export function useTrip({ replyMs = 0 }: { replyMs?: number } = {}) {
  const [days, setDays] = useState<Day[]>(DAYS);
  const [items, setItemsRaw] = useState<Items>(INITIAL);
  const [messages, setMessages] = useState<Message[]>(INITIAL_MESSAGES);
  const [editing, setEditing] = useState<EditTarget>();
  const [undo, setUndo] = useState<Snapshot>();
  const [leaving, setLeaving] = useState<Set<string>>(() => new Set());
  const [restored, setRestored] = useState<Set<string>>(() => new Set());
  /** Said after a 「移到…」, so the item isn't lost when its new day is folded or off screen. */
  const [notice, setNotice] = useState<{
    id: number;
    text: string;
    day: number;
  }>();

  /** Replace the items and lay every day out again. */
  const setItems = useCallback(
    (next: Items | ((all: Items) => Items)) =>
      setItemsRaw((all) =>
        retimeAll(days, typeof next === "function" ? next(all) : next),
      ),
    [days],
  );

  /** Requests still waiting for their reply. */
  const [pending, setPending] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const send = useCallback(
    (text: string, context?: string) => {
      const reply = () =>
        setMessages((list) => [
          ...list,
          { id: list.length + 1, role: "assistant", text: MOCK_REPLY },
        ]);
      setMessages((list) => [
        ...list.map((message) => ({ ...message, replies: false })),
        { id: list.length + 1, role: "user", text, context },
      ]);
      if (replyMs <= 0) return reply();
      setPending((count) => count + 1);
      timers.current.push(
        setTimeout(() => {
          reply();
          setPending((count) => count - 1);
        }, replyMs),
      );
    },
    [replyMs],
  );

  const openEdit = useCallback(
    (target: EditTarget) =>
      setEditing((current) =>
        current?.key === target.key ? undefined : target,
      ),
    [],
  );
  const closeEdit = useCallback(() => setEditing(undefined), []);

  /** Send what was typed in the floating composer to the chat, about its target. */
  const sendEdit = useCallback(
    (text: string) => {
      if (editing) send(text, editing.label);
      setEditing(undefined);
    },
    [editing, send],
  );

  const findItem = useCallback(
    (id: string) =>
      Object.values(items)
        .flat()
        .find((item) => item.id === id),
    [items],
  );

  /** Remember the state before a delete, for 復原; a pending move notice gives way to it. */
  const snapshot = (label: string, text?: string) => {
    setNotice(undefined);
    setUndo((last) => ({ id: (last?.id ?? 0) + 1, label, text, days, items }));
  };

  /** Fold the row first so the ones below slide up, then drop it from the data. */
  const removeItem = (id: string) => {
    const item = findItem(id);
    if (!item) return;
    snapshot(itemLabel(item));
    setLeaving((set) => new Set(set).add(id));
    setTimeout(() => {
      setItems((all) =>
        Object.fromEntries(
          Object.entries(all).map(([day, list]) => [
            day,
            list.filter((entry) => entry.id !== id),
          ]),
        ),
      );
      setLeaving((set) => {
        const next = new Set(set);
        next.delete(id);
        return next;
      });
    }, FOLD_MS);
  };

  /** Move an item to the end of another day (the 「移到…」 menu: no drag needed). */
  const moveTo = (id: string, day: number) => {
    const item = findItem(id);
    if (item)
      setNotice((last) => ({
        id: (last?.id ?? 0) + 1,
        text: `已把「${itemLabel(item)}」移到第 ${day} 天`,
        day,
      }));
    setItems((all) => {
      const item = Object.values(all)
        .flat()
        .find((entry) => entry.id === id);
      if (!item) return all;
      const without = Object.fromEntries(
        Object.entries(all).map(([key, list]) => [
          key,
          list.filter((entry) => entry.id !== id),
        ]),
      ) as Items;
      return { ...without, [day]: [...(without[day] ?? []), item] };
    });
  };
  /** Add an item at the end of a day (added by name, or picked from suggestions); 復原 takes it back out. */
  // "00:00": retime gives it the slot after the previous item (a meal keeps a later time of its own).
  const addItem = (day: number, item: Omit<Item, "time">) => {
    const added = { ...item, time: "00:00" };
    snapshot(itemLabel(added), `已加入「${item.name}」`);
    setItems((all) => ({ ...all, [day]: [...(all[day] ?? []), added] }));
  };

  /** Put another place in an item's slot (換一個 / 換一家): same position, the new item's own details. */
  const replaceItem = (id: string, next: Omit<Item, "time">) => {
    const item = findItem(id);
    if (!item) return;
    snapshot(itemLabel(item), `已換成「${next.name}」`);
    setItems((all) =>
      Object.fromEntries(
        Object.entries(all).map(([day, list]) => [
          day,
          list.map((entry) =>
            entry.id === id ? { ...next, time: entry.time } : entry,
          ),
        ]),
      ),
    );
  };

  /** Swap the lodging for every night of a stay (換住宿). */
  const replaceLodging = (from: string, to: string) => {
    snapshot(from, `已換成「${to.split("・")[0]}」`);
    setDays((list) =>
      list.map((day) => (day.lodging === from ? { ...day, lodging: to } : day)),
    );
  };

  const dismissNotice = useCallback(() => setNotice(undefined), []);

  const removeDay = (day: number) => {
    const target = days.find((entry) => entry.day === day);
    if (!target) return;
    snapshot(`第 ${day} 天：${target.theme}`);
    setDays((list) => list.filter((entry) => entry.day !== day));
  };

  /**
   * Reorder whole days, `from` and `to` being day numbers. The plan (theme,
   * city, start, kind and the items) moves with the day; the day number,
   * date, weekday and lodging belong to the position and stay put, so the
   * calendar keeps reading 1, 2, 3 from top to bottom.
   */
  const moveDay = (from: number, to: number) => {
    const fromIndex = days.findIndex((entry) => entry.day === from);
    const toIndex = days.findIndex((entry) => entry.day === to);
    if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return;
    const plans = [...days];
    const [moving] = plans.splice(fromIndex, 1);
    plans.splice(toIndex, 0, moving);
    const nextDays = plans.map((plan, index) => {
      const slot = days[index];
      return {
        ...plan,
        day: slot.day,
        date: slot.date,
        weekday: slot.weekday,
        lodging: slot.lodging,
      };
    });
    const nextItems: Items = { ...items };
    plans.forEach((plan, index) => {
      nextItems[days[index].day] = items[plan.day] ?? [];
    });
    setEditing(undefined);
    setDays(nextDays);
    setItemsRaw(retimeAll(nextDays, nextItems));
  };

  const restore = () => {
    if (!undo) return;
    const current = new Set(
      Object.values(items)
        .flat()
        .map((item) => item.id),
    );
    setRestored(
      new Set(
        Object.values(undo.items)
          .flat()
          .filter((item) => !current.has(item.id))
          .map((item) => item.id),
      ),
    );
    setDays(undo.days);
    setItemsRaw(undo.items);
    setUndo(undefined);
  };
  const dismissUndo = useCallback(() => setUndo(undefined), []);

  const costOf = useCallback(
    (day: number) =>
      (items[day] ?? []).reduce((sum, item) => sum + item.cost, 0),
    [items],
  );
  const total = useMemo(
    () => days.reduce((sum, day) => sum + costOf(day.day), 0),
    [days, costOf],
  );

  return {
    days,
    items,
    setItems,
    findItem,
    messages,
    send,
    thinking: pending > 0,
    editing,
    openEdit,
    closeEdit,
    sendEdit,
    removeItem,
    moveTo,
    addItem,
    replaceItem,
    replaceLodging,
    notice,
    dismissNotice,
    removeDay,
    moveDay,
    leaving,
    restored,
    undo,
    restore,
    dismissUndo,
    costOf,
    total,
  };
}

export type Trip = ReturnType<typeof useTrip>;
