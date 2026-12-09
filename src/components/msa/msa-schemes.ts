/** A residue color scheme the MSA toolbar offers: react-msaview's scheme id and its label. */
export interface MsaSchemeOption {
  id: string;
  label: string;
}

/** react-msaview's own default; a protein palette, so DNA/RNA must not use it. */
export const defaultProteinScheme = "maeditor";
export const defaultNucleotideScheme = "nucleotide";

// Scheme ids from react-msaview's catalogue (components/header/colorSchemeMenuItems.ts).
const anyAlphabetSchemes: MsaSchemeOption[] = [
  { id: "percent_identity_dynamic", label: "Percent identity" },
  { id: "none", label: "No color" },
];

const proteinSchemes: MsaSchemeOption[] = [
  { id: defaultProteinScheme, label: "MAEditor" },
  { id: "clustalx_protein", label: "Clustal X" },
  { id: "clustalx_protein_dynamic", label: "Clustal X by conservation" },
  { id: "blosum62_dynamic", label: "BLOSUM62 similarity" },
  { id: "jalview_hydrophobicity", label: "Hydrophobicity" },
  { id: "clustal", label: "Clustal" },
  { id: "lesk", label: "Lesk" },
  { id: "flower", label: "Flower" },
  { id: "cinema", label: "Cinema" },
  { id: "jalview_zappo", label: "Zappo" },
  { id: "jalview_taylor", label: "Taylor" },
  { id: "jalview_buried", label: "Buried index" },
  { id: "jalview_prophelix", label: "Helix propensity" },
  { id: "jalview_propstrand", label: "Strand propensity" },
  { id: "jalview_propturn", label: "Turn propensity" },
  ...anyAlphabetSchemes,
];

const nucleotideSchemes: MsaSchemeOption[] = [
  { id: defaultNucleotideScheme, label: "Nucleotide" },
  { id: "rainbow_dna", label: "Rainbow" },
  { id: "clustalx_dna", label: "Clustal X" },
  { id: "jbrowse_dna", label: "JBrowse" },
  ...anyAlphabetSchemes,
];

/** The schemes for an alignment's alphabet, its default first. */
export function schemesFor(nucleotide: boolean): MsaSchemeOption[] {
  return nucleotide ? nucleotideSchemes : proteinSchemes;
}

export function defaultSchemeFor(nucleotide: boolean): string {
  return nucleotide ? defaultNucleotideScheme : defaultProteinScheme;
}
