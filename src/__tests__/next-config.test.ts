import type { RemotePattern } from "next/dist/shared/lib/image-config";
import { matchRemotePattern } from "next/dist/shared/lib/match-remote-pattern";
import nextConfig from "../../next.config";

const patterns = (nextConfig.images?.remotePatterns ?? []) as RemotePattern[];

// Next's own matcher, the one `/_next/image` uses, so a pattern that reads
// right but does not match is caught here.
function accepts(href: string): boolean {
  const url = new URL(href);
  return patterns.some((pattern) => matchRemotePattern(pattern, url));
}

describe("next.config images.remotePatterns", () => {
  it("names each host instead of using a wildcard", () => {
    expect(patterns.length).toBeGreaterThan(0);
    for (const pattern of patterns) {
      expect(pattern.hostname).not.toMatch(/^\*+$/);
    }
  });

  it.each([
    "https://static.cepi.net/images/800x600/2026-07/photo.jpg",
    "https://www.cdc.gov/measles/media/images/Measles-World-Map-Travel.jpg",
    "https://www.sciencealert.com/images/2025/03/MMolossus.jpg",
  ])("accepts %s", (href) => {
    expect(accepts(href)).toBe(true);
  });

  it.each([
    "https://evil.example/x.png",
    "https://a.b.example/x.png",
    "http://static.cepi.net/images/800x600/photo.jpg",
    "https://static.cepi.net/other/photo.jpg",
    "https://images.unsplash.com/photo-1532187863486-abf9dbad1b69",
  ])("rejects %s", (href) => {
    expect(accepts(href)).toBe(false);
  });
});

describe("next.config asset and bundle optimization", () => {
  it("enables AVIF and WebP output formats for next/image", () => {
    expect(nextConfig.images?.formats).toEqual(["image/avif", "image/webp"]);
  });

  it("configures optimizePackageImports for barrel-heavy UI and chart packages", () => {
    expect(nextConfig.experimental?.optimizePackageImports).toEqual(
      expect.arrayContaining([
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
      ]),
    );
  });

  it("sets Cache-Control headers for static public asset directories", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    for (const source of [
      "/maps/:path*",
      "/logos/:path*",
      "/images/:path*",
      "/icons/:path*",
    ]) {
      const rule = rules.find((entry) => entry.source === source);
      expect(rule?.headers).toContainEqual({
        key: "Cache-Control",
        value: "public, max-age=86400, stale-while-revalidate=604800",
      });
    }
  });
});
