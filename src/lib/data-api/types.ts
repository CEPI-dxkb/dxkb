import type * as z from "@/lib/zod-mini";

export const maxExportRows = 10_000;
/**
 * Here rather than in `./validation` so the browser client can size requests
 * without bundling the validators.
 */
export const maxRequestBytes = 32_000;

export const dataResources = [
  "taxonomy",
  "genome",
  "genome_amr",
  "genome_feature",
  "epitope",
  "epitope_assay",
  "surveillance",
  "serology",
  "strain",
  "protein_feature",
  "protein_structure",
  "experiment",
  "bioset",
  "genome_sequence",
  "sequence_feature",
  "ppi",
  "sp_gene",
] as const;

export type DataResource = (typeof dataResources)[number];
export type FieldType = "string" | "number" | "boolean" | "date";
export type SortDirection = "asc" | "desc";
export type RqlFieldOperator = "eq" | "ne" | "lt" | "le" | "gt" | "ge" | "in";

export interface ResourceField {
  type: FieldType;
  cardinality: "scalar" | "multiple";
  sortable: boolean;
  facet: boolean;
  quote: "always" | "auto" | "never";
  operators: readonly RqlFieldOperator[];
}

export interface ResourceDefinition<
  T extends Record<string, unknown> = Record<string, unknown>,
> {
  idField: string;
  identifierFields: readonly string[];
  fields: Readonly<Record<string, ResourceField>>;
  schema: z.ZodMiniType<T>;
}

export interface SortKey {
  field: string;
  direction: SortDirection;
}

export interface DataSort extends SortKey {
  then?: readonly SortKey[];
}

export function sortKeys(sort: DataSort): readonly SortKey[] {
  return [
    { field: sort.field, direction: sort.direction },
    ...(sort.then ?? []),
  ];
}

/** How many buckets a facet counts unless the request names more. */
export const defaultFacetLimit = 100;
/**
 * The most buckets one facet may ask for. Above the default for a field whose
 * values a list has to show whole (a few thousand isolation sources), far below
 * what makes a response heavy.
 */
export const maxFacetLimit = 5_000;

export interface CollectionRequest {
  operation: "collection";
  rql?: string;
  keyword?: string;
  keywordMode?: "exact" | "prefix";
  page?: number;
  pageSize?: number;
  sort?: DataSort;
  fields?: string[];
  facets?: string[];
  /** Buckets counted per facet, `defaultFacetLimit` when absent, at most `maxFacetLimit`. */
  facetLimit?: number;
}

export interface MemberRequest {
  operation: "member";
  id: string;
  idField?: string;
  fields?: string[];
}

export interface SelectedRequest {
  operation: "selected";
  ids: string[];
  fields?: string[];
}

export interface ExportRequest {
  operation: "export";
  rql?: string;
  keyword?: string;
  keywordMode?: "exact" | "prefix";
  fields: string[];
  limit: number;
  offset?: number;
  sort?: DataSort;
}

export type DataApiRequest =
  CollectionRequest | MemberRequest | SelectedRequest | ExportRequest;

export interface FacetBucket {
  value: string | number | boolean;
  count: number;
}

export interface CollectionResult<T extends Record<string, unknown>> {
  rows: T[];
  total: number;
  facets: Partial<Record<string, FacetBucket[]>>;
  page: number;
  pageSize: number;
}

export interface MemberResult<T extends Record<string, unknown>> {
  row: T | null;
}

export interface RowsResult<T extends Record<string, unknown>> {
  rows: T[];
}

/**
 * `total` is how many rows the query matches, from the Data API's `Content-Range`
 * (`items 0-N/TOTAL`). It is absent, not zero, when the upstream sent no usable count, so a
 * caller cannot mistake a missing header for an empty or complete result.
 */
export interface ExportResult<T extends Record<string, unknown>>
  extends RowsResult<T> {
  total?: number;
}

export interface TaxonChildrenResult {
  rows: Record<string, unknown>[];
}

/** A requested parent with no qualifying children is absent rather than `0`. */
export interface TaxonChildCountsResult {
  counts: Record<string, number>;
}
