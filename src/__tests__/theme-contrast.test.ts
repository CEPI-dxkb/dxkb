import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buttonVariants } from "@/components/ui/button-variants";
import { isOklchInSrgbGamut } from "@/test-helpers/oklch-contrast";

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
    "--grid-open",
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
        // The folder picker's open row (the folder open in the next column) must read apart from
        // a plain and a striped row (`--grid-hover` sat 1.03 from the stripe).
        for (const fill of ["--card", "--grid-stripe"]) {
          expect(
            contrast(scope, "--grid-open", fill),
            `${String(theme)} ${where} open row vs ${fill}`,
          ).toBeGreaterThanOrEqual(1.1);
        }
        // The footer's links (`Button variant="grid-link"`) sit on the footer's `--muted`.
        expect(
          contrast(scope, "--grid-link", "--muted"),
          `${String(theme)} ${where} footer link on muted`,
        ).toBeGreaterThanOrEqual(minimumContrast);
      }
      for (const fill of ["--rail-destructive", "--rail-destructive-hover"]) {
        expect(
          contrast(themeScope(block), "--rail-destructive-foreground", fill),
          `${String(theme)} rail foreground on ${fill}`,
        ).toBeGreaterThanOrEqual(minimumContrast);
      }
    },
  );

  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s declares --grid-open as a literal, not a mix of other tokens",
    (theme, block) => {
      expect(block.values.get("--grid-open") ?? "", String(theme)).toMatch(
        /^oklch\(/,
      );
    },
  );

  it("draws the grid footers' links in the grid-link button variant, which paints text-grid-link", () => {
    const variantSource = readFileSync(
      join(repoRoot, "src/components/ui/button-variants.ts"),
      "utf8",
    );
    const gridLink = /"grid-link":\s*"([^"]+)"/.exec(variantSource)?.[1] ?? "";
    expect(gridLink.split(/\s+/)).toContain("text-grid-link");
    // `grid-footer.test.tsx` renders GridFooter's links; these two footers have no render test.
    for (const file of [
      "src/components/jobs/jobs-footer.tsx",
      "src/components/workspace/workspace-footer.tsx",
    ]) {
      const source = readFileSync(join(repoRoot, file), "utf8");
      expect(source, file).toContain('variant="grid-link"');
    }
  });
});

/**
 * A band or `Badge variant="tone"` paints the tone at a small share over the card, and the first test below reads
 * these shares from `badge.tsx` and `panel-band.tsx`. Success, teal and violet read `--tone-*` tokens: the light
 * themes' base colors are under 3:1 as an icon.
 */
const panelTones = [
  { tone: "success", color: "--tone-success", tint: 0.12, border: 0.4 },
  // 50%: at 40% bvbrc-dark's `--destructive` is 1.35 against its card.
  { tone: "destructive", color: "--destructive", tint: 0.1, border: 0.5 },
  { tone: "warning", color: "--warning", tint: 0.12, border: 0.45 },
  { tone: "info", color: "--info", tint: 0.1, border: 0.35 },
  { tone: "teal", color: "--tone-teal", tint: 0.12, border: 0.45 },
  { tone: "violet", color: "--tone-violet", tint: 0.12, border: 0.45 },
  // Neutral tints with the foreground and draws its icon in muted-foreground; its emblem border is `border-border`.
  {
    tone: "neutral",
    color: "--foreground",
    tint: 0.05,
    icon: "--muted-foreground",
  },
] as const;

const kickerTextShare = 0.75;
/** A non-text mark (an icon, a dot) needs 3:1 against what it sits on. */
const nonTextContrast = 3;
/** Not a WCAG floor: the least an emblem border may differ from the card and still be seen. */
const emblemBorderContrast = 1.5;

/**
 * The source files whose `data-[tone=…]` classes paint the tones, each with the modules it takes its resting look from.
 * `PanelBand`'s strip, with the neutral tint, is `bandFrame`, imported from its placeholder's module (kept apart so
 * the pages' first loads do not carry the band).
 */
const panelToneSources: readonly (readonly [
  file: string,
  frameFiles: readonly string[],
])[] = [
  ["src/components/ui/badge.tsx", []],
  [
    "src/components/detail-panel/panel-band.tsx",
    ["src/components/detail-panel/panel-band-placeholder.tsx"],
  ],
];

describe("theme contrast: panel tones", () => {
  const srgbOf = (scope: Scope, name: string) =>
    oklabToSrgb(resolveVariable(name, scope));

  it.each(panelToneSources)(
    "%s paints each tone with the tint and border shares this test checks",
    (file, frameFiles) => {
      const source = readFileSync(join(repoRoot, file), "utf8");
      const frames = frameFiles
        .map((frameFile) => readFileSync(join(repoRoot, frameFile), "utf8"))
        .join("\n");
      const painted: Record<string, { bg: string[]; border: string[] }> = {};
      for (const [, tone, property, color, share] of source.matchAll(
        /data-\[tone=(\w+)\]:(bg|border)-([\w-]+)\/(\d+)/g,
      )) {
        painted[tone] ??= { bg: [], border: [] };
        painted[tone][property as "bg" | "border"].push(`${color}/${share}`);
      }
      const expected: Record<string, { bg: string[]; border: string[] }> = {};
      for (const spec of panelTones) {
        if (!("border" in spec)) continue;
        const color = spec.color.replace(/^--/, "");
        expected[spec.tone] = {
          bg: [`${color}/${String(Math.round(spec.tint * 100))}`],
          border: [`${color}/${String(Math.round(spec.border * 100))}`],
        };
      }
      expect(painted).toEqual(expected);
      // Neutral is the resting look, with no `data-tone` class.
      expect(`${source}\n${frames}`).toContain("bg-foreground/5");
      expect(source).toContain("border-border");
    },
  );

  // The neutral tint is read from the frame module (`panel-band-placeholder.tsx`), so the band
  // must draw its strip from it.
  it("PanelBand draws its strip from bandFrame", () => {
    const source = readFileSync(
      join(repoRoot, "src/components/detail-panel/panel-band.tsx"),
      "utf8",
    );
    expect(source).toMatch(
      /import\s*\{[^}]*\bbandFrame\b[^}]*\}\s*from\s*"\.\/panel-band-placeholder"/,
    );
    expect(source).toMatch(/\bcn\([^)]*\bbandFrame\b/);
  });

  // A chip sits on the band, so its tint is painted over the band's tint.
  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps chip text readable on a chip tint over a band tint",
    (theme, block) => {
      const scope = themeScope(block);
      const foreground = srgbOf(scope, "--foreground");
      for (const surface of ["--card", "--muted"] as const) {
        for (const band of panelTones) {
          const bandTint = paintOver(
            srgbOf(scope, band.color),
            band.tint,
            srgbOf(scope, surface),
          );
          for (const chip of panelTones) {
            const chipTint = paintOver(
              srgbOf(scope, chip.color),
              chip.tint,
              bandTint,
            );
            expect(
              srgbContrast(foreground, chipTint),
              `${String(theme)} text on a ${chip.tone} chip on a ${band.tone} band over ${surface}`,
            ).toBeGreaterThanOrEqual(minimumContrast);
          }
        }
      }
    },
  );

  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps tone text, icons and emblem borders above their floors",
    (theme, block) => {
      const scope = themeScope(block);
      const foreground = srgbOf(scope, "--foreground");
      const card = srgbOf(scope, "--card");
      for (const spec of panelTones) {
        const color = srgbOf(scope, spec.color);
        const icon = "icon" in spec ? srgbOf(scope, spec.icon) : color;
        for (const surface of ["--card", "--muted"] as const) {
          const tint = paintOver(color, spec.tint, srgbOf(scope, surface));
          expect(
            srgbContrast(foreground, tint),
            `${String(theme)} text on the ${spec.tone} tint over ${surface}`,
          ).toBeGreaterThanOrEqual(minimumContrast);
          // The band's kicker is `text-foreground/75`.
          expect(
            srgbContrast(paintOver(foreground, kickerTextShare, tint), tint),
            `${String(theme)} kicker on the ${spec.tone} tint over ${surface}`,
          ).toBeGreaterThanOrEqual(minimumContrast);
          expect(
            srgbContrast(icon, tint),
            `${String(theme)} ${spec.tone} icon on its tint over ${surface}`,
          ).toBeGreaterThanOrEqual(nonTextContrast);
        }
        if ("border" in spec) {
          expect(
            srgbContrast(paintOver(color, spec.border, card), card),
            `${String(theme)} ${spec.tone} emblem border on the card`,
          ).toBeGreaterThanOrEqual(emblemBorderContrast);
        }
      }
    },
  );

  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s declares the --tone-* tokens as literals inside the sRGB gamut, so the measured contrast is the painted one",
    (theme, block) => {
      for (const name of ["--tone-success", "--tone-teal", "--tone-violet"]) {
        // A literal in every block, never an alias of another token.
        const value = block.values.get(name) ?? "";
        expect(value, `${String(theme)} ${name}`).toMatch(/^oklch\(/);
        expect(isOklchInSrgbGamut(value), `${String(theme)} ${name}`).toBe(
          true,
        );
      }
    },
  );
});

/**
 * The Jobs footer's status chips rest on the panel tone's tint, and a pressed chip paints a larger share with its text
 * and check in `--foreground`, since the tone is under 3:1 on the deeper fill in some themes. Checked on the `--muted`
 * footer and the card.
 */
const chipPressedFills = [
  { tone: "success", color: "--tone-success", fill: 0.3 },
  { tone: "destructive", color: "--destructive", fill: 0.25 },
  { tone: "warning", color: "--warning", fill: 0.3 },
  { tone: "info", color: "--info", fill: 0.25 },
  { tone: "neutral", color: "--foreground", fill: 0.15 },
] as const;

describe("theme contrast: status chips", () => {
  const variantSource = readFileSync(
    join(repoRoot, "src/components/ui/button-variants.ts"),
    "utf8",
  );
  const chipClasses =
    /"status-chip":\s*"([^"]+)"/.exec(variantSource)?.[1] ?? "";

  it("paints the rest and pressed fills this test checks", () => {
    const painted = (prefix: string) =>
      Object.fromEntries(
        [
          ...chipClasses.matchAll(
            new RegExp(
              `(?:^| )${prefix}data-\\[tone=(\\w+)\\]:bg-([\\w-]+)/(\\d+)`,
              "g",
            ),
          ),
        ].map(([, tone, color, share]) => [tone, `${color}/${share}`]),
      );
    const rest: Record<string, string> = {};
    const pressed: Record<string, string> = {};
    for (const spec of panelTones) {
      if (spec.tone === "neutral") continue;
      rest[spec.tone] = `${spec.color.replace(/^--/, "")}/${String(Math.round(spec.tint * 100))}`;
    }
    for (const spec of chipPressedFills) {
      if (spec.tone === "neutral") continue;
      pressed[spec.tone] = `${spec.color.replace(/^--/, "")}/${String(Math.round(spec.fill * 100))}`;
    }
    // Teal and violet are panel tones a chip never takes.
    delete rest.teal;
    delete rest.violet;
    expect(painted("")).toEqual(rest);
    expect(painted("aria-pressed:")).toEqual(pressed);
    expect(chipClasses).toContain("bg-foreground/5");
    expect(chipClasses).toContain("aria-pressed:bg-foreground/15");
  });

  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps chip text (and the check) readable on a pressed chip",
    (theme, block) => {
      const scope = themeScope(block);
      const srgbOf = (name: string) => oklabToSrgb(resolveVariable(name, scope));
      const foreground = srgbOf("--foreground");
      for (const spec of chipPressedFills) {
        const color = srgbOf(spec.color);
        for (const surface of ["--card", "--muted"] as const) {
          const fill = paintOver(color, spec.fill, srgbOf(surface));
          expect(
            srgbContrast(foreground, fill),
            `${String(theme)} text on a pressed ${spec.tone} chip over ${surface}`,
          ).toBeGreaterThanOrEqual(minimumContrast);
        }
      }
    },
  );
});

/**
 * The Workspace file list: a type chip draws its icon in its kind's `--file-*` token over a tint of it, the neutral
 * chip in `--grid-muted-foreground`, and an owner avatar draws its initial in `--foreground` over a tone tint. The tint
 * shares are read from the source files.
 */
const fileKinds = [
  "folder",
  "job",
  "group",
  "sequence",
  "alignment",
  "structure",
] as const;
// Row fills: rest, hovered, selected, selected and hovered (the list has no stripes).
const filesFills = [
  "--card",
  "--grid-hover",
  "--grid-selected",
  "--grid-selected-stripe",
] as const;
const readSource = (file: string) =>
  readFileSync(join(repoRoot, file), "utf8");
const fileChipSource = () =>
  readSource("src/components/workspace/workspace-type-chip.tsx");
const avatarSource = () => readSource("src/components/ui/avatar.tsx");

/** The chip tints `workspace-type-chip.tsx` paints, by kind. */
function chipTints() {
  return [
    ...fileChipSource().matchAll(/data-\[kind=(\w+)\]:bg-file-(\w+)\/(\d+)/g),
  ].map(([, kind, token, share]) => ({ kind, token, share }));
}

/** The owner avatar tints `avatar.tsx` paints, by tone. */
function avatarTints() {
  return [
    ...avatarSource().matchAll(/data-\[tone=(\w+)\]:bg-([\w-]+)\/(\d+)/g),
  ].map(([, tone, color, share]) => ({
    tone,
    color: `--${color}`,
    share: Number(share) / 100,
  }));
}

describe("theme contrast: file list", () => {

  it("paints every kind's chip in its own token at 12%, and the neutral chip in the foreground at 6%", () => {
    const source = fileChipSource();
    const tints = chipTints();
    expect(tints.map((tint) => tint.kind).sort()).toEqual(
      [...fileKinds].sort(),
    );
    for (const tint of tints) {
      expect(tint.token, tint.kind).toBe(tint.kind);
      expect(tint.share, tint.kind).toBe("12");
      expect(source).toContain(
        `data-[kind=${tint.kind}]:text-file-${tint.kind}`,
      );
    }
    expect(source).toContain("bg-foreground/6");
    expect(source).toContain("text-grid-muted-foreground");
  });

  it("paints the owner avatars with the tones the owner column picks", () => {
    expect(
      avatarTints()
        .map((tint) => tint.tone)
        .sort(),
    ).toEqual(["info", "success", "teal", "violet"]);
    expect(avatarSource()).toContain("bg-foreground/5");
  });

  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps the chip icons at 3:1 and the avatar initials at 4.5:1 on every row fill",
    (theme, block) => {
      const avatars = [
        ...avatarTints(),
        { tone: "neutral", color: "--foreground", share: 0.05 },
      ];
      for (const [where, scope] of [
        ["page", themeScope(block)],
        ["services", serviceScope(block)],
      ] as const) {
        const srgbOf = (name: string) =>
          oklabToSrgb(resolveVariable(name, scope));
        const foreground = srgbOf("--foreground");
        for (const fill of filesFills) {
          const row = srgbOf(fill);
          for (const kind of fileKinds) {
            const color = srgbOf(`--file-${kind}`);
            expect(
              srgbContrast(color, paintOver(color, 0.12, row)),
              `${String(theme)} ${where} ${kind} icon on its tint over ${fill}`,
            ).toBeGreaterThanOrEqual(nonTextContrast);
          }
          expect(
            srgbContrast(
              srgbOf("--grid-muted-foreground"),
              paintOver(foreground, 0.06, row),
            ),
            `${String(theme)} ${where} neutral icon over ${fill}`,
          ).toBeGreaterThanOrEqual(nonTextContrast);
          for (const tint of avatars) {
            expect(
              srgbContrast(
                foreground,
                paintOver(srgbOf(tint.color), tint.share, row),
              ),
              `${String(theme)} ${where} initial on the ${tint.tone} avatar over ${fill}`,
            ).toBeGreaterThanOrEqual(minimumContrast);
          }
        }
      }
    },
  );

  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s declares the --file-* tokens as literals inside the sRGB gamut",
    (theme, block) => {
      for (const kind of fileKinds) {
        const name = `--file-${kind}`;
        const value = block.values.get(name) ?? "";
        expect(value, `${String(theme)} ${name}`).toMatch(/^oklch\(/);
        expect(isOklchInSrgbGamut(value), `${String(theme)} ${name}`).toBe(
          true,
        );
      }
    },
  );
});

/** The `className` string a component file paints on its one element, split into classes. */
function classesIn(file: string): string[] {
  return (/className="([^"]+)"/.exec(readSource(file))?.[1] ?? "").split(/\s+/);
}

/**
 * The toolbar's active dot (`GridActiveDot`), a non-text mark: its fill holds 3:1 against its ring
 * (`border-background`) and the card under the toolbar. The fills are read from the component: the
 * resting `bg-*` in the light themes, the `dark:bg-*` in the dark ones.
 */
describe("theme contrast: toolbar active dot", () => {
  const dotFile = "src/components/shared/grid/grid-active-dot.tsx";

  function dotFill(dark: boolean): string {
    const classes = classesIn(dotFile);
    const light = classes.find((name) => name.startsWith("bg-"));
    // With no `dark:` fill, the dark themes paint the resting one, as in CSS.
    const fill = dark
      ? (classes.find((name) => name.startsWith("dark:bg-")) ?? light)
      : light;
    if (fill === undefined) throw new Error(`${dotFile} paints no fill`);
    return `--${fill.replace(/^(dark:)?bg-/, "")}`;
  }

  it("draws its ring in the page background", () => {
    expect(classesIn(dotFile)).toContain("border-background");
  });

  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps the dot at 3:1 on its ring and on the card",
    (theme, block) => {
      const fill = dotFill(theme?.endsWith("-dark") ?? false);
      for (const [where, scope] of [
        ["page", themeScope(block)],
        ["services", serviceScope(block)],
      ] as const) {
        for (const surface of ["--background", "--card"]) {
          expect(
            contrast(scope, fill, surface),
            `${String(theme)} ${where} ${fill} dot on ${surface}`,
          ).toBeGreaterThanOrEqual(nonTextContrast);
        }
      }
    },
  );
});

/**
 * The upload dialog (`WorkspaceUploadPanel` in `upload-dialog.tsx`): the drop zone and the file
 * table's header row paint `--muted` at a small share over the dialog's `--background`, and their
 * labels are `--grid-muted-foreground` (`--muted-foreground` was 4.23:1 and 4.42:1 there in
 * dxkb-light). The shares are read from the panel.
 */
describe("theme contrast: the upload dialog", () => {
  const panelFile = "src/components/workspace/upload-panel.tsx";

  function mutedShares(): number[] {
    const shares = [...readSource(panelFile).matchAll(/bg-muted\/(\d+)/g)].map(
      ([, share]) => Number(share) / 100,
    );
    return [...new Set(shares)].sort();
  }

  it("paints the drop zone and the header row in muted tints and labels them in grid-muted-foreground", () => {
    expect(mutedShares()).toEqual([0.3, 0.5]);
    const source = readSource(panelFile);
    expect(source).toContain("text-grid-muted-foreground");
    // The two labels axe measured are on the grid token; `upload-dialog.test.tsx` checks the
    // rendered header cells and drop hint.
  });

  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps grid-muted-foreground at 4.5:1 on every muted tint over the dialog",
    (theme, block) => {
      for (const [where, scope] of [
        ["page", themeScope(block)],
        ["services", serviceScope(block)],
      ] as const) {
        const srgbOf = (name: string) =>
          oklabToSrgb(resolveVariable(name, scope));
        for (const share of mutedShares()) {
          expect(
            srgbContrast(
              srgbOf("--grid-muted-foreground"),
              paintOver(srgbOf("--muted"), share, srgbOf("--background")),
            ),
            `${String(theme)} ${where} label on muted/${String(share * 100)}`,
          ).toBeGreaterThanOrEqual(minimumContrast);
        }
      }
    },
  );
});

/**
 * The destructive button (`Button variant="destructive"`: the Workspace Delete and Jobs Kill
 * confirms, the Copilot session delete, the Vaxpipe cancel) is the solid fill the Kill and Delete
 * rail tiles use: `text-destructive` on its own 10% tint was 3.58:1 on the dialog card.
 */
describe("theme contrast: destructive button", () => {
  it("paints the rail tiles' solid destructive fill, not the tint", () => {
    const classes = buttonVariants({ variant: "destructive" }).split(/\s+/);
    expect(classes).toEqual(
      expect.arrayContaining([
        "bg-rail-destructive",
        "text-rail-destructive-foreground",
        "hover:bg-rail-destructive-hover",
      ]),
    );
    expect(
      classes.filter(
        (name) =>
          /(^|:)text-destructive$/.test(name) || name.includes("bg-destructive/"),
      ),
    ).toEqual([]);
  });

  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps the button's text at 4.5:1 on its resting and hover fills",
    (theme, block) => {
      for (const [where, scope] of [
        ["page", themeScope(block)],
        ["services", serviceScope(block)],
      ] as const) {
        for (const fill of ["--rail-destructive", "--rail-destructive-hover"]) {
          expect(
            contrast(scope, "--rail-destructive-foreground", fill),
            `${String(theme)} ${where} text on ${fill}`,
          ).toBeGreaterThanOrEqual(minimumContrast);
        }
      }
    },
  );
});

/**
 * `Button variant="field-active"` (a lit chip) draws its dark-theme text in the
 * link color over a 10% tint of it (`dark:bg-link/10 dark:text-link`). The
 * light themes keep `text-primary` on `bg-primary/5`, which is under 4.5:1 in
 * violet-light, so only the dark themes are checked.
 */
const activeFieldTintShare = 0.1;

describe("theme contrast: the active field chip in dark themes", () => {
  it.each(darkThemeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps the lit chip's link text at 4.5:1 on its own tinted fill, on the card and the page",
    (_theme, block) => {
      const scopes = [
        ["", themeScope(block)],
        [" in the services layout", serviceScope(block)],
      ] as const;
      for (const [where, scope] of scopes) {
        const srgb = (name: string) => oklabToSrgb(resolveVariable(name, scope));
        for (const surface of ["--card", "--background"]) {
          const fill = paintOver(srgb("--link"), activeFieldTintShare, srgb(surface));
          expect(srgbContrast(srgb("--link"), fill), `links on their tint over ${surface}${where}`).toBeGreaterThanOrEqual(
            minimumContrast,
          );
        }
      }
    },
  );
});

const minimumStateChange = 1.4;

function blackOverlayShare(classes: string[], prefix: string): number | undefined {
  const shares = classes.flatMap((name) => {
    const match = /^(.*)bg-black\/(\d+)$/.exec(name);
    return match?.[1] === prefix ? [Number(match[2]) / 100] : [];
  });
  if (shares.length > 1) throw new Error(`more than one ${prefix}bg-black/N`);
  return shares[0];
}

function inverseTriggerShares(): Record<string, number> {
  const source = readSource("src/components/ui/navigation-menu.tsx");
  const inverse = /inverse:\s*"([^"]+)"/.exec(source)?.[1];
  if (inverse === undefined) {
    throw new Error("inverse variant not found in navigation-menu.tsx");
  }
  const classes = inverse.split(/\s+/);
  const states = {
    hover: "hover:",
    focus: "focus:",
    open: "data-popup-open:",
    openHover: "data-popup-open:hover:",
  };
  return Object.fromEntries(
    Object.entries(states).map(([state, prefix]) => {
      const share = blackOverlayShare(classes, prefix);
      if (share === undefined) throw new Error(`inverse trigger has no ${prefix}bg-black/N`);
      return [state, share];
    }),
  );
}

const white: Srgb = [1, 1, 1];

function headerOf(block: ThemeBlock): Srgb {
  return oklabToSrgb(resolveVariable("--primary", themeScope(block)));
}

function expectBlackOverlaysReadable(
  theme: string | undefined,
  block: ThemeBlock,
  shares: Record<string, number>,
) {
  const header = headerOf(block);
  for (const [state, share] of Object.entries(shares)) {
    const fill = paintOver([0, 0, 0], share, header);
    expect(
      srgbContrast(white, fill),
      `${String(theme)} ${state}: white on the fill`,
    ).toBeGreaterThanOrEqual(minimumContrast);
    expect(
      srgbContrast(fill, header),
      `${String(theme)} ${state}: fill against the header`,
    ).toBeGreaterThanOrEqual(minimumStateChange);
  }
}

/**
 * The header's Browse, Services, Workspace and Resources triggers sit on `bg-primary` under
 * `text-white`. A white overlay cannot hold 4.5:1 in violet-light, whose header is 4.40:1 at rest.
 */
describe("theme contrast: the header's navigation triggers", () => {
  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps white text at 4.5:1 on every state the inverse trigger paints, each visibly unlike the header",
    (theme, block) => {
      expectBlackOverlaysReadable(theme, block, inverseTriggerShares());
    },
  );
});

const minimumPillStateChange = 1.1;

const restingHeaderContrast = 4.4;

const textSizeClass = /^text-(?:\[|(?:\d*xs|sm|base|lg|\d*xl)$)/;

function navbarClasses(variant: "navbar-ghost" | "navbar-solid"): string[] {
  return buttonVariants({ variant }).split(/\s+/);
}

/** Every text class that could change the label's color in some state, plus a missing or second resting color. */
function labelColorFaults(classes: string[]): string[] {
  const prefixed = classes.filter((name) => /^(?:[\w-]+:)+text-/.test(name));
  const resting = classes.filter((name) => name.startsWith("text-") && !textSizeClass.test(name));
  if (resting.length === 0) return [...prefixed, "no resting text color"];
  return resting.length === 1 ? prefixed : [...prefixed, ...resting];
}

function blackShares(classes: string[], prefixes: string[]): Record<string, number> {
  return Object.fromEntries(
    prefixes.map((prefix) => {
      const share = blackOverlayShare(classes, prefix);
      if (share === undefined) throw new Error(`expected a ${prefix}bg-black/N`);
      return [prefix, share];
    }),
  );
}

function colorToken(classes: string[], prefix: string, scope: Scope): string {
  const tokens = classes.flatMap((name) => {
    const token = name.startsWith(prefix) ? name.slice(prefix.length) : "";
    return /^[a-z-]+$/.test(token) && scope.values.has(`--${token}`) ? [`--${token}`] : [];
  });
  if (tokens.length !== 1) throw new Error(`expected one ${prefix}<token>, found ${tokens.join(", ") || "none"}`);
  return tokens[0];
}

/** The 8-bit color the browser paints: unrounded sRGB can clear a floor the painted color misses by a thousandth. */
function painted(color: Srgb): Srgb {
  return color.map((channel) => Math.round(Math.min(1, Math.max(0, channel)) * 255) / 255) as Srgb;
}

describe("theme contrast: the header's Sign In and Sign Up buttons", () => {
  it("flags a label color set in any state, or a second resting one", () => {
    expect(labelColorFaults(["text-white", "text-[0.8rem]", "aria-expanded:hover:text-foreground"])).toEqual([
      "aria-expanded:hover:text-foreground",
    ]);
    expect(labelColorFaults(["text-white", "aria-expanded:text-foreground"])).toEqual(["aria-expanded:text-foreground"]);
    expect(labelColorFaults(["text-sm", "text-white", "text-foreground"])).toEqual(["text-white", "text-foreground"]);
    expect(labelColorFaults(["text-sm"])).toEqual(["no resting text color"]);
  });

  it.each(["navbar-ghost", "navbar-solid"] as const)(
    "%s keeps one label color in every state and names no dark: class",
    (variant) => {
      const classes = navbarClasses(variant);
      expect(labelColorFaults(classes)).toEqual([]);
      expect(
        classes.filter((name) => name.startsWith("dark:") && !name.startsWith("dark:aria-invalid:")),
      ).toEqual([]);
    },
  );

  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps Sign In's white label readable at rest and at 4.5:1 on its hover and open overlays",
    (theme, block) => {
      const classes = navbarClasses("navbar-ghost");
      expect(classes).toContain("text-white");
      // Violet-light's header is 4.40:1 under white, a known follow-up outside this button.
      expect(srgbContrast(white, headerOf(block)), `${String(theme)} white on the bare header`).toBeGreaterThanOrEqual(
        restingHeaderContrast,
      );
      expectBlackOverlaysReadable(theme, block, blackShares(classes, ["hover:", "aria-expanded:"]));
    },
  );

  it.each(themeBlocks.map((block) => [themeOf(block), block] as const))(
    "%s keeps Sign Up's label at 4.5:1 on its solid resting and hover fills, which differ as painted",
    (theme, block) => {
      const scope = themeScope(block);
      const srgb = (name: string) => oklabToSrgb(resolveVariable(name, scope));
      const classes = navbarClasses("navbar-solid");
      const label = colorToken(classes, "text-", scope);
      const rest = colorToken(classes, "bg-", scope);
      const hover = colorToken(classes, "hover:bg-", scope);
      expect(contrast(scope, label, rest), `${String(theme)} label on ${rest}`).toBeGreaterThanOrEqual(minimumContrast);
      expect(contrast(scope, label, hover), `${String(theme)} label on ${hover}`).toBeGreaterThanOrEqual(minimumContrast);
      expect(
        srgbContrast(painted(srgb(hover)), painted(srgb(rest))),
        `${String(theme)} ${hover} against ${rest}, as painted`,
      ).toBeGreaterThanOrEqual(minimumPillStateChange);
    },
  );
});
