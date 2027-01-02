import { describe, expect, it } from "vitest";

import type { PackagedCity } from "@/lib/osm/placeFile";

import {
  articleCoordinates,
  articleTitle,
  buildKnowledgeFile,
  citiesToFetch,
  isDisambiguation,
  judgePage,
  lookupName,
  type FetchedPage,
} from "./wikivoyageArticles";

const kyoto: PackagedCity = {
  id: "n1",
  place: "city",
  name: "京都市",
  en: "Kyoto",
  lat: 35.01,
  lng: 135.77,
  population: 1_460_000,
};
const byName = new Map([["Kyoto", kyoto]]);
const prose =
  "Kyoto has many temples and the buses get crowded in spring, so plan ahead and walk.";

const page = (over: Partial<FetchedPage> = {}): FetchedPage => ({
  requested: "Kyoto",
  title: "Kyoto",
  revision: 9,
  timestamp: "2026-12-01T00:00:00Z",
  content: `{{geo|35.0117|135.7683}}\n${prose}\n==Get around==\n${prose}`,
  ...over,
});

describe("citiesToFetch", () => {
  it("keeps big cities with an English name, biggest first", () => {
    const small = { ...kyoto, id: "n2", en: "Town", population: 5000 };
    const unnamed = { ...kyoto, id: "n3", en: undefined };
    const osaka = { ...kyoto, id: "n4", en: "Osaka", population: 2_700_000 };
    expect(
      citiesToFetch([kyoto, small, unnamed, osaka]).map((c) => c.en),
    ).toEqual(["Osaka", "Kyoto"]);
  });

  it("keeps a popular city whatever its size", () => {
    const town = { ...kyoto, id: "n2", en: "Town", population: 5000 };
    const unknown = { ...kyoto, id: "n3", en: "Krabi", population: undefined };
    const other = { ...kyoto, id: "n4", en: "Village", population: 5000 };
    expect(
      citiesToFetch([unknown, other, town, kyoto], [town, unknown]).map(
        (c) => c.en,
      ),
    ).toEqual(["Kyoto", "Town", "Krabi"]);
  });

  it("looks a city without an English name up by its own Latin one", () => {
    const tanahRata = { ...kyoto, id: "n2", name: "Tanah Rata", en: undefined };
    expect(citiesToFetch([tanahRata]).map((c) => c.en)).toEqual(["Tanah Rata"]);
    expect(lookupName({ name: "Đà Lạt" })).toBe("Đà Lạt");
    expect(lookupName({ name: "京都市" })).toBeUndefined();
    expect(lookupName(kyoto)).toBe("Kyoto");
  });

  it("looks an article up by its own title when it has another", () => {
    expect(articleTitle("th", "Krabi")).toBe("Krabi Town");
    expect(articleTitle("th", "Phuket")).toBe("Phuket");
    expect(articleTitle("jp", "Krabi")).toBe("Krabi");
    expect(articleTitle("my", "Kuah")).toBe("Langkawi");
    expect(articleTitle("vn", "Huế")).toBe("Hue");
  });
});

describe("page checks", () => {
  it("reads the article's coordinates", () => {
    expect(articleCoordinates("{{ geo | 35.5 | 139.1 | zoom=12}}")).toEqual({
      lat: 35.5,
      lng: 139.1,
    });
    expect(articleCoordinates("no geo")).toBeUndefined();
  });

  it("spots disambiguation pages", () => {
    expect(isDisambiguation("{{disamb}}")).toBe(true);
    expect(isDisambiguation("{{disambiguation|x}}")).toBe(true);
    expect(isDisambiguation("{{geo|1|2}}")).toBe(false);
  });

  it("keeps the country article and a city near its coordinates", () => {
    expect(
      judgePage(
        page({ requested: "Japan", title: "Japan", content: "" }),
        "jp",
        byName,
      ),
    ).toEqual({
      keep: true,
      scope: "country",
    });
    expect(judgePage(page(), "jp", byName)).toEqual({
      keep: true,
      scope: "city",
    });
  });

  it("drops a same-named article about somewhere else", () => {
    const far = judgePage(
      page({ content: "{{geo|43.06|141.35}}" }),
      "jp",
      byName,
    );
    expect(far.keep).toBe(false);
  });

  it("drops a city article without coordinates", () => {
    expect(judgePage(page({ content: prose }), "jp", byName)).toEqual({
      keep: false,
      reason: "no coordinates",
    });
  });
});

describe("buildKnowledgeFile", () => {
  it("keeps each article once and numbers its pieces", () => {
    const file = buildKnowledgeFile("jp", "2026-12-25", [
      { page: page(), scope: "city" },
      { page: page({ requested: "Kyōto" }), scope: "city" },
    ]);
    expect(file.articles.map((a) => a.title)).toEqual(["Kyoto"]);
    expect(file.chunks.map((c) => [c.id, c.section])).toEqual([
      ["Kyoto#0", []],
      ["Kyoto#1", ["Get around"]],
    ]);
  });

  it("leaves out an article with nothing to retrieve", () => {
    const file = buildKnowledgeFile("jp", "2026-12-25", [
      {
        page: page({ content: "{{geo|35|135}}\n==See==\nTemples." }),
        scope: "city",
      },
    ]);
    expect(file.articles).toEqual([]);
  });
});
