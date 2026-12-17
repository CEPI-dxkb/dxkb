import { useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";
import { usePdbIdUnknown } from "@/hooks/services/use-rcsb-entry-ids";
import { useServiceRuntime } from "@/hooks/services/use-service-runtime";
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
  const pdbSource = useSelector(
    form.store,
    (state) => state.values.pdb_source,
  );
  const pdbId = useSelector(form.store, (state) => state.values.pdb_id);
  const mode = useSelector(form.store, (state) => state.values.mode);
  const isPdbIdUnknown = usePdbIdUnknown(pdbSource, pdbId);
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
