"use client";

import { ChatMessage } from "@/components/conversation/ChatMessage";
import { QuickReplies } from "@/components/conversation/QuickReplies";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";
import { CHAT_CONTEXT, CHAT_QUICK_REPLIES } from "../chatFixtures";
import { allValues } from "../lib/allValues";

type Role = Parameters<typeof ChatMessage>[0]["role"];
const ROLES = allValues<Role>()(["user", "assistant"]);

export default function ChatMessageDoc() {
  return (
    <>
      <DocSection id="variants" title="兩種角色" hint="Roles">
        <div className="flex max-w-sm flex-col gap-6">
          {ROLES.map((role) => (
            <Example key={role} title={role}>
              <ChatMessage role={role}>{role === "user" ? "這天行程我不喜歡" : "沒問題，你想怎麼調整？"}</ChatMessage>
            </Example>
          ))}
        </div>
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <Example title="從行程項目送出的訊息帶 context，助理回覆接 QuickReplies" className="max-w-sm">
          <div className="flex flex-col gap-5">
            <ChatMessage role="user" context={CHAT_CONTEXT}>
              這天行程我不喜歡
            </ChatMessage>
            <ChatMessage role="assistant">
              <p>沒問題，你想怎麼調整？</p>
              <QuickReplies options={CHAT_QUICK_REPLIES} onSelect={() => {}} onOther={() => {}} />
            </ChatMessage>
          </div>
        </Example>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>使用者從行程上某一天或某個景點發問時，把指涉的內容放 <Code>context</Code>，不要塞進訊息本文。</>,
            <>助理的建議選項放在 <Code>children</Code> 裡、訊息文字後面。</>,
          ]}
          avoid={[<>用泡泡顯示助理訊息：只有旅客的訊息有底色。</>]}
        />
      </DocSection>
    </>
  );
}
