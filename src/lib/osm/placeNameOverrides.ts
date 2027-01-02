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
};
