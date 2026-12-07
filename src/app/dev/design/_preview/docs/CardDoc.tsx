"use client";

import type { ComponentProps } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import { Code, DocSection, Example, Matrix, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

type CardProps = ComponentProps<typeof Card>;

const TONES = allValues<NonNullable<CardProps["tone"]>>()(["default", "muted"]);
const SIZES = allValues<NonNullable<CardProps["size"]>>()(["default", "sm"]);

export default function CardDoc() {
  return (
    <>
      <DocSection id="variants" title="底色與內距" hint="Tone × Size">
        <Matrix
          rows={TONES}
          columns={SIZES}
          render={(tone, size) => (
            <Card tone={tone} size={size} className="w-48">
              <CardContent>
                <p className="text-sm">內容</p>
              </CardContent>
            </Card>
          )}
        />
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <div className="grid gap-6 lg:grid-cols-2">
          <Example title="行程的一天">
            <Card>
              <CardHeader>
                <CardTitle>Day 1 · 京都</CardTitle>
                <CardDescription>清水寺、二年坂、八坂神社、祇園</CardDescription>
                <CardAction>
                  <Badge>4 個景點</Badge>
                </CardAction>
              </CardHeader>
              <CardContent>
                <Card tone="muted" size="sm">
                  <CardContent className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">住宿</span>
                    <span>Hotel Kanra Kyoto</span>
                  </CardContent>
                </Card>
              </CardContent>
              <CardFooter className="justify-end">
                <Button variant="ghost" size="sm">
                  重新規劃
                </Button>
                <Button variant="outline" size="sm">
                  編輯
                </Button>
              </CardFooter>
            </Card>
          </Example>
          <Example title="清單貼齊邊緣：不包 CardContent，拿掉上下內距">
            <Card className="py-0">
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
            <>
              內容放在 <Code>CardHeader</Code>、<Code>CardContent</Code>、<Code>CardFooter</Code> 裡，左右內距由它們負責；標題旁的徽章或選單放{" "}
              <Code>CardAction</Code>。
            </>,
            <>卡片裡要再分區時用 <Code>tone=&quot;muted&quot;</Code>，不要卡片疊卡片框線。</>,
          ]}
          avoid={[<>自己用 div 加圓角、框線與底色拼出卡片。</>, <>整頁只有一張卡片：直接放在頁面上即可。</>]}
        />
      </DocSection>
    </>
  );
}
