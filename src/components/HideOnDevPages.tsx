"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Leaves out site chrome (sign-in bar, footer) on the /dev tool pages, which
 * fill the window with their own layout. The children can be server components.
 */
export default function HideOnDevPages({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/dev" || pathname.startsWith("/dev/")) return null;
  return children;
}
