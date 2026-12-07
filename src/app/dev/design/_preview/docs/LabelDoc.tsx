"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";

export default function LabelDoc() {
  return (
    <>
      <DocSection id="examples" title="組合範例" hint="Examples">
        <Example title="單獨使用：htmlFor 指向控制項的 id" className="max-w-xs">
          <div className="flex flex-col gap-2">
            <Label htmlFor="label-doc-city">出發城市</Label>
            <Input id="label-doc-city" placeholder="例如：台北" />
          </div>
        </Example>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>
              表單裡一律用 <Code>Field</Code> 的 <Code>FieldLabel</Code>；Label 留給表單以外、只需要一個名稱的控制項。
            </>,
            <>
              點標籤會聚焦到控制項，所以 <Code>htmlFor</Code> 一定要對上 id。
            </>,
          ]}
          avoid={[<>用一般文字或 placeholder 當標籤。</>]}
        />
      </DocSection>
    </>
  );
}
