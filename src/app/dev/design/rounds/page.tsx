import Link from "next/link";

import { rounds } from "./registry";

export default function DesignIndex() {
  const topics = [...new Set(rounds.map((r) => r.topic))];
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 text-sm text-foreground">
      <h1 className="mb-6 text-2xl font-semibold">設計比較頁</h1>
      {topics.map((topic) => (
        <section key={topic} className="mb-8">
          <h2 className="mb-2 text-base font-semibold">{topic}</h2>
          <ul className="divide-y divide-border border-y border-border">
            {rounds
              .filter((r) => r.topic === topic)
              .map((r) => (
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
        </section>
      ))}
    </main>
  );
}
