import { hitTableFile } from "../hit-file";
import type { BlastHitDetail } from "../hit-details";
import { hitTableText, parseBlastOutput } from "../parse-blast-output";
import type { BlastHit, BlastHsp } from "../types";

// e2e reads this fixture too (`e2e/fixtures/overrides/jobs.ts`): this test only reads it.
import sample from "./fixtures/blast-out.sample.json";

// The cell rules (escaping, blanks, the first HSP's columns) are `hitTableText`'s and are tested with it in
// `parse-blast-output.test.ts`; this file covers what `hitTableFile` adds: the Blob type and the column subset.

const header = [
  "Query ID",
  "Subject ID",
  "Genome name",
  "Genome ID",
  "RefSeq locus tag",
  "Gene",
  "Product",
  "Subject length",
  "Alignment length",
  "Identity %",
  "Query cover %",
  "Subject cover %",
  "Bit score",
  "E-value",
  "Hit from",
  "Hit to",
];

function hspOf(overrides: Partial<BlastHsp> = {}): BlastHsp {
  return {
    num: 1,
    bitScore: 50,
    score: 100,
    evalue: 1e-20,
    identity: 10,
    positive: 10,
    gaps: 0,
    alignLength: 10,
    queryFrom: 1,
    queryTo: 10,
    hitFrom: 3,
    hitTo: 12,
    qseq: "MKTAYIAKQR",
    hseq: "MKTAYIAKQR",
    midline: "MKTAYIAKQR",
    ...overrides,
  };
}

function hitOf(overrides: Partial<BlastHit> = {}): BlastHit {
  return {
    key: "q1\tfig|83332.12.peg.1",
    queryId: "q1",
    subjectId: "fig|83332.12.peg.1",
    queryLength: 10,
    subjectLength: 200,
    identityPercent: 91.5,
    queryCoverPercent: 100,
    subjectCoverPercent: 5,
    bitScore: 50,
    evalue: 1e-20,
    taxonId: null,
    genomeId: "83332.12",
    product: "DNA polymerase III subunit beta",
    genomeName: "Mycobacterium tuberculosis H37Rv",
    isFeatureId: true,
    hsps: [hspOf()],
    ...overrides,
  };
}

const detail: BlastHitDetail = {
  featureId: "83332.12.CDS.1",
  genomeId: "83332.12",
  genomeName: "Mycobacterium tuberculosis H37Rv",
  product: "DNA polymerase III subunit beta",
  gene: "dnaN",
  refseqLocusTag: "Rv0002",
};

const noDetails: ReadonlyMap<string, BlastHitDetail> = new Map();

async function textOf(blob: Blob): Promise<string> {
  return blob.text();
}

/** The file's lines (without the closing newline), each split on tabs. */
async function tsvRows(blob: Blob): Promise<string[][]> {
  const lines = (await textOf(blob)).split("\n");
  expect(lines[lines.length - 1]).toBe("");
  return lines.slice(0, -1).map((line) => line.split("\t"));
}

describe("hitTableFile", () => {
  describe("visible columns", () => {
    const hits = [hitOf()];
    const details = new Map([[hits[0].subjectId, detail]]);

    it.each([
      ["queryId", ["Query ID"], ["q1"]],
      ["subjectId", ["Subject ID"], ["fig|83332.12.peg.1"]],
      [
        "genomeName",
        ["Genome name", "Genome ID"],
        ["Mycobacterium tuberculosis H37Rv", "83332.12"],
      ],
      ["refseqLocusTag", ["RefSeq locus tag"], ["Rv0002"]],
      ["gene", ["Gene"], ["dnaN"]],
      ["product", ["Product"], ["DNA polymerase III subunit beta"]],
      ["subjectLength", ["Subject length"], ["200"]],
      ["alignLength", ["Alignment length"], ["10"]],
      ["identityPercent", ["Identity %"], ["91.5"]],
      ["queryCoverPercent", ["Query cover %"], ["100"]],
      ["subjectCoverPercent", ["Subject cover %"], ["5"]],
      ["bitScore", ["Bit score"], ["50"]],
      ["evalue", ["E-value"], ["1.00e-20"]],
      ["alignment", ["Hit from", "Hit to"], ["3", "12"]],
    ])(
      "writes the %s table column as its own file column(s) only",
      async (id, names, cells) => {
        const rows = await tsvRows(hitTableFile(hits, details, "tsv", [id]));

        expect(rows[0]).toEqual(names);
        expect(rows[1]).toEqual(cells);
      },
    );

    it("writes only the file columns the visible table columns stand for", async () => {
      const rows = await tsvRows(
        hitTableFile(hits, details, "tsv", ["queryId", "identityPercent", "evalue"]),
      );

      expect(rows[0]).toEqual(["Query ID", "Identity %", "E-value"]);
      expect(rows[1]).toEqual(["q1", "91.5", "1.00e-20"]);
    });

    it("keeps the file's column order, whatever order the ids arrive in", async () => {
      const rows = await tsvRows(
        hitTableFile(hits, details, "tsv", [
          "evalue",
          "gene",
          "product",
          "refseqLocusTag",
          "queryId",
        ]),
      );

      expect(rows[0]).toEqual([
        "Query ID",
        "RefSeq locus tag",
        "Gene",
        "Product",
        "E-value",
      ]);
      expect(rows[1]).toEqual([
        "q1",
        "Rv0002",
        "dnaN",
        "DNA polymerase III subunit beta",
        "1.00e-20",
      ]);
    });

    it("writes the same subset as CSV, quoted", async () => {
      const blob = hitTableFile(hits, details, "csv", ["queryId", "bitScore"]);

      expect(await textOf(blob)).toBe('"Query ID","Bit score"\n"q1","50"\n');
    });

    it("ignores a table column that stands for no file column", async () => {
      const rows = await tsvRows(
        hitTableFile(hits, details, "tsv", ["queryId", "featureLink"]),
      );

      expect(rows[0]).toEqual(["Query ID"]);
      expect(rows[1]).toEqual(["q1"]);
    });

    it("writes all 16 columns when every table column is visible", async () => {
      const allTableColumns = [
        "queryId",
        "subjectId",
        "genomeName",
        "product",
        "gene",
        "refseqLocusTag",
        "identityPercent",
        "queryCoverPercent",
        "subjectCoverPercent",
        "alignLength",
        "subjectLength",
        "bitScore",
        "evalue",
        "alignment",
      ];
      const rows = await tsvRows(
        hitTableFile(hits, details, "tsv", allTableColumns),
      );

      expect(rows[0]).toEqual(header);
    });
  });

  describe("against hitTableText with every column", () => {
    const hits = parseBlastOutput(sample, null).hits;
    const details = new Map(
      hits.map((hit) => [hit.subjectId, detail] as const),
    );

    it.each([
      ["tsv", "text/plain;charset=utf-8"],
      ["csv", "text/csv;charset=utf-8"],
    ] as const)(
      "writes the %s file as hitTableText does, typed %s, when no columns are named",
      async (format, type) => {
        expect(hits.length).toBeGreaterThan(1);
        for (const lookup of [details, noDetails]) {
          const blob = hitTableFile(hits, lookup, format, undefined);

          expect(blob.type).toBe(type);
          expect(await textOf(blob)).toBe(hitTableText(hits, lookup, format));
        }
      },
    );
  });
});
