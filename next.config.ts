import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import type { NextConfig } from "next";
import pkg from "./package.json" with { type: "json" };

// Pin the Turbopack root: stray lockfiles in parent directories otherwise
// make Next infer an ancestor, breaking cache invalidation (nested API routes
// silently 404).
const projectRoot = dirname(fileURLToPath(import.meta.url));

// Behind a proxy that forwards the backend host, Next's Server Action CSRF check
// rejects every action (the real fix is `X-Forwarded-Host`), so the
// `APP_BASE_URL` host is also accepted. It is baked in at build time, so
// `APP_BASE_URL` must be set where `next build` runs.
function appBaseHost(): string[] {
  const configured = process.env.APP_BASE_URL;
  if (!configured) return [];
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    // `getAppBaseUrl` reports a malformed value where it is used.
    return [];
  }
  // Only an http(s) value counts: `allowedOrigins` compares hosts alone, so
  // `ftp://other.example` would admit `other.example`.
  return url.protocol === "http:" || url.protocol === "https:" ? [url.host] : [];
}

const staticAssetCacheHeaders = [
  {
    key: "Cache-Control",
    value: "public, max-age=86400, stale-while-revalidate=604800",
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  reactCompiler: true,
  experimental: {
    serverActions: {
      allowedOrigins: appBaseHost(),
    },
    optimizePackageImports: [
      "@base-ui/react",
      "@dnd-kit/core",
      "@dnd-kit/sortable",
      "@visx/geo",
      "@visx/group",
      "@visx/responsive",
      "@visx/scale",
      "@visx/shape",
      "@visx/tooltip",
      "@visx/zoom",
      "react-day-picker",
    ],
  },
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
  },

  rewrites() {
    return [
      {
        source: "/nextstrain-viewer/:path*",
        destination: "/nextstrain-viewer.html",
      },
    ];
  },

  // A 3xx whose `Location` has no fragment keeps the request's (RFC 9110
  // 10.2.2), so a legacy `/searches/InfluenzaSearch` bookmark (`#fluSearch=...`)
  // reaches the new page. One entry covers other cases and a trailing slash,
  // since Next matches sources case-insensitively and drops the slash itself
  // (`next-config-redirects.test.ts`).
  redirects() {
    return [
      {
        source: "/searches/InfluenzaSearch",
        destination: "/advanced-search/influenza",
        permanent: true,
      },
    ];
  },

  headers() {
    return [
      {
        source: "/nextstrain-viewer/:path*",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
      {
        source: "/dist/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/maps/:path*",
        headers: staticAssetCacheHeaders,
      },
      {
        source: "/logos/:path*",
        headers: staticAssetCacheHeaders,
      },
      {
        source: "/images/:path*",
        headers: staticAssetCacheHeaders,
      },
      {
        source: "/icons/:path*",
        headers: staticAssetCacheHeaders,
      },
    ];
  },

  // One host per remote image source the app renders (CEPI news in
  // `src/lib/cepi-news.ts`, the /news fallbacks); an unlisted host is a 400 in
  // production and `NewsCardImage` shows the CEPI logo. Never `hostname: "*"`:
  // it turns the optimiser into a public image proxy.
  images: {
    formats: ["image/avif", "image/webp"],
    qualities: [25, 50, 75, 80, 90, 100],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "static.cepi.net",
        pathname: "/images/**",
      },
      { protocol: "https", hostname: "www.cdc.gov" },
      { protocol: "https", hostname: "www.sciencealert.com" },
    ],
  },

  turbopack: {
    root: projectRoot,
    rules: {
      "*.svg": {
        loaders: ["@svgr/webpack"],
        as: "*.js",
      },
    },
  },
};

export default nextConfig;
