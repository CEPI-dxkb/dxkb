import { createServiceDefinition } from "@/lib/services/service-definition";

import {
  defaultStabilinnatorFormValues,
  type StabilinnatorFormData,
} from "./stabilinnator-form-schema";
import { transformStabilinnatorParams } from "./stabilinnator-form-utils";

export const stabilinnatorService =
  createServiceDefinition<StabilinnatorFormData>({
    serviceName: "StabiliNNator",
    defaultValues: defaultStabilinnatorFormValues,
    transformParams: transformStabilinnatorParams,
    rerun: {
      fields: [
        "input_file",
        "analysis_type",
        "theme",
        "output_path",
        "output_file",
      ],
    },
  });
