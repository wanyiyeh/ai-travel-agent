// PLAN-014 (#562): measures what the local embedder (ADR-0045) costs inside
// a server function, before the chat depends on it: loading the knowledge
// base, the first embedding (which loads the model, downloading it when the
// instance has no copy), a warm one, retrieval, and memory afterwards.

import type { Embedder } from "./embed";
import { loadKnowledgeBase, type KnowledgeReader } from "./knowledgeStore";
import { retrieveKnowledge } from "./retrieve";

/** Hits listed in the report: enough to judge the answer at a glance. */
export const PROBE_HITS = 3;

export interface ProbeReport {
  embedder: string;
  country: string;
  /** Whether this instance had already loaded the model before this call. */
  warmInstance: boolean;
  /** The first embedding on this instance, which loaded the model: kept, so any call shows it. */
  coldStart?: { ms: number; at: string };
  ms: {
    knowledgeBase: number;
    firstEmbed: number;
    warmEmbed: number;
    retrieve: number;
  };
  memoryMb: { rss: number; heapUsed: number };
  status: "ok" | "none" | "unavailable" | "no-knowledge";
  hits: { id: string; score: number }[];
  error?: string;
}

/**
 * Admins anywhere; anyone on a Preview deployment, which Vercel
 * Authentication already limits to the team (docs/deploy.md) and which has
 * no Google sign-in or ADMIN_EMAILS to check.
 */
export function mayProbe(
  isAdmin: boolean,
  vercelEnv = process.env.VERCEL_ENV,
): boolean {
  return isAdmin || vercelEnv === "preview";
}

const mb = (bytes: number) => Math.round(bytes / 1024 / 1024);

async function timed<T>(work: () => Promise<T>): Promise<[T, number]> {
  const start = performance.now();
  const value = await work();
  return [value, Math.round(performance.now() - start)];
}

let modelLoaded = false;
let coldStart: ProbeReport["coldStart"];

export async function probeRag(options: {
  embedder: Embedder;
  country: string;
  question: string;
  read?: KnowledgeReader;
}): Promise<ProbeReport> {
  const { embedder, country, question } = options;
  const warmInstance = modelLoaded;
  const report: ProbeReport = {
    embedder: embedder.id,
    country,
    warmInstance,
    ms: { knowledgeBase: 0, firstEmbed: 0, warmEmbed: 0, retrieve: 0 },
    memoryMb: { rss: 0, heapUsed: 0 },
    status: "no-knowledge",
    hits: [],
  };
  try {
    const [base, baseMs] = await timed(() =>
      loadKnowledgeBase(country, embedder, options.read),
    );
    report.ms.knowledgeBase = baseMs;
    [, report.ms.firstEmbed] = await timed(() =>
      embedder.embed([question], "query"),
    );
    if (!modelLoaded)
      coldStart = {
        ms: report.ms.firstEmbed,
        at: new Date().toISOString(),
      };
    modelLoaded = true;
    [, report.ms.warmEmbed] = await timed(() =>
      embedder.embed([question], "query"),
    );
    if (base) {
      const [result, retrieveMs] = await timed(() =>
        retrieveKnowledge(base, embedder, question),
      );
      report.ms.retrieve = retrieveMs;
      report.status = result.status;
      if (result.status === "ok")
        report.hits = result.hits.slice(0, PROBE_HITS).map((h) => ({
          id: h.chunk.id,
          score: Math.round(h.score * 1000) / 1000,
        }));
    }
  } catch (err) {
    report.status = "unavailable";
    report.error = err instanceof Error ? err.message : String(err);
    const cause = err instanceof Error ? err.cause : undefined;
    if (cause instanceof Error) report.error += `: ${cause.message}`;
  }
  report.coldStart = coldStart;
  const memory = process.memoryUsage();
  report.memoryMb = { rss: mb(memory.rss), heapUsed: mb(memory.heapUsed) };
  return report;
}

/** Forgets that the model was loaded; for tests. */
export function resetProbe(): void {
  modelLoaded = false;
  coldStart = undefined;
}
