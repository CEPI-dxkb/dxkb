import type { SarsCov2WastewaterAnalysisFormData } from "./sars-cov2-wastewater-analysis-form-schema";
import { lastSegment } from "@/lib/services/workspace/path-utils";

/** Invalid chars: - : @ " ' ; [ ] { } | ` */
export function sanitizeSampleId(value: string): string {
  const invalidChars = ["-", ":", "@", '"', "'", ";", "[", "]", "{", "}", "|", "`"];
  let result = value;
  for (const char of invalidChars) {
    result = result.replaceAll(char, "_");
  }
  return result;
}

export function getDefaultSampleIdFromPath(path: string): string {
  const filename = lastSegment(path);
  const base = filename.split(".")[0] ?? path;
  return sanitizeSampleId(base);
}

export function getDefaultSampleIdFromSrr(accession: string): string {
  const base = accession.split(".")[0] ?? accession;
  return sanitizeSampleId(base);
}

export { findNewSraLibraries } from "@/lib/forms/tanstack-library-selection";

export function resolveSampleIdAndDate(
  currentSampleId: string,
  currentSampleDate: string,
  fallbackPath?: string | null
): { sampleId: string; sampleLevelDate?: string } {
  const sampleId =
    sanitizeSampleId(currentSampleId.trim()) ||
    (fallbackPath ? getDefaultSampleIdFromPath(fallbackPath) : "");
  const sampleLevelDate = currentSampleDate.trim();
  return sampleLevelDate ? { sampleId, sampleLevelDate } : { sampleId };
}

export function transformSarsCov2WastewaterParams(
  data: SarsCov2WastewaterAnalysisFormData
): Record<string, unknown> {
  const params: Record<string, unknown> = {
    recipe: data.recipe,
    primers: data.primers,
    primer_version: data.primer_version,
    output_path: data.output_path.trim(),
    output_file: data.output_file.trim(),
  };

  if (data.paired_end_libs && data.paired_end_libs.length > 0) {
    params.paired_end_libs = data.paired_end_libs.map((lib) => ({
      read1: lib.read1,
      read2: lib.read2,
      sample_id: lib.sample_id.trim(),
      primers: data.primers,
      primer_version: data.primer_version,
      ...(lib.sample_level_date?.trim() && {
        sample_level_date: lib.sample_level_date.trim(),
      }),
    }));
  }

  if (data.single_end_libs && data.single_end_libs.length > 0) {
    params.single_end_libs = data.single_end_libs.map((lib) => ({
      read: lib.read,
      sample_id: lib.sample_id.trim(),
      primers: data.primers,
      primer_version: data.primer_version,
      ...(lib.sample_level_date?.trim() && {
        sample_level_date: lib.sample_level_date.trim(),
      }),
    }));
  }

  if (data.srr_libs && data.srr_libs.length > 0) {
    params.srr_libs = data.srr_libs.map((lib) => ({
      srr_accession: lib.srr_accession,
      sample_id: lib.sample_id.trim(),
      primers: data.primers,
      primer_version: data.primer_version,
      ...(lib.sample_level_date?.trim() && {
        sample_level_date: lib.sample_level_date.trim(),
      }),
      ...(lib.title && { title: lib.title }),
    }));
  }

  return params;
}
