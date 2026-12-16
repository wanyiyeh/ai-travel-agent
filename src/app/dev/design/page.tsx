import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { Eyebrow } from "./_preview/chrome/DocKit";
import {
  ContrastCell,
  RadiusSample,
  Swatch,
  TypeSample,
} from "./_preview/chrome/LiveSamples";
import { SectionNav } from "./_preview/chrome/SectionNav";
import { COMPONENT_GROUPS, COMPONENTS } from "./_preview/registry";
import {
  FONT_FAMILIES,
  isUnusedPair,
  MATRIX_SURFACE_TOKENS,
  MATRIX_TEXT_TOKENS,
  PALETTE_EXTRA,
  PALETTE_MAIN,
  RADII,
  SAMPLE_TEXT,
  TYPE_SCALE,
} from "./_preview/tokens";

const SECTIONS = [
  { id: "colors", label: "色彩", hint: "Colors" },
  { id: "contrast", label: "文字與底色", hint: "Contrast" },
  { id: "surfaces", label: "卡片邊界", hint: "Surfaces" },
  { id: "fonts", label: "字型", hint: "Fonts" },
  { id: "type", label: "字級", hint: "Type scale" },
  { id: "radius", label: "圓角", hint: "Radius" },
  { id: "components", label: "元件", hint: "Components" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

const CONTAINER = "mx-auto w-full max-w-screen-2xl px-6 md:px-16 lg:px-24";

function Section({ id, children }: { id: SectionId; children: ReactNode }) {
  const index = SECTIONS.findIndex((section) => section.id === id);
  const meta = SECTIONS[index];
  return (
    <section id={id} className="scroll-mt-6 border-t border-border pt-10 pb-24">
      <header className="mb-12 flex flex-col gap-2">
        <Eyebrow>
          {String(index + 1).padStart(2, "0")} · {meta.hint}
        </Eyebrow>
        <h2 className="text-2xl font-semibold">{meta.label}</h2>
      </header>
      {children}
    </section>
  );
}

/** First screen: title, then the main palette in weighted columns. */
function Hero() {
  return (
    <div
      className={cn(
        CONTAINER,
        "flex min-h-[calc(100dvh-3rem)] flex-col gap-10 py-12",
      )}
    >
      <div className="flex flex-col gap-3">
        <Eyebrow>01 · Colors</Eyebrow>
        <h1 className="text-3xl font-bold">AI Travel Agent 設計系統</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          色票、字級與圓角都直接讀 globals.css
          的即時數值。點色塊可以暫時改色，整頁（含下方元件）一起變，改好按「複製數值」貼回來。
        </p>
      </div>
      <div id="colors" className="flex min-h-72 flex-1 scroll-mt-6 gap-2.5">
        {PALETTE_MAIN.map((column) => (
          <div
            key={column.name}
            className="flex min-w-0 basis-0 flex-col gap-2.5"
            style={{ flexGrow: column.flex }}
          >
            <Swatch name={column.name} role={column.role} className="flex-1" />
            {column.sub && (
              <div className="flex h-24 gap-2.5">
                {column.sub.map((token) => (
                  <Swatch
                    key={token.name}
                    {...token}
                    size="sub"
                    className="flex-1"
                  />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function ExtraPalette() {
  return (
    <div className="flex flex-wrap gap-x-8 gap-y-6 pt-4 pb-24">
      {PALETTE_EXTRA.map((group) => (
        <div
          key={group.label}
          className="flex min-w-56 basis-0 flex-col gap-3"
          style={{ flexGrow: group.tokens.length }}
        >
          <Eyebrow>{group.label}</Eyebrow>
          <div className="flex h-24 gap-2.5">
            {group.tokens.map((token) => (
              <Swatch
                key={token.name}
                {...token}
                size="sub"
                className="flex-1"
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function ContrastSection() {
  return (
    <Section id="contrast">
      <p className="mb-6 max-w-2xl text-sm text-muted-foreground">
        每格是「列的文字色」放在「欄的底色」上的對比值。未達
        AA（4.5）的組合有紅框；設計上不會出現的組合標 N/A。
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-5xl table-fixed border-separate border-spacing-1.5">
          <thead>
            <tr>
              <th className="w-36 pb-2 text-left text-xs font-normal text-muted-foreground">
                文字 ↓ ／ 底色 →
              </th>
              {MATRIX_SURFACE_TOKENS.map((surface) => (
                <th
                  key={surface}
                  className="pb-2 text-left font-mono text-xs font-normal text-muted-foreground"
                >
                  {surface}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MATRIX_TEXT_TOKENS.map((text) => (
              <tr key={text}>
                <th className="text-left font-mono text-xs font-normal">
                  {text}
                </th>
                {MATRIX_SURFACE_TOKENS.map((surface) => (
                  <td key={surface}>
                    <ContrastCell
                      text={text}
                      surface={surface}
                      unused={isUnusedPair(text, surface)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function SurfacesSection() {
  const cards = [
    { label: "只靠底色差", className: "bg-muted" },
    { label: "只靠框線", className: "border border-border bg-background" },
    {
      label: "兩者都有（Card 預設）",
      className: "border border-border bg-card",
    },
  ];
  return (
    <Section id="surfaces">
      <div className="grid gap-2.5 sm:grid-cols-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className={cn(
              "flex h-44 flex-col justify-between rounded-xl p-5",
              card.className,
            )}
          >
            <span className="text-xs text-muted-foreground">{card.label}</span>
            <span className="text-xl font-semibold">Day 1 · 京都</span>
          </div>
        ))}
      </div>
    </Section>
  );
}

function FontsSection() {
  return (
    <Section id="fonts">
      <div className="grid gap-10 md:grid-cols-2">
        {FONT_FAMILIES.map((font) => (
          <div
            key={font.name}
            className={cn("flex flex-col gap-4", font.className)}
          >
            <span className="text-7xl leading-none">Aa 京</span>
            <div className="flex flex-col gap-1">
              <span className="text-lg">{font.name}</span>
              <span className="font-mono text-xs text-muted-foreground">
                {font.note}
              </span>
            </div>
            <p className="text-sm">{font.sample}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

function TypeSection() {
  return (
    <Section id="type">
      <div className="flex flex-col">
        {TYPE_SCALE.map((step) => (
          <TypeSample
            key={step.label}
            className={step.className}
            label={step.label}
            role={step.role}
            text={SAMPLE_TEXT}
          />
        ))}
      </div>
    </Section>
  );
}

function RadiusSection() {
  return (
    <Section id="radius">
      <div className="flex flex-wrap gap-10">
        {RADII.map((radius) => (
          <RadiusSample key={radius.className} {...radius} />
        ))}
      </div>
    </Section>
  );
}

/** Index of component pages, grouped like the sidebar. */
function ComponentsSection() {
  return (
    <Section id="components">
      <div className="flex flex-col gap-10">
        {COMPONENT_GROUPS.map((group) => (
          <div key={group.id} className="flex flex-col gap-3">
            <Eyebrow>
              {group.label} · {group.hint}
            </Eyebrow>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {COMPONENTS.filter((entry) => entry.group === group.id).map(
                (entry) => (
                  <Link
                    key={entry.slug}
                    href={`/dev/design/${entry.slug}`}
                    className="flex flex-col gap-1 rounded-xl border border-border bg-card p-5 transition-colors outline-none hover:border-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="font-medium">{entry.name}</span>
                    <span className="text-sm text-muted-foreground">
                      {entry.summary}
                    </span>
                  </Link>
                ),
              )}
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

export default function DesignFoundationsPage() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <SectionNav sections={SECTIONS} />
      <Hero />
      <main className={CONTAINER}>
        <ExtraPalette />
        <ContrastSection />
        <SurfacesSection />
        <FontsSection />
        <TypeSection />
        <RadiusSection />
        <ComponentsSection />
      </main>
    </div>
  );
}
