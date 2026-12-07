import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { notFound } from "next/navigation";

// Development tool: saves an SVG exported from a /dev/design page (the
// ui-workflow skill's scripts/export-svg.js) into the design folder next to
// the repo, so it can be imported into the design file. Production builds
// serve a 404, like the rest of /dev.

const EXPORT_DIR = path.resolve(process.cwd(), "..", "design", "exports");

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") notFound();
  const name = new URL(request.url).searchParams.get("name") ?? "export";
  // Plain file names only: letters, digits, dash, underscore.
  if (!/^[\w-]{1,80}$/.test(name)) return new Response("Bad name", { status: 400 });
  const svg = await request.text();
  if (!svg.startsWith("<?xml") || !svg.includes("<svg")) return new Response("Not an SVG", { status: 400 });
  await mkdir(EXPORT_DIR, { recursive: true });
  const file = path.join(EXPORT_DIR, `${name}.svg`);
  await writeFile(file, svg, "utf8");
  return Response.json({ file, bytes: svg.length });
}
