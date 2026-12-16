import { dataResources } from "@/lib/data-api/types";
import { bandTone, bandToneSpecs } from "@/lib/grid/band-tones";

/*
 * Each spec keeps only values seen in the public Data API's facet counts (`/api/<resource>/?eq(<field>,*)&facet((field,<field>),(mincount,1))&limit(1)`, read 2026-12-10; without the `eq` clause Solr answers a parse error); unlisted values stay neutral.
 * Re-run that read before adding a value.
 */

const panelTones = [
  "success",
  "destructive",
  "warning",
  "info",
  "neutral",
  "teal",
  "violet",
];

it("has a spec for every data resource, with lower-case keys and known tones", () => {
  for (const resource of dataResources) {
    const spec = bandToneSpecs[resource];
    expect(spec.field, resource).toMatch(/^[a-z0-9_]+$/);
    for (const [value, tone] of Object.entries(spec.tones)) {
      expect(value).toBe(value.trim().toLowerCase());
      expect(panelTones).toContain(tone);
    }
  }
});

it.each([
  ["genome", { genome_status: "Complete" }, "success"],
  ["genome", { genome_status: " WGS " }, "info"],
  ["epitope", { epitope_type: "Discontinuous peptide" }, "violet"],
  ["genome_amr", { resistant_phenotype: "Resistant" }, "destructive"],
  ["genome_feature", { feature_type: "tRNA" }, "teal"],
  ["strain", { host_group: "Avian" }, "teal"],
  // An array uses its first value.
  [
    "surveillance",
    { pathogen_test_interpretation: ["Positive", "Negative"] },
    "destructive",
  ],
  ["taxonomy", { taxon_rank: "no rank" }, "neutral"],
  ["taxonomy", { taxon_rank: "domain" }, "violet"],
  ["taxonomy", { taxon_rank: "realm" }, "violet"],
  ["protein_feature", { source: "Pfam" }, "teal"],
  ["bioset", { bioset_type: "Differential" }, "info"],
] as const)("%s %o -> %s", (resource, row, tone) => {
  expect(bandTone(resource, row).tone).toBe(tone);
});

it.each([
  [{}, null],
  [{ genome_status: "" }, null],
  [{ genome_status: "Unheard-of" }, "Unheard-of"],
  [null, null],
  // Not read off Object.prototype.
  [{ genome_status: "constructor" }, "constructor"],
] as const)("falls back to neutral: %o", (row, value) => {
  expect(bandTone("genome", row)).toEqual({ tone: "neutral", value });
});
