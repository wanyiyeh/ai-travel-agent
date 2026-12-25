// PLAN-014 (#553): the knowledge files under MOCK_AI. dev:free has to answer
// a travel question with its source card on a machine that never built or
// downloaded the real files, so a few made-up pieces stand in, indexed on
// the spot by the free hashing embedder. The texts are ours, not
// Wikivoyage's; only the article titles are real, for the card's links.

import { hashEmbedder } from "./embed";
import {
  chunkDocument,
  encodeKnowledgeFile,
  KNOWLEDGE_FILE_FORMAT,
  withChunkIds,
  type KnowledgeArticle,
  type KnowledgeFile,
} from "./knowledgeFile";
import type { KnowledgeReader } from "./knowledgeStore";
import { buildVectorIndex, encodeVectorIndex } from "./vectorIndex";
import { WIKIVOYAGE_LICENSE } from "./wikivoyage";

/** A day no real file has, so the card shows it is made up. */
export const MOCK_KNOWLEDGE_VERSION = "2000-01-01";

/** One piece for each topic mockChatClassification takes as travel knowledge. */
const COUNTRY_PIECES: [section: string[], text: string][] = [
  [["Buy", "Tipping"], "Mock text: tipping is not customary here."],
  [["Buy", "Tax"], "Mock text: tax-free shopping, refund of consumption tax."],
  [
    ["Get in"],
    "Mock text: entry without a visa for citizens of many countries.",
  ],
  [["Cope", "Electricity"], "Mock text: electricity, voltage and plug type."],
  [["Respect"], "Mock text: etiquette and customs to know."],
];
const CITY_PIECES: [section: string[], text: string][] = [
  [["Get around"], "Mock text: smart cards, IC cards for public transport."],
];

const MOCK_ARTICLES: Readonly<
  Record<string, { country: string; city: string }>
> = {
  jp: { country: "Japan", city: "Tokyo" },
  kr: { country: "South Korea", city: "Seoul" },
};

const article = (
  title: string,
  scope: KnowledgeArticle["scope"],
): KnowledgeArticle => ({
  title,
  scope,
  revision: 1,
  timestamp: `${MOCK_KNOWLEDGE_VERSION}T00:00:00Z`,
});

/** The country's made-up file, or undefined for a country without one. */
export function mockKnowledgeFile(country: string): KnowledgeFile | undefined {
  if (!Object.hasOwn(MOCK_ARTICLES, country)) return undefined;
  const titles = MOCK_ARTICLES[country];
  const pieces = (title: string, from: typeof COUNTRY_PIECES) =>
    from.map(([section, text]) => ({ article: title, section, text }));
  return {
    format: KNOWLEDGE_FILE_FORMAT,
    country,
    version: MOCK_KNOWLEDGE_VERSION,
    source: "wikivoyage",
    license: WIKIVOYAGE_LICENSE,
    articles: [
      article(titles.country, "country"),
      article(titles.city, "city"),
    ],
    chunks: withChunkIds([
      // The card question also has an answer outside the mock city.
      ...pieces(titles.country, [...COUNTRY_PIECES, ...CITY_PIECES]),
      ...pieces(titles.city, CITY_PIECES),
    ]),
  };
}

/** Reads nothing: the made-up file and its index, through the real formats. */
export const mockKnowledgeReader: KnowledgeReader = async (country) => {
  const file = mockKnowledgeFile(country);
  if (!file) return undefined;
  const embedder = hashEmbedder();
  const vectors = await embedder.embed(
    file.chunks.map(chunkDocument),
    "document",
  );
  const index = buildVectorIndex(
    embedder.id,
    { kind: "knowledge", country, version: file.version },
    file.chunks.map((chunk, i) => ({ id: chunk.id, vector: vectors[i] })),
  );
  return {
    knowledge: encodeKnowledgeFile(file),
    index: encodeVectorIndex(index),
  };
};
