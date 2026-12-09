import type { ServiceInfoPopup } from "@/types/services";

export const proteinStructurePredictionInfo: ServiceInfoPopup = {
  title: "Overview",
  description:
    "The Protein Structure Prediction service predicts biomolecular structures (proteins, complexes, protein-DNA/RNA and protein-ligand assemblies) from sequence with Boltz-2, OpenFold 3, Chai-1, ESMFold or ESMFold2. It maps your inputs to the chosen engine, converts formats, and normalizes the output and its confidence scores, so every engine returns results in the same layout.",
  sections: [
    {
      header: "What you provide",
      description:
        "A protein, DNA or RNA FASTA file from your Workspace, optionally ligands and a multiple sequence alignment, and an Output Folder and an Output Name.",
    },
    {
      header: "What you get",
      description:
        "A job in your Output Folder that holds the best predicted model as PDB and mmCIF, usually a report, and the confidence scores.",
    },
  ],
};

export const proteinStructurePredictionTool: ServiceInfoPopup = {
  title: "Prediction Tool",
  description:
    "Choose the engine that predicts the structure. Auto lets the service pick one; the others run a specific model. The service checks that your inputs suit the engine when you submit, and shows the reason if they do not.",
  sections: [
    {
      header: "Engines",
      subsections: [
        {
          subheader: "Auto",
          subdescription:
            "The service chooses the engine for your inputs. With no MSA supplied it computes one with ColabFold and picks Boltz-2.",
        },
        {
          subheader: "Boltz-2",
          subdescription:
            "Proteins, DNA, RNA and ligands (CCD codes or SMILES). Needs an MSA. Also accepts a Boltz YAML manifest in place of the protein FASTA file. Upload the YAML file with a protein FASTA workspace type so it can be selected here.",
        },
        {
          subheader: "OpenFold 3",
          subdescription:
            "Proteins, DNA, RNA and ligands (CCD codes or SMILES). Needs an MSA.",
        },
        {
          subheader: "Chai-1",
          subdescription:
            "Proteins, DNA, RNA and ligands, with ligands given as SMILES only. CCD codes are not accepted. Needs an MSA.",
        },
        {
          subheader: "ESMFold",
          subdescription:
            "Proteins only. It predicts from a single sequence, so it is fast, and it ignores any MSA.",
        },
        {
          subheader: "ESMFold2",
          subdescription:
            "Proteins, DNA, RNA and ligands (CCD codes or SMILES). It runs on GPU nodes only. It can use an uploaded MSA but cannot use the MSA server, so without one it predicts from a single sequence.",
        },
      ],
    },
  ],
};

export const proteinStructurePredictionInputs: ServiceInfoPopup = {
  title: "Biomolecular Inputs",
  description:
    "Provide at least one of Protein, DNA or RNA as a FASTA file from your Workspace. A file can hold several sequences: each > record becomes one chain of the complex, so put all protein chains of a complex in one Protein file.",
  sections: [
    {
      header: "Protein",
      description:
        "Protein sequences in FASTA format. Boltz-2 also accepts a Boltz YAML manifest here instead of a FASTA file. Upload the YAML file with a protein FASTA workspace type so it can be selected here.",
    },
    {
      header: "DNA",
      description:
        "DNA sequences in FASTA format, folded together with the protein. Supported by Boltz-2, OpenFold 3, Chai-1 and ESMFold2. ESMFold supports proteins only, so the service rejects a job that gives it DNA, and shows the reason.",
    },
    {
      header: "RNA",
      description:
        "RNA sequences in FASTA format, folded together with the protein. Supported by the same engines as DNA.",
    },
    {
      header: "Limits",
      description:
        "A job can hold up to 26 sequences and 10,000 residues in total, but each engine's own cap on total residues is lower, and that is the one that applies: 1,500 for ESMFold and ESMFold2, 2,048 for Chai-1, and 3,000 for Boltz-2 and OpenFold 3.",
    },
  ],
};

export const proteinStructurePredictionLigands: ServiceInfoPopup = {
  title: "Ligands",
  description:
    "Optional small molecules to fold together with the sequences. Enter one ligand per line. Boltz-2, OpenFold 3 and ESMFold2 take CCD codes or SMILES, Chai-1 takes SMILES only, and ESMFold takes no ligands.",
  sections: [
    {
      header: "Notation",
      description:
        "Choose CCD codes or SMILES strings. A job uses one notation, so if one of your ligands has no CCD code, enter all of them as SMILES.",
    },
    {
      header: "CCD codes",
      description:
        "Chemical Component Dictionary codes of 1-3 or exactly 5 alphanumeric characters, for example ATP, NAD, NAG or A1H1F. Glycans use CCD codes too, one code per sugar. Codes are sent in upper case.",
    },
    {
      header: "SMILES strings",
      description:
        "Any small molecule written as SMILES, for example CCO. Each line is checked for legal characters, a valid first atom, and balanced brackets and parentheses, and the first invalid line is reported under the box. The check covers the notation only, not the chemistry.",
    },
  ],
};

export const proteinStructurePredictionMsa: ServiceInfoPopup = {
  title: "Multiple Sequence Alignment",
  description:
    "A multiple sequence alignment (MSA) gives an engine evolutionary context for the protein. Whether you need one depends on the engine chosen under Prediction Tool.",
  sections: [
    {
      header: "MSA Source",
      subsections: [
        {
          subheader: "None",
          subdescription:
            "No alignment is supplied. This works for Auto, ESMFold and ESMFold2, but not for Boltz-2, OpenFold 3 or Chai-1.",
        },
        {
          subheader: "Precomputed MSA from Workspace",
          subdescription:
            "Pick an alignment file (.a3m or .sto) from your Workspace. The service converts it to the format the engine uses.",
        },
        {
          subheader: "Use MSA Server or Service",
          subdescription:
            "The service computes the alignment with ColabFold when the engine needs one. ESMFold2 cannot use the MSA server, so choosing it there predicts from a single sequence.",
        },
      ],
    },
    {
      header: "By engine",
      subsections: [
        {
          subheader: "Auto",
          subdescription:
            "Optional. With no MSA uploaded, the service computes one with ColabFold and picks Boltz-2. For the fastest single-protein result, choose ESMFold or ESMFold2 directly.",
        },
        {
          subheader: "Boltz-2, OpenFold 3 and Chai-1",
          subdescription:
            "Required. Upload an alignment, or let the service compute one with ColabFold.",
        },
        {
          subheader: "ESMFold",
          subdescription: "Not used. This section is ignored.",
        },
        {
          subheader: "ESMFold2",
          subdescription:
            "Optional. An uploaded alignment (.a3m only) can improve accuracy on hard targets.",
        },
      ],
    },
  ],
};

export const proteinStructurePredictionOutput: ServiceInfoPopup = {
  title: "Output",
  description:
    "Choose the Workspace folder for the job and a name for it. The job appears in the Output Folder under its Output Name, and Result location shows the full path.",
  sections: [
    {
      header: "Output Folder",
      description:
        "The Workspace folder that will hold the job. It is required.",
    },
    {
      header: "Output Name",
      description:
        "The name of the job. It is pre-filled as PredictStructure-yymmdd-hhmmss; replace it with something descriptive, and use a name that is not already taken in the folder.",
    },
    {
      header: "Results",
      description:
        "The files are written to a hidden folder named after the job with a leading dot (.<Output Name>) inside the Output Folder. Open the job in the Workspace to browse them. Only the best model is kept.",
      subsections: [
        {
          subheader: "model_1.pdb and model_1.cif",
          subdescription:
            "The predicted structure in PDB and mmCIF format. The PDB file opens in the 3D viewer.",
        },
        {
          subheader: "report.html",
          subdescription:
            "An interactive report with the structure and its confidence. It is written on a best-effort basis, so it may be missing. When it is there, the Report button on the job opens it.",
        },
        {
          subheader: "results.json",
          subdescription:
            "A summary of the run with confidence metrics, such as the mean pLDDT and pTM.",
        },
        {
          subheader: "predictions/",
          subdescription:
            "Detailed confidence data (confidence.json, plus pae.json for Boltz-2) and secondary-structure (DSSP) files.",
        },
        {
          subheader: "reports/, metadata/, inputs/ and raw/",
          subdescription:
            "Supporting reports, run metadata, the inputs as the engine received them, and the engine's own unprocessed output.",
        },
      ],
    },
  ],
};
