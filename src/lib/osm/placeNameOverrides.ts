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
};
