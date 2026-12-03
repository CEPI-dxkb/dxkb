import {
  formatAlignment,
  formatEvalue,
  genomeIdFromFigId,
  hitTableText,
  parseBlastOutput,
} from "../parse-blast-output";
import type { BlastHitDetail } from "../hit-details";
import type { BlastHit, BlastHitMetadata, BlastHsp } from "../types";

import metadataEmpty from "./fixtures/blast-out.metadata.empty.json";
// e2e reads this fixture too (`e2e/fixtures/overrides/jobs.ts` serves it and hard-codes values from it): change both together.
import sample from "./fixtures/blast-out.sample.json";

/** One HSP as BLAST writes it (snake_case); `overrides` replaces any field. */
function rawHsp(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    num: 1,
    bit_score: 50.5,
    score: 120,
    evalue: 1e-10,
    identity: 8,
    positive: 9,
    gaps: 0,
    align_len: 10,
    query_from: 1,
    query_to: 10,
    hit_from: 1,
    hit_to: 10,
    qseq: "MKTAYIAKQR",
    hseq: "MKTAYIAKQR",
    midline: "MKTAYIAKQR",
    ...overrides,
  };
}

function rawHit(
  subjectId: string,
  hsps: Record<string, unknown>[],
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    num: 1,
    len: 200,
    description: [{ id: subjectId, accession: subjectId, title: "", taxid: 0 }],
    hsps,
    ...overrides,
  };
}

function rawQuery(
  queryId: string,
  queryLen: number,
  hits: Record<string, unknown>[],
): Record<string, unknown> {
  return {
    report: {
      program: "blastp",
      results: {
        search: { query_id: queryId, query_len: queryLen, hits },
      },
    },
  };
}

/** A fully-specified HSP, so alignment tests do not depend on parser output. */
function hspOf(overrides: Partial<BlastHsp>): BlastHsp {
  return {
    num: 1,
    bitScore: 50,
    score: 100,
    evalue: 0,
    identity: 10,
    positive: 10,
    gaps: 0,
    alignLength: 10,
    queryFrom: 1,
    queryTo: 10,
    hitFrom: 1,
    hitTo: 10,
    qseq: "MKTAYIAKQR",
    hseq: "MKTAYIAKQR",
    midline: "MKTAYIAKQR",
    ...overrides,
  };
}

/** `[start, end]` pairs of the lines that begin with `label`. */
function coordinatePairs(alignment: string, label: "Query" | "Sbjct") {
  return alignment
    .split("\n")
    .filter((line) => line.startsWith(label))
    .map((line) => {
      const match = /^\S+\s+(\d+)\s+\S+\s+(\d+)$/.exec(line);
      return match ? [Number(match[1]), Number(match[2])] : null;
    });
}

describe("parseBlastOutput", () => {
  it("derives a row per hit from the real sample", () => {
    const set = parseBlastOutput(sample, metadataEmpty);
    expect(set.queryCount).toBe(2);
    expect(set.hits).toHaveLength(6);
    expect(set.program).toBe("blastp");
    expect(set.queriesWithoutHits).toEqual([]);
    expect(set.hits[0]).toEqual(
      expect.objectContaining({
        queryId: "fig|1739254.3.peg.1665",
        subjectId: "fig|1033744.3.peg.357",
        isFeatureId: true,
        queryLength: 639,
        subjectLength: 639,
        identityPercent: 98.75,
        queryCoverPercent: 100,
        subjectCoverPercent: 100,
        bitScore: 1297.72,
        evalue: 0,
        genomeId: "1033744.3",
        taxonId: 1033744,
        product: null,
        genomeName: null,
      }),
    );
  });

  it("keeps the real HSP fields, with the midline untouched", () => {
    const [hsp] = parseBlastOutput(sample, null).hits[0].hsps;
    expect(hsp).toEqual(
      expect.objectContaining({
        num: 1,
        bitScore: 1297.72,
        score: 3357,
        evalue: 0,
        identity: 631,
        positive: 632,
        gaps: 0,
        alignLength: 639,
        queryFrom: 1,
        queryTo: 639,
        hitFrom: 1,
        hitTo: 639,
      }),
    );
    const rawMidline = sample[0].report.results.search.hits[0].hsps[0].midline;
    expect(hsp.midline).toBe(rawMidline);
    expect(hsp.midline).toContain(" ");
    expect(hsp.midline).toContain("+");
    expect(hsp.qseq).toHaveLength(639);
    expect(hsp.hseq).toHaveLength(639);
  });

  it("computes subject coverage below query coverage for a partial subject", () => {
    const hit = parseBlastOutput(sample, null).hits.find(
      (candidate) => candidate.queryId === "fig|729.2247.peg.1913",
    );
    expect(hit).toEqual(
      expect.objectContaining({
        identityPercent: 98.92,
        queryCoverPercent: 100,
        subjectCoverPercent: 43.66,
      }),
    );
  });

  it("uses a unique tab-joined key per row", () => {
    const { hits } = parseBlastOutput(sample, null);
    expect(hits[0].key).toBe("fig|1739254.3.peg.1665\tfig|1033744.3.peg.357");
    expect(new Set(hits.map((hit) => hit.key)).size).toBe(hits.length);
  });

  it("keeps rows unique when a query id and subject repeat", () => {
    const raw = [
      rawQuery("q", 10, [rawHit("fig|1.1.peg.1", [rawHsp()])]),
      rawQuery("q", 10, [rawHit("fig|1.1.peg.1", [rawHsp()])]),
    ];
    const { hits } = parseBlastOutput(raw, null);
    expect(hits.map((hit) => hit.key)).toEqual([
      "q\tfig|1.1.peg.1",
      "q\tfig|1.1.peg.1\t2",
    ]);
  });

  it.each([
    ["a missing query_id", undefined, "my seq"],
    ["an empty query_id", "", "my seq"],
    ["a query_id and a query_title", "q1", "q1"],
  ])(
    "names a query by its query_id and falls back to its query_title: %s",
    (_label, queryId, expected) => {
      /** A query whose search carries `query_title`, and `queryId` as `query_id` unless it is undefined. */
      const titled = (hits: Record<string, unknown>[]) => ({
        report: {
          program: "blastp",
          results: {
            search: {
              ...(queryId === undefined ? {} : { query_id: queryId }),
              query_title: "my seq",
              query_len: 10,
              hits,
            },
          },
        },
      });
      const set = parseBlastOutput(
        [titled([rawHit("contig_7", [rawHsp()])]), titled([])],
        null,
      );

      expect(set.hits[0]).toEqual(
        expect.objectContaining({
          queryId: expected,
          key: `${expected}\tcontig_7`,
        }),
      );
      expect(set.queriesWithoutHits).toEqual([expected]);
    },
  );

  it("uses metadata for product and genome name when it has the hit, and keeps the genome id the fig| id gives", () => {
    const set = parseBlastOutput(sample, {
      "fig|1033744.3.peg.357": {
        function: "Elongation factor 4",
        genome_name: "Streptococcus sp.",
        genome_id: "9999.9",
      },
    });
    expect(set.hits[0]).toEqual(
      expect.objectContaining({
        product: "Elongation factor 4",
        genomeName: "Streptococcus sp.",
        genomeId: "1033744.3",
      }),
    );
    expect(set.hits[1]).toEqual(
      expect.objectContaining({ product: null, genomeName: null }),
    );
  });

  it("does not read inherited object properties as metadata", () => {
    const prototype: Record<string, BlastHitMetadata> = {
      contig_7: {
        function: "inherited",
        genome_name: "Inherited genome",
        genome_id: "9.9",
      },
    };
    const inherited = Object.create(prototype) as Record<
      string,
      BlastHitMetadata
    >;
    const raw = [rawQuery("q", 10, [rawHit("contig_7", [rawHsp()])])];
    const [hit] = parseBlastOutput(raw, inherited).hits;

    expect(hit).toEqual(
      expect.objectContaining({
        product: null,
        genomeName: null,
        genomeId: null,
      }),
    );
  });

  it("treats null and {} metadata the same", () => {
    expect(parseBlastOutput(sample, null)).toEqual(
      parseBlastOutput(sample, metadataEmpty),
    );
  });

  it("takes the genome id from metadata when the subject is not a fig id", () => {
    const raw = [rawQuery("q", 10, [rawHit("NP_000001.1", [rawHsp()])])];
    const set = parseBlastOutput(raw, { "NP_000001.1": { genome_id: "9606.1" } });
    expect(set.hits[0].genomeId).toBe("9606.1");
  });

  it("genomeIdFromFigId parses fig ids and rejects everything else", () => {
    expect(genomeIdFromFigId("fig|1033744.3.peg.357")).toBe("1033744.3");
    expect(genomeIdFromFigId("fig|1314.192.peg.1098")).toBe("1314.192");
    expect(genomeIdFromFigId("NC_000913.3")).toBeNull();
    expect(genomeIdFromFigId("fig|notagenome")).toBeNull();
    // A genome id alone, with no feature part after it, is not a feature id.
    expect(genomeIdFromFigId("fig|1033744.3")).toBeNull();
    expect(genomeIdFromFigId("")).toBeNull();
  });

  it("lists queries that have no hits and skips hits with no HSPs", () => {
    const clone = structuredClone(sample);
    clone[1].report.results.search.hits = [];
    clone[0].report.results.search.hits[1].hsps = [];
    const set = parseBlastOutput(clone, null);
    expect(set.queryCount).toBe(2);
    expect(set.queriesWithoutHits).toEqual(["fig|729.2247.peg.1913"]);
    expect(set.hits.map((hit) => hit.subjectId)).toEqual([
      "fig|1033744.3.peg.357",
      "fig|1339252.3.peg.1662",
    ]);
  });

  it("lists a query whose only hits have no HSPs as having no hits", () => {
    const raw = [rawQuery("q", 10, [rawHit("fig|1.1.peg.1", [])])];
    const set = parseBlastOutput(raw, null);
    expect(set.hits).toEqual([]);
    expect(set.queriesWithoutHits).toEqual(["q"]);
  });

  it("rejects non-array input with the real reason", () => {
    expect(() => parseBlastOutput({ foo: 1 }, null)).toThrow(
      /not a BLAST result list/,
    );
    expect(() => parseBlastOutput(null, null)).toThrow(/not a BLAST result list/);
  });

  it("rejects a query with no results.search section", () => {
    expect(() => parseBlastOutput([{ report: {} }], null)).toThrow(
      /no results\.search section/,
    );
    expect(() => parseBlastOutput(["nope"], null)).toThrow(
      /no results\.search section/,
    );
  });

  it("rejects an HSP with no E value instead of reading it as a perfect 0", () => {
    const clone = structuredClone(sample);
    const hsp: Record<string, unknown> = clone[0].report.results.search.hits[0].hsps[0];
    delete hsp.evalue;
    expect(() => parseBlastOutput(clone, null)).toThrow(
      "blast_out.json has an HSP with no E value or bit score (query fig|1739254.3.peg.1665, subject fig|1033744.3.peg.357)",
    );
  });

  it.each([
    ["a missing bit score", { bit_score: undefined }],
    ["a non-numeric E value", { evalue: "n/a" }],
    ["an empty-string E value", { evalue: "" }],
    ["a blank E value", { evalue: "  " }],
    ["an infinite bit score", { bit_score: Number.POSITIVE_INFINITY }],
  ])("rejects an HSP with %s", (_label, overrides) => {
    const raw = [rawQuery("q", 10, [rawHit("contig_7", [rawHsp(overrides)])])];
    expect(() => parseBlastOutput(raw, null)).toThrow(
      "blast_out.json has an HSP with no E value or bit score (query q, subject contig_7)",
    );
  });

  it("reads numbers that were written as numeric strings", () => {
    const raw = [
      rawQuery("q", 10, [
        rawHit(
          "contig_7",
          [
            rawHsp({
              bit_score: "90.5",
              evalue: "1e-20",
              identity: "9",
              align_len: "10",
              query_from: "1",
              query_to: "10",
              hit_from: "1",
              hit_to: "10",
            }),
          ],
          { len: "200" },
        ),
      ]),
    ];
    const [hit] = parseBlastOutput(raw, null).hits;
    expect(hit).toEqual(
      expect.objectContaining({
        bitScore: 90.5,
        evalue: 1e-20,
        identityPercent: 90,
        queryCoverPercent: 100,
        subjectLength: 200,
        subjectCoverPercent: 5,
      }),
    );
  });

  it("reports 0 % for a zero length instead of dividing by it", () => {
    const raw = [
      rawQuery("q", 0, [
        rawHit("contig_7", [rawHsp({ identity: 8, align_len: 0 })], { len: 0 }),
      ]),
    ];
    const [hit] = parseBlastOutput(raw, null).hits;
    expect(hit).toEqual(
      expect.objectContaining({
        identityPercent: 0,
        queryCoverPercent: 0,
        subjectCoverPercent: 0,
      }),
    );
  });

  it("rejects a hit that carries no subject id", () => {
    const raw = [rawQuery("q", 10, [{ num: 1, len: 5, hsps: [rawHsp()] }])];
    expect(() => parseBlastOutput(raw, null)).toThrow(/no subject id/);
  });

  it("names a subject by its accession when the description has no usable id", () => {
    const raw = [
      rawQuery("q", 10, [
        rawHit("unused", [rawHsp()], {
          description: [{ id: "", accession: "NP_000001.1", title: "", taxid: 0 }],
        }),
      ]),
    ];
    const [hit] = parseBlastOutput(raw, null).hits;
    expect(hit).toEqual(
      expect.objectContaining({
        subjectId: "NP_000001.1",
        key: "q\tNP_000001.1",
        isFeatureId: false,
      }),
    );
  });

  it("skips an HSP entry that is not an object, and a hit that has only such entries", () => {
    const raw = [
      rawQuery("q", 10, [
        rawHit("contig_7", [], {
          hsps: [null, "junk", [], rawHsp({ num: 2 })],
        }),
        rawHit("contig_8", [], { hsps: [null] }),
      ]),
    ];
    const set = parseBlastOutput(raw, null);
    expect(set.hits.map((hit) => hit.subjectId)).toEqual(["contig_7"]);
    expect(set.hits[0].hsps.map((hsp) => hsp.num)).toEqual([2]);
  });

  it("keeps a non-fig subject id (custom FASTA database) with isFeatureId false and genomeId null", () => {
    const raw = [rawQuery("q", 10, [rawHit("contig_7", [rawHsp()])])];
    const [hit] = parseBlastOutput(raw, null).hits;
    expect(hit).toEqual(
      expect.objectContaining({
        subjectId: "contig_7",
        isFeatureId: false,
        genomeId: null,
        taxonId: null,
      }),
    );
  });

  it("computes coverage on a reverse-strand hit using absolute spans", () => {
    const raw = [
      rawQuery("q", 100, [
        rawHit(
          "contig_7",
          [
            rawHsp({
              identity: 90,
              align_len: 100,
              query_from: 1,
              query_to: 100,
              hit_from: 104,
              hit_to: 5,
            }),
          ],
          { len: 200 },
        ),
      ]),
    ];
    const [hit] = parseBlastOutput(raw, null).hits;
    expect(hit).toEqual(
      expect.objectContaining({
        identityPercent: 90,
        queryCoverPercent: 100,
        subjectCoverPercent: 50,
      }),
    );
  });

  describe("covers over every HSP", () => {
    function coversOf(
      hsps: Record<string, unknown>[],
      queryLen = 100,
      subjectLen = 200,
    ) {
      const raw = [
        rawQuery("q", queryLen, [rawHit("contig_7", hsps, { len: subjectLen })]),
      ];
      const [hit] = parseBlastOutput(raw, null).hits;
      return {
        query: hit.queryCoverPercent,
        subject: hit.subjectCoverPercent,
      };
    }

    it("adds two disjoint HSPs together, keeping the best HSP's identity", () => {
      const raw = [
        rawQuery("q", 100, [
          rawHit(
            "contig_7",
            [
              rawHsp({ bit_score: 90, identity: 9, align_len: 10, query_from: 1, query_to: 30, hit_from: 1, hit_to: 30 }),
              rawHsp({ bit_score: 40, identity: 5, align_len: 10, query_from: 61, query_to: 80, hit_from: 101, hit_to: 120 }),
            ],
            { len: 200 },
          ),
        ]),
      ];
      const [hit] = parseBlastOutput(raw, null).hits;
      expect(hit).toEqual(
        expect.objectContaining({
          queryCoverPercent: 50,
          subjectCoverPercent: 25,
          identityPercent: 90,
          bitScore: 90,
        }),
      );
    });

    it("counts the positions two overlapping HSPs share once", () => {
      expect(
        coversOf([
          rawHsp({ query_from: 1, query_to: 40, hit_from: 1, hit_to: 40 }),
          rawHsp({ query_from: 31, query_to: 60, hit_from: 41, hit_to: 50 }),
        ]),
      ).toEqual({ query: 60, subject: 25 });
    });

    it("merges an HSP that starts right after another without counting a gap", () => {
      expect(
        coversOf([
          rawHsp({ query_from: 1, query_to: 10, hit_from: 1, hit_to: 10 }),
          rawHsp({ query_from: 11, query_to: 20, hit_from: 11, hit_to: 20 }),
          rawHsp({ query_from: 5, query_to: 8, hit_from: 5, hit_to: 8 }),
        ]),
      ).toEqual({ query: 20, subject: 10 });
    });

    it("reads reverse-strand ranges, which count down, as their absolute span", () => {
      expect(
        coversOf([
          rawHsp({ query_from: 1, query_to: 20, hit_from: 120, hit_to: 101 }),
          rawHsp({ query_from: 41, query_to: 60, hit_from: 110, hit_to: 91 }),
        ]),
      ).toEqual({ query: 40, subject: 15 });
    });

    it("clips a range past the sequence's end to its length", () => {
      expect(
        coversOf([
          rawHsp({ query_from: 91, query_to: 110, hit_from: 1, hit_to: 10 }),
        ]),
      ).toEqual({ query: 10, subject: 5 });
    });

    it("keeps a single HSP's covers as its own span", () => {
      expect(
        coversOf([
          rawHsp({ query_from: 11, query_to: 35, hit_from: 51, hit_to: 100 }),
        ]),
      ).toEqual({ query: 25, subject: 25 });
    });
  });

  it("summarises a hit by its best-scoring HSP and keeps every HSP", () => {
    const raw = [
      rawQuery("q", 100, [
        rawHit("contig_7", [
          rawHsp({ num: 1, bit_score: 40, evalue: 1e-4, identity: 5, align_len: 10 }),
          rawHsp({ num: 2, bit_score: 90, evalue: 1e-20, identity: 9, align_len: 10 }),
        ]),
      ]),
    ];
    const [hit] = parseBlastOutput(raw, null).hits;
    expect(hit.bitScore).toBe(90);
    expect(hit.evalue).toBe(1e-20);
    expect(hit.identityPercent).toBe(90);
    expect(hit.hsps.map((hsp) => hsp.num)).toEqual([1, 2]);
  });

  it("summarises a hit by its first HSP when two HSPs tie on bit score", () => {
    const raw = [
      rawQuery("q", 100, [
        rawHit("contig_7", [
          rawHsp({ num: 1, bit_score: 60, evalue: 1e-9, identity: 5, align_len: 10 }),
          rawHsp({ num: 2, bit_score: 60, evalue: 1e-30, identity: 9, align_len: 10 }),
        ]),
      ]),
    ];
    const [hit] = parseBlastOutput(raw, null).hits;
    expect(hit.bitScore).toBe(60);
    expect(hit.evalue).toBe(1e-9);
    expect(hit.identityPercent).toBe(50);
  });

  it("reports no positives when the program does not emit them", () => {
    const { positive: _positive, ...withoutPositive } = rawHsp();
    const raw = [rawQuery("q", 10, [rawHit("contig_7", [withoutPositive])])];
    expect(parseBlastOutput(raw, null).hits[0].hsps[0].positive).toBeNull();
  });

  it("keeps a reported 0 for positives", () => {
    const raw = [
      rawQuery("q", 10, [rawHit("contig_7", [rawHsp({ positive: 0 })])]),
    ];
    expect(parseBlastOutput(raw, null).hits[0].hsps[0].positive).toBe(0);
  });

  it("reports a null program when the report names none", () => {
    const raw = [
      { report: { results: { search: { query_id: "q", query_len: 1, hits: [] } } } },
    ];
    expect(parseBlastOutput(raw, null).program).toBeNull();
  });

  it("takes the program from the first report", () => {
    const second = rawQuery("q2", 10, []);
    (second.report as { program: string }).program = "blastn";
    expect(
      parseBlastOutput([rawQuery("q1", 10, []), second], null).program,
    ).toBe("blastp");
  });

  it("lists a query whose search has no hits array as having no hits", () => {
    const search = (queryId: string, extra: Record<string, unknown>) => ({
      report: {
        program: "blastp",
        results: { search: { query_id: queryId, query_len: 10, ...extra } },
      },
    });
    const set = parseBlastOutput(
      [search("q1", {}), search("q2", { hits: "none" })],
      null,
    );
    expect(set.hits).toEqual([]);
    expect(set.queriesWithoutHits).toEqual(["q1", "q2"]);
  });

  it("returns an empty result for an empty list", () => {
    expect(parseBlastOutput([], null)).toEqual({
      hits: [],
      queriesWithoutHits: [],
      queryCount: 0,
      program: null,
    });
  });
});

describe("formatEvalue", () => {
  it("shows an exact 0 as '0' and others in exponent form", () => {
    expect(formatEvalue(0)).toBe("0");
    expect(formatEvalue(1e-40)).toBe("1.00e-40");
    expect(formatEvalue(0.0001)).toBe("1.00e-4");
  });
});

describe("formatAlignment", () => {
  it("formats 60-column blocks with 1-based coordinates", () => {
    const out = formatAlignment(
      hspOf({
        qseq: "MKTAYIAKQR",
        hseq: "MKTAYIAKQR",
        midline: "MKTAYIAKQR",
        queryFrom: 1,
        queryTo: 10,
        hitFrom: 5,
        hitTo: 14,
      }),
    );
    expect(out).toBe(
      [
        "Query  1   MKTAYIAKQR  10",
        "           MKTAYIAKQR",
        "Sbjct  5   MKTAYIAKQR  14",
      ].join("\n"),
    );
  });

  it("keeps the real midline's spaces and '+' and splits a 279-residue real hit into 5 blocks", () => {
    const hit = parseBlastOutput(sample, null).hits.find(
      (candidate) => candidate.queryId === "fig|729.2247.peg.1913",
    );
    const hsp = hit?.hsps[0];
    if (!hsp) throw new Error("fixture hit has no HSP");
    const lines = formatAlignment(hsp).split("\n");
    expect(lines.filter((line) => line.startsWith("Query"))).toHaveLength(5);
    expect(lines.filter((line) => line.startsWith("Sbjct"))).toHaveLength(5);
    expect(lines.some((line) => line.includes("+"))).toBe(true);
  });

  it("separates blocks with one blank line and lines the coordinates up", () => {
    const hit = parseBlastOutput(sample, null).hits.find(
      (candidate) => candidate.queryId === "fig|729.2247.peg.1913",
    );
    const hsp = hit?.hsps[0];
    if (!hsp) throw new Error("fixture hit has no HSP");
    const lines = formatAlignment(hsp).split("\n");
    // Four lines per block (query, midline, subject, blank); no trailing blank.
    expect(lines).toHaveLength(5 * 4 - 1);
    expect(lines[3]).toBe("");
    expect(lines[lines.length - 1]).toMatch(/^Sbjct/);
    // The widest start is 241, so every start is padded to 3 columns:
    // "Query" + 2 spaces + "1" padded to 3 + 3 spaces = 13 columns before the
    // residues.
    expect(lines[0]).toMatch(/^Query {2}1 {5}\S/);
    expect(coordinatePairs(lines.join("\n"), "Query")).toEqual([
      [1, 60],
      [61, 120],
      [121, 180],
      [181, 240],
      [241, 279],
    ]);
    expect(coordinatePairs(lines.join("\n"), "Sbjct")).toEqual([
      [1, 60],
      [61, 120],
      [121, 180],
      [181, 240],
      [241, 279],
    ]);
    // Re-assembling the midline rows gives back the stored midline exactly,
    // spaces and "+" included.
    const midlineRows = [1, 5, 9, 13, 17].map((index) => lines[index].slice(13));
    expect(midlineRows.join("")).toBe(hsp.midline);
  });

  it("does not advance a coordinate across a gap", () => {
    const out = formatAlignment(
      hspOf({
        qseq: "MKTAY",
        hseq: "MK-AY",
        midline: "MK AY",
        queryFrom: 1,
        queryTo: 5,
        hitFrom: 10,
        hitTo: 13,
      }),
    );
    expect(out).toBe(
      [
        "Query  1    MKTAY  5",
        "            MK AY",
        "Sbjct  10   MK-AY  13",
      ].join("\n"),
    );
  });

  it("carries the coordinate across blocks that contain a gap", () => {
    const out = formatAlignment(
      hspOf({
        qseq: "MKTAY",
        hseq: "MK-AY",
        midline: "MK AY",
        queryFrom: 1,
        queryTo: 5,
        hitFrom: 10,
        hitTo: 13,
      }),
      3,
    );
    // Block one is "MK-" (subject 10-11), block two "AY" (subject 12-13).
    expect(coordinatePairs(out, "Sbjct")).toEqual([
      [10, 11],
      [12, 13],
    ]);
    expect(coordinatePairs(out, "Query")).toEqual([
      [1, 3],
      [4, 5],
    ]);
  });

  it("shows the last residue seen for a block that is all gaps in one sequence", () => {
    const out = formatAlignment(
      hspOf({
        qseq: "MKTAYIAY",
        hseq: "MK----AY",
        midline: "MK    AY",
        queryFrom: 1,
        queryTo: 8,
        hitFrom: 10,
        hitTo: 13,
      }),
      2,
    );
    expect(coordinatePairs(out, "Sbjct")).toEqual([
      [10, 11],
      [11, 11],
      [11, 11],
      [12, 13],
    ]);
    expect(coordinatePairs(out, "Query")).toEqual([
      [1, 2],
      [3, 4],
      [5, 6],
      [7, 8],
    ]);
  });

  it("counts subject coordinates down on a reverse-strand hit (hitFrom > hitTo)", () => {
    const out = formatAlignment(
      hspOf({
        qseq: "MKTAYIAKQR",
        hseq: "MKTAYIAKQR",
        midline: "MKTAYIAKQR",
        queryFrom: 1,
        queryTo: 10,
        hitFrom: 104,
        hitTo: 95,
      }),
      4,
    );
    expect(coordinatePairs(out, "Sbjct")).toEqual([
      [104, 101],
      [100, 97],
      [96, 95],
    ]);
    expect(coordinatePairs(out, "Query")).toEqual([
      [1, 4],
      [5, 8],
      [9, 10],
    ]);
  });

  it("steps by three when a coordinate spans a translated sequence", () => {
    // blastx: three nucleotides per query residue; the subject is protein.
    const forward = formatAlignment(
      hspOf({
        qseq: "MKTAY",
        hseq: "MKTAY",
        midline: "MKTAY",
        queryFrom: 1,
        queryTo: 15,
        hitFrom: 7,
        hitTo: 11,
      }),
      3,
    );
    expect(coordinatePairs(forward, "Query")).toEqual([
      [1, 9],
      [10, 15],
    ]);
    expect(coordinatePairs(forward, "Sbjct")).toEqual([
      [7, 9],
      [10, 11],
    ]);
    // Negative frame: the query counts down.
    const reverse = formatAlignment(
      hspOf({
        qseq: "MKTAY",
        hseq: "MKTAY",
        midline: "MKTAY",
        queryFrom: 15,
        queryTo: 1,
        hitFrom: 7,
        hitTo: 11,
      }),
      3,
    );
    expect(coordinatePairs(reverse, "Query")).toEqual([
      [15, 7],
      [6, 1],
    ]);
  });

  it("returns an empty string for an HSP with no alignment", () => {
    expect(formatAlignment(hspOf({ qseq: "", hseq: "", midline: "" }))).toBe("");
  });
});

/**
 * The hit table download's columns, in file order: legacy's list (Genome,
 * Genome ID, RefSeq locus tag, Gene, Product) behind the Query and Subject IDs,
 * then the BLAST columns, then the first HSP's subject coordinates.
 */
const exportHeader = [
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

const exportDetail: BlastHitDetail = {
  featureId: "1033744.3.CDS.357",
  genomeId: "1033744.3",
  genomeName: "Escherichia coli K-12",
  product: "DNA polymerase III subunit beta",
  gene: "dnaN",
  refseqLocusTag: "b3701",
};

/** A hit with two HSPs: the first starts the subject at 5, the second (the best by bit score) at 100. */
function twoHspHit(base: BlastHit): BlastHit {
  return {
    ...base,
    hsps: [
      hspOf({ num: 1, bitScore: 80, alignLength: 46, hitFrom: 5, hitTo: 50 }),
      hspOf({ num: 2, bitScore: 900, alignLength: 101, hitFrom: 200, hitTo: 100 }),
    ],
  };
}

const noHitDetails: ReadonlyMap<string, BlastHitDetail> = new Map();

/** The hit table's Text file, every column (`hitTableText` as the rail's Download tile writes it). */
function tsvOf(
  hits: readonly BlastHit[],
  details: ReadonlyMap<string, BlastHitDetail> = noHitDetails,
): string {
  return hitTableText(hits, details, "tsv");
}

/** The same table as CSV. */
function csvOf(
  hits: readonly BlastHit[],
  details: ReadonlyMap<string, BlastHitDetail> = noHitDetails,
): string {
  return hitTableText(hits, details, "csv");
}

describe("hitTableText as Text", () => {
  function firstHit(): BlastHit {
    return parseBlastOutput(sample, null).hits[0];
  }

  it("writes a header row and one tab-separated row per hit", () => {
    const hits = parseBlastOutput(sample, null).hits;
    const lines = tsvOf(hits).split("\n");
    expect(lines).toHaveLength(hits.length + 2); // header, rows, trailing newline
    expect(lines[lines.length - 1]).toBe("");
    const header = lines[0].split("\t");
    expect(header).toEqual(exportHeader);
    expect(lines[1].split("\t")).toEqual([
      "fig|1739254.3.peg.1665",
      "fig|1033744.3.peg.357",
      "",
      "1033744.3",
      "",
      "",
      "",
      "639",
      "639",
      "98.75",
      "100",
      "100",
      "1297.72",
      "0",
      "1",
      "639",
    ]);
    for (const line of lines.slice(0, -1)) {
      expect(line.split("\t")).toHaveLength(header.length);
    }
  });

  it("writes the lookup's gene and RefSeq locus tag, and leaves them blank for a hit the lookup did not know", () => {
    const [known, unknown] = parseBlastOutput(sample, null).hits;
    const details = new Map([[known.subjectId, exportDetail]]);
    const lines = tsvOf([known, unknown], details).split("\n");

    const read = (line: string) => {
      const cells = line.split("\t");
      return {
        refseq: cells[exportHeader.indexOf("RefSeq locus tag")],
        gene: cells[exportHeader.indexOf("Gene")],
      };
    };
    expect(read(lines[1])).toEqual({ refseq: "b3701", gene: "dnaN" });
    expect(read(lines[2])).toEqual({ refseq: "", gene: "" });
  });

  it("writes the alignment length and the subject coordinates of the first HSP, not the best one, as BLAST wrote them, and blanks for a hit with no HSPs", () => {
    const hit = twoHspHit(firstHit());
    const [, cells, blankCells] = tsvOf([hit, { ...firstHit(), hsps: [] }])
      .split("\n")
      .map((line) => line.split("\t"));

    expect(cells[exportHeader.indexOf("Alignment length")]).toBe("46");
    expect(cells[exportHeader.indexOf("Hit from")]).toBe("5");
    expect(cells[exportHeader.indexOf("Hit to")]).toBe("50");
    // The summary columns still come from the best HSP.
    expect(cells[exportHeader.indexOf("Bit score")]).toBe(String(firstHit().bitScore));
    for (const name of ["Alignment length", "Hit from", "Hit to"]) {
      expect(blankCells[exportHeader.indexOf(name)]).toBe("");
    }
  });

  it("writes a reverse-strand hit's coordinates counting down, unsorted", () => {
    const hit: BlastHit = {
      ...firstHit(),
      hsps: [hspOf({ hitFrom: 700, hitTo: 62 })],
    };
    const cells = tsvOf([hit]).split("\n")[1].split("\t");

    expect(cells[exportHeader.indexOf("Hit from")]).toBe("700");
    expect(cells[exportHeader.indexOf("Hit to")]).toBe("62");
  });

  it("writes only the header for no hits", () => {
    expect(tsvOf([]).split("\n")).toEqual([
      exportHeader.join("\t"),
      "",
    ]);
  });

  it("escapes tabs and newlines so one hit stays one row", () => {
    const hit: BlastHit = {
      ...firstHit(),
      product: "Elongation\tfactor 4\r\nsecond line\nthird",
      genomeName: "Strepto\tcoccus",
    };
    const details = new Map([
      [hit.subjectId, { ...exportDetail, gene: "ef\ttu\nx" }],
    ]);
    const lines = tsvOf([hit], details).split("\n");
    expect(lines).toHaveLength(3);
    const cells = lines[1].split("\t");
    expect(cells).toHaveLength(exportHeader.length);
    expect(cells[exportHeader.indexOf("Genome name")]).toBe("Strepto coccus");
    expect(cells[exportHeader.indexOf("Product")]).toBe(
      "Elongation factor 4 second line third",
    );
    expect(cells[exportHeader.indexOf("Gene")]).toBe("ef tu x");
  });

  it("writes an e-value other than 0 in exponent form", () => {
    const hit: BlastHit = { ...firstHit(), evalue: 1e-40 };
    const cells = tsvOf([hit]).split("\n")[1].split("\t");
    expect(cells[exportHeader.indexOf("E-value")]).toBe("1.00e-40");
  });
});

describe("hitTableText as CSV", () => {
  function firstHit(): BlastHit {
    return parseBlastOutput(sample, null).hits[0];
  }

  /** Splits one CSV line whose every cell is quoted. */
  function cellsOf(line: string): string[] {
    return line
      .slice(1, -1)
      .split('","')
      .map((cell) => cell.replaceAll('""', '"'));
  }

  it("writes the TSV's header and cells, comma-separated and quoted, with a closing newline", () => {
    const hits = parseBlastOutput(sample, null).hits;
    const details = new Map(
      hits.map((hit) => [hit.subjectId, exportDetail] as const),
    );
    const csvLines = csvOf(hits, details).split("\n");
    const tsvLines = tsvOf(hits, details).split("\n");

    expect(csvLines).toHaveLength(tsvLines.length);
    expect(csvLines[csvLines.length - 1]).toBe("");
    csvLines.slice(0, -1).forEach((line, index) => {
      expect(cellsOf(line)).toEqual(tsvLines[index].split("\t"));
    });
  });

  it("writes the same columns in the same order as the text file, quoted, for one hit", () => {
    const hit: BlastHit = {
      ...firstHit(),
      genomeName: exportDetail.genomeName,
      product: exportDetail.product,
    };
    const details = new Map([[hit.subjectId, exportDetail]]);

    expect(csvOf([hit], details)).toBe(
      [
        exportHeader.map((name) => `"${name}"`).join(","),
        [
          "fig|1739254.3.peg.1665",
          "fig|1033744.3.peg.357",
          "Escherichia coli K-12",
          "1033744.3",
          "b3701",
          "dnaN",
          "DNA polymerase III subunit beta",
          "639",
          "639",
          "98.75",
          "100",
          "100",
          "1297.72",
          "0",
          "1",
          "639",
        ]
          .map((cell) => `"${cell}"`)
          .join(","),
        "",
      ].join("\n"),
    );
  });

  it("keeps a comma, a quote and a tab inside their cell, and a line break off the row", () => {
    const hit: BlastHit = {
      ...firstHit(),
      product: 'DNA "pol", III\tbeta\r\nsecond line',
    };
    const lines = csvOf([hit]).split("\n");

    expect(lines).toHaveLength(3);
    expect(cellsOf(lines[1])).toHaveLength(exportHeader.length);
    // The raw cell: a quote is doubled, a comma stays inside the quotes, a tab stays, the line break is a space.
    expect(lines[1]).toContain('"DNA ""pol"", III\tbeta second line"');
  });

  it("quotes a gene and a locus tag that carry a comma or a quote", () => {
    const hit = firstHit();
    const details = new Map([
      [hit.subjectId, { ...exportDetail, gene: 'a,"b"', refseqLocusTag: "x,y" }],
    ]);
    const line = csvOf([hit], details).split("\n")[1];

    // RefSeq locus tag, then Gene, as raw cells.
    expect(line).toContain('"x,y","a,""b"""');
    expect(cellsOf(line)).toHaveLength(exportHeader.length);
  });

  it("writes the first HSP's alignment length and subject coordinates", () => {
    const cells = cellsOf(
      csvOf([twoHspHit(firstHit())]).split("\n")[1],
    );

    expect(cells[exportHeader.indexOf("Alignment length")]).toBe("46");
    expect(cells[exportHeader.indexOf("Hit from")]).toBe("5");
    expect(cells[exportHeader.indexOf("Hit to")]).toBe("50");
  });

  it.each(["=HYPERLINK(1)", "+1+1", "-2+3", "@SUM(A1)"])(
    "guards a cell that starts with %s so a spreadsheet does not run it as a formula",
    (product) => {
      const hit: BlastHit = { ...firstHit(), product };

      expect(
        cellsOf(csvOf([hit]).split("\n")[1])[exportHeader.indexOf("Product")],
      ).toBe(`'${product}`);
    },
  );
});

describe("hitTableText formula guard", () => {
  const formulas = ["=HYPERLINK(1)", "+1+1", "-2+3", "@SUM(A1)"];
  /** The columns a hit's text comes from: the lookup's names (other users' annotations) and the ids. */
  const textColumns = [
    "Query ID",
    "Subject ID",
    "Genome name",
    "RefSeq locus tag",
    "Gene",
    "Product",
  ];
  const formats = ["tsv", "csv"] as const;

  function firstHit(): BlastHit {
    return parseBlastOutput(sample, null).hits[0];
  }

  /** The one data row's cells, unquoted (a CSV cell is quoted, and these values hold no quote or comma). */
  function rowOf(
    format: "tsv" | "csv",
    hits: readonly BlastHit[],
    details: ReadonlyMap<string, BlastHitDetail>,
  ): string[] {
    const line = hitTableText(hits, details, format).split("\n")[1];
    return format === "tsv"
      ? line.split("\t")
      : line.slice(1, -1).split('","');
  }

  /** The first hit with `value` in `column`, and the lookup that goes with it (it is keyed by the hit's subject id). */
  function withText(column: string, value: string) {
    const hit: BlastHit = {
      ...firstHit(),
      ...(column === "Query ID" && { queryId: value }),
      ...(column === "Subject ID" && { subjectId: value }),
      ...(column === "Genome name" && { genomeName: value }),
      ...(column === "Product" && { product: value }),
    };
    const details = new Map([
      [
        hit.subjectId,
        {
          ...exportDetail,
          ...(column === "RefSeq locus tag" && { refseqLocusTag: value }),
          ...(column === "Gene" && { gene: value }),
        },
      ],
    ]);
    return { hit, details };
  }

  it.each(
    formats.flatMap((format) =>
      textColumns.flatMap((column) =>
        formulas.map((formula) => [format, column, formula] as const),
      ),
    ),
  )(
    "guards a %s %s cell that starts with %s, and no other cell",
    (format, column, formula) => {
      const plain = withText(column, "plain value");
      const formulaic = withText(column, formula);

      const cells = rowOf(format, [formulaic.hit], formulaic.details);
      const expected = rowOf(format, [plain.hit], plain.details);
      expected[exportHeader.indexOf(column)] = `'${formula}`;

      expect(cells).toEqual(expected);
    },
  );

  it.each(formats)(
    "leaves a %s value that only contains formula characters, and numbers, as they are",
    (format) => {
      const hit: BlastHit = {
        ...firstHit(),
        product: "alpha=beta-1+2@x",
        bitScore: -3.5,
      };

      const cells = rowOf(format, [hit], new Map());

      expect(cells[exportHeader.indexOf("Product")]).toBe("alpha=beta-1+2@x");
      // A negative number is a number, not a formula to defuse.
      expect(cells[exportHeader.indexOf("Bit score")]).toBe("-3.5");
      expect(cells[exportHeader.indexOf("Identity %")]).toBe(
        String(hit.identityPercent),
      );
    },
  );

  it("guards a CSV cell that starts with a tab, which the CSV keeps, and the Text file has already turned it into a space", () => {
    const hit: BlastHit = { ...firstHit(), product: "\t=1+1" };

    const [csvProduct, tsvProduct] = (["csv", "tsv"] as const).map(
      (format) => rowOf(format, [hit], new Map())[exportHeader.indexOf("Product")],
    );

    expect(csvProduct).toBe("'\t=1+1");
    expect(tsvProduct).toBe(" =1+1");
  });
});
