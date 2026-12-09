import { useEffect, useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";

import { useServiceRuntime } from "@/hooks/services/use-service-runtime";
import { useAuth } from "@/lib/auth/provider";
import {
  defaultProteinStructurePredictionFormValues,
  proteinStructurePredictionFormSchema,
  type MsaSource,
} from "@/lib/forms/(structure-prediction)/protein-structure-prediction/protein-structure-prediction-form-schema";
import { defaultJobName } from "@/lib/forms/(structure-prediction)/protein-structure-prediction/protein-structure-prediction-form-utils";
import { proteinStructurePredictionService } from "@/lib/forms/(structure-prediction)/protein-structure-prediction/protein-structure-prediction-service";

/** Legacy's "Result location" line (naming the field "Output Name", as the shared output fields do): `<folder>/<name>`, or what is still missing. */
export function resultLocationPreview(
  outputPath: string,
  outputFile: string,
): string {
  const folder = outputPath.trim();
  const name = outputFile.trim();
  if (!folder) return "(set Output Folder and Output Name)";
  const base = folder.replace(/\/+$/, "");
  if (!name) return `${base}/(enter Output Name)`;
  return `${base}/${name.replace(/^\/+/, "")}`;
}

export function useProteinStructurePredictionPage() {
  const { user } = useAuth();
  const [isOutputNameValid, setIsOutputNameValid] = useState(true);

  const form = useForm({
    defaultValues: defaultProteinStructurePredictionFormValues,
    validators: { onChange: proteinStructurePredictionFormSchema },
    onSubmit: async ({ value }) => runtime.submitFormData(value),
  });
  const tool = useSelector(form.store, (state) => state.values.tool);
  const ligandType = useSelector(
    form.store,
    (state) => state.values.ligand_type,
  );
  const msaSource = useSelector(form.store, (state) => state.values.msa_source);
  const outputPath = useSelector(
    form.store,
    (state) => state.values.output_path,
  );
  const outputFile = useSelector(
    form.store,
    (state) => state.values.output_file,
  );
  const canSubmit = useSelector(form.store, (state) => state.canSubmit);
  // TanStack only validates once a field changes, so the legacy rule set (a
  // biomolecule, folder and name, an MSA where the engine needs one, valid
  // ligands) is read from the values themselves: Submit starts off.
  const isComplete = useSelector(
    form.store,
    (state) =>
      proteinStructurePredictionFormSchema.safeParse(state.values).success,
  );

  function handleReset() {
    // `keepDefaultValues`: new default values would make `useForm` re-apply its
    // own (the empty folder and name) on the next render of an untouched form.
    form.reset(
      {
        ...defaultProteinStructurePredictionFormValues,
        output_path: user?.defaultJobFolder ?? "",
        output_file: defaultJobName(new Date()),
      },
      { keepDefaultValues: true },
    );
    setIsOutputNameValid(true);
  }

  /** A new source clears the MSA file quietly, so the row reopens empty and without a "required" error. */
  function handleMsaSourceChange(source: MsaSource) {
    // The "Services pattern" bullet in docs/architecture.md on swapping one field
    // for another clears the hidden field with
    // `setFieldValue(name, value, { dontUpdateMeta: true, dontValidate: true })`,
    // and both flags matter: `dontUpdateMeta` alone still validates a mounted
    // field, which marks it touched, and `isTouched` survives the field's
    // unmount, so a file picked earlier would reopen the row on "Select an MSA
    // file". `resetField` is correct here because it puts back both the value
    // ("") and the meta (untouched, no errors) in one call.
    form.resetField("msa_file");
    form.setFieldValue("msa_source", source);
  }

  const runtime = useServiceRuntime({
    definition: proteinStructurePredictionService,
    form,
    onSuccess: handleReset,
  });

  // After the rerun pre-fill (its effect runs first), so a rerun's own job
  // name is kept and only an empty one gets the time-stamped default, as in
  // legacy. On the client only: the stamp would differ between server and
  // client renders.
  useEffect(() => {
    if (form.getFieldValue("output_file")) return;
    form.setFieldValue("output_file", defaultJobName(new Date()), {
      dontUpdateMeta: true,
    });
  }, [form]);

  return {
    form,
    tool,
    ligandType,
    msaSource,
    resultLocation: resultLocationPreview(outputPath, outputFile),
    handleReset,
    handleMsaSourceChange,
    setIsOutputNameValid,
    isSubmitting: runtime.isSubmitting,
    jobParamsDialogProps: runtime.jobParamsDialogProps,
    isSubmitDisabled:
      !isComplete || !canSubmit || !isOutputNameValid || runtime.isSubmitting,
  };
}
