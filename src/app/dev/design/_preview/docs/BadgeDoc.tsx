"use client";

import type { ComponentProps } from "react";

import { Badge } from "@/components/ui/badge";

import { DocSection, Example, Matrix, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

type BadgeProps = ComponentProps<typeof Badge>;

const VARIANTS = allValues<NonNullable<BadgeProps["variant"]>>()([
  "default",
  "outline",
  "info",
  "success",
  "warning",
  "destructive",
]);
const SIZES = allValues<NonNullable<BadgeProps["size"]>>()(["default", "lg"]);

const LABEL: Record<(typeof VARIANTS)[number], string> = {
  default: "Day 2",
  outline: "可選",
  info: "AI 建議",
  success: "已訂位",
  warning: "營業時間短",
  destructive: "已歇業",
};

export default function BadgeDoc() {
  return (
    <>
      <DocSection id="variants" title="變體與尺寸" hint="Variants × Sizes">
        <Matrix rows={VARIANTS} columns={SIZES} render={(variant, size) => <Badge variant={variant} size={size}>{LABEL[variant]}</Badge>} />
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <Example title="景點列：名稱旁的狀態" className="max-w-md">
          <div className="flex items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="font-medium">伏見稻荷大社</span>
              <Badge variant="info">AI 建議</Badge>
            </div>
            <span className="font-mono text-xs text-muted-foreground">09:30</span>
          </div>
        </Example>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[<>一到四個字的狀態或分類。</>, <>顏色只表達狀態；分類用 default 或 outline。</>]}
          avoid={[<>可以點：用 Toggle 的 chip。</>, <>一列放三個以上 Badge。</>]}
        />
      </DocSection>
    </>
  );
}
