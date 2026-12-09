import type { ServiceFormApi } from "@/lib/services/service-definition";

import {
  defaultProteinStructurePredictionFormValues,
  type ProteinStructurePredictionFormData,
} from "../protein-structure-prediction-form-schema";
import { transformProteinStructurePredictionParams } from "../protein-structure-prediction-form-utils";
import { proteinStructurePredictionService } from "../protein-structure-prediction-service";

function fakeForm() {
  const values: Record<string, unknown> = {};
  const form = {
    getFieldValue: (field: string) => values[field],
    setFieldValue: (field: string, value: unknown) => {
      values[field] = value;
    },
  } as unknown as ServiceFormApi<ProteinStructurePredictionFormData>;
  return { form, values };
}

function applyRerun(rerunData: Record<string, unknown>) {
  const { form, values } = fakeForm();
  proteinStructurePredictionService.rerun?.onApply?.(rerunData, form, []);
  return values;
}

describe("proteinStructurePredictionService", () => {
  it("submits the PredictStructure app with the shared defaults and payload mapping", () => {
    const filled = {
      ...defaultProteinStructurePredictionFormValues,
      input_file: "/ws/protein.fasta",
      output_path: "/ws/home",
      ligand_input: "atp",
    };

    expect(proteinStructurePredictionService.serviceName).toBe("PredictStructure");
    expect(proteinStructurePredictionService.defaultValues).toBe(defaultProteinStructurePredictionFormValues);
    expect(proteinStructurePredictionService.transformParams(filled)).toEqual(
      transformProteinStructurePredictionParams(filled),
    );
    expect(proteinStructurePredictionService.transformParams(filled)).toMatchObject({
      tool: "auto",
      input_file: "/ws/protein.fasta",
      ligand: ["ATP"],
    });
  });

  it("restores the engine, the three files, the folder and the job name as plain fields", () => {
    expect(proteinStructurePredictionService.rerun?.fields).toEqual([
      "tool",
      "input_file",
      "dna_file",
      "rna_file",
      "output_path",
      "output_file",
    ]);
  });
});

describe("proteinStructurePredictionService rerun: MSA", () => {
  it("restores the workspace source and file when the job carried an msa_file", () => {
    const values = applyRerun({ tool: "boltz", msa_file: "/ws/aln.a3m" });
    expect(values).toMatchObject({ msa_source: "workspace", msa_file: "/ws/aln.a3m" });
  });

  it("restores the workspace source for an engine that does not need an MSA", () => {
    const values = applyRerun({ tool: "esmfold2", msa_file: "/ws/aln.a3m" });
    expect(values).toMatchObject({ msa_source: "workspace", msa_file: "/ws/aln.a3m" });
  });

  it.each(["boltz", "openfold", "chai"])(
    "restores the server source for %s with no msa_file, since the form could only have submitted that job with it",
    (tool) => {
      const values = applyRerun({ tool });
      expect(values.msa_source).toBe("server");
      expect(values).not.toHaveProperty("msa_file");
    },
  );

  it.each(["boltz", "openfold", "chai"])("treats a blank msa_file for %s as none given", (tool) => {
    const values = applyRerun({ tool, msa_file: "" });
    expect(values.msa_source).toBe("server");
    expect(values).not.toHaveProperty("msa_file");
  });

  it.each(["auto", "esmfold", "esmfold2"])("restores the none source for %s with no msa_file", (tool) => {
    const values = applyRerun({ tool });
    expect(values.msa_source).toBe("none");
    expect(values).not.toHaveProperty("msa_file");
  });

  it("restores none when the job has no tool at all", () => {
    expect(applyRerun({}).msa_source).toBe("none");
  });
});

describe("proteinStructurePredictionService rerun: ligands", () => {
  it("restores string CCD codes as CCD text, one per line", () => {
    const values = applyRerun({ tool: "boltz", ligand: ["ATP", "NAD"] });
    expect(values).toMatchObject({ ligand_type: "ccd", ligand_input: "ATP\nNAD" });
  });

  it("restores object CCD items through ccd_code", () => {
    const values = applyRerun({ ligand: [{ ccd_code: "ATP" }, { ccd_code: "NAG" }] });
    expect(values).toMatchObject({ ligand_type: "ccd", ligand_input: "ATP\nNAG" });
  });

  it("restores string SMILES as SMILES text, one per line", () => {
    const values = applyRerun({ smiles: ["CCO", "C1=CC=CC=C1"] });
    expect(values).toMatchObject({ ligand_type: "smiles", ligand_input: "CCO\nC1=CC=CC=C1" });
  });

  it("restores object SMILES items through smiles_str", () => {
    const values = applyRerun({ smiles: [{ smiles_str: "CCO" }, { smiles_str: "C#N" }] });
    expect(values).toMatchObject({ ligand_type: "smiles", ligand_input: "CCO\nC#N" });
  });

  it("accepts a bare string or a bare object where the backend collapsed a one-item list", () => {
    expect(applyRerun({ ligand: "ATP" })).toMatchObject({ ligand_type: "ccd", ligand_input: "ATP" });
    expect(applyRerun({ ligand: { ccd_code: "NAD" } })).toMatchObject({ ligand_type: "ccd", ligand_input: "NAD" });
    expect(applyRerun({ smiles: "CCO" })).toMatchObject({ ligand_type: "smiles", ligand_input: "CCO" });
    expect(applyRerun({ smiles: { smiles_str: "C#N" } })).toMatchObject({ ligand_type: "smiles", ligand_input: "C#N" });
  });

  it("drops blank and key-less items", () => {
    const values = applyRerun({ ligand: ["ATP", "", "  ", { other: "x" }, null, { ccd_code: "NAG" }] });
    expect(values.ligand_input).toBe("ATP\nNAG");
  });

  it("lets ligand win when the job has both ligand and smiles", () => {
    const values = applyRerun({ ligand: ["ATP"], smiles: ["CCO"] });
    expect(values).toMatchObject({ ligand_type: "ccd", ligand_input: "ATP" });
  });

  it("falls back to smiles when ligand is present but empty", () => {
    const values = applyRerun({ ligand: [], smiles: ["CCO"] });
    expect(values).toMatchObject({ ligand_type: "smiles", ligand_input: "CCO" });
  });

  it("leaves the ligand fields alone when the job had no ligands", () => {
    const values = applyRerun({ tool: "esmfold" });
    expect(values).not.toHaveProperty("ligand_type");
    expect(values).not.toHaveProperty("ligand_input");
  });
});
