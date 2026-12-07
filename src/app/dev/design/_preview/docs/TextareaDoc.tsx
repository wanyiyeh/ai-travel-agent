"use client";

import type { ComponentProps } from "react";

import { Textarea } from "@/components/ui/textarea";

import { Code, DocSection, forceState, Matrix, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

type TextareaProps = ComponentProps<typeof Textarea>;

const VARIANTS = allValues<NonNullable<TextareaProps["variant"]>>()(["default", "bare"]);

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

      <DocSection
        id="variants"
        title="變體"
        hint="Variants"
        description="bare 沒有框線、底色與焦點框，給自己畫外框的容器用（聊天輸入框 ChatComposer）。"
      >
        <Matrix
          rows={VARIANTS}
          columns={["placeholder"] as const}
          render={(variant) => (
            <div className="w-56 rounded-lg border border-dashed border-border p-2">
              <Textarea variant={variant} aria-label={variant} rows={2} placeholder="問問 AI 助手..." />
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
