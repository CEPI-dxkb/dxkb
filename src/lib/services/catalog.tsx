import type { Metadata } from "next";
import type { ReactNode } from "react";

import { serviceDisplayNames } from "./service-names";

/**
 * The heading and summary of every native service page, keyed by its route
 * slug (`/services/<slug>`). The page spreads its entry into `ServiceHeader`
 * and the signed-out preview (`SignedOutServicePreview`) shows the same entry,
 * so the two can never drift apart. Resource links and info popups stay in the
 * pages. `catalog.test.ts` checks this map against the service routes.
 */
export interface ServiceCatalogEntry {
  title: string;
  description: ReactNode;
  /**
   * `hero`: the page breaks out full-bleed under a primary-colored band
   * (`ServiceHeroBand` in `service-hero.tsx`) instead of drawing
   * `ServiceHeader`, so the signed-out preview draws the same band. Not a
   * `ServiceHeader` prop: the preview passes `ServiceHeader` only `title` and
   * `description`.
   */
  layout?: "hero";
}

export const serviceCatalog = {
  blast: {
    title: "BLAST",
    description:
      "The BLAST service uses BLAST (Basic Local Alignment Search Tool) to search against public or private genomes or other databases using DNA or protein sequence(s).",
  },
  "genome-alignment": {
    title: "Genome Alignment (Mauve)",
    description: (
      <>
        The Genome Alignment service aligns genomes using{" "}
        <a
          href="https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0011147"
          target="_blank"
          rel="noopener noreferrer"
          className="text-link underline dark:hover:text-foreground"
        >
          progressiveMauve
        </a>
        .
      </>
    ),
  },
  "genome-annotation": {
    title: "Genome Annotation",
    description:
      "The Genome Annotation Service uses the RAST tool kit, RASTtk, for bacteria and the Viral Genome ORF Reader (VIGOR4) for viruses. The service accepts a FASTA formatted contig file and an annotation recipe based on taxonomy to provide an annotated genome, to provide annotation of genomic features.",
  },
  "genome-assembly": {
    title: "Genome Assembly",
    description:
      "The Genome Assembly Service allows single or multiple assemblers to be invoked to compare results. The service attempts to select the best assembly.",
  },
  "primer-design": {
    title: "Primer Design",
    description:
      "The Primer Design Service utilizes Primer3 to design primers from a given input sequence under a variety of temperature, size, and concentration constraints.",
  },
  "similar-genome-finder": {
    title: "Similar Genome Finder",
    description:
      "The Similar Genome Finder Service will find similar public genomes in BV-BRC or compute genome distance estimation using Mash/MinHash. It returns a set of genomes matching the specified similarity criteria.",
  },
  "variation-analysis": {
    title: "Variation Analysis",
    description:
      "The Variation Analysis Service can be used to identify and annotate sequence variations.",
  },
  "metagenomic-binning": {
    title: "Metagenomic Binning",
    description:
      "The Metagenomic Binning Service accepts either reads or contigs, and attempts to 'bin' the data into a set of genomes. This service can be used to reconstruct bacterial and archaeal genomes from environmental samples.",
  },
  "metagenomic-read-mapping": {
    title: "Metagenomic Read Mapping",
    description:
      "The Metagenomic Read Mapping Service uses KMA to align reads against antibiotic resistance genes from CARD and virulence factors from VFDB.",
  },
  "taxonomic-classification": {
    title: "Taxonomic Classification",
    description:
      "The Taxonomic Classification Service computes taxonomic classification for read data.",
  },
  "mobile-element-detection": {
    title: "Mobile Element Detection",
    description:
      "The Mobile Element Detection Service identifies viruses and plasmids in assembled contigs or sequencing reads, assembling reads first when needed, and annotates the elements it finds.",
  },
  "viral-genome-tree": {
    title: "Viral Genome Tree",
    description:
      "The Viral Genome Tree Service enables construction of whole genome alignment based phylogenetic trees for user-selected viral genomes.",
  },
  "gene-protein-tree": {
    title: "Gene / Protein Tree",
    description:
      "The Gene / Protein Tree Service enables construction of custom phylogenetic trees built from user-selected genes or proteins.",
  },
  "meta-cats": {
    title: "Metadata-driven Comparative Analysis Tool (Meta-CATS)",
    description:
      "The Meta-CATS tool looks for positions that significantly differ between user-defined groups of sequences. However, biological biases due to covariation, codon biases, and differences in genotype, geography, time of isolation, or others may affect the robustness of the underlying statistical assumptions.",
  },
  "msa-snp-analysis": {
    title: "MSA & SNP / Variation Analysis",
    description:
      "The Multiple Sequence Alignment and SNP / Variation Analysis Service allows users to choose an alignment algorithm to align sequences selected from a search result, a FASTA file saved to the workspace, or through simply cutting and pasting. The service can also be used for variation and SNP analysis with feature groups, FASTA files, aligned FASTA files, and user input FASTA records.",
  },
  vaxpipe: {
    title: "Vaxpipe",
    description:
      "Design stabilising mutations for a symmetric homo-oligomer antigen.",
    layout: "hero",
  },
  proteinmpnn: {
    title: "ProteinMPNN",
    description:
      "The ProteinMPNN Service predicts possible backbone sequences given a structure using ProteinMPNN.",
  },
  "proteome-comparison": {
    title: "Proteome Comparison",
    description:
      "The Proteome Comparison Service performs protein sequence-based genome comparison using bidirectional BLASTP. This service allows users to select genomes and compare them to a reference genome.",
  },
  "protein-structure-prediction": {
    title: "Protein Structure Prediction",
    description:
      "Predict biomolecular structures (proteins, complexes, protein-DNA/RNA, protein-ligand) using Boltz, OpenFold 3, Chai, ESMFold, or ESMFold2. Provides a unified interface with automatic parameter mapping, format conversion, output normalization, and confidence scoring.",
  },
  "stability-prediction": {
    title: "ThermoMPNN",
    description:
      "The ThermoMPNN service uses ThermoMPNN-D to predict the change in folding free energy (ddG, kcal/mol) of single and double point mutations of a protein structure, from an RCSB PDB ID or a PDB file in your workspace.",
  },
  "fastq-utilities": {
    title: "FastQ Utilities",
    description:
      "The FastQ Utilities Service provides capability for aligning, measuring base call quality, and trimming FastQ read files.",
  },
  "influenza-ha-subtype": {
    title: "HA Subtype Numbering Conversion",
    description: (
      <>
        The HA Subtype Numbering Conversion service allows you to renumber
        Influenza HA sequences according to a cross-subtype numbering scheme
        proposed by Burke and Smith in{" "}
        {/* `underline` because color alone does not mark a link in running text (WCAG 1.4.1). */}
        <a
          href="https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4100033/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-link underline dark:hover:text-foreground"
        >
          Burke DF, Smith DJ (2014). A recommended numbering scheme for
          influenza A HA subtypes. PLoS One 9:e112302
        </a>
        . Burke and Smith&apos;s numbering scheme uses analysis of known HA
        structures to identify amino acids that are structurally and
        functionally equivalent across all HA subtypes, using a numbering
        system based on the mature HA sequence.
      </>
    ),
  },
  "sars-cov2-genome-analysis": {
    title: "SARS-CoV-2 Genome Analysis",
    description:
      "The SARS-CoV-2 Genome Analysis Service provides a streamlined meta-service that accepts raw reads and performs genome assembly, annotation, and variation analysis.",
  },
  "sars-cov2-wastewater-analysis": {
    title: "SARS-CoV-2 Wastewater Analysis",
    description:
      "The SARS-CoV-2 Wastewater Analysis assembles raw reads with the Sars One Codex pipeline and performs variant analysis with Freyja.",
  },
  "subspecies-classification": {
    title: "Subspecies Classification",
    description: (
      <>
        The Subspecies Classification tool assigns the genotype/subtype of a
        virus, based on the genotype/subtype assignments maintained by the
        International Committee on Taxonomy of Viruses (ICTV). This tool infers
        the genotype/subtype for a query sequence from its position within a
        reference tree. The service uses the{" "}
        <a
          href="https://matsen.fhcrc.org/pplacer/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-link underline dark:hover:text-foreground"
        >
          pplacer
        </a>{" "}
        tool with a reference tree and reference alignment and includes the
        query sequence as input. Interpretation of the pplacer result is handled
        by{" "}
        <a
          href="https://github.com/cmzmasek/forester/blob/master/forester/java/src/org/forester/application/cladinator.java"
          target="_blank"
          rel="noopener noreferrer"
          className="text-link underline dark:hover:text-foreground"
        >
          Cladinator
        </a>
        .
      </>
    ),
  },
  stabilinnator: {
    title: "StabiliNNator",
    description:
      "Identify positions in a protein structure where a targeted mutation is likely to increase thermal stability. Two graph neural networks score every residue: proliNNator for favorable proline substitutions and disulfiNNate for likely disulfide bonds. Probabilities are returned in the B-factor column of an annotated PDB, alongside ranked summaries and an interactive report.",
  },
  "viral-assembly": {
    title: "Viral Assembly - BETA",
    description:
      "The Viral Assembly Service utilizes IRMA (Iterative Refinement Meta-Assembler) to assemble viral genomes. Users must select the virus genome for processing. This service is currently in beta; any feedback or improvement is welcomed.",
  },
  frustrampnn: {
    title: serviceDisplayNames.FrustraMPNN,
    description:
      "The FrustraMPNN Service predicts frustration given a PDB structure.",
  },
} as const satisfies Record<string, ServiceCatalogEntry>;

export type ServiceSlug = keyof typeof serviceCatalog;

/**
 * A service page's browser-tab title, its catalog heading ("BLAST | DXKB",
 * DXKBCORE-408). Service pages are client components, so each route's
 * `layout.tsx` exports this; `catalog.test.ts` checks every route has one.
 */
export function serviceMetadata(slug: ServiceSlug): Metadata {
  return { title: serviceCatalog[slug].title };
}

/** The entry for a `/services/<slug>` pathname, or null for any other path. */
export function serviceCatalogEntryForPath(
  pathname: string,
): ServiceCatalogEntry | null {
  const match = /^\/services\/([^/]+)\/?$/.exec(pathname);
  const slug = match?.[1];
  if (!slug || !Object.hasOwn(serviceCatalog, slug)) return null;
  return serviceCatalog[slug as ServiceSlug];
}
