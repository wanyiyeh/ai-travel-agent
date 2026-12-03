// Every primitive in src/components/ui and where /dev/design documents it.
// The sidebar, the index on the foundations page and the route list all come
// from here; registry.test.ts fails when a primitive has no entry.

export const COMPONENT_GROUPS = [
  { id: "actions", label: "動作", hint: "Actions" },
  { id: "forms", label: "表單", hint: "Forms" },
  { id: "feedback", label: "回饋", hint: "Feedback" },
  { id: "layout", label: "版面", hint: "Layout" },
] as const;

export type ComponentGroupId = (typeof COMPONENT_GROUPS)[number]["id"];

export interface ComponentEntry {
  /** URL segment: /dev/design/<slug>. */
  slug: string;
  name: string;
  group: ComponentGroupId;
  /** File under src/components/ui. */
  file: string;
  /** One line: what it is for. */
  summary: string;
}

export const COMPONENTS: ComponentEntry[] = [
  { slug: "button", name: "Button", group: "actions", file: "Button.tsx", summary: "所有可點擊的動作" },
  { slug: "toggle", name: "Toggle", group: "actions", file: "Toggle.tsx", summary: "可開關的選項與 chip" },
  {
    slug: "segmented-control",
    name: "SegmentedControl",
    group: "actions",
    file: "SegmentedControl.tsx",
    summary: "二到四個互斥模式，永遠選一個",
  },
  { slug: "field", name: "Field", group: "forms", file: "Field.tsx", summary: "標籤、控制項與說明文字" },
  { slug: "input", name: "Input", group: "forms", file: "Input.tsx", summary: "單行文字、數字、日期" },
  { slug: "textarea", name: "Textarea", group: "forms", file: "Textarea.tsx", summary: "多行自由輸入" },
  { slug: "select", name: "Select", group: "forms", file: "Select.tsx", summary: "原生下拉選單" },
  { slug: "alert", name: "Alert", group: "feedback", file: "Alert.tsx", summary: "錯誤、警告與通知訊息" },
  { slug: "badge", name: "Badge", group: "feedback", file: "Badge.tsx", summary: "狀態或分類的短標籤" },
  { slug: "spinner", name: "Spinner", group: "feedback", file: "Spinner.tsx", summary: "進行中的轉圈" },
  { slug: "card", name: "Card", group: "layout", file: "Card.tsx", summary: "成組內容的容器" },
];

/** Files in src/components/ui that are helpers, not components. */
export const NON_COMPONENT_FILES = ["styles.ts"];

export function findComponent(slug: string) {
  return COMPONENTS.find((entry) => entry.slug === slug);
}
