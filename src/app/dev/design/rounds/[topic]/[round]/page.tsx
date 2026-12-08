import { notFound } from "next/navigation";

import { Board } from "../../_kit/Board";
import { findRound, widthsOf } from "../../registry";

export default async function RoundPage({
  params,
  searchParams,
}: PageProps<"/dev/design/rounds/[topic]/[round]">) {
  const { topic, round } = await params;
  const q = await searchParams;
  const found = findRound(topic, round);
  if (!found) notFound();
  const one = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  return (
    <Board
      round={found}
      widths={widthsOf(found).map((w) => ({ ...w }))}
      initial={{ v: one(q.v), mode: one(q.mode), w: one(q.w) }}
    />
  );
}
