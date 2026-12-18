export interface Library {
  id: string;
  name: string;
  type: "paired" | "single" | "sra";
  files?: string[];
  sampleId?: string;
  sampleLevelDate?: string;
  title?: string;
  platform?: string;
  interleaved?: boolean;
  read_orientation_outward?: boolean;
}

export interface ServiceInfoPopup {
  title: string;
  description?: string;
  sections?: ServiceInfoSection[];
}

interface ServiceInfoSection {
  header?: string;
  description?: string;
  subsections?: ServiceInfoSubsection[];
}

interface ServiceInfoSubsection {
  subheader: string;
  subdescription?: string;
}

export const HaReferenceTypes = [
  { id: "H1_PR34", label: "H1PR34" },
  { id: "H1_1933", label: "H11933" },
  { id: "H1post1995", label: "H1post1995" },
  { id: "H1N1pdm", label: "H1N1pdm" },
  { id: "H2", label: "H2" },
  { id: "H3", label: "H3" },
  { id: "H4", label: "H4" },
  { id: "H5mEA-nonGsGD", label: "H5mEAnonGsGD" },
  { id: "H5", label: "H5" },
  { id: "H5c221", label: "H5c221" },
  { id: "H6", label: "H6" },
  { id: "H7N3", label: "H7N3" },
  { id: "H7N7", label: "H7N7" },
  { id: "H8", label: "H8" },
  { id: "H9", label: "H9" },
  { id: "H10", label: "H10" },
  { id: "H11", label: "H11" },
  { id: "H12", label: "H12" },
  { id: "H13", label: "H13" },
  { id: "H14", label: "H14" },
  { id: "H15", label: "H15" },
  { id: "H16", label: "H16" },
  { id: "H17", label: "H17" },
  { id: "H18", label: "H18" },
  { id: "B/HONG KONG/8/73", label: "BHongKong" },
  { id: "B/FLORIDA/4/2006", label: "BFlorida" },
  { id: "B/HUMAN/BRISBANE/60/2008", label: "BBrisbane" },
];

export const blastPrecomputedDatabases = [
  // Viruses first: it is BLAST's default database (defaultBlastFormValues) on this virus-focused site.
  { value: 'viral-reference', label: 'Reference and representative genomes (viruses)', db_source: 'precomputed_database' },
  { value: 'bacteria-archaea', label: 'Reference and representative genomes (bacteria, archaea)', db_source: 'precomputed_database'},
  { value: 'selGenome', label: 'Search within selected genome list', db_source: 'selGenome' },
  { value: 'selGroup', label: 'Search within selected genome group', db_source: 'selGroup' },
  { value: 'selFeatureGroup', label: 'Search within selected feature group', db_source: 'selFeatureGroup' },
  { value: 'selTaxon', label: 'Search within a taxon', db_source: 'selTaxon' },
  { value: 'selFasta', label: 'Search within selected FASTA file', db_source: 'selFasta' },
];

export const blastDatabaseTypes = [
  { value: 'fna', label: 'Genome sequences (NT)' },
  { value: 'faa', label: 'Proteins (AA)' },
  { value: 'ffn', label: 'Genes (NT)' },
  { value: 'frn', label: 'RNAs (NT)' }
];

export const blastDatabaseTypeMap: Record<
  string, // blast_program
  Record<string, string[]> // db_source -> available db_types
> = {
  blastn: {
    "bacteria-archaea": ["fna", "ffn"],
    "viral-reference": ["fna", "ffn"],
    "selGenome": ["fna", "ffn", "frn"],
    "selGroup": ["fna", "ffn", "frn"],
    "selFeatureGroup": ["fna", "ffn", "frn"],
    "selTaxon": ["fna", "ffn", "frn"],
    "selFasta": ["fna"],
  },
  blastp: {
    "bacteria-archaea": ["faa"],
    "viral-reference": ["faa"],
    "selGenome": ["faa"],
    "selGroup": ["faa"],
    "selFeatureGroup": ["faa"],
    "selTaxon": ["faa"],
    "selFasta": ["faa"],
  },
  blastx: {
    "bacteria-archaea": ["faa"],
    "viral-reference": ["faa"],
    "selGenome": ["faa"],
    "selGroup": ["faa"],
    "selFeatureGroup": ["faa"],
    "selTaxon": ["faa"],
    "selFasta": ["faa"],
  },
  tblastn: {
    "bacteria-archaea": ["fna", "ffn"],
    "viral-reference": ["fna", "ffn"],
    "selGenome": ["fna", "ffn", "frn"],
    "selGroup": ["fna", "ffn", "frn"],
    "selFeatureGroup": ["fna", "ffn", "frn"],
    "selTaxon": ["fna", "ffn", "frn"],
    "selFasta": ["fna"],
  },
};