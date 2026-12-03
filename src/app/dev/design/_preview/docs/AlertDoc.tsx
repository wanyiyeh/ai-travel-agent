"use client";

import { Alert, type AlertProps } from "@/components/ui/Alert";

import { Code, DocSection, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

const VARIANTS = allValues<NonNullable<AlertProps["variant"]>>()(["info", "success", "warning", "destructive"]);

const COPY: Record<(typeof VARIANTS)[number], { title: string; body: string }> = {
  info: { title: "行程以當地時間排列", body: "跨時區的航班會換算成抵達地的時間。" },
  success: { title: "行程已儲存", body: "可以在「已儲存的行程」找到它。" },
  warning: { title: "這天的景點比較多", body: "移動時間超過四小時，可以考慮刪掉一兩個。" },
  destructive: { title: "生成失敗", body: "Google 地點服務暫時沒有回應，請稍後再試一次。" },
};

export default function AlertDoc() {
  return (
    <>
      <DocSection id="variants" title="變體" hint="Variants">
        <div className="grid max-w-2xl gap-3">
          {VARIANTS.map((variant) => (
            <div key={variant} className="grid items-start gap-2 md:grid-cols-[8rem_1fr]">
              <span className="pt-3 font-mono text-xs">{variant}</span>
              <Alert variant={variant} title={COPY[variant].title}>
                {COPY[variant].body}
              </Alert>
            </div>
          ))}
          <div className="grid items-start gap-2 md:grid-cols-[8rem_1fr]">
            <span className="pt-3 font-mono text-xs">title only</span>
            <Alert variant="destructive" title="回程不能早於去程" />
          </div>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>整個表單或頁面層級的訊息；單一欄位的錯誤放在 <Code>Field</Code> 的 error。</>,
            <>標題說發生什麼事，內文說使用者可以怎麼做。</>,
            <>destructive 會自動加 <Code>role=&quot;alert&quot;</Code>，螢幕閱讀器立即唸出。</>,
          ]}
          avoid={[<>自己寫紅色或黃色的框。</>, <>短暫的操作回饋（已複製）：那是 toast，不是 Alert。</>]}
        />
      </DocSection>
    </>
  );
}
