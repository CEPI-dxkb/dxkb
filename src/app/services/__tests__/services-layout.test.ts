import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const layout = readFileSync(resolve(__dirname, "../layout.tsx"), "utf8");

/** A whole-line directive; a "use client" mentioned in a comment does not count. */
function hasClientDirective(source: string): boolean {
  return /^\s*(?:"use client"|'use client');?\s*$/m.test(source);
}

describe("services/layout.tsx", () => {
  it("is a Server Component, so the layout and the footer stay out of every service route's client chunks", () => {
    // The debugging provider and panel are client modules of their own, and
    // the layout calls no hook, so nothing here needs the directive.
    expect(hasClientDirective(layout)).toBe(false);
  });

  it("recognizes a directive on its own line and not one in a comment", () => {
    expect(hasClientDirective('"use client";\n\nexport const a = 1;')).toBe(
      true,
    );
    expect(hasClientDirective("// a \"use client\" layout\nexport const a = 1;")).toBe(
      false,
    );
  });
});
