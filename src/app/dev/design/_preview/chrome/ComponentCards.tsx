import Link from "next/link";

import { componentHref, COMPONENT_GROUPS, COMPONENTS } from "../registry";
import { Eyebrow } from "./DocKit";

/** Every component as a card, grouped like the sidebar. */
export function ComponentCards() {
  return (
    <div className="flex flex-col gap-10">
      {COMPONENT_GROUPS.map((group) => (
        <div key={group.id} className="flex flex-col gap-3">
          <Eyebrow>
            {group.label} · {group.hint}
          </Eyebrow>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {COMPONENTS.filter((entry) => entry.group === group.id).map(
              (entry) => (
                <Link
                  key={entry.slug}
                  href={componentHref(entry.slug)}
                  className="flex flex-col gap-1 rounded-xl border border-border bg-card p-5 transition-colors outline-none hover:border-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="font-medium">{entry.name}</span>
                  <span className="text-sm text-muted-foreground">
                    {entry.summary}
                  </span>
                </Link>
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
