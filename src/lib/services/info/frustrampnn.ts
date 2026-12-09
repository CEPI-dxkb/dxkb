import type { ServiceInfoPopup } from "@/types/services";

export const frustrampnnInfo: ServiceInfoPopup = {
  title: "Overview",
  description:
    "This service runs FrustraMPNN (https://github.com/RosettaCommons/frustraMPNN) on our servers. The FrustraMPNN tool takes a PDB file as input and predicts frustration given single point mutations for each protein in the given PDB file.",
};

export const frustrampnnProteinSelectionInfo: ServiceInfoPopup = {
  title: "Protein Selection",
  sections: [
    {
      header: "Precomputed Structures",
      description:
        "When provided a Protein Data Bank (https://www.rcsb.org) ID, the service will download the PDB directly from the Protein Data Bank and use that PDB in FrustraMPNN.",
    },
    {
      header: "Upload a PDB File",
      description:
        "This option allows the use of a PDB file that has been uploaded to the user workspace. In the event the PDB file cannot be seen while selecting a PDB file, please ensure that the file is specified as a pdb type (or use the show all files and folders option while selecting).",
    },
  ],
};

export const frustrampnnParametersInfo: ServiceInfoPopup = {
  title: "Parameters",
  sections: [
    {
      header: "Weights",
      subsections: [
        {
          subheader: "fireprot",
          subdescription:
            "Trained on the FireProt dataset, which contains natural protein mutation data and exhibits a diverse range of protein lengths and structural architectures.",
        },
        {
          subheader: "megascale",
          subdescription:
            "Trained on the massive Megascale dataset, which includes over 700,000 experimental measurements from both natural and de novo-designed (artificial) protein domains.",
        },
      ],
    },
    {
      header: "Chains",
      description:
        'Specify which chains to compute frustration on. If left empty, will compute on all chains. For example, "A C" will predict on chains A and C.',
    },
  ],
};
