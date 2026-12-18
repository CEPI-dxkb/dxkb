import type {
  SarsCov2GenomeAnalysisFormData,
  SarsCov2Platform,
} from "./sars-cov2-genome-analysis-form-schema";
import {
  singleLibraryBuilder,
  type AddSingleLibraryOptions,
} from "@/lib/forms/tanstack-library-selection";

export function singleLibraryBuilderForPlatform(
  platform: SarsCov2Platform | null
): AddSingleLibraryOptions["buildLibrary"] {
  if (!platform) {
    return () => ({
      error: "Platform must be selected for single read library",
    });
  }
  return singleLibraryBuilder({ platform });
}

export function sanitizeTaxonomyForOutputName(name: string): string {
  return name.replace(/\(|\)|\||\/|:/g, "").trim();
}

export function computeOutputName(scientificName: string, myLabel: string): string {
  const parts: string[] = [];
  if (scientificName.trim()) {
    parts.push(sanitizeTaxonomyForOutputName(scientificName));
  }
  if (myLabel.trim()) {
    parts.push(myLabel.trim());
  }
  return parts.join(" ") || "";
}

export function transformSarsCov2GenomeAnalysisParams(
  data: SarsCov2GenomeAnalysisFormData
): Record<string, unknown> {
  const outputName = data.output_file.trim() || computeOutputName(data.scientific_name, data.my_label);

  const params: Record<string, unknown> = {
    input_type: data.input_type,
    scientific_name: outputName,
    taxonomy_id: data.taxonomy_id.trim(),
    // Sent as legacy does, so a rerun restores the label without a lookup.
    my_label: data.my_label.trim(),
    output_path: data.output_path.trim(),
    output_file: outputName,
    skip_indexing: true,
  };

  if (data.input_type === "reads") {
    params.recipe = data.recipe;
    params.primers = data.primers;
    params.primer_version = data.primer_version;

    if (data.paired_end_libs && data.paired_end_libs.length > 0) {
      params.paired_end_libs = data.paired_end_libs.map((lib) => ({
        read1: lib.read1,
        read2: lib.read2,
        platform: lib.platform,
      }));
    }

    if (data.single_end_libs && data.single_end_libs.length > 0) {
      params.single_end_libs = data.single_end_libs.map((lib) => ({
        read: lib.read,
        platform: lib.platform,
      }));
    }

    if (data.srr_ids && data.srr_ids.length > 0) {
      params.srr_ids = data.srr_ids;
    }
  } else {
    params.contigs = data.contigs?.trim() ?? "";
  }

  return params;
}
