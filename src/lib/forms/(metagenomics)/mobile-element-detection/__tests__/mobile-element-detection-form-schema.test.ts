import {
  defaultMobileElementDetectionFormValues,
  mobileElementDetectionFormSchema,
  mobileElementRecipeValues,
} from "../mobile-element-detection-form-schema";
import { mobileElementRecipes } from "../mobile-element-detection-form-utils";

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

  it("contigs mode requires input_file and needs no libraries", () => {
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

  it("contigs mode ignores out-of-range values in the hidden reads-only fields", () => {
    // A user can enter these in Reads mode (or rerun a reads job) and then switch to Contigs;
    // none of them is sent, so none may block the submit.
    for (const patch of [
      { target_depth: 600 },
      { racon_iter: 9 },
      { pilon_iter: -1 },
      { min_contig_len: 5 },
      { min_contig_cov: -3 },
      { debug: 7 },
      { genome_size: 1 },
      { max_bases: 5 },
    ]) {
      expect(
        mobileElementDetectionFormSchema.safeParse({ ...contigs, ...patch })
          .success,
      ).toBe(true);
    }
    // all of them together, and canu without a genome size
    expect(
      mobileElementDetectionFormSchema.safeParse({
        ...contigs,
        recipe: "canu",
        target_depth: 600,
        racon_iter: 9,
        debug: 7,
        genome_size: undefined,
        max_bases: 5,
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
    // On the list itself, where the page renders the libraries' errors.
    expect(same.error?.issues).toEqual([
      expect.objectContaining({
        path: ["paired_end_libs"],
        message: "READ FILE 1 and READ FILE 2 cannot be the same (/r)",
      }),
    ]);
  });

  it("treats an emptied debug level as unset in both modes", () => {
    expect(
      mobileElementDetectionFormSchema.safeParse({ ...contigs, debug: undefined })
        .success,
    ).toBe(true);
    expect(
      mobileElementDetectionFormSchema.safeParse({ ...reads, debug: undefined })
        .success,
    ).toBe(true);
  });

  it("still reports the other reads-mode ranges when debug is empty", () => {
    const result = mobileElementDetectionFormSchema.safeParse({
      ...reads,
      debug: undefined,
      racon_iter: 9,
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ path: ["racon_iter"] }),
    ]);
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

  it("reads mode enforces the legacy ranges, each on its own field", () => {
    for (const patch of [
      { target_depth: 99 },
      { target_depth: 501 },
      { racon_iter: 5 },
      { pilon_iter: -1 },
      { min_contig_len: 99 },
      { min_contig_len: 100_001 },
      { min_contig_cov: -1 },
      { min_contig_cov: 100_001 },
      { max_bases: 999_999 },
      { max_bases: 100_000_000_001 },
      { debug: 4 },
      { debug: -1 },
      { debug: 1.5 },
      { genome_size: 99_999 },
      { genome_size: 10_000_001 },
    ]) {
      const result = mobileElementDetectionFormSchema.safeParse({
        ...reads,
        ...patch,
      });
      expect(result.success).toBe(false);
      expect(result.error?.issues).toEqual([
        expect.objectContaining({ path: [Object.keys(patch)[0]] }),
      ]);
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

  it("reads mode accepts the bounds themselves", () => {
    expect(
      mobileElementDetectionFormSchema.safeParse({
        ...reads,
        target_depth: 100,
        racon_iter: 4,
        pilon_iter: 4,
        min_contig_len: 100,
        min_contig_cov: 100_000,
        max_bases: 100_000_000_000,
        debug: 3,
        genome_size: 10_000_000,
      }).success,
    ).toBe(true);
    expect(
      mobileElementDetectionFormSchema.safeParse({
        ...reads,
        target_depth: 500,
        min_contig_len: 100_000,
        max_bases: 1_000_000,
        genome_size: 100_000,
      }).success,
    ).toBe(true);
  });

  it("requires a non-blank output name without changing the stored value", () => {
    for (const output_file of ["", "   "]) {
      const result = mobileElementDetectionFormSchema.safeParse({
        ...contigs,
        output_file,
      });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]).toEqual(
        expect.objectContaining({
          path: ["output_file"],
          message: "Output name is required",
        }),
      );
    }
    const padded = mobileElementDetectionFormSchema.safeParse({
      ...contigs,
      output_file: " run1 ",
    });
    expect(padded.success).toBe(true);
    expect(padded.data?.output_file).toBe(" run1 ");
    expect(
      mobileElementDetectionFormSchema.safeParse({
        ...reads,
        output_file: "run1",
      }).success,
    ).toBe(true);
  });

  it("accepts every recipe the dropdown offers, offers every recipe the schema accepts, and rejects others", () => {
    for (const { value } of mobileElementRecipes)
      expect(
        mobileElementDetectionFormSchema.safeParse({
          ...reads,
          recipe: value,
          genome_size: 5_000_000,
        }).success,
        value,
      ).toBe(true);
    expect(mobileElementRecipes.map((recipe) => recipe.value).sort()).toEqual(
      [...mobileElementRecipeValues].sort(),
    );
    expect(
      mobileElementDetectionFormSchema.safeParse({ ...reads, recipe: "bogus" })
        .success,
    ).toBe(false);
  });
});
