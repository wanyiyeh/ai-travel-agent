"use client";

import { useState } from "react";

import { ChatComposer, type ChatComposerProps } from "@/components/conversation/ChatComposer";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

const PLACEMENTS = allValues<NonNullable<ChatComposerProps["placement"]>>()(["docked", "floating"]);

function Demo({ placement, disabled }: { placement: (typeof PLACEMENTS)[number]; disabled?: boolean }) {
  const [value, setValue] = useState("");
  const [sent, setSent] = useState<string>();
  return (
    <div className="flex flex-col gap-2">
      <ChatComposer placement={placement} value={value} onValueChange={setValue} onSubmit={(text) => { setSent(text); setValue(""); }} disabled={disabled} />
      {sent && <p className="text-xs text-muted-foreground">送出：{sent}</p>}
    </div>
  );
}

export default function ChatComposerDoc() {
  return (
    <>
      <DocSection id="variants" title="位置" hint="Placement">
        <div className="grid max-w-2xl gap-6 sm:grid-cols-2">
          {PLACEMENTS.map((placement) => (
            <Example key={placement} title={placement}>
              <Demo placement={placement} />
            </Example>
          ))}
        </div>
      </DocSection>

      <DocSection id="states" title="狀態" hint="States">
        <div className="max-w-xs">
          <Example title="disabled：助理回覆中">
            <Demo placement="docked" disabled />
          </Example>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>聊天欄底部用 <Code>docked</Code>；在行程上點某個項目後浮出的輸入框用 <Code>floating</Code>。</>,
            <>Enter 送出、Shift+Enter 換行；輸入法選字中按 Enter 不會送出。</>,
          ]}
          avoid={[<>自己用 Textarea 加按鈕拼一個；需要不同樣子就加 placement。</>]}
        />
      </DocSection>
    </>
  );
}
