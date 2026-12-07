"use client";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle, type CardProps } from "@/components/ui/Card";

import { Code, DocSection, Example, Matrix, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

const TONES = allValues<NonNullable<CardProps["tone"]>>()(["default", "muted"]);
const PADDINGS = allValues<NonNullable<CardProps["padding"]>>()(["none", "sm", "md"]);

export default function CardDoc() {
  return (
    <>
      <DocSection id="variants" title="底色與內距" hint="Tone × Padding">
        <Matrix
          rows={TONES}
          columns={PADDINGS}
          render={(tone, padding) => (
            <Card tone={tone} padding={padding} className="w-48">
              <p className="text-sm">內容</p>
            </Card>
          )}
        />
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <div className="grid gap-6 lg:grid-cols-2">
          <Example title="行程的一天">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Day 1 · 京都</CardTitle>
                  <Badge>4 個景點</Badge>
                </div>
                <CardDescription>清水寺、二年坂、八坂神社、祇園</CardDescription>
              </CardHeader>
              <Card tone="muted" padding="sm" className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">住宿</span>
                <span>Hotel Kanra Kyoto</span>
              </Card>
              <div className="mt-4 flex justify-end gap-2">
                <Button variant="ghost" size="sm">
                  重新規劃
                </Button>
                <Button variant="outline" size="sm">
                  編輯
                </Button>
              </div>
            </Card>
          </Example>
          <Example title="padding=none：清單貼齊邊緣">
            <Card padding="none" className="overflow-hidden">
              <ul className="divide-y divide-border text-sm">
                {["伏見稻荷大社", "東福寺", "三十三間堂"].map((place) => (
                  <li key={place} className="px-5 py-3">
                    {place}
                  </li>
                ))}
              </ul>
            </Card>
          </Example>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>頁面上一組相關內容：表單、行程的一天、設定區塊。</>,
            <>卡片裡要再分區時用 <Code>tone=&quot;muted&quot;</Code>，不要卡片疊卡片框線。</>,
          ]}
          avoid={[<>自己用 div 加圓角、框線與底色拼出卡片。</>, <>整頁只有一張卡片：直接放在頁面上即可。</>]}
        />
      </DocSection>
    </>
  );
}
