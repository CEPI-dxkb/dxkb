import * as z from "@/lib/zod-mini";

import { positiveIntegerIdPattern } from "./limits";

const identifier = z.string().check(z.minLength(1));
const stringOrNumber = z.union([z.string(), z.number()]);
const stringList = z.union([z.string(), z.array(z.string())]);
const scalarList = z.union([stringOrNumber, z.array(stringOrNumber)]);
const optionalString = z.optional(z.string());
const optionalStringOrNumber = z.optional(stringOrNumber);
const optionalStringList = z.optional(stringList);
const optionalScalarList = z.optional(scalarList);
const optionalStringArray = z.optional(z.array(z.string()));
const optionalTaxonomy = {
  taxon_id: optionalStringOrNumber,
  taxon_lineage_ids: z.optional(
    z.union([z.array(stringOrNumber), stringOrNumber]),
  ),
};

/**
 * The API returns `taxon_id` as a number while the app carries positive-integer
 * strings; accept either and normalize, so one numeric row cannot fail the
 * whole response.
 */
const taxonIdentifier = z
  .pipe(
    z.union([z.string(), z.number().check(z.int(), z.positive())]),
    z.transform(String),
  )
  .check(
    z.refine((value) => positiveIntegerIdPattern.test(value), {
      error: "taxon_id must be a positive integer",
    }),
  );

export const taxonomyRecordSchema = z.looseObject({
  taxon_id: taxonIdentifier,
  taxon_name: optionalString,
  taxon_rank: optionalString,
  other_names: optionalStringList,
  genetic_code: optionalStringOrNumber,
  lineage_ids: optionalScalarList,
  lineage_names: optionalStringList,
  lineage_ranks: optionalStringList,
  parent_id: optionalStringOrNumber,
  division: optionalString,
  description: optionalString,
  genomes: optionalStringOrNumber,
});

export const genomeRecordSchema = z.looseObject({
  genome_id: identifier,
  genome_name: optionalString,
  strain: optionalString,
  ...optionalTaxonomy,
  genome_length: optionalStringOrNumber,
  contigs: optionalStringOrNumber,
  patric_cds: optionalStringOrNumber,
});

/**
 * Only `id` is declared: `parseRows` turns any row that disagrees with the
 * schema into a 502 that blanks the page, so `looseObject` passes every other
 * AMR column through.
 */
export const genomeAmrRecordSchema = z.looseObject({
  id: identifier,
  ...optionalTaxonomy,
});

export const genomeFeatureRecordSchema = z.looseObject({
  feature_id: identifier,
  patric_id: optionalString,
  genome_id: optionalString,
  ...optionalTaxonomy,
});

export const epitopeRecordSchema = z.looseObject({
  epitope_id: identifier,
  epitope_type: optionalString,
  epitope_sequence: optionalString,
  organism: optionalString,
  ...optionalTaxonomy,
  taxon_lineage_names: optionalStringList,
  protein_name: optionalString,
  protein_id: optionalString,
  protein_accession: optionalString,
  start: optionalStringOrNumber,
  end: optionalStringOrNumber,
  host_name: optionalStringList,
  total_assays: optionalStringOrNumber,
  assay_results: optionalStringList,
  bcell_assays: optionalStringOrNumber,
  tcell_assays: optionalStringOrNumber,
  mhc_assays: optionalStringOrNumber,
  comments: optionalStringList,
  date_inserted: optionalString,
});

export const epitopeAssayRecordSchema = z.looseObject({
  assay_id: identifier,
  epitope_id: optionalString,
  assay_type: optionalString,
  assay_method: optionalString,
  assay_group: optionalString,
  assay_result: optionalString,
  host_name: optionalString,
  pmid: optionalStringOrNumber,
  title: optionalString,
  protein_name: optionalString,
  epitope_type: optionalString,
});

export const surveillanceRecordSchema = z.looseObject({
  id: identifier,
  ...optionalTaxonomy,
  sample_identifier: optionalString,
  pathogen_test_type: optionalStringArray,
});

export const serologyRecordSchema = z.looseObject({
  id: identifier,
  ...optionalTaxonomy,
  sample_identifier: optionalString,
  test_type: optionalString,
});

const strainAccessions = {
  genome_ids: optionalStringArray,
  genbank_accessions: optionalStringArray,
  "1_pb2": optionalStringArray,
  "2_pb1": optionalStringArray,
  "3_pa": optionalStringArray,
  "4_ha": optionalStringArray,
  "5_np": optionalStringArray,
  "6_na": optionalStringArray,
  "7_mp": optionalStringArray,
  "8_ns": optionalStringArray,
  s: optionalStringArray,
  m: optionalStringArray,
  l: optionalStringArray,
  other_segments: optionalStringArray,
};

export const strainRecordSchema = z.looseObject({
  id: identifier,
  strain: optionalString,
  taxon_lineage_names: optionalStringList,
  ...strainAccessions,
  ...optionalTaxonomy,
});

export const proteinFeatureRecordSchema = z.looseObject({
  id: identifier,
  feature_id: optionalString,
  genome_id: optionalString,
  ...optionalTaxonomy,
});

export const proteinStructureRecordSchema = z.looseObject({
  pdb_id: identifier,
  title: optionalString,
  organism_name: optionalStringList,
  taxon_id: optionalScalarList,
  taxon_lineage_ids: optionalScalarList,
  taxon_lineage_names: optionalStringList,
  genome_id: optionalString,
  patric_id: optionalString,
  uniprotkb_accession: optionalStringList,
  gene: optionalStringList,
  product: optionalStringList,
  sequence_md5: optionalStringList,
  sequence: optionalString,
  alignments: z.optional(z.unknown()),
  method: optionalStringList,
  resolution: optionalStringOrNumber,
  pmid: optionalScalarList,
  institution: optionalStringList,
  authors: optionalStringList,
  release_date: optionalString,
  file_path: optionalString,
  date_inserted: optionalString,
});

export const experimentRecordSchema = z.looseObject({
  exp_id: z.string().check(z.minLength(1), z.regex(positiveIntegerIdPattern)),
  genome_id: optionalStringList,
  taxon_id: optionalScalarList,
  taxon_lineage_ids: optionalScalarList,
});

export const biosetRecordSchema = z.looseObject({
  bioset_id: identifier,
  exp_id: optionalString,
});

export const genomeSequenceRecordSchema = z.looseObject({
  sequence_id: identifier,
  genome_id: optionalString,
  ...optionalTaxonomy,
});

export const sequenceFeatureRecordSchema = z.looseObject({
  id: identifier,
  taxon_id: optionalStringOrNumber,
  sf_id: optionalString,
  sf_name: optionalString,
});

export const ppiRecordSchema = z.looseObject({
  id: identifier,
});

export const spGeneRecordSchema = z.looseObject({
  id: identifier,
});
