"use client";

import { Fragment, useEffect, useRef, useState } from "react";

import styles from "./status.module.css";
import {
  type Deviation,
  type Importance,
  type Round,
  type Variant,
  type WalkStep,
  type Width,
  widthsOf,
} from "./types";
import {
  bestForTask,
  cost,
  type Device,
  IMPORTANCE_LABEL,
  sortTasks,
  type Total,
  totals,
  WEIGHT,
} from "./walk-score";

type Mode = "widths" | "all" | "walk";

// The board uses only the project's neutral tokens, never its brand color, so
// it does not color the judgement of the variants it shows. Muted text sits on
// the page or card background only, where it has enough contrast. Each variant
// renders in an iframe at its true width, so media queries behave exactly as on
// a real device, then is scaled to fit.

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function Frame({
  src,
  w,
  scale,
  title,
}: {
  src: string;
  w: Width;
  scale: number;
  title: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{w.label}</span>
      <div
        className="overflow-hidden rounded-md border border-border bg-card shadow-sm"
        style={{ width: w.width * scale, height: w.height * scale }}
      >
        <iframe
          src={src}
          title={title}
          loading="lazy"
          className="origin-top-left border-0"
          style={{
            width: w.width,
            height: w.height,
            transform: `scale(${scale})`,
          }}
        />
      </div>
    </div>
  );
}

// Walkthrough: how each task is done in each variant, desktop and mobile, so
// structure variants can be compared on the same tasks instead of by feel.
// The verdict (fewest weighted steps) comes first; scoring is in walk-score.ts.

const DEVICES: { key: Device; label: string }[] = [
  { key: "desktop", label: "桌機" },
  { key: "mobile", label: "手機" },
];

// Stars = scoring weight (key 3, common 2, rare 1), so the count is the multiplier.
function Stars({ importance }: { importance: Importance }) {
  const n = WEIGHT[importance];
  return (
    <span
      role="img"
      className="tracking-wide"
      aria-label={`重要性：${IMPORTANCE_LABEL[importance]}（${n} 顆星）`}
    >
      <span aria-hidden className="text-foreground">
        {"★".repeat(n)}
      </span>
      <span aria-hidden className={styles.faint}>
        {"★".repeat(3 - n)}
      </span>
    </span>
  );
}

const DEVIATION: Record<
  Deviation["level"],
  { label: string; style: string; order: number }
> = {
  violation: {
    label: "違反",
    style: styles.bad,
    order: 0,
  },
  exception: {
    label: "例外成立",
    style: styles.caution,
    order: 1,
  },
  deferred: {
    label: "原型略過",
    style: "bg-muted text-foreground",
    order: 2,
  },
};

// "best": fewest steps for this task. "other": another variant won, so this
// one is dimmed. "plain": no winner to show (single variant or all tied).
type StepState = "best" | "other" | "plain";

function Steps({ step, state }: { step?: WalkStep; state: StepState }) {
  if (!step) return <span className="text-muted-foreground">未走查</span>;
  const c = cost(step);
  const count =
    c === null
      ? `${styles.badText} font-semibold`
      : state === "best"
        ? "font-semibold text-foreground"
        : state === "other"
          ? "text-muted-foreground"
          : "font-semibold";
  return (
    <div className="py-1">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className={`tabular-nums ${count}`}>
          {step.steps === null ? "做不到" : `${step.steps} 步`}
        </span>
        {step.hard ? (
          <span className={`rounded-sm px-1 text-xs ${styles.caution}`}>
            吃力 +1
          </span>
        ) : null}
        {state === "best" ? (
          <span className={`text-xs font-semibold ${styles.goodText}`}>
            ✓ 最少
          </span>
        ) : null}
      </div>
      <p
        className={
          state === "other" ? "text-muted-foreground" : "text-muted-foreground"
        }
      >
        {step.note}
      </p>
    </div>
  );
}

function WalkTable({ round, only }: { round: Round; only?: Variant }) {
  const tasks = sortTasks(round.tasks ?? []);
  const variants = only ? [only] : round.variants;
  if (!tasks.length) {
    return (
      <p className="text-sm text-muted-foreground">
        這一輪還沒有走查任務（registry.ts 的 tasks）。
      </p>
    );
  }
  const compare = variants.length > 1;
  const label = (id: string) => tasks.find((t) => t.id === id)?.label ?? id;
  const name = (id: string) => {
    const v = round.variants.find((x) => x.id === id);
    return v ? `${v.id.toUpperCase()}・${v.label}` : id;
  };
  const total = Object.fromEntries(
    DEVICES.map((d) => [
      d.key,
      Object.fromEntries(totals(round, d.key).map((t) => [t.id, t])),
    ]),
  ) as Record<Device, Record<string, Total>>;
  const winners = (d: Device) =>
    Object.values(total[d]).filter((t) => t.rank === 1);
  const keyTasks = tasks.filter((t) => t.importance === "key");
  const stepState = (task: string, d: Device, id: string): StepState => {
    if (!compare) return "plain";
    const best = bestForTask(round, task, d);
    if (!best.size) return "plain";
    return best.has(id) ? "best" : "other";
  };

  const th =
    "border-b border-border px-3 py-2 text-left align-bottom font-semibold";
  const td = "border-b border-border px-3 py-2 align-top";
  const rowHead = `${td} text-left font-medium`;

  return (
    <div className="flex flex-col gap-3">
      {compare ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {DEVICES.map((d) => (
            <section
              key={d.key}
              className="rounded-md border border-border bg-card p-3 text-sm"
            >
              <h3 className="text-muted-foreground">{d.label}・路徑最短</h3>
              <p className="mt-1 text-base font-semibold">
                {winners(d.key)
                  .map((w) => name(w.id))
                  .join("、")}
              </p>
              <p className="text-muted-foreground">
                加權 {winners(d.key)[0]?.weighted} 步
                {winners(d.key)[0]?.missing
                  ? `，${winners(d.key)[0].missing} 項做不到`
                  : ""}
              </p>
              {keyTasks.map((t) => {
                const best = bestForTask(round, t.id, d.key);
                return (
                  <p key={t.id} className="mt-1 text-muted-foreground">
                    關鍵「{t.label}」最少：
                    {best.size
                      ? [...best].map(name).join("、")
                      : "各款相同或無法比較"}
                  </p>
                );
              })}
            </section>
          ))}
        </div>
      ) : null}

      <div
        className="overflow-x-auto rounded-md border border-border bg-card"
        tabIndex={0}
        role="group"
        aria-label="走查比較表"
      >
        <table className="w-full min-w-160 border-collapse text-sm">
          <thead>
            <tr>
              <th className={`${th} w-56`}>任務</th>
              {variants.map((v) => (
                <th key={v.id} className={th}>
                  {v.id.toUpperCase()}・{v.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DEVICES.map((d) => (
              <tr key={d.key}>
                <th scope="row" className={rowHead}>
                  {d.label}加權步數
                  <span className="block text-xs font-normal text-muted-foreground">
                    ★★★ ×3、★★ ×2、★ ×1
                  </span>
                </th>
                {variants.map((v) => {
                  const t = total[d.key][v.id];
                  const win = compare && t.rank === 1;
                  return (
                    <td key={v.id} className={td}>
                      <span
                        className={`text-lg font-semibold tabular-nums ${win ? styles.goodText : ""}`}
                      >
                        {t.weighted}
                      </span>
                      {compare ? (
                        <span
                          className={`ml-2 text-xs ${win ? `font-semibold ${styles.goodText}` : "text-muted-foreground"}`}
                        >
                          {win ? "最短" : `第 ${t.rank} 名`}
                        </span>
                      ) : null}
                      <span className="block text-xs text-muted-foreground">
                        其中關鍵 {t.key}
                        {t.missing ? `；${t.missing} 項做不到` : ""}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
            {tasks.map((t) => (
              <tr key={t.id}>
                <th scope="row" className={rowHead}>
                  {t.label}
                  <span className="mt-1 flex items-baseline gap-2 text-xs font-normal">
                    <Stars importance={t.importance} />
                    {t.importanceBy === "user" ? (
                      <span className="text-muted-foreground">使用者指定</span>
                    ) : null}
                  </span>
                </th>
                {variants.map((v) => {
                  const w = v.walk?.[t.id];
                  return (
                    <td key={v.id} className={td}>
                      <dl className={`grid gap-x-2 gap-y-1 ${styles.pair}`}>
                        {DEVICES.map((d) => (
                          <Fragment key={d.key}>
                            <dt className="py-1 text-muted-foreground">
                              {d.label}
                            </dt>
                            <dd>
                              <Steps
                                step={w?.[d.key]}
                                state={stepState(t.id, d.key, v.id)}
                              />
                            </dd>
                          </Fragment>
                        ))}
                      </dl>
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <th scope="row" className={rowHead}>
                手機直接可見
              </th>
              {variants.map((v) => (
                <td key={v.id} className={td}>
                  {v.mobile?.visible.map(label).join("、") || "—"}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row" className={rowHead}>
                手機收合或往後
              </th>
              {variants.map((v) => (
                <td key={v.id} className={td}>
                  {v.mobile?.collapsed.map(label).join("、") || "—"}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row" className={rowHead}>
                偏離原則
              </th>
              {variants.map((v) => (
                <td key={v.id} className={td}>
                  {v.deviations?.length ? (
                    <ul className="flex flex-col gap-1">
                      {[...v.deviations]
                        .sort(
                          (a, b) =>
                            DEVIATION[a.level].order - DEVIATION[b.level].order,
                        )
                        .map((d) => (
                          <li key={d.text}>
                            <span
                              className={`mr-1 rounded-sm px-1 text-xs ${DEVIATION[d.level].style}`}
                            >
                              {DEVIATION[d.level].label}
                            </span>
                            {d.text}
                          </li>
                        ))}
                    </ul>
                  ) : (
                    "無"
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        計分：每次點擊、切換、展開、下拉選擇或捲出首屏算 1
        步；「吃力」（要目測對照或資訊不全）多算 1
        步；乘上星數後加總。先比做不到的項數，再比加權步數。標「✓
        最少」的是該任務最少步的版本，其他版本的步數變淡（全部相同時不標）。
      </p>
    </div>
  );
}

export type BoardView = { v?: string; mode?: string; w?: string };

export function Board({
  round,
  initial,
}: {
  round: Round;
  initial: BoardView;
}) {
  const widths = widthsOf(round);
  // One width: the variants fit side by side, so start there.
  const fallback: Mode = widths.length === 1 ? "all" : "widths";
  const [mode, setMode] = useState<Mode>(
    initial.mode === "all" ||
      initial.mode === "walk" ||
      initial.mode === "widths"
      ? initial.mode
      : fallback,
  );
  const [active, setActive] = useState(
    round.variants.some((x) => x.id === initial.v)
      ? (initial.v as string)
      : (round.variants[0]?.id ?? ""),
  );
  const [allWidth, setAllWidth] = useState(
    widths.find((x) => x.width === Number(initial.w))?.width ?? widths[0].width,
  );
  const [areaRef, area] = useWidth<HTMLDivElement>();

  // Remember the view in the query string (?v=&mode=&w=) so a reload or a shared link keeps it.
  useEffect(() => {
    const q = new URLSearchParams({ v: active, mode, w: String(allWidth) });
    window.history.replaceState(null, "", `?${q}`);
  }, [active, mode, allWidth]);

  // ← / → switch variant.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const i = round.variants.findIndex((x) => x.id === active);
      const next =
        round.variants[
          (i + (e.key === "ArrowRight" ? 1 : -1) + round.variants.length) %
            round.variants.length
        ];
      if (next) setActive(next.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, round.variants]);

  const src = (id: string) =>
    `/dev/design/rounds/frame/${round.topic}/${round.round}/${id}`;
  const gap = 16;
  const sum = widths.reduce((s, w) => s + w.width, 0);
  const rowScale = area
    ? Math.min(1, (area - gap * (widths.length - 1)) / sum)
    : 0;
  const one = widths.find((w) => w.width === allWidth) ?? widths[0];
  const cols =
    one.width >= 1000
      ? Math.min(2, round.variants.length)
      : Math.min(4, round.variants.length);
  const cardScale = area
    ? Math.min(1, (area - gap * (cols - 1)) / cols / one.width)
    : 0;
  const current = round.variants.find((x) => x.id === active);

  const tab = (on: boolean) =>
    `rounded-md px-3 py-1.5 text-sm ${on ? "bg-foreground text-background" : "text-foreground hover:bg-muted"}`;

  return (
    <main
      data-page-scroll
      className="min-h-0 flex-1 overflow-y-auto bg-background text-foreground"
    >
      <header className="sticky top-0 z-10 border-b border-border bg-background px-4 py-3">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1 className="text-base font-semibold">{round.title}</h1>
          <p className="text-sm text-muted-foreground">{round.question}</p>
          {round.widths ? (
            <p className="text-sm text-muted-foreground">
              只比{widths.map((w) => w.label).join("、")}
              {round.widthsReason ? `：${round.widthsReason}` : ""}
            </p>
          ) : null}
          <div className="ml-auto flex gap-1">
            <button
              className={tab(mode === "widths")}
              onClick={() => setMode("widths")}
            >
              {widths.length === 1 ? "單款" : `單款・${widths.length} 種寬度`}
            </button>
            <button
              className={tab(mode === "all")}
              onClick={() => setMode("all")}
            >
              全部・同一寬度
            </button>
            {round.tasks?.length ? (
              <button
                className={tab(mode === "walk")}
                onClick={() => setMode("walk")}
              >
                走查比較
              </button>
            ) : null}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {mode === "walk"
            ? null
            : mode === "widths"
              ? round.variants.map((v) => (
                  <button
                    key={v.id}
                    className={tab(v.id === active)}
                    onClick={() => setActive(v.id)}
                  >
                    {v.id.toUpperCase()}・{v.label}
                  </button>
                ))
              : widths.map((w) => (
                  <button
                    key={w.width}
                    className={tab(w.width === allWidth)}
                    onClick={() => setAllWidth(w.width)}
                  >
                    {w.label}
                  </button>
                ))}
        </div>
      </header>

      <div ref={areaRef} className="px-4 py-4">
        {mode === "widths" && current ? (
          <>
            <div className="mb-3 flex flex-wrap items-baseline gap-x-3 text-sm">
              <span className="font-medium">{current.hypothesis}</span>
              {current.prefs?.length ? (
                <span className="text-muted-foreground">
                  偏好：{current.prefs.join("、")}
                </span>
              ) : null}
              <a
                className="ml-auto text-muted-foreground underline"
                href={src(current.id)}
                target="_blank"
                rel="noreferrer"
              >
                在新分頁開啟
              </a>
            </div>
            {rowScale > 0 && (
              <div className="flex items-start" style={{ gap }}>
                {widths.map((w) => (
                  <Frame
                    key={`${current.id}-${w.width}`}
                    src={src(current.id)}
                    w={w}
                    scale={rowScale}
                    title={`${current.label} ${w.label}`}
                  />
                ))}
              </div>
            )}
            {round.tasks?.length ? (
              <section className="mt-6">
                <h2 className="mb-2 text-sm font-semibold">走查</h2>
                <WalkTable round={round} only={current} />
              </section>
            ) : null}
          </>
        ) : null}

        {mode === "walk" ? <WalkTable round={round} /> : null}

        {mode === "all" && cardScale > 0 && (
          <div
            className="grid items-start"
            style={{
              gap,
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            }}
          >
            {round.variants.map((v) => (
              <div key={v.id} className="flex flex-col gap-1">
                <button
                  className="text-left text-sm"
                  onClick={() => {
                    setActive(v.id);
                    setMode("widths");
                  }}
                >
                  <span className="font-medium">
                    {v.id.toUpperCase()}・{v.label}
                  </span>
                  <span className="block text-muted-foreground">
                    {v.hypothesis}
                  </span>
                </button>
                <Frame
                  src={src(v.id)}
                  w={one}
                  scale={cardScale}
                  title={`${v.label} ${one.label}`}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
