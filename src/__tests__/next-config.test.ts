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
    "https://images.unsplash.com/photo-1532187863486-abf9dbad1b69",
    "https://plus.unsplash.com/premium_photo-1674850274929-5c4468358a9e",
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
  ])("rejects %s", (href) => {
    expect(accepts(href)).toBe(false);
  });
});
