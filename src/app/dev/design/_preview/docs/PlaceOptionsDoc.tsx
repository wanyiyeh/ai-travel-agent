"use client";

import { useState } from "react";

import {
  PlaceOptions,
  type PlaceSearch,
} from "@/components/conversation/PlaceOptions";
import { PICKER_REQUEST_MAX_LENGTH } from "@/lib/inputLimits";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";
import { CHAT_PLACE_OPTIONS } from "../chatFixtures";

function Demo({
  count,
  ...initial
}: { count?: number } & Partial<PlaceSearch>) {
  const [value, setValue] = useState(CHAT_PLACE_OPTIONS[0].id);
  const [open, setOpen] = useState(initial.open ?? false);
  const [text, setText] = useState(initial.text ?? "");
  return (
    <PlaceOptions
      label="第2天的晚餐換成"
      options={CHAT_PLACE_OPTIONS.slice(0, count)}
      value={value}
      onValueChange={setValue}
      search={{
        searching: false,
        maxLength: PICKER_REQUEST_MAX_LENGTH,
        placeholder: "例：壽司",
        onSearch: () => {},
        ...initial,
        open,
        onOpen: () => setOpen(true),
        text,
        onTextChange: setText,
      }}
    />
  );
}

export default function PlaceOptionsDoc() {
  return (
    <>
      <DocSection id="variants" title="選項數量" hint="Variants">
        <div className="grid max-w-3xl gap-6 sm:grid-cols-2">
          <Example title="三個地點與「其他」">
            <Demo />
          </Example>
          <Example title="只找到一個">
            <Demo count={1} />
          </Example>
        </div>
      </DocSection>

      <DocSection id="states" title="「其他」的狀態" hint="States">
        <div className="grid max-w-3xl gap-6 sm:grid-cols-2">
          <Example title="重找中">
            <Demo open text="壽司" searching />
          </Example>
          <Example title="找不到：選項與選擇都保留">
            <Demo open text="和牛" message="附近找不到符合「和牛」的店。" />
          </Example>
          <Example title="今天不能重找">
            <Demo
              open
              disabled
              message="今天的聊天次數用完了。還是可以選上面的地點再確認。"
            />
          </Example>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>旅客要從幾個找好的地點裡選一個，按確認才寫入行程。</>,
            <>
              <Code>facts</Code> 只放地點資料裡有的事；不知道有沒有營業就不寫。
            </>,
          ]}
          avoid={[
            <>
              點了就送出的建議回答：用 <Code>QuickReplies</Code>。
            </>,
            <>顯示模型寫的推薦理由（ADR-0048）。</>,
          ]}
        />
      </DocSection>
    </>
  );
}
