"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  dropdownMenuItemVariants,
} from "@/components/ui/DropdownMenu";
import { Ellipsis, SquarePen, Trash2, Upload } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";
import type { VariantProps } from "class-variance-authority";

const VARIANTS = allValues<NonNullable<VariantProps<typeof dropdownMenuItemVariants>["variant"]>>()(["default", "destructive"]);

export default function DropdownMenuDoc() {
  return (
    <>
      <DocSection id="variants" title="項目" hint="Items" description="一般項目與刪除類的危險項目；滑過或用方向鍵移到的項目會換底色。">
        {/* Static copies of the items, so both looks show without opening the menu. */}
        <div className="flex w-56 flex-col rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg">
          {VARIANTS.map((variant) => (
            <div key={variant} className={cn(dropdownMenuItemVariants({ variant }))}>
              {variant === "destructive" ? <Trash2 /> : <SquarePen />}
              {variant}
            </div>
          ))}
        </div>
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <Example title="行程標題的「⋯」：點開試試，方向鍵移動、Esc 關閉">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" shape="round" aria-label="行程動作">
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem>
                <SquarePen />
                編輯偏好
              </DropdownMenuItem>
              <DropdownMenuItem>
                <Upload />
                輸出成 PDF
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">
                <Trash2 />
                刪除行程
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </Example>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>放次要動作：空間不夠排一列文字按鈕，或動作不常用時。</>,
            <>觸發鈕用 <Code>Button</Code> 包在 <Code>DropdownMenuTrigger asChild</Code> 裡，圖示按鈕要有 <Code>aria-label</Code>。</>,
            <>刪除類放最後，前面加 <Code>DropdownMenuSeparator</Code>，用 <Code>variant=&quot;destructive&quot;</Code>。</>,
          ]}
          avoid={[<>放主要動作：主要動作要直接看得到。</>, <>當成表單的下拉選擇：用 <Code>Select</Code>。</>]}
        />
      </DocSection>
    </>
  );
}
