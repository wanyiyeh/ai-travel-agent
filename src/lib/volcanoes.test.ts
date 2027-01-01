import { describe, expect, it } from "vitest";

import { isNearVolcano } from "@/lib/volcanoes";

describe("isNearVolcano", () => {
  it.each([
    ["大涌谷", 35.2442, 139.0197, true],
    ["洞爺湖's pier, by 有珠山", 42.5663, 140.819, true],
    ["登別地獄谷, by 倶多楽", 42.4985, 141.1487, true],
    ["河口湖, 16 km from 富士山", 35.5, 138.76, false],
    ["中禅寺湖, by a mountain not watched", 36.74, 139.49, false],
    ["東京", 35.6812, 139.7671, false],
  ])("%s", (_, lat, lng, near) => {
    expect(isNearVolcano({ lat, lng })).toBe(near);
  });
});
