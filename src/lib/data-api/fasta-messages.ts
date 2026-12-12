import type { FastaResource, FastaSequenceType } from "./fasta";

export const selectedNouns: Record<
  FastaResource,
  { one: string; many: string }
> = {
  genome_feature: { one: "feature", many: "features" },
  genome_sequence: { one: "sequence", many: "sequences" },
};

export const sequenceNouns: Record<FastaSequenceType, string> = {
  dna: "DNA",
  protein: "protein",
};

/** Why a selection offers none of `types`: "None of the selected features has a protein sequence." */
export function fastaUnavailableMessage(
  resource: FastaResource,
  types: readonly FastaSequenceType[],
): string {
  const kinds = types.map((type) => sequenceNouns[type]).join(" or ");
  return `None of the selected ${selectedNouns[resource].many} has a ${kinds} sequence.`;
}
