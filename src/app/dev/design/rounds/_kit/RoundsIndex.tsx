import Link from "next/link";

import { type Round, widthsOf } from "./types";

// The index has two parts: rounds still being compared, and 封存 for rounds the
// user has decided on (Round.archived). Both group by topic, newest first (the
// registry appends, so its order is oldest first).

function RoundList({ rounds }: { rounds: Round[] }) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {rounds.map((r) => (
        <li key={r.round}>
          <Link
            href={`/dev/design/rounds/${r.topic}/${r.round}`}
            className="group flex flex-col gap-1 py-3"
          >
            <span className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="font-medium underline-offset-4 group-hover:underline">
                {r.title}
              </span>
              <span className="text-muted-foreground">
                {r.widths
                  ? `只比${widthsOf(r)
                      .map((w) => w.label)
                      .join("、")}・`
                  : ""}
                {r.variants.length} 款
              </span>
            </span>
            <span className="text-muted-foreground">{r.question}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Topics({ rounds }: { rounds: Round[] }) {
  const newest = [...rounds].reverse();
  const topics = [...new Set(newest.map((r) => r.topic))];
  return (
    <div className="flex flex-col gap-8">
      {topics.map((topic) => (
        <section key={topic}>
          <h3 className="mb-2 font-semibold">{topic}</h3>
          <RoundList rounds={newest.filter((r) => r.topic === topic)} />
        </section>
      ))}
    </div>
  );
}

export function RoundsIndex({ rounds }: { rounds: Round[] }) {
  const active = rounds.filter((r) => !r.archived);
  const archived = rounds.filter((r) => r.archived);
  return (
    <main
      data-page-scroll
      className="min-h-0 flex-1 overflow-y-auto bg-background text-foreground"
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-12 px-6 py-10 text-sm">
        <h1 className="text-2xl font-semibold">比較頁</h1>
        <section>
          <h2 className="mb-4 text-lg font-semibold">比較中</h2>
          {active.length ? (
            <Topics rounds={active} />
          ) : (
            <p className="text-muted-foreground">目前沒有要比較的輪次。</p>
          )}
        </section>
        {archived.length ? (
          <details>
            <summary className="mb-4 cursor-pointer text-lg font-semibold">
              封存
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                已經選定，共 {archived.length} 輪
              </span>
            </summary>
            <Topics rounds={archived} />
          </details>
        ) : null}
      </div>
    </main>
  );
}
