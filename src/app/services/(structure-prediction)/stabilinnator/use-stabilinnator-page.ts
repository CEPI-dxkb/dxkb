import { useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";
import { useServiceRuntime } from "@/hooks/services/use-service-runtime";
import {
  defaultStabilinnatorFormValues,
  stabilinnatorFormSchema,
} from "@/lib/forms/(structure-prediction)/stabilinnator/stabilinnator-form-schema";
import { stabilinnatorService } from "@/lib/forms/(structure-prediction)/stabilinnator/stabilinnator-service";

export function useStabilinnatorPage() {
  const [isOutputNameValid, setIsOutputNameValid] = useState(true);
  const form = useForm({
    defaultValues: defaultStabilinnatorFormValues,
    validators: { onChange: stabilinnatorFormSchema },
    onSubmit: async ({ value }) => runtime.submitFormData(value),
  });
  const canSubmit = useSelector(form.store, (state) => state.canSubmit);

  function handleReset() {
    form.reset(defaultStabilinnatorFormValues);
    setIsOutputNameValid(true);
  }
  const runtime = useServiceRuntime({
    definition: stabilinnatorService,
    form,
    onSuccess: handleReset,
  });
  return {
    form,
    handleReset,
    setIsOutputNameValid,
    isSubmitting: runtime.isSubmitting,
    jobParamsDialogProps: runtime.jobParamsDialogProps,
    canSubmit: canSubmit && isOutputNameValid,
  };
}
