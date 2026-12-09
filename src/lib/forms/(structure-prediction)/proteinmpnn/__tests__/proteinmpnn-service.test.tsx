import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";

import { useRerunForm } from "@/hooks/services/use-rerun-form";
import { AuthBoundary } from "@/lib/auth/provider";
import type { ServiceFormApi } from "@/lib/services/service-definition";

import type { ProteinMpnnFormData } from "../proteinmpnn-form-schema";
import { proteinMpnnService } from "../proteinmpnn-service";

function fakeForm() {
  const values: Record<string, unknown> = {};
  const setFieldValue = vi.fn((field: string, value: unknown) => {
    values[field] = value;
  });
  const form = {
    getFieldValue: (field: string) => values[field],
    setFieldValue,
  } as unknown as ServiceFormApi<ProteinMpnnFormData>;
  return { form, setFieldValue };
}

function setFields(setFieldValue: ReturnType<typeof fakeForm>["setFieldValue"]) {
  return Object.fromEntries(setFieldValue.mock.calls);
}

describe("proteinMpnnService", () => {
  it("names the backend app", () => {
    expect(proteinMpnnService.serviceName).toBe("StructureSequencePrediction");
  });

  it("copies the stored inputs on a rerun but not the output name", () => {
    expect(proteinMpnnService.rerun?.fields).toEqual([
      "pdb_id",
      "pdb",
      "pdb_path_chains",
      "model_name",
      "omit_AAs",
      "output_path",
    ]);
    expect(proteinMpnnService.rerun?.fields).not.toContain("output_file");
  });
});

describe("proteinMpnnService rerun onApply", () => {
  it("selects the PDB id source and coerces the stored booleans and numbers", () => {
    const { form, setFieldValue } = fakeForm();

    proteinMpnnService.rerun?.onApply?.(
      {
        pdb_id: "1ABC",
        ca_only: "true",
        use_soluble_model: "false",
        num_seq_per_target: "5",
        backbone_noise: "0.2",
        sampling_temp: 0.3,
        pssm_multi: "1",
        pdb_path_chains: "A B",
      },
      form,
      [],
    );

    expect(setFields(setFieldValue)).toEqual({
      pdb_source: "pdb_id",
      ca_only: true,
      use_soluble_model: false,
      num_seq_per_target: 5,
      backbone_noise: 0.2,
      sampling_temp: 0.3,
      pssm_multi: 1,
    });
    expect(setFieldValue).not.toHaveBeenCalledWith("pdb", expect.anything());
    expect(typeof setFields(setFieldValue).num_seq_per_target).toBe("number");
  });

  it("leaves CA Only off for a model without CA-only weights", () => {
    const { form, setFieldValue } = fakeForm();

    proteinMpnnService.rerun?.onApply?.(
      { pdb_id: "1ABC", model_name: "v_48_030", ca_only: "true" },
      form,
      [],
    );

    expect(setFields(setFieldValue)).toEqual({
      pdb_source: "pdb_id",
      ca_only: false,
    });
    expect(setFieldValue).not.toHaveBeenCalledWith("ca_only", true);
  });

  it("selects the file source when the job had no PDB id", () => {
    const { form, setFieldValue } = fakeForm();

    proteinMpnnService.rerun?.onApply?.({ pdb: "/u/a.pdb" }, form, []);

    expect(setFieldValue).toHaveBeenCalledWith("pdb_source", "pdb_file");
  });

  it("selects the file source when the PDB id is blank", () => {
    const { form, setFieldValue } = fakeForm();

    proteinMpnnService.rerun?.onApply?.({ pdb_id: "", pdb: "/u/a.pdb" }, form, []);

    expect(setFieldValue).toHaveBeenCalledWith("pdb_source", "pdb_file");
  });

  it("skips numbers that are not numbers and booleans the job lacks", () => {
    const { form, setFieldValue } = fakeForm();

    proteinMpnnService.rerun?.onApply?.(
      {
        pdb_id: "1ABC",
        num_seq_per_target: "abc",
        backbone_noise: undefined,
        sampling_temp: null,
        pssm_multi: "x",
        ca_only: null,
      },
      form,
      [],
    );

    expect(setFields(setFieldValue)).toEqual({ pdb_source: "pdb_id" });
  });

  it("skips blank numeric strings instead of turning them into 0", () => {
    const { form, setFieldValue } = fakeForm();

    proteinMpnnService.rerun?.onApply?.(
      {
        pdb_id: "1ABC",
        num_seq_per_target: "",
        backbone_noise: "  ",
        sampling_temp: "\t\n",
        pssm_multi: "abc",
      },
      form,
      [],
    );

    expect(setFields(setFieldValue)).toEqual({ pdb_source: "pdb_id" });
  });

  it("still applies a genuine zero", () => {
    const { form, setFieldValue } = fakeForm();

    proteinMpnnService.rerun?.onApply?.(
      { pdb_id: "1ABC", backbone_noise: 0, pssm_multi: "0" },
      form,
      [],
    );

    expect(setFields(setFieldValue)).toEqual({
      pdb_source: "pdb_id",
      backbone_noise: 0,
      pssm_multi: 0,
    });
  });
});

describe("proteinMpnnService rerun through useRerunForm", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  function wrapper({ children }: { children: ReactNode }) {
    return <AuthBoundary user={null}>{children}</AuthBoundary>;
  }

  it("applies only the fields the job stored and the derived ones, never the output name", () => {
    sessionStorage.setItem(
      "mpnn",
      JSON.stringify({
        pdb_id: "1ABC",
        pdb_path_chains: "A B",
        model_name: "v_48_020",
        omit_AAs: "AC",
        output_path: "/u/Out",
        output_file: "taken-name",
        ca_only: "true",
        num_seq_per_target: "5",
      }),
    );
    window.history.replaceState({}, "", "/?rerun_key=mpnn");
    const { form, setFieldValue } = fakeForm();

    renderHook(
      () =>
        useRerunForm<Record<string, unknown>, ProteinMpnnFormData>({
          form,
          ...proteinMpnnService.rerun,
        }),
      { wrapper },
    );

    expect(setFields(setFieldValue)).toEqual({
      pdb_id: "1ABC",
      pdb_path_chains: "A B",
      model_name: "v_48_020",
      omit_AAs: "AC",
      output_path: "/u/Out",
      pdb_source: "pdb_id",
      ca_only: true,
      num_seq_per_target: 5,
    });
    expect(setFieldValue).not.toHaveBeenCalledWith("output_file", expect.anything());
    expect(setFieldValue).not.toHaveBeenCalledWith("pdb", expect.anything());
  });

  it("opens on the upload source when the stored PDB id is only whitespace", () => {
    sessionStorage.setItem(
      "mpnn",
      JSON.stringify({ pdb_id: " ", pdb: "/u/a.pdb" }),
    );
    window.history.replaceState({}, "", "/?rerun_key=mpnn");
    const { form, setFieldValue } = fakeForm();

    renderHook(
      () =>
        useRerunForm<Record<string, unknown>, ProteinMpnnFormData>({
          form,
          ...proteinMpnnService.rerun,
        }),
      { wrapper },
    );

    expect(setFields(setFieldValue)).toMatchObject({
      pdb_source: "pdb_file",
      pdb: "/u/a.pdb",
    });
  });
});
