import { getLanguageExtension } from "../codemirror-languages";

describe("getLanguageExtension", () => {
  it.each([
    [".json", "data.json"],
    [".py", "script.py"],
    [".ts", "index.ts"],
    [".html", "page.html"],
    [".md", "readme.md"],
    [".xml", "config.xml"],
  ])("returns a LanguageSupport for %s", async (_extension, fileName) => {
    const ext = await getLanguageExtension(fileName);
    expect(ext).not.toBeNull();
  });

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
    expect(ext).not.toBeNull();
  });

  it("uses last dot for extension detection", async () => {
    const ext = await getLanguageExtension("archive.tar.json");
    expect(ext).not.toBeNull();
  });
});
