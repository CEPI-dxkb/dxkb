import { useRef, useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";

import { useWorkspaceRepository } from "@/contexts/workspace-repository-context";
import { usePickCheck } from "@/hooks/services/use-pick-check";
import { useServiceRuntime } from "@/hooks/services/use-service-runtime";
import { checkVaxpipePdbFile } from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-pdb-check";
import {
  defaultVaxpipeFormValues,
  vaxpipeFormSchema,
} from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";
import {
  deriveSampleName,
  vaxpipeJobCounts,
} from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-utils";
import { vaxpipeService } from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-service";
import type { WorkspaceObject } from "@/lib/services/workspace/types";

export type VaxpipePageState = ReturnType<typeof useVaxpipePage>;

export function useVaxpipePage() {
  const workspaceRepository = useWorkspaceRepository();
  const structureCheck = usePickCheck();
  const [isOutputNameValid, setIsOutputNameValid] = useState(true);
  // True from the keystroke until the availability check answers.
  const [isCheckingOutputName, setIsCheckingOutputName] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  // Once the user types a sample name, a later structure pick must not overwrite
  // it. A ref, read when a check passes: a name typed while "Checking
  // structure..." shows must still count, which a value captured at pick time
  // would miss. An emptied box counts as not edited, so the next pick refills it.
  const sampleEditedRef = useRef(false);
  // "2 chains · 45 residues each · 100% identical" for the last structure that passed the check.
  const [structureSummary, setStructureSummary] = useState<string | null>(null);
  // Bumped on Reset so the number boxes remount: a box the user emptied does not resync to a default equal to the value it last showed.
  const [resetCount, setResetCount] = useState(0);

  const form = useForm({
    defaultValues: defaultVaxpipeFormValues,
    validators: { onChange: vaxpipeFormSchema },
    onSubmit: async ({ value }) => runtime.submitFormData(value),
  });
  const outputPath = useSelector(
    form.store,
    (state) => state.values.output_path,
  );
  const canSubmit = useSelector(form.store, (state) => state.canSubmit);
  const variants = useSelector(form.store, (state) => state.values.variants);
  const iterations = useSelector(
    form.store,
    (state) => state.values.iterations,
  );
  const mutations = useSelector(form.store, (state) => state.values.mutations);
  const nstruct = useSelector(form.store, (state) => state.values.nstruct);
  const jobCounts = vaxpipeJobCounts({
    variants,
    iterations,
    mutations,
    nstruct,
  });

  /**
   * Runs the structure check for `path` and, once it passes, sets the form's
   * structure. `deriveSample` fills the sample name from the file name and the time (a pick);
   * a rerun restores the saved name instead, so it passes false.
   */
  function checkStructure(
    path: string,
    { deriveSample }: { deriveSample: boolean },
  ) {
    // The facts belong to the structure they were read from: drop the old line
    // now and set the new one only in `onPass`, which `usePickCheck` runs for the
    // latest pick alone. Setting it inside `check` would let a superseded or
    // cancelled check put its line back.
    setStructureSummary(null);
    let summary: string | null = null;
    void structureCheck.start(path, {
      check: async () => {
        const result = await checkVaxpipePdbFile(workspaceRepository, path);
        summary = result.rejection ? null : result.summary;
        return result.rejection;
      },
      onPass: () => {
        setStructureSummary(summary);
        form.setFieldValue("structure", path);
        if (deriveSample && !sampleEditedRef.current) {
          form.setFieldValue("sample", deriveSampleName(path));
        }
      },
      onReject: () => {
        form.setFieldValue("structure", "");
      },
    });
  }

  function selectStructure(object: WorkspaceObject | null) {
    if (!object?.path) {
      structureCheck.cancel();
      setStructureSummary(null);
      form.setFieldValue("structure", "");
      return;
    }
    checkStructure(object.path, { deriveSample: true });
  }

  function handleReset() {
    structureCheck.cancel();
    setStructureSummary(null);
    form.reset(defaultVaxpipeFormValues);
    setIsOutputNameValid(true);
    setShowAdvanced(false);
    sampleEditedRef.current = false;
    setResetCount((count) => count + 1);
  }

  const runtime = useServiceRuntime({
    definition: vaxpipeService,
    form,
    onSuccess: handleReset,
    // A rerun's structure goes through the same check as a pick (the file may
    // have moved or been replaced), so it is not one of the definition's
    // copied fields; the saved sample name stays.
    rerun: {
      onApply: (data) => {
        const path =
          typeof data.structure === "string" ? data.structure.trim() : "";
        if (path) checkStructure(path, { deriveSample: false });
      },
    },
  });

  return {
    form,
    outputPath,
    structureCheck,
    structureSummary,
    jobCounts,
    showAdvanced,
    setShowAdvanced,
    selectStructure,
    markSampleEdited: (sample: string) => {
      sampleEditedRef.current = sample.trim() !== "";
    },
    handleReset,
    resetCount,
    isOutputNameValid,
    setIsOutputNameValid,
    isCheckingOutputName,
    setIsCheckingOutputName,
    isSubmitting: runtime.isSubmitting,
    jobParamsDialogProps: runtime.jobParamsDialogProps,
    isSubmitDisabled:
      !canSubmit ||
      !isOutputNameValid ||
      structureCheck.isValidating ||
      runtime.isSubmitting,
  };
}
