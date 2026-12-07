import { notFound } from "next/navigation";

import { variants } from "../../../../variants";

// One variant, full page, no board chrome: loaded in the board's iframes and by
// scripts/design-check.mjs, so media queries see the real frame width.
export default async function FramePage({
  params,
}: PageProps<"/dev/design/rounds/frame/[topic]/[round]/[variant]">) {
  const { topic, round, variant } = await params;
  const Variant = variants[`${topic}/${round}/${variant}`];
  if (!Variant) notFound();
  return <Variant />;
}
