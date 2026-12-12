import { dataResources } from "@/lib/data-api/types";
import { bandTone, bandToneSpecs } from "@/lib/grid/band-tones";

/*
 * Step 0 of DXKBCORE-308 Task 3.3 read every driving field's facet counts from
 * the public Data API on 2026-12-10, without a token
 * (`/api/<resource>/?eq(<field>,*)&facet((field,<field>),(mincount,1))&limit(1)`;
 * the brief's query without `eq(<field>,*)` is a Solr parse error). All 17 reads
 * answered. The values each spec keeps, with their counts:
 * - genome_status: Complete 10,397,657; WGS 1,462,470; Plasmid 15,692 (Partial, Deprecated stay neutral).
 * - topology: linear 254,426,092; circular 361,323.
 * - resistant_phenotype: Susceptible 6,554,243; Resistant 2,607,696; Intermediate 26,485;
 *   Nonsusceptible 3,382; Susceptible-dose dependent 126 ("Reduced Susceptibility" 116 stays neutral).
 * - feature_type: CDS, tRNA, rRNA, misc_RNA, ncRNA, tmRNA, mat_peptide, pseudogene all occur.
 * - protein_feature source (filled): Gene3D 27,718,562 info; Pfam 27,613,172 teal; PANTHER 26,989,431 violet.
 * - epitope_type: Linear peptide 297,256; Discontinuous peptide 3,458; Non-peptidic 737
 *   ("Discontinuous peptide on multi chain" 272 stays neutral).
 * - assay_result: Negative 692,054; Positive 220,679; Positive-Low 45,507; Positive-High 41,970;
 *   Positive-Intermediate 33,543.
 * - pathogen_test_interpretation: Negative 162,595; Positive 47,015; "Unknown or inconclusive" 387
 *   (listed as "inconclusive"; "indeterminate" does not occur, dropped).
 * - serology test_interpretation: Positive 6,145; Negative 1,765 ("inconclusive", "indeterminate",
 *   "equivocal" do not occur, dropped; most values are free-text method notes).
 * - host_group: Human 184,210; Avian 77,708 ("swine" does not occur, dropped; Nonhuman Mammal stays neutral).
 * - method: X-ray diffraction 91,212; Electron microscopy 11,981; Solution nmr 3,599 (Predicted 32M stays neutral).
 * - exp_type (filled): Transcript Quantification 896 info; Protein Quantification 16 teal; Lipid Quantification 4 violet.
 * - bioset_type (filled): Differential 5,771 info; Microarray Differential Expression 552 teal;
 *   MS-Proteomics Differential Abundance 160 violet.
 * - sf_category (filled): Epitope 14,310 info; Functional 2,474 teal; Structural 1,668 violet.
 * - ppi evidence: computational 54,065,692; experimental 1,931,368 ("predicted" does not occur, dropped).
 * - sp_gene property: all six listed values occur ("Virulance factor", a data misspelling, stays neutral).
 * - taxon_rank: every listed rank occurs except "superkingdom" (dropped). NCBI renamed it "domain" (3) and added
 *   "realm" (7) for viruses; both were added as violet with the other ranks above family (fix round 1).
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
