import { GenomeAnnotationFormData } from "./genome-annotation-form-schema";

export const genomeAnnotationRecipes = [
  { value: "default", label: "Bacteria / Archaea" },
  { value: "viral", label: "Viruses - VIGOR4 annotation" },
  { value: "viral-lowvan", label: "Viruses - Lowvan annotation" },
  { value: "phage", label: "Bacteriophages" },
];

export function transformGenomeAnnotationParams(
  data: GenomeAnnotationFormData,
): Record<string, unknown> {
  return {
    contigs: data.contigs,
    recipe: data.recipe,
    // Legacy BV-BRC (Annotation.js `checkBaseParameters`) sends the Output Name as
    // scientific_name, so the annotated genome is named with the label too.
    scientific_name: data.output_file || data.scientific_name || "",
    taxonomy_id: data.taxonomy_id || "",
    my_label: data.my_label,
    output_file: data.output_file,
    output_path: data.output_path,
  };
}

/**
 * Legacy Annotation.js `updateOutputName`: the taxon's full name (its last
 * lineage name, e.g. "Streptococcus pneumoniae") without `()|/:`, then the label.
 */
export function generateOutputFileName(
  scientificName: string | null,
  myLabel: string,
): string {
  const parts: string[] = [];

  const name = scientificName?.replace(/[()|/:]/g, "").trim();
  if (name) {
    parts.push(name);
  }

  if (myLabel) {
    parts.push(myLabel);
  }

  return parts.join(" ");
}

/**
 * The taxon name inside a job's `scientific_name`. A job submitted the legacy
 * way sends the Output Name as scientific_name (so the two are equal), and a
 * rerun drops its trailing label. An older DXKB job sent the bare taxon name,
 * which is kept as is even when it happens to end with the label.
 */
export function taxonNameFromScientificName(
  scientificName: string,
  myLabel: string,
  outputFile: string,
): string {
  const suffix = ` ${myLabel}`;
  const hasLabel =
    myLabel !== "" &&
    scientificName === outputFile &&
    scientificName.endsWith(suffix) &&
    scientificName.length > suffix.length;
  return hasLabel ? scientificName.slice(0, -suffix.length) : scientificName;
}

export function validateMyLabel(myLabel: string): {
  isValid: boolean;
  message: string;
} {
  if (myLabel.includes("/") || myLabel.includes("\\")) {
    return { isValid: false, message: "Slashes are not allowed in My Label" };
  }
  return { isValid: true, message: "" };
}
