import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

import { aliasPath, valueImportsMatching } from "@/test-helpers/static-imports";

const repoRoot = resolve(__dirname, "..", "..", "..", "..");

// The package and any subpath of it (`react-msaview/dist/…`), not a package
// that merely starts with the name.
const msaviewTarget = /^react-msaview(?:\/|$)/;
// The panel carries react-msaview, MUI, emotion and mobx: any specifier whose
// last segment is msa-panel, relative or `@/`, with or without an extension.
const msaPanelTarget = /(?:^|\/)msa-panel(?:\.(?:tsx|ts|js))?$/;

const jbrowseImportPattern =
  /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)["']@jbrowse\//;

// `import("…")` and `require("…")` calls, which the static parse does not list.
const callImportPattern = /\b(?:import|require)\s*\(\s*["']([^"']+)["']\s*\)/g;

/**
 * The value imports (static, re-exports, `import()` and `require()`) in
 * `source` that reach `target`. Type-only imports are skipped: TypeScript drops
 * them, so they load nothing.
 */
function valueImportsOf(
  source: string,
  fromDir: string,
  target: RegExp,
): string[] {
  const calls = [...source.matchAll(callImportPattern)]
    .map((match) => match[1])
    .filter((specifier) => target.test(aliasPath(specifier, fromDir)));
  return [...valueImportsMatching(source, fromDir, target), ...calls];
}

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "__tests__") yield* sourceFiles(full);
    } else if (/\.(?:[cm]?[jt]sx?)$/.test(entry.name)) {
      yield full;
    }
  }
}

function filesMatching(dir: string, matches: (file: string) => boolean) {
  return [...sourceFiles(join(repoRoot, dir))]
    .filter(matches)
    .map((file) => relative(repoRoot, file).split(sep).join("/"))
    .sort();
}

/**
 * Whether a file value-imports `target`. A file that never writes `needle`
 * (a substring every matching specifier contains) cannot import it, so only
 * the few that do are parsed: parsing all of `src` took over 5 s in CI under
 * coverage and timed the test out.
 */
function importsValuesOf(target: RegExp, needle: string) {
  return (file: string) => {
    const source = readFileSync(file, "utf8");
    return (
      source.includes(needle) &&
      valueImportsOf(source, dirname(file), target).length > 0
    );
  };
}

// A scan of the whole tree reads every source file; give a slow runner room.
const scanTimeoutMs = 30_000;

const msaDir = join(repoRoot, "src/components/msa");

describe("MSA viewer containment", () => {
  it(
    "imports react-msaview values only in the panel",
    () => {
      expect(
        filesMatching("src", importsValuesOf(msaviewTarget, "react-msaview")),
      ).toEqual(["src/components/msa/msa-panel.tsx"]);
    },
    scanTimeoutMs,
  );

  it(
    "loads the panel only through the lazy wrapper",
    () => {
      expect(
        filesMatching("src", importsValuesOf(msaPanelTarget, "msa-panel")),
      ).toEqual(["src/components/msa/lazy-msa-panel.tsx"]);
    },
    scanTimeoutMs,
  );

  it("does not import JBrowse", () => {
    expect(
      filesMatching("src/components/msa", (file) =>
        jbrowseImportPattern.test(readFileSync(file, "utf8")),
      ),
    ).toEqual([]);
  });

  describe("the detector", () => {
    it.each([
      'import MsaPanel from "../msa/msa-panel";',
      'import MsaPanel from "@/components/msa/msa-panel.tsx";',
      "import MsaPanel from './msa-panel.js'",
      'export { default } from "./msa-panel";',
      'const Panel = dynamic(() => import("./msa-panel"));',
      'const panel = require("@/components/msa/msa-panel")',
    ])("flags a value import of the panel: %s", (source) => {
      expect(valueImportsOf(source, msaDir, msaPanelTarget)).toHaveLength(1);
    });

    it.each([
      'import type { MsaPanelProps } from "./msa-panel";',
      'import { type MsaPanelProps } from "./msa-panel"',
      'export type { MsaPanelProps } from "./msa-panel";',
      'import { x } from "./msa-panel-utils";',
      'import { y } from "./msa-panels";',
    ])("lets this through: %s", (source) => {
      expect(valueImportsOf(source, msaDir, msaPanelTarget)).toEqual([]);
    });

    it("finds a value import after a type import in a file without semicolons", () => {
      const source = [
        'import type { MsaViewModel } from "react-msaview"',
        'import { MSAViewer } from "react-msaview"',
        "",
        "export const viewer: MsaViewModel | undefined = undefined",
        "export { MSAViewer }",
      ].join("\n");

      expect(valueImportsOf(source, msaDir, msaviewTarget)).toEqual([
        "react-msaview",
      ]);
    });

    it.each([
      'import { MSAViewer } from "react-msaview/dist/index.js";',
      'const lib = await import("react-msaview/dist/model");',
    ])("flags a value import of a react-msaview subpath: %s", (source) => {
      expect(valueImportsOf(source, msaDir, msaviewTarget)).toHaveLength(1);
    });

    it("lets a package that only starts with the name through", () => {
      expect(
        valueImportsOf('import x from "react-msaview-extra";', msaDir, msaviewTarget),
      ).toEqual([]);
    });

    it("skips type-only react-msaview imports, also across lines", () => {
      const source = [
        "import type {",
        "  Cell,",
        "  MsaSelection,",
        '} from "react-msaview"',
        'import { useState } from "react"',
      ].join("\n");

      expect(valueImportsOf(source, msaDir, msaviewTarget)).toEqual([]);
    });
  });
});
