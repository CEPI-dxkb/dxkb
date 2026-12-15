import type { ServiceFormApi } from "@/lib/services/service-definition";

import {
  defaultMetagenomicBinningFormValues,
  type MetagenomicBinningFormData,
} from "../metagenomic-binning-form-schema";
import { metagenomicBinningService } from "../metagenomic-binning-service";

function rerun(rerunData: Record<string, unknown>) {
  const values = new Map<string, unknown>();
  const form: ServiceFormApi<MetagenomicBinningFormData> = {
    getFieldValue: (field) => defaultMetagenomicBinningFormValues[field],
    setFieldValue: (field, value) => {
      values.set(field, value);
    },
  };
  metagenomicBinningService.rerun?.onApply?.(rerunData, form, []);
  return values;
}

describe("metagenomicBinningService rerun", () => {
  it("turns disable_dangling on when the rerun job had danglen 0", () => {
    expect(rerun({ danglen: 0 }).get("disable_dangling")).toBe(true);
  });

  it("leaves disable_dangling alone for a job with a dangling-end length", () => {
    expect(rerun({ danglen: 5 }).has("disable_dangling")).toBe(false);
  });
});
