// Every documented component and where /dev/design shows it. The sidebar,
// the index on the foundations page and the route list all come from here;
// registry.test.ts fails when a component file has no entry.

export const COMPONENT_GROUPS = [
  { id: "actions", label: "動作", hint: "Actions" },
  { id: "forms", label: "表單", hint: "Forms" },
  { id: "feedback", label: "回饋", hint: "Feedback" },
  { id: "layout", label: "版面", hint: "Layout" },
] as const;

export type ComponentGroupId = (typeof COMPONENT_GROUPS)[number]["id"];

/** Folders under src/components whose every .tsx file must be documented here. */
export const DOCUMENTED_DIRS = ["ui"] as const;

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
