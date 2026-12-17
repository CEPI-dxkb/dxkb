import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const repoRoot = resolve(__dirname, "..", "..");

export const themeFiles = [
  "src/app/globals.css",
  "src/styles/themes/violet-theme.css",
  "src/styles/themes/bvbrc-theme.css",
] as const;

export interface ThemeBlock {
  file: string;
  selector: string;
  values: Map<string, string>;
  names: string[];
}

/** `names` keeps a repeated declaration, which the `values` map collapses, because the declaration-order guard reads source order. */
export function readThemeBlocks(file: string): ThemeBlock[] {
  const css = readFileSync(join(repoRoot, file), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const blocks: ThemeBlock[] = [];
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const values = new Map<string, string>();
    const names: string[] = [];
    for (const declaration of body.split(";")) {
      const colon = declaration.indexOf(":");
      if (colon === -1) continue;
      const name = declaration.slice(0, colon).trim();
      names.push(name);
      values.set(name, declaration.slice(colon + 1).trim());
    }
    blocks.push({ file, selector: selector.trim(), values, names });
  }
  return blocks;
}
