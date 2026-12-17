import {
  genomeAssemblyRecipes,
  transformGenomeAssemblyParams,
} from "@/lib/forms/(genomics)/genome-assembly/genome-assembly-form-utils";

describe("transformGenomeAssemblyParams", () => {
  const baseData = {
    recipe: "auto",
    output_path: "/workspace/output",
    output_file: "assembly_result",
    paired_end_libs: [],
    single_end_libs: [],
    srr_ids: [],
  };

  it("returns basic fields (recipe, output_path, output_file)", () => {
    const result = transformGenomeAssemblyParams(baseData);

    expect(result).toEqual(
      expect.objectContaining({
        recipe: "auto",
        output_path: "/workspace/output",
        output_file: "assembly_result",
      }),
    );
  });

  it("does not include empty arrays for libraries or srr_ids", () => {
    const result = transformGenomeAssemblyParams(baseData);

    expect(result).not.toHaveProperty("paired_end_libs");
    expect(result).not.toHaveProperty("single_end_libs");
    expect(result).not.toHaveProperty("srr_ids");
  });

  it("includes single_end_libs and strips _ prefixed keys", () => {
    const data = {
      ...baseData,
      single_end_libs: [
        {
          _id: "single-id",
          _type: "single",
          read: "/reads/single.fq",
        },
      ],
    };

    const result = transformGenomeAssemblyParams(data as never);

    expect(result.single_end_libs).toEqual([
      {
        read: "/reads/single.fq",
      },
    ]);
  });

  it("includes genome_size when greater than 0", () => {
    const data = {
      ...baseData,
      genome_size: 5000000,
    };

    const result = transformGenomeAssemblyParams(data);

    expect(result.genome_size).toBe(5000000);
  });

  it("includes advanced params when defined", () => {
    const data = {
      ...baseData,
      trim: true,
      normalize: false,
      filtlong: true,
      target_depth: 200,
      racon_iter: 2,
      pilon_iter: 3,
      min_contig_len: 300,
      min_contig_cov: 5,
    };

    const result = transformGenomeAssemblyParams(data);

    expect(result).toEqual(
      expect.objectContaining({
        trim: true,
        normalize: false,
        filtlong: true,
        target_depth: 200,
        racon_iter: 2,
        pilon_iter: 3,
        min_contig_len: 300,
        min_contig_cov: 5,
      }),
    );
  });

  it("does not include advanced params when undefined", () => {
    const result = transformGenomeAssemblyParams(baseData);

    expect(result).not.toHaveProperty("trim");
    expect(result).not.toHaveProperty("normalize");
    expect(result).not.toHaveProperty("filtlong");
    expect(result).not.toHaveProperty("target_depth");
    expect(result).not.toHaveProperty("racon_iter");
    expect(result).not.toHaveProperty("pilon_iter");
    expect(result).not.toHaveProperty("min_contig_len");
    expect(result).not.toHaveProperty("min_contig_cov");
  });
});

describe("genomeAssemblyRecipes", () => {
  it("offers the nine assembly strategies, without metaFlye", () => {
    expect(genomeAssemblyRecipes.map((recipe) => recipe.value)).toEqual([
      "auto",
      "unicycler",
      "spades",
      "canu",
      "meta-spades",
      "plasmid-spades",
      "single-cell",
      "flye",
      "megahit",
    ]);
    expect(genomeAssemblyRecipes).toContainEqual({
      value: "single-cell",
      label: "MDA (single-cell)",
    });
  });
});
