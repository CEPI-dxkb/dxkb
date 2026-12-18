import { editTypeOptions, type ValidWorkspaceObjectTypes } from "./types";
import { normalizeWorkspaceObjectType } from "./utils";

/**
 * The colour family of a Workspace type: its chip in the file list paints the kind's `--file-*`
 * token (`WorkspaceTypeChip`); `neutral` paints none.
 */
export type WorkspaceTypeKind =
  | "folder"
  | "job"
  | "group"
  | "sequence"
  | "alignment"
  | "structure"
  | "neutral";

interface WorkspaceTypeInfo {
  /** What a person calls the type ("Protein alignment"), not the backend's id. */
  name: string;
  kind: WorkspaceTypeKind;
}

/**
 * Every Workspace type the app knows, by id; the key type makes TypeScript reject a missing known
 * type. The Type column, Type filter and details panel read these names, while the upload and
 * picker dialogs keep their own format labels (`knownUploadTypes[*].label`).
 */
export const workspaceTypeInfo: Readonly<
  Record<
    ValidWorkspaceObjectTypes | "directory" | "string" | "tar_gz" | "wig",
    WorkspaceTypeInfo
  >
> = {
  folder: { name: "Folder", kind: "folder" },
  directory: { name: "Folder", kind: "folder" },
  modelfolder: { name: "Model folder", kind: "folder" },
  job_result: { name: "Job result", kind: "job" },
  genome_group: { name: "Genome group", kind: "group" },
  feature_group: { name: "Feature group", kind: "group" },
  experiment_group: { name: "Experiment group", kind: "group" },
  contigs: { name: "Contigs", kind: "sequence" },
  reads: { name: "Reads", kind: "sequence" },
  feature_dna_fasta: { name: "DNA sequences", kind: "sequence" },
  feature_protein_fasta: { name: "Protein sequences", kind: "sequence" },
  genbank_file: { name: "GenBank file", kind: "sequence" },
  embl: { name: "EMBL file", kind: "sequence" },
  aligned_dna_fasta: { name: "DNA alignment", kind: "alignment" },
  aligned_protein_fasta: { name: "Protein alignment", kind: "alignment" },
  bam: { name: "Read alignment", kind: "alignment" },
  bai: { name: "Read alignment index", kind: "alignment" },
  pdb: { name: "Protein structure", kind: "structure" },
  gff: { name: "Feature annotation", kind: "neutral" },
  vcf: { name: "Variant calls", kind: "neutral" },
  vcf_gz: { name: "Compressed variant calls", kind: "neutral" },
  tbi: { name: "Tabix index", kind: "neutral" },
  wig: { name: "Coverage track", kind: "neutral" },
  nwk: { name: "Newick tree", kind: "neutral" },
  phyloxml: { name: "PhyloXML tree", kind: "neutral" },
  diffexp_input_data: { name: "Expression data", kind: "neutral" },
  diffexp_input_metadata: { name: "Expression metadata", kind: "neutral" },
  diffexp_experiment: { name: "Expression experiment", kind: "neutral" },
  diffexp_expression: { name: "Expression values", kind: "neutral" },
  diffexp_mapping: { name: "Expression mapping", kind: "neutral" },
  diffexp_sample: { name: "Expression samples", kind: "neutral" },
  txt: { name: "Text document", kind: "neutral" },
  pdf: { name: "PDF document", kind: "neutral" },
  doc: { name: "Word document", kind: "neutral" },
  docx: { name: "Word document", kind: "neutral" },
  ppt: { name: "Slides", kind: "neutral" },
  pptx: { name: "Slides", kind: "neutral" },
  xls: { name: "Excel workbook", kind: "neutral" },
  xlsx: { name: "Excel workbook", kind: "neutral" },
  csv: { name: "CSV table", kind: "neutral" },
  tsv: { name: "TSV table", kind: "neutral" },
  html: { name: "Web page", kind: "neutral" },
  json: { name: "JSON file", kind: "neutral" },
  xml: { name: "XML file", kind: "neutral" },
  string: { name: "Text value", kind: "neutral" },
  tar_gz: { name: "Archive", kind: "neutral" },
  png: { name: "PNG image", kind: "neutral" },
  jpg: { name: "JPEG image", kind: "neutral" },
  gif: { name: "GIF image", kind: "neutral" },
  svg: { name: "SVG image", kind: "neutral" },
  unspecified: { name: "File", kind: "neutral" },
};

function infoOf(type: string): WorkspaceTypeInfo | undefined {
  const key = normalizeWorkspaceObjectType(type);
  return Object.hasOwn(workspaceTypeInfo, key)
    ? workspaceTypeInfo[key as keyof typeof workspaceTypeInfo]
    : undefined;
}

/**
 * A type's plain name. A type the app does not list reads as words ("some_new_type" gives "Some
 * new type"), and an empty one as "File".
 */
export function workspaceTypeName(type: string): string {
  const info = infoOf(type);
  if (info) return info.name;
  const words = normalizeWorkspaceObjectType(type).replaceAll("_", " ").trim();
  if (!words) return "File";
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A type's colour family; `neutral` for one the app does not list. */
export function workspaceTypeKind(type: string): WorkspaceTypeKind {
  return infoOf(type)?.kind ?? "neutral";
}

export interface WorkspaceTypeOption {
  value: string;
  label: string;
}

/**
 * The types an item can be set to, plus the item's own when it is not one, by plain name. Two
 * types that share a name (doc and docx, "Word document") add their ids to tell them apart.
 */
export function workspaceTypeOptions(current: string): WorkspaceTypeOption[] {
  const ids =
    current && !editTypeOptions.includes(current)
      ? [current, ...editTypeOptions]
      : editTypeOptions;
  const names = ids.map(workspaceTypeName);
  return ids
    .map((id, index) => {
      const name = names[index];
      const shared = names.filter((other) => other === name).length > 1;
      return { value: id, label: shared ? `${name} (${id})` : name };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}
