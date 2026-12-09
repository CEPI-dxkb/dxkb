import type { ServiceFormApi } from "@/lib/services/service-definition";

import { defaultMobileElementDetectionFormValues } from "../mobile-element-detection-form-schema";
import type { MobileElementDetectionFormData } from "../mobile-element-detection-form-schema";
import { mobileElementDetectionService } from "../mobile-element-detection-service";

function recordingForm() {
  const calls: [string, unknown][] = [];
  const form: ServiceFormApi<MobileElementDetectionFormData> = {
    getFieldValue: (field) => defaultMobileElementDetectionFormValues[field],
    setFieldValue: (field, value) => {
      calls.push([field, value]);
    },
  };
  return { form, calls };
}

describe("mobileElementDetectionService", () => {
  it("submits through the MobileElementDetection app with the form defaults", () => {
    expect(mobileElementDetectionService.serviceName).toBe(
      "MobileElementDetection",
    );
    expect(mobileElementDetectionService.defaultValues).toBe(
      defaultMobileElementDetectionFormValues,
    );
  });

  it("restores only the raw output and input fields by name", () => {
    expect(mobileElementDetectionService.rerun?.fields).toEqual([
      "output_path",
      "output_file",
      "input_file",
    ]);
  });

  it("onApply sets each restored value once, under its own form key", () => {
    const { form, calls } = recordingForm();
    mobileElementDetectionService.rerun?.onApply?.(
      {
        input_type: "reads",
        recipe: "meta-flye",
        "filtering-preset": "conservative",
        composition: "virome",
        "lenient-taxonomy": "true",
        "full-ictv-lineage": "false",
        cleanup: false,
        restart: true,
        verbose: "true",
        "force-auto": 1,
        debug: "0",
        max_bases: "5000000000",
      },
      form,
      [],
    );

    expect(Object.fromEntries(calls)).toEqual({
      input_type: "reads",
      recipe: "meta-flye",
      filtering_preset: "conservative",
      composition: "virome",
      lenient_taxonomy: true,
      full_ictv_lineage: false,
      cleanup: false,
      restart: true,
      verbose: true,
      force_auto: true,
      debug: 0,
      max_bases: 5_000_000_000,
    });
    expect(calls).toHaveLength(12);
  });

  it("onApply never sets a recipe, composition or debug level the form cannot hold", () => {
    const { form, calls } = recordingForm();
    mobileElementDetectionService.rerun?.onApply?.(
      { recipe: "nope", composition: "x", debug: 9, "filtering-preset": "" },
      form,
      [],
    );
    expect(Object.fromEntries(calls)).toEqual({
      input_type: "contigs",
      filtering_preset: "none",
    });
    expect(calls).toHaveLength(2);
  });
});
