"use client";

import { TrashDropZone } from "@/components/itinerary/TrashDropZone";

import { Code, DocSection, Matrix, Usage } from "../chrome/DocKit";

export default function TrashDropZoneDoc() {
  return (
    <>
      <DocSection id="states" title="狀態" hint="States" description="拖曳中的項目移到上方時傳 active，資料夾變深、紙張往上浮。">
        <Matrix
          rows={["default"] as const}
          columns={["idle", "active"] as const}
          render={(_, state) => (
            <div className="w-56">
              <TrashDropZone active={state === "active"} />
            </div>
          )}
        />
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>頁面用 dnd-kit 的 <Code>useDroppable</Code>，把 <Code>setNodeRef</Code> 傳給 <Code>ref</Code>、<Code>isOver</Code> 傳給 <Code>active</Code>。</>,
            <>放開後的刪除照一般刪除流程（可復原的提示），元件本身不刪任何東西。</>,
          ]}
          avoid={[<>當成唯一的刪除方式：每個項目仍保留刪除按鈕，鍵盤與手機才能用。</>]}
        />
      </DocSection>
    </>
  );
}
