import { useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";
import { usePdbIdUnknown } from "@/hooks/services/use-rcsb-entry-ids";
import { useServiceRuntime } from "@/hooks/services/use-service-runtime";
import {
  defaultFrustrampnnFormValues,
  frustrampnnFormSchema,
} from "@/lib/forms/(structure-prediction)/frustrampnn/frustrampnn-form-schema";
import { frustrampnnService } from "@/lib/forms/(structure-prediction)/frustrampnn/frustrampnn-service";

export function useFrustrampnnPage() {
  const [isOutputNameValid, setIsOutputNameValid] = useState(true);
  const form = useForm({
    defaultValues: defaultFrustrampnnFormValues,
    validators: { onChange: frustrampnnFormSchema },
    onSubmit: async ({ value }) => runtime.submitFormData(value),
  });
  const canSubmit = useSelector(form.store, (state) => state.canSubmit);
  const pdbSource = useSelector(form.store, (state) => state.values.pdb_source);
  const pdbId = useSelector(form.store, (state) => state.values.pdb_id);
  const isPdbIdUnknown = usePdbIdUnknown(pdbSource, pdbId);

  function handleReset() {
    form.reset(defaultFrustrampnnFormValues);
    setIsOutputNameValid(true);
  }
  const runtime = useServiceRuntime({
    definition: frustrampnnService,
    form,
    onSuccess: handleReset,
  });
  return {
    form,
    isPdbIdUnknown,
    handleReset,
    setIsOutputNameValid,
    isSubmitting: runtime.isSubmitting,
    jobParamsDialogProps: runtime.jobParamsDialogProps,
    canSubmit: canSubmit && isOutputNameValid && !isPdbIdUnknown,
  };
}
