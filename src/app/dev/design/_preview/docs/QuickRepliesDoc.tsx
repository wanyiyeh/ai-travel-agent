"use client";

import { useState } from "react";

import { QuickReplies } from "@/components/conversation/QuickReplies";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";
import { CHAT_QUICK_REPLIES } from "../chatFixtures";

export default function QuickRepliesDoc() {
  const [picked, setPicked] = useState<string>();
  return (
    <>
      <DocSection id="variants" title="有無「其他」" hint="Variants">
        <div className="grid max-w-2xl gap-6 sm:grid-cols-2">
          <Example title={picked ? `選了：${picked}` : "有 onOther：最後一列回到輸入框"}>
            <QuickReplies options={CHAT_QUICK_REPLIES} onSelect={(option) => setPicked(option.label)} onOther={() => setPicked("其他")} />
          </Example>
          <Example title="只有建議">
            <QuickReplies options={CHAT_QUICK_REPLIES.slice(0, 2)} onSelect={() => {}} />
          </Example>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>二到四個建議；點了等於送出那句話。</>,
            <>要旅客自己打字時加 <Code>onOther</Code>，讓輸入框取得焦點。</>,
          ]}
          avoid={[<>放需要確認才能做的危險動作（刪除整天）卻不再問一次。</>]}
        />
      </DocSection>
    </>
  );
}
