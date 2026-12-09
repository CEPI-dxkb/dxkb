import type { ServiceInfoPopup } from "@/types/services";

export const proteinMpnnInfo: ServiceInfoPopup = {
  title: "Overview",
  description:
    "This service runs ProteinMPNN, a tool that takes a protein structure (a PDB file) as input and predicts amino acid sequences that fit the backbone of that structure. Choose a structure, adjust the design parameters if needed, and pick a workspace folder and a name for the results. The results include the predicted sequences, an alignment of them, and the per-position probabilities and scores.",
};

export const proteinMpnnPdbSelectionInfo: ServiceInfoPopup = {
  title: "PDB Selection",
  description:
    "Choose the structure whose backbone ProteinMPNN will design sequences for.",
  sections: [
    {
      header: "Precomputed Structures",
      description:
        "Enter a Protein Data Bank (PDB) ID. The service downloads that structure from the Protein Data Bank and uses it in ProteinMPNN.",
    },
    {
      header: "Upload a PDB File",
      description:
        "Use a PDB file that is already in your workspace. If the file is not visible while you select it, use the Browse button, which lists every file, or re-type the file as pdb in your workspace.",
    },
  ],
};

export const proteinMpnnParametersInfo: ServiceInfoPopup = {
  title: "Parameters",
  description:
    "These options change how ProteinMPNN designs sequences for the structure.",
  sections: [
    {
      header: "Model Name",
      description:
        "The model that designs the sequences. Model names follow the pattern v_<graph edges>_<backbone noise>, so v_48_002 is a model with 48 graph edges trained with a backbone noise of 0.02 Å. Not every model works with every option; for example, CA Only is not available for v_48_030.",
    },
    {
      header: "CA Only",
      description:
        "Reads only the alpha-carbon (CA) atoms of the structure and uses the CA-only models. This option is not available for model v_48_030, which has no CA-only version.",
    },
    {
      header: "Use Soluble Model",
      description:
        "Uses model weights that were trained on soluble proteins only. If CA Only is also on, the CA-only models are used.",
    },
    {
      header: "Chains",
      description:
        "The chains to design. Leave blank to design all chains, or enter chain ids such as A B C (commas also work). For example, A designs only chain A, and A B C designs chains A, B and C.",
    },
    {
      header: "Omit Amino Acids",
      description:
        "Amino acids that must not appear in the designed sequences, given as one-letter codes. A value of X omits none, while AC omits every A and every C.",
    },
    {
      header: "Backbone Noise",
      description:
        "The standard deviation of the Gaussian noise added to the backbone coordinates before the sequences are designed. 0 adds no noise.",
    },
    {
      header: "Number of Sequences per Target",
      description:
        "How many sequences to generate for the selected structure.",
    },
    {
      header: "Sampling Temperature",
      description:
        "The temperature used when sampling sequences. Suggested values are 0.1, 0.15, 0.2, 0.25 and 0.3. Higher values give more diverse sequences.",
    },
    {
      header: "PSSM Multi",
      description:
        "A value between 0.0 and 1.0 that sets how much a position-specific scoring matrix (PSSM) is used. 0.0 means the PSSM is not used, and 1.0 means the ProteinMPNN predictions are ignored.",
    },
  ],
};
