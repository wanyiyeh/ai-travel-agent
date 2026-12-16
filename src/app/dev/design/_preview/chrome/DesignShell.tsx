"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { config } from "../config";

const ROUNDS = "/dev/design/rounds";
const COMPONENTS = "/dev/design/components";

function HeaderLink({
  href,
  current = false,
  children,
}: {
  href: string;
  current?: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? "true" : undefined}
      className={`flex h-12 items-center text-xs underline-offset-4 hover:text-foreground hover:underline ${
        current ? "font-medium text-foreground" : "text-muted-foreground"
      }`}
    >
      {children}
    </Link>
  );
}

/**
 * Header shared by every /dev/design page. Single variants under rounds/frame
 * get none: they must see the real viewport and are what the checks screenshot.
 */
export function DesignShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  if (pathname.startsWith(`${ROUNDS}/frame/`)) return children;

  const { name, home, catalog, ThemeToggle, extraLinks = [], Extras } = config;
  const inRounds = pathname.startsWith(ROUNDS);
  return (
    // The shell fills the window and never scrolls itself: each page lays out
    // its own scroll areas (data-page-scroll), so one column never drags
    // another along. scrollbar-color is inherited by all of them.
    <div
      className="flex h-dvh flex-col overflow-hidden bg-background text-foreground"
      style={{ scrollbarColor: "var(--border) transparent" }}
    >
      <header className="z-30 shrink-0 border-b border-border bg-background">
        <div className="mx-auto flex h-12 w-full max-w-384 items-center justify-between gap-3 px-4 md:px-10">
          <Link
            href={catalog ? "/dev/design" : ROUNDS}
            aria-current={pathname === "/dev/design" ? "page" : undefined}
            className="flex h-12 items-center gap-2 text-sm font-semibold whitespace-nowrap"
          >
            Design System
            <span className="hidden text-xs font-normal text-muted-foreground sm:inline">
              {name}
            </span>
          </Link>
          <nav
            aria-label="設計頁"
            className="flex items-center gap-3 whitespace-nowrap"
          >
            {extraLinks.map((link) => (
              <span key={link.href} className="hidden sm:block">
                <HeaderLink
                  href={link.href}
                  current={pathname.startsWith(link.href)}
                >
                  {link.label}
                </HeaderLink>
              </span>
            ))}
            {catalog ? (
              <HeaderLink
                href={COMPONENTS}
                current={pathname.startsWith(COMPONENTS)}
              >
                元件
              </HeaderLink>
            ) : null}
            <HeaderLink href={ROUNDS} current={inRounds}>
              比較頁
            </HeaderLink>
            <HeaderLink href={home}>正式頁面</HeaderLink>
            {ThemeToggle ? (
              <span data-theme-toggle className="flex">
                <ThemeToggle />
              </span>
            ) : null}
          </nav>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      {Extras && !inRounds ? <Extras /> : null}
    </div>
  );
}
