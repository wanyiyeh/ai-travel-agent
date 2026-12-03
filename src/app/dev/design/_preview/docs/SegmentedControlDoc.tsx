"use client";

import { useState } from "react";

import { SegmentedControl, type SegmentedControlProps } from "@/components/ui/SegmentedControl";

import { Code, DocSection, Example, forceState, Matrix, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

type TripType = "international" | "domestic";

const SIZES = allValues<NonNullable<SegmentedControlProps<TripType>["size"]>>()(["sm", "md"]);
const STATES = ["default", "hover", "focus-visible", "disabled"] as const;

const TRIP_OPTIONS = [
  { value: "international", label: "國外" },
  { value: "domestic", label: "國內" },
] as const;

export default function SegmentedControlDoc() {
  const [tripType, setTripType] = useState<TripType>("international");

  return (
    <>
      <DocSection id="variants" title="尺寸" hint="Sizes">
        <Matrix
          rows={SIZES}
          columns={["default"] as const}
          render={(size) => (
            <SegmentedControl
              aria-label="國外或國內"
              size={size}
              options={TRIP_OPTIONS}
              value={tripType}
              onValueChange={setTripType}
            />
          )}
        />
      </DocSection>

      <DocSection
        id="states"
        title="狀態"
        hint="States"
        description="狀態固定在「國內」這個未選取的選項上；選取中的選項永遠是反白。"
      >
        <Matrix
          rows={["sm"] as const}
          columns={STATES}
          render={(size, state) => (
            <SegmentedControl
              aria-label="國外或國內"
              size={size}
              options={TRIP_OPTIONS.map((option) => ({
                ...option,
                disabled: state === "disabled" && option.value === "domestic",
              }))}
              value="international"
              onValueChange={() => {}}
              segmentProps={{ domestic: forceState(state) }}
            />
          )}
        />
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <Example title="卡片標題列右側的模式切換">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">{tripType === "domestic" ? "旅程資訊" : "機票資訊"}</h3>
            <SegmentedControl
              aria-label="國外或國內"
              options={TRIP_OPTIONS}
              value={tripType}
              onValueChange={setTripType}
            />
          </div>
        </Example>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>二到四個互斥、而且一定要選一個的模式。</>,
            <>切換後同一區塊的內容跟著變（例如國外／國內換欄位）。</>,
            <>一定要給 <Code>aria-label</Code> 說明這組在選什麼。</>,
          ]}
          avoid={[
            <>可以不選或可以多選：用 Toggle。</>,
            <>選項文字很長或超過四個：用 Select。</>,
            <>切換頁面：那是導覽，用連結。</>,
          ]}
        />
      </DocSection>
    </>
  );
}
