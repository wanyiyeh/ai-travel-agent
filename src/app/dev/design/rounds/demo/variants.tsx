// Self-test for the comparison kit: one responsive layout and one that the
// design check must flag (fixed width, tiny targets, an unnamed icon button).

const items = [
  "Midnight Drive",
  "Paper Moon",
  "Static Bloom",
  "Northern Lights",
  "Glass Garden",
  "Echo Park",
];

export function DemoOk() {
  return (
    <main className="min-h-screen bg-card p-4 text-foreground sm:p-8">
      <h1 className="mb-4 text-2xl font-semibold">Demo artist</h1>
      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((t, i) => (
          <li
            key={t}
            className="flex min-h-11 items-center gap-3 rounded-lg border border-border px-4 py-3"
          >
            <span className="w-6 text-right tabular-nums text-muted-foreground">
              {i + 1}
            </span>
            <span>{t}</span>
          </li>
        ))}
      </ol>
    </main>
  );
}

export function DemoBroken() {
  return (
    <main className="min-h-screen bg-card p-8 text-foreground">
      <h1 className="mb-4 text-2xl font-semibold">Demo artist</h1>
      {/* Icon-only button without an accessible name: axe must flag it. */}
      <button className="mb-4 h-6 w-6 rounded bg-primary">
        <svg viewBox="0 0 16 16" className="h-4 w-4 fill-primary-foreground">
          <path d="M4 3l9 5-9 5z" />
        </svg>
      </button>
      <div className="flex w-[960px] gap-4">
        {items.slice(0, 3).map((t) => (
          <div
            key={t}
            className="w-80 shrink-0 overflow-hidden whitespace-nowrap rounded-lg border border-border p-4 text-2xs"
          >
            {t} — a very long subtitle that will not fit in this box
            <button className="ml-2 h-6 w-6 rounded bg-primary text-primary-foreground">
              +
            </button>
          </div>
        ))}
      </div>
    </main>
  );
}
