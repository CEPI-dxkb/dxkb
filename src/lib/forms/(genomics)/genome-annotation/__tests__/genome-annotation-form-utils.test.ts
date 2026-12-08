vi.mock("./genome-annotation-form-schema", () => ({}));

import {
  transformGenomeAnnotationParams,
  generateOutputFileName,
  taxonNameFromScientificName,
  validateMyLabel,
} from "../genome-annotation-form-utils";

describe("transformGenomeAnnotationParams", () => {
  it("includes all expected fields", () => {
    const data = {
      contigs: "/my/contigs.fa",
      recipe: "default",
      scientific_name: "Escherichia coli",
      taxonomy_id: "562",
      my_label: "test-run",
      output_file: "Escherichia coli test-run",
      output_path: "/workspace/output",
    };

    const result = transformGenomeAnnotationParams(data as never);

    // As legacy BV-BRC does, scientific_name is the Output Name (taxon name + label).
    expect(result).toEqual({
      contigs: "/my/contigs.fa",
      recipe: "default",
      scientific_name: "Escherichia coli test-run",
      taxonomy_id: "562",
      my_label: "test-run",
      output_file: "Escherichia coli test-run",
      output_path: "/workspace/output",
    });
  });

  it("defaults scientific_name to empty string when falsy", () => {
    const data = {
      contigs: "/my/contigs.fa",
      recipe: "default",
      scientific_name: "",
      taxonomy_id: "",
      my_label: "label",
      output_file: "",
      output_path: "/workspace",
    };

    const result = transformGenomeAnnotationParams(data as never);

    expect(result).toEqual(
      expect.objectContaining({
        scientific_name: "",
        taxonomy_id: "",
      }),
    );
  });
});

describe("generateOutputFileName", () => {
  it("uses only the label when scientific name is null", () => {
    expect(generateOutputFileName(null, "my-run")).toBe("my-run");
  });

  it("keeps the full scientific name", () => {
    expect(generateOutputFileName("Escherichia coli", "")).toBe(
      "Escherichia coli",
    );
  });

  it("removes ()|/: from the name, as legacy BV-BRC does", () => {
    expect(generateOutputFileName("Genus species (strain|a/b:c)", "")).toBe(
      "Genus species strainabc",
    );
  });

  it("joins the full scientific name and the label (DXKBCORE-386)", () => {
    expect(
      generateOutputFileName("Streptococcus pneumoniae", "DXKB Test"),
    ).toBe("Streptococcus pneumoniae DXKB Test");
  });
});

describe("taxonNameFromScientificName", () => {
  it("drops the label when scientific_name is the submitted Output Name", () => {
    expect(
      taxonNameFromScientificName(
        "Streptococcus pneumoniae DXKB Test",
        "DXKB Test",
        "Streptococcus pneumoniae DXKB Test",
      ),
    ).toBe("Streptococcus pneumoniae");
  });

  it("keeps a bare taxon name from an older job", () => {
    expect(
      taxonNameFromScientificName(
        "Streptococcus pneumoniae",
        "DXKB Test",
        "pneumoniae DXKB Test",
      ),
    ).toBe("Streptococcus pneumoniae");
  });

  it("keeps an older job's taxon name that happens to end with the label", () => {
    expect(
      taxonNameFromScientificName("Escherichia coli", "coli", "coli coli"),
    ).toBe("Escherichia coli");
  });

  it("keeps the name when there is no label or the name is only the label", () => {
    expect(
      taxonNameFromScientificName("Escherichia coli", "", "Escherichia coli"),
    ).toBe("Escherichia coli");
    expect(taxonNameFromScientificName("run1", "run1", "run1")).toBe("run1");
  });
});

describe("validateMyLabel", () => {
  it("returns valid for a normal string", () => {
    expect(validateMyLabel("my-label")).toEqual({
      isValid: true,
      message: "",
    });
  });

  it.each([
    ["a forward slash", "bad/label"],
    ["a backslash", "bad\\label"],
  ])("returns invalid when label contains %s", (_name, label) => {
    expect(validateMyLabel(label)).toEqual({
      isValid: false,
      message: "Slashes are not allowed in My Label",
    });
  });
});
