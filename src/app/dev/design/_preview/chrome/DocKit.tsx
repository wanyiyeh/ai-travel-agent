import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

// Building blocks every component doc uses, so all doc pages share one
// anatomy: 變體 → 狀態 → 組合範例 → 使用規則.

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="text-xs tracking-widest text-muted-foreground uppercase">
      {children}
    </span>
  );
}

/** A titled block on a doc page. `id` makes it linkable (#variants, #states, ...). */
export function DocSection({
  id,
  title,
  hint,
  description,
  children,
}: {
  id: string;
  title: string;
  hint: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-6 border-t border-border pt-8 pb-14">
      <header className="mb-6 flex flex-col gap-1.5">
        <Eyebrow>{hint}</Eyebrow>
        <h2 className="text-xl font-semibold">{title}</h2>
        {description && (
          <p className="max-w-2xl text-sm text-muted-foreground">
            {description}
          </p>
        )}
      </header>
      {children}
    </section>
  );
}

/**
 * A grid of live components: one row per `rows` item, one column per
 * `columns` item, `render` draws each cell. Used for variant × size and
 * variant × state tables.
 */
export function Matrix<R extends string, C extends string>({
  rows,
  columns,
  render,
  rowLabel = (row) => row,
  columnLabel = (column) => column,
  corner,
}: {
  rows: readonly R[];
  columns: readonly C[];
  render: (row: R, column: C) => ReactNode;
  rowLabel?: (row: R) => ReactNode;
  columnLabel?: (column: C) => ReactNode;
  corner?: ReactNode;
}) {
  return (
    <div className="overflow-x-auto pb-2">
      <table className="border-separate border-spacing-x-5 border-spacing-y-3">
        <thead>
          <tr>
            <th className="text-left text-xs font-normal text-muted-foreground">
              {corner}
            </th>
            {columns.map((column) => (
              <th
                key={column}
                className="text-left font-mono text-xs font-normal text-muted-foreground"
              >
                {columnLabel(column)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row}>
              <th className="pr-3 text-left align-middle font-mono text-xs font-normal whitespace-nowrap text-foreground">
                {rowLabel(row)}
              </th>
              {columns.map((column) => (
                <td key={column} data-design-sample className="align-middle">
                  {render(row, column)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A framed area for one realistic composition. */
export function Example({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="text-xs text-muted-foreground">{title}</figcaption>
      <div
        data-design-sample
        className={cn(
          "rounded-xl border border-dashed border-border p-6",
          className,
        )}
      >
        {children}
      </div>
    </figure>
  );
}

/** Do / don't lists; the same rules .claude/rules/ui.md gives Claude. */
export function Usage({
  use,
  avoid,
}: {
  use: ReactNode[];
  avoid: ReactNode[];
}) {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="rounded-xl border border-success-border p-5">
        <p className="mb-3 text-sm font-medium text-success">適合</p>
        <ul className="flex list-disc flex-col gap-2 pl-4 text-sm">
          {use.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl border border-destructive-border p-5">
        <p className="mb-3 text-sm font-medium text-destructive">避免</p>
        <ul className="flex list-disc flex-col gap-2 pl-4 text-sm">
          {avoid.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Interaction states a doc can pin with data-force-state (globals.css). */
export const FORCEABLE_STATES = ["hover", "focus-visible", "active"] as const;
export type ForceableState = (typeof FORCEABLE_STATES)[number];

/** Spread on a component to pin `state`; nothing for "default". */
export function forceState(state: string): Record<`data-${string}`, string> {
  return (FORCEABLE_STATES as readonly string[]).includes(state)
    ? { "data-force-state": state }
    : {};
}

export function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs">
      {children}
    </code>
  );
}
