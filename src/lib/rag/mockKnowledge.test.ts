import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearTripKnowledge,
  findTripKnowledge,
  warmTripKnowledge,
} from "@/lib/chat/knowledge";
import { mockChatClassification } from "@/lib/mockAi";
import { clearLoadedKnowledgeBases } from "@/lib/rag/knowledgeStore";
import { MOCK_KNOWLEDGE_VERSION } from "@/lib/rag/mockKnowledge";

vi.mock("@/lib/osm/placeFileStore", () => ({
  loadPlaceFiles: async () => undefined,
}));

// dev:free: no files anywhere, and no request may leave the machine.
const fetchMock = vi.fn();
beforeEach(() => {
  clearTripKnowledge();
  clearLoadedKnowledgeBases();
  vi.stubEnv("MOCK_AI", "1");
  vi.stubEnv("RAG_CACHE_DIR", "");
  // Real settings in a developer's .env must not matter.
  vi.stubEnv("RAG_EMBEDDER", "voyage");
  vi.stubEnv("R2_ACCOUNT_ID", "a");
  vi.stubEnv("R2_BUCKET", "b");
  vi.stubEnv("R2_ACCESS_KEY_ID", "c");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "d");
  vi.stubGlobal("fetch", fetchMock.mockReset());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function topPiece(message: string, city: string, airport: string) {
  const trip = {
    config: {
      flightInfo: { arrivalCity: airport, returnDepartureCity: airport },
    },
    days: [{ id: "d1", waypointCity: city, stops: [] }],
  };
  await warmTripKnowledge(trip.config);
  const { category, searchQuery } = mockChatClassification(message);
  expect(category).toBe("travel_knowledge");
  const found = await findTripKnowledge(searchQuery, trip);
  if (found.status !== "ok") return found.status;
  const [{ chunk, version }] = found.passages;
  expect(version).toBe(MOCK_KNOWLEDGE_VERSION);
  return [chunk.article, ...chunk.section].join(" > ");
}

describe("travel knowledge under MOCK_AI", () => {
  it.each([
    ["日本要給小費嗎？", "Japan > Buy > Tipping"],
    ["怎麼退稅？", "Japan > Buy > Tax"],
    ["需要簽證嗎？", "Japan > Get in"],
    ["插座是哪一種？", "Japan > Cope > Electricity"],
    ["有什麼禮儀要注意？", "Japan > Respect"],
    ["有什麼習俗？", "Japan > Respect"],
  ])("answers %s from the made-up file", async (message, piece) => {
    expect(await topPiece(message, "東京", "NRT")).toBe(piece);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("has a city article too, and covers Korea", async () => {
    expect(await topPiece("交通卡怎麼買？", "首爾", "ICN")).toMatch(
      /^(Seoul|South Korea) > Get around$/,
    );
    expect(await topPiece("要給小費嗎？", "首爾", "ICN")).toBe(
      "South Korea > Buy > Tipping",
    );
  });
});
