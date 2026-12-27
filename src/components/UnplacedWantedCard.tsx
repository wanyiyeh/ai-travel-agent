"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  isClosedOnDay,
  isReplaceableStop,
  stillUnplaced,
  suggestedDay,
  takesWantedPlace,
  unplacedReason,
} from "@/lib/unplacedWanted";
import type { UnplacedWanted } from "@/lib/wantedPlaces";
import type { Day } from "@/types/itinerary";

/** Listed before 「還有 N 個」, so a long list doesn't push the trip away. */
const SHOWN_AT_FIRST = 3;

/** The second select's value for not replacing anything. */
const AT_THE_END = "end";

const PHONE_HEIGHT = "data-[size=default]:h-11 sm:data-[size=default]:h-10";

/**
 * 還沒排進去 (PLAN-017): the wanted places the trip was planned without, why,
 * and putting one on a day. The day is already chosen when the row opens, so
 * a traveler who doesn't mind which one just presses 加入 twice.
 */
export function UnplacedWantedCard({
  itineraryId,
  list,
  days,
  departureDate,
  onChanged,
}: {
  itineraryId: string;
  list: UnplacedWanted[];
  days: Day[];
  departureDate?: string;
  /** The trip was written; resolves once the page shows it. */
  onChanged: (dayId?: string) => Promise<void>;
}) {
  const [opened, setOpened] = useState<{
    name: string;
    dayId: string;
    replace: string;
  } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ name: string; text: string } | null>(
    null,
  );
  const [done, setDone] = useState("");

  const items = stillUnplaced(list, days);
  if (items.length === 0 && !done) return null;
  const shown = showAll ? items : items.slice(0, SHOWN_AT_FIRST);

  const send = async (
    method: "POST" | "DELETE",
    body: { name: string; dayId?: string; replaceStopId?: string },
    message: string,
  ) => {
    setBusy(body.name);
    setError(null);
    setDone("");
    try {
      const res = await fetch(
        `/api/v1/itinerary/${itineraryId}/unplaced-wanted`,
        {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (!res.ok) {
        // Our own refusals are in Chinese; anything else isn't for the reader.
        const { error: text } = await res.json().catch(() => ({ error: "" }));
        throw new Error(
          res.status < 500 && /\p{Script=Han}/u.test(text ?? "")
            ? text
            : "沒有成功，請再試一次",
        );
      }
      await onChanged(body.dayId);
      setOpened(null);
      setDone(message);
    } catch (err) {
      setError({
        name: body.name,
        text:
          err instanceof Error && !(err instanceof TypeError)
            ? err.message
            : "沒有成功，請再試一次",
      });
    } finally {
      setBusy(null);
    }
  };

  const removeButton = (name: string) => (
    <Button
      variant="ghost"
      size="sm"
      className="h-11 sm:h-8"
      aria-label={`移除${name}`}
      disabled={busy !== null}
      onClick={() => send("DELETE", { name }, `已從清單移除「${name}」`)}
    >
      移除
    </Button>
  );

  const openedForm = (name: string, place: UnplacedWanted["place"]) => {
    if (!place || opened?.name !== name) return null;
    const day = days.find((d) => d.id === opened.dayId);
    const stops = day?.stops.filter((s) => isReplaceableStop(s, day)) ?? [];
    const replaced = stops.find((s) => s.id === opened.replace);
    return (
      <div className="mt-2 space-y-2">
        <div className="grid gap-2 sm:grid-cols-2">
          <Select
            value={opened.dayId}
            onValueChange={(dayId) =>
              setOpened({ name, dayId, replace: AT_THE_END })
            }
          >
            <SelectTrigger aria-label="加到哪一天" className={PHONE_HEIGHT}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {days.filter(takesWantedPlace).map((d) => (
                <SelectItem
                  key={d.id}
                  value={d.id!}
                  className="min-h-11 sm:min-h-0"
                >
                  第 {d.day} 天
                  {isClosedOnDay(place, d, departureDate) && "（當天沒開）"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={replaced?.id ?? AT_THE_END}
            onValueChange={(replace) => setOpened({ ...opened, replace })}
          >
            <SelectTrigger aria-label="怎麼加" className={PHONE_HEIGHT}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={AT_THE_END} className="min-h-11 sm:min-h-0">
                加到當天最後
              </SelectItem>
              {stops.map((s) => (
                <SelectItem
                  key={s.id}
                  value={s.id!}
                  className="min-h-11 sm:min-h-0"
                >
                  換掉 {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            // The button that opened this is gone; keep the keyboard here.
            autoFocus
            className="h-11 sm:h-10"
            disabled={busy !== null || !day}
            onClick={() =>
              send(
                "POST",
                {
                  name,
                  dayId: opened.dayId,
                  ...(replaced ? { replaceStopId: replaced.id } : {}),
                },
                `「${name}」已加到第 ${day?.day} 天` +
                  (replaced ? `，「${replaced.name}」移到垃圾桶` : ""),
              )
            }
          >
            {busy === name ? "加入中…" : "加入"}
          </Button>
          <Button
            variant="ghost"
            className="h-11 sm:h-10"
            disabled={busy !== null}
            onClick={() => setOpened(null)}
          >
            取消
          </Button>
          <span className="ml-auto">{removeButton(name)}</span>
        </div>
      </div>
    );
  };

  return (
    <Card size="sm" data-print-hidden className="mb-6">
      {/* On top: a long list would leave it below the screen on a phone. */}
      {done && (
        <CardContent>
          <p role="status" className="text-sm text-foreground">
            {done}
          </p>
        </CardContent>
      )}
      {items.length > 0 && (
        <>
          <CardHeader>
            <CardTitle>還沒排進去</CardTitle>
            <CardDescription>你想去、但這次行程沒有的地方</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {shown.map((item) => {
                const { name, place } = item;
                const day = place && suggestedDay(place, days, departureDate);
                const isOpen = opened?.name === name && !!place;
                return (
                  <li key={name} className="py-2">
                    <div className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium break-words text-foreground">
                          {name}
                        </p>
                        <p className="text-xs break-words text-muted-foreground">
                          {unplacedReason(item)}
                        </p>
                      </div>
                      {!isOpen &&
                        (day ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-11 sm:h-8"
                            aria-label={`加入${name}`}
                            disabled={busy !== null}
                            onClick={() => {
                              setError(null);
                              setDone("");
                              setOpened({
                                name,
                                dayId: day.id!,
                                replace: AT_THE_END,
                              });
                            }}
                          >
                            加入
                          </Button>
                        ) : (
                          removeButton(name)
                        ))}
                    </div>
                    {openedForm(name, place)}
                    {error?.name === name && (
                      <p role="alert" className="mt-1 text-xs text-destructive">
                        {error.text}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            {items.length > SHOWN_AT_FIRST && !showAll && (
              <Button
                variant="ghost"
                size="sm"
                className="-ml-3 h-11 sm:h-8"
                onClick={() => setShowAll(true)}
              >
                還有 {items.length - SHOWN_AT_FIRST} 個
              </Button>
            )}
          </CardContent>
        </>
      )}
    </Card>
  );
}
