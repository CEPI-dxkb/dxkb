import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { guideUrls, resolveGuideUrl } from "../guide-urls";

describe("guideUrls", () => {
  it("are https BV-BRC quick-reference pages", () => {
    for (const [name, value] of Object.entries(guideUrls)) {
      const url = new URL(value);
      expect(url.protocol, name).toBe("https:");
      expect(url.hostname, name).toBe("www.bv-brc.org");
      expect(url.pathname, name).toMatch(
        /^\/docs\/quick_references\/.+\.html$/,
      );
    }
  });

  it("has no two keys on the same URL", () => {
    const values = Object.values(guideUrls);
    expect(new Set(values).size).toBe(values.length);
  });

  it("is the only place outside the services pages that spells a quick-reference URL", () => {
    // Later tasks of DXKBCORE-399 shrink this list as each literal moves into guideUrls; it ends empty.
    const knownOffenders = [
      "components/blast/blast-hits-rail.tsx",
      "components/circular-viewer/circular-viewer-panel.tsx",
      "components/organisms/taxon-views/interactions.tsx",
      "components/organisms/taxon-views/sequences.tsx",
      "components/organisms/taxon-views/sfvt.tsx",
      "components/taxonomy/taxonomy-tree-panel.tsx",
      "lib/epitope-view/profile.ts",
      "lib/experiment-view/profile.ts",
      "lib/feature-view/profile.ts",
      "lib/genome-amr-view/profile.ts",
      "lib/genome-view/profile.ts",
      "lib/protein-feature-view/profile.ts",
      "lib/protein-structure-view/profile.ts",
      "lib/serology-view/profile.ts",
      "lib/strain-view/profile.ts",
      "lib/surveillance-view/profile.ts",
      "lib/taxonomy-view/profile.ts",
      "lib/views/child-resources.ts",
    ];
    const root = join(process.cwd(), "src");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) {
          if (entry === "__tests__" || entry === "node_modules") continue;
          walk(path);
        } else if (/\.tsx?$/.test(entry)) {
          const rel = relative(root, path).split(sep).join("/");
          if (rel.startsWith("app/services")) continue;
          if (rel === "lib/guides/guide-urls.ts") continue;
          if (
            /bv-brc\.org\/docs\/quick_references/.test(
              readFileSync(path, "utf8"),
            )
          ) {
            offenders.push(rel);
          }
        }
      }
    };
    walk(root);
    expect(offenders.sort()).toEqual(knownOffenders);
  });
});

describe("resolveGuideUrl", () => {
  const tabs = [
    { key: "overview" },
    { key: "genomes", guideUrl: "https://example.test/genomes" },
  ];

  it("prefers the active tab's guide", () => {
    expect(resolveGuideUrl(tabs, "genomes", "https://example.test/page")).toBe(
      "https://example.test/genomes",
    );
  });

  it("falls back to the page guide when the active tab has none", () => {
    expect(resolveGuideUrl(tabs, "overview", "https://example.test/page")).toBe(
      "https://example.test/page",
    );
  });

  it("falls back to the page guide for an unknown tab key", () => {
    expect(resolveGuideUrl(tabs, "nope", "https://example.test/page")).toBe(
      "https://example.test/page",
    );
  });

  it("is undefined when nothing supplies a guide", () => {
    expect(resolveGuideUrl(tabs, "overview")).toBeUndefined();
  });
});
