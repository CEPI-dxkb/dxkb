"use client";

import { useEffect, useReducer, useRef } from "react";
import { useForm, type AnyFieldMeta } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";

import {
  assemblyUiReducer,
  initialAssemblyUiState,
} from "@/components/services/assembly/assembly-ui-state";
import { useAssemblyLibraries } from "@/components/services/assembly/use-assembly-libraries";
import { useServiceRuntime } from "@/hooks/services/use-service-runtime";
import { assemblyLibraryExtra } from "@/lib/forms/assembly-params";
import {
  defaultMobileElementDetectionFormValues,
  mobileElementDetectionFormSchema,
  type MobileElementDetectionFormData,
} from "@/lib/forms/(metagenomics)/mobile-element-detection/mobile-element-detection-form-schema";
import {
  mobileElementAdvancedFieldNames,
  rerunAssemblyAdvancedOptions,
} from "@/lib/forms/(metagenomics)/mobile-element-detection/mobile-element-detection-form-utils";
import { mobileElementDetectionService } from "@/lib/forms/(metagenomics)/mobile-element-detection/mobile-element-detection-service";

function useMobileElementDetectionForm(
  submit: (value: MobileElementDetectionFormData) => Promise<void>,
) {
  return useForm({
    defaultValues: defaultMobileElementDetectionFormValues,
    validators: { onChange: mobileElementDetectionFormSchema },
    onSubmit: async ({ value }) => submit(value),
  });
}
export type MobileElementDetectionForm = ReturnType<
  typeof useMobileElementDetectionForm
>;

/**
 * Whether the field shows an error. Mirrors `fieldErrorMessage` (`src/components/ui/field-error-message.ts`),
 * which decides what `FieldErrors` shows; keep the two rules in step.
 */
function showsError(
  meta: AnyFieldMeta | undefined,
  submissionAttempts: number,
): boolean {
  if (!meta || meta.errors.length === 0) return false;
  return meta.isTouched || submissionAttempts > 0;
}

export function useMobileElementDetectionController() {
  const [state, dispatch] = useReducer(
    assemblyUiReducer,
    initialAssemblyUiState,
  );
  // Through a ref, as Genome Assembly does: a closure over `runtime` (declared below) here makes
  // the React Compiler skip the whole hook ("Cannot access variable before it is declared").
  const submitRef = useRef<
    (value: MobileElementDetectionFormData) => Promise<void>
  >(() => Promise.resolve());
  const form = useMobileElementDetectionForm((value) => submitRef.current(value));
  const { selectedLibraries, setLibraries, removeLibrary, addPaired, addSingle } =
    useAssemblyLibraries({ form, state, dispatch });

  // Libraries first: `setLibraries` writes the form arrays with a plain `setFieldValue`, which
  // marks `paired_end_libs` touched, and only `form.reset` clears that. In the reverse order
  // (Genome Assembly's, Metagenomic Binning's) Reset -> Reads opens on "At least one library".
  const handleReset = () => {
    setLibraries([]);
    form.reset(defaultMobileElementDetectionFormValues);
    dispatch({ type: "reset" });
  };

  const runtime = useServiceRuntime({
    definition: mobileElementDetectionService,
    form,
    onSuccess: handleReset,
    rerun: {
      libraries: ["paired", "single", "sra"],
      getLibraryExtra: assemblyLibraryExtra,
      syncLibraries: setLibraries,
      onApply: (data, targetForm) => {
        const { values, genomeSize } = rerunAssemblyAdvancedOptions(data);
        for (const [name, value] of Object.entries(values)) {
          targetForm.setFieldValue(name as keyof typeof values, value);
        }
        if (genomeSize) {
          dispatch({ type: "restore-genome-size", size: genomeSize });
        }
      },
    },
  });

  useEffect(() => {
    submitRef.current = (value) => runtime.submitFormData(value);
  }, [runtime]);

  const inputType = useSelector(form.store, (value) => value.values.input_type);
  const canSubmit = useSelector(form.store, (value) => value.canSubmit);
  // An Advanced Options field showing an error (a rerun can restore an out-of-range value, and a
  // switch to Reads reveals one) opens the section and latches it open in the reducer, so the
  // error that disables Submit is never hidden in a closed section. Latched, not derived: a
  // derived "open while in error" closed the section under the caret as soon as a half-typed
  // value passed the range check. This is React's "adjust state during render" pattern.
  const advancedHasError = useSelector(
    form.store,
    (value) =>
      value.values.input_type === "reads" &&
      mobileElementAdvancedFieldNames.some((name) =>
        showsError(value.fieldMeta[name], value.submissionAttempts),
      ),
  );
  if (advancedHasError && !state.showAdvanced) {
    dispatch({ type: "set-advanced", value: true });
  }

  return {
    form,
    state,
    dispatch,
    inputType,
    canSubmit,
    selectedLibraries,
    setLibraries,
    removeLibrary,
    addPaired,
    addSingle,
    handleReset,
    isSubmitting: runtime.isSubmitting,
    jobParamsDialogProps: runtime.jobParamsDialogProps,
  };
}

export type MobileElementDetectionController = ReturnType<
  typeof useMobileElementDetectionController
>;
