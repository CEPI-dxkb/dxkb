import type { DataFieldMap } from "@/constants/datafields/types";
import type {
  DataResource,
  FieldType,
  ResourceField,
  RqlFieldOperator,
} from "./types";

export class DataApiValidationError extends Error {
  readonly status = 400;

  constructor(message: string) {
    super(message);
    this.name = "DataApiValidationError";
  }
}

export const resourceIds: Record<DataResource, string> = {
  taxonomy: "taxon_id",
  genome: "genome_id",
  genome_amr: "id",
  genome_feature: "feature_id",
  epitope: "epitope_id",
  epitope_assay: "assay_id",
  surveillance: "id",
  serology: "id",
  strain: "id",
  protein_feature: "id",
  protein_structure: "pdb_id",
  experiment: "exp_id",
  bioset: "bioset_id",
  genome_sequence: "sequence_id",
  sequence_feature: "id",
  ppi: "id",
  sp_gene: "id",
};

export const alternateIdentifiers: Partial<
  Record<DataResource, readonly string[]>
> = {
  genome_feature: ["patric_id"],
  surveillance: ["sample_identifier", "pathogen_test_type"],
  serology: ["sample_identifier", "test_type"],
};

const numericFields = new Set([
  "taxon_id",
  "taxon_id_a",
  "taxon_id_b",
  "genome_length",
  "contigs",
  "patric_cds",
  "collection_year",
  "start",
  "end",
  "length",
  "na_length",
  "aa_length",
  "gc_content",
  "segment_count",
  "entity_count",
  "classifier_score",
  "score",
  "resolution",
  "collection_latitude",
  "collection_longitude",
  "host_age",
  "sequencing_depth",
  "total_assays",
  "samples",
  "biosets",
  "bcell_assays",
  "tcell_assays",
  "mhc_assays",
  "genetic_code",
  "parent_id",
  "genomes",
]);
// `reference_genome` is the text "Reference" or "Representative"; typed as a
// boolean, `eq(reference_genome,Representative)` is rejected.
const booleanFields = new Set(["public"]);
const dateFields = new Set([
  "date_created",
  "date_inserted",
  "date_modified",
  "date_updated",
  "collection_date",
  "completion_date",
  "embargo_end_date",
  "last_update_date",
  "release_date",
  "sample_receipt_date",
  "submission_date",
]);
const phraseFields = new Set(["strain", "pathogen_test_type"]);
const multipleFields: Partial<Record<DataResource, ReadonlySet<string>>> = {
  taxonomy: new Set(["other_names", "lineage_ids", "lineage_names"]),
  // Both fields arrive as lists; declaring them `multiple` also stops the
  // legacy Search table offering server sorts Solr rejects.
  genome_amr: new Set(["evidence", "pmid"]),
  epitope: new Set(["assay_results", "host_name", "taxon_lineage_ids"]),
  surveillance: new Set(["pathogen_test_type", "taxon_lineage_ids"]),
  serology: new Set(["taxon_lineage_ids"]),
  experiment: new Set([
    "organism",
    "strain",
    "taxon_id",
    "taxon_lineage_ids",
    "genome_id",
    "treatment_type",
    "treatment_name",
    "treatment_amount",
    "treatment_duration",
  ]),
  protein_structure: new Set([
    "organism_name",
    "taxon_id",
    "taxon_lineage_ids",
    "taxon_lineage_names",
    "uniprotkb_accession",
    "gene",
    "product",
    "sequence_md5",
    "method",
    "pmid",
    "institution",
    "authors",
  ]),
  strain: new Set([
    "taxon_lineage_ids",
    "taxon_lineage_names",
    "genome_ids",
    "genbank_accessions",
    "1_pb2",
    "2_pb1",
    "3_pa",
    "4_ha",
    "5_np",
    "6_na",
    "7_mp",
    "8_ns",
    "s",
    "m",
    "l",
    "other_segments",
  ]),
};
/**
 * Fields the Data API can count that no view offers as a filter, so their
 * datafields entry keeps `facet: false` (the Genome list would otherwise grow
 * a filter for each). The Influenza Search page lists their values.
 */
const facetOnlyFields: Partial<Record<DataResource, ReadonlySet<string>>> = {
  genome: new Set(["subclade", "isolation_source"]),
};
const equalityOperators = ["eq", "ne", "in"] as const;
const orderedOperators = [
  ...equalityOperators,
  "lt",
  "le",
  "gt",
  "ge",
] as const satisfies readonly RqlFieldOperator[];

function inferType(name: string): FieldType {
  if (numericFields.has(name) || name.endsWith("_count")) return "number";
  if (booleanFields.has(name)) return "boolean";
  if (dateFields.has(name) || name.endsWith("_date")) return "date";
  return "string";
}

export function isDataResource(value: string): value is DataResource {
  return Object.hasOwn(resourceIds, value);
}

/**
 * Derives `ResourceField` metadata for a single resource from its own
 * `DataFieldMap`, without importing any other resource's `datafields/*` map or
 * server `zod` schemas.
 */
export function deriveResourceFields(
  resource: string,
  source?: DataFieldMap,
): Record<string, ResourceField> {
  if (!isDataResource(resource)) {
    throw new DataApiValidationError(`Unsupported data resource: ${resource}`);
  }
  const names = Object.values(source ?? {}).map((field) => field.field);
  names.push(resourceIds[resource]);

  return Object.fromEntries(
    [...new Set(names)].map((name) => {
      const metadata = source
        ? Object.values(source).find((field) => field.field === name)
        : undefined;
      const cardinality: ResourceField["cardinality"] = multipleFields[
        resource
      ]?.has(name)
        ? "multiple"
        : "scalar";
      const type = inferType(name);
      return [
        name,
        {
          type,
          cardinality,
          sortable: cardinality === "scalar" && metadata?.sortable !== false,
          facet:
            metadata?.facet === true ||
            facetOnlyFields[resource]?.has(name) === true,
          quote:
            resource === "serology" && name === "test_type"
              ? "never"
              : phraseFields.has(name)
                ? "always"
                : "auto",
          operators:
            type === "number" || type === "date"
              ? orderedOperators
              : equalityOperators,
        } satisfies ResourceField,
      ];
    }),
  );
}

/**
 * Closed `filterValues` for the boolean fields among `fields`: the gateway
 * rejects a boolean filter with any value but `true` or `false`, so collection
 * state drops anything else before it reaches the backend.
 */
export function booleanFilterValues(
  fields: readonly string[],
): Record<string, readonly string[]> {
  return Object.fromEntries(
    fields
      .filter((field) => booleanFields.has(field))
      .map((field) => [field, ["true", "false"] as const]),
  );
}
