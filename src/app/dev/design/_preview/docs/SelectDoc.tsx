"use client";

import type { ComponentProps } from "react";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { Code, DocSection, Example, forceState, Matrix, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

const SIZES = allValues<NonNullable<ComponentProps<typeof SelectTrigger>["size"]>>()(["default", "sm"]);
const STATES = ["default", "focus-visible", "invalid", "disabled"] as const;

function Options() {
  return (
    <SelectContent>
      <SelectItem value="walk">步行</SelectItem>
      <SelectItem value="transit">大眾運輸</SelectItem>
      <SelectItem value="drive">開車</SelectItem>
    </SelectContent>
  );
}

export default function SelectDoc() {
  return (
    <>
      <DocSection id="variants" title="尺寸" hint="Sizes">
        <Matrix
          rows={SIZES}
          columns={["default"] as const}
          render={(size) => (
            <div className="w-48">
              <Select defaultValue="transit">
                <SelectTrigger size={size} aria-label="交通方式">
                  <SelectValue />
                </SelectTrigger>
                <Options />
              </Select>
            </div>
          )}
        />
      </DocSection>

      <DocSection id="states" title="狀態" hint="States">
        <Matrix
          rows={["default"] as const}
          columns={STATES}
          render={(size, state) => (
            <div className="w-44">
              <Select defaultValue="transit" disabled={state === "disabled"}>
                <SelectTrigger
                  size={size}
                  aria-label={state}
                  aria-invalid={state === "invalid" || undefined}
                  {...forceState(state)}
                >
                  <SelectValue />
                </SelectTrigger>
                <Options />
              </Select>
            </div>
          )}
        />
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <Example title="分組與預設提示" className="max-w-xs">
          <Select>
            <SelectTrigger aria-label="早餐">
              <SelectValue placeholder="選擇早餐" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>飯店附近</SelectLabel>
                <SelectItem value="hotel">飯店早餐</SelectItem>
                <SelectItem value="cafe">咖啡廳</SelectItem>
              </SelectGroup>
              <SelectSeparator />
              <SelectGroup>
                <SelectLabel>其他</SelectLabel>
                <SelectItem value="skip">不吃早餐</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </Example>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>五個以上、或文字較長的單選。</>,
            <>
              放在 <Code>Field</Code> 裡時，<Code>FieldLabel htmlFor</Code> 指向 <Code>SelectTrigger</Code> 的{" "}
              <Code>id</Code>；沒有標籤時給 <Code>SelectTrigger</Code> 加 <Code>aria-label</Code>。
            </>,
          ]}
          avoid={[
            <>二到四個短選項：用 SegmentedControl 或 Toggle，選項一眼看得到。</>,
            <>需要搜尋的長清單（城市、機場）：用搜尋式下拉。</>,
          ]}
        />
      </DocSection>
    </>
  );
}
