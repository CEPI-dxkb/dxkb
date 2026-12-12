import type { ServiceFormApi } from "@/lib/services/service-definition";

import {
  defaultInfluenzaHaSubtypeFormValues,
  type InfluenzaHaSubtypeFormData,
} from "../influenza-ha-subtype-form-schema";
import { influenzaHaSubtypeService } from "../influenza-ha-subtype-service";

function rerun(rerunData: Record<string, unknown>) {
  const values = new Map<string, unknown>();
  const form: ServiceFormApi<InfluenzaHaSubtypeFormData> = {
    getFieldValue: (field) => defaultInfluenzaHaSubtypeFormValues[field],
    setFieldValue: (field, value) => {
      values.set(field, value);
    },
  };
  influenzaHaSubtypeService.rerun?.onApply?.(rerunData, form, []);
  return values;
}

describe("influenzaHaSubtypeService rerun", () => {
  it("restores several numbering schemes as an array", () => {
    expect(rerun({ types: ["H1pdm", "H3"] }).get("types")).toEqual([
      "H1pdm",
      "H3",
    ]);
  });

  it("wraps a backend-collapsed single scheme in an array", () => {
    expect(rerun({ types: "H3" }).get("types")).toEqual(["H3"]);
  });

  it("leaves the default schemes when the job recorded none", () => {
    expect(rerun({}).has("types")).toBe(false);
  });
});
