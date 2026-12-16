#!/usr/bin/env node
// design-check: shoots every variant of one comparison round at every width with
// Playwright, runs RWD checks, axe-core accessibility checks and design-lint in each frame,
// checks that the round's walkthrough tasks match docs/design/brief.md, and writes
//   screenshots/<topic>/<round>/<variant>-<width>.png
//   screenshots/<topic>/<round>/report.json
//   screenshots/<topic>/<round>/index.html   (contact sheet: variants × widths)
//
// Usage: npm run design:check -- <topic> <round> [--base URL] [--only <variantId>]
//        npm run design:check -- pages [--base URL]
// "pages" checks the design pages themselves (design system, components,
// comparison index and board): contrast, accessibility and sideways scrolling,
// in light and dark.
// The dev server must already be running. Its address comes from --base,
// DESIGN_BASE, or devPort in .uiflow-kit.json, in that order; never guessed,
// because another port may be a server with real data or paid APIs.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const [topic, roundId] = args.filter(
  (a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"),
);
const only = flag("only");

if (!topic || (!roundId && topic !== "pages")) {
  console.error(
    "Usage: npm run design:check -- <topic> <round> [--base URL] [--only variantId]\n       npm run design:check -- pages [--base URL]",
  );
  process.exit(2);
}

const devPort = await readFile(".uiflow-kit.json", "utf8")
  .then((text) => JSON.parse(text).devPort)
  .catch(() => undefined);
const base = flag(
  "base",
  process.env.DESIGN_BASE ?? (devPort && `http://localhost:${devPort}`),
);
if (!base) {
  console.error(
    "No dev server address: pass --base, set DESIGN_BASE, or add devPort to .uiflow-kit.json.",
  );
  process.exit(2);
}

if (topic === "pages") process.exit((await checkPages()) ? 1 : 0);

let manifest;
try {
  manifest = await (await fetch(`${base}/dev/design/rounds/manifest`)).json();
} catch {
  console.error(
    `Cannot reach ${base}/dev/design/rounds/manifest — start the dev server first.`,
  );
  process.exit(2);
}
const round = manifest.rounds.find(
  (r) => r.topic === topic && r.round === roundId,
);
if (!round) {
  console.error(
    `No round ${topic}/${roundId}. Known: ${manifest.rounds.map((r) => `${r.topic}/${r.round}`).join(", ")}`,
  );
  process.exit(2);
}

// Walkthrough tasks are edited only in brief.md (the starred rows of the task
// table); registry.ts copies them. Compare the two so a copy that drifted is
// a warning like any other. Skipped when brief.md is absent (after
// finalizing) or belongs to another topic.
const IMPORTANCE = { 關鍵: "key", 常用: "common", 次要: "rare" };

function briefTasks(md) {
  const id = md.match(/題目代號：`([^`]+)`/)?.[1];
  const section = md.split(/^## 任務\s*$/m)[1]?.split(/^## /m)[0] ?? "";
  const rows = section
    .split("\n")
    .filter((l) => l.trim().startsWith("|"))
    .map((l) =>
      l
        .trim()
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((c) => c.trim()),
    );
  const [head, , ...body] = rows;
  if (!head) return { id, tasks: [], problems: ["brief.md 找不到任務表"] };
  const col = (name) => head.findIndex((h) => h.startsWith(name));
  const [cTask, cId, cImp] = [col("任務"), col("代號"), col("重要性")];
  if (cId < 0 || cImp < 0)
    return {
      id,
      tasks: [],
      problems: ["brief.md 的任務表缺少「代號」或「重要性」欄"],
    };
  const tasks = [];
  const problems = [];
  for (const r of body) {
    if (!r[cTask]?.startsWith("★")) continue;
    const label = r[cTask].replace(/^★\s*/, "");
    const taskId = r[cId].match(/`([^`]+)`/)?.[1];
    const word = Object.keys(IMPORTANCE).find((k) => r[cImp].startsWith(k));
    if (!taskId) problems.push(`brief.md 的走查任務「${label}」沒有代號`);
    if (!word)
      problems.push(
        `brief.md 的走查任務「${label}」重要性不是關鍵／常用／次要`,
      );
    if (taskId && word)
      tasks.push({
        id: taskId,
        label,
        importance: IMPORTANCE[word],
        importanceBy: r[cImp].includes("使用者指定") ? "user" : "claude",
      });
  }
  return { id, tasks, problems };
}

async function taskSync() {
  if (!round.tasks?.length) return [];
  let md;
  try {
    md = await readFile(
      path.join(process.cwd(), "docs", "design", "brief.md"),
      "utf8",
    );
  } catch {
    return [];
  }
  const brief = briefTasks(md);
  if (brief.id !== topic) return [];
  const found = [...brief.problems];
  const show = (t) =>
    `${t.label}（${t.importance}${t.importanceBy === "user" ? "，使用者指定" : ""}）`;
  for (const b of brief.tasks) {
    const r = round.tasks.find((t) => t.id === b.id);
    if (!r) {
      found.push(`registry.ts 少了走查任務 ${b.id}：${b.label}`);
      continue;
    }
    if (r.label !== b.label)
      found.push(
        `${b.id} 名稱不同：brief「${b.label}」，registry「${r.label}」`,
      );
    if (r.importance !== b.importance || r.importanceBy !== b.importanceBy)
      found.push(`${b.id} 重要性不同：brief ${show(b)}，registry ${show(r)}`);
  }
  for (const r of round.tasks)
    if (!brief.tasks.some((b) => b.id === r.id))
      found.push(`registry.ts 的走查任務 ${r.id} 不在 brief.md（${r.label}）`);
  return found;
}

const sync = await taskSync();

const lintSource = await readFile(path.join(here, "design-lint.js"), "utf8");
const outDir = path.join(process.cwd(), "screenshots", topic, roundId);
await mkdir(outDir, { recursive: true });

// Runs inside the page. Hard RWD rules; thresholds mirror .claude/rules/ui.md.
function rwdCheck() {
  const W = window.innerWidth;
  const mobile = W < 768;
  const found = [];
  const name = (el) => {
    const cls =
      typeof el.className === "string"
        ? el.className.trim().split(/\s+/).slice(0, 2).join(".")
        : "";
    const text = (el.textContent || "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 24);
    return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""}${text ? ` 「${text}」` : ""}`;
  };
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const s = getComputedStyle(el);
    return (
      s.visibility !== "hidden" &&
      s.display !== "none" &&
      Number(s.opacity) !== 0
    );
  };
  const clipped = (el) => {
    for (
      let p = el.parentElement;
      p && p !== document.body;
      p = p.parentElement
    ) {
      const o = getComputedStyle(p).overflowX;
      if (o !== "visible") return true;
    }
    return false;
  };

  const page = document.scrollingElement.scrollWidth;
  if (page > W + 1)
    found.push({ rule: "橫向捲動", detail: `頁面寬 ${page}px，視窗 ${W}px` });

  const all = [...document.body.querySelectorAll("*")].filter(shown);
  const wide = all.filter((el) => {
    const r = el.getBoundingClientRect();
    return (r.right > W + 1 || r.left < -1) && !clipped(el);
  });
  const outer = wide.filter((el) => !wide.includes(el.parentElement));
  for (const el of outer.slice(0, 6)) {
    const r = el.getBoundingClientRect();
    found.push({
      rule: "超出畫面",
      detail: `${name(el)}：${Math.round(r.left)}～${Math.round(r.right)}px`,
    });
  }

  if (mobile) {
    const targets = all.filter((el) =>
      el.matches(
        "button, a[href], input, select, textarea, [role=button], [role=tab], [tabindex]:not([tabindex='-1'])",
      ),
    );
    const small = targets.filter((el) => {
      if (el.matches("a") && el.closest("p, li > span")) return false; // inline text links are exempt
      const r = el.getBoundingClientRect();
      return r.width < 44 || r.height < 44;
    });
    for (const el of small.slice(0, 6)) {
      const r = el.getBoundingClientRect();
      found.push({
        rule: "點擊範圍太小",
        detail: `${name(el)}：${Math.round(r.width)}×${Math.round(r.height)}px（手機至少 44×44）`,
      });
    }
    if (small.length > 6)
      found.push({
        rule: "點擊範圍太小",
        detail: `另外還有 ${small.length - 6} 個`,
      });
  }

  const hasText = (el) =>
    [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  const tiny = all.filter((el) => {
    if (!hasText(el)) return false;
    return Number.parseFloat(getComputedStyle(el).fontSize) < 12;
  });
  for (const el of tiny.slice(0, 4))
    found.push({
      rule: "字太小",
      detail: `${name(el)}：${getComputedStyle(el).fontSize}（至少 12px）`,
    });

  const cut = all.filter((el) => {
    const s = getComputedStyle(el);
    return (
      el.scrollWidth > el.clientWidth + 1 &&
      s.overflowX !== "visible" &&
      s.overflowX !== "auto" &&
      s.overflowX !== "scroll" &&
      s.textOverflow !== "ellipsis" &&
      hasText(el)
    );
  });
  for (const el of cut.slice(0, 4))
    found.push({ rule: "文字被裁切", detail: `${name(el)}（沒有省略號）` });

  return found;
}

// A round may be compared at some widths only (Round.widths).
const widths = manifest.widths.filter(
  (w) => !round.widths || round.widths.includes(w.width),
);
const browser = await chromium.launch();
const results = [];
const variants = round.variants.filter((v) => !only || v.id === only);

for (const v of variants) {
  for (const w of widths) {
    const context = await browser.newContext({
      viewport: { width: w.width, height: w.height },
      deviceScaleFactor: 1,
      // No isMobile: mobile emulation zooms out a too-wide page, which would hide overflow.
      hasTouch: w.width < 768,
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const url = `${base}/dev/design/rounds/frame/${topic}/${roundId}/${v.id}`;
    await page.goto(url, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const file = `${v.id}-${w.width}.png`;
    await page.screenshot({ path: path.join(outDir, file), fullPage: true });
    const rwd = await page.evaluate(rwdCheck);
    let lint = { warnings: [] };
    try {
      lint = await page.evaluate(lintSource);
    } catch (e) {
      lint = { warnings: [`design-lint failed: ${e.message}`] };
    }
    const a11y = await accessibility(page);
    results.push({
      variant: v.id,
      label: v.label,
      width: w.width,
      file,
      rwd,
      lint: lintMessages(lint),
      a11y,
      errors,
    });
    await context.close();
  }
}
await browser.close();

// axe-core against WCAG 2.2 A/AA. Contrast is left to design-lint, which
// already reports it with examples, so it is not counted twice.
async function accessibility(page) {
  try {
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .disableRules(["color-contrast"])
      .analyze();
    return violations.map((x) => {
      const first = x.nodes[0]?.target?.join(" ") ?? "";
      return `${x.impact ?? "?"} ${x.id}：${x.help}（${x.nodes.length} 處${first ? `，例：${first}` : ""}）`;
    });
  } catch (e) {
    return [`axe failed: ${e.message}`];
  }
}

// Lint warnings as readable strings, with examples for the ones that name
// elements (contrast, line length) so they can be fixed without re-running.
function lintMessages(lint) {
  const examples = {
    "color/contrast": (lint.detail?.lowContrast ?? []).map(
      (x) => `「${x.text.slice(0, 20)}」${x.size}px ${x.color} 對比 ${x.ratio}`,
    ),
    "type/measure": (lint.detail?.longLines ?? []).map(
      (x) => `「${x.text.slice(0, 20)}」約 ${x.chars} 字／行`,
    ),
  };
  return lint.warnings.map((w) => {
    if (typeof w === "string") return w;
    const ex = examples[w.rule]?.slice(0, 3) ?? [];
    return `${w.rule}: ${w.message}${ex.length ? `（${ex.join("；")}）` : ""}`;
  });
}

const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
const cell = (r) => {
  const issues = [
    ...r.errors.map((e) => `錯誤：${e}`),
    ...r.rwd.map((x) => `${x.rule}：${x.detail}`),
    ...r.a11y.map((x) => `無障礙：${x}`),
    ...r.lint.map((x) => `lint：${x}`),
  ];
  return `<td><a href="${r.file}"><img src="${r.file}" loading="lazy" alt=""></a>
    <p class="${issues.length ? "bad" : "ok"}">${issues.length ? `${issues.length} 個警告` : "沒有警告"}</p>
    ${issues.length ? `<ul>${issues.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : ""}</td>`;
};
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${esc(round.title)}・檢查總覽</title>
<style>body{font:14px/1.5 system-ui,sans-serif;margin:16px;color:#222;background:#f4f4f4}table{border-collapse:separate;border-spacing:12px 8px}
th{text-align:left;vertical-align:top;font-weight:600;max-width:180px}td{vertical-align:top}
img{display:block;border:1px solid #ccc;background:#fff;max-height:640px;object-fit:cover;object-position:top}
td:nth-child(2) img{width:420px}td:nth-child(3) img{width:260px}td:nth-child(4) img{width:150px}
.ok{color:#16794b}.bad{color:#b4231a;font-weight:600}ul{margin:4px 0;padding-left:18px;max-width:420px;color:#555}</style>
<h1>${esc(round.title)}</h1><p>${esc(round.question)}</p>
${sync.length ? `<p class="bad">走查任務和 brief.md 不一致：${sync.length} 個</p><ul>${sync.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
<table><tr><th></th>${widths.map((w) => `<th>${esc(w.label)}</th>`).join("")}</tr>
${variants
  .map(
    (v) =>
      `<tr><th>${esc(v.id.toUpperCase())}・${esc(v.label)}<br><small>${esc(v.hypothesis)}</small></th>${widths
        .map((w) =>
          cell(results.find((r) => r.variant === v.id && r.width === w.width)),
        )
        .join("")}</tr>`,
  )
  .join("")}</table>`;

await writeFile(
  path.join(outDir, "report.json"),
  JSON.stringify({ topic, round: roundId, taskSync: sync, results }, null, 2),
);
await writeFile(path.join(outDir, "index.html"), html);

let total = sync.length;
if (sync.length) {
  console.log(`走查任務和 brief.md 不一致 ${sync.length}`);
  for (const x of sync) console.log(`    - ${x}`);
}
for (const r of results) {
  const n = r.rwd.length + r.a11y.length + r.lint.length + r.errors.length;
  total += n;
  console.log(
    `${r.variant.padEnd(10)} ${String(r.width).padStart(5)}px  RWD ${r.rwd.length}  a11y ${r.a11y.length}  lint ${r.lint.length}  errors ${r.errors.length}`,
  );
  for (const x of r.rwd) console.log(`    - ${x.rule}：${x.detail}`);
  for (const x of r.a11y) console.log(`    - 無障礙：${x}`);
  for (const x of r.lint) console.log(`    - lint：${x}`);
}
console.log(
  `\n${total} warnings. Contact sheet: ${path.relative(process.cwd(), path.join(outDir, "index.html"))}`,
);

// The design pages themselves. Samples that fail on purpose (the contrast
// table, disabled states) are marked data-design-sample and skipped, as are the
// variants inside iframes, which have their own check.
async function checkPages() {
  const browser = await chromium.launch();
  let count = 0;
  const report = (where, messages) => {
    count += messages.length;
    console.log(`${where}  ${messages.length ? "" : "沒有警告"}`);
    for (const m of messages) console.log(`    - ${m}`);
  };
  try {
    const manifest = await (
      await fetch(`${base}/dev/design/rounds/manifest`)
    ).json();
    const round =
      manifest.rounds.find((r) => !r.archived) ?? manifest.rounds[0];
    const board = round && `/dev/design/rounds/${round.topic}/${round.round}`;
    const paths = [
      "/dev/design",
      "/dev/design/components",
      "/dev/design/rounds",
      ...(board ? [board, `${board}?mode=all`] : []),
      ...(round?.tasks?.length ? [`${board}?mode=walk`] : []),
    ];
    for (const width of [1280, 375]) {
      const context = await browser.newContext({
        viewport: { width, height: 812 },
        hasTouch: width < 768,
      });
      const page = await context.newPage();
      const queue = [...paths];
      for (const path of queue) {
        const response = await page.goto(`${base}${path}`, {
          waitUntil: "load",
        });
        // Before finalizing there are no component pages, and /dev/design
        // redirects to the comparison index.
        if (response.status() === 404) {
          console.log(`${path} @${width}  略過（404）`);
          continue;
        }
        if (new URL(page.url()).pathname !== path.split("?")[0]) continue;
        const scroll = page.locator("[data-page-scroll]").first();
        if (
          !(await scroll.waitFor({ timeout: 15000 }).then(
            () => true,
            () => false,
          ))
        ) {
          report(`${path} @${width}`, [
            `沒有載入完成，或缺少 data-page-scroll（狀態碼 ${response.status()}）`,
          ]);
          continue;
        }
        if (path === "/dev/design/components") {
          queue.push(
            ...(await page
              .locator('[data-page-scroll] a[href^="/dev/design/components/"]')
              .evaluateAll((links) =>
                links.map((a) => a.getAttribute("href")),
              )),
          );
        }
        // Open 封存 so its rows are checked too.
        await page.evaluate(() => {
          for (const d of document.querySelectorAll("details")) d.open = true;
        });
        const switchable = await page.locator("[data-theme-toggle]").count();
        for (const theme of switchable ? ["light", "dark"] : ["light"]) {
          await page.evaluate((dark) => {
            document.documentElement.classList.toggle("dark", dark);
          }, theme === "dark");
          await page.waitForTimeout(400);
          const messages = await page.evaluate(() => {
            const found = [];
            const headers = document.querySelectorAll("[data-theme-toggle]");
            if (headers.length > 1) found.push("有兩個以上的 header");
            for (const el of document.querySelectorAll("[data-page-scroll]"))
              if (el.scrollWidth > el.clientWidth + 1)
                found.push(
                  `橫向捲動：內容寬 ${el.scrollWidth}，可見 ${el.clientWidth}`,
                );
            const root = document.documentElement;
            if (root.scrollWidth > root.clientWidth + 1)
              found.push("頁面外層有橫向捲動");
            return found;
          });
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .exclude("iframe")
            .exclude("[data-design-sample]")
            .analyze();
          for (const v of violations)
            for (const [i, node] of v.nodes.entries())
              messages.push(
                `${v.id} ${i + 1}/${v.nodes.length}：${node.target.join(" ")}${node.any[0]?.data?.contrastRatio ? `（對比 ${node.any[0].data.contrastRatio}）` : ""}`,
              );
          report(`${path} @${width} ${theme}`, messages);
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
  console.log(`\n${count} warnings.`);
  return count;
}
