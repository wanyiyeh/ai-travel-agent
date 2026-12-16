import type { Metadata } from "next";

import { ComponentCards } from "../_preview/chrome/ComponentCards";

export const metadata: Metadata = { title: "元件 · Design System" };

export default function ComponentsPage() {
  return (
    <main
      data-page-scroll
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-10 px-6 py-12 md:px-16 lg:px-24">
        <h1 className="text-3xl font-bold">元件</h1>
        <ComponentCards />
      </div>
    </main>
  );
}
