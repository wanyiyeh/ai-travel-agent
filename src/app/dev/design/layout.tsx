import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { type ReactNode, Suspense } from "react";

import { DesignShell } from "./_preview/chrome/DesignShell";
import { config } from "./_preview/config";

export const metadata: Metadata = {
  title: `Design System · ${config.name}`,
};

// Development tool only: production builds serve a 404 (same as /dev/place-details).
export default function DesignLayout({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <DesignShell>{children}</DesignShell>
    </Suspense>
  );
}
