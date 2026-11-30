import { featuredViruses } from "../featured-viruses-data";

describe("featuredViruses", () => {
  it("names are unique", () => {
    const names = featuredViruses.map((v) => v.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("taxonomy-based hrefs embed the correct taxon ID", () => {
    const cases: [string, string][] = [
      ["SARS-CoV-2", "2697049"],
      ["Influenza A virus", "2955291"],
      ["Dengue virus", "3052464"],
    ];
    for (const [name, taxonId] of cases) {
      const entry = featuredViruses.find((v) => v.name === name);
      expect(entry, `${name} missing from featuredViruses`).toBeDefined();
      expect(entry?.href, `${name} href should contain taxon ID ${taxonId}`).toContain(taxonId);
    }
  });

  it("bespoke RQL hrefs (Bacteriophages, Ebolavirus) target the genome view", () => {
    const bespoke = featuredViruses.filter((v) => v.viewLabel === "genomes");
    const names = bespoke.map((v) => v.name);
    expect(names).toContain("Bacteriophages");
    expect(names).toContain("Ebolavirus");
  });
});
