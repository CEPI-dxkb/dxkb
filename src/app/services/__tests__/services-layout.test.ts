import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseSync } from "oxc-parser";

const layout = readFileSync(resolve(__dirname, "../layout.tsx"), "utf8");

/** Reads the directive prologue, so a "use client" in a comment or after code does not count. */
function hasClientDirective(source: string): boolean {
  const { program } = parseSync("layout.tsx", source, { lang: "tsx" });
  for (const statement of program.body) {
    if (statement.type !== "ExpressionStatement" || statement.directive === null) {
      return false;
    }
    if (statement.directive === "use client") return true;
  }
  return false;
}

describe("services/layout.tsx", () => {
  it("is a Server Component, so the layout and the footer stay out of every service route's client chunks", () => {
    // The debugging provider and panel are client modules of their own, and
    // the layout calls no hook, so nothing here needs the directive.
    expect(hasClientDirective(layout)).toBe(false);
  });

  it("reads a directive from the prologue, with a trailing comment, and ignores comments and later code", () => {
    expect(hasClientDirective('"use client";\n\nexport const a = 1;')).toBe(true);
    expect(hasClientDirective("'use client'; // explanation\nexport const a = 1;")).toBe(true);
    expect(hasClientDirective('"use strict";\n"use client";\nexport const a = 1;')).toBe(true);
    expect(hasClientDirective('// a "use client" layout\nexport const a = 1;')).toBe(false);
    expect(hasClientDirective('/*\n"use client";\n*/\nexport const a = 1;')).toBe(false);
    expect(hasClientDirective('export const a = 1;\n"use client";')).toBe(false);
  });
});
