import {
  modeDescriptions,
  modeOptions,
} from "@/lib/forms/(protein-tools)/stability-prediction/stability-prediction-form-utils";
import type { ServiceInfoPopup } from "@/types/services";

// Paraphrased from the dxkb-docs quick reference
// (docroot/quick_references/services/stability_prediction_service.md). The
// threshold is worded as the service behaves (ddG <= the value is kept), not
// as the doc's inverse wording.

export const stabilityPredictionStructure: ServiceInfoPopup = {
  title: "Protein Structure",
  description:
    "ThermoMPNN-D makes every possible single and/or double point mutation of the structure and predicts the change in folding free energy each one causes (ddG, kcal/mol).",
  sections: [
    {
      header: "PDB ID",
      description:
        "A 4-character Protein Data Bank ID (for example 1ABC). Click the box to list the IDs RCSB PDB currently holds, 20 at a time, and type to narrow the list. The service downloads the structure from RCSB PDB.",
    },
    {
      header: "Upload a PDB file",
      description:
        "A PDB file in your workspace. If your file is not listed, set its type to pdb in the workspace.",
    },
  ],
};

export const stabilityPredictionParameters: ServiceInfoPopup = {
  title: "Parameters",
  description: "These options change which mutations ThermoMPNN-D predicts and keeps.",
  sections: [
    {
      header: "SSM Mode",
      // The same lines the page shows under the SSM Mode select.
      subsections: modeOptions.map((option) => ({
        subheader: option.label,
        subdescription: modeDescriptions[option.value],
      })),
    },
    {
      header: "Chains",
      description:
        'The chains to mutate, separated by spaces: "A" mutates chain A only, "A B C" chains A, B and C. Leave blank to mutate every chain.',
    },
    {
      header: "Threshold",
      description:
        "Keeps only the mutations whose predicted ddG is at or below this value (kcal/mol). 100 keeps them all.",
    },
    {
      header: "Distance",
      description:
        "For double mutations (Additive and Epistatic modes): the largest CA-CA distance (in angstroms) between the two mutated residues.",
    },
    {
      header: "SS Penalty",
      description:
        "Penalizes mutations to or from cysteines that form a disulfide bond.",
    },
  ],
};

export const stabilityPredictionOutput: ServiceInfoPopup = {
  title: "Output",
  description:
    "The results are saved in the output folder under the output name. The service writes one CSV file, thermompnnd.csv, with the predicted ddG (kcal/mol) of each mutation; double mutations are written as two mutations separated by a colon, with their CA-CA distance.",
};
