// #735: opening hours checked by hand, for places closed for a season or over
// the New Year that OpenStreetMap doesn't say so about. They replace OSM's
// value when a trip reads the place, so everything that goes by opening hours
// (every kind of day, the chat) follows them without a new place file.

interface Override {
  /** The original name, for a reader; the OSM id is what counts. */
  name: string;
  /** All of its hours, in the syntax openingHours.ts reads. */
  hours: string;
  /** Where the dates come from: the place's own site, never a model. */
  source: string;
}

const BOTANIC_GARDEN = "https://www.hokudai.ac.jp/fsc/bg/g_hour_fee.html";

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
};
