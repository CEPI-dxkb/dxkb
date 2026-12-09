import { defaultMobileElementDetectionFormValues } from "../mobile-element-detection-form-schema";
import {
  mobileElementDetectionRerunValues,
  transformMobileElementDetectionParams,
} from "../mobile-element-detection-form-utils";

const base = {
  ...defaultMobileElementDetectionFormValues,
  output_path: "/u/home",
  output_file: "  run1  ",
};

describe("transformMobileElementDetectionParams", () => {
  it("contigs mode sends exactly four keys", () => {
    expect(
      transformMobileElementDetectionParams({
        ...base,
        input_type: "contigs",
        input_file: " /u/home/c.fasta ",
        filtering_preset: "conservative",
        srr_ids: ["SRR1"],
      }),
    ).toStrictEqual({
      input_type: "contigs",
      input_file: "/u/home/c.fasta",
      output_path: "/u/home",
      output_file: "run1",
    });
  });

  it("reads mode sends libraries, assembly, max_bases and geNomad wire keys", () => {
    const params = transformMobileElementDetectionParams({
      ...base,
      input_type: "reads",
      srr_ids: ["SRR5121082"],
      recipe: "meta-flye",
      racon_iter: 0,
      debug: 0,
      filtering_preset: "relaxed",
      lenient_taxonomy: true,
    });
    expect(params).toStrictEqual({
      input_type: "reads",
      output_path: "/u/home",
      output_file: "run1",
      srr_ids: ["SRR5121082"],
      recipe: "meta-flye",
      genome_size: 5_000_000,
      trim: false,
      normalize: false,
      filtlong: false,
      target_depth: 200,
      racon_iter: 0,
      pilon_iter: 2,
      min_contig_len: 300,
      min_contig_cov: 5,
      max_bases: 10_000_000_000,
      "filtering-preset": "relaxed",
      composition: "auto",
      cleanup: true,
      restart: true,
      verbose: true,
      "lenient-taxonomy": true,
      "full-ictv-lineage": true,
      "force-auto": false,
      debug: 0,
    });
  });

  it("omits an emptied debug level, as it omits the other emptied numbers", () => {
    const params = transformMobileElementDetectionParams({
      ...base,
      input_type: "reads",
      srr_ids: ["SRR5121082"],
      debug: undefined,
      racon_iter: undefined,
    });
    expect(params).not.toHaveProperty("debug");
    expect(params).not.toHaveProperty("racon_iter");
    expect(JSON.stringify(params)).not.toContain("null");
  });

  it("omits filtering-preset for None and never sends an empty enum", () => {
    const params = transformMobileElementDetectionParams({
      ...base,
      input_type: "reads",
      srr_ids: ["SRR1"],
      filtering_preset: "none",
    });
    expect(params).not.toHaveProperty("filtering-preset");
    expect(params.composition).toBe("auto");
    expect(params.recipe).toBe("auto");
    expect(params).not.toHaveProperty("input_file");
  });
});

describe("mobileElementDetectionRerunValues", () => {
  it("normalises input_type, validates enums, reads hyphen or underscore keys", () => {
    expect(
      mobileElementDetectionRerunValues({
        input_type: "reads",
        recipe: "meta-flye",
        "filtering-preset": "conservative",
        composition: "virome",
        "lenient-taxonomy": "true",
        "full-ictv-lineage": "false",
        cleanup: false,
        restart: true,
        verbose: "true",
        "force-auto": 1,
        debug: "2",
        max_bases: "5000000000",
      }),
    ).toEqual({
      input_type: "reads",
      recipe: "meta-flye",
      filtering_preset: "conservative",
      composition: "virome",
      lenient_taxonomy: true,
      full_ictv_lineage: false,
      cleanup: false,
      restart: true,
      verbose: true,
      force_auto: true,
      debug: 2,
      max_bases: 5_000_000_000,
    });
  });

  it("restores a job's debug level of 0", () => {
    expect(mobileElementDetectionRerunValues({ debug: 0 })).toEqual(
      expect.objectContaining({ debug: 0 }),
    );
    expect(mobileElementDetectionRerunValues({ debug: "0" })).toEqual(
      expect.objectContaining({ debug: 0 }),
    );
  });

  it("falls back to the underscore keys the form uses", () => {
    expect(
      mobileElementDetectionRerunValues({
        filtering_preset: "relaxed",
        lenient_taxonomy: "true",
        full_ictv_lineage: false,
        force_auto: true,
      }),
    ).toEqual({
      input_type: "contigs",
      filtering_preset: "relaxed",
      lenient_taxonomy: true,
      full_ictv_lineage: false,
      force_auto: true,
    });
  });

  it("prefers the hyphenated wire key when both spellings are present", () => {
    expect(
      mobileElementDetectionRerunValues({
        "lenient-taxonomy": true,
        lenient_taxonomy: false,
        "filtering-preset": "conservative",
        filtering_preset: "relaxed",
      }),
    ).toEqual(
      expect.objectContaining({
        lenient_taxonomy: true,
        filtering_preset: "conservative",
      }),
    );
  });

  it("falls back safely for bad or missing values", () => {
    expect(
      mobileElementDetectionRerunValues({
        input_type: "bogus",
        recipe: "nope",
        composition: "x",
        "filtering-preset": "",
        debug: 9,
      }),
    ).toEqual(
      expect.objectContaining({ input_type: "contigs", filtering_preset: "none" }),
    );
    const values = mobileElementDetectionRerunValues({
      recipe: "nope",
      composition: "x",
      debug: 9,
    });
    expect(values).not.toHaveProperty("recipe");
    expect(values).not.toHaveProperty("composition");
    expect(values).not.toHaveProperty("debug");
  });
});
