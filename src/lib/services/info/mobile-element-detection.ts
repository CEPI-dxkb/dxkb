import type { ServiceInfoPopup } from "@/types/services";

import { genomeAssemblyThresholds } from "./genome-assembly";

/**
 * Help text of the Mobile Element Detection form, from the DXKB quick reference
 * (CEPI-dxkb/dxkb-docs, `mobile_element_detection_service.md`), which is what the legacy form's
 * (i) buttons show. Read Processing, Genome Parameters and Assembly Polishing are Genome
 * Assembly's own popups (`genomeAssemblyReadProcessing`, `genomeAssemblyGenomeParameters`,
 * `genomeAssemblyPolishing`), which the shared `AssemblyAdvancedOptions`
 * (`src/components/services/assembly/assembly-advanced-options.tsx`) imports from `./genome-assembly`.
 *
 * The Assembly Parameters popup uses the quick reference's own assembler descriptions, not Genome
 * Assembly's recipe text (`genomeAssemblyParameters`); `meta-flye` is covered by its "Flye /
 * metaFlye" entry, as in the quick reference.
 *
 * Where that text and the backend app spec's parameter descriptions disagree, the quick reference
 * wins. The conflicts:
 * - `lenient-taxonomy`: quick reference "weaker evidence"; spec "classification of virus genomes
 *   to taxa below the family rank".
 * - `restart`: quick reference "starts from the beginning rather than resuming"; spec "Overwrite
 *   existing intermediate files".
 * - `filtering-preset` Relaxed: quick reference "loosens the cutoffs"; spec "disables
 *   post-classification filters".
 * - `debug`: quick reference "additional diagnostic output, 0 (off) through 3"; spec "Debugging
 *   level for assembly".
 * - `max_bases`: quick reference "reads beyond this limit are not used"; spec "Maximum bases
 *   across all input read files triggering downsampling".
 *
 * Two departures from the quick reference, because the form does not do what it says:
 * - It says the geNomad parameters "apply whether the input was contigs or assembled reads". The
 *   form sends them in Reads mode only (Contigs mode sends four keys, and the backend applies its
 *   defaults), so the Genomad Parameters popup leaves that sentence out.
 * - It names the summary files "[report name]-contigs_virus_summary.tsv" (the `-contigs` was part
 *   of the example job's input name) and the folders "Viral Annotation" and "Plasmid Annotation".
 *   A job writes `<input name>_virus_summary.tsv`, `Viral_Annotation/` and `Plasmid_Annotation/`,
 *   so the Output popup names them that way (`*_virus_summary.tsv` for the files, as the prefix
 *   depends on the input). The `prokka/` folder a job also writes is not described anywhere, so
 *   the popup says nothing about it.
 */

export const mobileElementDetectionInfo: ServiceInfoPopup = {
  title: "Mobile Element Detection Overview",
  description:
    "The Mobile Element Detection service allows you to identify viruses and plasmids in nucleic acid datasets. The use cases for this pipeline are broad — from detecting novel viruses in complex wastewater samples, to identifying plasmids in isolate genomes. The core of the Mobile Element Detection service is geNomad, which detects viruses and plasmids in assembled contigs. This pipeline can accept short reads or assembled contigs. If raw reads are provided, assembly is carried out first using any of the assembly methods in the Genome Assembly Service. The output of this pipeline is an assembled contigs file (if short reads are provided) and a tailored geNomad output which links identified viral and plasmid resources to DXKB databases.",
};

export const mobileElementDetectionInputConfigInfo: ServiceInfoPopup = {
  title: "Input Config",
  description:
    "The service can accept either contigs (FASTA) or reads as input.",
  sections: [
    {
      header: "Contigs",
      description:
        "Select an assembled contigs file from the dropdown menu, or navigate to it in your workspace using the folder icon. geNomad runs directly on this file; no assembly step is performed.",
    },
    {
      header: "Reads",
      description:
        "The form expands to add the read library options and the assembly parameters below. Paired-end libraries, single-end libraries, and SRA run accessions may all be supplied; the reads are assembled first, and geNomad then runs on the resulting contigs.",
    },
  ],
};

export const mobileElementDetectionAssemblyStrategyInfo: ServiceInfoPopup = {
  title: "Assembly Parameters",
  description:
    "Shown only when reads is selected as the input type. These control the assembly that produces the contigs geNomad analyzes; they are the same parameters used by the Genome Assembly Service.",
  sections: [
    {
      header: "Assembly Strategy",
      description: "Selects the assembler:",
      subsections: [
        {
          subheader: "Auto",
          subdescription:
            "Chooses the strategy based on the read libraries supplied. Recommended unless you have a reason to pick one.",
        },
        {
          subheader: "Unicycler",
          subdescription: "Hybrid and short-read isolate assembly.",
        },
        {
          subheader: "SPAdes",
          subdescription: "Short-read isolate assembly.",
        },
        {
          subheader: "Canu",
          subdescription: "Long-read (PacBio or Nanopore) assembly.",
        },
        {
          subheader: "metaSPAdes",
          subdescription: "Metagenomic short-read assembly.",
        },
        {
          subheader: "plasmidSPAdes",
          subdescription: "Targets plasmid sequences specifically.",
        },
        {
          subheader: "MDA (single-cell)",
          subdescription:
            "Single-cell / multiple displacement amplification data.",
        },
        {
          subheader: "Flye / metaFlye",
          subdescription: "Long-read isolate and metagenome assembly.",
        },
        {
          subheader: "MegaHit",
          subdescription: "Fast metagenomic short-read assembly.",
        },
      ],
    },
  ],
};

/** Genome Assembly's Thresholds popup, plus Maximum bases, which only this form has. */
export const mobileElementDetectionThresholdsInfo: ServiceInfoPopup = {
  ...genomeAssemblyThresholds,
  sections: [
    ...(genomeAssemblyThresholds.sections ?? []),
    {
      header: "Maximum Bases",
      description:
        "Cap on the total number of bases taken from the read libraries. Reads beyond this limit are not used, which bounds the run time of very large input sets.",
    },
  ],
};

export const mobileElementDetectionGenomadInfo: ServiceInfoPopup = {
  title: "geNomad Parameters",
  description: "These are passed through to geNomad.",
  sections: [
    {
      header: "Filtering Preset",
      description:
        "Adjusts how aggressively geNomad calls a contig viral or plasmid. None keeps geNomad's default thresholds; Conservative applies stricter cutoffs, producing fewer false positives at the cost of sensitivity; Relaxed loosens the cutoffs, finding more candidates with more false positives.",
    },
    {
      header: "Sample Composition",
      description:
        "Tells geNomad what kind of sample it is scoring, which sets the model priors. Auto estimates the composition from the data; Metagenome assumes a mixed community; Virome assumes a virus-enriched sample.",
    },
    {
      header: "Force Auto Composition",
      description:
        "Forces the automatic composition estimate even when geNomad would otherwise decline to run it (for example on inputs it considers too small to estimate from reliably).",
    },
    {
      header: "Lenient Taxonomy",
      description:
        "Allows taxonomic assignment with weaker evidence, so more contigs receive a lineage but with lower confidence.",
    },
    {
      header: "Full ICTV Lineage",
      description:
        "Reports the complete ICTV lineage for assigned viruses rather than an abbreviated one.",
    },
    {
      header: "Restart Analysis",
      description:
        "Starts the geNomad run from the beginning rather than resuming from intermediate files.",
    },
    {
      header: "Cleanup Intermediate Files",
      description:
        "Removes geNomad's intermediate working files from the output, keeping only the final results.",
    },
    {
      header: "Verbose Output",
      description:
        "Writes more detail to the job log; useful when diagnosing a run.",
    },
    {
      header: "Debug Level",
      description: "Additional diagnostic output, 0 (off) through 3.",
    },
  ],
};

export const mobileElementDetectionOutputInfo: ServiceInfoPopup = {
  title: "Output",
  description:
    "Select an output folder for the results of the service and provide a name for the job output results. The full path of the output is output folder + output name.",
  sections: [
    {
      header: "Output Results",
      description: "The service produces several files and folders:",
      subsections: [
        {
          subheader: "Analysis_Summary.html",
          subdescription:
            "Report summarizing the results of the service job. It has two sections: contigs identified as viral, then contigs identified as plasmids. Contigs identified as viral are listed with details taken from geNomad — contig length, GC%, status (virus, provirus), geNomad assignment probability score, and taxonomy — alongside additional DXKB analysis. Phanotate annotations are carried out on identified viral sequences, linking these contigs to DXKB databases, which can be accessed through the Genome ID column for each viral contig. Contigs identified as plasmids are listed with details taken from geNomad — contig length, GC%, topology, and geNomad assignment probability score — alongside additional DXKB analysis. RAST annotations are carried out on identified plasmid sequences, linking these contigs to DXKB databases, which can be accessed through the Genome ID column for each plasmid contig.",
        },
        {
          subheader: "*_virus_summary.tsv",
          subdescription:
            "Tab-separated-value file containing a sample-wide summary of all viral contigs identified.",
        },
        {
          subheader: "*_plasmid_summary.tsv",
          subdescription:
            "Tab-separated-value file containing a sample-wide summary of all plasmid contigs identified.",
        },
        {
          subheader: "Viral_Annotation (folder)",
          subdescription:
            "For each virus contig, a folder containing a single FASTA file, allowing direct download or manipulation for further analysis.",
        },
        {
          subheader: "Plasmid_Annotation (folder)",
          subdescription:
            "For each plasmid contig, a folder containing a single FASTA file, allowing direct download or manipulation for further analysis.",
        },
      ],
    },
  ],
};
