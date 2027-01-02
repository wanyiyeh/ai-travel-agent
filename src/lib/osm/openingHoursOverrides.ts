// #735: opening hours checked by hand, for places closed for a season or over
// the New Year that OpenStreetMap doesn't say so about. They replace OSM's
// value when a trip reads the place, so everything that goes by opening hours
// (every kind of day, the chat) follows them without a new place file.

interface Override {
  /** The original name, for a reader; the OSM id is what counts. */
  name: string;
  /** All of its hours, in the syntax openingHours.ts reads. */
  hours: string;
  /**
   * Where the dates come from, never a model: the site of the place or of
   * whoever runs the lift up to it.
   */
  source: string;
}

const BOTANIC_GARDEN = "https://www.hokudai.ac.jp/fsc/bg/g_hour_fee.html";

const OBERLAND_PASS = "https://www.berneseoberlandpass.ch/public-transport/";
const AARE_GORGE = "https://aareschlucht.ch/de/Info/informationen";

const BALLENBERG = "https://www.ballenberg.ch/de/besuch/oeffnungszeiten";

/** By OSM id. */
export const OPENING_HOURS_OVERRIDES: Readonly<Record<string, Override>> = {
  w102474363: {
    name: "北海道大学植物園",
    hours: "Apr 29-Sep 30 Tu-Su 09:00-16:30; Oct 1-Nov 3 Tu-Su 09:00-16:00",
    source: BOTANIC_GARDEN,
  },
  // In the garden, and open only with it.
  n4252013090: {
    name: "宮部金吾記念館",
    hours: "Apr 29-Sep 30 Tu-Su 09:00-16:30; Oct 1-Nov 3 Tu-Su 09:00-16:00",
    source: BOTANIC_GARDEN,
  },
  // Not open to visitors because of its age, with no date to reopen.
  n4252183489: {
    name: "北大植物園温室",
    hours: "closed",
    source: BOTANIC_GARDEN,
  },
  w257882278: {
    name: "ニッカウヰスキー北海道工場 余市蒸留所",
    hours: "Mo-Su 09:00-17:00; Dec 23-Jan 7 off",
    source: "https://distillery.nikka.com/eng/yoichi/reservation",
  },
  // #745: Switzerland, with the 2027 season's dates (checked 2027-01-02). They
  // move by a few days a year, so look them up again each winter. A summit or
  // lake counts as closed while the lift up to it stands still. 00:00-24:00
  // means the source gives the season but no times.
  n2302330743: {
    name: "Harderkulm",
    hours: "Mar 26-Nov 28 00:00-24:00",
    source: `${OBERLAND_PASS}interlaken-harder-kulm`,
  },
  n6037884622: {
    name: "Schynige Platte",
    hours: "Jun 5-Oct 24 00:00-24:00",
    source: `${OBERLAND_PASS}schynige-platte`,
  },
  n403325527: {
    name: "Niesen",
    hours: "Apr 24-Nov 14 08:30-17:45",
    source: `${OBERLAND_PASS}niesen-swiss-pyramid`,
  },
  n4361655612: {
    name: "First Cliff Walk by Tissot",
    hours: "Nov 28-Oct 24 00:00-24:00",
    source: `${OBERLAND_PASS}grindelwald-first`,
  },
  // Walked to from First.
  r2192945: {
    name: "Bachalpsee",
    hours: "Nov 28-Oct 24 00:00-24:00",
    source: `${OBERLAND_PASS}grindelwald-first`,
  },
  n283740485: {
    name: "Männlichen",
    hours: "Dec 12-Apr 4,May 15-Oct 24 00:00-24:00",
    source: `${OBERLAND_PASS}wengen-maennlichen`,
  },
  n31664300: {
    name: "Stockhorn",
    hours: "Dec 3-Mar 21,Apr 24-Nov 21 00:00-24:00",
    source: `${OBERLAND_PASS}stockhorn`,
  },
  n26862632: {
    name: "Brienzer Rothorn",
    hours: "Jun 5-Oct 24 00:00-24:00",
    source: `${OBERLAND_PASS}brienz-rothorn-bahn`,
  },
  n427744305: {
    name: "Stanserhorn",
    hours: "Apr 10-Nov 21 00:00-24:00",
    source: "https://www.stanserhorn.ch/informationen/fahrplan",
  },
  w4806832: {
    name: "Oeschinensee",
    hours:
      "Dec 5-Mar 7 09:00-17:00; Apr 24-Sep 19 08:30-18:00; Sep 20-Nov 7 08:30-17:00",
    source: "https://www.oeschinensee.ch/live/",
  },
  n1882174874: {
    name: "Aaresschlucht Westeingang",
    hours: "Mar 26-Nov 1 08:30-17:30; Jun 12-Sep 19 08:30-18:30",
    source: AARE_GORGE,
  },
  w177805091: {
    name: "Aareschlucht Osteingang",
    hours: "May 6-Nov 1 08:30-17:30; Jun 12-Sep 19 08:30-18:30",
    source: AARE_GORGE,
  },
  w37893429: {
    name: "Gletscherschlucht Rosenlaui",
    hours: "May 15-Sep 30 09:00-18:00; Oct 1-Oct 17 09:00-17:00",
    source: "https://rosenlauischlucht.ch/de/Ferien/Informationen",
  },
  n2903487307: {
    name: "Reichenbachfall",
    hours: "May 1-Oct 3 09:00-17:30",
    source: "https://www.grimselwelt.ch/en/railways/reichenbachfall-bahn/",
  },
  // Hours on foot without its cable car, which has no date to run again.
  w39388289: {
    name: "Triftbrücke",
    hours: "closed",
    source: "https://www.grimselwelt.ch/en/season-dates/",
  },
  // Closed from October 28 until "spring"; May is when guides say it opens.
  n6622272385: {
    name: "Charles Kuonen Hängebrücke",
    hours: "May 1-Oct 27 00:00-24:00",
    source:
      "https://www.randa.ch/en/tourism/the-charles-kuonen-suspension-bridge-on-the-europaweg/",
  },
  w34109971: {
    name: "Schloss Oberhofen",
    hours: "May 9-Oct 31 Tu-Su 10:00-17:00",
    source: "https://www.schlossoberhofen.ch/de/information/besucherinfos",
  },
  w212739946: {
    name: "Schloss Spiez",
    hours:
      "May-Oct Mo 14:00-17:00; May-Oct Tu-Su 10:00-17:00; Jul-Aug Mo 14:00-18:00; Jul-Aug Tu-Su 10:00-18:00",
    source: "https://www.schloss-spiez.ch/",
  },
  // The 2026 season: 2027's isn't out yet.
  w35107549: {
    name: "Schloss Hünegg",
    hours: "May 10-Oct 18 Tu-Sa 14:00-17:00; May 10-Oct 18 Su 11:00-17:00",
    source: "https://www.schlosshuenegg.ch/",
  },
  n32609996: {
    name: "Abegg Stiftung",
    hours: "Apr 25-Nov 7 14:00-17:30",
    source: "https://abegg-stiftung.ch/ihr-besuch",
  },
  w237143474: {
    name: "Château de Tourbillon",
    hours:
      "Mar 15-Apr 30 11:00-17:00; May-Sep 10:00-18:00; Oct 1-Nov 15 11:00-17:00",
    source: "https://www.tourbillon.ch/english/",
  },
  n1398711776: {
    name: "Lac Souterrain",
    hours: "Mar 19-Nov 1 10:00-17:00",
    source: "https://lac-souterrain.com/horaires-tarifs/",
  },
  n403263015: {
    name: "Freilichtmuseum Ballenberg",
    hours: "Apr 15-Nov 7 10:00-17:00",
    source: BALLENBERG,
  },
  r21151908: {
    name: "Freilichtmuseum Ballenberg",
    hours: "Apr 15-Nov 7 10:00-17:00",
    source: BALLENBERG,
  },
};
