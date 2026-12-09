import { useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";
import { useRcsbEntryIds } from "@/hooks/services/use-rcsb-entry-ids";
import { useServiceRuntime } from "@/hooks/services/use-service-runtime";
import { entryIdSet } from "@/lib/rcsb/entry-ids";
import {
  defaultFrustrampnnFormValues,
  frustrampnnFormSchema,
  type PdbSource,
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
  // The backend only fetches IDs RCSB lists. A list that did not load decides
  // nothing, so the format check alone applies (the field says so).
  const { ids: rcsbEntryIds } = useRcsbEntryIds();
  const isPdbIdUnknown =
    pdbSource === "pdb_id" &&
    rcsbEntryIds !== undefined &&
    pdbId.trim().length === 4 &&
    !entryIdSet(rcsbEntryIds).has(pdbId.trim().toUpperCase());

  /** Switches the structure input and drops the error of the one being left, which is hidden and no longer submitted. */
  function handlePdbSourceChange(source: PdbSource) {
    form.setFieldValue("pdb_source", source);
    form.setFieldMeta(source === "pdb_id" ? "pdb" : "pdb_id", (previous) => ({
      ...previous,
      errors: [],
      errorMap: { ...previous.errorMap, onChange: undefined },
    }));
  }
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
    pdbSource,
    isPdbIdUnknown,
    handlePdbSourceChange,
    handleReset,
    setIsOutputNameValid,
    isSubmitting: runtime.isSubmitting,
    jobParamsDialogProps: runtime.jobParamsDialogProps,
    canSubmit: canSubmit && isOutputNameValid && !isPdbIdUnknown,
  };
}
