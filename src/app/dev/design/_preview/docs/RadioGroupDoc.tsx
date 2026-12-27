"use client";

import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

import {
  Code,
  DocSection,
  Example,
  forceState,
  Matrix,
  Usage,
} from "../chrome/DocKit";

const STATES = ["default", "focus-visible", "disabled"] as const;

export default function RadioGroupDoc() {
  return (
    <>
      <DocSection id="states" title="狀態" hint="States">
        <Matrix
          rows={["未選", "已選"] as const}
          columns={STATES}
          render={(row, state) => (
            <RadioGroup
              aria-label={`${row} ${state}`}
              defaultValue={row === "已選" ? "a" : undefined}
            >
              <RadioGroupItem
                value="a"
                aria-label="選項"
                disabled={state === "disabled"}
                {...forceState(state)}
              />
            </RadioGroup>
          )}
        />
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <Example title="整列都可以點">
          <RadioGroup aria-label="空檔" defaultValue="fill" className="gap-0">
            {[
              ["fill", "補滿"],
              ["leave", "留白"],
            ].map(([value, label]) => (
              <Label
                key={value}
                className="flex min-h-11 items-center gap-3 text-sm"
              >
                <RadioGroupItem value={value} />
                {label}
              </Label>
            ))}
          </RadioGroup>
        </Example>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>選項需要並排比較、每個有說明文字，而且一定要選一個。</>,
            <>
              用 <Code>label</Code> 包住 <Code>RadioGroupItem</Code>{" "}
              與文字，並給 <Code>RadioGroup</Code> 一個 <Code>aria-label</Code>
              。
            </>,
          ]}
          avoid={[
            <>
              短選項或模式切換：用 <Code>ToggleGroup</Code>。
            </>,
            <>選項很多：用 Select。</>,
          ]}
        />
      </DocSection>
    </>
  );
}
