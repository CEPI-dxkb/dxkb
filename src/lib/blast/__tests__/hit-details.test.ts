import { maxRqlInValues, maxRqlLength, serializeInClause } from "@/lib/data-api/rql";
import { validateDataApiRequest } from "@/lib/data-api/validation";
import {
  applyHitDetails,
  hitDetailFields,
  hitDetailIdChunks,
  indexHitDetails,
  type BlastHitDetail,
} from "../hit-details";
import type { BlastHit } from "../types";

function hit(subjectId: string, overrides: Partial<BlastHit> = {}): BlastHit {
  return {
    key: `q1\t${subjectId}`,
    queryId: "q1",
    subjectId,
    queryLength: 100,
    subjectLength: 100,
    identityPercent: 99,
    queryCoverPercent: 100,
    subjectCoverPercent: 100,
    bitScore: 200,
    evalue: 0,
    taxonId: null,
    genomeId: null,
    product: null,
    genomeName: null,
    isFeatureId: subjectId.startsWith("fig|"),
    hsps: [],
    ...overrides,
  };
}

function figHits(count: number): BlastHit[] {
  return Array.from({ length: count }, (_, index) =>
    hit(`fig|1033744.3.peg.${String(index + 1)}`),
  );
}

function detail(overrides: Partial<BlastHitDetail> = {}): BlastHitDetail {
  return {
    featureId: "1033744.3.CDS.1",
    genomeId: "1033744.3",
    genomeName: "Escherichia coli K-12",
    product: "DNA polymerase III subunit beta",
    gene: "dnaN",
    refseqLocusTag: "b3701",
    ...overrides,
  };
}

describe("the Data API contract the lookup relies on", () => {
  it("writes a fig| id as one percent-encoded, unquoted in() value", () => {
    expect(
      serializeInClause("genome_feature", "patric_id", [
        "fig|1033744.3.peg.357",
      ]),
    ).toBe("in(patric_id,(fig%7C1033744.3.peg.357))");
  });

  it("lets the gateway accept an export of the lookup's fields filtered by patric_id", () => {
    const request = validateDataApiRequest("genome_feature", {
      operation: "export",
      rql: serializeInClause("genome_feature", "patric_id", [
        "fig|1033744.3.peg.357",
        "fig|596329.3.peg.454",
      ]),
      fields: hitDetailFields,
      limit: maxRqlInValues,
    });

    expect(request).toEqual(
      expect.objectContaining({
        rql: "in(patric_id,(fig%7C1033744.3.peg.357,fig%7C596329.3.peg.454))",
      }),
    );
  });
});

describe("the gateway's limits", () => {
  it("refuses 500 real-looking ids in one clause, because the RQL is past 8,000 characters", () => {
    const ids = figHits(maxRqlInValues).map((entry) => entry.subjectId);
    const rql = serializeInClause("genome_feature", "patric_id", ids);

    expect(rql.length).toBeGreaterThan(maxRqlLength);
    expect(() =>
      validateDataApiRequest("genome_feature", {
        operation: "export",
        rql,
        fields: ["patric_id"],
        limit: maxRqlInValues,
      }),
    ).toThrow(`expected string to have <=${String(maxRqlLength)} characters`);
  });
});

describe("hitDetailIdChunks", () => {
  it("lists each fig| subject id once, in hit order", () => {
    const hits = [
      hit("fig|1.1.peg.1"),
      hit("fig|2.1.peg.1"),
      hit("fig|1.1.peg.1", { key: "q2\tfig|1.1.peg.1", queryId: "q2" }),
    ];

    expect(hitDetailIdChunks(hits)).toEqual([
      ["fig|1.1.peg.1", "fig|2.1.peg.1"],
    ]);
  });

  it("never looks up a subject that is not a fig| id", () => {
    const hits = [hit("WP_000001.1"), hit("fig|1.1.peg.1"), hit("sp|P12345")];

    expect(hitDetailIdChunks(hits)).toEqual([["fig|1.1.peg.1"]]);
  });

  it("skips an id too long for any request to hold, instead of making a chunk the gateway would refuse", () => {
    const tooLong = `fig|${"x".repeat(maxRqlLength)}`;
    const hits = [hit("fig|1.1.peg.1"), hit(tooLong), hit("fig|1.1.peg.2")];

    const chunks = hitDetailIdChunks(hits);

    expect(chunks).toEqual([["fig|1.1.peg.1", "fig|1.1.peg.2"]]);
    expect(hitDetailIdChunks([hit(tooLong)])).toEqual([]);
  });

  it("has no chunk when there is nothing to look up", () => {
    expect(hitDetailIdChunks([])).toEqual([]);
    expect(hitDetailIdChunks([hit("WP_000001.1")])).toEqual([]);
  });

  it("splits at the Data API's in() value limit", () => {
    // Short ids, so the count limit is reached before the length limit.
    const hits = Array.from({ length: maxRqlInValues + 1 }, (_, index) =>
      hit(`fig|${String(index)}`),
    );

    const chunks = hitDetailIdChunks(hits);

    expect(chunks.map((chunk) => chunk.length)).toEqual([maxRqlInValues, 1]);
  });

  it("splits earlier when the in() clause would pass the gateway's RQL length limit: 600 real-looking ids make exactly two chunks, in hit order, each one the gateway accepts", () => {
    // Real ids are about 24 characters once encoded, so 500 of them are 12,000
    // characters of RQL, past the 8,000 the gateway accepts.
    const hits = figHits(600);

    const chunks = hitDetailIdChunks(hits);

    expect(chunks).toHaveLength(2);
    expect(chunks.flat()).toEqual(hits.map((entry) => entry.subjectId));
    for (const chunk of chunks) {
      const rql = serializeInClause("genome_feature", "patric_id", chunk);
      expect(rql.length).toBeLessThanOrEqual(maxRqlLength);
      expect(() =>
        validateDataApiRequest("genome_feature", {
          operation: "export",
          rql,
          fields: ["patric_id"],
          limit: maxRqlInValues,
        }),
      ).not.toThrow();
    }
  });

  describe("at the RQL length limit", () => {
    const filler = Array.from({ length: 100 }, (_, index) =>
      hit(`fig|1.1.peg.${String(100 + index)}`),
    );

    /** The filler plus one last long id, whose in() clause is `clauseLength` characters. */
    function fillerAndLastId(clauseLength: number) {
      const fillerIds = filler.map((entry) => entry.subjectId);
      const room =
        clauseLength -
        serializeInClause("genome_feature", "patric_id", fillerIds).length -
        1; // the comma before the last value
      // `fig|` becomes the six characters `fig%7C`; the rest of an `x` id is one character each.
      const last = hit(`fig|${"x".repeat(room - "fig%7C".length)}`);
      const clause = serializeInClause("genome_feature", "patric_id", [
        ...fillerIds,
        last.subjectId,
      ]);
      expect(clause).toHaveLength(clauseLength);
      return { hits: [...filler, last], lastId: last.subjectId, fillerIds };
    }

    it("keeps an id in the chunk when its clause reaches the limit exactly", () => {
      const { hits, lastId, fillerIds } = fillerAndLastId(maxRqlLength);

      expect(hitDetailIdChunks(hits)).toEqual([[...fillerIds, lastId]]);
    });

    it("starts a new chunk for an id that would take the clause one character past the limit", () => {
      const { hits, lastId, fillerIds } = fillerAndLastId(maxRqlLength + 1);

      expect(hitDetailIdChunks(hits)).toEqual([fillerIds, [lastId]]);
    });
  });
});

describe("hitDetailFields", () => {
  it("asks for the gene and the RefSeq locus tag besides the identifiers, genome and product", () => {
    expect(hitDetailFields).toEqual([
      "patric_id",
      "feature_id",
      "genome_id",
      "genome_name",
      "product",
      "gene",
      "refseq_locus_tag",
    ]);
  });
});

describe("indexHitDetails", () => {
  it("keys each row by its patric_id", () => {
    const details = indexHitDetails([
      {
        patric_id: "fig|1033744.3.peg.357",
        feature_id: "1033744.3.CDS.357",
        genome_id: "1033744.3",
        genome_name: "Escherichia coli K-12",
        product: "DNA polymerase III subunit beta",
        gene: "dnaN",
        refseq_locus_tag: "b3701",
      },
    ]);

    expect(details.get("fig|1033744.3.peg.357")).toEqual({
      featureId: "1033744.3.CDS.357",
      genomeId: "1033744.3",
      genomeName: "Escherichia coli K-12",
      product: "DNA polymerase III subunit beta",
      gene: "dnaN",
      refseqLocusTag: "b3701",
    });
  });

  it("skips a row with no patric_id", () => {
    const details = indexHitDetails([
      { feature_id: "1.1.CDS.1", genome_id: "1.1" },
      { patric_id: "", feature_id: "1.1.CDS.2" },
    ]);

    expect(details.size).toBe(0);
  });

  it("keeps the first row of a repeated patric_id", () => {
    const details = indexHitDetails([
      { patric_id: "fig|1.1.peg.1", feature_id: "first", product: "A" },
      { patric_id: "fig|1.1.peg.1", feature_id: "second", product: "B" },
    ]);

    expect(details.get("fig|1.1.peg.1")?.featureId).toBe("first");
  });

  it("reads absent or empty fields as null, and never passes the patric_id off as a feature_id", () => {
    const details = indexHitDetails([
      {
        patric_id: "fig|1.1.peg.1",
        genome_name: "",
        product: 5,
        gene: " ",
        refseq_locus_tag: 7,
      },
    ]);

    expect(details.get("fig|1.1.peg.1")).toEqual({
      featureId: null,
      genomeId: null,
      genomeName: null,
      product: null,
      gene: null,
      refseqLocusTag: null,
    });
  });

  it("reads an empty or non-scalar feature_id as null", () => {
    const details = indexHitDetails([
      { patric_id: "fig|1.1.peg.1", feature_id: "" },
      { patric_id: "fig|1.1.peg.2", feature_id: null },
      { patric_id: "fig|1.1.peg.3", feature_id: ["a"] },
    ]);

    expect(details.get("fig|1.1.peg.1")?.featureId).toBeNull();
    expect(details.get("fig|1.1.peg.2")?.featureId).toBeNull();
    expect(details.get("fig|1.1.peg.3")?.featureId).toBeNull();
  });

  it("reads gene and refseq_locus_tag as text", () => {
    const details = indexHitDetails([
      { patric_id: "fig|1.1.peg.1", gene: "dnaN", refseq_locus_tag: "b3701" },
      { patric_id: "fig|1.1.peg.2", gene: "recF" },
    ]);

    expect(details.get("fig|1.1.peg.1")).toEqual(
      expect.objectContaining({ gene: "dnaN", refseqLocusTag: "b3701" }),
    );
    expect(details.get("fig|1.1.peg.2")).toEqual(
      expect.objectContaining({ gene: "recF", refseqLocusTag: null }),
    );
  });

  it("accepts a numeric feature_id", () => {
    const details = indexHitDetails([
      { patric_id: "fig|1.1.peg.1", feature_id: 12345 },
    ]);

    expect(details.get("fig|1.1.peg.1")?.featureId).toBe("12345");
  });

  it("drops the Data API's 'undefined <feature type>' placeholder product", () => {
    const details = indexHitDetails([
      { patric_id: "fig|1.1.peg.1", product: "undefined CDS" },
      { patric_id: "fig|1.1.peg.2", product: "Undefined function" },
    ]);

    expect(details.get("fig|1.1.peg.1")?.product).toBeNull();
    expect(details.get("fig|1.1.peg.2")?.product).toBe("Undefined function");
  });
});

describe("applyHitDetails", () => {
  it("fills product, genome name and genome id from the lookup", () => {
    const hits = [hit("fig|1033744.3.peg.357")];
    const details = new Map([["fig|1033744.3.peg.357", detail()]]);

    const [applied] = applyHitDetails(hits, details);

    expect(applied).toEqual(
      expect.objectContaining({
        product: "DNA polymerase III subunit beta",
        genomeName: "Escherichia coli K-12",
        genomeId: "1033744.3",
      }),
    );
  });

  it("never overwrites a value the job's metadata gave", () => {
    const hits = [
      hit("fig|1033744.3.peg.357", {
        product: "from metadata",
        genomeName: "Metadata genome",
        genomeId: "9999.9",
      }),
    ];
    const details = new Map([["fig|1033744.3.peg.357", detail()]]);

    const [applied] = applyHitDetails(hits, details);

    expect(applied).toEqual(
      expect.objectContaining({
        product: "from metadata",
        genomeName: "Metadata genome",
        genomeId: "9999.9",
      }),
    );
    // Nothing was added, so the hit itself comes back.
    expect(applied).toBe(hits[0]);
  });

  it("fills only the fields the metadata left empty", () => {
    const hits = [hit("fig|1033744.3.peg.357", { product: "from metadata" })];
    const details = new Map([["fig|1033744.3.peg.357", detail()]]);

    const [applied] = applyHitDetails(hits, details);

    expect(applied.product).toBe("from metadata");
    expect(applied.genomeName).toBe("Escherichia coli K-12");
  });

  it("returns a hit the lookup did not find unchanged", () => {
    const hits = [hit("fig|1.1.peg.1"), hit("WP_000001.1")];

    const applied = applyHitDetails(hits, new Map());

    expect(applied).toHaveLength(2);
    expect(applied[0]).toBe(hits[0]);
    expect(applied[1]).toBe(hits[1]);
  });

  it("returns a hit as is when the lookup found it but has nothing to add", () => {
    const hits = [hit("fig|1.1.peg.1")];
    const details = new Map([
      [
        "fig|1.1.peg.1",
        detail({ product: null, genomeName: null, genomeId: null }),
      ],
    ]);

    expect(applyHitDetails(hits, details)[0]).toBe(hits[0]);
  });

  it("does not mutate the hits it was given", () => {
    const original = hit("fig|1033744.3.peg.357");
    const details = new Map([["fig|1033744.3.peg.357", detail()]]);

    applyHitDetails([original], details);

    expect(original.product).toBeNull();
    expect(original.genomeName).toBeNull();
  });
});
