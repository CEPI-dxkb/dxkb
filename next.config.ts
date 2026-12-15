import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import type { NextConfig } from "next";
import pkg from "./package.json" with { type: "json" };

// Pin the Turbopack root: stray lockfiles in parent directories otherwise
// make Next infer an ancestor, breaking cache invalidation (nested API routes
// silently 404).
const projectRoot = dirname(fileURLToPath(import.meta.url));

// Next's Server Action CSRF check compares the browser's `Origin` with the
// forwarded host. Behind a reverse proxy that forwards the backend address
// instead of the public one, the two differ and every Server Action (sign-out
// included) is rejected. The fix for that belongs in the proxy
// (`X-Forwarded-Host: <public host>`); as a safety net, this deployment's own
// public host, from `APP_BASE_URL` (the origin it already declares to the
// BV-BRC services, `getAppBaseUrl`), is always accepted. Next loads `.env`
// before this file, and the list is baked in at build time (the standalone
// server serializes this config), so `APP_BASE_URL` must be set where
// `next build` runs, not only where the server starts. Only an http(s) value
// counts, as in `getAppBaseUrl`: `allowedOrigins` compares hosts alone, so
// `ftp://other.example` would otherwise admit `other.example`.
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

  // Legacy BV-BRC search pages that DXKB ports. `/searches/InfluenzaSearch`
  // (alpha build) keeps its bookmarks in the URL fragment (`#fluSearch=...`);
  // a 3xx whose `Location` has no fragment keeps the request's (RFC 9110
  // 10.2.2; Fetch "HTTP-redirect fetch"), so the bookmark reaches the new page.
  // Next matches a redirect source case-insensitively and strictly, and drops a
  // trailing slash with its own internal redirect ahead of these, so one entry
  // covers `/searches/influenzasearch/` as well (`next-config-redirects.test.ts`).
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

  // The hosts `/_next/image` may fetch, one per image the app renders:
  // CEPI news (`cepiImageBase`, src/lib/cepi-news.ts; /news and the home
  // carousel) and the /news fallback items (src/app/(footer)/news/page.tsx).
  // An unlisted host is answered with a 400 in production, and
  // `NewsCardImage` then shows the CEPI logo; add a host here when one of
  // those lists gains it. Never `hostname: "*"`: it turns
  // the optimiser into a public image proxy and cache.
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
