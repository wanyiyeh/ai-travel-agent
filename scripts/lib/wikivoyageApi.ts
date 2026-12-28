// Fetching English Wikivoyage pages (free: the Wikimedia API), for the
// knowledge file (rag-fetch-wikivoyage) and the visitor access check
// (osm-access). Requests go one at a time with a pause, as Wikimedia asks of
// bots; WIKIMEDIA_USER_AGENT overrides the generic user agent.

import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";

import type { FetchedPage } from "@/lib/rag/wikivoyageArticles";

const API = "https://en.wikivoyage.org/w/api.php";
/** The most titles one query may ask for. */
const TITLES_PER_REQUEST = 50;
const PAUSE_MS = 1000;
const DEFAULT_USER_AGENT =
  "ai-travel-agent-rag-build/1.0 (portfolio project; low volume)";

interface ApiPage {
  title: string;
  missing?: boolean;
  revisions?: {
    revid: number;
    timestamp: string;
    slots: { main: { content: string } };
  }[];
}
interface ApiReply {
  query?: {
    pages?: ApiPage[];
    redirects?: { from: string; to: string }[];
    normalized?: { from: string; to: string }[];
  };
}

/** The pages of these titles that exist. */
export async function fetchPages(titles: string[]): Promise<FetchedPage[]> {
  const pages: FetchedPage[] = [];
  for (let i = 0; i < titles.length; i += TITLES_PER_REQUEST) {
    const batch = titles.slice(i, i + TITLES_PER_REQUEST);
    const url = new URL(API);
    url.search = new URLSearchParams({
      action: "query",
      prop: "revisions",
      rvprop: "content|ids|timestamp",
      rvslots: "main",
      redirects: "1",
      format: "json",
      formatversion: "2",
      titles: batch.join("|"),
    }).toString();
    const res = await fetch(url, {
      headers: {
        "User-Agent": process.env.WIKIMEDIA_USER_AGENT || DEFAULT_USER_AGENT,
      },
    });
    if (!res.ok) throw new Error(`Wikivoyage answered ${res.status}`);
    const reply = (await res.json()) as ApiReply;
    // Requested title → final title, through normalisation then redirects.
    const step = new Map<string, string>();
    for (const r of [
      ...(reply.query?.normalized ?? []),
      ...(reply.query?.redirects ?? []),
    ])
      step.set(r.from, r.to);
    const byTitle = new Map(
      (reply.query?.pages ?? []).map((p) => [p.title, p]),
    );
    for (const requested of batch) {
      let title = requested;
      for (let hops = 0; step.has(title) && hops < 5; hops++)
        title = step.get(title)!;
      const page = byTitle.get(title);
      const rev = page?.revisions?.[0];
      if (!page || page.missing || !rev) continue;
      pages.push({
        requested,
        title: page.title,
        revision: rev.revid,
        timestamp: rev.timestamp,
        content: rev.slots.main.content,
      });
    }
    console.log(
      `  ${Math.min(i + TITLES_PER_REQUEST, titles.length)}/${titles.length} titles`,
    );
    await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
  return pages;
}

export const pageFileName = (requested: string) =>
  `${encodeURIComponent(requested)}.json`;

export function cachedPages(dir: string): FetchedPage[] {
  if (!existsSync(dir)) throw new Error(`No kept pages in ${dir}`);
  return readdirSync(dir)
    .filter((n) => n.endsWith(".json"))
    .map((n) => JSON.parse(readFileSync(join(dir, n), "utf8")) as FetchedPage);
}
