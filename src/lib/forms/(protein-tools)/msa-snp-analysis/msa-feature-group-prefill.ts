/** DNA, because viral groups can hold features with no protein sequence. Without `output_path` the field stays empty, because prefill data suppresses the default job folder. */
export function msaFeatureGroupPrefill(
  groupPath: string,
  outputPath: string | undefined,
): Record<string, unknown> {
  return {
    input_status: "unaligned",
    input_type: "input_group",
    feature_groups: [groupPath],
    alphabet: "dna",
    aligner: "Mafft",
    ...(outputPath ? { output_path: outputPath } : {}),
  };
}
