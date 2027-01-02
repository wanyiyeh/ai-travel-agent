// #676: Chinese names corrected by hand, where the one in OpenStreetMap is
// wrong. They win over OSM's own Traditional name, which a translation file
// can't (toPackagedPlace), and survive a new import.

interface Override {
  /** The original name, for a reader; the OSM id is what counts. */
  name: string;
  zh: string;
  reason: string;
}

/** By OSM id. */
export const PLACE_NAME_OVERRIDES: Readonly<Record<string, Override>> = {
  w1207976408: {
    name: "Muzium Orang Asli Gombak",
    zh: "原住民博物館",
    reason:
      "OSM has 原始人 (primitive people); Orang Asli are indigenous peoples",
  },
  w257882278: {
    name: "ニッカウヰスキー北海道工場 余市蒸留所",
    zh: "余市蒸溜所",
    reason: "OSM has nikka whisky 工廠, which doesn't say which distillery",
  },
  w532856497: {
    name: "中正路",
    zh: "淡水老街",
    reason: "the old street's name is only in alt_name (#773)",
  },
  w1210422575: {
    name: "中正路",
    zh: "淡水老街",
    reason: "another part of the same street",
  },
  w1210422576: {
    name: "中正路",
    zh: "淡水老街",
    reason: "another part of the same street",
  },
  w563384988: {
    name: "文化路",
    zh: "文化路夜市",
    reason: "the night market is mapped only as its street",
  },
  w228244746: {
    name: "姐潭",
    zh: "姊妹潭",
    reason: "the two ponds are one sight, known by this name",
  },
  n1067352387: {
    name: "內灣",
    zh: "內灣老街",
    reason: "the village is visited for its old street",
  },
  w115373530: {
    name: "高美溼地",
    zh: "高美濕地",
    reason: "the usual spelling",
  },
  n6162597493: {
    name: "太平山森林遊樂區",
    zh: "太平山國家森林遊樂區",
    reason: "the full name",
  },
  n761954108: {
    name: "西嶼燈塔",
    zh: "漁翁島燈塔",
    reason: "the name travelers know it by, in alt_name",
  },
  n1838152717: {
    name: "野銀 Ivalino",
    zh: "野銀部落",
    reason: "OSM has the Tao name in the same field",
  },
};
