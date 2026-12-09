import { createServiceDefinition } from "@/lib/services/service-definition";

import {
  defaultMobileElementDetectionFormValues,
  type MobileElementDetectionFormData,
} from "./mobile-element-detection-form-schema";
import {
  mobileElementDetectionRerunValues,
  transformMobileElementDetectionParams,
} from "./mobile-element-detection-form-utils";

export const mobileElementDetectionService =
  createServiceDefinition<MobileElementDetectionFormData>({
    serviceName: "MobileElementDetection",
    defaultValues: defaultMobileElementDetectionFormValues,
    transformParams: transformMobileElementDetectionParams,
    rerun: {
      // `recipe`, the geNomad options and `input_type` are not listed: a job's raw value could be
      // one the form cannot hold, so they go through the validated `onApply` below.
      fields: ["output_path", "output_file", "input_file"],
      onApply: (data, form) => {
        for (const [name, value] of Object.entries(
          mobileElementDetectionRerunValues(data),
        )) {
          form.setFieldValue(
            name as keyof MobileElementDetectionFormData,
            value,
          );
        }
      },
    },
  });
