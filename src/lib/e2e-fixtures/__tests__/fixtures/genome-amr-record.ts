export interface GenomeAmrFixtureRecord {
  id: string;
  taxon_id: number;
  genome_id: string;
  genome_name: string;
  antibiotic: string;
  resistant_phenotype: string;
  /** Array-valued on the wire (`multipleFields.genome_amr`). */
  evidence: string[];
  /** Array-valued on the wire, which is what makes the column unsortable. */
  pmid: string[];
  /** String-valued so `inferType`'s string default lets the gateway accept non-numeric facet values such as ">=". */
  measurement_value: string;
  measurement_sign: string;
  measurement_unit: string;
  laboratory_typing_method: string;
  testing_standard: string;
  testing_standard_year: string;
  computational_method: string;
}

/** `records.test.ts` checks this row against the registry's derived `cardinality` and `type`. */
export const genomeAmrRecord: GenomeAmrFixtureRecord = {
  id: "genome-amr-backend-901",
  taxon_id: 234,
  genome_id: "234.1",
  genome_name: "Brucella suis 1330",
  antibiotic: "ampicillin",
  resistant_phenotype: "Resistant",
  evidence: ["Laboratory Method"],
  pmid: ["12345678", "23456789"],
  measurement_value: "32",
  measurement_sign: ">=",
  measurement_unit: "mg/L",
  laboratory_typing_method: "Broth dilution",
  testing_standard: "CLSI",
  testing_standard_year: "2019",
  computational_method: "PATRIC AMR classifier",
};
