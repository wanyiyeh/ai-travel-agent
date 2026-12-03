"use client";

import { Textarea } from "@/components/ui/Textarea";

import { Code, DocSection, forceState, Matrix, Usage } from "../chrome/DocKit";

const STATES = ["placeholder", "filled", "focus-visible", "invalid", "disabled"] as const;

export default function TextareaDoc() {
  return (
    <>
      <DocSection id="states" title="狀態" hint="States" description="只有一種尺寸；高度用 rows 調整，使用者可以往下拉高。">
        <Matrix
          rows={["default"] as const}
          columns={STATES}
          render={(_, state) => (
            <div className="w-56">
              <Textarea
                aria-label={state}
                placeholder="寫上面選項表達不了的事，例：一定要去清水寺"
                defaultValue={state === "placeholder" ? undefined : "想看夜景，不想排太多購物"}
                disabled={state === "disabled"}
                aria-invalid={state === "invalid" || undefined}
                {...forceState(state)}
              />
            </div>
          )}
        />
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>會超過一行的自由文字：旅遊風格描述、備註。</>,
            <>包在 <Code>Field</Code> 裡，用 <Code>optional</Code> 標「（選填）」。</>,
          ]}
          avoid={[<>單行就夠的值（名稱、金額）：用 Input。</>]}
        />
      </DocSection>
    </>
  );
}
