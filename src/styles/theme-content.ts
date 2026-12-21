const themeContentMapping: Record<string, string> = {
  dxkb: "dxkb",
};

export type ContentType =
  | "welcome-title"
  | "welcome-subtitle"
  | "site-name"
  | "site-description"
  | "funding-title"
  | "funding-statement";

const themeContent: Partial<Record<string, Record<ContentType, string>>> = {
  dxkb: {
    "welcome-title": "Welcome to the Disease X Knowledge Base",
    "welcome-subtitle":
      "Access detailed information on viral genomes, proteins, and biological data to accelerate your research and discoveries.",
    "site-name": "Disease X Knowledge Base",
    "site-description":
      "A comprehensive knowledge base for viral research and disease prevention.",
    "funding-title": "A CEPI Initiative.",
    "funding-statement":
      "This project is funded in whole or in parts with Federal funds using grants awarded to the University of Chicago.",
  },
};

export function getContentFolder(theme: string): string {
  const themeBase = theme.split("-", 1)[0] ?? "dxkb";
  return themeContentMapping[themeBase] ?? "dxkb";
}

export function getThemeContent(
  theme: string,
  contentType: ContentType,
): string {
  const folder = getContentFolder(theme);
  return (
    themeContent[folder]?.[contentType] ??
    themeContent.dxkb?.[contentType] ??
    ""
  );
}
