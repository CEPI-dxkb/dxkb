import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import type { OxlintConfig } from "oxlint";

import oxlintConfig from "../../oxlint.config.mjs";

const repoRoot = resolve(__dirname, "..", "..");

const optOutFiles = [
  "src/components/shared/data-table.tsx",
  // Extracted from data-table.tsx's opted-out useDataTableContent; each child keys off `table` identity.
  "src/components/shared/data-table-header.tsx",
  "src/components/shared/data-table-controls.tsx",
  "src/components/shared/data-table-footer.tsx",
  // Reads TanStack Virtual's Virtualizer during render for FileTable, which stays compiled.
  "src/components/shared/file-table-window.tsx",
  "src/components/workspace/file-viewer/viewers/csv-viewer.tsx",
  "src/components/organisms/reference-genomes/reference-genomes-client.tsx",
  "src/components/taxonomy/taxonomy-tree.tsx",
  "src/components/interactions/graph-node-list.tsx",
] as const;

// Opt-outs inside a file whose other functions opt out too, which the file-level check would miss; the unit suite does not run the compiler.
const optOutComponents = [
  // Reads selection state off the header context's table, created once; compiled, the header checkbox froze.
  { path: "src/components/shared/data-table.tsx", name: "SelectionHeader" },
] as const;

function readRepoFile(relPath: string): string {
  return readFileSync(join(repoRoot, relPath), "utf8");
}

function* walkFiles(dir: string, extensions: readonly string[]): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next" || entry.name.startsWith("__"))
        continue;
      yield* walkFiles(full, extensions);
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      yield full;
    }
  }
}

describe("React Compiler configuration", () => {
  it("next.config.ts has reactCompiler: true", () => {
    const config = readRepoFile("next.config.ts");
    expect(config).toMatch(/reactCompiler:\s*true/);
  });

  it("package.json declares babel-plugin-react-compiler ^1.x in devDependencies", () => {
    const pkg = JSON.parse(readRepoFile("package.json")) as {
      devDependencies?: Record<string, string>;
      dependencies?: Record<string, string>;
    };
    expect(pkg.devDependencies?.["babel-plugin-react-compiler"]).toMatch(/^\^?1\./);
    expect(pkg.dependencies?.["babel-plugin-react-compiler"]).toBeUndefined();
  });

  it.each(optOutFiles)('"%s" still contains the "use no memo" directive', (path) => {
    expect(readRepoFile(path)).toContain('"use no memo"');
  });

  it.each(optOutComponents)("$name in $path still opts out", ({ path, name }) => {
    const source = readRepoFile(path);
    const start = source.indexOf(`function ${name}(`);
    expect(start).toBeGreaterThanOrEqual(0);
    const end = source.indexOf("\nfunction ", start + 1);
    const body = source.slice(start, end === -1 ? undefined : end);
    expect(body).toContain('"use no memo"');
  });

  it("oxlint.config.mts opt-out files list matches the documented opt-out set exactly", () => {
    const config: OxlintConfig = oxlintConfig;
    const silenced = (config.overrides ?? [])
      .filter((override) => override.rules?.["react/incompatible-library"] === "off")
      .map((override) => override.files);
    expect(silenced).toEqual([[...optOutFiles]]);
  });

  it("no src file uses \"use no memo\" without being in the oxlint config opt-out list", () => {
    const offenders: string[] = [];
    for (const file of walkFiles(join(repoRoot, "src"), [".tsx", ".ts"])) {
      if (!readFileSync(file, "utf8").includes('"use no memo"')) continue;
      const relPath = relative(repoRoot, file);
      if (!(optOutFiles as readonly string[]).includes(relPath)) {
        offenders.push(relPath);
      }
    }
    expect(offenders).toEqual([]);
  });
});
