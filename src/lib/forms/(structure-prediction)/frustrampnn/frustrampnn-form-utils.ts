import type { FrustraMpnnFormData } from "./frustrampnn-form-schema";

/** The AppService params: exactly one of `pdb_id` / `pdb` (the backend dies otherwise), never the form-only `pdb_source`. */
export function transformFrustrampnnParams(
  data: FrustraMpnnFormData,
): Record<string, unknown> {
  const input =
    data.pdb_source === "pdb_id"
      ? { pdb_id: data.pdb_id.trim().toUpperCase() }
      : { pdb: data.pdb.trim() };

  return {
    ...input,
    weights: data.weights,
    chains: data.chains.trim().replace(/\s+/g, " "),
    output_path: data.output_path.trim(),
    output_file: data.output_file.trim(),
  };
}
