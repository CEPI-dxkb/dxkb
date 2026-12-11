// The browser sends only the keyword; the route builds every query here so it never forwards caller-written RQL with the caller's token.

import { allTermSearchTypes } from "@/constants/search-info";
import type { DataApiMultiQuery } from "@/lib/data-api/repository";
import { keywordQuery } from "@/lib/data-api/keyword-terms";
import { keywordClauses, taxonomyKeywordClause } from "@/lib/data-api/rql";
import {
  genomeScopeRql,
  nonDeprecatedGenomeClause,
} from "@/lib/services/organisms/genome-scope";
import { rqlAnd } from "@/lib/views/rql";

/** Rows each type shows at first and after "Show more"; all are fetched up front so columns size for every row. */
export const previewRowCount = 5;
export const expandedRowCount = 10;

export const maxSearchKeywordLength = 500;

/** Text without terms (blank, `""`, a lone `OR`) would build an empty and(), which the Data API rejects. */
export function isSearchableKeyword(keyword: string): boolean {
  return keywordQuery(keyword).length > 0;
}

/**
 * Per-type field projections for All-Types Search: only the fields read by
 * `describe` / `taxonIdsOf` / `bestTaxonDoc` are requested from Solr so each
 * 10-doc card does not pull all 80-100+ schema columns (and avoids digit-prefixed
 * strain segment columns that RQL `select(...)` cannot parse).
 */
export const typeSearchSelectFields = {
  taxonomy: [
    "taxon_id",
    "taxon_name",
    "taxon_rank",
    "other_names",
    "genetic_code",
    "lineage_ids",
    "lineage_names",
    "lineage_ranks",
  ],
  genome: [
    "genome_id",
    "genome_name",
    "host_name",
    "species",
    "isolation_country",
    "collection_year",
    "collection_date",
    "subtype",
    "serovar",
    "genome_status",
    "genome_quality",
    "genome_length",
    "contigs",
    "genbank_accessions",
    "gc_content",
  ],
  strain: [
    "id",
    "strain",
    "subtype",
    "h_type",
    "species",
    "host_common_name",
    "host_name",
    "isolation_country",
    "collection_year",
    "segment_count",
    "status",
    "host_group",
    "geographic_group",
    "genbank_accessions",
  ],
  genome_feature: [
    "feature_id",
    "patric_id",
    "feature_type",
    "product",
    "gene",
    "location",
    "strand",
    "genome_name",
    "annotation",
    "na_length",
    "aa_length",
    "accession",
  ],
  protein_feature: [
    "id",
    "feature_id",
    "patric_id",
    "interpro_description",
    "description",
    "source",
    "source_id",
    "product",
    "genome_name",
    "start",
    "end",
    "e_value",
    "evidence",
    "gene",
    "interpro_id",
  ],
  epitope: [
    "epitope_id",
    "epitope_sequence",
    "protein_name",
    "organism",
    "start",
    "end",
    "epitope_type",
    "assay_results",
    "host_name",
    "tcell_assays",
    "bcell_assays",
  ],
  protein_structure: [
    "pdb_id",
    "title",
    "organism_name",
    "method",
    "resolution",
    "release_date",
    "authors",
    "pmid",
    "uniprotkb_accession",
    "gene",
    "product",
  ],
  surveillance: [
    "id",
    "sample_identifier",
    "pathogen_test_type",
    "host_common_name",
    "host_species",
    "collection_country",
    "collection_date",
    "collector_institution",
    "contributing_institution",
    "pathogen_type",
    "pathogen_test_result",
    "collection_state_province",
  ],
  serology: [
    "id",
    "sample_identifier",
    "test_type",
    "host_common_name",
    "collection_country",
    "collection_date",
    "strain",
    "test_result",
    "serotype",
    "test_pathogen",
  ],
  experiment: [
    "exp_id",
    "exp_title",
    "exp_name",
    "exp_description",
    "organism",
    "measurement_technique",
    "biosets",
    "public_repository",
    "public_identifier",
    "exp_type",
    "study_pi",
  ],
} as const satisfies Record<string, readonly string[]>;

const selectFieldsByType: Readonly<Record<string, readonly string[] | undefined>> =
  typeSearchSelectFields;

export function typeSearchQuery(
  id: string,
  keyword: string,
  limit: number,
): string {
  // Taxa also match plain words against `other_names`: the keyword field omits them, and a stored name often lacks the abbreviation people type ("SARS-CoV-2" is only an other name of "Severe acute respiratory syndrome coronavirus 2"). The `/taxonomy?keyword=` list builds the same predicate.
  let query =
    (id === "taxonomy" ? taxonomyKeywordClause(keyword, "exact") : undefined) ??
    rqlAnd(...keywordClauses(keyword, "exact"));
  if (id === "genome_feature")
    query += "&ne(annotation,brc1)&ne(feature_type,source)";
  // As the `/genome?keyword=` list it links to (`genomeBaseRql`), so the card counts its rows.
  if (id === "genome") query += `&${nonDeprecatedGenomeClause}`;
  // The stored `genomes` field only filters and ranks Taxa; the count shown comes from `taxonGenomeCountQueries`.
  if (id === "taxonomy") query += "&gt(genomes,1)";
  const selectFields = Object.hasOwn(selectFieldsByType, id)
    ? selectFieldsByType[id]
    : undefined;
  if (selectFields && selectFields.length > 0) {
    query += `&select(${selectFields.join(",")})`;
  }
  // Taxa by genome count, not score: score ranks "Swine influenza virus" (166 genomes) above "Influenza A virus" (1.9M).
  // Genomes by status, then quality, then score: plain `-score` ranks short partial records first (SARS-CoV-2 opens with 668 bp and 713 bp fragments). Ascending, "Complete" sorts before "Partial", "Plasmid" and "WGS", "Good" before "Poor", and a blank value last; relevance orders what is left. Only the preview order changes: the filter and the count are the `/genome?keyword=` list's. This departs from legacy BV-BRC (`AdvancedSearch.js` sorts every card but features by `-score`) on purpose.
  const sort =
    id === "genome_feature"
      ? "+annotation,-score"
      : id === "taxonomy"
        ? "-genomes"
        : id === "genome"
          ? "+genome_status,+genome_quality,-score"
          : "-score";
  return `${query}&limit(${String(limit)})&sort(${sort})`;
}

export function allTypesSearchQueries(
  keyword: string,
  limit = expandedRowCount,
): Record<string, DataApiMultiQuery> {
  return Object.fromEntries(
    allTermSearchTypes.map((type) => [
      type.id,
      {
        dataType: type.id,
        accept: "application/solr+json",
        query: typeSearchQuery(type.id, keyword, limit),
      },
    ]),
  );
}

export const taxonGenomeCountKeyPrefix = "taxonGenomes:";

/** The per-taxon genome count the Taxonomy header shows (lineage less Deprecated), as a `limit(1)` count query per taxon. `taxonIds` must be digit strings: the route filters them before calling. */
export function taxonGenomeCountQueries(
  taxonIds: readonly string[],
): Record<string, DataApiMultiQuery> {
  return Object.fromEntries(
    taxonIds.map((taxonId) => [
      `${taxonGenomeCountKeyPrefix}${taxonId}`,
      {
        dataType: "genome",
        accept: "application/solr+json",
        query: `${genomeScopeRql(Number(taxonId))}&select(genome_id)&limit(1)`,
      },
    ]),
  );
}
