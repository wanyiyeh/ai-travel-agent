"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { Code, DocSection, Example, Matrix, Usage } from "../chrome/DocKit";

const STATES = ["default", "hint", "optional", "error"] as const;

export default function FieldDoc() {
  const [departure, setDeparture] = useState("");
  const [submitted, setSubmitted] = useState(false);

  return (
    <>
      <DocSection
        id="states"
        title="狀態"
        hint="States"
        description="Field 負責標籤、說明與錯誤；控制項透過 render prop 拿到 id 與 aria 屬性。"
      >
        <Matrix
          rows={["Input"] as const}
          columns={STATES}
          render={(_, state) => (
            <div className="w-52">
              <Field
                label="去程日期"
                optional={state === "optional"}
                hint={state === "hint" ? "以當地時間為準" : undefined}
                error={state === "error" ? "回程不能早於去程" : undefined}
              >
                {(control) => <Input type="date" {...control} />}
              </Field>
            </div>
          )}
        />
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <Example title="卡片裡的表單：送出後才顯示錯誤" className="max-w-xl">
          <Card>
            <CardHeader>
              <CardTitle>機票資訊</CardTitle>
            </CardHeader>
            <CardContent>
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                setSubmitted(true);
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="出發城市" error={submitted && !departure ? "請輸入出發城市" : undefined}>
                  {(control) => (
                    <Input
                      placeholder="例如：台北"
                      value={departure}
                      onChange={(event) => setDeparture(event.target.value)}
                      {...control}
                    />
                  )}
                </Field>
                <Field label="抵達城市">{(control) => <Input placeholder="例如：東京" {...control} />}</Field>
              </div>
              <Field label="旅遊風格描述" optional hint="寫上面選項表達不了的事">
                {(control) => <Textarea {...control} />}
              </Field>
              <Button type="submit" size="lg">
                生成行程
              </Button>
            </form>
            </CardContent>
          </Card>
        </Example>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>每個表單值都包一個 Field，把 <Code>{"{...control}"}</Code> 展開到控制項上。</>,
            <>非必填加 <Code>optional</Code>；必填不另外標星號。</>,
            <>錯誤訊息說明怎麼修，例如「回程不能早於去程」。</>,
          ]}
          avoid={[<>自己寫 <Code>&lt;label&gt;</Code> 與說明文字樣式。</>, <>使用者還沒送出就顯示錯誤。</>]}
        />
      </DocSection>
    </>
  );
}
