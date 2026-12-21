import { type AnyFormApi } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";

import {
  defaultBlastFormValues,
  type BlastFormData,
} from "./blast-form-schema";
import {
  blastDatabaseTypes,
  blastDatabaseTypeMap,
} from "@/types/services";

/** Most genomes "Search within selected genome list" accepts (`maxGenomes` in BV-BRC's Homology app). */
export const blastMaxGenomes = 20;

export function getAvailableBlastDatabaseTypes(
  inputType: string,
  dbSource: string,
) {
  const typeMap = blastDatabaseTypeMap as Partial<
    Record<string, Partial<Record<string, string[]>>>
  >;
  const availableTypeValues = typeMap[inputType]?.[dbSource];
  if (!availableTypeValues?.length) {
    throw new Error(
      `No BLAST database types configured for program "${inputType}" and database "${dbSource}"`,
    );
  }

  const availableTypes = new Set(availableTypeValues);
  const filtered = blastDatabaseTypes.filter((dbType) =>
    availableTypes.has(dbType.value),
  );
  if (filtered.length !== availableTypes.size) {
    throw new Error(
      `Unknown BLAST database type configured for program "${inputType}" and database "${dbSource}"`,
    );
  }

  return filtered;
}

export function getDefaultBlastDatabaseType(
  inputType: string,
  dbSource: string,
): string {
  const [defaultType] = getAvailableBlastDatabaseTypes(inputType, dbSource);
  return defaultType.value;
}

export function getCompatibleBlastDatabaseType(
  currentType: string,
  inputType: string,
  dbSource: string,
): string {
  const availableTypes = getAvailableBlastDatabaseTypes(inputType, dbSource);
  return availableTypes.some((type) => type.value === currentType)
    ? currentType
    : getDefaultBlastDatabaseType(inputType, dbSource);
}

export function transformBlastParams(
  data: Record<string, unknown>,
): Record<string, unknown> {
  const program = data.blast_program;
  const database = data.db_precomputed_database;
  const databaseType = data.db_type;
  if (
    typeof program !== "string" ||
    typeof database !== "string" ||
    typeof databaseType !== "string"
  ) {
    throw new Error(
      "BLAST program, database, and database type must be strings",
    );
  }
  const availableTypes = getAvailableBlastDatabaseTypes(program, database);
  if (!availableTypes.some((type) => type.value === databaseType)) {
    throw new Error(
      `BLAST database type "${databaseType}" is incompatible with program "${program}" and database "${database}"`,
    );
  }

  const params: Record<string, unknown> = {
    input_type: data.input_type,
    input_source: data.input_source,
    db_type: data.db_type,
    db_source: data.db_source,
    db_precomputed_database: data.db_precomputed_database,
    blast_program: data.blast_program,
    output_file: data.output_file,
    output_path: data.output_path,
    blast_max_hits: data.blast_max_hits,
    blast_evalue_cutoff: String(data.blast_evalue_cutoff),
  };

  if (data.input_source === "fasta_data") {
    params.input_fasta_data = data.input_fasta_data;
  } else if (data.input_source === "fasta_file") {
    params.input_fasta_file = data.input_fasta_file;
  } else if (data.input_source === "feature_group") {
    params.input_feature_group = data.input_feature_group;
  }

  if (data.db_precomputed_database === "selGenome") {
    params.db_genome_list = data.db_genome_list;
  } else if (data.db_precomputed_database === "selGroup") {
    params.db_genome_group = data.db_genome_group;
  } else if (data.db_precomputed_database === "selFeatureGroup") {
    params.db_feature_group = data.db_feature_group;
  } else if (data.db_precomputed_database === "selTaxon") {
    params.db_taxon_list = data.db_taxon_list;
  } else if (data.db_precomputed_database === "selFasta") {
    params.db_fasta_file = data.db_fasta_file;
  }

  return params;
}

export const maxHitsOptionsBlast = [
  { value: 1, label: "1" },
  { value: 10, label: "10" },
  { value: 20, label: "20" },
  { value: 50, label: "50" },
  { value: 100, label: "100" },
  { value: 500, label: "500" },
  { value: 5000, label: "5000" },
] as const;

export const evalueOptionsBlast = [
  { value: 0.0001, label: "0.0001" },
  { value: 0.001, label: "0.001" },
  { value: 0.01, label: "0.01" },
  { value: 0.1, label: "0.1" },
  { value: 1, label: "1" },
  { value: 10, label: "10" },
  { value: 100, label: "100" },
  { value: 1000, label: "1000" },
  { value: 10000, label: "10000" },
] as const;

const dbSourceMap: Record<
  BlastFormData["db_precomputed_database"],
  BlastFormData["db_source"]
> = {
  "bacteria-archaea": "precomputed_database",
  "viral-reference": "precomputed_database",
  selGenome: "genome_list",
  selGroup: "genome_group",
  selFeatureGroup: "feature_group",
  selTaxon: "taxon_list",
  selFasta: "fasta_file",
};

export function resolveDbSource(
  database: BlastFormData["db_precomputed_database"] | undefined,
): BlastFormData["db_source"] {
  return dbSourceMap[database ?? defaultBlastFormValues.db_precomputed_database];
}

export function useBlastDatabaseTypes(form: AnyFormApi) {
  const blastProgram = useSelector(
    form.store,
    (s) => (s.values as BlastFormData).blast_program,
  );
  const dbPrecomputedDatabase = useSelector(
    form.store,
    (s) => (s.values as BlastFormData).db_precomputed_database,
  );

  return getAvailableBlastDatabaseTypes(blastProgram, dbPrecomputedDatabase);
}

export function useBlastProgramTracking(form: AnyFormApi) {
  const currentBlastProgram = useSelector(
    form.store,
    (s) => (s.values as BlastFormData).blast_program,
  );
  return currentBlastProgram;
}
