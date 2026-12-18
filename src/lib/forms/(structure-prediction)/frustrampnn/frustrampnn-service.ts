import {
  createServiceDefinition,
  type ServiceFormApi,
} from "@/lib/services/service-definition";
import type { PdbSource } from "@/lib/forms/pdb-structure-source";

import {
  defaultFrustrampnnFormValues,
  type FrustraMpnnFormData,
} from "./frustrampnn-form-schema";
import { transformFrustrampnnParams } from "./frustrampnn-form-utils";

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

/**
 * The structure input of a job being rerun. The backend keys (`pdb_id`, `pdb`)
 * win; a job started from the legacy page carries `protein_input_type` with
 * `input_pdb` / `user_pdb_file` instead, which are read as a fallback.
 */
function rerunStructureInput(rerunData: Record<string, unknown>): {
  source: PdbSource;
  pdbId?: string;
  pdb?: string;
} {
  const pdbId = nonEmptyString(rerunData.pdb_id);
  const pdb = nonEmptyString(rerunData.pdb);
  if (pdb) return { source: "pdb_file", pdb };
  if (pdbId) return { source: "pdb_id", pdbId };

  const legacyPdbId = nonEmptyString(rerunData.input_pdb);
  const legacyPdb = nonEmptyString(rerunData.user_pdb_file);
  const legacyType = rerunData.protein_input_type;
  // "input_pdb" is assumed from the legacy widget's field name and unverified;
  // when it does not match, the fallbacks below still pick the right source.
  if (legacyType === "input_pdb" && legacyPdbId) {
    return { source: "pdb_id", pdbId: legacyPdbId };
  }
  if (legacyPdb) return { source: "pdb_file", pdb: legacyPdb };
  if (legacyPdbId) return { source: "pdb_id", pdbId: legacyPdbId };
  return { source: "pdb_id" };
}

function applyRerunStructureInput(
  rerunData: Record<string, unknown>,
  form: ServiceFormApi<FrustraMpnnFormData>,
): void {
  const { source, pdbId, pdb } = rerunStructureInput(rerunData);
  form.setFieldValue("pdb_source", source);
  // The backend keys were already copied by `fields`; these only add legacy values.
  if (pdbId !== undefined) form.setFieldValue("pdb_id", pdbId);
  if (pdb !== undefined) form.setFieldValue("pdb", pdb);
}

export const frustrampnnService = createServiceDefinition<FrustraMpnnFormData>({
  serviceName: "FrustraMPNN",
  defaultValues: defaultFrustrampnnFormValues,
  transformParams: transformFrustrampnnParams,
  rerun: {
    // `pdb_source` is form-only and never stored on the job; `onApply` derives it.
    fields: ["pdb_id", "pdb", "weights", "chains", "output_path", "output_file"],
    onApply: applyRerunStructureInput,
  },
});
