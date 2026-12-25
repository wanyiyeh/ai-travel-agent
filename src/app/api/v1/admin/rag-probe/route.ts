// PLAN-014 (#562): a check that the local embedding model runs in a Vercel
// function, for admins, or anyone on a Preview deployment (mayProbe). GET ?country=jp&q=... answers with timings and memory, no
// piece text. Removed once #562 is settled.

import { tmpdir } from "os";
import { join } from "path";

import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/auth/adminEmails";
import { embedderFromEnv, type Embedder } from "@/lib/rag/embed";
import { mayProbe, probeRag } from "@/lib/rag/probe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A cold instance may download and load the model before answering.
export const maxDuration = 60;

const DEFAULT_QUESTION = "在日本的餐廳要給小費嗎？";
const MAX_QUESTION_CHARS = 200;

let embedder: Embedder | undefined;

function probeEmbedder(): Embedder {
  // Only /tmp is writable on Vercel, so the model is kept there unless set.
  embedder ??= embedderFromEnv({
    ...process.env,
    MOCK_AI: undefined,
    RAG_EMBEDDER: "local",
    RAG_MODEL_CACHE_DIR:
      process.env.RAG_MODEL_CACHE_DIR || join(tmpdir(), "rag-models"),
  });
  return embedder;
}

export async function GET(request: Request) {
  const email = (await auth())?.user?.email;
  if (!mayProbe(!!email && isAdminEmail(email)))
    return NextResponse.json({ error: "Not found" }, { status: 404 });

  const params = new URL(request.url).searchParams;
  const country = params.get("country") ?? "jp";
  if (!/^[a-z]{2}$/.test(country))
    return NextResponse.json({ error: "Invalid country" }, { status: 400 });
  const question = (params.get("q") ?? DEFAULT_QUESTION).slice(
    0,
    MAX_QUESTION_CHARS,
  );

  const report = await probeRag({
    embedder: probeEmbedder(),
    country,
    question,
  });
  return NextResponse.json(report, {
    headers: { "cache-control": "no-store" },
  });
}
