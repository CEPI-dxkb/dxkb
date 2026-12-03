/** One high-scoring pair of a hit, with the alignment strings BLAST wrote. */
export interface BlastHsp {
  num: number;
  bitScore: number;
  score: number;
  evalue: number;
  identity: number;
  /** Absent for programs that do not report positives (blastn). */
  positive: number | null;
  gaps: number;
  alignLength: number;
  queryFrom: number;
  queryTo: number;
  hitFrom: number;
  hitTo: number;
  qseq: string;
  hseq: string;
  /** Kept exactly as written: it contains spaces and "+", so never trim it. */
  midline: string;
}

/** One entry of `blast_out.metadata.json`; keys mirror the backend payload. */
export interface BlastHitMetadata {
  function?: string;
  genome_name?: string;
  genome_id?: string;
  locus_tag?: string;
  alt_locus_tag?: string;
}

/** One table row: a query/subject pair, summarised by its best HSP, except the covers, which count every HSP. */
export interface BlastHit {
  /** `${queryId}\t${subjectId}`, made unique if a pair repeats. */
  key: string;
  queryId: string;
  subjectId: string;
  queryLength: number;
  subjectLength: number;
  identityPercent: number;
  queryCoverPercent: number;
  subjectCoverPercent: number;
  bitScore: number;
  evalue: number;
  /** `description[0].taxid`. */
  taxonId: number | null;
  /** From `fig|<genome_id>.peg.N`, else `metadata.genome_id`, else null. */
  genomeId: string | null;
  /** Metadata only (`{}` in real runs); the Data API fills them in later. */
  product: string | null;
  genomeName: string | null;
  /** The subject id starts with `fig|`, so it names a genome feature. */
  isFeatureId: boolean;
  hsps: BlastHsp[];
}

export interface BlastResultSet {
  hits: BlastHit[];
  queriesWithoutHits: string[];
  queryCount: number;
  program: string | null;
}
