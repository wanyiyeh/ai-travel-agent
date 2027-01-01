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
};
