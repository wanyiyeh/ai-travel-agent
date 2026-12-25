import type { NextConfig } from "next";
import { buildSecurityHeaders } from "./src/lib/securityHeaders";

const isDev = process.env.NODE_ENV !== "production";

const securityHeaders = buildSecurityHeaders({
  isDev,
  // Flip to enforcing once a stretch of normal use shows no CSP violations
  // in the browser console (plan/security-hardening.md Phase 4).
  enforceCsp: process.env.CSP_ENFORCE === "1",
});

// Dev only: the uiflow comparison board (/dev/design/rounds) shows each
// variant in a same-origin iframe, so those pages may frame and be framed by
// this origin. Production never serves /dev/design (layout 404s).
const designBoardHeaders = securityHeaders.map((header) => {
  if (header.key === "X-Frame-Options")
    return { ...header, value: "SAMEORIGIN" };
  if (header.key.startsWith("Content-Security-Policy")) {
    return {
      ...header,
      value: header.value
        .replace("frame-ancestors 'none'", "frame-ancestors 'self'")
        .replace("frame-src ", "frame-src 'self' "),
    };
  }
  return header;
});

// transformers.js loads onnxruntime-node through createRequire, which file
// tracing can't follow, so the routes that embed (ADR-0045) list its files:
// the JavaScript and only the Linux x64 binary Vercel runs (about 45 MB).
// Measured on a Preview deployment in #562: 128 MB traced in all.
const ONNXRUNTIME_FILES = [
  "./node_modules/onnxruntime-node/package.json",
  "./node_modules/onnxruntime-node/dist/*.js",
  "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/**",
  "./node_modules/onnxruntime-common/**",
];

const nextConfig: NextConfig = {
  // Don't advertise the framework in every response.
  poweredByHeader: false,
  // Next 16.3+ writes AGENTS.md/CLAUDE.md into the repo root on every
  // `next dev`; this repo keeps its own agent notes instead.
  agentRules: false,
  // The RAG embedder (ADR-0045) loads native onnxruntime binaries and model
  // files at run time; bundling would break both, so Node requires them.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node"],
  outputFileTracingIncludes: {
    // The chat answers travel-knowledge questions with retrieval (#551). The
    // key is a glob matched anywhere in the route, so [id] is written as *
    // and chat/proposals gets the files too, unused but within the limit.
    "/api/v1/itinerary/*/chat": ONNXRUNTIME_FILES,
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Later rules override earlier ones for the same header key.
      ...(isDev
        ? [{ source: "/dev/design/rounds/:path*", headers: designBoardHeaders }]
        : []),
    ];
  },
};

export default nextConfig;
