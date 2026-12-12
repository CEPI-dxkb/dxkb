import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";

// Guards the token list the bridge in `scripts/build-auspice.mjs` copies into
// the iframe against what `public/auspice-dark.css` consumes. Reads both as
// source text because importing the build script would run a webpack build.

const root = resolve(__dirname, "..");
const buildScript = readFileSync(resolve(root, "scripts/build-auspice.mjs"), "utf8");
const sheet = readFileSync(resolve(root, "public/auspice-dark.css"), "utf8");

// Defined inside the stylesheet's own :root, so they are not bridged.
const locallyDefined = new Set(["canvas", "brand", "dim", "edge"]);

function bridgedTokens(): string[] {
  const match = /const bridgedTokens = \[([\s\S]*?)\]/.exec(buildScript);
  if (!match) throw new Error("bridgedTokens array not found in build-auspice.mjs");
  return [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

describe("Auspice theme bridge", () => {
  it("rebuilds when the generated favicon is missing", () => {
    const outputCheck = /const outputExists =([\s\S]*?);\nif \(/.exec(buildScript);
    if (!outputCheck) throw new Error("outputExists check not found in build-auspice.mjs");
    expect(outputCheck[1]).toContain('"auspice-favicon.png"');
  });

  // Runs the build script's own shell-injection statement against a sample
  // index.html, so the test sees what lands in the shell, not how it is spelled.
  function injectIntoShell(html: string): string {
    const statement = /const shell = ([\s\S]*?);\s+if \(!shell\.includes/.exec(buildScript);
    if (!statement) throw new Error("shell injection not found in build-auspice.mjs");
    return runInNewContext(statement[1], {
      readFileSync: () => html,
      resolve: () => "",
      scratch: "",
      darkCssHref: "/dist/auspice-dark.abc123.css",
      themeBridge: "BRIDGE();",
    }) as string;
  }

  it("injects the stylesheet and an inline bridge into the built shell", () => {
    const shell = injectIntoShell("<html><head><title>t</title></head><body></body></html>");
    const head = shell.slice(0, shell.indexOf("<body>"));
    expect(head).toContain('<link rel="stylesheet" href="/dist/auspice-dark.abc123.css">');
    expect(head).toContain("<script>BRIDGE();</script>");
  });

  it("leaves the stylesheet out of a shell without </head>, which the build then rejects", () => {
    const shell = injectIntoShell("<html><body></body></html>");
    expect(shell).not.toContain("/dist/auspice-dark.abc123.css");
    // The guard that turns that into a failed build.
    expect(buildScript).toMatch(/if \(!shell\.includes\(darkCssHref\)\) \{\s*throw new Error/);
  });

  it("hashes public/auspice-dark.css in buildInputs so stylesheet edits trigger a rebuild", () => {
    const inputsBlock = /const buildInputs = \[([\s\S]*?)\]/.exec(buildScript);
    if (!inputsBlock) throw new Error("buildInputs array not found in build-auspice.mjs");
    expect(inputsBlock[1]).toContain('"public/auspice-dark.css"');
  });

  describe("copying the built dist", () => {
    // Runs the build script's own cpSync filter over sample file names.
    function copyFilter(hasWoff2: boolean): (src: string) => boolean {
      const filter = /filter\(src\) \{([\s\S]*?)\},\s*\}\);/.exec(buildScript);
      if (!filter) throw new Error("cpSync filter not found in build-auspice.mjs");
      return runInNewContext(`(function (src) {${filter[1]}})`, {
        basename: (path: string) => path.split("/").pop(),
        hasWoff2,
      }) as (src: string) => boolean;
    }

    it("skips legacy .woff copies when .woff2 pairs are present", () => {
      const keep = copyFilter(true);
      expect(keep("/dist/font.woff")).toBe(false);
      expect(keep("/dist/font.woff2")).toBe(true);
      expect(keep("/dist/font.LICENSE.txt")).toBe(true);
      expect(keep("/dist/main.js")).toBe(true);
    });

    it("keeps .woff copies when no .woff2 exists", () => {
      expect(copyFilter(false)("/dist/font.woff")).toBe(true);
    });

    it("never copies the generated index.html", () => {
      expect(copyFilter(true)("/dist/index.html")).toBe(false);
    });
  });

  it("points the shell's favicon links at the copied favicon, quoted or not", () => {
    // The built index.html is minified, so links read `href=/favicon.png`
    // with no quotes.
    const match = /\.replaceAll\(\/(.+?)\/g, '(href="\/auspice-favicon\.png")'\)/.exec(buildScript);
    if (!match) throw new Error("favicon replaceAll not found in build-auspice.mjs");
    const rewrite = (html: string) => html.replaceAll(new RegExp(match[1], "g"), match[2]);
    expect(rewrite('<link rel=icon href=/favicon.png type=image/png>')).toBe(
      '<link rel=icon href="/auspice-favicon.png" type=image/png>',
    );
    expect(rewrite('<link rel="icon" href="/favicon.png">')).toBe(
      '<link rel="icon" href="/auspice-favicon.png">',
    );
  });

  it("degrades to a no-op when Auspice is opened outside DXKB", () => {
    expect(buildScript).toContain("if(host===window)return");
    expect(buildScript).toMatch(/catch\(e\)\{\}/);
  });

  it("re-syncs when the host theme changes", () => {
    expect(buildScript).toContain("MutationObserver");
    expect(buildScript).toContain('attributeFilter:["data-theme","class","style"]');
  });

  it.each([
    {
      name: "the stylesheet",
      consumedTokens: () =>
        [...sheet.matchAll(/var\(--dxkb-([\w-]+)/g)].map((m) => m[1]),
    },
    {
      name: "auspice/config.json",
      consumedTokens: () => {
        const config = readFileSync(resolve(root, "auspice/config.json"), "utf8");
        return [...config.matchAll(/var\(--dxkb-([\w-]+)/g)].map((m) => m[1]);
      },
    },
  ])("bridges every token $name consumes", ({ consumedTokens }) => {
    const bridged = new Set(
      bridgedTokens().map((name) => (name === "font-sans" ? "font" : name)),
    );
    const consumed = new Set(consumedTokens());
    const missing = [...consumed].filter(
      (name) => !bridged.has(name) && !locallyDefined.has(name),
    );
    expect(missing).toEqual([]);
  });

  it("defines every token it exempts from the bridge", () => {
    // `locallyDefined` is an allowlist, so a token with no value in :root
    // would resolve to `initial`.
    const rootBlock = /:root\s*\{([\s\S]*?)\n\}/.exec(sheet);
    if (!rootBlock) throw new Error(":root block not found in auspice-dark.css");
    const defined = new Set(
      [...rootBlock[1].matchAll(/--dxkb-([\w-]+)\s*:/g)].map((m) => m[1]),
    );
    const undefinedTokens = [...locallyDefined].filter((name) => !defined.has(name));
    expect(undefinedTokens).toEqual([]);
  });

  it("keeps a stock-Auspice fallback on every bridged var() in the stylesheet", () => {
    // Without a fallback the standalone viewer renders `initial` values.
    const noFallback = [...sheet.matchAll(/var\(--dxkb-([\w-]+)\s*\)/g)]
      .map((m) => m[1])
      .filter((name) => !locallyDefined.has(name));
    expect(noFallback).toEqual([]);
  });

  it("keeps the sidebar chevron anchored to the nav bar's content edge", () => {
    // The chevron is `position: fixed`, so without the transform `right: 0`
    // resolves against the viewport instead of the nav bar.
    expect(sheet).toMatch(/\[class\*="NavBarContainer"\]\s*\{[^}]*transform:\s*translateZ\(0\)/);
    const chevron = /\[class\*="NavBarContainer"\] > div\[style\*="position: fixed"\]\s*\{([^}]*)\}/
      .exec(sheet);
    if (!chevron) throw new Error("chevron rule not found in auspice-dark.css");
    // The inline `left: sidebarWidth - 12` measures from the sidebar's outer
    // edge, so both `left` and `right` must be set.
    expect(chevron[1]).toMatch(/left:\s*auto\s*!important/);
    expect(chevron[1]).toMatch(/right:\s*0\s*!important/);
  });

  it("mirrors color-scheme into the iframe", () => {
    // color-scheme does not cross a frame boundary, so the UA would paint
    // light scrollbars over dark chrome.
    expect(sheet).toMatch(
      /html\[data-theme\$="-dark"\]\s*\{[^}]*color-scheme:\s*dark/,
    );
  });

  it("leaves the categorical colour scales alone", () => {
    // Only the translucent white legend backing plates are retargeted,
    // matched on their rgba( prefix.
    expect(sheet).not.toMatch(/\.tip\s*\{/);
    expect(sheet).not.toMatch(/\.branch\s*\{/);
    expect(sheet).toContain('rect[fill^="rgba(255"]');
  });
});
