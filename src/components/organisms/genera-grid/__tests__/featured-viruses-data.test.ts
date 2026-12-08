import { taxonomyHref } from "@/lib/views/hrefs";

import { featuredViruses } from "../featured-viruses-data";

describe("featuredViruses", () => {
  it("names are unique", () => {
    const names = featuredViruses.map((v) => v.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("taxonomy-based hrefs embed the correct taxon ID", () => {
    const cases: [string, number][] = [
      ["SARS-CoV-2", 2697049],
      ["Influenza A virus", 2955291],
      ["Dengue virus", 3052464],
    ];
    for (const [name, taxonId] of cases) {
      const entry = featuredViruses.find((v) => v.name === name);
      expect(entry, `${name} missing from featuredViruses`).toBeDefined();
      expect(entry?.href, `${name} href`).toBe(taxonomyHref(taxonId));
    }
  });

  it("bespoke RQL hrefs (Bacteriophages, Ebolavirus) target the genome view", () => {
    const bespoke = featuredViruses.filter((v) => v.viewLabel === "genomes");
    expect(bespoke.map((v) => v.name)).toEqual(["Bacteriophages", "Ebolavirus"]);
    for (const virus of bespoke) {
      expect(virus.href, `${virus.name} href`).toMatch(/^\/genome\?rql=/);
    }
  });
});
