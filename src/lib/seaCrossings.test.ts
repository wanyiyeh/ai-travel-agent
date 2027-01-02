import { describe, expect, it } from "vitest";

import {
  crossesSea,
  crossesToTaiwanIsland,
  goesRoundBay,
} from "@/lib/seaCrossings";

const at = (lat: number, lng: number) => ({ lat, lng });
const hakodate = at(41.7688, 140.7288);
const ishigaki = at(24.3405, 124.1556);
const ise = at(34.4875, 136.7093);
const nagoya = at(35.1815, 136.9066);
const yokohama = at(35.4437, 139.638);
const kamakura = at(35.3192, 139.5467);
const tokyo = at(35.6769, 139.7639);
const phuket = at(7.884, 98.391);
const krabi = at(8.063, 98.916);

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

// Story: a day out of 台東 or 高雄 never needs a boat or a flight (#787).
describe("crossesToTaiwanIsland (#787)", () => {
  const taitung = at(22.7934, 121.1233);
  const kaohsiung = at(22.6394, 120.302);
  const kenting = at(21.9469, 120.7979);
  const hualien = at(23.9932, 121.601);
  const greenIsland = at(22.6608, 121.4907);
  const orchidIsland = at(22.0446, 121.5482);
  const liuqiu = at(22.3424, 120.37);
  const magong = at(23.5665, 119.5793);

  it.each([
    ["台東 to 綠島", taitung, greenIsland],
    ["台東 to 蘭嶼", taitung, orchidIsland],
    ["花蓮 to 綠島", hualien, greenIsland],
    ["墾丁 to 綠島", kenting, greenIsland],
    ["墾丁 to 蘭嶼", kenting, orchidIsland],
    ["綠島 to 蘭嶼", greenIsland, orchidIsland],
    ["高雄 to 小琉球", kaohsiung, liuqiu],
    ["台南 to 小琉球", at(22.9971, 120.2127), liuqiu],
    ["東港 to 小琉球", at(22.4629, 120.449), liuqiu],
    ["墾丁 to 小琉球", kenting, liuqiu],
    ["高雄 to 澎湖", kaohsiung, magong],
    ["嘉義 to 澎湖", at(23.4792, 120.4411), magong],
    ["台中 to 澎湖", at(24.1369, 120.6852), magong],
  ])("%s goes over the water, either way", (_, from, to) => {
    expect(crossesToTaiwanIsland(from, to)).toBe(true);
    expect(crossesToTaiwanIsland(to, from)).toBe(true);
    expect(crossesSea(from, to)).toBe(true);
  });

  it.each([
    ["台東 to 三仙台", taitung, at(23.1235, 121.4125)],
    ["台東 to 花蓮", taitung, hualien],
    ["台東 to 墾丁", taitung, kenting],
    ["高雄 to 旗津", kaohsiung, at(22.6133, 120.2686)],
    ["高雄 to 東港", kaohsiung, at(22.4629, 120.449)],
    ["高雄 to 墾丁", kaohsiung, kenting],
    ["台南 to 七股", at(22.9971, 120.2127), at(23.11, 120.08)],
    ["綠島 to 朝日溫泉", greenIsland, at(22.6369, 121.5045)],
    ["小琉球's port to its far end", at(22.354, 120.383), at(22.325, 120.355)],
    ["馬公 to 漁翁島燈塔", magong, at(23.5636, 119.4692)],
  ])("%s does not", (_, from, to) => {
    expect(crossesSea(from, to)).toBe(false);
  });
});

describe("goesRoundBay (#726)", () => {
  it.each([
    ["普吉 to 甲米", phuket, krabi],
    ["普吉 to 虎穴寺", phuket, at(8.1265, 98.9227)],
    ["普吉 to 瑤諾島", phuket, at(8.12, 98.62)],
  ])("%s is far longer by road, either way", (_, from, to) => {
    expect(goesRoundBay(from, to)).toBe(true);
    expect(goesRoundBay(to, from)).toBe(true);
  });

  it.each([
    ["普吉 to 攀牙, at the head of the bay", phuket, at(8.451, 98.529)],
    ["普吉 to 考拉", phuket, at(8.64, 98.25)],
    ["甲米 to 攀牙", krabi, at(8.451, 98.529)],
    ["甲米 to 考拉", krabi, at(8.64, 98.25)],
    ["名古屋 to 伊勢, along the shore", nagoya, ise],
    ["東京 to 鎌倉", tokyo, kamakura],
    ["河內 to 寧平", at(21.02833, 105.85404), at(20.25725, 105.97189)],
    ["光州 to 順天", at(35.15946, 126.8515), at(34.9506, 127.4872)],
  ])("%s is not", (_, from, to) => {
    expect(goesRoundBay(from, to)).toBe(false);
  });
});
