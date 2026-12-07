"use client";

import { Separator } from "@/components/ui/separator";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";

export default function SeparatorDoc() {
  return (
    <>
      <DocSection id="examples" title="組合範例" hint="Examples">
        <div className="grid gap-6 lg:grid-cols-2">
          <Example title="水平：分開上下兩組內容">
            <div className="text-sm">
              <p>住宿：Hotel Kanra Kyoto</p>
              <Separator className="my-3" />
              <p className="text-muted-foreground">退房 11:00</p>
            </div>
          </Example>
          <Example title="垂直：同一列的動作之間">
            <div className="flex h-5 items-center gap-3 text-sm">
              <span>列表</span>
              <Separator orientation="vertical" />
              <span>地圖</span>
            </div>
          </Example>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>
              預設是裝飾用，螢幕閱讀器會略過；真的在分開兩組不同的內容時加 <Code>decorative={"{false}"}</Code>。
            </>,
          ]}
          avoid={[
            <>
              用 <Code>border-t</Code> 或空的 div 自己畫線。
            </>,
            <>用分隔線代替間距：只是要留白就用 gap 或 margin。</>,
          ]}
        />
      </DocSection>
    </>
  );
}
