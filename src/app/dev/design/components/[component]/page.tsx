import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ComponentSidebar } from "../../_preview/chrome/ComponentSidebar";
import { Code, Eyebrow } from "../../_preview/chrome/DocKit";
import { DOCS } from "../../_preview/docs";
import {
  COMPONENT_GROUPS,
  COMPONENTS,
  findComponent,
  importLine,
} from "../../_preview/registry";

interface Props {
  params: Promise<{ component: string }>;
}

export function generateStaticParams() {
  return COMPONENTS.map((entry) => ({ component: entry.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const entry = findComponent((await params).component);
  return { title: entry ? `${entry.name} · Design System` : "Design System" };
}

export default async function ComponentDocPage({ params }: Props) {
  const entry = findComponent((await params).component);
  const doc = entry && DOCS[entry.slug];
  if (!entry || !doc) notFound();
  const group = COMPONENT_GROUPS.find((item) => item.id === entry.group);

  return (
    // Phones: one scrolling column. lg and up: the sidebar and the doc each
    // scroll on their own, and reaching the end of one doesn't scroll the other.
    <div
      data-page-scroll
      className="mx-auto grid min-h-0 w-full max-w-screen-2xl flex-1 overflow-y-auto overscroll-contain lg:grid-cols-[15rem_1fr] lg:overflow-hidden"
    >
      <aside className="px-6 pt-10 md:px-10 lg:overflow-y-auto lg:overscroll-contain lg:py-10 lg:pr-4">
        <ComponentSidebar />
      </aside>
      <main
        data-page-scroll
        tabIndex={0}
        className="min-w-0 px-6 py-10 md:px-10 lg:overflow-y-auto lg:overscroll-contain"
      >
        <header className="mb-10 flex flex-col gap-3">
          <Eyebrow>
            {group?.label} · {group?.hint}
          </Eyebrow>
          <h1 className="text-3xl font-bold">{entry.name}</h1>
          <p className="text-muted-foreground">{entry.summary}</p>
          <p className="text-sm">
            <Code>{importLine(entry)}</Code>
          </p>
        </header>
        {doc}
      </main>
    </div>
  );
}
