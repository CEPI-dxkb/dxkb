import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

// Classic `zod` adds its API layer (about 11 KB gz, one chunk) to a route's
// first load. These modules sit on first-load paths (the table layout store is
// read by every DataTable, the auth and settings forms are their routes' own
// code), so they use `@/lib/zod-mini`. Service form schemas under
// `src/lib/forms/**` load with their own routes and may keep `zod`.
const srcDir = resolve(__dirname, "..");
const classicZod = /^zod$/;

const guardedFiles = [
  "lib/table-layout.ts",
  "app/(auth)/forgot-password/forgot-password-view.tsx",
  "app/(auth)/sign-up/use-signup-form.ts",
  "lib/forms/settings/settings-form-utils.ts",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "__tests__" ? [] : sourceFiles(path);
    }
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("first-load validation modules", () => {
  it("recognizes a classic zod value import and lets zod-mini and type imports through", () => {
    const source = [
      'import { z } from "zod";',
      'import * as m from "@/lib/zod-mini";',
      'import type { ZodType } from "zod";',
    ].join("\n");

    expect(valueImportsMatching(source, srcDir, classicZod)).toEqual(["zod"]);
  });

  it("do not import classic zod", () => {
    const files = [
      ...guardedFiles.map((file) => join(srcDir, file)),
      ...sourceFiles(join(srcDir, "components/auth")),
    ];
    const offenders = files.flatMap((file) =>
      valueImportsMatching(readFileSync(file, "utf8"), join(file, ".."), classicZod).map(
        (specifier) => `${file.slice(srcDir.length + 1)}: ${specifier}`,
      ),
    );

    expect(offenders).toEqual([]);
  });
});
