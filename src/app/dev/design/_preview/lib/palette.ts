// Which set of semantic token values the page uses. globals.css keeps the
// current palette on :root, the earth palette under
// :root[data-palette="earth"] and the tickets palette (built on earth) under
// :root[data-palette="tickets"]; only the design pages set the attribute, so
// production keeps the current look until the switch is flipped for real.

export type Palette = "earth" | "tickets";

export function setPalette(palette: Palette | null) {
  if (palette) document.documentElement.dataset.palette = palette;
  else delete document.documentElement.dataset.palette;
}
