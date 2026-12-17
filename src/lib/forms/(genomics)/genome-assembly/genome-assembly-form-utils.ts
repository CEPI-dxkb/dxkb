import type { GenomeAssemblyFormData } from "./genome-assembly-form-schema";
import {
  assemblyRecipeOptions,
  calculateGenomeSize,
  genomeSizeDisplay,
  genomeSizeUnitOptions,
  transformAssemblyAdvanced,
  transformAssemblyLibraries,
  type GenomeSizeDisplay,
} from "@/lib/forms/assembly-params";

export const genomeAssemblyRecipes = assemblyRecipeOptions([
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

export {
  calculateGenomeSize,
  genomeSizeDisplay,
  genomeSizeUnitOptions,
  type GenomeSizeDisplay,
};

export function transformGenomeAssemblyParams(
  data: GenomeAssemblyFormData,
): Record<string, unknown> {
  return {
    recipe: data.recipe,
    output_path: data.output_path,
    output_file: data.output_file,
    ...transformAssemblyLibraries(data),
    ...transformAssemblyAdvanced(data),
  };
}
