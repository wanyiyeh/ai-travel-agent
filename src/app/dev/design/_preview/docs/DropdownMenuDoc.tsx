"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Ellipsis, SquarePen, Trash2, Upload } from "@/components/ui/icons";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";

export default function DropdownMenuDoc() {
  const [showCosts, setShowCosts] = useState(true);
  const [currency, setCurrency] = useState("TWD");

  return (
    <>
      <DocSection
        id="variants"
        title="項目"
        hint="Items"
        description="一般項目、危險項目、勾選、單選、分組標題與子選單；滑過或用方向鍵移到的項目會換底色。"
      >
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">打開看所有項目</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuItem>
              <SquarePen />
              default
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive">
              <Trash2 />
              destructive
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem checked={showCosts} onCheckedChange={setShowCosts}>
              顯示花費
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>幣別</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={currency} onValueChange={setCurrency}>
              <DropdownMenuRadioItem value="TWD">新台幣</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="JPY">日圓</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>移到別天</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuItem>Day 1</DropdownMenuItem>
                <DropdownMenuItem>Day 2</DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </DropdownMenuContent>
        </DropdownMenu>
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
            <>
              觸發鈕用 <Code>Button</Code> 包在 <Code>DropdownMenuTrigger asChild</Code> 裡，圖示按鈕要有{" "}
              <Code>aria-label</Code>。
            </>,
            <>
              刪除類放最後，前面加 <Code>DropdownMenuSeparator</Code>，用 <Code>variant=&quot;destructive&quot;</Code>。
            </>,
          ]}
          avoid={[
            <>放主要動作：主要動作要直接看得到。</>,
            <>
              當成表單的下拉選擇：用 <Code>Select</Code>。
            </>,
          ]}
        />
      </DocSection>
    </>
  );
}
