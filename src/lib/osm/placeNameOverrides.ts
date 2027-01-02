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
  w42997989: {
    name: "The Hub",
    zh: "The Hub",
    reason: "OSM has 樞紐, the word and not the building's name (#744)",
  },
  n2079674503: {
    name: "Tower Bridge",
    zh: "倫敦塔橋",
    reason: "OSM has 塔橋, without the city (#744)",
  },
  w26329734: {
    name: "Etihad Stadium",
    zh: "曼徹斯特市球場",
    reason: "OSM has 阿提哈德球場, the sponsor's name (#744)",
  },
  n7159162454: {
    name: "London King's Cross",
    zh: "倫敦國王十字車站",
    reason: "The name confirmed for the station (#744)",
  },
  n3662847634: {
    name: "London St. Pancras International",
    zh: "聖潘克拉斯車站",
    reason: "The name confirmed for the station (#744)",
  },
  w4256246: {
    name: "St Pancras International Station",
    zh: "聖潘克拉斯車站",
    reason: "The name confirmed for the station (#744)",
  },
  n3638795617: {
    name: "London Waterloo",
    zh: "滑鐵盧車站",
    reason: "The name confirmed for the station (#744)",
  },
  n3768010552: {
    name: "London Victoria",
    zh: "倫敦維多利亞車站",
    reason: "The name confirmed for the station (#744)",
  },
  w189773715: {
    name: "Chinatown",
    zh: "唐人街",
    reason: "London's; it took the name of Manchester's two (#744)",
  },
  // #745: the names the user confirmed for Switzerland.
  n3856298289: {
    name: "FIFA Museum",
    zh: "國際足總博物館",
    reason: "OSM has 國際足聯, the mainland name for FIFA",
  },
  w39374439: {
    name: "Zytglogge",
    zh: "伯恩鐘樓",
    reason: "OSM has 鐘樓, which doesn't say which clock tower",
  },
  w254958900: {
    name: "Bundeshaus – Parlamentsgebäude",
    zh: "聯邦宮",
    reason: "OSM has 聯邦宮-議會大廈, longer than the name travelers know",
  },
  w40859923: {
    name: "Museum für Kommunikation",
    zh: "伯恩通訊博物館",
    reason: "OSM has 通訊博物館, which doesn't say which city's",
  },
  n6228932679: {
    name: "Horloge fleurie",
    zh: "日內瓦花鐘",
    reason: "OSM has 花鐘, which doesn't say which flower clock",
  },
  w4272831: {
    name: "Jardin Anglais",
    zh: "英國花園",
    reason: "OSM has 英國公園, not the name the user confirmed",
  },
  w4687934: {
    name: "Alter Botanischer Garten",
    zh: "蘇黎世舊植物園",
    reason: "no Wikidata entry, so it is never listed for a name",
  },
  n13453476094: {
    name: "Parc de la Perle-du-Lac",
    zh: "湖之珠公園",
    reason: "no Wikidata entry, so it is never listed for a name",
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
