import type { GenomeAssemblyFormData } from "./genome-assembly-form-schema";
import {
  calculateGenomeSize,
  genomeSizeDisplay,
  genomeSizeUnitOptions,
  rerunAssemblyAdvancedOptions,
  transformAssemblyAdvanced,
  transformAssemblyLibraries,
  type GenomeSizeDisplay,
} from "@/lib/forms/assembly-params";

export const genomeAssemblyRecipes = [
  { value: "auto", label: "Auto" },
  { value: "unicycler", label: "Unicycler" },
  { value: "spades", label: "SPAdes" },
  { value: "canu", label: "Canu" },
  { value: "meta-spades", label: "metaSPAdes" },
  { value: "plasmid-spades", label: "plasmidSPAdes" },
  { value: "single-cell", label: "MDA (single-cell)" },
  { value: "flye", label: "Flye" },
  { value: "megahit", label: "MegaHit" },
];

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

export const rerunGenomeAssemblyAdvancedOptions = rerunAssemblyAdvancedOptions;
