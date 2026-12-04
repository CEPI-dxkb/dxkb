export type Stage = "input" | "sample" | "consensus" | "energy" | "output";

export const stageOrder: Stage[] = [
  "input",
  "sample",
  "consensus",
  "energy",
  "output",
];

export const stageInfo: Record<Stage, { title: string; blurb: string }> = {
  input: {
    title: "Input structure",
    blurb:
      "A PDB of a symmetric homo-oligomer. Designs run on chain A; chain B is its interface partner.",
  },
  sample: {
    title: "Sampling lanes",
    blurb:
      "Each method draws design samples independently. Cross-method agreement is the point of the pipeline.",
  },
  consensus: {
    title: "Consensus ranking",
    blurb:
      "The top substitutions per method are pooled. A mutation proposed by more methods carries more evidence.",
  },
  energy: {
    title: "Rosetta energy",
    blurb:
      "Each candidate is scored against the relaxed wild-type in Rosetta Energy Units: a design-versus-wild-type comparison, not a ΔΔG.",
  },
  output: {
    title: "Output & launch",
    blurb:
      "Where the result folder is written, and the licence acknowledgement.",
  },
};

/** Lower-case names for use inside a sentence ("Rosetta" keeps its capital). */
export const stageShort: Record<Stage, string> = {
  input: "structure",
  sample: "sampling lanes",
  consensus: "consensus ranking",
  energy: "Rosetta energy",
  output: "output & launch",
};
