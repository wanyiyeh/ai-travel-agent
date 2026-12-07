"use client";

import { useState, type ComponentProps } from "react";

import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import { Code, DocSection, Example, forceState, Matrix, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

const SHAPES = allValues<NonNullable<ComponentProps<typeof Toggle>["shape"]>>()(["option", "chip", "segment"]);
const STANDALONE_SHAPES = SHAPES.filter((shape) => shape !== "segment");
const STATES = ["off", "on", "hover", "focus-visible", "disabled"] as const;

const PACES = [
  { value: "relaxed", label: "悠閒" },
  { value: "moderate", label: "適中" },
  { value: "packed", label: "緊湊" },
] as const;

const INTERESTS = ["美食", "寺廟神社", "購物", "自然景觀", "博物館", "夜景"];

export default function ToggleDoc() {
  const [pace, setPace] = useState("moderate");
  const [interests, setInterests] = useState<string[]>(["美食", "夜景"]);

  return (
    <>
      <DocSection
        id="variants"
        title="形狀"
        hint="Shapes"
        description="segment 只用在 ToggleGroup 的模式切換，見 ToggleGroup 頁。"
      >
        <Matrix
          rows={STANDALONE_SHAPES}
          columns={["off", "on"] as const}
          render={(shape, column) => (
            <Toggle shape={shape} pressed={column === "on"}>
              適中
            </Toggle>
          )}
        />
      </DocSection>

      <DocSection
        id="states"
        title="狀態"
        hint="States"
        description="選取狀態由 aria-pressed 決定，螢幕閱讀器會讀出「已按下」。"
      >
        <Matrix
          rows={STANDALONE_SHAPES}
          columns={STATES}
          render={(shape, state) => (
            <Toggle shape={shape} pressed={state === "on"} disabled={state === "disabled"} {...forceState(state)}>
              美食
            </Toggle>
          )}
        />
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <div className="grid gap-6 lg:grid-cols-2">
          <Example title="單選、可取消（步調）：option 等寬排一列">
            <ToggleGroup type="single" aria-label="步調" value={pace} onValueChange={setPace}>
              {PACES.map((option) => (
                <ToggleGroupItem key={option.value} value={option.value} className="flex-1">
                  {option.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Example>
          <Example title="多選（興趣）：chip 自動換行">
            <ToggleGroup type="multiple" shape="chip" aria-label="興趣" value={interests} onValueChange={setInterests}>
              {INTERESTS.map((interest) => (
                <ToggleGroupItem key={interest} value={interest}>
                  {interest}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Example>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>可以不選、或可以多選的選項。</>,
            <>
              一組選項用 <Code>ToggleGroup</Code>（<Code>type=&quot;single&quot;</Code> 或{" "}
              <Code>&quot;multiple&quot;</Code>）並給 <Code>aria-label</Code>：整組只佔一個 Tab
              位置，方向鍵在選項間移動。單獨一個開關才直接用 <Code>Toggle</Code>。
            </>,
            <>
              等寬排一列用 <Code>option</Code>，會換行的標籤用 <Code>chip</Code>。
            </>,
          ]}
          avoid={[
            <>
              一定要選一個的模式切換：用 <Code>ToggleGroup shape=&quot;segment&quot;</Code>。
            </>,
            <>超過約八個選項：改用 Select 或搜尋。</>,
            <>當成一般按鈕觸發動作：用 Button。</>,
          ]}
        />
      </DocSection>
    </>
  );
}
