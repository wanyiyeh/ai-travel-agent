import Link from "next/link";

// The itinerary-page mock-ups under review. Each is a full page with sample
// data; nothing here calls an API, and /dev/design is a 404 in production.

const MOCKUPS = [
  {
    slug: "earth",
    name: "大地色",
    mode: "淺色・深色",
    idea: "用設計系統現有的行程元件拼出的版本：左邊聊天、中間行程、右邊花費與垃圾桶資料夾。",
  },
  {
    slug: "tickets",
    name: "票券",
    mode: "深色",
    idea: "每天一張橫向票券：左側票根印日期與當天符號，右側是當天行程。預設瀏覽全部天數，可切成單日看當天摘要；右邊是預算加 AI 助理；拖拉時才出現刪除區，復原提示出現在同一個位置。",
  },
  {
    slug: "chapters",
    name: "章節",
    mode: "深色",
    idea: "像一本書：左邊目錄（依住宿輕輕分組）、中間每天以一條色帶開頭、右邊把預算和聊天合在一起。可切成單日放大一章；刪除與復原同票券版。",
  },
  {
    slug: "items",
    name: "行程項目排版",
    mode: "票券紙色・章節深色",
    idea: "只看一天裡的行程項目：六種排法並排比較類別怎麼分辨、景點之間的交通怎麼呈現、info 與問 AI 按鈕放哪。整列都能拖拉。",
  },
];

export default function MockupsIndex() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-4xl flex-col gap-10 px-6 py-12 md:px-10">
        <header className="flex flex-col gap-3">
          <h1 className="text-3xl font-bold">行程頁 mockup</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            每個版型都有同樣的功能：聊天、編輯時在項目旁叫出 AI 輸入框、拖拉換順序與換天、拖進刪除區、刪除後復原、行程動作選單。選定一版後，再把它的元件轉成正式元件。
          </p>
        </header>
        <div className="grid gap-4 md:grid-cols-2">
          {MOCKUPS.map((mockup) => (
            <Link
              key={mockup.slug}
              href={`/dev/design/mockups/${mockup.slug}`}
              className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 transition-colors hover:bg-accent"
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-lg font-semibold">{mockup.name}</span>
                <span className="text-xs text-muted-foreground">{mockup.mode}</span>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">{mockup.idea}</p>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
