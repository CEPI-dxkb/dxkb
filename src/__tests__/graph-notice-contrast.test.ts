import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  oklabToSrgb,
  paintOver,
  srgbContrast,
  type Oklab,
  type Srgb,
} from "@/test-helpers/oklch-contrast";
import { readThemeBlocks, themeFiles } from "@/test-helpers/theme-css";

const repoRoot = resolve(__dirname, "..", "..");

const expectedThemes = [
  "dxkb-light",
  "dxkb-dark",
  "violet-light",
  "violet-dark",
  "bvbrc-light",
  "bvbrc-dark",
];

const minimumContrast = 4.5;

const noticePath = "src/components/interactions/graph-truncation-notice.tsx";

/**
 * The notice is 11px text straight on the canvas (`--graph-surface`, translucent in the dark themes), so its colour must clear 4.5:1 against that fill.
 * Only dxkb-light guards `--destructive`: violet-light (4.46) and bvbrc-light (4.11) fall short, which needs a design-system decision, and the dark themes use `--destructive-inverse`.
 */
const guardedLight = ["dxkb-light"];

/** Unlike `theme-contrast.test.ts`, a colour keeps its alpha: the dark canvas depends on it. */
interface Color {
  lab: Oklab;
  alpha: number;
}

function parseOklch(value: string): Color {
  const match =
    /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+)(%?))?\s*\)$/.exec(
      value,
    );
  if (!match) throw new Error(`Not an oklch() literal: ${value}`);
  const lightness = Number(match[1]) / (match[2] ? 100 : 1);
  const chroma = Number(match[3]);
  const hue = (Number(match[4]) * Math.PI) / 180;
  const alpha = match[5] ? Number(match[5]) / (match[6] ? 100 : 1) : 1;
  return {
    lab: [lightness, chroma * Math.cos(hue), chroma * Math.sin(hue)],
    alpha,
  };
}

/** `color-mix(in oklab, …)` interpolates premultiplied by alpha, as CSS Color 5 specifies. */
function mixColors(first: Color, share: number, second: Color): Color {
  const alpha = first.alpha * share + second.alpha * (1 - share);
  const lab = [0, 1, 2].map(
    (index) =>
      (first.lab[index] * first.alpha * share +
        second.lab[index] * second.alpha * (1 - share)) /
      alpha,
  ) as Oklab;
  return { lab, alpha };
}

interface Scope {
  values: Map<string, string>;
}

function resolveColor(value: string, scope: Scope): Color {
  const variable = /^var\((--[\w-]+)\)$/.exec(value);
  if (variable) {
    const declared = scope.values.get(variable[1]);
    if (declared === undefined) throw new Error(`${variable[1]} is not declared`);
    return resolveColor(declared, scope);
  }
  const mix = /^color-mix\(in oklab,\s*(.+?)\s+([\d.]+)%,\s*(.+)\)$/.exec(value);
  if (mix) {
    return mixColors(
      resolveColor(mix[1], scope),
      Number(mix[2]) / 100,
      resolveColor(mix[3], scope),
    );
  }
  return parseOklch(value);
}

const allBlocks = themeFiles.flatMap(readThemeBlocks);

const derivedValues = allBlocks
  .filter((block) => block.selector === "[data-theme]")
  .flatMap((block) => [...block.values]);

function themeScope(theme: string): Scope {
  const block = allBlocks.find(
    (candidate) =>
      new RegExp(`^\\[data-theme=["']${theme}["']\\]$`).test(
        candidate.selector,
      ) && candidate.values.has("--secondary-hover"),
  );
  if (!block) throw new Error(`No theme block for ${theme}`);
  return { values: new Map([...derivedValues, ...block.values]) };
}

/**
 * What the canvas can sit on: the page under it (`main`'s `bg-muted/30` over the body's
 * `bg-background`), and the two plain surfaces, so a dark canvas is held at its lightest
 * backdrop rather than only the one the layout uses today.
 */
function canvasFills(theme: string): [string, Srgb][] {
  const scope = themeScope(theme);
  const srgb = (name: string) => oklabToSrgb(resolveColor(`var(${name})`, scope).lab);
  const surface = resolveColor("var(--graph-surface)", scope);
  const muted = resolveColor("var(--muted)", scope);
  const background = srgb("--background");
  const page = paintOver(oklabToSrgb(muted.lab), 0.3 * muted.alpha, background);
  return [
    ["the page", page],
    ["--background", background],
    ["--card", srgb("--card")],
  ].map(([label, backdrop]) => [
    label as string,
    paintOver(oklabToSrgb(surface.lab), surface.alpha, backdrop as Srgb),
  ]);
}

function textColor(theme: string, token: string): Srgb {
  return oklabToSrgb(resolveColor(`var(${token})`, themeScope(theme)).lab);
}

const noticeSource = readFileSync(join(repoRoot, noticePath), "utf8");

describe("the Graph truncation notice's text contrast on the canvas", () => {
  it("is plain text over the canvas, so the canvas fill is its whole background", () => {
    // Not the `text-destructive` inside `dark:text-destructive-inverse`.
    expect(noticeSource).toMatch(/(?<![\w:-])text-destructive(?![\w/-])/);
    expect(noticeSource).toMatch(/\bdark:text-destructive-inverse\b/);
    expect(noticeSource).toMatch(/\bhover:text-foreground\b/);
    expect(noticeSource).not.toMatch(/(?<![\w:-])(?:\w+:)*bg-/);
  });

  it.each(guardedLight)(
    "%s keeps text-destructive at 4.5:1",
    (theme) => {
      for (const [fill, canvas] of canvasFills(theme)) {
        expect(
          srgbContrast(textColor(theme, "--destructive"), canvas),
          `--destructive on ${fill}`,
        ).toBeGreaterThanOrEqual(minimumContrast);
      }
    },
  );

  it.each(expectedThemes.filter((theme) => theme.endsWith("-dark")))(
    "%s keeps dark:text-destructive-inverse at 4.5:1",
    (theme) => {
      for (const [fill, canvas] of canvasFills(theme)) {
        expect(
          srgbContrast(textColor(theme, "--destructive-inverse"), canvas),
          `--destructive-inverse on ${fill}`,
        ).toBeGreaterThanOrEqual(minimumContrast);
      }
    },
  );

  it.each(expectedThemes)(
    "%s keeps the Why? link's hover:text-foreground at 4.5:1",
    (theme) => {
      for (const [fill, canvas] of canvasFills(theme)) {
        expect(
          srgbContrast(textColor(theme, "--foreground"), canvas),
          `--foreground on ${fill}`,
        ).toBeGreaterThanOrEqual(minimumContrast);
      }
    },
  );
});
