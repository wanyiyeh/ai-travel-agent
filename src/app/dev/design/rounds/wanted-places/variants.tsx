"use client";

import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { X } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { MAX_WANTED_PLACES, WANTED_PLACE_MAX_LENGTH } from "@/lib/inputLimits";

// Three ways to ask for the places a traveler wants and what to do with the
// gaps (#628), each inside a stand-in for the home page's form. The parts
// around it are only there for context.

type Gaps = "fill" | "leave";

const GAPS: { value: Gaps; label: string; desc: string }[] = [
  { value: "fill", label: "補滿", desc: "剩下的時間由我們排景點和三餐" },
  { value: "leave", label: "留白", desc: "只排你填的地方，三餐留空自己選" },
];

const EMPTY_WARNING = "還沒填想去的地方，這樣會得到只有住宿和交通的空行程";

/** Names split at the separators people paste, without repeats. */
function splitNames(text: string): string[] {
  const names = text
    .split(/[\n、,，;；]/)
    .map((name) => name.trim().slice(0, WANTED_PLACE_MAX_LENGTH))
    .filter(Boolean);
  return [...new Set(names)].slice(0, MAX_WANTED_PLACES);
}

function Heading({ children }: { children: ReactNode }) {
  return <h2 className="text-sm font-semibold text-foreground">{children}</h2>;
}

function Choices({ label, options }: { label: string; options: string[] }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="w-14 shrink-0 text-xs text-muted-foreground">
        {label}
      </span>
      <ToggleGroup type="single" aria-label={label} className="flex-1">
        {options.map((option) => (
          <ToggleGroupItem
            key={option}
            value={option}
            className="min-h-11 flex-1 sm:min-h-0"
          >
            {option}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

/** The home page's form for a trip to 東京, with the new part in its place. */
function FormAround({
  first,
  children,
}: {
  first?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-background px-4 py-6 text-foreground sm:py-12">
      <div className="mx-auto max-w-2xl space-y-6">
        <h1 className="text-2xl font-semibold">AI Travel Agent</h1>
        <section className="space-y-1 rounded-xl border border-border bg-card p-5">
          <Heading>機票資訊</Heading>
          <p className="text-sm">台北 → 東京</p>
          <p className="text-sm tabular-nums text-muted-foreground">
            2027/03/10 – 03/15，共 5 天
          </p>
        </section>
        {first}
        <div className="space-y-3">
          <Choices label="步調" options={["悠閒", "適中", "緊湊"]} />
          <Choices label="預算" options={["省錢", "一般", "舒適"]} />
        </div>
        {children}
        <section className="space-y-2">
          <Heading>固定行程（選填）</Heading>
          <Button variant="link" className="min-h-11 sm:min-h-0">
            加入固定行程
          </Button>
        </section>
        <Field>
          <FieldLabel htmlFor="style">旅遊風格描述（選填）</FieldLabel>
          <Textarea
            id="style"
            rows={3}
            placeholder="寫上面選項表達不了的事，例：不想排太多購物、想看夜景"
          />
        </Field>
        <Button size="lg" className="w-full">
          生成行程
        </Button>
      </div>
    </main>
  );
}

function PlaceChips({
  places,
  onRemove,
}: {
  places: string[];
  onRemove: (name: string) => void;
}) {
  if (places.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="已加入的地方">
      {places.map((name) => (
        <li
          key={name}
          className="flex max-w-full items-center rounded-full border border-border bg-card pl-4 text-sm sm:pl-3"
        >
          <span className="truncate">{name}</span>
          <Button
            variant="ghost"
            size="icon-sm"
            shape="round"
            aria-label={`移除 ${name}`}
            onClick={() => onRemove(name)}
            className="size-11 sm:size-8"
          >
            <X />
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** One field that turns each name into a chip: Enter, 加入, or pasting a list. */
function PlaceInput({
  id,
  places,
  onChange,
}: {
  id: string;
  places: string[];
  onChange: (places: string[]) => void;
}) {
  const [text, setText] = useState("");
  const add = (value: string) => {
    onChange(splitNames([...places, value].join("\n")));
    setText("");
  };
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          id={id}
          value={text}
          enterKeyHint="done"
          placeholder={places.length ? "再加一個" : "例：淺草寺、晴空塔"}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter also confirms a word while typing Chinese.
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            add(text);
          }}
          className="h-11 sm:h-10"
        />
        <Button
          variant="outline"
          onClick={() => add(text)}
          disabled={!text.trim()}
          className="h-11 sm:h-10"
        >
          加入
        </Button>
      </div>
      <PlaceChips
        places={places}
        onRemove={(name) => onChange(places.filter((p) => p !== name))}
      />
    </div>
  );
}

function GapsSwitch({
  value,
  onChange,
  empty,
}: {
  value: Gaps;
  onChange: (value: Gaps) => void;
  empty: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-xs text-muted-foreground">空檔</span>
        <ToggleGroup
          type="single"
          shape="segment"
          aria-label="空檔"
          value={value}
          onValueChange={(next) => next && onChange(next as Gaps)}
        >
          {GAPS.map((gap) => (
            <ToggleGroupItem
              key={gap.value}
              value={gap.value}
              className="min-h-11 min-w-16 sm:min-h-0"
            >
              {gap.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {GAPS.find((gap) => gap.value === value)?.desc}
        </span>
      </div>
      {value === "leave" && empty && (
        <p role="status" className="text-xs text-warning">
          {EMPTY_WARNING}
        </p>
      )}
    </div>
  );
}

/** A: one field, a chip for each place, the gaps underneath. */
export function WantedChips() {
  const [places, setPlaces] = useState<string[]>([]);
  const [gaps, setGaps] = useState<Gaps>("fill");
  return (
    <FormAround>
      <section className="space-y-3">
        <Field>
          <FieldLabel htmlFor="places">想去的地方（選填）</FieldLabel>
          <PlaceInput id="places" places={places} onChange={setPlaces} />
        </Field>
        <GapsSwitch
          value={gaps}
          onChange={setGaps}
          empty={places.length === 0}
        />
      </section>
    </FormAround>
  );
}

/** B: a note, one place a line, for someone who already has a list. */
export function WantedLines() {
  const [text, setText] = useState("");
  const [gaps, setGaps] = useState<Gaps>("fill");
  const places = splitNames(text);
  const tooMany =
    text.split(/[\n、,，;；]/).filter((t) => t.trim()).length >
    MAX_WANTED_PLACES;
  return (
    <FormAround>
      <section className="space-y-3">
        <Field>
          <FieldLabel htmlFor="places">想去的地方（選填）</FieldLabel>
          <Textarea
            id="places"
            rows={Math.max(4, Math.min(10, text.split("\n").length + 1))}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"淺草寺\n晴空塔"}
          />
          {tooMany ? (
            <FieldError className="text-xs">
              最多 {MAX_WANTED_PLACES} 個，後面的不會排
            </FieldError>
          ) : (
            <FieldDescription aria-live="polite" className="text-xs">
              {places.length
                ? `${places.length} 個地方`
                : "一行一個，可以整段貼上"}
            </FieldDescription>
          )}
        </Field>
        <GapsSwitch
          value={gaps}
          onChange={setGaps}
          empty={places.length === 0}
        />
      </section>
    </FormAround>
  );
}

type Plan = "all" | Gaps;

const PLANS: { value: Plan; label: string; desc: string }[] = [
  { value: "all", label: "幫我全部安排", desc: "景點、三餐都由我們挑" },
  {
    value: "fill",
    label: "排我想去的，空檔補滿",
    desc: "先排你填的地方，剩下的時間我們補",
  },
  {
    value: "leave",
    label: "只排我想去的",
    desc: "空檔和三餐留空，之後自己加",
  },
];

/** C: asks how to plan first; the places appear once they are needed. */
export function WantedPlanFirst() {
  const [plan, setPlan] = useState<Plan>("all");
  const [places, setPlaces] = useState<string[]>([]);
  return (
    <FormAround
      first={
        <section className="space-y-3">
          <Heading>行程怎麼排？</Heading>
          <ToggleGroup
            type="single"
            aria-label="行程怎麼排"
            value={plan}
            onValueChange={(next) => next && setPlan(next as Plan)}
            className="flex-col items-stretch sm:flex-row"
          >
            {PLANS.map((option) => (
              <ToggleGroupItem
                key={option.value}
                value={option.value}
                className="min-h-14 flex-1 flex-col items-start gap-0.5 px-3 text-left whitespace-normal sm:py-2.5"
              >
                <span className="text-sm font-medium">{option.label}</span>
                <span>{option.desc}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {plan !== "all" && (
            <Field>
              <FieldLabel htmlFor="places">想去的地方</FieldLabel>
              <PlaceInput id="places" places={places} onChange={setPlaces} />
              {plan === "leave" && places.length === 0 && (
                <p role="status" className="text-xs text-warning">
                  {EMPTY_WARNING}
                </p>
              )}
            </Field>
          )}
        </section>
      }
    />
  );
}
