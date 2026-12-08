import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

// Next replaces a literal `NEXT_PUBLIC_DATA_API` member read with its
// `next build` value in server bundles too, so the Data API base URL would stop
// following the environment the server starts with (the e2e loopback, a host's
// own env). Read it through `getOptionalEnv` / `getRequiredEnv` (a keyed read).
// DXKBCORE-449.
const srcDir = resolve(__dirname, "..");
const literalRead =
  /process\.env(?:\.NEXT_PUBLIC_DATA_API\b|\[\s*["'`]NEXT_PUBLIC_DATA_API["'`]\s*\])/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "__tests__" ? [] : sourceFiles(path);
    }
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
      ? [path]
      : [];
  });
}

describe("Data API base URL env read", () => {
  it("recognizes a literal read and lets a keyed lookup through", () => {
    expect(literalRead.test("process.env.NEXT_PUBLIC_DATA_API")).toBe(true);
    expect(literalRead.test('process.env["NEXT_PUBLIC_DATA_API"]')).toBe(true);
    expect(literalRead.test('getRequiredEnv("NEXT_PUBLIC_DATA_API")')).toBe(
      false,
    );
    expect(literalRead.test('getOptionalEnv("NEXT_PUBLIC_DATA_API")')).toBe(
      false,
    );
  });

  it("is never read as a literal in source", () => {
    const offenders = sourceFiles(srcDir)
      .filter((file) => literalRead.test(readFileSync(file, "utf8")))
      .map((file) => file.slice(srcDir.length + 1));

    expect(offenders).toEqual([]);
  });
});
