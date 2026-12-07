"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { Code, DocSection, Example, Matrix, Usage } from "../chrome/DocKit";

const STATES = ["default", "hint", "optional", "error"] as const;

/** "（選填）" after a label. */
function Optional() {
  return <span className="font-normal">（選填）</span>;
}

export default function FieldDoc() {
  const [departure, setDeparture] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const departureError = submitted && !departure;

  return (
    <>
      <DocSection
        id="states"
        title="狀態"
        hint="States"
        description="Field 排好標籤、控制項、說明與錯誤；id 與 aria 屬性由使用的地方接上。"
      >
        <Matrix
          rows={["Input"] as const}
          columns={STATES}
          render={(_, state) => {
            const id = `field-doc-${state}`;
            const message = state === "hint" ? "以當地時間為準" : state === "error" ? "回程不能早於去程" : undefined;
            return (
              <div className="w-52">
                <Field data-invalid={state === "error" || undefined}>
                  <FieldLabel htmlFor={id}>
                    去程日期
                    {state === "optional" && <Optional />}
                  </FieldLabel>
                  <Input
                    id={id}
                    type="date"
                    aria-invalid={state === "error" || undefined}
                    aria-describedby={message ? `${id}-message` : undefined}
                  />
                  {state === "hint" && <FieldDescription id={`${id}-message`}>{message}</FieldDescription>}
                  {state === "error" && <FieldError id={`${id}-message`}>{message}</FieldError>}
                </Field>
              </div>
            );
          }}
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
                onSubmit={(event) => {
                  event.preventDefault();
                  setSubmitted(true);
                }}
              >
                <FieldGroup className="gap-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field data-invalid={departureError || undefined}>
                      <FieldLabel htmlFor="field-doc-departure">出發城市</FieldLabel>
                      <Input
                        id="field-doc-departure"
                        placeholder="例如：台北"
                        value={departure}
                        onChange={(event) => setDeparture(event.target.value)}
                        aria-invalid={departureError || undefined}
                        aria-describedby={departureError ? "field-doc-departure-error" : undefined}
                      />
                      {departureError && <FieldError id="field-doc-departure-error">請輸入出發城市</FieldError>}
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="field-doc-arrival">抵達城市</FieldLabel>
                      <Input id="field-doc-arrival" placeholder="例如：東京" />
                    </Field>
                  </div>
                  <Field>
                    <FieldLabel htmlFor="field-doc-style">
                      旅遊風格描述
                      <Optional />
                    </FieldLabel>
                    <Textarea id="field-doc-style" aria-describedby="field-doc-style-hint" />
                    <FieldDescription id="field-doc-style-hint">寫上面選項表達不了的事</FieldDescription>
                  </Field>
                  <Button type="submit" size="lg">
                    生成行程
                  </Button>
                </FieldGroup>
              </form>
            </CardContent>
          </Card>
        </Example>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>
              每個表單值一個 <Code>Field</Code>：<Code>FieldLabel</Code>、控制項、<Code>FieldDescription</Code> 或{" "}
              <Code>FieldError</Code>。一組欄位用 <Code>FieldGroup</Code>，一組選項用 <Code>FieldSet</Code> 加{" "}
              <Code>FieldLegend</Code>。
            </>,
            <>
              自己接上無障礙屬性：<Code>FieldLabel htmlFor</Code> 對上控制項的 <Code>id</Code>；有說明或錯誤時控制項加{" "}
              <Code>aria-describedby</Code> 指向它；錯誤時控制項加 <Code>aria-invalid</Code>、Field 加{" "}
              <Code>data-invalid</Code>。
            </>,
            <>非必填在標籤後加「（選填）」；必填不另外標星號。</>,
            <>
              錯誤訊息說明怎麼修，例如「回程不能早於去程」。<Code>FieldError</Code> 會以{" "}
              <Code>role=&quot;alert&quot;</Code> 唸出。
            </>,
          ]}
          avoid={[
            <>
              自己寫 <Code>&lt;label&gt;</Code> 與說明文字樣式。
            </>,
            <>使用者還沒送出就顯示錯誤。</>,
          ]}
        />
      </DocSection>
    </>
  );
}
