import { existsSync } from "node:fs";
import { glob, readFile } from "node:fs/promises";
import { dirname, sep } from "node:path";

/**
 * One browser-tab title pattern (DXKBCORE-408): every page names itself,
 * most specific first ("Porcine deltacoronavirus HKU15 | Genome"), and the root
 * layout's template (`siteTitleTemplate`) appends " | DXKB". A page's title
 * comes from its own `metadata`/`generateMetadata` or from a layout between it
 * and the root; only the home page uses the root's default, "DXKB". The
 * resolved titles are checked end to end in `e2e/tests/page-titles.spec.ts`.
 */
const metadataExport = /export (const metadata\b|(async )?function generateMetadata\b)/;
const rootLayout = "src/app/layout.tsx";
const usesRootDefault = new Set(["src/app/page.tsx"]);

/**
 * The file exports metadata that sets a title: a `title` key, or a service's
 * `serviceMetadata(slug)`. A metadata export with only a `description` does not
 * count, since the tab would still fall back to "DXKB".
 */
function exportsTitle(source: string): boolean {
  return (
    metadataExport.test(source) &&
    (/\btitle\s*:/.test(source) || /\bserviceMetadata\(/.test(source))
  );
}

async function sourceFiles(pattern: string): Promise<string[]> {
  const found: string[] = [];
  for await (const match of glob(pattern)) found.push(match.split(sep).join("/"));
  return found.toSorted();
}

async function fileExportsTitle(path: string): Promise<boolean> {
  return exportsTitle(await readFile(path, "utf8"));
}

/** The page itself, or a layout above it short of the root, exports a title. */
async function titleSource(page: string): Promise<string | null> {
  if (await fileExportsTitle(page)) return page;
  for (let dir = dirname(page); dir !== "src/app"; dir = dirname(dir)) {
    const layout = `${dir}/layout.tsx`;
    if (layout !== rootLayout && existsSync(layout) && (await fileExportsTitle(layout))) {
      return layout;
    }
  }
  return null;
}

describe("exportsTitle", () => {
  it("accepts a title and a service's serviceMetadata", () => {
    expect(exportsTitle('export const metadata = { title: "Genomes" };')).toBe(true);
    expect(exportsTitle('export const metadata = serviceMetadata("blast");')).toBe(true);
    expect(
      exportsTitle("export async function generateMetadata() {\n  return { title: name };\n}"),
    ).toBe(true);
  });

  it("rejects a metadata export with no title", () => {
    expect(exportsTitle('export const metadata = { description: "About" };')).toBe(false);
    expect(exportsTitle('const title = "x";')).toBe(false);
  });
});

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
      "Export a `title` (via `metadata` or `generateMetadata`) from these pages, or from a layout beside a client page.",
    ).toEqual([]);
  });

  it("keeps the site name in the root template, not in page titles", async () => {
    const root = await readFile(rootLayout, "utf8");
    expect(root).toContain(
      "title: { default: siteTitle, template: siteTitleTemplate }",
    );

    const offenders: string[] = [];
    for (const file of await sourceFiles("src/app/**/{page,layout}.tsx")) {
      if (file === rootLayout) continue;
      const source = await readFile(file, "utf8");
      // A title literal that adds the site itself, uses the old "Name::Kind"
      // form, or names nothing ("" or just "DXKB").
      if (
        /title:\s*[`"'][^`"'\n]*(\| DXKB|DXKB V2|::)/.test(source) ||
        /title:\s*(""|''|``|"DXKB"|'DXKB')/.test(source)
      ) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("passes the template on from any layout with titled pages below it", async () => {
    // Next carries `title.template` only through segments that set one, so a
    // plain-string layout title would drop " | DXKB" from every page below.
    const files = await sourceFiles("src/app/**/{page,layout}.tsx");
    const clearing: string[] = [];
    for (const layout of files.filter((file) => file.endsWith("/layout.tsx"))) {
      if (layout === rootLayout || !(await fileExportsTitle(layout))) continue;
      const dir = dirname(layout);
      const titledBelow: string[] = [];
      for (const file of files) {
        if (file !== layout && file.startsWith(`${dir}/`) && (await fileExportsTitle(file))) {
          titledBelow.push(file);
        }
      }
      const source = await readFile(layout, "utf8");
      if (titledBelow.length > 0 && !source.includes("template: siteTitleTemplate")) {
        clearing.push(layout);
      }
    }
    expect(clearing).toEqual([]);
  });
});
