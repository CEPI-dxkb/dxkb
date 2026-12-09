"use client";

import { useEffect, useReducer, useRef } from "react";
import { useForm } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ServiceHeader } from "@/components/services/service-header";
import { serviceCatalog } from "@/lib/services/catalog";
import { JobParamsDialog } from "@/components/services/job-params-dialog";
import { ServiceSubmitError } from "@/components/services/form-ui/service-submit-error";
import { genomeAssemblyInfo } from "@/lib/services/info/genome-assembly";
import { useServiceRuntime } from "@/hooks/services/use-service-runtime";
import {
  genomeAssemblyFormSchema,
  defaultGenomeAssemblyFormValues,
  type GenomeAssemblyFormData,
} from "@/lib/forms/(genomics)/genome-assembly/genome-assembly-form-schema";
import { genomeAssemblyService } from "@/lib/forms/(genomics)/genome-assembly/genome-assembly-service";
import { rerunGenomeAssemblyAdvancedOptions } from "@/lib/forms/(genomics)/genome-assembly/genome-assembly-form-utils";
import { assemblyLibraryExtra } from "@/lib/forms/assembly-params";
import {
  assemblyUiReducer,
  initialAssemblyUiState,
} from "@/components/services/assembly/assembly-ui-state";
import { useAssemblyLibraries } from "@/components/services/assembly/use-assembly-libraries";
import {
  AssemblyInputs,
  AssemblyParameters,
  SelectedLibraries,
} from "./assembly-sections";

export type {
  AssemblyAction,
  AssemblyUiState,
} from "@/components/services/assembly/assembly-ui-state";

function useAssemblyForm(
  submit: (value: GenomeAssemblyFormData) => Promise<void>,
) {
  return useForm({
    defaultValues: defaultGenomeAssemblyFormValues,
    validators: { onChange: genomeAssemblyFormSchema },
    onSubmit: async ({ value }) => submit(value),
  });
}
export type AssemblyForm = ReturnType<typeof useAssemblyForm>;

export default function GenomeAssemblyPage() {
  const [state, dispatch] = useReducer(assemblyUiReducer, initialAssemblyUiState);
  const submitRef = useRef<(value: GenomeAssemblyFormData) => Promise<void>>(
    () => Promise.resolve(),
  );
  const form = useAssemblyForm((value) => submitRef.current(value));
  const { selectedLibraries, setLibraries, removeLibrary, addPaired, addSingle } =
    useAssemblyLibraries({ form, state, dispatch });
  const reset = () => {
    form.reset(defaultGenomeAssemblyFormValues);
    setLibraries([]);
    dispatch({ type: "reset" });
  };
  const runtime = useServiceRuntime({
    definition: genomeAssemblyService,
    form,
    onSuccess: reset,
    rerun: {
      libraries: ["paired", "single", "sra"],
      getLibraryExtra: assemblyLibraryExtra,
      syncLibraries: setLibraries,
      onApply: (data, targetForm) => {
        const { values, genomeSize } = rerunGenomeAssemblyAdvancedOptions(data);
        for (const [name, value] of Object.entries(values)) {
          targetForm.setFieldValue(name as keyof typeof values, value);
        }
        if (genomeSize) dispatch({ type: "restore-genome-size", size: genomeSize });
      },
    },
  });
  const outputPath = useSelector(
    form.store,
    (value) => value.values.output_path,
  );
  const canSubmit = useSelector(form.store, (value) => value.canSubmit);
  useEffect(() => {
    submitRef.current = async (value) => {
      if (
        !value.paired_end_libs?.length &&
        !value.single_end_libs?.length &&
        !value.srr_ids?.length
      ) {
        toast.error("At least one library must be selected");
        return;
      }
      await runtime.submitFormData(value);
    };
  }, [runtime]);

  return (
    <section>
      <ServiceHeader
        {...serviceCatalog["genome-assembly"]}
        infoPopupTitle={genomeAssemblyInfo.title}
        infoPopupDescription={genomeAssemblyInfo.description}
        quickReferenceGuide="https://www.bv-brc.org/docs/quick_references/services/genome_assembly_service.html"
        tutorial="https://www.bv-brc.org/docs/tutorial/genome_assembly/assembly.html"
        instructionalVideo="https://youtube.com/playlist?list=PLWfOyhOW_Oat3lYK7hXorV9jPZxgwBw32"
      />
      <form
        action={() => form.handleSubmit()}
        className="grid grid-cols-1 gap-flow md:grid-cols-12"
      >
        <div className="space-y-flow md:col-span-7">
          <AssemblyInputs
            state={state}
            dispatch={dispatch}
            libraries={selectedLibraries}
            setLibraries={setLibraries}
            addPaired={addPaired}
            addSingle={addSingle}
          />
          <SelectedLibraries
            mobile
            libraries={selectedLibraries}
            onRemove={removeLibrary}
          />
          <AssemblyParameters
            form={form}
            state={state}
            dispatch={dispatch}
            outputPath={outputPath}
          />
        </div>
        <SelectedLibraries
          libraries={selectedLibraries}
          onRemove={removeLibrary}
        />
        <ServiceSubmitError form={form} />
        <div className="service-form-controls md:col-span-12">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={reset}
            >
              Reset
            </Button>
            <Button
              type="submit"
              disabled={
                runtime.isSubmitting || !canSubmit || !state.isOutputNameValid
              }
            >
              {runtime.isSubmitting ? <Spinner /> : null}Assemble
            </Button>
          </div>
        </div>
      </form>
      <JobParamsDialog {...runtime.jobParamsDialogProps} />
    </section>
  );
}
