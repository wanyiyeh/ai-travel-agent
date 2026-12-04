"use client";

import { Button, type ButtonProps } from "@/components/ui/Button";

import { Code, DocSection, Example, forceState, Matrix, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

const VARIANTS = allValues<NonNullable<ButtonProps["variant"]>>()([
  "primary",
  "secondary",
  "outline",
  "soft",
  "ghost",
  "destructive",
  "link",
  "link-danger",
]);
const SHAPES = allValues<NonNullable<ButtonProps["shape"]>>()(["default", "round"]);
const SIZES = allValues<NonNullable<ButtonProps["size"]>>()(["sm", "md", "lg", "icon-sm", "icon"]);
const TEXT_SIZES = SIZES.filter((size) => !size.startsWith("icon"));
const ICON_SIZES = SIZES.filter((size) => size.startsWith("icon"));
const STATES = ["default", "hover", "focus-visible", "active", "disabled", "loading"] as const;

function PlusIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden>
      <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" />
    </svg>
  );
}

export default function ButtonDoc() {
  return (
    <>
      <DocSection id="variants" title="變體與尺寸" hint="Variants × Sizes">
        <Matrix
          rows={VARIANTS}
          columns={TEXT_SIZES}
          render={(variant, size) => (
            <Button variant={variant} size={size}>
              生成行程
            </Button>
          )}
        />
        <p className="mt-6 mb-2 text-xs text-muted-foreground">只有圖示的按鈕：一定要加 aria-label</p>
        <Matrix
          rows={VARIANTS.filter((variant) => !variant.startsWith("link"))}
          columns={ICON_SIZES}
          render={(variant, size) => (
            <Button variant={variant} size={size} aria-label="新增景點">
              <PlusIcon />
            </Button>
          )}
        />
        <p className="mt-6 mb-2 text-xs text-muted-foreground">形狀：圓形用在景點卡片的動作與聊天的送出鈕</p>
        <Matrix
          rows={["primary", "soft"] as const}
          columns={SHAPES}
          render={(variant, shape) => (
            <Button variant={variant} size="icon-sm" shape={shape} aria-label="新增景點">
              <PlusIcon />
            </Button>
          )}
        />
      </DocSection>

      <DocSection
        id="states"
        title="狀態"
        hint="States"
        description="hover、focus-visible、active 用 data-force-state 固定顯示，跟真的滑鼠與鍵盤操作是同一份樣式。"
      >
        <Matrix
          rows={VARIANTS}
          columns={STATES}
          render={(variant, state) => (
            <Button
              variant={variant}
              disabled={state === "disabled"}
              loading={state === "loading"}
              {...forceState(state)}
            >
              儲存
            </Button>
          )}
        />
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <div className="grid gap-6 lg:grid-cols-2">
          <Example title="表單送出：一個 primary，其餘降級">
            <div className="flex flex-col gap-3">
              <Button size="lg" className="w-full">
                生成行程
              </Button>
              <div className="flex justify-between">
                <Button variant="ghost" size="sm">
                  清除表單
                </Button>
                <Button variant="link" size="sm">
                  看範例行程
                </Button>
              </div>
            </div>
          </Example>
          <Example title="對話框底部：取消在左、確認在右">
            <div className="flex justify-end gap-2">
              <Button variant="outline">取消</Button>
              <Button variant="destructive">刪除這一天</Button>
            </div>
          </Example>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>一個畫面最多一個 <Code>primary</Code>，其他動作用 secondary、outline 或 ghost。</>,
            <>卡片上安靜但要看得到的圖示動作（景點的編輯、刪除）用 <Code>soft</Code> 加 <Code>shape=&quot;round&quot;</Code>。</>,
            <>非同步動作用 <Code>loading</Code>，不要自己放 Spinner 或改文字。</>,
            <>不能復原的動作（刪除、清空）用 <Code>destructive</Code>；夾在其他文字動作旁、低調的刪除用 <Code>link-danger</Code>。</>,
            <>寬度用 <Code>className=&quot;w-full&quot;</Code> 調整；顏色、高度只透過 variant 與 size。</>,
          ]}
          avoid={[
            <>自己寫 <Code>&lt;button className=&quot;bg-…&quot;&gt;</Code>。</>,
            <>用 className 覆寫顏色或圓角；需要新樣式就新增 variant。</>,
            <>只有圖示卻沒有 <Code>aria-label</Code>。</>,
            <>導到其他頁面用 Button；那是連結，用 <Code>&lt;Link&gt;</Code>。</>,
          ]}
        />
      </DocSection>
    </>
  );
}
