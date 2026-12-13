"use client";

import { Button } from "@/components/ui/button";
import * as Icons from "@/components/ui/icons";

import { Code, DocSection, Usage } from "../chrome/DocKit";

const ICON_NAMES = Object.keys(Icons).sort() as (keyof typeof Icons)[];

export default function IconsDoc() {
  return (
    <>
      <DocSection
        id="variants"
        title="圖示"
        hint="Icons"
        description="設計系統用到的圖示，來自 PulsoIcon。滑過或用 Tab 聚焦按鈕時播放各自的動畫；系統開啟「減少動態效果」時保持靜止。"
      >
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-2.5">
          {ICON_NAMES.map((name) => {
            const Icon = Icons[name];
            return (
              <li
                key={name}
                className="flex flex-col items-center gap-2 rounded-xl border border-border py-4"
              >
                <Button variant="ghost" size="icon" aria-label={name}>
                  <Icon />
                </Button>
                <span className="font-mono text-xs text-muted-foreground">
                  {name}
                </span>
              </li>
            );
          })}
        </ul>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>
              從 <Code>@/components/ui/icons</Code>{" "}
              匯入；需要新圖示時在那個檔案加一行，從{" "}
              <Code>pulsoicon-react/icons/&lt;檔名&gt;</Code> 匯出（名稱與
              lucide 相同）。
            </>,
            <>
              放在 Button、連結或 <Code>role=&quot;button&quot;</Code>{" "}
              裡，動畫才會在滑過、聚焦時播放。
            </>,
            <>
              由狀態觸發（例如拖到垃圾桶上方）時傳{" "}
              <Code>autoAnimated={"{false}"}</Code> 與 <Code>play</Code>。
            </>,
            <>
              大小用 <Code>size-*</Code>，顏色跟著外層文字；圖示本身是
              aria-hidden，按鈕要有 <Code>aria-label</Code>。
            </>,
          ]}
          avoid={[
            <>
              直接從 <Code>pulsoicon-react</Code> 匯入：套件沒有標 &quot;use
              client&quot;，伺服器元件會出錯；總入口會載入全部圖示，單元測試在
              Windows 上開檔數爆掉（lint 會擋）。
            </>,
            <>自己手畫 SVG 圖示。</>,
          ]}
        />
      </DocSection>
    </>
  );
}
