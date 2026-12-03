"use client";

import { useState } from "react";

import { Toggle, type ToggleProps } from "@/components/ui/Toggle";

import { Code, DocSection, Example, forceState, Matrix, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

const SHAPES = allValues<NonNullable<ToggleProps["shape"]>>()(["option", "chip"]);
const STATES = ["off", "on", "hover", "focus-visible", "disabled"] as const;

const PACES = [
  { value: "relaxed", label: "悠閒" },
  { value: "moderate", label: "適中" },
  { value: "packed", label: "緊湊" },
] as const;

const INTERESTS = ["美食", "寺廟神社", "購物", "自然景觀", "博物館", "夜景"];

export default function ToggleDoc() {
  const [pace, setPace] = useState<string | null>("moderate");
  const [interests, setInterests] = useState<string[]>(["美食", "夜景"]);

  return (
    <>
      <DocSection id="variants" title="形狀" hint="Shapes">
        <Matrix
          rows={SHAPES}
          columns={["off", "on"] as const}
          render={(shape, column) => (
            <Toggle shape={shape} pressed={column === "on"}>
              適中
            </Toggle>
          )}
        />
      </DocSection>

      <DocSection id="states" title="狀態" hint="States" description="選取狀態由 aria-pressed 決定，螢幕閱讀器會讀出「已按下」。">
        <Matrix
          rows={SHAPES}
          columns={STATES}
          render={(shape, state) => (
            <Toggle
              shape={shape}
              pressed={state === "on"}
              disabled={state === "disabled"}
              {...forceState(state)}
            >
              美食
            </Toggle>
          )}
        />
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <div className="grid gap-6 lg:grid-cols-2">
          <Example title="單選、可取消（步調）：option 等寬排一列">
            <div role="group" aria-label="步調" className="flex gap-1.5">
              {PACES.map((option) => (
                <Toggle
                  key={option.value}
                  className="flex-1"
                  pressed={pace === option.value}
                  onPressedChange={(pressed) => setPace(pressed ? option.value : null)}
                >
                  {option.label}
                </Toggle>
              ))}
            </div>
          </Example>
          <Example title="多選（興趣）：chip 自動換行">
            <div role="group" aria-label="興趣" className="flex flex-wrap gap-1.5">
              {INTERESTS.map((interest) => (
                <Toggle
                  key={interest}
                  shape="chip"
                  pressed={interests.includes(interest)}
                  onPressedChange={(pressed) =>
                    setInterests((current) =>
                      pressed ? [...current, interest] : current.filter((item) => item !== interest),
                    )
                  }
                >
                  {interest}
                </Toggle>
              ))}
            </div>
          </Example>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>可以不選、或可以多選的選項。</>,
            <>一組 Toggle 包在 <Code>role=&quot;group&quot;</Code> 裡，並給 <Code>aria-label</Code>。</>,
            <>等寬排一列用 <Code>option</Code>，會換行的標籤用 <Code>chip</Code>。</>,
          ]}
          avoid={[
            <>一定要選一個的模式切換：改用 SegmentedControl。</>,
            <>超過約八個選項：改用 Select 或搜尋。</>,
            <>當成一般按鈕觸發動作：用 Button。</>,
          ]}
        />
      </DocSection>
    </>
  );
}
