"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

import { componentHref, COMPONENT_GROUPS, COMPONENTS } from "../registry";

const LINK =
  "block rounded-md px-2.5 py-1.5 text-sm transition-colors outline-none hover:bg-accent focus-visible:bg-accent";

/** Left column on component pages: back to the list, then every component by group. */
export function ComponentSidebar() {
  const pathname = usePathname();
  return (
    <nav aria-label="元件" className="flex flex-col gap-6 text-sm">
      <Link
        href="/dev/design/components"
        className={cn(LINK, "text-muted-foreground")}
      >
        ← 所有元件
      </Link>
      {COMPONENT_GROUPS.map((group) => (
        <div key={group.id} className="flex flex-col gap-1">
          <p className="px-2.5 text-xs tracking-widest text-muted-foreground uppercase">
            {group.label} · {group.hint}
          </p>
          <ul className="flex flex-col">
            {COMPONENTS.filter((entry) => entry.group === group.id).map(
              (entry) => {
                const href = componentHref(entry.slug);
                const current = pathname === href;
                return (
                  <li key={entry.slug}>
                    <Link
                      href={href}
                      aria-current={current ? "page" : undefined}
                      className={cn(
                        LINK,
                        "text-foreground",
                        current && "bg-accent font-medium",
                      )}
                    >
                      {entry.name}
                    </Link>
                  </li>
                );
              },
            )}
          </ul>
        </div>
      ))}
    </nav>
  );
}
