import { rangeClause } from "@/lib/influenza-search/range";
import { rqlAnd, rqlAnyOf, rqlEq } from "@/lib/views/rql";

export type RangeKind = "year" | "date" | "length";

export interface SearchFieldSpec {
  id: string;
  label: string;
  placeholder: string;
  field: string;
  wide?: boolean;
}

export interface SearchCardSpec {
  title: string;
  fields: readonly SearchFieldSpec[];
}

export interface AdvancedSearchSpec {
  listPath: string;
  cards: readonly SearchCardSpec[];
  // Text-field ids in the order their clauses are written, where that differs from the drawing order.
  clauseOrder?: readonly string[];
  // `instant`: a Solr date field, which answers a bare `YYYY-MM-DD` bound with 400 "Invalid Date String".
  ranges?: readonly { kind: RangeKind; field: string; instant?: true }[];
  flags?: readonly { id: string; label: string; field: string; value: string }[];
  anyOf?: { title: string; id: string; field: string; options: readonly string[] };
}

export interface AdvancedSearchValues {
  text: Readonly<Partial<Record<string, string>>>;
  flags: readonly string[];
  picked: readonly string[];
}

function taxonName(field: string): SearchFieldSpec {
  return { id: "taxon-name", label: "Taxon Name", placeholder: "e.g. Influenza A virus", field };
}

const genomeId: SearchFieldSpec = { id: "genome-id", label: "Genome ID", placeholder: "e.g. 1332244.20", field: "genome_id" };
const bvbrcId: SearchFieldSpec = { id: "patric-id", label: "BV-BRC ID", placeholder: "e.g. fig|1332244.20.peg.1", field: "patric_id" };

function geographyCard(country: "collection" | "isolation"): SearchCardSpec {
  return {
    title: "Geography",
    fields: [
      { id: "geographic-group", label: "Geographic Group", placeholder: "e.g. Asia", field: "geographic_group" },
      {
        id: `${country}-country`,
        label: country === "collection" ? "Collection Country" : "Isolation Country",
        placeholder: "e.g. China",
        field: `${country}_country`,
      },
    ],
  };
}

export const advancedSearchSpecs: Readonly<Partial<Record<string, AdvancedSearchSpec>>> = {
  genome: {
    listPath: "/genome",
    cards: [
      {
        title: "Pathogen / Genome",
        fields: [
          taxonName("taxon_lineage_names"),
          genomeId,
          { id: "genome-name", label: "Genome Name", placeholder: "e.g. Influenza A virus (A/Shanghai/02/2013(H7N9))", field: "genome_name" },
          { id: "host-name", label: "Host Name", placeholder: "e.g. Homo sapiens", field: "host_name" },
          { id: "isolation-country", label: "Isolation Country", placeholder: "e.g. China", field: "isolation_country" },
        ],
      },
    ],
    clauseOrder: ["genome-id", "genome-name", "taxon-name", "host-name", "isolation-country"],
    ranges: [
      { kind: "date", field: "collection_date" },
      { kind: "length", field: "genome_length" },
    ],
    flags: [{ id: "complete-only", label: "Complete genomes only", field: "genome_status", value: "Complete" }],
  },
  taxonomy: {
    listPath: "/taxonomy",
    cards: [
      {
        title: "Taxon",
        fields: [
          { id: "taxon-id", label: "Taxon ID", placeholder: "e.g. 11320", field: "taxon_id" },
          taxonName("taxon_name"),
          { id: "taxon-rank", label: "Taxon Rank", placeholder: "e.g. genus", field: "taxon_rank" },
        ],
      },
    ],
  },
  genome_feature: {
    listPath: "/feature",
    cards: [
      {
        title: "Genome",
        fields: [
          genomeId,
          { id: "genome-name", label: "Genome Name", placeholder: "e.g. Influenza A virus", field: "genome_name" },
          { id: "taxon-id", label: "Taxon ID", placeholder: "e.g. 11320", field: "taxon_id" },
          { id: "accession", label: "Accession", placeholder: "e.g. NC_002016", field: "accession" },
        ],
      },
      {
        title: "Feature",
        fields: [
          { id: "feature-type", label: "Feature Type", placeholder: "e.g. CDS", field: "feature_type" },
          { id: "annotation", label: "Annotation", placeholder: "e.g. PATRIC", field: "annotation" },
          { id: "gene", label: "Gene", placeholder: "e.g. PB1", field: "gene" },
          { id: "product", label: "Product", placeholder: "e.g. RNA-directed RNA polymerase catalytic subunit", field: "product" },
          { id: "go-term", label: "GO Term", placeholder: "e.g. GO:0003968", field: "go" },
        ],
      },
      {
        title: "Identifiers",
        fields: [
          bvbrcId,
          { id: "refseq-locus-tag", label: "RefSeq Locus Tag", placeholder: "e.g. AFG23627", field: "refseq_locus_tag" },
          { id: "uniprotkb-accession", label: "UniProtKB Accession", placeholder: "e.g. P03433", field: "uniprotkb_accession" },
          { id: "plfam-id", label: "PLFam ID", placeholder: "e.g. PLF_11234_00000001", field: "plfam_id" },
          { id: "pgfam-id", label: "PGFam ID", placeholder: "e.g. PGF_00000001", field: "pgfam_id" },
        ],
      },
    ],
    clauseOrder: [
      "genome-id",
      "genome-name",
      "taxon-id",
      "accession",
      "feature-type",
      "annotation",
      "gene",
      "product",
      "patric-id",
      "refseq-locus-tag",
      "uniprotkb-accession",
      "plfam-id",
      "pgfam-id",
      "go-term",
    ],
  },
  strain: {
    listPath: "/strain",
    cards: [
      { title: "Pathogen", fields: [taxonName("taxon_lineage_names")] },
      {
        title: "Host",
        fields: [
          { id: "host-group", label: "Host Group", placeholder: "e.g. Human", field: "host_group" },
          { id: "host-common-name", label: "Host Common Name", placeholder: "e.g. Human", field: "host_common_name" },
        ],
      },
      geographyCard("isolation"),
    ],
    ranges: [{ kind: "year", field: "collection_year" }],
  },
  protein_feature: {
    listPath: "/domains-and-motifs",
    cards: [
      { title: "Pathogen / Genome", fields: [genomeId, bvbrcId] },
      {
        title: "Domain / Motif",
        fields: [
          { id: "source", label: "Source", placeholder: "e.g. CDD", field: "source" },
          { id: "source-id", label: "Source ID", placeholder: "e.g. cd00001", field: "source_id" },
          { id: "description", label: "Description", placeholder: "e.g. RNA-dependent RNA polymerase", field: "description" },
        ],
      },
    ],
  },
  epitope: {
    listPath: "/epitope",
    cards: [
      { title: "Pathogen", fields: [taxonName("organism")] },
      {
        title: "Epitope",
        fields: [
          { id: "epitope-id", label: "Epitope ID", placeholder: "e.g. 10001", field: "epitope_id" },
          { id: "epitope-type", label: "Epitope Type", placeholder: "e.g. Linear peptide", field: "epitope_type" },
          { id: "epitope-sequence", label: "Epitope Sequence", placeholder: "e.g. GILGFVFTL", field: "epitope_sequence", wide: true },
          { id: "protein-name", label: "Protein Name", placeholder: "e.g. Hemagglutinin", field: "protein_name" },
          { id: "protein-accession", label: "Protein Accession", placeholder: "e.g. P03437", field: "protein_accession" },
        ],
      },
    ],
    anyOf: { title: "Assay Results", id: "assay", field: "assay_results", options: ["Positive", "Negative"] },
  },
  protein_structure: {
    listPath: "/protein-structure",
    cards: [
      { title: "Pathogen / Genome", fields: [taxonName("taxon_lineage_names"), genomeId, bvbrcId] },
      {
        title: "Structure",
        fields: [
          { id: "pdb-id", label: "PDB ID", placeholder: "e.g. 1RUZ", field: "pdb_id" },
          { id: "description", label: "Description", placeholder: "e.g. Hemagglutinin", field: "title" },
          { id: "gene", label: "Gene", placeholder: "e.g. HA", field: "gene" },
          { id: "product", label: "Product", placeholder: "e.g. Hemagglutinin", field: "product" },
          { id: "method", label: "Method", placeholder: "e.g. X-RAY DIFFRACTION", field: "method" },
        ],
      },
    ],
  },
  surveillance: {
    listPath: "/surveillance",
    cards: [
      {
        title: "Pathogen",
        fields: [
          { id: "pathogen-test-type", label: "Pathogen Test Type", placeholder: "e.g. Influenza", field: "pathogen_test_type" },
          { id: "pathogen-type", label: "Pathogen Type", placeholder: "e.g. Virus", field: "pathogen_type" },
          { id: "pathogen-test-result", label: "Pathogen Test Result", placeholder: "e.g. Positive", field: "pathogen_test_result" },
          { id: "subtype", label: "Subtype", placeholder: "e.g. H3N2", field: "subtype" },
        ],
      },
      {
        title: "Host",
        fields: [
          { id: "host-group", label: "Host Group", placeholder: "e.g. Human", field: "host_group" },
          { id: "host-common-name", label: "Host Common Name", placeholder: "e.g. Human", field: "host_common_name" },
          { id: "host-species", label: "Host Species", placeholder: "e.g. Homo sapiens", field: "host_species" },
        ],
      },
      geographyCard("collection"),
    ],
    ranges: [{ kind: "year", field: "collection_year" }],
  },
  serology: {
    listPath: "/serology",
    cards: [
      {
        title: "Test",
        fields: [
          { id: "test-type", label: "Test Type", placeholder: "e.g. Hemagglutination Inhibition", field: "test_type" },
          { id: "test-result", label: "Test Result", placeholder: "e.g. Positive", field: "test_result" },
          { id: "serotype", label: "Serotype", placeholder: "e.g. H3N2", field: "serotype" },
        ],
      },
      {
        title: "Host",
        fields: [
          { id: "host-type", label: "Host Type", placeholder: "e.g. Avian", field: "host_type" },
          { id: "host-common-name", label: "Host Common Name", placeholder: "e.g. Chicken", field: "host_common_name" },
          { id: "host-species", label: "Host Species", placeholder: "e.g. Gallus gallus", field: "host_species" },
        ],
      },
      geographyCard("collection"),
    ],
    ranges: [
      { kind: "year", field: "collection_year" },
      { kind: "date", field: "collection_date", instant: true },
    ],
  },
  experiment: {
    listPath: "/experiment",
    cards: [
      {
        title: "Study",
        fields: [
          { id: "exp-id", label: "Experiment ID", placeholder: "e.g. 1234", field: "exp_id" },
          { id: "study-title", label: "Study Title", placeholder: "e.g. Influenza host response", field: "study_title" },
          { id: "study-description", label: "Study Description", placeholder: "e.g. RNA-seq", field: "study_description" },
          { id: "study-pi", label: "PI", placeholder: "e.g. Smith", field: "study_pi" },
          { id: "study-institution", label: "Institution", placeholder: "e.g. NIH", field: "study_institution" },
        ],
      },
      {
        title: "Experiment",
        fields: [
          { id: "exp-title", label: "Experiment Title", placeholder: "e.g. Time course", field: "exp_title" },
          { id: "exp-type", label: "Experiment Type", placeholder: "e.g. RNA-Seq", field: "exp_type" },
          { id: "measurement-technique", label: "Measurement Technique", placeholder: "e.g. microarray", field: "measurement_technique" },
          { id: "treatment-type", label: "Treatment Type", placeholder: "e.g. drug", field: "treatment_type" },
          { id: "treatment-name", label: "Treatment Name", placeholder: "e.g. oseltamivir", field: "treatment_name" },
        ],
      },
      {
        title: "Organism",
        fields: [
          { id: "organism", label: "Organism", placeholder: "e.g. Influenza A virus", field: "organism" },
          { id: "taxon-id", label: "Taxon ID", placeholder: "e.g. 11520", field: "taxon_id" },
          { id: "strain", label: "Strain", placeholder: "e.g. A/Puerto Rico/8/34", field: "strain" },
        ],
      },
    ],
  },
};

function clauseFields(spec: AdvancedSearchSpec): SearchFieldSpec[] {
  const fields = spec.cards.flatMap((card) => card.fields);
  const order = spec.clauseOrder;
  if (!order) return fields;
  return fields.toSorted((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

export function rangeInputId(kind: RangeKind, edge: "from" | "to"): string {
  return `${kind}-${edge}`;
}

const formDate = /^(\d{4})(?:-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?)?$/;

function formDay(year: string, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** The first and last day a `YYYY`, `YYYY-MM` or `YYYY-MM-DD` value stands for, or nothing for any other text or an impossible day. */
function datePeriod(value: string): { first: string; last: string } | undefined {
  const match = formDate.exec(value);
  if (!match) return undefined;
  const [, year, monthText, dayText] = match;
  const lastMonth = monthText ? Number(monthText) : 12;
  const monthEnd = new Date(0);
  monthEnd.setUTCFullYear(Number(year), lastMonth, 0);
  const day = dayText ? Number(dayText) : undefined;
  if (day !== undefined && day > monthEnd.getUTCDate()) return undefined;
  return {
    first: formDay(year, monthText ? lastMonth : 1, day ?? 1),
    last: formDay(year, lastMonth, day ?? monthEnd.getUTCDate()),
  };
}

/**
 * A To date as the last second of its period: a string `collection_date` compares as text, so `le(…,2013-12)` misses `2013-12-05` and `le(…,2013-12-05)` misses `2013-12-05T08:30:00Z`.
 * Other text is returned as typed.
 */
export function inclusiveDateUpperBound(value: string): string {
  const period = datePeriod(value);
  return period ? `${period.last}T23%3A59%3A59Z` : value;
}

/** A From date on an `instant` field as the first second of its period; other text is returned as typed. */
export function instantDateLowerBound(value: string): string {
  const period = datePeriod(value);
  return period ? `${period.first}T00%3A00%3A00Z` : value;
}

export function advancedSearchRql(
  spec: AdvancedSearchSpec,
  values: AdvancedSearchValues,
): string | undefined {
  const clauses: string[] = [];
  for (const { id, field } of clauseFields(spec)) {
    const value = values.text[id]?.trim() ?? "";
    if (value !== "") clauses.push(rqlEq(field, value));
  }
  for (const flag of spec.flags ?? []) {
    if (values.flags.includes(flag.id)) clauses.push(rqlEq(flag.field, flag.value));
  }
  for (const { kind, field, instant } of spec.ranges ?? []) {
    const from = values.text[rangeInputId(kind, "from")]?.trim();
    const to = values.text[rangeInputId(kind, "to")]?.trim();
    const range = rangeClause(
      field,
      kind === "date" && instant && from ? instantDateLowerBound(from) : from,
      kind === "date" && to ? inclusiveDateUpperBound(to) : to,
    );
    if (range) clauses.push(range);
  }
  const { anyOf } = spec;
  if (anyOf && values.picked.length > 0) {
    clauses.push(rqlAnyOf(values.picked.map((option) => rqlEq(anyOf.field, option))));
  }
  return clauses.length > 0 ? rqlAnd(...clauses) : undefined;
}
