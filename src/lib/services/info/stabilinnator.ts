import type { ServiceInfoPopup } from "@/types/services";

export const stabilinnatorInfo: ServiceInfoPopup = {
  title: "Overview",
  description:
    "StabiliNNator scores every residue of a protein structure with two graph neural networks. proliNNator predicts where a proline substitution is likely to stabilize the protein; disulfiNNate predicts where a disulfide bond is likely to form. The results include annotated PDB files with probabilities (0-1) in the B-factor column, ranked summary tables and an interactive HTML report.",
};

export const stabilinnatorInputInfo: ServiceInfoPopup = {
  title: "Input Structure",
  description:
    "Choose a protein structure in PDB format that is in your workspace, or upload one. The structure must contain standard amino acids with CA atoms. For a multi-model file only the first model is analysed.",
};

export const stabilinnatorAnalysisInfo: ServiceInfoPopup = {
  title: "Analysis",
  description:
    "Choose which network to run. Running both is the default and gives ranked proline and disulfide sites.",
};
