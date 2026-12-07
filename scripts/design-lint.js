// design-lint: measures a rendered page against common hard rules (type
// families, sizes and weights, text colors, WCAG contrast, icon density,
// spacing on a 4px grid, line length). Runs inside the page (browser pane javascript tool, or
// paste into DevTools); it reads computed styles, so it sees what the eye
// sees: every font, size, weight, color and spacing actually in use.
//
// Usage: evaluate this file's contents in the page. Optional: set
//   window.__lintRoot = "main"   // CSS selector to limit the check
//   window.__lintViewportOnly = true  // only elements currently on screen
// before running. Returns a JSON-able report: { summary, warnings, detail }.

(() => {
  const rootSelector = window.__lintRoot || "body";
  const viewportOnly = window.__lintViewportOnly ?? false;
  const root = document.querySelector(rootSelector) || document.body;
  const px = (value) => Number.parseFloat(value) || 0;

  const visible = (el) => {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    const style = getComputedStyle(el);
    if (style.visibility === "hidden" || style.display === "none") return false;
    // Hidden until hover (opacity 0 anywhere up the tree) doesn't count as on screen.
    for (
      let node = el;
      node && node !== document.body;
      node = node.parentElement
    ) {
      if (Number(getComputedStyle(node).opacity) === 0) return false;
    }
    if (el.closest("[aria-hidden=true]") && el.tagName !== "svg") return false;
    if (
      viewportOnly &&
      (rect.bottom < 0 ||
        rect.top > innerHeight ||
        rect.right < 0 ||
        rect.left > innerWidth)
    )
      return false;
    return true;
  };

  // ---- color helpers (WCAG contrast) ----
  // Non-rgb colors (oklch(), lab(), color()...; Tailwind 4 uses oklch) are
  // converted to sRGB by painting them on a 1×1 canvas.
  const ctx = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true });
  const viaCanvas = new Map();
  const parseColor = (value) => {
    const m = value.match(/^rgba?\(([^)]+)\)/);
    if (!m) {
      if (!value || value === "transparent" || !ctx) return null;
      if (!viaCanvas.has(value)) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "#000";
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        viaCanvas.set(value, { r, g, b, a: a / 255 });
      }
      return viaCanvas.get(value);
    }
    const [r, g, b, a = 1] = m[1]
      .split(/[ ,/]+/)
      .filter(Boolean)
      .map(Number);
    return { r, g, b, a };
  };
  const luminance = ({ r, g, b }) => {
    const c = [r, g, b].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const blend = (top, bottom) => ({
    r: top.r * top.a + bottom.r * (1 - top.a),
    g: top.g * top.a + bottom.g * (1 - top.a),
    b: top.b * top.a + bottom.b * (1 - top.a),
    a: 1,
  });
  const backgroundOf = (el) => {
    const layers = [];
    for (let node = el; node; node = node.parentElement) {
      const bg = parseColor(getComputedStyle(node).backgroundColor);
      if (bg && bg.a > 0) {
        layers.push(bg);
        if (bg.a >= 1) break;
      }
    }
    let color = { r: 255, g: 255, b: 255, a: 1 };
    for (const layer of layers.reverse()) color = blend(layer, color);
    return color;
  };
  const contrast = (fg, bg) => {
    const a = luminance(fg.a < 1 ? blend(fg, bg) : fg);
    const b = luminance(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  const hex = ({ r, g, b }) =>
    "#" +
    [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

  // ---- text ----
  const textEls = [...root.querySelectorAll("*")].filter(
    (el) =>
      [...el.childNodes].some(
        (n) => n.nodeType === 3 && n.textContent.trim(),
      ) &&
      visible(el) &&
      !["SCRIPT", "STYLE"].includes(el.tagName),
  );
  const tally = (list) =>
    list.reduce((map, key) => map.set(key, (map.get(key) || 0) + 1), new Map());
  const sorted = (map) => [...map.entries()].sort((a, b) => b[1] - a[1]);

  const sample = (el) =>
    (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 24);
  const rows = textEls.map((el) => {
    const s = getComputedStyle(el);
    const fg = parseColor(s.color);
    const bg = backgroundOf(el);
    return {
      el,
      family: s.fontFamily.split(",")[0].replace(/["']/g, "").trim(),
      stack: s.fontFamily,
      size: Math.round(px(s.fontSize) * 10) / 10,
      weight: s.fontWeight,
      color: fg ? hex(fg.a < 1 ? blend(fg, bg) : fg) : s.color,
      ratio: fg ? contrast(fg, bg) : 21,
      width: el.getBoundingClientRect().width,
      lines: Math.round(
        el.getBoundingClientRect().height /
          (px(s.lineHeight) || px(s.fontSize) * 1.2),
      ),
      text: sample(el),
    };
  });

  const families = sorted(tally(rows.map((r) => r.family)));
  const sizes = sorted(tally(rows.map((r) => r.size)));
  const weights = sorted(tally(rows.map((r) => r.weight)));
  const styles = sorted(tally(rows.map((r) => `${r.size}/${r.weight}`)));
  const colors = sorted(tally(rows.map((r) => r.color)));
  const body = sizes[0]?.[0] ?? 16;
  const largest = Math.max(...rows.map((r) => r.size), 0);

  // ---- icons ----
  const svgs = [...root.querySelectorAll("svg")].filter((svg) => {
    const rect = svg.getBoundingClientRect();
    return visible(svg) && rect.width <= 32 && rect.height <= 32;
  });
  const decorative = svgs.filter(
    (svg) =>
      !svg.closest(
        "button, a, [role=button], [role=tab], [role=radio], [role=menuitem]",
      ),
  );
  const onScreen = svgs.filter((svg) => {
    const r = svg.getBoundingClientRect();
    return (
      r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth
    );
  });
  const textOnScreen = rows.filter((r) => {
    const b = r.el.getBoundingClientRect();
    return b.bottom > 0 && b.top < innerHeight;
  }).length;

  // ---- spacing: padding, margin, gap off the 4px grid ----
  const offGrid = new Map();
  for (const el of root.querySelectorAll("*")) {
    if (!visible(el)) continue;
    const s = getComputedStyle(el);
    const typed = el.computedStyleMap?.();
    for (const prop of [
      "paddingTop",
      "paddingRight",
      "paddingBottom",
      "paddingLeft",
      "marginTop",
      "marginBottom",
      "rowGap",
      "columnGap",
    ]) {
      // Auto margins (mt-auto, mx-auto) resolve to whatever space is left: not a spacing choice.
      const kebab = prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      if (typed?.get(kebab)?.toString() === "auto") continue;
      // Small nudges may use 2px steps (2, 6, 10, 14); from 16px up everything sits on the 4px grid.
      // 1px is a hairline adjustment (borders, sr-only), not spacing.
      const v = Math.round(Math.abs(px(s[prop])) * 100) / 100;
      const bad = v > 1 && (v % 2 !== 0 || (v >= 16 && v % 4 !== 0));
      if (bad)
        offGrid.set(`${prop} ${v}px`, (offGrid.get(`${prop} ${v}px`) || 0) + 1);
    }
  }

  // ---- line length (CJK ~1em per char) ----
  const longLines = rows
    // Only wrapped paragraphs: a single truncated line is not a reading measure.
    .filter((r) => r.el.tagName === "P" && r.text.length > 20 && r.lines >= 2)
    .map((r) => ({ text: r.text, chars: Math.round(r.width / r.size) }))
    .filter((r) => r.chars > 42);

  const lowContrast = rows
    .filter(
      (r) =>
        r.ratio <
        (r.size >= 18.66 || (r.size >= 14 && Number(r.weight) >= 700)
          ? 3
          : 4.5),
    )
    .map((r) => ({
      text: r.text,
      size: r.size,
      color: r.color,
      ratio: Math.round(r.ratio * 100) / 100,
    }));

  // ---- warnings against the hard rules ----
  const warnings = [];
  const warn = (rule, message) => warnings.push({ rule, message });
  if (families.length > 2)
    warn(
      "type/families",
      `${families.length} font families in use (max 2): ${families.map(([f, n]) => `${f}×${n}`).join(", ")}`,
    );
  if (sizes.length > 6)
    warn(
      "type/sizes",
      `${sizes.length} font sizes (max 6): ${sizes.map(([s, n]) => `${s}px×${n}`).join(", ")}`,
    );
  const sizeSteps = [...new Set(rows.map((r) => r.size))].sort((a, b) => a - b);
  for (let i = 1; i < sizeSteps.length; i++) {
    if (sizeSteps[i] / sizeSteps[i - 1] < 1.12)
      warn(
        "type/steps",
        `${sizeSteps[i - 1]}px and ${sizeSteps[i]}px are too close to read as different levels (ratio < 1.12)`,
      );
  }
  if (weights.length > 3)
    warn(
      "type/weights",
      `${weights.length} font weights (max 3): ${weights.map(([w, n]) => `${w}×${n}`).join(", ")}`,
    );
  if (styles.length > 8)
    warn("type/styles", `${styles.length} size/weight combinations (max 8)`);
  if (largest / body > 2.25)
    warn(
      "type/scale",
      `largest text ${largest}px is ${(largest / body).toFixed(1)}× the body ${body}px (max 2.25× in app UI)`,
    );
  if (colors.length > 6)
    warn(
      "color/text",
      `${colors.length} distinct text colors (max 6): ${colors
        .slice(0, 10)
        .map(([c]) => c)
        .join(", ")}`,
    );
  if (lowContrast.length)
    warn("color/contrast", `${lowContrast.length} text elements below WCAG AA`);
  if (textOnScreen && onScreen.length / textOnScreen > 0.35)
    warn(
      "icons/density",
      `${onScreen.length} icons for ${textOnScreen} text elements on screen (max ~1 icon per 3 texts)`,
    );
  if (decorative.length > 6)
    warn(
      "icons/decorative",
      `${decorative.length} icons that are not inside a control (decorative icons should be rare)`,
    );
  if (offGrid.size)
    warn(
      "space/grid",
      `spacing values off the 4px grid: ${[...offGrid.entries()]
        .map(([k, n]) => `${k}×${n}`)
        .slice(0, 12)
        .join(", ")}`,
    );
  if (longLines.length)
    warn(
      "type/measure",
      `${longLines.length} paragraphs longer than ~42 CJK characters per line`,
    );

  return {
    summary: {
      root: rootSelector,
      families: families.length,
      sizes: sizes.length,
      weights: weights.length,
      typeStyles: styles.length,
      textColors: colors.length,
      bodySize: body,
      largest,
      iconsOnScreen: onScreen.length,
      textOnScreen,
      decorativeIcons: decorative.length,
      offGridSpacing: offGrid.size,
      lowContrast: lowContrast.length,
      warnings: warnings.length,
    },
    warnings,
    detail: {
      families: families.map(([f, n]) => `${f} ×${n}`),
      sizes: sizes.map(([s, n]) => `${s}px ×${n}`),
      weights: weights.map(([w, n]) => `${w} ×${n}`),
      styles: styles.map(([s, n]) => `${s} ×${n}`),
      colors: colors.map(([c, n]) => `${c} ×${n}`),
      lowContrast: lowContrast.slice(0, 10),
      longLines: longLines.slice(0, 5),
    },
  };
})();
