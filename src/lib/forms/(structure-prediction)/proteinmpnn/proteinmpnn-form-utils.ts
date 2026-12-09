import {
  caOnlyUnsupportedModel,
  type ProteinMpnnFormData,
} from "./proteinmpnn-form-schema";

/** ProteinMPNN splits `--pdb_path_chains` on whitespace, so "A,B" would be one bogus chain. */
export function normalizeChains(raw: string): string {
  return raw.split(/[\s,]+/).filter(Boolean).join(" ");
}

function booleanParam(value: boolean): string {
  return value ? "true" : "false";
}

export function transformProteinMpnnParams(
  data: ProteinMpnnFormData,
): Record<string, unknown> {
  const caOnly = data.ca_only && data.model_name !== caOnlyUnsupportedModel;
  const params: Record<string, unknown> = {
    output_path: data.output_path.trim(),
    output_file: data.output_file.trim(),
    model_name: data.model_name,
    ca_only: booleanParam(caOnly),
    use_soluble_model: booleanParam(data.use_soluble_model),
    backbone_noise: data.backbone_noise,
    num_seq_per_target: data.num_seq_per_target,
    // The legacy form sent 256, which makes ProteinMPNN run
    // num_seq_per_target // 256 = 0 batches. 1 yields exactly the requested count.
    batch_size: 1,
    sampling_temp: data.sampling_temp,
    omit_AAs: data.omit_AAs.trim().toUpperCase() || "X",
    pssm_multi: data.pssm_multi,
  };

  const chains = normalizeChains(data.pdb_path_chains);
  if (chains) params.pdb_path_chains = chains;

  if (data.pdb_source === "pdb_id") {
    params.pdb_id = data.pdb_id.trim().toUpperCase();
  } else {
    params.pdb = data.pdb.trim();
  }
  return params;
}
