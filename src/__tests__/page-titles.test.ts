import { existsSync } from "node:fs";
import { glob, readFile } from "node:fs/promises";
import { dirname, sep } from "node:path";

/**
 * One browser-tab title pattern (DXKBCORE-408): every page names itself,
 * most specific first ("Porcine deltacoronavirus HKU15 | Genome"), and the root
 * layout's template appends " | DXKB". A page's title comes from its own
 * `metadata`/`generateMetadata` or from a layout between it and the root; only
 * the home page uses the root's default, "DXKB".
 */
const titleExport = /export (const metadata\b|(async )?function generateMetadata\b)/;
const rootLayout = "src/app/layout.tsx";
const usesRootDefault = new Set(["src/app/page.tsx"]);

async function sourceFiles(pattern: string): Promise<string[]> {
  const found: string[] = [];
  for await (const match of glob(pattern)) found.push(match.split(sep).join("/"));
  return found.toSorted();
}

async function hasTitleExport(path: string): Promise<boolean> {
  return titleExport.test(await readFile(path, "utf8"));
}

/** The page itself, or a layout above it short of the root, exports a title. */
async function titleSource(page: string): Promise<string | null> {
  if (await hasTitleExport(page)) return page;
  for (let dir = dirname(page); dir !== "src/app"; dir = dirname(dir)) {
    const layout = `${dir}/layout.tsx`;
    if (layout !== rootLayout && existsSync(layout) && (await hasTitleExport(layout))) {
      return layout;
    }
  }
  return null;
}

describe("browser-tab titles", () => {
  it("gives every page a specific title", async () => {
    const pages = await sourceFiles("src/app/**/page.tsx");
    expect(pages.length).toBeGreaterThan(70);

    const untitled: string[] = [];
    for (const page of pages) {
      if (usesRootDefault.has(page)) continue;
      if ((await titleSource(page)) === null) untitled.push(page);
    }
    expect(
      untitled,
      "Export `metadata` (or `generateMetadata`) from these pages, or from a layout beside a client page.",
    ).toEqual([]);
  });

  it("keeps the site name in the root template, not in page titles", async () => {
    const root = await readFile(rootLayout, "utf8");
    expect(root).toContain('title: { default: "DXKB", template: "%s | DXKB" }');

    const offenders: string[] = [];
    for (const file of await sourceFiles("src/app/**/{page,layout}.tsx")) {
      if (file === rootLayout) continue;
      const source = await readFile(file, "utf8");
      // A title literal that adds the site itself, or the old "Name::Kind" form.
      if (/title:\s*[`"'][^`"'\n]*(\| DXKB|DXKB V2|::)/.test(source)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });
});
