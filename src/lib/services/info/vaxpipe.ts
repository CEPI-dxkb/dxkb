import type { ServiceInfoPopup } from "@/types/services";

export const vaxpipeInputStructure: ServiceInfoPopup = {
  title: "Input structure",
  description:
    "A PDB file of a symmetric homo-oligomer saved in your workspace. mmCIF files are not supported.",
  sections: [
    {
      header: "Requirements",
      description:
        "At least two chains, all the same length and at least 95% identical, with chains A and B both present and at least 10 residues each.",
    },
    {
      header: "Why chain A",
      description:
        "Design and result mapping currently use chain A, so the chain is not selectable.",
    },
  ],
};

export const vaxpipeDesignSettings: ServiceInfoPopup = {
  title: "Design settings",
  description:
    "Vaxpipe designs stabilising mutations with several independent methods and keeps the substitutions the methods agree on.",
  sections: [
    {
      header: "Design methods",
      description:
        "ESM, ProteinMPNN and interface design all run by default. Cross-method agreement is the point of the pipeline, so turn a method off only deliberately.",
    },
    {
      header: "Iterations",
      description: "Design samples drawn per method.",
    },
    {
      header: "Mutations",
      description:
        "Top substitutions per method carried into the energy stage. If this exceeds the distinct substitutions found, the run fails late.",
    },
    {
      header: "Structures per mutation",
      description:
        "Rosetta structures sampled behind each energy-difference distribution.",
    },
  ],
};

export const vaxpipeAdvancedOptions: ServiceInfoPopup = {
  title: "Advanced options",
  description:
    "Reproducibility seeds and run modes. The defaults reproduce the reference workflow exactly.",
  sections: [
    {
      header: "Seeds",
      description:
        "The same seeds give a byte-identical run. Change the seed offset for a disjoint but reproducible replicate.",
    },
    {
      header: "Batched mutation lists / one shared control",
      description:
        "Optimised modes that reduce compute. They differ slightly from the reference results, so they are off by default.",
    },
  ],
};
