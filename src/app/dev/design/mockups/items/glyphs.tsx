import type { ReactNode, SVGProps } from "react";

import type { Kind, Mode } from "./data";

// Glyphs drawn for this comparison instead of the PulsoIcon set: one 16px
// grid, 1.3px strokes with round ends, no fills except tiny dots, so they sit
// quietly next to 12–16px text. Each meaning has exactly one glyph.

function Glyph({ children, ...props }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      {children}
    </svg>
  );
}

type P = SVGProps<SVGSVGElement>;

/** Sight: a map pin. */
export const PinGlyph = (p: P) => (
  <Glyph {...p}>
    <path d="M8 14.2s4.6-4.1 4.6-7.6a4.6 4.6 0 1 0-9.2 0c0 3.5 4.6 7.6 4.6 7.6Z" />
    <circle cx="8" cy="6.6" r="1.6" />
  </Glyph>
);

/** Breakfast: a cup. */
export const CupGlyph = (p: P) => (
  <Glyph {...p}>
    <path d="M2.8 6.5h8.4v2.8a3.7 3.7 0 0 1-3.7 3.7h-1a3.7 3.7 0 0 1-3.7-3.7Z" />
    <path d="M11.2 7.4h.8a1.6 1.6 0 0 1 0 3.2h-1" />
    <path d="M5.6 2.4v2M8.4 2.4v2" />
  </Glyph>
);

/** Lunch: a bowl with chopsticks. */
export const BowlGlyph = (p: P) => (
  <Glyph {...p}>
    <path d="M2.4 8.2h11.2a5.6 5.6 0 0 1-11.2 0Z" />
    <path d="M5.4 13.8h5.2" />
    <path d="M8.6 6.4l4.2-4M6.8 6.2l3.6-3.8" />
  </Glyph>
);

/** Dinner: a wine glass. */
export const GlassGlyph = (p: P) => (
  <Glyph {...p}>
    <path d="M4.8 1.8h6.4l-.4 4a2.8 2.8 0 0 1-5.6 0Z" />
    <path d="M8 8.6v5.2M5.4 13.8h5.2" />
  </Glyph>
);

/** A long-distance ride (train, flight between cities): the item kind 交通. */
export const TrainGlyph = (p: P) => (
  <Glyph {...p}>
    <rect x="3" y="1.8" width="10" height="10" rx="2.4" />
    <path d="M3 7.4h10" />
    <path d="M5.4 14.4 6.4 12M10.6 14.4 9.6 12" />
    <circle cx="5.8" cy="9.6" r=".5" fill="currentColor" />
    <circle cx="10.2" cy="9.6" r=".5" fill="currentColor" />
  </Glyph>
);

/** Leg on foot: two footprints. */
export const WalkGlyph = (p: P) => (
  <Glyph {...p}>
    <path d="M5 2c1.1 0 1.7 1.3 1.7 2.8S6 7.2 5 7.2 3.3 6.3 3.3 4.8 3.9 2 5 2Z" />
    <path d="M3.7 9.2h2.6v.9a1.3 1.3 0 0 1-2.6 0Z" />
    <path d="M11 6.2c1.1 0 1.7 1.3 1.7 2.8s-.6 2.4-1.7 2.4-1.7-.9-1.7-2.4.6-2.8 1.7-2.8Z" />
    <path d="M9.7 13.2h2.6v.4a1.3 1.3 0 0 1-2.6 0Z" />
  </Glyph>
);

/** Leg on the metro: the round M of a station sign. */
export const MetroGlyph = (p: P) => (
  <Glyph {...p}>
    <circle cx="8" cy="8" r="6.2" />
    <path d="M5.4 10.6V5.6L8 8.8l2.6-3.2v5" />
  </Glyph>
);

/** Leg by taxi or car. */
export const CarGlyph = (p: P) => (
  <Glyph {...p}>
    <path d="M2.6 10.6V8.4l1.5-3.3a1.5 1.5 0 0 1 1.4-.9h5a1.5 1.5 0 0 1 1.4.9l1.5 3.3v2.2Z" />
    <path d="M2.6 8.4h10.8" />
    <circle cx="5.2" cy="11.8" r="1.1" />
    <circle cx="10.8" cy="11.8" r="1.1" />
  </Glyph>
);

/** Details of the item. */
export const InfoGlyph = (p: P) => (
  <Glyph {...p}>
    <circle cx="8" cy="8" r="6.2" />
    <path d="M8 7.3v3.9" />
    <circle cx="8" cy="5" r=".55" fill="currentColor" />
  </Glyph>
);

/** Ask the assistant to change this item: a speech bubble with a pen stroke, not a sparkle. */
export const AskGlyph = (p: P) => (
  <Glyph {...p}>
    <path d="M3 2.6h10a1.2 1.2 0 0 1 1.2 1.2v6.4a1.2 1.2 0 0 1-1.2 1.2H7.4L4.4 13.8v-2.4H3a1.2 1.2 0 0 1-1.2-1.2V3.8A1.2 1.2 0 0 1 3 2.6Z" />
    <path d="m6 8.8 3.6-3.6 1 1L7 9.8H6Z" />
  </Glyph>
);

export const MoreGlyph = (p: P) => (
  <Glyph {...p}>
    <circle cx="3.6" cy="8" r=".7" fill="currentColor" />
    <circle cx="8" cy="8" r=".7" fill="currentColor" />
    <circle cx="12.4" cy="8" r=".7" fill="currentColor" />
  </Glyph>
);

/** Shown on hover only, as a hint that the whole row can be dragged. */
export const GripGlyph = (p: P) => (
  <Glyph {...p}>
    {[4, 8, 12].map((y) => (
      <g key={y}>
        <circle cx="6" cy={y} r=".75" fill="currentColor" stroke="none" />
        <circle cx="10" cy={y} r=".75" fill="currentColor" stroke="none" />
      </g>
    ))}
  </Glyph>
);

const KIND_GLYPH: Record<Kind, (p: P) => ReactNode> = {
  stop: PinGlyph,
  breakfast: CupGlyph,
  lunch: BowlGlyph,
  dinner: GlassGlyph,
  transit: TrainGlyph,
};
const MODE_GLYPH: Record<Mode, (p: P) => ReactNode> = { walk: WalkGlyph, metro: MetroGlyph, taxi: CarGlyph };

export function KindGlyph({ kind, ...p }: P & { kind: Kind }) {
  const Component = KIND_GLYPH[kind];
  return <Component {...p} />;
}

export function ModeGlyph({ mode, ...p }: P & { mode: Mode }) {
  const Component = MODE_GLYPH[mode];
  return <Component {...p} />;
}
