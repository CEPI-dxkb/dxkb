import { glob, readFile } from "node:fs/promises";
import { sep } from "node:path";

import { publicWorkspacesLabel } from "@/lib/services/workspace/path-utils";

/**
 * "Public Workspaces" is spelled once, as `publicWorkspacesLabel` in `path-utils.ts`: every crumb,
 * page title, menu entry and message builds from it, so renaming the place is one edit.
 *
 * The scan walks `src` only, so `/.misc` (where the retired design prototype now lives) and the e2e
 * specs are never read. Inside `src` it skips:
 * - the definition itself;
 * - tests (`__tests__`), which read the screen and so keep the literal;
 * - a `prototype` folder: the unified-table prototype lived untracked in
 *   `src/app/(views)/prototype/` before it moved to `/.misc`, and a copy left on a dev machine is
 *   not app copy.
 *
 * `src/lib/e2e-fixtures` is scanned: no fixture carries the name, and since it is the app's label
 * for the place rather than a value the backend sends, a fixture should not need it.
 */
const definedIn = "src/lib/services/workspace/path-utils.ts";

function skipped(path: string): boolean {
  return (
    path === definedIn ||
    path.includes("/__tests__/") ||
    path.includes("/prototype/")
  );
}

/** The `src` files that contain `text`, as repo-relative paths with `/`. */
async function sourceFilesSpelling(text: string): Promise<string[]> {
  const found: string[] = [];
  for await (const match of glob("src/**/*.{ts,tsx}")) {
    const path = match.split(sep).join("/");
    if ((await readFile(path, "utf8")).includes(text)) found.push(path);
  }
  return found.toSorted();
}

describe("publicWorkspacesLabel's one spelling", () => {
  it("skips the definition, tests and a prototype folder, and nothing else", () => {
    expect(skipped(definedIn)).toBe(true);
    expect(
      skipped("src/components/workspace/__tests__/workspace-crumbs.test.ts"),
    ).toBe(true);
    expect(skipped("src/app/(views)/prototype/unified-table/page.tsx")).toBe(
      true,
    );
    expect(skipped("src/lib/e2e-fixtures/workspace.ts")).toBe(false);
    expect(skipped("src/app/workspace/public/page.tsx")).toBe(false);
  });

  it("is spelled nowhere else in the app's source", async () => {
    const spelled = await sourceFilesSpelling(publicWorkspacesLabel);

    // The walk reaches the source: it finds the definition.
    expect(spelled).toContain(definedIn);
    expect(spelled.filter((path) => !skipped(path))).toEqual([]);
  });
});
