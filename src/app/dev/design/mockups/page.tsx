import Link from "next/link";

// The itinerary-page mock-ups under review. Each is a full page with sample
// data; nothing here calls an API, and /dev/design is a 404 in production.

type Mockup = { slug: string; name: string; mode: string; idea: string };

/** Whole itinerary pages: every one has the same features, laid out differently. */
const PAGES: Mockup[] = [
  {
    slug: "tickets",
    name: "票券",
    mode: "淺色・深色",
    idea: "收斂後的票券版（比較頁 converge-2 的優化版）：每天一張票券，桌機三欄（目錄、行程、預算加 AI）；手機與平板用頂部日期列、列上常駐 ⋯ 開底部面板、底部膠囊開 AI 對話，預算在標題下一行。顏色讀設計系統的 token。",
  },
  {
    slug: "cards",
    name: "卡片",
    mode: "淺色・深色",
    idea: "每天一張卡片，用設計系統現有的行程元件拼成：左邊聊天、中間行程、右邊花費與垃圾桶資料夾。",
  },
];

/** Parts of a page compared on their own, outside any page layout. */
const PARTS: Mockup[] = [
  {
    slug: "items",
    name: "行程項目排版",
    mode: "票券紙色・森林深色",
    idea: "只看一天裡的行程項目：幾種排法並排比較類別怎麼分辨、景點之間的交通怎麼呈現、info 與問 AI 按鈕放哪。整列都能拖拉。",
  },
];

function MockupGrid({
  title,
  note,
  mockups,
}: {
  title: string;
  note: string;
  mockups: Mockup[];
}) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{note}</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {mockups.map((mockup) => (
          <Link
            key={mockup.slug}
            href={`/dev/design/mockups/${mockup.slug}`}
            className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 transition-colors hover:bg-accent"
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-lg font-semibold">{mockup.name}</span>
              <span className="text-xs text-muted-foreground">
                {mockup.mode}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {mockup.idea}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function MockupsIndex() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-4xl flex-col gap-12 px-6 py-12 md:px-10">
        <header className="flex flex-col gap-3">
          <h1 className="text-3xl font-bold">行程頁 mockup</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            選定一版後，再把它的元件轉成正式元件。
          </p>
        </header>
        <MockupGrid
          title="頁面"
          note="完整的行程頁，功能相同：聊天、編輯時在項目旁叫出 AI 輸入框、拖拉換順序與換天、拖進刪除區、刪除後復原、行程動作選單。"
          mockups={PAGES}
        />
        <MockupGrid
          title="元件"
          note="頁面裡的單一部分，拿出來單獨比較排法。"
          mockups={PARTS}
        />
      </div>
    </div>
  );
}
