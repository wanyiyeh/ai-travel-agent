// Fake data for the destination-first round (#805). Opening dates, travel
// times and how long a place takes are made up to show every state.

export const CATEGORIES = [
  { id: "classic", label: "經典" },
  { id: "food", label: "美食街區" },
  { id: "season", label: "當季" },
  { id: "suburb", label: "近郊" },
] as const;

export type Category = (typeof CATEGORIES)[number]["id"];

export type MockPlace = {
  id: string;
  name: string;
  city: string;
  area: string;
  category: Category;
  blurb: string;
  /** Share of a day it takes, getting there included. */
  days: number;
  /** Other names a traveler may type. */
  aliases?: string[];
  /** Left out of the recommendations; only search finds it. */
  searchOnly?: boolean;
  /** Closed up to and including this date. */
  closedUntil?: string;
  /** Set when it is too far for a day trip. */
  tooFar?: string;
};

export const DESTINATIONS = [
  { city: "東京", country: "日本", airports: "羽田、成田" },
  { city: "高松", country: "日本", airports: "高松" },
];

const tokyo = (
  id: string,
  name: string,
  area: string,
  category: Category,
  days: number,
  blurb: string,
  more: Partial<MockPlace> = {},
): MockPlace => ({
  id,
  name,
  city: "東京",
  area,
  category,
  days,
  blurb,
  ...more,
});

// Best known first, the order a recommendation list would have.
export const PLACES: MockPlace[] = [
  tokyo(
    "sensoji",
    "淺草寺",
    "淺草・上野",
    "classic",
    0.25,
    "東京最古老的寺院，從雷門一路逛仲見世通",
    { aliases: ["浅草寺", "淺草", "雷門"] },
  ),
  tokyo(
    "skytree",
    "東京晴空塔",
    "淺草・上野",
    "classic",
    0.5,
    "634 公尺高的電波塔，天氣好看得到富士山",
    { aliases: ["晴空塔", "スカイツリー", "skytree"] },
  ),
  tokyo(
    "meiji",
    "明治神宮",
    "澀谷・新宿",
    "classic",
    0.25,
    "市中心的大片森林，走參道進去很安靜",
    { aliases: ["明治神宫"] },
  ),
  tokyo(
    "shibuya",
    "澀谷十字路口",
    "澀谷・新宿",
    "classic",
    0.25,
    "一次綠燈上千人過馬路，旁邊就是忠犬八公像",
    { aliases: ["澀谷", "渋谷"] },
  ),
  tokyo(
    "tower",
    "東京鐵塔",
    "銀座・東京灣",
    "classic",
    0.25,
    "1958 年完工的紅白鐵塔，晚上點燈最好看",
    { aliases: ["東京タワー"] },
  ),
  tokyo(
    "tnm",
    "東京國立博物館",
    "淺草・上野",
    "classic",
    0.5,
    "日本最早的博物館，刀劍、佛像和浮世繪都有",
  ),
  tokyo(
    "edo",
    "江戶東京博物館",
    "淺草・上野",
    "classic",
    0.5,
    "用等比例模型走一遍江戶到東京的街道",
    { closedUntil: "2027-04-30" },
  ),
  tokyo(
    "tsukiji",
    "築地場外市場",
    "銀座・東京灣",
    "food",
    0.25,
    "早上去吃海鮮丼和玉子燒，下午多半收攤",
    { aliases: ["築地", "築地市場"] },
  ),
  tokyo(
    "ameyoko",
    "阿美橫丁",
    "淺草・上野",
    "food",
    0.25,
    "鐵道旁的商店街，小吃和乾貨攤一家接一家",
    { aliases: ["アメ横"] },
  ),
  tokyo(
    "omoide",
    "思出橫丁",
    "澀谷・新宿",
    "food",
    0.25,
    "新宿車站旁的窄巷，晚上都是烤雞串的煙",
  ),
  tokyo(
    "tsukishima",
    "月島文字燒街",
    "銀座・東京灣",
    "food",
    0.25,
    "整條街幾十家文字燒，自己在鐵板上煎",
  ),
  tokyo(
    "kagurazaka",
    "神樂坂",
    "澀谷・新宿",
    "food",
    0.25,
    "石板小巷裡藏著料亭、甜點和法國小館",
  ),
  tokyo(
    "uenopark",
    "上野恩賜公園",
    "淺草・上野",
    "season",
    0.25,
    "三月下旬約有八百棵櫻花，晚上會點燈",
    { aliases: ["上野公園"] },
  ),
  tokyo(
    "gyoen",
    "新宿御苑",
    "澀谷・新宿",
    "season",
    0.25,
    "早開和晚開的櫻花都有，花期比別處長",
  ),
  tokyo(
    "meguro",
    "目黑川",
    "澀谷・新宿",
    "season",
    0.25,
    "沿著河岸走，兩側的櫻花幾乎碰在一起",
  ),
  tokyo(
    "hamarikyu",
    "濱離宮恩賜庭園",
    "銀座・東京灣",
    "season",
    0.25,
    "高樓圍著的潮水庭園，早春有整片油菜花",
    { aliases: ["濱離宮"] },
  ),
  tokyo(
    "kamakura",
    "鎌倉高德院大佛",
    "近郊",
    "suburb",
    1,
    "坐在戶外的青銅大佛，可以接著搭江之電看海",
    { aliases: ["鎌倉大佛", "鎌倉"] },
  ),
  tokyo(
    "nikko",
    "日光東照宮",
    "近郊",
    "suburb",
    1,
    "德川家康的靈廟，三猿和眠貓的雕刻在這裡",
    { aliases: ["日光"] },
  ),
  tokyo(
    "kawaguchiko",
    "河口湖",
    "近郊",
    "suburb",
    1,
    "富士山腳的湖，北岸能看到整座山的倒影",
  ),
  tokyo(
    "hakone",
    "箱根神社",
    "近郊",
    "suburb",
    1,
    "蘆之湖畔的水中鳥居，附近可以泡溫泉",
    { aliases: ["箱根"] },
  ),
  tokyo(
    "tsurugaoka",
    "鶴岡八幡宮",
    "近郊",
    "suburb",
    1,
    "鎌倉的中心，從海邊一路延伸過來的參道",
    { searchOnly: true, aliases: ["八幡宮"] },
  ),
  tokyo(
    "tomioka",
    "富岡八幡宮",
    "銀座・東京灣",
    "classic",
    0.25,
    "江東區的神社，江戶相撲的發源地",
    { searchOnly: true, aliases: ["八幡宮"] },
  ),
  tokyo(
    "anahachimangu",
    "穴八幡宮",
    "澀谷・新宿",
    "classic",
    0.25,
    "早稻田大學旁的神社，冬至會排隊求護身符",
    { searchOnly: true, aliases: ["八幡宮"] },
  ),
  tokyo(
    "shirakawago",
    "白川鄉合掌村",
    "岐阜縣",
    "suburb",
    1,
    "茅草屋頂的山村，被列為世界遺產",
    {
      searchOnly: true,
      aliases: ["白川鄉", "合掌村"],
      tooFar: "離東京單程約 5 小時，當天來回很趕",
    },
  ),
  {
    id: "ritsurin",
    name: "栗林公園",
    city: "高松",
    area: "高松市區",
    category: "classic",
    days: 0.5,
    blurb: "借紫雲山當背景的大名庭園",
    searchOnly: true,
  },
  {
    id: "yashima",
    name: "屋島寺",
    city: "高松",
    area: "屋島",
    category: "classic",
    days: 0.5,
    blurb: "山頂的遍路寺院，能看到瀨戶內海的島",
    searchOnly: true,
    aliases: ["屋島"],
  },
  {
    id: "kotohira",
    name: "金刀比羅宮",
    city: "高松",
    area: "琴平",
    category: "classic",
    days: 0.5,
    blurb: "爬 785 級石階到本宮，路上都是烏龍麵店",
    searchOnly: true,
    aliases: ["金比羅宮"],
  },
];

export const placeById = new Map(PLACES.map((place) => [place.id, place]));

export const recommendedIn = (city: string) =>
  PLACES.filter((place) => place.city === city && !place.searchOnly);

/** Exact names win over partial ones, so 淺草寺 is not offered as a question. */
export function findPlaces(city: string, typed: string): MockPlace[] {
  const name = typed.trim().toLowerCase();
  if (!name) return [];
  const here = PLACES.filter((place) => place.city === city);
  const names = (place: MockPlace) =>
    [place.name, ...(place.aliases ?? [])].map((n) => n.toLowerCase());
  const exact = here.filter((place) => names(place).includes(name));
  return exact.length
    ? exact
    : here.filter((place) => names(place).some((n) => n.includes(name)));
}

export type Pick = { id: string; must: boolean };
/** A pasted name that did not lead to exactly one place. */
export type Unmatched = { typed: string; options: string[] };

export type Scenario = {
  id: string;
  label: string;
  city: string;
  picks: Pick[];
  unmatched: Unmatched[];
};

const picks = (...ids: string[]): Pick[] =>
  ids.map((id) => ({ id, must: false }));

export const SCENARIOS: Scenario[] = [
  {
    id: "issues",
    label: "有問題要處理",
    city: "東京",
    picks: picks("sensoji", "tsukiji", "kamakura", "edo", "shirakawago"),
    unmatched: [
      { typed: "八幡宮", options: ["tsurugaoka", "tomioka", "anahachimangu"] },
      { typed: "彩虹劇場", options: [] },
    ],
  },
  { id: "start", label: "從頭開始", city: "", picks: [], unmatched: [] },
  { id: "none", label: "還沒挑", city: "東京", picks: [], unmatched: [] },
  {
    id: "many",
    label: "挑太多",
    city: "東京",
    picks: [
      ...picks("kamakura", "nikko", "kawaguchiko", "skytree", "tnm", "sensoji"),
      ...picks("meiji", "shibuya", "tsukiji", "gyoen", "hakone"),
    ],
    unmatched: [],
  },
  {
    id: "no-list",
    label: "沒有推薦清單",
    city: "高松",
    picks: [],
    unmatched: [],
  },
];
