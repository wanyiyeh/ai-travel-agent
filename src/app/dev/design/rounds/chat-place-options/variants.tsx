"use client";

import { RadioGroup } from "radix-ui";
import { useId, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PICKER_REQUEST_MAX_LENGTH } from "@/lib/inputLimits";
import { cn } from "@/lib/utils";

// Three ways to choose a place on the chat's change plan card (#674), each
// shown in every state the card can be in. The cards work: 「壽司」 is found,
// any other request isn't. Places are made up.

interface Option {
  id: string;
  name: string;
  kind: string;
  description: string;
  /** Undefined when the opening hours don't say. */
  closed?: boolean;
  /** Where the trip already has it, e.g. 第3天午餐. */
  planned?: string;
}

interface Step {
  before: string;
  /** What happens to `before` when there's nothing to choose. */
  after?: string;
  options?: Option[];
}

type Search = "idle" | "searching" | "none" | "quota";

const RAMEN: Option[] = [
  {
    id: "r1",
    name: "麵屋 青葉通",
    kind: "拉麵",
    description: "雞湯底的醬油拉麵，吧台座位",
    closed: false,
  },
  {
    id: "r2",
    name: "らーめん横丁 西新宿七丁目 本店",
    kind: "拉麵",
    description: "濃厚豚骨，可以加麵",
    closed: true,
  },
  {
    id: "r3",
    name: "中華そば 小春",
    kind: "拉麵",
    description: "清爽的鹽味湯頭",
    planned: "第3天午餐",
  },
];

const SUSHI: Option[] = [
  {
    id: "s1",
    name: "鮨 みなと",
    kind: "壽司",
    description: "站著吃的江戶前壽司",
    closed: false,
  },
  {
    id: "s2",
    name: "回転寿司 つばめ",
    kind: "壽司",
    description: "迴轉壽司，適合人多",
  },
];

const SIGHTS: Option[] = [
  {
    id: "m1",
    name: "北町美術館",
    kind: "美術館",
    description: "近代版畫的常設展",
    closed: false,
  },
  {
    id: "m2",
    name: "川岸水族館",
    kind: "水族館",
    description: "室內動線，下雨也能逛",
    closed: false,
  },
];

const DINNER: Step = { before: "第2天的晚餐「和食 たけ」", options: RAMEN };
const SIGHT: Step = {
  before: "第3天第2站「中央公園」",
  options: SIGHTS,
};
const REMOVED: Step = {
  before: "第4天第1站「舊市場」",
  after: "刪除（進垃圾桶）",
};

function facts(o: Option): { text: string; warn?: boolean }[] {
  return [
    { text: o.kind },
    ...(o.closed === undefined
      ? []
      : [o.closed ? { text: "那天公休", warn: true } : { text: "那天有營業" }]),
    ...(o.planned ? [{ text: `已排在${o.planned}`, warn: true }] : []),
  ];
}

function Facts({ option }: { option: Option }) {
  return (
    <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground group-data-[state=checked]:text-foreground">
      {facts(option).map((f) => (
        <span key={f.text} className={cn(f.warn && "text-warning")}>
          {f.text}
        </span>
      ))}
    </span>
  );
}

const FOCUS =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

function Dot() {
  return (
    <span
      aria-hidden
      className="flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-field group-data-[state=checked]:border-primary"
    >
      <span className="size-2 rounded-full bg-primary opacity-0 group-data-[state=checked]:opacity-100" />
    </span>
  );
}

interface PickerProps {
  label: string;
  options: Option[];
  value: string;
  onChange: (id: string) => void;
  disabled: boolean;
  otherOpen: boolean;
  onOther: () => void;
  /** The 「其他」 field, once open. */
  form: ReactNode;
}

type Picker = (props: PickerProps) => ReactNode;

/** A: one bordered list, 「其他」 as its last row. */
function ListPicker(p: PickerProps) {
  return (
    <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
      <RadioGroup.Root
        aria-label={p.label}
        value={p.value}
        onValueChange={p.onChange}
        disabled={p.disabled}
        className="divide-y divide-border"
      >
        {p.options.map((o) => (
          <RadioGroup.Item
            key={o.id}
            value={o.id}
            className={cn(
              "group flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-accent disabled:opacity-50 data-[state=checked]:bg-accent",
              FOCUS,
            )}
          >
            <Dot />
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-foreground group-data-[state=checked]:font-medium">
                {o.name}
              </span>
              <Facts option={o} />
            </span>
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
      {p.otherOpen ? (
        <div className="p-3">{p.form}</div>
      ) : (
        <button
          type="button"
          onClick={p.onOther}
          className={cn(
            "flex min-h-11 w-full items-center px-3 pl-10 text-left text-sm text-muted-foreground transition-colors hover:bg-accent",
            FOCUS,
          )}
        >
          其他…
        </button>
      )}
    </div>
  );
}

/** B: no box; the chosen place opens up with its description, the rest stay one line. */
function FocusPicker(p: PickerProps) {
  return (
    <div className="space-y-1">
      <RadioGroup.Root
        aria-label={p.label}
        value={p.value}
        onValueChange={p.onChange}
        disabled={p.disabled}
        className="space-y-1"
      >
        {p.options.map((o) => {
          const chosen = o.id === p.value;
          return (
            <RadioGroup.Item
              key={o.id}
              value={o.id}
              className={cn(
                "group flex min-h-11 w-full gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-accent disabled:opacity-50 data-[state=checked]:bg-muted",
                chosen ? "items-start" : "items-center",
                FOCUS,
              )}
            >
              <span className={cn("flex", chosen && "mt-0.5")}>
                <Dot />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-foreground group-data-[state=checked]:font-medium">
                  {o.name}
                </span>
                {chosen && (
                  <span className="block text-xs text-foreground">
                    {o.description}
                  </span>
                )}
                <Facts option={o} />
              </span>
            </RadioGroup.Item>
          );
        })}
      </RadioGroup.Root>
      {p.otherOpen ? (
        <div className="px-3 py-2">{p.form}</div>
      ) : (
        <Button
          variant="ghost"
          onClick={p.onOther}
          className="h-11 w-full justify-start px-3 pl-10 font-normal"
        >
          找別的…
        </Button>
      )}
    </div>
  );
}

/** C: names as chips, one shared line of detail for the chosen one. */
function ChipPicker(p: PickerProps) {
  const chosen = p.options.find((o) => o.id === p.value);
  const chip = cn(
    "min-h-11 max-w-full rounded-lg border border-input bg-card px-3 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-accent disabled:opacity-50 sm:min-h-9",
    "data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground",
    "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
  );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <RadioGroup.Root
          aria-label={p.label}
          value={p.value}
          onValueChange={p.onChange}
          disabled={p.disabled}
          className="contents"
        >
          {p.options.map((o) => (
            <RadioGroup.Item key={o.id} value={o.id} className={chip}>
              {o.name}
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
        <button
          type="button"
          aria-expanded={p.otherOpen}
          onClick={p.onOther}
          className={cn(chip, "border-dashed text-muted-foreground")}
        >
          其他…
        </button>
      </div>
      {chosen && (
        <div aria-live="polite">
          <p className="text-xs text-foreground">{chosen.description}</p>
          <Facts option={chosen} />
        </div>
      )}
      {p.otherOpen && p.form}
    </div>
  );
}

interface StepState {
  options: Option[];
  value: string;
  open: boolean;
  other: boolean;
  text: string;
  search: Search;
}

const SEARCH_MESSAGE: Partial<Record<Search, string>> = {
  none: "找不到符合的地點，原本的選項還在。要做別的修改，請在下方輸入。",
  quota: "今天的聊天次數用完了，不能重找；還是可以選上面的地點再確認。",
};

function OtherForm({
  state,
  onText,
  onSearch,
}: {
  state: StepState;
  onText: (text: string) => void;
  onSearch: () => void;
}) {
  const id = useId();
  const searching = state.search === "searching";
  const message = SEARCH_MESSAGE[state.search];
  const canSearch =
    Boolean(state.text.trim()) && !searching && state.search !== "quota";
  return (
    <Field>
      <FieldLabel htmlFor={id}>想找什麼？</FieldLabel>
      <div className="flex gap-2">
        <Input
          id={id}
          value={state.text}
          maxLength={PICKER_REQUEST_MAX_LENGTH}
          placeholder="例：壽司"
          disabled={searching || state.search === "quota"}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            if (canSearch) onSearch();
          }}
          className="h-11 flex-1 sm:h-10"
        />
        <Button
          variant="outline"
          loading={searching}
          disabled={!canSearch}
          onClick={onSearch}
          className="h-11 sm:h-10"
        >
          {searching ? "重找中…" : "重找"}
        </Button>
      </div>
      {message && <FieldError className="text-xs">{message}</FieldError>}
    </Field>
  );
}

function PlanCard({
  title,
  steps,
  Picker,
  initial,
}: {
  title: string;
  steps: Step[];
  Picker: Picker;
  /** Puts the first step in a state that takes a few clicks to reach. */
  initial?: Partial<StepState>;
}) {
  const [states, setStates] = useState<StepState[]>(() =>
    steps.map((step, i) => ({
      options: step.options ?? [],
      value: step.options?.[0].id ?? "",
      open: false,
      other: false,
      text: "",
      search: "idle",
      ...(i === 0 ? initial : {}),
    })),
  );
  const update = (index: number, patch: Partial<StepState>) =>
    setStates((prev) =>
      prev.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    );
  const search = (index: number) => {
    update(index, { search: "searching" });
    const found = states[index].text.includes("壽司");
    setTimeout(
      () =>
        update(
          index,
          found
            ? {
                options: SUSHI,
                value: SUSHI[0].id,
                other: false,
                text: "",
                search: "idle",
              }
            : { search: "none" },
        ),
      1200,
    );
  };
  const collapsible = steps.filter((s) => s.options).length > 1;
  const searching = states.some((s) => s.search === "searching");

  return (
    <article className="rounded-lg border border-border bg-card p-3">
      <h3 className="text-sm text-foreground">{title}</h3>
      <ol className="mt-2 space-y-3">
        {steps.map((step, i) => {
          const state = states[i];
          const chosen = state.options.find((o) => o.id === state.value);
          const open = !collapsible || state.open;
          const toggle = (
            <Button
              variant="outline"
              size="sm"
              aria-expanded={open}
              aria-label={`${open ? "收起" : "換一個"}：${step.before}`}
              onClick={() => update(i, { open: !open })}
              className="h-11 sm:h-8"
            >
              {open ? "收起" : "換一個"}
            </Button>
          );
          return (
            <li key={step.before} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="flex gap-1.5 text-xs">
                  {steps.length > 1 && (
                    <span className="text-muted-foreground tabular-nums">
                      {i + 1}.
                    </span>
                  )}
                  <span className="text-foreground">
                    {step.before}
                    <span className="text-muted-foreground">
                      {" "}
                      → {step.after ?? "換成"}
                    </span>
                  </span>
                </p>
                {collapsible && open && toggle}
              </div>
              {chosen && !open && (
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">
                      {chosen.name}
                    </span>
                    <Facts option={chosen} />
                  </span>
                  {toggle}
                </div>
              )}
              {chosen && open && (
                <Picker
                  label={`${step.before}換成`}
                  options={state.options}
                  value={state.value}
                  onChange={(value) => update(i, { value })}
                  disabled={state.search === "searching"}
                  otherOpen={state.other}
                  onOther={() => update(i, { other: !state.other })}
                  form={
                    <OtherForm
                      state={state}
                      onText={(text) => update(i, { text, search: "idle" })}
                      onSearch={() => search(i)}
                    />
                  }
                />
              )}
            </li>
          );
        })}
      </ol>
      <div className="mt-3 flex gap-2">
        <Button size="sm" disabled={searching} className="h-11 sm:h-8">
          {steps.length > 1 ? "全部確認" : "確認"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={searching}
          className="h-11 sm:h-8"
        >
          取消
        </Button>
      </div>
    </article>
  );
}

const ONE = "修改第2天晚餐";

/** Every state side by side, each as wide as the chat panel. */
function States({ Picker }: { Picker: Picker }) {
  const cards: { name: string; card: ReactNode }[] = [
    {
      name: "一個步驟",
      card: <PlanCard title={ONE} steps={[DINNER]} Picker={Picker} />,
    },
    {
      name: "多個步驟",
      card: (
        <PlanCard
          title="修改計畫，共 3 個步驟"
          steps={[DINNER, SIGHT, REMOVED]}
          Picker={Picker}
        />
      ),
    },
    {
      name: "多個步驟，展開一個",
      card: (
        <PlanCard
          title="修改計畫，共 3 個步驟"
          steps={[DINNER, SIGHT, REMOVED]}
          Picker={Picker}
          initial={{ open: true }}
        />
      ),
    },
    {
      name: "重找中",
      card: (
        <PlanCard
          title={ONE}
          steps={[DINNER]}
          Picker={Picker}
          initial={{ other: true, text: "壽司", search: "searching" }}
        />
      ),
    },
    {
      name: "找不到",
      card: (
        <PlanCard
          title={ONE}
          steps={[DINNER]}
          Picker={Picker}
          initial={{ other: true, text: "和牛", search: "none", value: "r2" }}
        />
      ),
    },
    {
      name: "額度用完",
      card: (
        <PlanCard
          title={ONE}
          steps={[DINNER]}
          Picker={Picker}
          initial={{ other: true, search: "quota" }}
        />
      ),
    },
  ];
  return (
    <main className="min-h-screen bg-background px-4 py-6 text-foreground">
      <h1 className="mb-6 text-sm font-semibold">聊天的修改計畫</h1>
      <div className="grid items-start gap-x-6 gap-y-8 sm:grid-cols-[repeat(auto-fill,320px)] sm:justify-center">
        {cards.map(({ name, card }) => (
          <section key={name} className="min-w-0 space-y-2">
            <h2 className="text-xs text-muted-foreground">{name}</h2>
            {card}
          </section>
        ))}
      </div>
    </main>
  );
}

export function OptionsList() {
  return <States Picker={ListPicker} />;
}

export function OptionsFocus() {
  return <States Picker={FocusPicker} />;
}

export function OptionsChips() {
  return <States Picker={ChipPicker} />;
}
