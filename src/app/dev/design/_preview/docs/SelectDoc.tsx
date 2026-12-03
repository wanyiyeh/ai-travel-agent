"use client";

import { Select, type SelectProps } from "@/components/ui/Select";

import { DocSection, forceState, Matrix, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";

const SIZES = allValues<NonNullable<SelectProps["size"]>>()(["sm", "md"]);
const STATES = ["default", "focus-visible", "invalid", "disabled"] as const;

function Options() {
  return (
    <>
      <option value="walk">步行</option>
      <option value="transit">大眾運輸</option>
      <option value="drive">開車</option>
    </>
  );
}

export default function SelectDoc() {
  return (
    <>
      <DocSection id="variants" title="尺寸" hint="Sizes">
        <Matrix
          rows={SIZES}
          columns={["default"] as const}
          render={(size) => (
            <div className="w-48">
              <Select size={size} aria-label="交通方式" defaultValue="transit">
                <Options />
              </Select>
            </div>
          )}
        />
      </DocSection>

      <DocSection id="states" title="狀態" hint="States">
        <Matrix
          rows={["md"] as const}
          columns={STATES}
          render={(size, state) => (
            <div className="w-44">
              <Select
                size={size}
                aria-label={state}
                defaultValue="transit"
                disabled={state === "disabled"}
                aria-invalid={state === "invalid" || undefined}
                {...forceState(state)}
              >
                <Options />
              </Select>
            </div>
          )}
        />
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[<>五個以上、或文字較長的單選。</>, <>手機上要用系統原生選單的地方。</>]}
          avoid={[<>二到四個短選項：用 SegmentedControl 或 Toggle，選項一眼看得到。</>, <>需要搜尋的長清單（城市、機場）：用搜尋式下拉。</>]}
        />
      </DocSection>
    </>
  );
}
