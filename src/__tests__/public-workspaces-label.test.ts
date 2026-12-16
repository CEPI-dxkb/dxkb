import { glob, readFile } from "node:fs/promises";
import { sep } from "node:path";

import { publicWorkspacesLabel } from "@/lib/services/workspace/path-utils";

/**
 * The label is spelled once, as `publicWorkspacesLabel` in `path-utils.ts`, so renaming the place is one edit.
 * The scan walks `src` and skips the definition, `__tests__` (they read the screen, so keep the literal) and any `prototype` folder (a leftover untracked copy is not app copy).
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
