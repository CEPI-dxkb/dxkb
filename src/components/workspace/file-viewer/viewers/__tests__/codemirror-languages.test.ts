import { getLanguageExtension } from "../codemirror-languages";

describe("getLanguageExtension", () => {
  it.each([
    [".json", "data.json", "json"],
    [".py", "script.py", "python"],
    [".ts", "index.ts", "typescript"],
    [".html", "page.html", "html"],
    [".md", "readme.md", "markdown"],
    [".xml", "config.xml", "xml"],
  ])(
    "returns the %s language support",
    async (_extension, fileName, languageName) => {
      const ext = await getLanguageExtension(fileName);
      expect(ext?.language.name).toBe(languageName);
    },
  );

  it("returns null for .gff and .vcf (tab-delimited, not XML)", async () => {
    expect(await getLanguageExtension("data.gff")).toBeNull();
    expect(await getLanguageExtension("variants.vcf")).toBeNull();
  });

  it("returns null for unknown extensions", async () => {
    expect(await getLanguageExtension("file.fasta")).toBeNull();
    expect(await getLanguageExtension("data.xyz")).toBeNull();
  });

  it("returns null for files with no extension", async () => {
    expect(await getLanguageExtension("Makefile")).toBeNull();
  });

  it("handles uppercase extensions by lowercasing", async () => {
    const ext = await getLanguageExtension("Config.JSON");
    expect(ext?.language.name).toBe("json");
  });

  it("uses last dot for extension detection", async () => {
    const ext = await getLanguageExtension("archive.tar.json");
    expect(ext?.language.name).toBe("json");
  });
});
