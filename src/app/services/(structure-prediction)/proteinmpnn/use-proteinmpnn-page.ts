import { useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";
import { usePdbIdUnknown } from "@/hooks/services/use-rcsb-entry-ids";
import { useServiceRuntime } from "@/hooks/services/use-service-runtime";
import {
  caOnlyUnsupportedModel,
  defaultProteinMpnnFormValues,
  proteinMpnnFormSchema,
} from "@/lib/forms/(structure-prediction)/proteinmpnn/proteinmpnn-form-schema";
import { proteinMpnnService } from "@/lib/forms/(structure-prediction)/proteinmpnn/proteinmpnn-service";

export function useProteinMpnnPage() {
  const [isOutputNameValid, setIsOutputNameValid] = useState(true);
  const form = useForm({
    defaultValues: defaultProteinMpnnFormValues,
    validators: { onChange: proteinMpnnFormSchema },
    onSubmit: async ({ value }) => runtime.submitFormData(value),
  });
  const canSubmit = useSelector(form.store, (state) => state.canSubmit);
  const pdbSource = useSelector(
    form.store,
    (state) => state.values.pdb_source,
  );
  const pdbId = useSelector(form.store, (state) => state.values.pdb_id);
  const isPdbIdUnknown = usePdbIdUnknown(pdbSource, pdbId);
  const caOnlyDisabled = useSelector(
    form.store,
    (state) => state.values.model_name === caOnlyUnsupportedModel,
  );

  function handleReset() {
    form.reset(defaultProteinMpnnFormValues);
    setIsOutputNameValid(true);
  }
  const runtime = useServiceRuntime({
    definition: proteinMpnnService,
    form,
    onSuccess: handleReset,
  });
  return {
    form,
    isPdbIdUnknown,
    caOnlyDisabled,
    handleReset,
    setIsOutputNameValid,
    isSubmitting: runtime.isSubmitting,
    jobParamsDialogProps: runtime.jobParamsDialogProps,
    canSubmit: canSubmit && isOutputNameValid && !isPdbIdUnknown,
  };
}
