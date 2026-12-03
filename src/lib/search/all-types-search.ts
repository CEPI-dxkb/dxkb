import { queryOptions } from "@tanstack/react-query";

import { allTermSearchTypes, searchHref } from "@/constants/search-info";
import { DataRepositoryError } from "@/lib/data-api/client";
import { cleanFeatureProduct } from "@/lib/feature-view/display";
import { cleanProteinFeatureValue } from "@/lib/protein-feature-view/display";
import { isTaxonId, taxonViewHeader } from "@/lib/taxonomy-view";
import {
  epitopeHref,
  epitopeIdFromRow,
  experimentHref,
  experimentIdFromRow,
  featureHref,
  featureIdFromRow,
  genomeHref,
  genomeIdFromRow,
  proteinStructureHref,
  serologyHref,
  serologyIdFromRow,
  strainHref,
  strainIdFromRow,
  surveillanceHref,
  surveillanceIdFromRow,
  taxonomyHref,
} from "@/lib/views/hrefs";
import {
  isSearchableKeyword,
  taxonGenomeCountKeyPrefix,
} from "./all-types-query";

export {
  expandedRowCount,
  previewRowCount,
  typeSearchQuery,
} from "./all-types-query";

/** Same-origin route, so the search gets the server's upstream budget, failure mapping and the user's token. */
export const allTypesSearchPath = "/api/data/search";

export type SearchDoc = Record<string, unknown>;

/** Unvalidated JSON: one malformed type must not take down the others. */
interface SolrResponse {
  result?: { response?: { docs?: SearchDoc[]; numFound: number } };
}

export type TypeMatches = Partial<Record<string, SolrResponse>>;

async function searchResponseError(
  response: Response,
): Promise<DataRepositoryError> {
  const payload: unknown = await response.json().catch(() => null);
  const body =
    payload && typeof payload === "object"
      ? (payload as { error?: unknown; code?: unknown })
      : {};
  return new DataRepositoryError(
    typeof body.error === "string" && body.error.trim()
      ? body.error
      : `Search request failed with status ${String(response.status)}.`,
    response.status,
    typeof body.code === "string" ? body.code : "request_failed",
  );
}

/** Failures keep the route's own message; a request that never reached the route says so rather than "Failed to fetch". */
export async function fetchTypeMatches(
  keyword: string,
  signal?: AbortSignal,
): Promise<TypeMatches> {
  let response: Response;
  try {
    response = await fetch(allTypesSearchPath, {
      method: "POST",
      credentials: "include",
      headers: {
        accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ keyword }),
      cache: "no-store",
      signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not reach the DXKB search service${reason ? ` (${reason})` : ""}. Check your connection and try again.`,
      { cause: error },
    );
  }
  if (!response.ok) throw await searchResponseError(response);
  return (await response.json()) as TypeMatches;
}

/** The theme color a status value is marked with: a record's completeness or quality, a test's result. */
export type FactTone = "success" | "warning" | "destructive" | "muted";

export interface RowFact {
  label: string;
  value: string;
  /** A status value, drawn with a colored marker. */
  tone?: FactTone;
  /** A count or measure, right-aligned in a column. */
  numeric?: boolean;
  /** An outside record (PubMed, GEO, GenBank), opened in a new tab. */
  href?: string;
}

export interface ResultRow {
  key: string;
  title: string;
  monoTitle: boolean;
  /** A second name line: other names, the strain, the record's gene. */
  subtitle: string;
  context: string;
  facts: RowFact[];
  id: string;
  href: string | null;
}

export interface TypeResults {
  id: string;
  label: string;
  count: number;
  listHref: string;
  contextLabel: string;
  rows: ResultRow[];
}

export interface TaxonMatch {
  name: string;
  taxonId: string;
  href: string | null;
  /** The Taxonomy header's count; `null` when it could not be counted. */
  genomes: number | null;
  rank: string;
  parents: string[];
}

export interface AllTypesResults {
  types: TypeResults[];
  total: number;
  bestMatch: TaxonMatch | null;
}

const contextLabelByType: Readonly<Record<string, string>> = {
  taxonomy: "Lineage",
  genome: "Origin",
  strain: "Species · Host",
  genome_feature: "Genome",
  protein_feature: "Product · Genome",
  epitope: "Protein · Organism",
  protein_structure: "Organism",
  surveillance: "Institution",
  serology: "Host · Country · Year",
  experiment: "Description",
};

function text(value: unknown): string {
  if (Array.isArray(value))
    return value
      .filter((item) => typeof item === "string" || typeof item === "number")
      .map(String)
      .filter(Boolean)
      .join(", ");
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "";
}

function first(value: unknown): string {
  return Array.isArray(value) ? text(value[0]) : text(value);
}

function year(value: unknown): string {
  return first(value).slice(0, 4);
}

function join(parts: string[], separator = " · "): string {
  return parts.filter(Boolean).join(separator);
}

type FactEntry = readonly [string, string] | RowFact;

function facts(entries: FactEntry[]): RowFact[] {
  return entries
    .map((entry): RowFact =>
      "label" in entry ? entry : { label: entry[0], value: entry[1] },
    )
    .filter((fact) => fact.value !== "");
}

function status(label: string, value: string): RowFact {
  const tone: FactTone | undefined = /^(complete|good)$/i.test(value)
    ? "success"
    : /^(partial|fair)$/i.test(value)
      ? "warning"
      : /^poor$/i.test(value)
        ? "destructive"
        : undefined;
  return { label, value, tone };
}

/** A positive result is the one to notice: a pathogen found, an epitope recognized. */
function result(label: string, value: string): RowFact {
  const tone: FactTone | undefined = /positive/i.test(value)
    ? "destructive"
    : /negative/i.test(value)
      ? "muted"
      : undefined;
  return { label, value, tone };
}

function numeric(label: string, value: string): RowFact {
  return { label, value, numeric: true };
}

function linked(label: string, value: string, href: string): RowFact {
  return { label, value, href: value ? href : undefined };
}

function day(value: unknown): string {
  return first(value).slice(0, 10);
}

/** "Lee, K.K. et al." */
function authorsOf(value: unknown): string {
  const names = stringList(value);
  if (names.length === 0) return "";
  return names.length === 1 ? names[0] : `${names[0]} et al.`;
}

/** A genome's accessions arrive as one comma-joined string ("NC_026438,NC_026435,…"), a strain's as a list. */
function accessionsOf(value: unknown): string[] {
  const items = Array.isArray(value) ? value.map(text) : text(value).split(",");
  return items.map((item) => item.trim()).filter(Boolean);
}

/** The first accession and how many follow ("NC_026438 +7"), linked to all of them, as the genome page links its accessions. */
function genbank(value: unknown): RowFact {
  const accessions = accessionsOf(value);
  const [head = ""] = accessions;
  return linked(
    "GenBank",
    accessions.length > 1
      ? `${head} +${String(accessions.length - 1)}`
      : head,
    `https://www.ncbi.nlm.nih.gov/nuccore/${accessions.join(",")}`,
  );
}

function percent(value: unknown): string {
  const raw = Number(text(value));
  return text(value) && Number.isFinite(raw) ? `${raw.toFixed(1)}%` : "";
}

const countFormat = new Intl.NumberFormat("en-US");
const compactFormat = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function formatCount(count: number): string {
  return countFormat.format(count);
}

export function formatCompact(count: number): string {
  return compactFormat.format(count);
}

function counted(value: unknown, noun: string): string {
  const raw = text(value);
  if (!raw) return "";
  return `${formatCount(Number(raw))} ${noun}${raw === "1" ? "" : "s"}`;
}

function measured(value: unknown, unit: string): string {
  const raw = text(value);
  return raw ? `${formatCount(Number(raw))} ${unit}` : "";
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

/** A taxon doc's ancestors, filtered the way the taxon-page breadcrumb filters them, so search and the breadcrumb never disagree. */
function searchLineage(doc: SearchDoc): string[] {
  return taxonViewHeader({
    taxonId: text(doc.taxon_id),
    lineageIds: stringList(doc.lineage_ids),
    lineageNames: stringList(doc.lineage_names),
    lineageRanks: stringList(doc.lineage_ranks),
  }).ancestors.map((crumb) => crumb.name);
}

/** Genome counts by taxon ID, from the route's `taxonGenomes:<id>` entries. */
type TaxonGenomeCounts = Readonly<Partial<Record<string, number>>>;

function readTaxonGenomeCounts(
  matches: TypeMatches | undefined,
): TaxonGenomeCounts {
  const counts: Record<string, number> = {};
  for (const [key, match] of Object.entries(matches ?? {})) {
    if (!key.startsWith(taxonGenomeCountKeyPrefix)) continue;
    const numFound = match?.result?.response?.numFound;
    if (typeof numFound === "number")
      counts[key.slice(taxonGenomeCountKeyPrefix.length)] = numFound;
  }
  return counts;
}

function describe(
  id: string,
  doc: SearchDoc,
  index: number,
  taxonGenomeCounts: TaxonGenomeCounts,
): ResultRow {
  const base = {
    key: `${id}-${String(index)}`,
    monoTitle: false,
    subtitle: "",
  };
  switch (id) {
    case "taxonomy": {
      const taxonId = text(doc.taxon_id);
      const genomes = taxonGenomeCounts[taxonId];
      return {
        ...base,
        key: taxonId || base.key,
        title: text(doc.taxon_name),
        context: searchLineage(doc).join(" › "),
        subtitle: otherNamesOf(doc).slice(0, 3).join(", "),
        facts: facts([
          ["Rank", text(doc.taxon_rank)],
          numeric(
            "Genomes",
            genomes === undefined ? "" : counted(genomes, "genome"),
          ),
          ["Genetic code", text(doc.genetic_code)],
        ]),
        id: taxonId,
        href: isTaxonId(taxonId) ? taxonomyHref(taxonId) : null,
      };
    }
    case "genome": {
      const genomeId = genomeIdFromRow(doc);
      return {
        ...base,
        key: genomeId ?? base.key,
        title: text(doc.genome_name),
        context: join([
          text(doc.host_name) || text(doc.species),
          text(doc.isolation_country),
          year(doc.collection_year ?? doc.collection_date),
        ]),
        facts: facts([
          ["Subtype", text(doc.subtype) || text(doc.serovar)],
          status("Status", text(doc.genome_status)),
          status("Quality", text(doc.genome_quality)),
          numeric("Length", measured(doc.genome_length, "bp")),
          numeric("Contigs", counted(doc.contigs, "contig")),
          genbank(doc.genbank_accessions),
          numeric("GC content", percent(doc.gc_content)),
        ]),
        id: genomeId ?? "",
        href: genomeId ? genomeHref(genomeId) : null,
      };
    }
    case "strain": {
      // The record ID, not the strain name: legacy links the name as a
      // phrase, which opens every strain sharing that prefix.
      const strainId = strainIdFromRow(doc);
      return {
        ...base,
        key: strainId ?? base.key,
        title: text(doc.strain),
        subtitle: text(doc.subtype) || text(doc.h_type),
        context: join([
          text(doc.species),
          text(doc.host_common_name) || text(doc.host_name),
          text(doc.isolation_country),
        ]),
        facts: facts([
          ["Year", text(doc.collection_year)],
          numeric("Segments", counted(doc.segment_count, "segment")),
          status("Status", text(doc.status)),
          ["Host group", text(doc.host_group)],
          ["Region", text(doc.geographic_group)],
        ]),
        id: first(doc.genbank_accessions),
        href: strainId ? strainHref(strainId) : null,
      };
    }
    case "genome_feature": {
      // A Feature doc has no `id`, and the top features can share a genome.
      const featureId = featureIdFromRow(doc);
      const featureType = text(doc.feature_type);
      return {
        ...base,
        key: featureId ?? base.key,
        // The Data API stores "undefined <feature_type>" as the product of many PATRIC features (a gap reads "undefined gap"), which would defeat this `||`.
        title: join(
          [
            cleanFeatureProduct(doc.product, featureType) || featureType,
            text(doc.gene),
          ],
          " | ",
        ),
        subtitle: text(doc.location)
          ? join([
              text(doc.location),
              text(doc.strand) && `${text(doc.strand)} strand`,
            ])
          : "",
        context: text(doc.genome_name),
        facts: facts([
          ["Type", featureType],
          ["Source", text(doc.annotation)],
          numeric("Length", measured(doc.na_length, "nt")),
          numeric("Protein", measured(doc.aa_length, "aa")),
          linked(
            "Accession",
            text(doc.accession),
            `https://www.ncbi.nlm.nih.gov/nuccore/${text(doc.accession)}`,
          ),
        ]),
        id: text(doc.patric_id) || (featureId ?? ""),
        href: featureId ? featureHref(featureId) : null,
      };
    }
    case "protein_feature": {
      const featureId = featureIdFromRow(doc);
      return {
        ...base,
        key: text(doc.id) || base.key,
        // The Data API writes a lone "-" for a missing InterPro entry, which would defeat this `||` chain; `source source_id` (always real) is the last resort.
        title:
          cleanProteinFeatureValue(doc.interpro_description) ||
          cleanProteinFeatureValue(doc.description) ||
          join([text(doc.source), text(doc.source_id)], " "),
        context: join([text(doc.product), text(doc.genome_name)]),
        facts: facts([
          ["Source", join([text(doc.source), text(doc.source_id)], " ")],
          [
            "Position",
            doc.start != null ? `${text(doc.start)}–${text(doc.end)}` : "",
          ],
          numeric("E-value", cleanProteinFeatureValue(doc.e_value)),
          ["Signature", cleanProteinFeatureValue(doc.description)],
          ["Evidence", text(doc.evidence)],
        ]),
        subtitle: text(doc.gene),
        id: cleanProteinFeatureValue(doc.interpro_id) || text(doc.source_id),
        href: featureId ? featureHref(featureId) : null,
      };
    }
    case "epitope": {
      const epitopeId = epitopeIdFromRow(doc);
      return {
        ...base,
        key: epitopeId ?? base.key,
        monoTitle: true,
        title: text(doc.epitope_sequence),
        context: join([text(doc.protein_name), text(doc.organism)]),
        subtitle:
          doc.start != null
            ? `Residues ${text(doc.start)}–${text(doc.end)}`
            : "",
        facts: facts([
          ["Type", text(doc.epitope_type)],
          result("Assay", first(doc.assay_results)),
          ["Host", first(doc.host_name)],
          numeric("T-cell assays", text(doc.tcell_assays)),
          numeric("B-cell assays", text(doc.bcell_assays)),
        ]),
        id: epitopeId ? `IEDB ${epitopeId}` : "",
        href: epitopeId ? epitopeHref(epitopeId) : null,
      };
    }
    case "protein_structure": {
      // One genome's protein can have many structures; the PDB ID tells them apart.
      const pdbId = text(doc.pdb_id);
      return {
        ...base,
        key: pdbId || base.key,
        title: text(doc.title),
        context: text(doc.organism_name),
        facts: facts([
          ["Method", first(doc.method)],
          numeric(
            "Resolution",
            doc.resolution != null ? `${text(doc.resolution)} Å` : "",
          ),
          ["Released", year(doc.release_date)],
          ["Authors", authorsOf(doc.authors)],
          linked(
            "PubMed",
            first(doc.pmid),
            `https://pubmed.ncbi.nlm.nih.gov/${first(doc.pmid)}/`,
          ),
          linked(
            "UniProt",
            first(doc.uniprotkb_accession),
            `https://www.uniprot.org/uniprotkb/${first(doc.uniprotkb_accession)}`,
          ),
        ]),
        subtitle: join([first(doc.gene), first(doc.product)]),
        id: pdbId,
        href: pdbId ? proteinStructureHref(pdbId) : null,
      };
    }
    case "surveillance": {
      const sampleId = surveillanceIdFromRow(doc);
      const testTypes = Array.isArray(doc.pathogen_test_type)
        ? doc.pathogen_test_type.filter(
            (value): value is string => typeof value === "string",
          )
        : typeof doc.pathogen_test_type === "string"
          ? [doc.pathogen_test_type]
          : [];
      return {
        ...base,
        key: text(doc.id) || base.key,
        title: join([
          text(doc.host_common_name) || text(doc.host_species),
          text(doc.collection_country),
          year(doc.collection_date),
        ]),
        context:
          text(doc.collector_institution) ||
          text(doc.contributing_institution),
        subtitle: text(doc.host_species),
        facts: facts([
          ["Pathogen", text(doc.pathogen_type)],
          ["Test", first(doc.pathogen_test_type)],
          result("Result", first(doc.pathogen_test_result)),
          ["Collected", day(doc.collection_date)],
          [
            "Location",
            join(
              [
                text(doc.collection_state_province),
                text(doc.collection_country),
              ],
              ", ",
            ),
          ],
        ]),
        id: sampleId ?? "",
        href: sampleId
          ? surveillanceHref(
              sampleId,
              testTypes.length === 1 ? testTypes[0] : undefined,
            )
          : null,
      };
    }
    case "serology": {
      const sampleId = serologyIdFromRow(doc);
      const testType = text(doc.test_type);
      return {
        ...base,
        key: text(doc.id) || base.key,
        title: sampleId ?? "",
        context: join([
          text(doc.host_common_name),
          text(doc.collection_country),
          year(doc.collection_date),
        ]),
        subtitle: text(doc.strain),
        facts: facts([
          ["Test", testType],
          result("Result", text(doc.test_result)),
          ["Serotype", first(doc.serotype)],
          ["Pathogen", text(doc.test_pathogen)],
          ["Collected", day(doc.collection_date)],
        ]),
        id: sampleId ?? "",
        href: sampleId ? serologyHref(sampleId, testType || undefined) : null,
      };
    }
    case "experiment": {
      // An Experiment ID can be all digits with a leading zero ("00042").
      const experimentId = experimentIdFromRow(doc);
      return {
        ...base,
        key: experimentId ?? base.key,
        title: text(doc.exp_title) || text(doc.exp_name),
        context: text(doc.exp_description),
        subtitle: text(doc.organism),
        facts: facts([
          ["Technique", text(doc.measurement_technique)],
          numeric("Biosets", counted(doc.biosets, "bioset")),
          text(doc.public_repository) === "GEO"
            ? linked(
                "Accession",
                text(doc.public_identifier),
                `https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=${text(doc.public_identifier)}`,
              )
            : ["Accession", text(doc.public_identifier)],
          ["Type", text(doc.exp_type)],
          ["Study PI", text(doc.study_pi)],
        ]),
        id: experimentId ?? "",
        href: experimentId ? experimentHref(experimentId) : null,
      };
    }
    default:
      return {
        ...base,
        key: text(doc.id) || base.key,
        title: text(doc.name) || text(doc.id) || "Untitled",
        context: text(doc.description),
        facts: [],
        id: text(doc.id),
        href: null,
      };
  }
}

export function describeRows(
  id: string,
  docs: SearchDoc[],
  taxonGenomeCounts: TaxonGenomeCounts = {},
): ResultRow[] {
  return docs.map((doc, index) => {
    const row = describe(id, doc, index, taxonGenomeCounts);
    return row.title ? row : { ...row, title: row.id || "Untitled" };
  });
}

/** Names compare by their words, so `SARS CoV "2"` (the normalized keyword), `SARS-CoV-2` and `sars-cov-2` are one key. A text with no words has an empty key, which matches nothing. */
function nameKey(value: string): string {
  return value
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .join(" ");
}

function otherNamesOf(doc: SearchDoc): string[] {
  const value = doc.other_names;
  if (typeof value === "string") return [value];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/**
 * The taxon the Best Match card shows: the one named as the keyword, else one with the keyword among its other names ("SARS-CoV-2", "HIV-1"), else the first row (the most genomes). Rows are sorted by genome count, so without this a taxon that merely lists the keyword as an other name ("Zaire ebolavirus" for "Ebola virus") would outrank the taxon of that name.
 * Only the docs the search returned are considered (the top `expandedRowCount` by genome count): there is no second query, so a match beyond them is not found.
 */
function bestTaxonDoc(
  docs: SearchDoc[] | undefined,
  keyword: string,
): SearchDoc | undefined {
  // A wildcard or `|` keyword is not a name: `nameKey` would drop those characters and read `Ebola virus*` as the name "Ebola virus". The Taxa query skips its other-names branch for them too.
  const key = /[*?|]/.test(keyword) ? "" : nameKey(keyword);
  if (key) {
    const byName = docs?.find((doc) => nameKey(text(doc.taxon_name)) === key);
    if (byName) return byName;
    const byOtherName = docs?.find((doc) =>
      otherNamesOf(doc).some((name) => nameKey(name) === key),
    );
    if (byOtherName) return byOtherName;
  }
  return docs?.at(0);
}

function taxonMatchOf(
  doc: SearchDoc | undefined,
  taxonGenomeCounts: TaxonGenomeCounts,
): TaxonMatch | null {
  const name = text(doc?.taxon_name);
  if (!doc || !name) return null;
  const taxonId = text(doc.taxon_id);
  const rank = text(doc.taxon_rank);
  return {
    name,
    taxonId,
    href: isTaxonId(taxonId) ? taxonomyHref(taxonId) : null,
    genomes: taxonGenomeCounts[taxonId] ?? null,
    rank: rank.charAt(0).toUpperCase() + rank.slice(1),
    parents: searchLineage(doc),
  };
}

export function toAllTypesResults(
  matches: TypeMatches | undefined,
  keyword: string,
): AllTypesResults {
  const taxonGenomeCounts = readTaxonGenomeCounts(matches);
  const types = allTermSearchTypes.map((type): TypeResults => {
    const response = matches?.[type.id]?.result?.response;
    return {
      id: type.id,
      label: type.typeTitle,
      count: response?.numFound ?? 0,
      listHref: searchHref(type, keyword),
      contextLabel: contextLabelByType[type.id] ?? "Context",
      rows: describeRows(type.id, response?.docs ?? [], taxonGenomeCounts),
    };
  });
  return {
    types,
    total: types.reduce((sum, type) => sum + type.count, 0),
    bestMatch: taxonMatchOf(
      bestTaxonDoc(matches?.taxonomy?.result?.response?.docs, keyword),
      taxonGenomeCounts,
    ),
  };
}

const allTypesSearchKeys = {
  all: ["all-types-search"] as const,
  overview: (account: string, keyword: string) =>
    [...allTypesSearchKeys.all, "overview", account, keyword] as const,
};

const completeSearchStaleMs = 10 * 60_000;

export function isCompleteTypeMatches(matches: TypeMatches | undefined): boolean {
  return (
    matches !== undefined &&
    allTermSearchTypes.every((type) => matches[type.id]?.result?.response)
  );
}

/** Cached per `account` because the search sends the session token, so private records appear in the answer. */
export function allTypesSearchQueryOptions(keyword: string, account: string) {
  return queryOptions({
    queryKey: allTypesSearchKeys.overview(account, keyword),
    queryFn: ({ signal }) => fetchTypeMatches(keyword, signal),
    // Text without terms would build an empty and(), which the Data API rejects.
    enabled: isSearchableKeyword(keyword),
    retry: false,
    // Slow backend search with slowly changing results; an answer missing a type is stale at once, so it searches again.
    staleTime: (query) =>
      isCompleteTypeMatches(query.state.data) ? completeSearchStaleMs : 0,
    gcTime: 30 * 60_000,
  });
}
