import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

// The root error boundary is in every route's first load (the root layout
// references it), so the footer it draws on a failed page must stay behind
// `dynamic()`: a value import puts the footer's chunk back on every route.
const footerModule = /^@\/components\/footers\/footer$/;
const appDir = resolve(__dirname, "..");

describe("root error.tsx", () => {
  it("recognizes a static footer import, relative or aliased, and ignores a type import", () => {
    const source = [
      'import Footer from "@/components/footers/footer";',
      'import Other from "../components/footers/footer";',
      'import type { FooterProps } from "@/components/footers/footer";',
    ].join("\n");

    expect(valueImportsMatching(source, appDir, footerModule)).toEqual([
      "@/components/footers/footer",
      "../components/footers/footer",
    ]);
  });

  it("loads the footer only through next/dynamic", () => {
    const source = readFileSync(resolve(appDir, "error.tsx"), "utf8");

    expect(valueImportsMatching(source, appDir, footerModule)).toEqual([]);
  });
});
