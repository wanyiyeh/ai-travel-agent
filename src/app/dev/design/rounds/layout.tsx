import { notFound } from "next/navigation";
import { Suspense } from "react";

// Comparison pages are a development tool, never served in production builds.

export default function DesignLayout({
  children,
}: LayoutProps<"/dev/design/rounds">) {
  if (process.env.NODE_ENV === "production") notFound();
  return <Suspense>{children}</Suspense>;
}
