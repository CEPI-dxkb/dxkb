import { useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";
import { useRcsbEntryIds } from "@/hooks/services/use-rcsb-entry-ids";
import { useServiceRuntime } from "@/hooks/services/use-service-runtime";
import { entryIdSet } from "@/lib/rcsb/entry-ids";
import {
  defaultStabilityPredictionFormValues,
  stabilityPredictionFormSchema,
} from "@/lib/forms/(protein-tools)/stability-prediction/stability-prediction-form-schema";
import { stabilityPredictionService } from "@/lib/forms/(protein-tools)/stability-prediction/stability-prediction-service";

export function useStabilityPredictionPage() {
  const [isOutputNameValid, setIsOutputNameValid] = useState(true);

  const form = useForm({
    defaultValues: defaultStabilityPredictionFormValues,
    validators: { onChange: stabilityPredictionFormSchema },
    onSubmit: async ({ value }) => runtime.submitFormData(value),
  });
  const outputPath = useSelector(
    form.store,
    (state) => state.values.output_path,
  );
  const pdbSource = useSelector(
    form.store,
    (state) => state.values.pdb_source,
  );
  const pdbId = useSelector(form.store, (state) => state.values.pdb_id);
  const mode = useSelector(form.store, (state) => state.values.mode);
  // Legacy accepts only IDs RCSB lists. A list that did not load decides
  // nothing, so the format check alone applies (the field says so).
  const { ids: rcsbEntryIds } = useRcsbEntryIds();
  const isPdbIdUnknown =
    pdbSource === "pdb_id" &&
    rcsbEntryIds !== undefined &&
    pdbId.trim().length === 4 &&
    !entryIdSet(rcsbEntryIds).has(pdbId.trim().toUpperCase());
  const canSubmit = useSelector(form.store, (state) => state.canSubmit);
  // `canSubmit` is true before the form has validated once, and legacy keeps
  // Submit off until the structure and output are chosen, so the schema gates it too.
  const isComplete = useSelector(
    form.store,
    (state) => stabilityPredictionFormSchema.safeParse(state.values).success,
  );

  function handleReset() {
    form.reset(defaultStabilityPredictionFormValues);
    setIsOutputNameValid(true);
  }

  const runtime = useServiceRuntime({
    definition: stabilityPredictionService,
    form,
    onSuccess: handleReset,
  });

  return {
    form,
    outputPath,
    pdbSource,
    mode,
    // Distance only bounds the two residues of a double mutant.
    isDistanceApplicable: mode !== "single",
    isPdbIdUnknown,
    handleReset,
    setIsOutputNameValid,
    isSubmitting: runtime.isSubmitting,
    jobParamsDialogProps: runtime.jobParamsDialogProps,
    isSubmitDisabled:
      !canSubmit ||
      !isComplete ||
      isPdbIdUnknown ||
      !isOutputNameValid ||
      runtime.isSubmitting,
  };
}
