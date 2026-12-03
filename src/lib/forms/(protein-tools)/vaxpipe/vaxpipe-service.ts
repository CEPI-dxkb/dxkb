import { createServiceDefinition } from "@/lib/services/service-definition";
import {
  submitVaxpipeRun,
  vaxpipeRunHref,
  vaxpipeRunsKey,
} from "@/lib/vaxpipe/client";

import {
  defaultVaxpipeFormValues,
  type VaxpipeFormData,
} from "./vaxpipe-form-schema";
import { transformVaxpipeParams, vaxpipeRerunValues } from "./vaxpipe-form-utils";

export const vaxpipeService = createServiceDefinition<VaxpipeFormData>({
  // Names the service in the debug dialog; no BV-BRC app of this name is called.
  serviceName: "Vaxpipe",
  displayName: "Vaxpipe",
  defaultValues: defaultVaxpipeFormValues,
  transformParams: transformVaxpipeParams,
  // The BV-BRC AppService has no Vaxpipe app: runs go to the GoWe workflow server,
  // so a successful submit goes to the run page (the Jobs page lists the run too, once GoWe has it).
  externalSubmission: {
    submit: submitVaxpipeRun,
    idLabel: "Submission ID",
    viewRun: { href: vaxpipeRunHref },
    // The runs page and the Jobs page both read this list, and it is fresh for a minute.
    refreshAfterSubmit: (queryClient) => {
      void queryClient.invalidateQueries({ queryKey: vaxpipeRunsKey });
    },
  },
  rerun: {
    fields: ["sample", "output_path", "output_file"],
    onApply: (rerunData, form) => {
      const values = vaxpipeRerunValues(rerunData);
      if (values.variants) form.setFieldValue("variants", values.variants);
      if (values.iterations !== undefined) {
        form.setFieldValue("iterations", values.iterations);
      }
      if (values.mutations !== undefined) {
        form.setFieldValue("mutations", values.mutations);
      }
      if (values.nstruct !== undefined) {
        form.setFieldValue("nstruct", values.nstruct);
      }
      if (values.relax_seed !== undefined) {
        form.setFieldValue("relax_seed", values.relax_seed);
      }
      if (values.seed_offset !== undefined) {
        form.setFieldValue("seed_offset", values.seed_offset);
      }
      if (values.control_seed !== undefined) {
        form.setFieldValue("control_seed", values.control_seed);
      }
      if (values.mutation_list_mode) {
        form.setFieldValue("mutation_list_mode", values.mutation_list_mode);
      }
      if (values.control_mode) {
        form.setFieldValue("control_mode", values.control_mode);
      }
    },
  },
});
