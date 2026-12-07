"use client";

import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

export interface NavSection {
  id: string;
  label: string;
}

/**
 * Notion-style page outline: a column of short lines at the left edge, one
 * per section, with the current one longer and darker. Hovering or focusing
 * it opens the list of section names.
 */
export function SectionNav({ sections }: { sections: readonly NavSection[] }) {
  const [active, setActive] = useState<string | null>(sections[0]?.id ?? null);

  useEffect(() => {
    // A section is current while it crosses a band just above the middle of the screen.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id);
        }
      },
      { rootMargin: "-35% 0px -60% 0px" },
    );
    for (const { id } of sections) {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [sections]);

  return (
    <nav
      aria-label="頁面導覽"
      className="group fixed top-1/2 left-0 z-20 hidden -translate-y-1/2 py-4 pr-6 pl-5 lg:block"
    >
      <ul aria-hidden className="flex flex-col gap-3">
        {sections.map((section) => (
          <li
            key={section.id}
            className={cn(
              "h-px transition-all duration-300",
              section.id === active ? "w-5 bg-foreground" : "w-3 bg-muted-foreground/40",
            )}
          />
        ))}
      </ul>
      <ul className="pointer-events-none absolute top-1/2 left-3 flex w-44 -translate-x-2 -translate-y-1/2 flex-col rounded-lg border border-border bg-popover p-1.5 opacity-0 shadow-lg transition-all duration-200 group-focus-within:pointer-events-auto group-focus-within:translate-x-0 group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:translate-x-0 group-hover:opacity-100">
        {sections.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              aria-current={section.id === active ? "location" : undefined}
              className={cn(
                "block rounded-md px-2.5 py-1.5 text-sm transition-colors outline-none hover:bg-accent focus-visible:bg-accent",
                section.id === active ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {section.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
