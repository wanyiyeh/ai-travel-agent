"use client";

import type { ComponentProps, ComponentType } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "@/components/ui/icons";

import { Code, DocSection, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

type AlertProps = ComponentProps<typeof Alert>;

const VARIANTS = allValues<NonNullable<AlertProps["variant"]>>()(["default", "info", "success", "warning", "destructive"]);

const COPY: Record<(typeof VARIANTS)[number], { icon: ComponentType; title: string; body: string }> = {
  default: { icon: Info, title: "匯率每天更新一次", body: "金額以生成當天的匯率換算。" },
  info: { icon: Info, title: "行程以當地時間排列", body: "跨時區的航班會換算成抵達地的時間。" },
  success: { icon: CircleCheck, title: "行程已儲存", body: "可以在「已儲存的行程」找到它。" },
  warning: { icon: TriangleAlert, title: "這天的景點比較多", body: "移動時間超過四小時，可以考慮刪掉一兩個。" },
  destructive: { icon: CircleAlert, title: "生成失敗", body: "Google 地點服務暫時沒有回應，請稍後再試一次。" },
};

export default function AlertDoc() {
  return (
    <>
      <DocSection id="variants" title="變體" hint="Variants">
        <div className="grid max-w-2xl gap-3">
          {VARIANTS.map((variant) => {
            const { icon: Icon, title, body } = COPY[variant];
            return (
              <div key={variant} className="grid items-start gap-2 md:grid-cols-[8rem_1fr]">
                <span className="pt-3 font-mono text-xs">{variant}</span>
                <Alert variant={variant}>
                  <Icon />
                  <AlertTitle>{title}</AlertTitle>
                  <AlertDescription>{body}</AlertDescription>
                </Alert>
              </div>
            );
          })}
          <div className="grid items-start gap-2 md:grid-cols-[8rem_1fr]">
            <span className="pt-3 font-mono text-xs">title only</span>
            <Alert variant="destructive">
              <CircleAlert />
              <AlertTitle>回程不能早於去程</AlertTitle>
            </Alert>
          </div>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>整個表單或頁面層級的訊息；單一欄位的錯誤放在 <Code>Field</Code> 的錯誤訊息。</>,
            <>
              圖示放第一個，接 <Code>AlertTitle</Code> 說發生什麼事、<Code>AlertDescription</Code> 說使用者可以怎麼做。狀態對應的圖示：info{" "}
              <Code>Info</Code>、success <Code>CircleCheck</Code>、warning <Code>TriangleAlert</Code>、destructive{" "}
              <Code>CircleAlert</Code>。
            </>,
            <>destructive 會自動加 <Code>role=&quot;alert&quot;</Code>，螢幕閱讀器立即唸出；其他變體是 <Code>role=&quot;status&quot;</Code>。</>,
          ]}
          avoid={[<>自己寫紅色或黃色的框。</>, <>短暫的操作回饋（已複製）：那是 toast，不是 Alert。</>]}
        />
      </DocSection>
    </>
  );
}
