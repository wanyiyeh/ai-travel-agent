"use client";

import { useState, type ComponentProps } from "react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import { Code, DocSection, Example, forceState, Matrix, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

type TripType = "international" | "domestic";

const SIZES = allValues<NonNullable<ComponentProps<typeof ToggleGroup>["size"]>>()(["default", "lg"]);
const STATES = ["default", "hover", "focus-visible", "disabled"] as const;

const TRIP_OPTIONS = [
  { value: "international", label: "國外" },
  { value: "domestic", label: "國內" },
] as const;

/** A mode switch: always exactly one value, so ignore the empty value Radix sends on a second click. */
function TripTypeSwitch({
  value,
  onValueChange,
  size,
  state = "default",
}: {
  value: TripType;
  onValueChange: (value: TripType) => void;
  size?: ComponentProps<typeof ToggleGroup>["size"];
  state?: (typeof STATES)[number];
}) {
  return (
    <ToggleGroup
      type="single"
      shape="segment"
      size={size}
      aria-label="國外或國內"
      value={value}
      onValueChange={(next) => next && onValueChange(next as TripType)}
    >
      {TRIP_OPTIONS.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          disabled={state === "disabled" && option.value === "domestic"}
          {...(option.value === "domestic" ? forceState(state) : {})}
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export default function ToggleGroupDoc() {
  const [tripType, setTripType] = useState<TripType>("international");

  return (
    <>
      <DocSection id="variants" title="模式切換的尺寸" hint="Sizes" description='shape="segment"：二到四個互斥模式。'>
        <Matrix
          rows={SIZES}
          columns={["default"] as const}
          render={(size) => <TripTypeSwitch size={size} value={tripType} onValueChange={setTripType} />}
        />
      </DocSection>

      <DocSection
        id="states"
        title="狀態"
        hint="States"
        description="狀態固定在「國內」這個未選取的選項上；選取中的選項永遠是反白。"
      >
        <Matrix
          rows={["default"] as const}
          columns={STATES}
          render={(size, state) => (
            <TripTypeSwitch size={size} state={state} value="international" onValueChange={() => {}} />
          )}
        />
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <Example title="卡片標題列右側的模式切換">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">{tripType === "domestic" ? "旅程資訊" : "機票資訊"}</h3>
            <TripTypeSwitch value={tripType} onValueChange={setTripType} />
          </div>
        </Example>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>
              一組相關的 Toggle：<Code>type=&quot;single&quot;</Code> 單選、<Code>&quot;multiple&quot;</Code> 多選；
              <Code>shape</Code> 決定外觀（option、chip、segment）。整組只佔一個 Tab 位置，方向鍵移動。
            </>,
            <>
              一定要選一個的模式切換用 <Code>shape=&quot;segment&quot;</Code>，<Code>onValueChange</Code>{" "}
              忽略空值，避免再點一次就取消選取。
            </>,
            <>
              一定要給 <Code>aria-label</Code> 說明這組在選什麼。
            </>,
          ]}
          avoid={[<>選項文字很長或超過四個：用 Select。</>, <>切換頁面：那是導覽，用連結。</>]}
        />
      </DocSection>
    </>
  );
}
