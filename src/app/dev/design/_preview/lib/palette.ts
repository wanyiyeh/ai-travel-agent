// Which set of semantic token values the page uses. globals.css keeps the
// current palette on :root and the earth palette under
// :root[data-palette="earth"]; only the design pages set the attribute, so
// production keeps the current look until the switch is flipped for real.

export function setPalette(palette: "earth" | null) {
  if (palette === "earth") document.documentElement.dataset.palette = "earth";
  else delete document.documentElement.dataset.palette;
}
