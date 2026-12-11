import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

// The root error boundary is in every route's first load (the root layout
// references it), so the navbar and footer it draws on a failed page must stay
// behind `dynamic()`: a value import puts their chunks back on every route.
const shellModules = /^@\/components\/(?:footers\/footer|navbars\/navbar)$/;
const appDir = resolve(__dirname, "..");

describe("root error.tsx", () => {
  it("recognizes static navbar or footer imports, relative or aliased, and ignores type imports", () => {
    const source = [
      'import Footer from "@/components/footers/footer";',
      'import Other from "../components/footers/footer";',
      'import Navbar from "@/components/navbars/navbar";',
      'import type { FooterProps } from "@/components/footers/footer";',
    ].join("\n");

    expect(valueImportsMatching(source, appDir, shellModules)).toEqual([
      "@/components/footers/footer",
      "../components/footers/footer",
      "@/components/navbars/navbar",
    ]);
  });

  it("loads the navbar and footer only through next/dynamic", () => {
    const source = readFileSync(resolve(appDir, "error.tsx"), "utf8");

    expect(valueImportsMatching(source, appDir, shellModules)).toEqual([]);
  });
});
