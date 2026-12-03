import type { VaxpipeFormData } from "../vaxpipe-form-schema";
import { vaxpipeService } from "../vaxpipe-service";
import type { ServiceFormApi } from "@/lib/services/service-definition";

function fakeForm() {
  const values: Record<string, unknown> = {};
  const setFieldValue = vi.fn((field: string, value: unknown) => {
    values[field] = value;
  });
  const form = {
    getFieldValue: (field: string) => values[field],
    setFieldValue,
  } as unknown as ServiceFormApi<VaxpipeFormData>;
  return { form, setFieldValue };
}

describe("vaxpipeService", () => {
  it("names the app and the fields a rerun copies straight over", () => {
    expect(vaxpipeService.serviceName).toBe("Vaxpipe");
    // Not the structure: the page runs it through the structure check instead.
    expect(vaxpipeService.rerun?.fields).toEqual([
      "sample",
      "output_path",
      "output_file",
    ]);
  });

  it("offers a View run link to the run page, with the id escaped as a path segment", () => {
    const viewRun = vaxpipeService.externalSubmission?.viewRun;

    expect(viewRun?.label).toBe("View run");
    expect(viewRun?.href("sub_74b49b49-ee7f")).toBe(
      "/services/vaxpipe/runs/sub_74b49b49-ee7f",
    );
    expect(viewRun?.href("a/b c")).toBe("/services/vaxpipe/runs/a%2Fb%20c");
  });
});

describe("vaxpipeService rerun onApply", () => {
  it("restores design methods in pipeline order and coerces the stored numbers", () => {
    const { form, setFieldValue } = fakeForm();

    vaxpipeService.rerun?.onApply?.(
      {
        variants: ["indes", "esm"],
        iterations: "150",
        mutations: 10,
        nstruct: "5",
        relax_seed: "2",
        seed_offset: "1000",
        control_seed: 3,
        mutation_list_mode: "batched",
        control_mode: "once_per_run",
      },
      form,
      [],
    );

    expect(setFieldValue.mock.calls).toEqual([
      ["variants", ["esm", "indes"]],
      ["iterations", 150],
      ["mutations", 10],
      ["nstruct", 5],
      ["relax_seed", 2],
      ["seed_offset", 1000],
      ["control_seed", 3],
      ["mutation_list_mode", "batched"],
      ["control_mode", "once_per_run"],
    ]);
  });

  it("leaves the form untouched for unknown or garbage values", () => {
    const { form, setFieldValue } = fakeForm();

    vaxpipeService.rerun?.onApply?.(
      {
        variants: ["pross"],
        iterations: "abc",
        mutations: 1.5,
        nstruct: "",
        relax_seed: null,
        seed_offset: {},
        control_seed: [],
        mutation_list_mode: "sometimes",
        control_mode: "bogus",
        rosetta_license_ack: true,
      },
      form,
      [],
    );

    expect(setFieldValue).not.toHaveBeenCalled();
  });
});
