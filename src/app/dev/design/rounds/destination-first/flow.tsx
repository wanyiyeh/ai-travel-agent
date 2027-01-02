"use client";

import { useState, type ReactNode } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { X } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

import {
  DESTINATIONS,
  SCENARIOS,
  findPlaces,
  placeById,
  recommendedIn,
  type MockPlace,
  type Pick,
  type Scenario,
  type Unmatched,
} from "./data";

// Steps 1 to 3 of the destination-first form (#805): where and when, picking
// places, checking them. The round compares only how the recommendations are
// grouped, so everything else is shared and the list comes in as a prop.

export type ListProps = {
  places: MockPlace[];
  picked: Set<string>;
  onToggle: (id: string) => void;
};

const GAPS = {
  fill: { label: "補滿", desc: "剩下的時間由我們排景點和三餐" },
  leave: { label: "留白", desc: "只排你選的地方，三餐留空自己選" },
};

const DAY_MS = 24 * 60 * 60 * 1000;

function tripDays(start: string, end: string): number {
  const days = (Date.parse(end) - Date.parse(start)) / DAY_MS + 1;
  return Number.isFinite(days) && days > 0 ? days : 0;
}

/** The picks that don't fit: 一定要去 is placed first, then in picked order. */
function roomFor(picks: Pick[], days: number, closed: Set<string>) {
  const open = picks.filter((pick) => !closed.has(pick.id));
  const ordered = [
    ...open.filter((pick) => pick.must),
    ...open.filter((pick) => !pick.must),
  ];
  const left = new Set<string>();
  let used = 0;
  let needed = 0;
  for (const { id } of ordered) {
    const share = placeById.get(id)?.days ?? 0;
    needed += share;
    if (used + share > days) left.add(id);
    else used += share;
  }
  return { needed: Math.ceil(needed * 2) / 2, left };
}

function Heading({ children }: { children: ReactNode }) {
  return <h2 className="text-base font-semibold">{children}</h2>;
}

/** One place. The checkbox covers the row, so all of it can be tapped. */
export function PlaceRow({
  place,
  detail,
  picked,
  onToggle,
}: {
  place: MockPlace;
  /** Shown after the blurb, unless the place takes the whole day. */
  detail: string;
  picked: boolean;
  onToggle: (id: string) => void;
}) {
  return (
    <li className="relative flex min-h-14 items-center gap-4 py-2.5 has-focus-visible:ring-2 has-focus-visible:ring-ring">
      <input
        type="checkbox"
        aria-label={place.name}
        aria-describedby={`about-${place.id}`}
        checked={picked}
        onChange={() => onToggle(place.id)}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-sm font-medium">{place.name}</p>
        <p
          id={`about-${place.id}`}
          className="text-xs leading-relaxed text-pretty text-muted-foreground"
        >
          {place.blurb}
          <span className="whitespace-nowrap">
            {place.days >= 1 ? "・要一整天" : `・${detail}`}
          </span>
        </p>
      </div>
      <span
        aria-hidden
        className={cn(
          "w-14 shrink-0 text-right text-xs",
          picked ? "font-medium" : "text-muted-foreground",
        )}
      >
        {picked ? "已選" : "加入"}
      </span>
    </li>
  );
}

/** Rows with the first few shown; the rest open in place. */
export function PlaceRows({
  places,
  first,
  detail,
  picked,
  onToggle,
  name,
}: ListProps & {
  first: number;
  detail: (place: MockPlace) => string;
  /** What the rows are, for the button that opens the rest. */
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const shown = open ? places : places.slice(0, first);
  const rest = places.length - first;
  return (
    <div>
      <ul className="divide-y divide-border">
        {shown.map((place) => (
          <PlaceRow
            key={place.id}
            place={place}
            detail={detail(place)}
            picked={picked.has(place.id)}
            onToggle={onToggle}
          />
        ))}
      </ul>
      {rest > 0 && (
        <Button
          variant="link"
          aria-expanded={open}
          aria-label={open ? `收起${name}` : `再看 ${rest} 個${name}`}
          onClick={() => setOpen(!open)}
          className="min-h-11 sm:min-h-8"
        >
          {open ? "收起" : `再看 ${rest} 個`}
        </Button>
      )}
    </div>
  );
}

function Destination({
  city,
  hasPicks,
  onChange,
}: {
  city: string;
  hasPicks: boolean;
  onChange: (city: string) => void;
}) {
  const [text, setText] = useState(city);
  const [next, setNext] = useState<string | null>(null);
  const typed = text.trim();
  const matches = DESTINATIONS.filter((d) => typed && d.city.includes(typed));
  const choose = (chosen: string) => {
    if (hasPicks && chosen !== city) {
      setNext(chosen);
      return;
    }
    setText(chosen);
    onChange(chosen);
  };
  return (
    <div className="space-y-2">
      <Field>
        <FieldLabel htmlFor="destination">目的地</FieldLabel>
        <Input
          id="destination"
          value={text}
          autoComplete="off"
          placeholder="例：東京"
          onChange={(e) => {
            setText(e.target.value);
            setNext(null);
          }}
          className="h-11 sm:h-10"
        />
      </Field>
      {typed !== city && typed && !next && (
        <div aria-live="polite">
          {matches.map((d) => (
            <Button
              key={d.city}
              variant="outline"
              onClick={() => choose(d.city)}
              className="h-11 w-full justify-start"
            >
              {d.city}
              <span className="text-xs font-normal text-muted-foreground">
                {d.country}・{d.airports}機場
              </span>
            </Button>
          ))}
          {matches.length === 0 && (
            <p className="text-xs text-muted-foreground">
              找不到「{typed}」。示範只有東京和高松
            </p>
          )}
        </div>
      )}
      {next && (
        <Alert variant="warning">
          <AlertTitle>改去{next}，已選的地方會移除</AlertTitle>
          <AlertDescription className="flex gap-2 pt-2">
            <Button
              variant="outline"
              className="h-11 sm:h-10"
              onClick={() => {
                setText(next);
                setNext(null);
                onChange(next);
              }}
            >
              改去{next}
            </Button>
            <Button
              variant="ghost"
              className="h-11 sm:h-10"
              onClick={() => {
                setText(city);
                setNext(null);
              }}
            >
              留在{city}
            </Button>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function Flights() {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <Button
        variant="link"
        onClick={() => setOpen(true)}
        className="min-h-11 sm:min-h-8"
      >
        已經買機票了？填航班時間
      </Button>
    );
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel htmlFor="arrive">去程抵達</FieldLabel>
          <Input id="arrive" type="time" className="h-11 sm:h-10" />
        </Field>
        <Field>
          <FieldLabel htmlFor="leave">回程起飛</FieldLabel>
          <Input id="leave" type="time" className="h-11 sm:h-10" />
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">
        只影響第一天和最後一天，之後再補也可以
      </p>
    </div>
  );
}

/** Search one place, or paste a list. Shows what each name was matched to. */
function PlaceSearch({
  city,
  picked,
  unmatched,
  onToggle,
  onAdd,
  onUnmatchedChange,
}: {
  city: string;
  picked: Set<string>;
  unmatched: Unmatched[];
  onToggle: (id: string) => void;
  onAdd: (ids: string[]) => void;
  onUnmatchedChange: (unmatched: Unmatched[]) => void;
}) {
  const [text, setText] = useState("");
  const [added, setAdded] = useState("");
  const typed = text.trim();
  const results = findPlaces(city, typed);

  const addNames = (names: string[]) => {
    const found: MockPlace[] = [];
    const open: Unmatched[] = [];
    for (const name of names) {
      const options = findPlaces(city, name);
      if (options.length === 1) found.push(options[0]);
      else open.push({ typed: name, options: options.map((p) => p.id) });
    }
    onAdd(found.map((place) => place.id));
    const fresh = open.filter(
      (item) => !unmatched.some((u) => u.typed === item.typed),
    );
    onUnmatchedChange([...unmatched, ...fresh]);
    setAdded(
      found.length
        ? `加入了${found.map((place) => place.name).join("、")}`
        : "",
    );
    setText("");
  };
  const split = (value: string) => [
    ...new Set(
      value
        .split(/[\n、,，;；]/)
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  ];
  const settle = (item: Unmatched, id?: string) => {
    if (id) onAdd([id]);
    onUnmatchedChange(unmatched.filter((u) => u !== item));
  };

  return (
    <div className="space-y-3">
      <Field>
        <FieldLabel htmlFor="search">搜尋，或貼上整份清單</FieldLabel>
        <Input
          id="search"
          value={text}
          autoComplete="off"
          enterKeyHint="done"
          placeholder={city === "東京" ? "例：晴空塔" : "例：栗林公園"}
          onChange={(e) => {
            setText(e.target.value);
            setAdded("");
          }}
          onPaste={(e) => {
            const names = split(e.clipboardData.getData("text"));
            if (names.length < 2) return;
            e.preventDefault();
            addNames(names);
          }}
          onKeyDown={(e) => {
            // Enter also confirms a word while typing Chinese.
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            const names = split(text);
            if (names.length > 1 || results.length === 1) addNames(names);
          }}
          className="h-11 sm:h-10"
        />
      </Field>
      <div aria-live="polite" className="empty:hidden">
        {typed && results.length === 0 && (
          <p className="text-xs text-muted-foreground">
            {city}找不到「{typed}」，換個名稱試試
          </p>
        )}
        {typed && results.length > 1 && (
          <p className="text-xs text-muted-foreground">
            有 {results.length} 個，選你要去的
          </p>
        )}
        {!typed && added && (
          <p className="text-xs text-muted-foreground">{added}</p>
        )}
      </div>
      {results.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border px-3">
          {results.slice(0, 5).map((place) => (
            <PlaceRow
              key={place.id}
              place={place}
              detail={place.area}
              picked={picked.has(place.id)}
              onToggle={onToggle}
            />
          ))}
        </ul>
      )}
      {unmatched.map((item) => (
        <Alert key={item.typed} variant="warning">
          <AlertTitle>
            {item.options.length
              ? `「${item.typed}」有 ${item.options.length} 個，要去哪一個？`
              : `找不到「${item.typed}」`}
          </AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-2 pt-2">
            {item.options.map((id) => {
              const place = placeById.get(id);
              return (
                place && (
                  <Button
                    key={id}
                    variant="outline"
                    onClick={() => settle(item, id)}
                    className="h-11 sm:h-10"
                  >
                    {place.name}
                    <span className="text-xs font-normal text-muted-foreground">
                      {place.area}
                    </span>
                  </Button>
                )
              );
            })}
            {item.options.length === 0 && (
              <Button
                variant="outline"
                onClick={() => {
                  settle(item);
                  setText(item.typed);
                  document.getElementById("search")?.focus();
                }}
                className="h-11 sm:h-10"
              >
                改名稱再找
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => settle(item)}
              className="h-11 sm:h-10"
            >
              不用了
            </Button>
          </AlertDescription>
        </Alert>
      ))}
    </div>
  );
}

/** Step 3: what was picked, whether it fits, and the one main button. */
function Confirm({
  picks,
  days,
  start,
  end,
  waiting,
  onChange,
}: {
  picks: Pick[];
  days: number;
  start: string;
  end: string;
  /** Names still without a place. */
  waiting: number;
  onChange: (picks: Pick[]) => void;
}) {
  const [gaps, setGaps] = useState<keyof typeof GAPS>("fill");
  const [done, setDone] = useState(false);
  const closed = new Set(
    picks
      .filter(({ id }) => {
        const until = placeById.get(id)?.closedUntil;
        return until !== undefined && end <= until && start <= end;
      })
      .map(({ id }) => id),
  );
  const { needed, left } = roomFor(picks, days, closed);
  const any = picks.length > 0;

  return (
    <section
      id="confirm"
      className="flex scroll-mt-4 flex-col gap-4 rounded-xl border border-border bg-card p-5 lg:max-h-[calc(100vh-3rem)]"
    >
      {any ? (
        <>
          <div className="space-y-1">
            <Heading>已選 {picks.length} 個地方</Heading>
            <p
              role="status"
              className={cn(
                "text-sm tabular-nums",
                left.size ? "text-warning" : "text-muted-foreground",
              )}
            >
              {left.size
                ? `大約要 ${needed} 天，你有 ${days} 天，會有 ${left.size} 個排不下。標「一定要去」的會先排`
                : `大約要 ${needed} 天，你有 ${days} 天，排得下`}
            </p>
          </div>
          {/* Only the list scrolls on desktop, so the button stays in view. */}
          <ul
            aria-label="已選的地方"
            className="min-h-0 divide-y divide-border lg:overflow-y-auto"
          >
            {picks.map((pick) => {
              const place = placeById.get(pick.id);
              if (!place) return null;
              const problem = closed.has(pick.id)
                ? "你去的那幾天都沒開"
                : (place.tooFar ?? (left.has(pick.id) ? "可能排不下" : null));
              return (
                <li key={pick.id} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-medium">{place.name}</p>
                    <p
                      className={cn(
                        "text-xs",
                        problem ? "text-warning" : "text-muted-foreground",
                      )}
                    >
                      {problem ?? place.area}
                    </p>
                  </div>
                  {!closed.has(pick.id) && (
                    <Toggle
                      shape="chip"
                      pressed={pick.must}
                      aria-label={`${place.name}一定要去`}
                      onPressedChange={(must) =>
                        onChange(
                          picks.map((p) =>
                            p.id === pick.id ? { ...p, must } : p,
                          ),
                        )
                      }
                      className="min-h-11 shrink-0 sm:min-h-8"
                    >
                      一定要去
                    </Toggle>
                  )}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    shape="round"
                    aria-label={`移除${place.name}`}
                    onClick={() =>
                      onChange(picks.filter((p) => p.id !== pick.id))
                    }
                    className="size-11 sm:size-8"
                  >
                    <X />
                  </Button>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-xs text-muted-foreground">空檔</span>
            <ToggleGroup
              type="single"
              shape="segment"
              aria-label="空檔"
              value={gaps}
              onValueChange={(next) =>
                next && setGaps(next as keyof typeof GAPS)
              }
            >
              {Object.entries(GAPS).map(([value, { label }]) => (
                <ToggleGroupItem
                  key={value}
                  value={value}
                  className="min-h-11 min-w-16 sm:min-h-0"
                >
                  {label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <span className="text-xs text-muted-foreground" aria-live="polite">
              {GAPS[gaps].desc}
            </span>
          </div>
        </>
      ) : (
        <div className="space-y-1">
          <Heading>不挑也可以</Heading>
          <p className="text-sm text-muted-foreground">
            我們會排好每天的景點、三餐和住宿，之後都能改
          </p>
        </div>
      )}
      <div className="space-y-2">
        {waiting > 0 && (
          <p className="text-xs text-warning">
            還有 {waiting} 個名稱沒對到地點，產生時會略過
          </p>
        )}
        <Button
          size="lg"
          disabled={!days}
          onClick={() => setDone(true)}
          className="w-full"
        >
          {any ? "產生行程" : "直接幫我排好"}
        </Button>
        {done && (
          <p role="status" className="text-xs text-muted-foreground">
            示範到這裡，正式版會從這一步開始產生
          </p>
        )}
      </div>
    </section>
  );
}

function Steps({
  scenario,
  List,
}: {
  scenario: Scenario;
  List: (props: ListProps) => ReactNode;
}) {
  const [city, setCity] = useState(scenario.city);
  const [start, setStart] = useState("2027-03-24");
  const [end, setEnd] = useState("2027-03-28");
  const [picks, setPicks] = useState(scenario.picks);
  const [unmatched, setUnmatched] = useState(scenario.unmatched);

  const days = tripDays(start, end);
  const picked = new Set(picks.map((pick) => pick.id));
  const places = recommendedIn(city);
  const add = (ids: string[]) =>
    setPicks((now) => [
      ...now,
      ...[...new Set(ids)]
        .filter((id) => !now.some((pick) => pick.id === id))
        .map((id) => ({ id, must: false })),
    ]);
  const toggle = (id: string) =>
    picked.has(id)
      ? setPicks(picks.filter((pick) => pick.id !== id))
      : add([id]);

  return (
    <div
      className={cn(
        "grid gap-8",
        city ? "lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start" : "max-w-xl",
      )}
    >
      <div className="min-w-0 space-y-10">
        <section className="space-y-4">
          <Heading>去哪裡、哪幾天</Heading>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Destination
                city={city}
                hasPicks={picks.length > 0 || unmatched.length > 0}
                onChange={(next) => {
                  setCity(next);
                  if (next === city) return;
                  setPicks([]);
                  setUnmatched([]);
                }}
              />
            </div>
            <Field>
              <FieldLabel htmlFor="start">出發</FieldLabel>
              <Input
                id="start"
                type="date"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                className="h-11 sm:h-10"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="end">回程</FieldLabel>
              <Input
                id="end"
                type="date"
                value={end}
                aria-invalid={!days}
                onChange={(e) => setEnd(e.target.value)}
                className="h-11 sm:h-10"
              />
              {!days && (
                <FieldError className="text-xs">
                  回程要在出發當天或之後
                </FieldError>
              )}
            </Field>
          </div>
          <Flights />
        </section>

        {city && (
          <section className="space-y-5">
            <Heading>想去哪些地方（選填）</Heading>
            <PlaceSearch
              key={city}
              city={city}
              picked={picked}
              unmatched={unmatched}
              onToggle={toggle}
              onAdd={add}
              onUnmatchedChange={setUnmatched}
            />
            {places.length > 0 ? (
              <List places={places} picked={picked} onToggle={toggle} />
            ) : (
              <p className="text-sm text-muted-foreground">
                {city}還沒有推薦清單，可以用上面的搜尋加入想去的地方
              </p>
            )}
            {/* Sticks to the screen until the list ends, where step 3 begins. */}
            {picks.length > 0 && (
              <div className="sticky bottom-0 -mx-4 flex items-center justify-between gap-3 border-t border-border bg-background px-4 py-2 lg:hidden">
                <span className="text-sm tabular-nums">
                  已選 {picks.length} 個地方
                </span>
                <Button
                  variant="outline"
                  className="h-11"
                  onClick={() =>
                    document.getElementById("confirm")?.scrollIntoView()
                  }
                >
                  看已選的
                </Button>
              </div>
            )}
          </section>
        )}
      </div>

      {city && (
        <div className="min-w-0 lg:sticky lg:top-6">
          <Confirm
            picks={picks}
            days={days}
            start={start}
            end={end}
            waiting={unmatched.length}
            onChange={setPicks}
          />
        </div>
      )}
    </div>
  );
}

/** The page around the steps, with a switch between the states to look at. */
export function DestinationFirst({
  List,
}: {
  List: (props: ListProps) => ReactNode;
}) {
  const [id, setId] = useState(SCENARIOS[0].id);
  const scenario = SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
  return (
    <main className="min-h-screen bg-background px-4 py-6 text-foreground sm:py-10">
      <div className="mx-auto max-w-5xl space-y-8">
        <div className="space-y-2 rounded-lg border border-border p-3">
          <p className="text-xs text-muted-foreground">
            示範用：切換情境。營業、車程、所需天數都是假資料
          </p>
          <ToggleGroup
            type="single"
            shape="chip"
            aria-label="示範情境"
            value={id}
            onValueChange={(next) => next && setId(next)}
          >
            {SCENARIOS.map((s) => (
              <ToggleGroupItem
                key={s.id}
                value={s.id}
                className="min-h-11 sm:min-h-0"
              >
                {s.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <h1 className="text-2xl font-semibold">規劃行程</h1>
        <Steps key={id} scenario={scenario} List={List} />
      </div>
    </main>
  );
}
