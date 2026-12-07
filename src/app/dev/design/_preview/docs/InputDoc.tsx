"use client";

import type { ComponentProps } from "react";

import { Input } from "@/components/ui/input";

import { Code, DocSection, Example, forceState, Matrix, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

type InputProps = ComponentProps<typeof Input>;

const SIZES = allValues<NonNullable<InputProps["size"]>>()(["default", "sm"]);
const STATES = ["placeholder", "filled", "hover", "focus-visible", "invalid", "disabled"] as const;

export default function InputDoc() {
  return (
    <>
      <DocSection id="variants" title="尺寸與類型" hint="Sizes × Types">
        <Matrix
          rows={SIZES}
          columns={["text", "date", "number"] as const}
          render={(size, type) => (
            <div className="w-52">
              <Input
                size={size}
                type={type}
                aria-label={type}
                placeholder={type === "text" ? "例如：清水寺" : undefined}
                defaultValue={type === "number" ? 2 : undefined}
              />
            </div>
          )}
        />
      </DocSection>

      <DocSection
        id="states"
        title="狀態"
        hint="States"
        description="錯誤狀態由 aria-invalid 觸發，通常是包在 Field 裡、傳入 error 時自動加上。"
      >
        <Matrix
          rows={["default"] as const}
          columns={STATES}
          render={(size, state) => (
            <div className="w-44">
              <Input
                size={size}
                aria-label={state}
                placeholder="搜尋景點"
                defaultValue={state === "placeholder" ? undefined : "伏見稻荷"}
                disabled={state === "disabled"}
                aria-invalid={state === "invalid" || undefined}
                {...forceState(state)}
              />
            </div>
          )}
        />
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <Example title="行內小尺寸：清單裡改金額" className="max-w-sm">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">午餐</span>
            <Input size="sm" type="number" aria-label="午餐預算" defaultValue={800} className="w-24" />
            <span className="text-muted-foreground">NT$</span>
          </div>
        </Example>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>表單欄位包在 <Code>Field</Code> 裡，標籤與錯誤訊息自動連結。</>,
            <>寬度用 className 控制（<Code>w-24</Code>、<Code>w-full</Code>），預設 w-full。</>,
            <>清單裡的行內編輯用 <Code>size=&quot;sm&quot;</Code>。</>,
          ]}
          avoid={[
            <>只靠 placeholder 當標籤。</>,
            <>自己寫 border、focus ring 或底色。</>,
          ]}
        />
      </DocSection>
    </>
  );
}
