import {
  collectionDownloadFileNameBase,
  slugPart,
} from "../download-name";

describe("slugPart", () => {
  it("lower-cases, strips diacritics and joins words with hyphens", () => {
    expect(slugPart("Côte d'Ivoire")).toBe("cote-d-ivoire");
    expect(slugPart("Escherichia coli K-12")).toBe("escherichia-coli-k-12");
  });

  it("keeps a dot only between digits", () => {
    expect(slugPart("genome-511145.12")).toBe("genome-511145.12");
    expect(slugPart("str. K-12")).toBe("str-k-12");
    expect(slugPart("fig|83332.12.peg.1")).toBe("fig-83332.12-peg-1");
    expect(slugPart("a.1")).toBe("a-1");
    expect(slugPart("v1.2.3")).toBe("v1.2.3");
  });

  it("returns an empty string for text with no letters or digits", () => {
    expect(slugPart(" / : * ")).toBe("");
  });
});

describe("collectionDownloadFileNameBase", () => {
  it("is just the label when nothing is applied", () => {
    expect(collectionDownloadFileNameBase({ label: "Genomes" })).toBe("genomes");
    expect(
      collectionDownloadFileNameBase({ label: "domains and motifs" }),
    ).toBe("domains-and-motifs");
  });

  it("adds the subject after the label", () => {
    expect(
      collectionDownloadFileNameBase({
        label: "Genomes",
        subject: "Escherichia coli",
      }),
    ).toBe("genomes_escherichia-coli");
  });

  it("adds filter values in field-name order, one part per field", () => {
    expect(
      collectionDownloadFileNameBase({
        label: "Genomes",
        filters: { isolation_country: ["China"], host_group: ["Human"] },
      }),
    ).toBe("genomes_human_china");
  });

  it("keeps two values of one field and marks the rest", () => {
    expect(
      collectionDownloadFileNameBase({
        label: "Genomes",
        filters: { isolation_country: ["China", "India", "Peru"] },
      }),
    ).toBe("genomes_china-india-more");
  });

  it("names the empty bucket, the public flag and a taxon id filter", () => {
    expect(
      collectionDownloadFileNameBase({
        label: "Genomes",
        filters: { host_group: [""], public: ["false"], taxon_id: ["562"] },
      }),
    ).toBe("genomes_empty_private_taxon-562");
    expect(
      collectionDownloadFileNameBase({
        label: "Genomes",
        filters: { public: ["true"] },
      }),
    ).toBe("genomes_public");
  });

  it("marks the rest when only one of three or more values survives slugging", () => {
    expect(
      collectionDownloadFileNameBase({
        label: "Genomes",
        filters: { host_group: ["***", "Human", "x"] },
      }),
    ).toBe("genomes_human-more");
  });

  it("treats a field named like an Object.prototype member as any other field", () => {
    expect(
      collectionDownloadFileNameBase({
        label: "Genomes",
        filters: { toString: ["x"] },
      }),
    ).toBe("genomes_x");
    expect(
      collectionDownloadFileNameBase({
        label: "Genomes",
        filters: { hasOwnProperty: ["Human"] },
      }),
    ).toBe("genomes_human");
  });

  it("ignores a field with no values", () => {
    expect(
      collectionDownloadFileNameBase({
        label: "Genomes",
        filters: { host_group: [] },
      }),
    ).toBe("genomes");
  });

  it("adds the keyword, then the custom-query marker", () => {
    expect(
      collectionDownloadFileNameBase({ label: "Genomes", keyword: "E. coli" }),
    ).toBe("genomes_e-coli");
    expect(
      collectionDownloadFileNameBase({ label: "Genomes", customQuery: true }),
    ).toBe("genomes_query");
  });

  it("orders subject, filters, keyword, query", () => {
    expect(
      collectionDownloadFileNameBase({
        label: "Genomes",
        subject: "Bacteria",
        filters: { host_group: ["Human"] },
        keyword: "coli",
        customQuery: true,
      }),
    ).toBe("genomes_bacteria_human_coli_query");
  });

  it("falls back to 'download' for an unusable label", () => {
    expect(collectionDownloadFileNameBase({ label: "***" })).toBe("download");
  });

  it("skips a part that would pass 120 characters, never cutting one in half", () => {
    const base = collectionDownloadFileNameBase({
      label: "Genomes",
      subject: "Bacteria",
      filters: { geographic_location: ["x".repeat(150)], host_group: ["Human"] },
    });
    expect(base.length).toBeLessThanOrEqual(120);
    expect(base).toBe("genomes_bacteria_human");
  });

  it("is ASCII only", () => {
    const base = collectionDownloadFileNameBase({
      label: "Genomes",
      subject: "Ünïcödé 病毒",
    });
    expect(base).toBe("genomes_unicode");
    expect(base).toMatch(/^[\x20-\x7e]+$/);
  });
});
