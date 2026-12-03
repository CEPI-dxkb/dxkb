import { createServiceDefinition } from "@/lib/services/service-definition";
import { encodePathSegment } from "@/lib/url";
import { submitVaxpipeRun } from "@/lib/vaxpipe/client";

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
  // and the Jobs page does not list them, so the toast links to the run page.
  externalSubmission: {
    submit: submitVaxpipeRun,
    idLabel: "Submission ID",
    viewRun: {
      label: "View run",
      href: (id) => `/services/vaxpipe/runs/${encodePathSegment(id)}`,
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
