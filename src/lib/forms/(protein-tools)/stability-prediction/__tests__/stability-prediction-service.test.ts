import type { ServiceFormApi } from "@/lib/services/service-definition";

import type { StabilityPredictionFormData } from "../stability-prediction-form-schema";
import { defaultStabilityPredictionFormValues } from "../stability-prediction-form-schema";
import { stabilityPredictionService } from "../stability-prediction-service";

function fakeForm() {
  const setFieldValue = vi.fn();
  const form = {
    getFieldValue: vi.fn(),
    setFieldValue,
  } as unknown as ServiceFormApi<StabilityPredictionFormData>;
  return { form, setFieldValue };
}

function applyRerun(rerunData: Record<string, unknown>) {
  const { form, setFieldValue } = fakeForm();
  stabilityPredictionService.rerun?.onApply?.(rerunData, form, []);
  return setFieldValue;
}

describe("stabilityPredictionService", () => {
  it("names the app, its defaults and the fields a rerun copies straight over", () => {
    expect(stabilityPredictionService.serviceName).toBe("StabilityPrediction");
    expect(stabilityPredictionService.defaultValues).toBe(
      defaultStabilityPredictionFormValues,
    );
    // Not the mode or the chains: onApply checks each first.
    expect(stabilityPredictionService.rerun?.fields).toEqual([
      "output_path",
      "output_file",
    ]);
  });

  it("builds its params through transformStabilityPredictionParams", () => {
    expect(
      stabilityPredictionService.transformParams({
        ...defaultStabilityPredictionFormValues,
        pdb_id: "1ubq",
        output_path: "/u/home",
        output_file: "run",
      }),
    ).toEqual(
      expect.objectContaining({
        pdb_id: "1UBQ",
        batch_size: 256,
        mode: "epistatic",
      }),
    );
  });
});

describe("stabilityPredictionService rerun onApply", () => {
  it("restores a PDB ID job on the PDB ID source", () => {
    const setFieldValue = applyRerun({
      pdb_id: "1UBQ",
      threshold: 0.5,
      distance: 20,
      ss_penalty: true,
    });

    expect(setFieldValue.mock.calls).toEqual([
      ["pdb_source", "pdb_id"],
      ["pdb_id", "1UBQ"],
      ["threshold", "0.5"],
      ["distance", "20"],
      ["ss_penalty", true],
    ]);
  });

  it.each(["single", "additive", "epistatic"])(
    "restores the stored mode %s",
    (mode) => {
      expect(applyRerun({ mode }).mock.calls).toEqual([["mode", mode]]);
    },
  );

  it.each(["triple", "", 3, null])(
    "leaves the default mode when the stored mode is %j",
    (mode) => {
      expect(applyRerun({ mode })).not.toHaveBeenCalled();
    },
  );

  it("restores stored chains given as a string", () => {
    expect(applyRerun({ chains: "A B" }).mock.calls).toEqual([
      ["chains", "A B"],
    ]);
  });

  it("joins stored chains given as an array with single spaces", () => {
    expect(applyRerun({ chains: ["A", "B"] }).mock.calls).toEqual([
      ["chains", "A B"],
    ]);
  });

  it.each([3, null, { chain: "A" }, ["A", 2], true])(
    "leaves chains blank when the stored value is %j",
    (chains) => {
      expect(applyRerun({ chains })).not.toHaveBeenCalled();
    },
  );

  it("restores a PDB file job on the PDB file source", () => {
    const setFieldValue = applyRerun({ pdb: "/user/ws/1ubq.pdb" });

    expect(setFieldValue.mock.calls).toEqual([
      ["pdb_source", "pdb_file"],
      ["pdb_file", "/user/ws/1ubq.pdb"],
    ]);
  });

  it("prefers pdb_id when a job somehow carries both", () => {
    const setFieldValue = applyRerun({
      pdb_id: "1UBQ",
      pdb: "/user/ws/1ubq.pdb",
    });

    expect(setFieldValue.mock.calls).toEqual([
      ["pdb_source", "pdb_id"],
      ["pdb_id", "1UBQ"],
    ]);
  });

  it("ignores an empty pdb_id and pdb", () => {
    const setFieldValue = applyRerun({ pdb_id: "", pdb: "" });

    expect(setFieldValue).not.toHaveBeenCalled();
  });

  it("reads legacy's string ss_penalty values", () => {
    expect(applyRerun({ ss_penalty: "false" }).mock.calls).toEqual([
      ["ss_penalty", false],
    ]);
    expect(applyRerun({ ss_penalty: "true" }).mock.calls).toEqual([
      ["ss_penalty", true],
    ]);
  });

  it("leaves ss_penalty at its default when the job has none", () => {
    expect(applyRerun({ pdb_id: "1UBQ" }).mock.calls).not.toContainEqual([
      "ss_penalty",
      expect.anything(),
    ]);
  });

  it("restores a threshold and distance given as numbers or strings", () => {
    expect(applyRerun({ threshold: -0.5, distance: "50" }).mock.calls).toEqual([
      ["threshold", "-0.5"],
      ["distance", "50"],
    ]);
  });

  it("ignores a threshold or distance that is not one of the options", () => {
    const setFieldValue = applyRerun({ threshold: 3, distance: 7 });

    expect(setFieldValue).not.toHaveBeenCalled();
  });
});
