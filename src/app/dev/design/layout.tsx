import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { DesignShell } from "./_preview/chrome/DesignShell";

export const metadata: Metadata = {
  title: "Design System · AI Travel Agent",
};

// Development tool only: production builds serve a 404 (same as /dev/place-details).
export default function DesignLayout({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV === "production") notFound();
  return <DesignShell>{children}</DesignShell>;
}
