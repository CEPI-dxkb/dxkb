import { z } from "zod";
import {
  assemblyAdvancedShape,
  assemblyLibrariesShape,
  assemblyLibraryExtra,
  assemblyRecipeOptions,
  calculateGenomeSize,
  genomeSizeDisplay,
  mapAssemblyLibrary,
  needsCanuGenomeSize,
  rerunAssemblyAdvancedOptions,
  transformAssemblyAdvanced,
  transformAssemblyLibraries,
} from "@/lib/forms/assembly-params";

describe("assembly shapes", () => {
  it("spread into an object schema and keep GA's numeric ranges", () => {
    const schema = z.object({ ...assemblyLibrariesShape, ...assemblyAdvancedShape });
    expect(schema.safeParse({ racon_iter: 5 }).success).toBe(false);
    expect(schema.safeParse({ min_contig_len: 99 }).success).toBe(false);
    expect(schema.safeParse({ racon_iter: 0, pilon_iter: 4 }).success).toBe(true);
  });
});

describe("assemblyRecipeOptions", () => {
  it("pairs each recipe value with its label, in the order given", () => {
    expect(assemblyRecipeOptions(["auto", "meta-flye", "single-cell"])).toEqual([
      { value: "auto", label: "Auto" },
      { value: "meta-flye", label: "metaFlye" },
      { value: "single-cell", label: "MDA (single-cell)" },
    ]);
  });
});

describe("needsCanuGenomeSize", () => {
  it("only flags canu with a missing or non-positive size", () => {
    expect(needsCanuGenomeSize({ recipe: "canu" })).toBe(true);
    expect(needsCanuGenomeSize({ recipe: "canu", genome_size: 0 })).toBe(true);
    expect(needsCanuGenomeSize({ recipe: "canu", genome_size: 5_000_000 })).toBe(false);
    expect(needsCanuGenomeSize({ recipe: "auto" })).toBe(false);
  });
});

describe("transformAssemblyLibraries", () => {
  it("strips _-prefixed keys, keeps platform and booleans, omits empty arrays", () => {
    expect(
      transformAssemblyLibraries({
        paired_end_libs: [
          { _id: "p", _type: "paired", read1: "/r1", read2: "/r2", platform: "infer", interleaved: false, read_orientation_outward: false },
        ],
        single_end_libs: [],
        srr_ids: ["SRR1"],
      }),
    ).toEqual({
      paired_end_libs: [{ read1: "/r1", read2: "/r2", platform: "infer", interleaved: false, read_orientation_outward: false }],
      srr_ids: ["SRR1"],
    });
  });
});

describe("transformAssemblyAdvanced", () => {
  it("sends real zeros and false booleans, skips undefined, skips genome_size <= 0", () => {
    expect(
      transformAssemblyAdvanced({ racon_iter: 0, pilon_iter: 0, min_contig_cov: 0, trim: false, genome_size: 0 }),
    ).toEqual({ racon_iter: 0, pilon_iter: 0, min_contig_cov: 0, trim: false });
  });
});

describe("genome size helpers", () => {
  it("converts and displays", () => {
    expect(calculateGenomeSize(5, "M")).toBe(5_000_000);
    expect(calculateGenomeSize(500, "K")).toBe(500_000);
    expect(genomeSizeDisplay(4_000_000)).toEqual({ count: 4, unit: "M" });
    expect(genomeSizeDisplay(4_641_652)).toEqual({ count: 4642, unit: "K" });
    expect(genomeSizeDisplay(500_000)).toEqual({ count: 500, unit: "K" });
  });
});

describe("rerunAssemblyAdvancedOptions", () => {
  it("restores numbers, string booleans and the exact genome size", () => {
    const { values, genomeSize } = rerunAssemblyAdvancedOptions({
      racon_iter: "0", pilon_iter: 3, trim: "false", normalize: "true", filtlong: false, genome_size: 4_641_652,
    });
    expect(values).toEqual({ racon_iter: 0, pilon_iter: 3, trim: false, normalize: true, filtlong: false, genome_size: 4_641_652 });
    expect(genomeSize).toEqual({ count: 4642, unit: "K" });
  });
  it("ignores blank strings and a non-positive size", () => {
    expect(rerunAssemblyAdvancedOptions({ racon_iter: "  ", genome_size: 0 })).toEqual({ values: {} });
  });
  it("restores every advanced option the job ran with", () => {
    const options = {
      genome_size: 4600000,
      target_depth: 250,
      trim: false,
      normalize: true,
      filtlong: false,
      racon_iter: 3,
      pilon_iter: 1,
      min_contig_len: 500,
      min_contig_cov: 10,
    };
    expect(rerunAssemblyAdvancedOptions(options)).toEqual({
      values: options,
      genomeSize: { count: 4600, unit: "K" },
    });
  });
  it("leaves out options the job did not set or set to nonsense", () => {
    expect(
      rerunAssemblyAdvancedOptions({
        output_file: "x",
        genome_size: 0,
        target_depth: "lots",
        min_contig_len: null,
        racon_iter: "",
        pilon_iter: "  ",
      }),
    ).toEqual({ values: {} });
  });
});

describe("library mapping", () => {
  it("defaults platform to infer and booleans to false", () => {
    expect(
      mapAssemblyLibrary({ id: "x", name: "n", type: "paired", files: ["/a", "/b"] }),
    ).toEqual(expect.objectContaining({ platform: "infer", interleaved: false, read_orientation_outward: false }));
  });
  it("reads rerun string booleans correctly", () => {
    // getLibraryExtra receives the job's raw library record, whose booleans are strings.
    expect(
      assemblyLibraryExtra({ read1: "/a", read2: "/b", interleaved: "false" }, "paired"),
    ).toEqual({ platform: "infer", interleaved: false, read_orientation_outward: false });
    expect(
      assemblyLibraryExtra({ read1: "/a", read2: "/b", platform: "illumina", interleaved: "true", read_orientation_outward: "true" }, "paired"),
    ).toEqual({ platform: "illumina", interleaved: true, read_orientation_outward: true });
  });
  it("gives single libraries only a platform and SRA libraries nothing", () => {
    expect(assemblyLibraryExtra({ read: "/a" }, "single")).toEqual({ platform: "infer" });
    expect(assemblyLibraryExtra({ srr_accession: "SRR1" }, "sra")).toEqual({});
  });
});
