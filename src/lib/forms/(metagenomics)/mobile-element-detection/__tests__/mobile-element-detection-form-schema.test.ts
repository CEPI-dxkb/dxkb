import {
  defaultMobileElementDetectionFormValues,
  mobileElementDetectionFormSchema,
} from "../mobile-element-detection-form-schema";

const contigs = {
  ...defaultMobileElementDetectionFormValues,
  input_type: "contigs" as const,
  input_file: "/user@bvbrc/home/contigs.fasta",
  output_path: "/user@bvbrc/home",
  output_file: "run1",
};
const reads = {
  ...defaultMobileElementDetectionFormValues,
  input_type: "reads" as const,
  srr_ids: ["SRR5121082"],
  output_path: "/user@bvbrc/home",
  output_file: "run1",
};

describe("mobileElementDetectionFormSchema", () => {
  it("defaults to contigs with spec defaults", () => {
    expect(defaultMobileElementDetectionFormValues).toEqual(
      expect.objectContaining({
        input_type: "contigs",
        recipe: "auto",
        trim: false,
        normalize: false,
        filtlong: false,
        genome_size: 5_000_000,
        target_depth: 200,
        racon_iter: 2,
        pilon_iter: 2,
        min_contig_len: 300,
        min_contig_cov: 5,
        max_bases: 10_000_000_000,
        filtering_preset: "none",
        composition: "auto",
        restart: true,
        verbose: true,
        lenient_taxonomy: false,
        full_ictv_lineage: true,
        cleanup: true,
        force_auto: false,
        debug: 0,
      }),
    );
  });

  it("contigs mode requires input_file and ignores assembly validation", () => {
    expect(mobileElementDetectionFormSchema.safeParse(contigs).success).toBe(
      true,
    );
    const missing = mobileElementDetectionFormSchema.safeParse({
      ...contigs,
      input_file: "  ",
    });
    expect(missing.success).toBe(false);
    expect(missing.error?.issues[0]).toEqual(
      expect.objectContaining({
        path: ["input_file"],
        message: "Contigs file is required",
      }),
    );
    // no libraries in contigs mode is fine
    expect(
      mobileElementDetectionFormSchema.safeParse({
        ...contigs,
        paired_end_libs: [],
      }).success,
    ).toBe(true);
  });

  it("reads mode requires at least one library", () => {
    expect(mobileElementDetectionFormSchema.safeParse(reads).success).toBe(
      true,
    );
    const none = mobileElementDetectionFormSchema.safeParse({
      ...reads,
      srr_ids: [],
    });
    expect(none.success).toBe(false);
    expect(none.error?.issues[0]).toEqual(
      expect.objectContaining({ path: ["paired_end_libs"] }),
    );
  });

  it("reads mode rejects read1 === read2 (rerun data bypasses the add-time check)", () => {
    const same = mobileElementDetectionFormSchema.safeParse({
      ...reads,
      srr_ids: [],
      paired_end_libs: [
        {
          _id: "p",
          _type: "paired",
          read1: "/r",
          read2: "/r",
          platform: "infer",
          interleaved: false,
          read_orientation_outward: false,
        },
      ],
    });
    expect(same.success).toBe(false);
  });

  it("reads mode needs a genome size for canu only", () => {
    expect(
      mobileElementDetectionFormSchema.safeParse({
        ...reads,
        recipe: "canu",
        genome_size: undefined,
      }).success,
    ).toBe(false);
    expect(
      mobileElementDetectionFormSchema.safeParse({
        ...reads,
        recipe: "flye",
        genome_size: undefined,
      }).success,
    ).toBe(true);
  });

  it("enforces the legacy ranges", () => {
    for (const patch of [
      { target_depth: 99 },
      { target_depth: 501 },
      { racon_iter: 5 },
      { pilon_iter: -1 },
      { min_contig_len: 99 },
      { max_bases: 999_999 },
      { max_bases: 100_000_000_001 },
      { debug: 4 },
      { genome_size: 99_999 },
      { genome_size: 10_000_001 },
    ]) {
      expect(
        mobileElementDetectionFormSchema.safeParse({ ...reads, ...patch })
          .success,
      ).toBe(false);
    }
    expect(
      mobileElementDetectionFormSchema.safeParse({
        ...reads,
        racon_iter: 0,
        pilon_iter: 0,
        min_contig_cov: 0,
        debug: 0,
      }).success,
    ).toBe(true);
  });

  it("accepts all 10 recipes and rejects others", () => {
    for (const recipe of [
      "auto",
      "unicycler",
      "spades",
      "canu",
      "meta-spades",
      "plasmid-spades",
      "single-cell",
      "flye",
      "meta-flye",
      "megahit",
    ])
      expect(
        mobileElementDetectionFormSchema.safeParse({
          ...reads,
          recipe,
          genome_size: 5_000_000,
        }).success,
      ).toBe(true);
    expect(
      mobileElementDetectionFormSchema.safeParse({ ...reads, recipe: "bogus" })
        .success,
    ).toBe(false);
  });
});
