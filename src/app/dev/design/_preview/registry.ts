// Every documented component and where /dev/design/components shows it. The
// sidebar, the component cards and the route list all come from here;
// registry.test.ts fails when a component file has no entry.

export const COMPONENT_GROUPS = [
  { id: "actions", label: "動作", hint: "Actions" },
  { id: "forms", label: "表單", hint: "Forms" },
  { id: "feedback", label: "回饋", hint: "Feedback" },
  { id: "layout", label: "版面", hint: "Layout" },
  { id: "itinerary", label: "行程", hint: "Itinerary" },
  { id: "chat", label: "聊天", hint: "Chat" },
] as const;

export type ComponentGroupId = (typeof COMPONENT_GROUPS)[number]["id"];

/** Folders under src/components whose every .tsx file must be documented here. */
export const DOCUMENTED_DIRS = ["ui", "itinerary", "conversation"] as const;

export interface ComponentEntry {
  /** URL segment: /dev/design/components/<slug>. */
  slug: string;
  name: string;
  group: ComponentGroupId;
  /** Path under src/components. */
  file: string;
  /** Named exports to import; defaults to [name]. */
  exports?: string[];
  /** One line: what it is for. */
  summary: string;
}

export const COMPONENTS: ComponentEntry[] = [
  {
    slug: "button",
    name: "Button",
    group: "actions",
    file: "ui/button.tsx",
    summary: "所有可點擊的動作",
  },
  {
    slug: "dropdown-menu",
    name: "DropdownMenu",
    group: "actions",
    file: "ui/dropdown-menu.tsx",
    exports: [
      "DropdownMenu",
      "DropdownMenuTrigger",
      "DropdownMenuContent",
      "DropdownMenuItem",
      "DropdownMenuSeparator",
    ],
    summary: "「⋯」後面的次要動作選單",
  },
  {
    slug: "toggle",
    name: "Toggle",
    group: "actions",
    file: "ui/toggle.tsx",
    summary: "可開關的選項與 chip",
  },
  {
    slug: "toggle-group",
    name: "ToggleGroup",
    group: "actions",
    file: "ui/toggle-group.tsx",
    exports: ["ToggleGroup", "ToggleGroupItem"],
    summary: "一組單選或多選的 Toggle，含模式切換",
  },
  {
    slug: "field",
    name: "Field",
    group: "forms",
    file: "ui/field.tsx",
    exports: [
      "Field",
      "FieldLabel",
      "FieldDescription",
      "FieldError",
      "FieldGroup",
      "FieldSet",
      "FieldLegend",
    ],
    summary: "標籤、控制項與說明文字",
  },
  {
    slug: "label",
    name: "Label",
    group: "forms",
    file: "ui/label.tsx",
    summary: "表單控制項的名稱",
  },
  {
    slug: "input",
    name: "Input",
    group: "forms",
    file: "ui/input.tsx",
    summary: "單行文字、數字、日期",
  },
  {
    slug: "textarea",
    name: "Textarea",
    group: "forms",
    file: "ui/textarea.tsx",
    summary: "多行自由輸入",
  },
  {
    slug: "select",
    name: "Select",
    group: "forms",
    file: "ui/select.tsx",
    exports: [
      "Select",
      "SelectTrigger",
      "SelectValue",
      "SelectContent",
      "SelectItem",
      "SelectGroup",
      "SelectLabel",
      "SelectSeparator",
    ],
    summary: "單選下拉選單",
  },
  {
    slug: "radio-group",
    name: "RadioGroup",
    group: "forms",
    file: "ui/radio-group.tsx",
    exports: ["RadioGroup", "RadioGroupItem"],
    summary: "一列一個的單選，選項可以有兩行文字",
  },
  {
    slug: "alert",
    name: "Alert",
    group: "feedback",
    file: "ui/alert.tsx",
    exports: ["Alert", "AlertTitle", "AlertDescription", "AlertAction"],
    summary: "錯誤、警告與通知訊息",
  },
  {
    slug: "badge",
    name: "Badge",
    group: "feedback",
    file: "ui/badge.tsx",
    summary: "狀態或分類的短標籤",
  },
  {
    slug: "spinner",
    name: "Spinner",
    group: "feedback",
    file: "ui/spinner.tsx",
    summary: "進行中的轉圈",
  },
  {
    slug: "icons",
    name: "Icons",
    group: "layout",
    file: "ui/icons.tsx",
    exports: ["SquarePen", "Trash2"],
    summary: "有動畫的圖示（PulsoIcon）",
  },
  {
    slug: "card",
    name: "Card",
    group: "layout",
    file: "ui/card.tsx",
    exports: [
      "Card",
      "CardHeader",
      "CardTitle",
      "CardDescription",
      "CardAction",
      "CardContent",
      "CardFooter",
    ],
    summary: "成組內容的容器",
  },
  {
    slug: "separator",
    name: "Separator",
    group: "layout",
    file: "ui/separator.tsx",
    summary: "區隔內容的細線",
  },
  {
    slug: "day-card",
    name: "DayCard",
    group: "itinerary",
    file: "itinerary/DayCard.tsx",
    exports: ["DayCard", "DayHeaderAction"],
    summary: "行程的一天：標題列與當天時間軸",
  },
  {
    slug: "stop-item",
    name: "StopItem",
    group: "itinerary",
    file: "itinerary/StopItem.tsx",
    summary: "時間軸上的一個景點",
  },
  {
    slug: "meal-item",
    name: "MealItem",
    group: "itinerary",
    file: "itinerary/MealItem.tsx",
    summary: "時間軸上的一餐或空的餐點位置",
  },
  {
    slug: "transit-leg",
    name: "TransitLeg",
    group: "itinerary",
    file: "itinerary/TransitLeg.tsx",
    summary: "移動日的跨城市交通",
  },
  {
    slug: "timeline-parts",
    name: "TimelineParts",
    group: "itinerary",
    file: "itinerary/TimelineParts.tsx",
    exports: [
      "ItemCard",
      "TimeOfDayDivider",
      "TravelConnector",
      "TimelineMarker",
    ],
    summary: "項目卡片外框、時段分隔、景點間交通、拖拉把手",
  },
  {
    slug: "trip-header",
    name: "TripHeader",
    group: "itinerary",
    file: "itinerary/TripHeader.tsx",
    summary: "行程頁頂端的名稱與動作",
  },
  {
    slug: "day-nav",
    name: "DayNav",
    group: "itinerary",
    file: "itinerary/DayNav.tsx",
    summary: "行程旁的每日圓點導覽",
  },
  {
    slug: "spending-card",
    name: "SpendingCard",
    group: "itinerary",
    file: "itinerary/SpendingCard.tsx",
    exports: ["SpendingCard", "type SpendingDay"],
    summary: "側欄的預估花費與每日明細",
  },
  {
    slug: "trash-drop-zone",
    name: "TrashDropZone",
    group: "itinerary",
    file: "itinerary/TrashDropZone.tsx",
    summary: "把景點拖進去刪除的資料夾",
  },
  {
    slug: "osm-itinerary-map",
    name: "OsmItineraryMap",
    group: "itinerary",
    file: "itinerary/OsmItineraryMap.tsx",
    summary: "OSM 行程的地圖：標記、每天的路線與地點資訊",
  },
  {
    slug: "chat-message",
    name: "ChatMessage",
    group: "chat",
    file: "conversation/ChatMessage.tsx",
    summary: "旅客與 AI 助理的一則訊息",
  },
  {
    slug: "quick-replies",
    name: "QuickReplies",
    group: "chat",
    file: "conversation/QuickReplies.tsx",
    exports: ["QuickReplies", "type QuickReply"],
    summary: "助理訊息下方的建議回答",
  },
  {
    slug: "place-options",
    name: "PlaceOptions",
    group: "chat",
    file: "conversation/PlaceOptions.tsx",
    exports: ["PlaceOptions", "PlaceFacts"],
    summary: "修改計畫裡選一個地點，或填條件重找",
  },
  {
    slug: "chat-composer",
    name: "ChatComposer",
    group: "chat",
    file: "conversation/ChatComposer.tsx",
    summary: "輸入訊息與送出",
  },
];

export function componentHref(slug: string) {
  return `/dev/design/components/${slug}`;
}

export function findComponent(slug: string) {
  return COMPONENTS.find((entry) => entry.slug === slug);
}

/** The import line shown at the top of a component page. */
export function importLine(entry: ComponentEntry) {
  return `import { ${(entry.exports ?? [entry.name]).join(", ")} } from "@/components/${entry.file.replace(/\.tsx?$/, "")}";`;
}
