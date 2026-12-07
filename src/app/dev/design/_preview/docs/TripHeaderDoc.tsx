"use client";

import { TripHeader } from "@/components/itinerary/TripHeader";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Ellipsis, SquarePen, Trash2, Upload } from "@/components/ui/icons";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";
import { TRIP } from "../itineraryFixtures";

/** 輸出成 PDF、刪除行程、編輯偏好 as on the mock-up, folded into a 「⋯」 menu. */
export function TripActions() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" shape="round" aria-label="行程動作">
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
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
  );
}

export default function TripHeaderDoc() {
  return (
    <>
      <DocSection id="variants" title="內容組合" hint="Content">
        <div className="flex max-w-3xl flex-col gap-6">
          <Example title="完整：名稱、人數天數、頁面動作">
            <TripHeader title={TRIP.title} meta={TRIP.meta} actions={<TripActions />} />
          </Example>
          <Example title="最少：只有名稱">
            <TripHeader title="京都三日" />
          </Example>
          <Example title="自訂圖示">
            <TripHeader title="首爾週末" meta="1 人・2 天 1 夜" icon={<span className="text-xl" aria-hidden>🌸</span>} />
          </Example>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>每個行程頁頂端放一次；頁面動作（編輯偏好、輸出成 PDF、刪除行程）收進「⋯」的 <Code>DropdownMenu</Code>，傳進 <Code>actions</Code>。</>,
            <><Code>meta</Code> 由頁面組好字串，例如「2 人・5 天 4 夜」。</>,
          ]}
          avoid={[<>在標題區放主要動作（primary）：行程頁的主要互動是聊天與拖拉。</>]}
        />
      </DocSection>
    </>
  );
}
