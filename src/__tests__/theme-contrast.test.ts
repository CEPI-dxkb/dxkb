import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const repoRoot = resolve(__dirname, "..", "..");

const themeFiles = [
  "src/app/globals.css",
  "src/styles/themes/violet-theme.css",
  "src/styles/themes/bvbrc-theme.css",
] as const;

const expectedThemes = [
  "dxkb-light",
  "dxkb-dark",
  "violet-light",
  "violet-dark",
  "bvbrc-light",
  "bvbrc-dark",
];

const minimumContrast = 4.5;

interface ThemeBlock {
  selector: string;
  values: Map<string, string>;
}

function readBlocks(file: string): ThemeBlock[] {
  const css = readFileSync(join(repoRoot, file), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const blocks: ThemeBlock[] = [];
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const values = new Map<string, string>();
    for (const declaration of body.split(";")) {
      const colon = declaration.indexOf(":");
      if (colon === -1) continue;
      values.set(
        declaration.slice(0, colon).trim(),
        declaration.slice(colon + 1).trim(),
      );
    }
    blocks.push({ selector: selector.trim(), values });
  }
  return blocks;
}

type Oklab = [number, number, number];

function oklchToOklab(value: string): Oklab {
  const match = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/.exec(value);
  if (!match) throw new Error(`Not an oklch() literal: ${value}`);
  const lightness = Number(match[1]) / (match[2] ? 100 : 1);
  const chroma = Number(match[3]);
  const hue = (Number(match[4]) * Math.PI) / 180;
  return [lightness, chroma * Math.cos(hue), chroma * Math.sin(hue)];
}

function oklabToSrgb([lightness, a, b]: Oklab): [number, number, number] {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const [red, green, blue] = linear.map((channel) => {
    const clipped = Math.min(1, Math.max(0, channel));
    return clipped <= 0.0031308
      ? 12.92 * clipped
      : 1.055 * clipped ** (1 / 2.4) - 0.055;
  });
  return [red, green, blue];
}

/** A `var()` resolves where it is declared, as in CSS. */
interface Scope {
  values: Map<string, string>;
  parent?: Scope;
}

function resolveColor(value: string, scope: Scope): Oklab {
  const variable = /^var\((--[\w-]+)\)$/.exec(value);
  if (variable) return resolveVariable(variable[1], scope);
  const mix = /^color-mix\(in oklab,\s*(.+?)\s+([\d.]+)%,\s*(.+)\)$/.exec(value);
  if (mix) {
    const share = Number(mix[2]) / 100;
    const first = resolveColor(mix[1], scope);
    const second = resolveColor(mix[3], scope);
    return [0, 1, 2].map(
      (index) => first[index] * share + second[index] * (1 - share),
    ) as Oklab;
  }
  return oklchToOklab(value);
}

function resolveVariable(name: string, scope: Scope): Oklab {
  const value = scope.values.get(name);
  if (value !== undefined) return resolveColor(value, scope);
  if (scope.parent) return resolveVariable(name, scope.parent);
  throw new Error(`${name} is not declared`);
}

function relativeLuminance([red, green, blue]: [number, number, number]) {
  const linear = (channel: number) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

type Srgb = [number, number, number];

function paintOver(top: Srgb, share: number, bottom: Srgb): Srgb {
  return top.map(
    (channel, index) => channel * share + bottom[index] * (1 - share),
  ) as Srgb;
}

function srgbContrast(first: Srgb, second: Srgb): number {
  const [lighter, darker] = [first, second]
    .map(relativeLuminance)
    .sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

function contrast(scope: Scope, foreground: string, background: string): number {
  const srgb = (name: string) => oklabToSrgb(resolveVariable(name, scope));
  return srgbContrast(srgb(foreground), srgb(background));
}

const allBlocks = themeFiles.flatMap(readBlocks);

const themeBlocks = allBlocks.filter((block) =>
  block.values.has("--secondary-hover"),
);

const derivedValues = allBlocks
  .filter((block) => block.selector === "[data-theme]")
  .flatMap((block) => [...block.values]);

function themeOf(block: ThemeBlock): string | undefined {
  return expectedThemes.find((theme) =>
    new RegExp(`data-theme=["']${theme}["']`).test(block.selector),
  );
}

function themeScope(block: ThemeBlock): Scope {
  return { values: new Map([...derivedValues, ...block.values]) };
}

/** Every declaration the `.service-surface` rules give a theme, in source order (later rules win, as in CSS). */
function serviceDeclarations(block: ThemeBlock): Map<string, string> {
  const theme = themeOf(block) ?? "";
  const declarations = new Map<string, string>();
  for (const { selector, values: declared } of allBlocks) {
    const match =
      /^\[data-theme(\$?)=["']([^"']+)["']\]\s+\.service-surface$/.exec(
        selector,
      );
    if (!match) continue;
    if (match[1] ? !theme.endsWith(match[2]) : theme !== match[2]) continue;
    for (const [name, value] of declared) declarations.set(name, value);
  }
  return declarations;
}

function serviceScope(block: ThemeBlock): Scope {
  const values = new Map(
    [...serviceDeclarations(block)].filter(([name]) => name.startsWith("--")),
  );
  return { values, parent: themeScope(block) };
}

/** The color the services page paints behind its content: what the `.service-surface` rule gives `background-color`, not a token the test guesses. */
function servicePagePaint(block: ThemeBlock): Srgb {
  const paint = serviceDeclarations(block).get("background-color");
  if (paint === undefined) {
    throw new Error(
      `${themeOf(block) ?? "an unknown theme"} paints no .service-surface background`,
    );
  }
  return oklabToSrgb(resolveColor(paint, serviceScope(block)));
}

describe("theme contrast: secondary surfaces", () => {
  it("declares --secondary-hover once in each of the six theme blocks", () => {
    expect(themeBlocks.map(themeOf).sort()).toEqual([...expectedThemes].sort());
  });

  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps secondary-foreground at 4.5:1 on its resting and hover fills",
    (_theme, block) => {
      const scope = themeScope(block);
      for (const fill of ["--secondary", "--secondary-hover"]) {
        expect(
          contrast(scope, "--secondary-foreground", fill),
        ).toBeGreaterThanOrEqual(minimumContrast);
      }
    },
  );
});

/** Small muted text reads dim on dark surfaces well before failing AA, so dark themes are held to AAA. */
const darkMutedContrast = 7;

const darkThemeBlocks = themeBlocks.filter((block) =>
  themeOf(block)?.endsWith("-dark"),
);

describe("theme contrast: dark-theme text", () => {
  // The services layout repaints the card in some themes, so its effective surfaces are checked too.
  it.each(darkThemeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps muted text at 7:1 and links at 4.5:1 on its card and page",
    (_theme, block) => {
      const scopes = [
        ["", themeScope(block)],
        [" in the services layout", serviceScope(block)],
      ] as const;
      for (const [where, scope] of scopes) {
        for (const surface of ["--card", "--background"]) {
          expect(
            contrast(scope, "--muted-foreground", surface),
            `muted text on ${surface}${where}`,
          ).toBeGreaterThanOrEqual(darkMutedContrast);
          expect(
            contrast(scope, "--link", surface),
            `links on ${surface}${where}`,
          ).toBeGreaterThanOrEqual(minimumContrast);
        }
      }
    },
  );
});

/** Compare Region toggles use `text-foreground/70` because `muted-foreground` on `muted` is under 4.5:1 in the light themes; the strip's unit tests pin these classes. */
const toggleTextShare = 0.7;
// `bg-muted/30`: at 40% bvbrc-light's links on the wash were 4.47:1.
const pinWashShare = 0.3;

describe("theme contrast: the Compare Region Viewer's toggles and pin strip", () => {
  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps foreground/70 and links readable on muted, the card and the pin wash",
    (theme, block) => {
      const scope = themeScope(block);
      const srgb = (name: string) => oklabToSrgb(resolveVariable(name, scope));
      const dimTextContrast = theme?.endsWith("-dark")
        ? darkMutedContrast
        : minimumContrast;
      const foreground = srgb("--foreground");
      const muted = srgb("--muted");
      const card = srgb("--card");
      const wash = paintOver(muted, pinWashShare, card);
      for (const [surface, fill] of [
        ["muted", muted],
        ["the card", card],
        ["the pin wash", wash],
      ] as const) {
        expect(
          srgbContrast(paintOver(foreground, toggleTextShare, fill), fill),
          `foreground/70 on ${surface}`,
        ).toBeGreaterThanOrEqual(dimTextContrast);
      }
      expect(
        srgbContrast(srgb("--link"), wash),
        "links on the pin wash",
      ).toBeGreaterThanOrEqual(minimumContrast);
    },
  );
});

/** Circular Viewer position labels are SVG text axe leaves `incomplete`, so this holds every theme to AA instead. */
describe("theme contrast: the Circular Viewer's position labels", () => {
  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps muted-foreground at 4.5:1 on the card",
    (_theme, block) => {
      expect(
        contrast(themeScope(block), "--muted-foreground", "--card"),
      ).toBeGreaterThanOrEqual(minimumContrast);
    },
  );
});

/** WCAG's floor for large text (24px, or 18.66px bold): the page title is 20px bold on a phone and 30px from `sm`. */
const largeTextContrast = 3;
/** Headroom over that floor, so a small tweak to a surface does not tip the title under it. */
const pageTitleMargin = 0.2;

describe("theme contrast: page-title", () => {
  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps the orange page title above the large-text floor on its card and page",
    (_theme, block) => {
      const scope = themeScope(block);
      for (const surface of ["--card", "--background"]) {
        expect(
          contrast(scope, "--page-title", surface),
          `page-title on ${surface}`,
        ).toBeGreaterThanOrEqual(largeTextContrast + pageTitleMargin);
      }
    },
  );

  // The services page's plain header has no card: it sits on what the layout
  // paints (a tint of the foreground in the light themes), which is neither
  // `--card` nor `--background` there.
  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps the orange page title above the large-text floor on the services page surface",
    (_theme, block) => {
      const ratio = srgbContrast(
        oklabToSrgb(resolveVariable("--page-title", serviceScope(block))),
        servicePagePaint(block),
      );
      expect(ratio, "page-title on the services page").toBeGreaterThanOrEqual(
        largeTextContrast + pageTitleMargin,
      );
    },
  );
});

describe("theme contrast: grid tokens", () => {
  const fills = [
    "--card",
    "--grid-hover",
    "--grid-stripe",
    "--grid-selected",
    "--grid-selected-stripe",
  ];
  const srgbOf = (scope: Scope, name: string) =>
    oklabToSrgb(resolveVariable(name, scope));

  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps grid text, marker, stripe and rail tokens above their floors",
    (theme, block) => {
      const dark = theme?.endsWith("dark") ?? false;
      for (const [where, scope] of [
        ["page", themeScope(block)],
        ["services", serviceScope(block)],
      ] as const) {
        const info = srgbOf(scope, "--info");
        const surfaces = fills.flatMap((fill) => {
          const base = srgbOf(scope, fill);
          // The sorted-column overlay is bg-info/6 (bg-info/8 in dark).
          return [base, paintOver(info, dark ? 0.08 : 0.06, base)];
        });
        for (const text of [
          "--foreground",
          "--grid-link",
          "--grid-muted-foreground",
        ]) {
          for (const surface of surfaces) {
            expect(
              srgbContrast(srgbOf(scope, text), surface),
              `${String(theme)} ${where} ${text}`,
            ).toBeGreaterThanOrEqual(minimumContrast);
          }
        }
        for (const fill of ["--grid-selected", "--grid-selected-stripe"]) {
          expect(
            contrast(scope, "--grid-active", fill),
            `${String(theme)} ${where} marker on ${fill}`,
          ).toBeGreaterThanOrEqual(3);
        }
        expect(
          contrast(scope, "--grid-stripe", "--card"),
          `${String(theme)} ${where} stripe`,
        ).toBeGreaterThanOrEqual(1.05);
        // A selected row must read as selected, and a hovered one as hovered.
        expect(
          contrast(scope, "--grid-selected", "--card"),
          `${String(theme)} ${where} selected vs card`,
        ).toBeGreaterThanOrEqual(1.05);
        expect(
          contrast(scope, "--grid-selected-stripe", "--grid-stripe"),
          `${String(theme)} ${where} selected stripe vs stripe`,
        ).toBeGreaterThanOrEqual(1.05);
        expect(
          contrast(scope, "--grid-hover", "--card"),
          `${String(theme)} ${where} hover vs card`,
        ).toBeGreaterThanOrEqual(1.05);
        expect(
          contrast(scope, "--grid-hover", "--grid-stripe"),
          `${String(theme)} ${where} hover vs stripe`,
        ).toBeGreaterThanOrEqual(1.02);
      }
      for (const fill of ["--rail-destructive", "--rail-destructive-hover"]) {
        expect(
          contrast(themeScope(block), "--rail-destructive-foreground", fill),
          `${String(theme)} rail foreground on ${fill}`,
        ).toBeGreaterThanOrEqual(minimumContrast);
      }
    },
  );
});
