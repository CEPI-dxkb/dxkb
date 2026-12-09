import type { ServiceFormApi } from "@/lib/services/service-definition";

import {
  defaultFrustrampnnFormValues,
  frustrampnnFormSchema,
  type FrustraMpnnFormData,
} from "../frustrampnn-form-schema";
import { frustrampnnService } from "../frustrampnn-service";

function fakeForm() {
  const values: Record<string, unknown> = { ...defaultFrustrampnnFormValues };
  const form = {
    getFieldValue: (field: string) => values[field],
    setFieldValue: (field: string, value: unknown) => {
      values[field] = value;
    },
  } as unknown as ServiceFormApi<FrustraMpnnFormData>;
  return { form, values };
}

/** Applies rerun data the way `useRerunForm` does: the listed fields first, then `onApply`. */
function applyRerun(rerunData: Record<string, unknown>) {
  const { form, values } = fakeForm();
  const rerun = frustrampnnService.rerun;
  for (const field of rerun?.fields ?? []) {
    const value = rerunData[field];
    if (value !== undefined) {
      form.setFieldValue(field as keyof FrustraMpnnFormData, value as never);
    }
  }
  rerun?.onApply?.(rerunData, form, []);
  return values;
}

describe("frustrampnnService", () => {
  it("names the backend app and submits through the params transform", () => {
    expect(frustrampnnService.serviceName).toBe("FrustraMPNN");
    expect(frustrampnnService.defaultValues).toEqual(
      defaultFrustrampnnFormValues,
    );
    expect(
      frustrampnnService.transformParams({
        ...defaultFrustrampnnFormValues,
        pdb_id: "1ubq",
        output_path: "/o",
        output_file: "f",
      }),
    ).toEqual({
      pdb_id: "1UBQ",
      weights: "fireprot",
      chains: "",
      output_path: "/o",
      output_file: "f",
    });
  });

  it("copies the backend params straight over on rerun, never pdb_source", () => {
    expect(frustrampnnService.rerun?.fields).toEqual([
      "pdb_id",
      "pdb",
      "weights",
      "chains",
      "output_path",
      "output_file",
    ]);
  });
});

describe("frustrampnnService rerun", () => {
  it("restores a file-mode job in file mode", () => {
    const values = applyRerun({
      pdb: "/x.pdb",
      weights: "megascale",
      chains: "A",
      output_path: "/o",
      output_file: "f",
    });

    expect(values).toEqual({
      pdb_source: "pdb_file",
      pdb_id: "",
      pdb: "/x.pdb",
      weights: "megascale",
      chains: "A",
      output_path: "/o",
      output_file: "f",
    });
    expect(frustrampnnFormSchema.safeParse(values).success).toBe(true);
  });

  it("restores an ID-mode job in ID mode", () => {
    const values = applyRerun({ pdb_id: "1UBQ" });

    expect(values).toMatchObject({
      pdb_source: "pdb_id",
      pdb_id: "1UBQ",
      pdb: "",
    });
  });

  it("reads a file-mode job from the legacy page's keys", () => {
    const values = applyRerun({
      protein_input_type: "user_pdb_file",
      user_pdb_file: "/x.pdb",
    });

    expect(values).toMatchObject({
      pdb_source: "pdb_file",
      pdb: "/x.pdb",
      pdb_id: "",
    });
  });

  it("reads an ID-mode job from the legacy page's keys", () => {
    const values = applyRerun({
      protein_input_type: "input_pdb",
      input_pdb: "1UBQ",
    });

    expect(values).toMatchObject({
      pdb_source: "pdb_id",
      pdb_id: "1UBQ",
      pdb: "",
    });
  });

  it("follows the legacy protein_input_type when a legacy job carries both keys", () => {
    expect(
      applyRerun({
        protein_input_type: "input_pdb",
        input_pdb: "1UBQ",
        user_pdb_file: "/x.pdb",
      }),
    ).toMatchObject({ pdb_source: "pdb_id", pdb_id: "1UBQ" });
    expect(
      applyRerun({
        protein_input_type: "user_pdb_file",
        input_pdb: "1UBQ",
        user_pdb_file: "/x.pdb",
      }),
    ).toMatchObject({ pdb_source: "pdb_file", pdb: "/x.pdb" });
  });

  it("prefers the backend keys over the legacy ones", () => {
    expect(
      applyRerun({ pdb_id: "2ABC", input_pdb: "1UBQ" }),
    ).toMatchObject({ pdb_source: "pdb_id", pdb_id: "2ABC" });
    expect(
      applyRerun({ pdb: "/new.pdb", user_pdb_file: "/old.pdb" }),
    ).toMatchObject({ pdb_source: "pdb_file", pdb: "/new.pdb" });
  });

  it("stays in ID mode when the job names neither input", () => {
    expect(applyRerun({ weights: "megascale" })).toMatchObject({
      pdb_source: "pdb_id",
      pdb_id: "",
      pdb: "",
      weights: "megascale",
    });
  });
});
