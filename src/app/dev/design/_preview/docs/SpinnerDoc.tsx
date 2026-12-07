"use client";

import { Spinner } from "@/components/ui/spinner";

import { Code, DocSection, Matrix, Usage } from "../chrome/DocKit";

const SIZES = ["size-3", "size-4", "size-5", "size-6"] as const;
const COLORS = ["text-foreground", "text-muted-foreground", "text-info"] as const;

export default function SpinnerDoc() {
  return (
    <>
      <DocSection id="variants" title="大小與顏色" hint="Size × Color" description="沒有 variant：大小用 size-*，顏色跟著外層文字。">
        <Matrix rows={COLORS} columns={SIZES} render={(color, size) => <Spinner className={`${size} ${color}`} />} />
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner aria-hidden />
          正在找附近的餐廳…
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[<>區塊內容載入中，旁邊加一句說明。</>, <>預設以「載入中」報讀；旁邊已有文字說明時加 <Code>aria-hidden</Code>，避免重複唸。</>]}
          avoid={[<>按鈕裡自己放 Spinner：用 Button 的 <Code>loading</Code>。</>, <>整頁生成行程的長時間等待：用串流預覽。</>]}
        />
      </DocSection>
    </>
  );
}
