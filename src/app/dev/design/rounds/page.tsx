import Link from "next/link";

import { rounds, type Round } from "./registry";

// Per topic: rounds still waiting for a look first, newest on top (the
// registry appends, so its order is oldest first); reviewed rounds after
// them under 封存.

function RoundList({ items }: { items: Round[] }) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {items.map((r) => (
        <li key={r.round}>
          <Link
            href={`/dev/design/rounds/${r.topic}/${r.round}`}
            className="flex flex-wrap items-baseline gap-x-3 py-3 hover:bg-muted"
          >
            <span className="font-medium">{r.title}</span>
            <span className="text-muted-foreground">{r.question}</span>
            <span className="ml-auto text-muted-foreground">
              {r.variants.length} 款
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function DesignIndex() {
  const topics = [...new Set(rounds.map((r) => r.topic))];
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 text-sm text-foreground">
      <h1 className="mb-6 text-2xl font-semibold">設計比較頁</h1>
      {topics.map((topic) => {
        const all = rounds.filter((r) => r.topic === topic);
        const active = all.filter((r) => !r.archived).reverse();
        const archived = all.filter((r) => r.archived).reverse();
        return (
          <section key={topic} className="mb-10">
            <h2 className="mb-2 text-base font-semibold">{topic}</h2>
            {active.length > 0 ? (
              <RoundList items={active} />
            ) : (
              <p className="py-3 text-muted-foreground">
                目前沒有等你看的輪次。
              </p>
            )}
            {archived.length > 0 && (
              <details className="mt-4">
                <summary className="cursor-pointer py-2 text-muted-foreground">
                  封存（已看過、給過意見）{archived.length} 輪
                </summary>
                <RoundList items={archived} />
              </details>
            )}
          </section>
        );
      })}
    </main>
  );
}
