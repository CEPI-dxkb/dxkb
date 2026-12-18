export const themeBases = ["dxkb"] as const;
export type ThemeBase = (typeof themeBases)[number];

export const themeModes = ["light", "dark"] as const;
export type ThemeMode = (typeof themeModes)[number];

export const defaultThemeBase: ThemeBase = "dxkb";
export const defaultTheme = `${defaultThemeBase}-light`;

export const themeList: string[] = themeBases.flatMap((base) =>
  themeModes.map((mode) => `${base}-${mode}`),
);

function isThemeBase(value: string): value is ThemeBase {
  return (themeBases as readonly string[]).includes(value);
}

export function parseTheme(theme: string | undefined): {
  base: ThemeBase;
  mode: ThemeMode;
} {
  const value = theme ?? defaultTheme;
  const dashIdx = value.lastIndexOf("-");
  const base = dashIdx > 0 ? value.slice(0, dashIdx) : "";
  const mode = dashIdx > 0 ? value.slice(dashIdx + 1) : "";
  return {
    base: isThemeBase(base) ? base : defaultThemeBase,
    mode: mode === "dark" ? "dark" : "light",
  };
}

export const followSystemKey = "theme-follow-system";
export const darkSchemeQuery = "(prefers-color-scheme: dark)";
