import {
  platformSchema,
  getLibraryTypeLabel,
  hasReadLibrary,
} from "@/lib/forms/shared-schemas";

describe("platformSchema", () => {
  it("accepts valid values", () => {
    expect(platformSchema.parse("illumina")).toBe("illumina");
    expect(platformSchema.parse("pacbio")).toBe("pacbio");
    expect(platformSchema.parse("nanopore")).toBe("nanopore");
  });
});

describe("getLibraryTypeLabel", () => {
  it("maps known types to labels", () => {
    expect(getLibraryTypeLabel("paired")).toBe("Paired Read");
    expect(getLibraryTypeLabel("single")).toBe("Single Read");
    expect(getLibraryTypeLabel("sra")).toBe("SRA Accession");
  });

  it("returns the input for unknown types", () => {
    expect(getLibraryTypeLabel("unknown")).toBe("unknown");
    expect(getLibraryTypeLabel("custom_type")).toBe("custom_type");
  });
});

describe("hasReadLibrary", () => {
  it("is false for empty data and true for each library kind", () => {
    expect(hasReadLibrary({})).toBe(false);
    expect(hasReadLibrary({ paired_end_libs: [], single_end_libs: [], srr_ids: [], srr_libs: [] })).toBe(false);
    expect(hasReadLibrary({ srr_ids: ["SRR1"] })).toBe(true);
    expect(hasReadLibrary({ srr_libs: [{ srr_accession: "SRR1", sample_id: "s" }] })).toBe(true);
    expect(hasReadLibrary({ single_end_libs: [{ _id: "a", _type: "single", read: "/a" }] })).toBe(true);
    expect(hasReadLibrary({ paired_end_libs: [{ _id: "a", _type: "paired", read1: "/a", read2: "/b" }] })).toBe(true);
  });
});
