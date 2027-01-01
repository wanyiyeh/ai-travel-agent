import { describe, expect, it } from "vitest";

import { crossesSea } from "@/lib/seaCrossings";

const at = (lat: number, lng: number) => ({ lat, lng });
const hakodate = at(41.7688, 140.7288);
const ishigaki = at(24.3405, 124.1556);
const ise = at(34.4875, 136.7093);
const nagoya = at(35.1815, 136.9066);
const yokohama = at(35.4437, 139.638);
const kamakura = at(35.3192, 139.5467);
const tokyo = at(35.6769, 139.7639);

describe("crossesSea (#713)", () => {
  it.each([
    ["函館 to 大間崎", hakodate, at(41.546, 140.913)],
    ["石垣 to 西表島's トゥドゥマリの浜", ishigaki, at(24.424, 123.773)],
    ["石垣 to 小浜島's はいむるぶし", ishigaki, at(24.328, 124.003)],
    ["伊勢 to 羽豆岬", ise, at(34.697, 136.973)],
    ["伊勢 to 恋路ヶ浜", ise, at(34.581, 137.03)],
    ["横浜 to 富津岬", yokohama, at(35.313, 139.784)],
    ["鎌倉 to 富津岬", kamakura, at(35.313, 139.784)],
    ["東京 to 富津岬", tokyo, at(35.313, 139.784)],
  ])("%s goes over the water, either way", (_, from, to) => {
    expect(crossesSea(from, to)).toBe(true);
    expect(crossesSea(to, from)).toBe(true);
  });

  it.each([
    ["函館 to 大沼", hakodate, at(41.989, 140.666)],
    ["石垣 to 川平石崎", ishigaki, at(24.479, 124.113)],
    ["石垣 to 平久保崎", ishigaki, at(24.612, 124.316)],
    ["伊勢 to 大王崎", ise, at(34.279, 136.901)],
    ["名古屋 to 羽豆岬, on its own side", nagoya, at(34.697, 136.973)],
    ["横浜 to 観音崎", yokohama, at(35.256, 139.746)],
    ["東京 to 観音崎", tokyo, at(35.256, 139.746)],
    [
      "横浜 to 谷津干潟, round the head of the bay",
      yokohama,
      at(35.682, 140.005),
    ],
    ["鎌倉 to 江の島, over a bridge", kamakura, at(35.2997, 139.4803)],
  ])("%s does not", (_, from, to) => {
    expect(crossesSea(from, to)).toBe(false);
  });
});
