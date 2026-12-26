"use client";

import { useCallback, useState, type ReactNode } from "react";

import { DayCard } from "@/components/itinerary/DayCard";
import { StopItem } from "@/components/itinerary/StopItem";
import ResponsiveDialog from "@/components/ResponsiveDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { X } from "@/components/ui/icons";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

// Three ways to show the wanted places that aren't on the trip, and to put
// them on a day or swap them for a sight (#629). Each works on a made-up
// three-day trip; nothing is saved.

type Unplaced = { name: string; reason: string; canAdd: boolean };
type MockStop = { name: string; minutes: number; fixed?: boolean };
type MockDay = { day: number; theme: string; stops: MockStop[] };
/** Which day, and the sight to swap out; without one it goes at the end. */
type Target = { day: number; swap?: string };

const UNPLACED: Unplaced[] = [
  { name: "國立西洋美術館", reason: "旅途中沒有營業", canAdd: true },
  { name: "東京鐵塔", reason: "時間排不下", canAdd: true },
  { name: "金閣寺", reason: "不在這趟路線附近", canAdd: false },
  { name: "一蘭拉麵", reason: "目前只能指定景點", canAdd: false },
  { name: "天空之丘神社", reason: "找不到這個地方", canAdd: false },
];

const DAYS: MockDay[] = [
  {
    day: 1,
    theme: "淺草與晴空塔",
    stops: [
      { name: "淺草寺", minutes: 90 },
      { name: "東京晴空塔", minutes: 120 },
    ],
  },
  {
    day: 2,
    theme: "澀谷與原宿",
    stops: [
      { name: "明治神宮", minutes: 90 },
      { name: "澀谷 SKY", minutes: 60 },
      { name: "演唱會", minutes: 150, fixed: true },
    ],
  },
  {
    day: 3,
    theme: "上野",
    stops: [
      { name: "上野恩賜公園", minutes: 60 },
      { name: "東京國立博物館", minutes: 120 },
    ],
  },
];

function useTrip() {
  const [unplaced, setUnplaced] = useState(UNPLACED);
  const [days, setDays] = useState(DAYS);
  const [done, setDone] = useState("");
  const remove = (name: string) =>
    setUnplaced((list) => list.filter((u) => u.name !== name));
  const place = (name: string, { day, swap }: Target) => {
    const added = { name, minutes: 90 };
    setDays((all) =>
      all.map((d) =>
        d.day !== day
          ? d
          : {
              ...d,
              stops: swap
                ? d.stops.map((s) => (s.name === swap ? added : s))
                : [...d.stops, added],
            },
      ),
    );
    remove(name);
    setDone(
      swap
        ? `${name}換掉了第 ${day} 天的${swap}，${swap}在垃圾桶`
        : `${name}加到第 ${day} 天了`,
    );
  };
  return { unplaced, days, done, remove, place };
}

/** The trip page around it, with the days underneath. */
function TripAround({
  done,
  days,
  children,
  dayAction,
  stopAction,
}: {
  done: string;
  days: MockDay[];
  children: ReactNode;
  dayAction?: (day: MockDay) => ReactNode;
  stopAction?: (day: MockDay, stop: MockStop) => ReactNode;
}) {
  return (
    <main className="min-h-screen bg-background px-4 py-6 text-foreground sm:py-12">
      <div className="mx-auto max-w-3xl space-y-4">
        <h1 className="text-2xl font-semibold">東京 3 天</h1>
        {children}
        <p role="status" className="text-sm text-muted-foreground empty:hidden">
          {done}
        </p>
        <div>
          {days.map((day) => (
            <DayCard key={day.day} day={day.day} theme={day.theme}>
              {day.stops.map((stop, i) => (
                <StopItem
                  key={stop.name}
                  index={i + 1}
                  name={stop.name}
                  durationMinutes={stop.minutes}
                  fixed={stop.fixed}
                  extra={stopAction?.(day, stop)}
                />
              ))}
              {dayAction?.(day)}
            </DayCard>
          ))}
        </div>
      </div>
    </main>
  );
}

function RemoveButton({
  name,
  onClick,
}: {
  name: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      shape="round"
      aria-label={`從清單移除${name}`}
      onClick={onClick}
      className="size-11 shrink-0 sm:size-8"
    >
      <X />
    </Button>
  );
}

function Place({ place, action }: { place: Unplaced; action: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{place.name}</p>
        <p className="text-xs text-muted-foreground">{place.reason}</p>
      </div>
      {action}
    </div>
  );
}

/** Pick a day, then the end of it or one of its sights to swap out. */
function TargetPicker({
  days,
  onPick,
  onCancel,
}: {
  days: MockDay[];
  onPick: (target: Target) => void;
  onCancel: () => void;
}) {
  const [day, setDay] = useState(days[0]);
  const [swap, setSwap] = useState("");
  return (
    <div className="space-y-3 pt-3">
      <ToggleGroup
        type="single"
        shape="segment"
        aria-label="哪一天"
        value={String(day.day)}
        onValueChange={(next) => {
          const picked = days.find((d) => String(d.day) === next);
          if (!picked) return;
          setDay(picked);
          setSwap("");
        }}
      >
        {days.map((d) => (
          <ToggleGroupItem
            key={d.day}
            value={String(d.day)}
            className="min-h-11 px-3 sm:min-h-0"
          >
            第 {d.day} 天
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <ToggleGroup
        type="single"
        aria-label="加入或換掉"
        value={swap || "end"}
        onValueChange={(next) => next && setSwap(next === "end" ? "" : next)}
        className="flex-wrap"
      >
        <ToggleGroupItem value="end" className="min-h-11 sm:min-h-0">
          加在最後
        </ToggleGroupItem>
        {day.stops
          .filter((s) => !s.fixed)
          .map((s) => (
            <ToggleGroupItem
              key={s.name}
              value={s.name}
              className="min-h-11 sm:min-h-0"
            >
              換掉{s.name}
            </ToggleGroupItem>
          ))}
      </ToggleGroup>
      <div className="flex gap-2">
        <Button
          onClick={() => onPick({ day: day.day, swap: swap || undefined })}
          className="h-11 sm:h-10"
        >
          {swap ? "換掉" : "加入"}
        </Button>
        <Button variant="ghost" onClick={onCancel} className="h-11 sm:h-10">
          取消
        </Button>
      </div>
    </div>
  );
}

/** A: a card above the days; a place opens its choices right in the list. */
export function UnplacedList() {
  const { unplaced, days, done, remove, place } = useTrip();
  const [open, setOpen] = useState("");
  return (
    <TripAround done={done} days={days}>
      {unplaced.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>還沒排進去</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-4">
              {unplaced.map((u) => (
                <li key={u.name}>
                  <Place
                    place={u}
                    action={
                      !u.canAdd ? (
                        <RemoveButton
                          name={u.name}
                          onClick={() => remove(u.name)}
                        />
                      ) : (
                        open !== u.name && (
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`排進行程：${u.name}`}
                            onClick={() => setOpen(u.name)}
                            className="h-11 shrink-0 sm:h-8"
                          >
                            排進行程
                          </Button>
                        )
                      )
                    }
                  />
                  {open === u.name && (
                    <TargetPicker
                      days={days}
                      onPick={(target) => {
                        place(u.name, target);
                        setOpen("");
                      }}
                      onCancel={() => setOpen("")}
                    />
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </TripAround>
  );
}

/** B: one line above the days; everything else is in a dialog. */
export function UnplacedDialog() {
  const { unplaced, days, done, remove, place } = useTrip();
  const [shown, setShown] = useState(false);
  const [picking, setPicking] = useState("");
  const close = useCallback(() => {
    setShown(false);
    setPicking("");
  }, []);
  return (
    <TripAround done={done} days={days}>
      {unplaced.length > 0 && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {unplaced.length} 個想去的地方還沒排進去
          </p>
          <Button
            variant="link"
            onClick={() => setShown(true)}
            className="min-h-11 min-w-11 sm:min-h-0"
          >
            查看
          </Button>
        </div>
      )}
      {shown && (
        <ResponsiveDialog label="還沒排進去" onClose={close}>
          <div className="space-y-4 p-5 text-foreground">
            <h2 className="text-base font-semibold">
              {picking ? `${picking}排在哪裡？` : "還沒排進去"}
            </h2>
            {picking ? (
              <TargetPicker
                days={days}
                onPick={(target) => {
                  place(picking, target);
                  close();
                }}
                onCancel={() => setPicking("")}
              />
            ) : (
              unplaced.map((u) => (
                <Place
                  key={u.name}
                  place={u}
                  action={
                    u.canAdd ? (
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`排進行程：${u.name}`}
                        onClick={() => setPicking(u.name)}
                        className="h-11 shrink-0 sm:h-8"
                      >
                        排進行程
                      </Button>
                    ) : (
                      <RemoveButton
                        name={u.name}
                        onClick={() => remove(u.name)}
                      />
                    )
                  }
                />
              ))
            )}
          </div>
        </ResponsiveDialog>
      )}
    </TripAround>
  );
}

/** C: pick a place, then where it goes on the days themselves. */
export function UnplacedOnDays() {
  const { unplaced, days, done, remove, place } = useTrip();
  const [picked, setPicked] = useState("");
  const put = (target: Target) => {
    place(picked, target);
    setPicked("");
  };
  return (
    <TripAround
      done={done}
      days={days}
      dayAction={(day) =>
        picked && (
          <Button
            variant="outline"
            onClick={() => put({ day: day.day })}
            className="h-11 sm:h-10"
          >
            把{picked}加在第 {day.day} 天
          </Button>
        )
      }
      stopAction={(day, stop) =>
        picked &&
        !stop.fixed && (
          <Button
            variant="outline"
            size="sm"
            aria-label={`換掉這個：${stop.name}`}
            onClick={() => put({ day: day.day, swap: stop.name })}
            className="mt-1 h-11 self-start sm:h-8"
          >
            換掉這個
          </Button>
        )
      }
    >
      {unplaced.length > 0 && (
        <Card
          className={picked ? "sticky top-2 z-10" : undefined}
          size={picked ? "sm" : "default"}
        >
          <CardContent>
            {picked ? (
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm">
                  <span className="font-medium">{picked}</span>
                  要放哪裡？在下面的行程選
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setPicked("")}
                  className="h-11 shrink-0 sm:h-8"
                >
                  取消
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <h2 className="text-base font-semibold">還沒排進去</h2>
                {unplaced.map((u) => (
                  <Place
                    key={u.name}
                    place={u}
                    action={
                      u.canAdd ? (
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`選位置：${u.name}`}
                          onClick={() => setPicked(u.name)}
                          className="h-11 shrink-0 sm:h-8"
                        >
                          選位置
                        </Button>
                      ) : (
                        <RemoveButton
                          name={u.name}
                          onClick={() => remove(u.name)}
                        />
                      )
                    }
                  />
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </TripAround>
  );
}
