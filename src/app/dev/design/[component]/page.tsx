import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ComponentSidebar } from "../_preview/chrome/ComponentSidebar";
import { Code, Eyebrow } from "../_preview/chrome/DocKit";
import { DOCS } from "../_preview/docs";
import { COMPONENT_GROUPS, COMPONENTS, findComponent } from "../_preview/registry";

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
    <div className="mx-auto grid w-full max-w-screen-2xl gap-10 px-6 py-10 md:px-10 lg:grid-cols-[13rem_1fr]">
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <ComponentSidebar />
      </aside>
      <main className="min-w-0">
        <header className="mb-10 flex flex-col gap-3">
          <Eyebrow>
            {group?.label} · {group?.hint}
          </Eyebrow>
          <h1 className="text-3xl font-bold">{entry.name}</h1>
          <p className="text-muted-foreground">{entry.summary}</p>
          <p className="text-sm">
            <Code>{`import { ${entry.name} } from "@/components/ui/${entry.file.replace(/\.tsx?$/, "")}";`}</Code>
          </p>
        </header>
        {doc}
      </main>
    </div>
  );
}
