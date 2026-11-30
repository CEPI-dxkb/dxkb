import {
  platformSchema,
  getLibraryTypeLabel,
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
