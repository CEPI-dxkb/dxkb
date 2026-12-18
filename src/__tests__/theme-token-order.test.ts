import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { themeList } from "@/styles/themes";
import { readThemeBlocks } from "@/test-helpers/theme-css";

const repoRoot = resolve(__dirname, "..", "..");

// Every theme CSS file on disk, so a seventh theme in a new file is read too.
const themeFiles = [
  "src/app/globals.css",
  ...readdirSync(join(repoRoot, "src/styles/themes"))
    .filter((name) => name.endsWith(".css"))
    .toSorted()
    .map((name) => `src/styles/themes/${name}`),
];

// The themes the app offers, not a hand-kept copy of them.
const expectedThemes = themeList;

const primaryHoverBlocks = themeFiles
  .flatMap(readThemeBlocks)
  .filter((block) => block.names.includes("--primary-hover"));

describe("theme tokens: --primary-hover", () => {
  it("is declared once in each theme block", () => {
    const themes = primaryHoverBlocks.map((block) =>
      expectedThemes.find((theme) =>
        new RegExp(`data-theme=["']${theme}["']`).test(block.selector),
      ),
    );

    expect(themes.toSorted()).toEqual(expectedThemes.toSorted());
  });

  it.each(primaryHoverBlocks.map((block) => [block.selector, block] as const))(
    "is the last custom property in %s",
    (_selector, block) => {
      const customProperties = block.names.filter((name) =>
        name.startsWith("--"),
      );

      // Tailwind lowers color-mix() to an sRGB fallback plus @supports, and lightningcss then drops lab() values after it, so --primary-hover must come last.
      expect(
        customProperties.at(-1),
        `${block.file}: --primary-hover must stay the last custom property in ${block.selector}. A token declared after it loses its lab() value in the built CSS (Tailwind's color-mix() fallback lowering splits the block there). Move the other declaration above it.`,
      ).toBe("--primary-hover");
    },
  );
});
