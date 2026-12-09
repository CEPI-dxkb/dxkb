import { workshopBrowserHref } from "@/lib/services/workspace/workshop";
import {
  geneTreeDisplayNames,
  serviceDisplayNames,
} from "@/lib/services/service-names";
import { encodeQueryComponent } from "@/lib/url";

const resourcesItems: {
  title: string;
  href: string;
  description: string;
  target: "_self" | "_blank";
}[] = [
  {
    title: "Documentation",
    description: "DXKB user guide and reference.",
    href: "https://docs.dxkb.org/",
    target: "_blank",
  },
  {
    title: "BV-BRC API",
    description: "BV-BRC Data API reference.",
    href: "https://www.bv-brc.org/api/doc/",
    target: "_blank",
  },
  {
    title: "BV-BRC",
    description: "About the BV-BRC platform.",
    href: "https://www.bv-brc.org/docs/overview.html",
    target: "_blank",
  },
  {
    title: "GitHub",
    description: "Source code and issues.",
    href: "https://github.com/CEPI-dxkb/dxkb",
    target: "_blank",
  },
];

interface MenuLink {
  title: string;
  href: string;
}

// The major CEPI taxa, linked by NCBI taxon id. `navbar-links.test.ts` checks the ids against
// `virusFamilies`. Literal hrefs keep `@/lib/views/hrefs` (and the data-api modules behind it)
// out of the navbar bundle that ships on every page.
const featuredVirusItems: MenuLink[] = [
  { title: "Bunyaviricetes", href: "/taxonomy/3151693" },
  { title: "Coronaviridae", href: "/taxonomy/11118" },
  { title: "Filoviridae", href: "/taxonomy/11266" },
  { title: "Orthomyxoviridae", href: "/taxonomy/11308" },
  { title: "Paramyxoviridae", href: "/taxonomy/11158" },
  { title: "Pneumoviridae", href: "/taxonomy/11244" },
];

// Bacteria are not featured; they stay reachable from here and through Browse all.
const browseOrganismItems: MenuLink[] = [
  { title: "All Viruses", href: "/organisms/viruses" },
  { title: "All Bacteria", href: "/organisms/bacteria" },
  { title: "Browse all", href: "/organisms/all" },
];

interface DataTypeLink extends MenuLink {
  /** The search type id (`SearchType.id`), which `searchTypeIcon` maps to the type's icon. */
  id: string;
}

// The data-type list routes, in the order of the header search selector (`searchTypes` in
// `@/constants/search-info`; `navbar-links.test.ts` checks that the two stay in step). Literal
// hrefs for the same reason as the organism links above. `/genome` opens on recently completed
// genomes and `/feature` on annotation=PATRIC: those are the list pages' own defaults.
const dataTypeItems: DataTypeLink[] = [
  { id: "genome", title: "Genomes", href: "/genome" },
  { id: "strain", title: "Strains", href: "/strain" },
  { id: "genome_feature", title: "Features", href: "/feature" },
  {
    id: "protein_feature",
    title: "Domains and Motifs",
    href: "/domains-and-motifs",
  },
  { id: "epitope", title: "Epitopes", href: "/epitope" },
  {
    id: "protein_structure",
    title: "Protein Structures",
    href: "/protein-structure",
  },
  { id: "surveillance", title: "Surveillance", href: "/surveillance" },
  { id: "serology", title: "Serology", href: "/serology" },
  { id: "taxonomy", title: "Taxa", href: "/taxonomy" },
  { id: "experiment", title: "Experiments", href: "/experiment" },
];

/**
 * Services DXKB has no native page for yet (four in Structure Prediction, plus
 * Mobile Element Detection) open the legacy app pages. Once this app is served
 * at www.dxkb.org these links 404: change the host here (the tests also pin the
 * full URLs) or replace them with native service pages.
 */
const legacyAppOrigin = "https://www.dxkb.org/app";

/**
 * `requiresAuth` marks a section whose services need an account (native pages
 * show a sign-in preview; the legacy app asks for sign-in to submit). Menus show
 * a lock beside those items while signed out.
 */
const serviceItems = {
  genomics: {
    title: "Genomics",
    requiresAuth: true,
    items: [
      {
        title: serviceDisplayNames.Homology,
        href: "/services/blast",
        target: "_self",
      },
      {
        title: serviceDisplayNames.GenomeAlignment,
        href: "/services/genome-alignment",
        target: "_self",
      },
      {
        title: serviceDisplayNames.GenomeAnnotation,
        href: "/services/genome-annotation",
        target: "_self",
      },
      {
        title: serviceDisplayNames.GenomeAssembly2,
        href: "/services/genome-assembly",
        target: "_self",
      },
      {
        title: serviceDisplayNames.PrimerDesign,
        href: "/services/primer-design",
        target: "_self",
      },
      {
        title: serviceDisplayNames.SimilarGenomeFinder,
        href: "/services/similar-genome-finder",
        target: "_self",
      },
      {
        title: serviceDisplayNames.Variation,
        href: "/services/variation-analysis",
        target: "_self",
      },
    ],
  },
  phylogenomics: {
    title: "Phylogenomics",
    requiresAuth: true,
    items: [
      {
        title: geneTreeDisplayNames.viralGenome,
        href: "/services/viral-genome-tree",
        target: "_self",
      },
    ],
  },
  proteinTools: {
    title: "Protein Tools",
    requiresAuth: true,
    items: [
      {
        title: geneTreeDisplayNames.geneProtein,
        href: "/services/gene-protein-tree",
        target: "_self",
      },
      {
        title: serviceDisplayNames.MSA,
        href: "/services/msa-snp-analysis",
        target: "_self",
      },
      {
        title: serviceDisplayNames.MetaCATS,
        href: "/services/meta-cats",
        target: "_self",
      },
      {
        title: serviceDisplayNames.GenomeComparison,
        href: "/services/proteome-comparison",
        target: "_self",
      },
      {
        title: "Vaxpipe",
        href: "/services/vaxpipe",
        target: "_self",
      },
    ],
  },
  structurePrediction: {
    title: "Structure Prediction",
    requiresAuth: true,
    items: [
      {
        title: serviceDisplayNames.PredictStructure,
        href: "/services/protein-structure-prediction",
        target: "_self",
      },
      {
        title: serviceDisplayNames.StabiliNNator,
        href: `${legacyAppOrigin}/StabiliNNator`,
        target: "_blank",
      },
      {
        title: serviceDisplayNames.FrustraMPNN,
        href: `${legacyAppOrigin}/FrustraMPNN`,
        target: "_blank",
      },
      {
        title: serviceDisplayNames.StructureSequencePrediction,
        href: `${legacyAppOrigin}/StructureSequencePrediction`,
        target: "_blank",
      },
      {
        title: serviceDisplayNames.StabilityPrediction,
        href: `${legacyAppOrigin}/StabilityPrediction`,
        target: "_blank",
      },
    ],
  },
  utilities: {
    title: "Utilities",
    requiresAuth: true,
    items: [
      {
        title: serviceDisplayNames.FastqUtils,
        href: "/services/fastq-utilities",
        target: "_self",
      },
    ],
  },
  metagenomics: {
    title: "Metagenomics",
    requiresAuth: true,
    items: [
      {
        title: serviceDisplayNames.MetagenomeBinning,
        href: "/services/metagenomic-binning",
        target: "_self",
      },
      {
        title: serviceDisplayNames.MetagenomicReadMapping,
        href: "/services/metagenomic-read-mapping",
        target: "_self",
      },
      {
        title: serviceDisplayNames.TaxonomicClassification,
        href: "/services/taxonomic-classification",
        target: "_self",
      },
      {
        title: serviceDisplayNames.MobileElementDetection,
        href: `${legacyAppOrigin}/MobileElementDetection`,
        target: "_blank",
      },
    ],
  },

  viralTools: {
    title: "Viral Tools",
    requiresAuth: true,
    items: [
      {
        title: serviceDisplayNames.HASubtypeNumberingConversion,
        href: "/services/influenza-ha-subtype",
        target: "_self",
      },
      {
        title: serviceDisplayNames.ComprehensiveSARS2Analysis,
        href: "/services/sars-cov2-genome-analysis",
        target: "_self",
      },
      {
        title: serviceDisplayNames.SARS2Wastewater,
        href: "/services/sars-cov2-wastewater-analysis",
        target: "_self",
      },
      {
        title: serviceDisplayNames.SubspeciesClassification,
        href: "/services/subspecies-classification",
        target: "_self",
      },
      {
        title: serviceDisplayNames.ViralAssembly,
        href: "/services/viral-assembly",
        target: "_self",
      },
    ],
  },
  outbreakTracker: {
    title: "BV-BRC Outbreak Tracker",
    items: [
      {
        title: "Measles 2025",
        href: "https://www.bv-brc.org/outbreaks/Measles/#view_tab=overview",
        target: "_blank",
      },
      {
        title: "Influenza H5N1 2024",
        href: "https://www.bv-brc.org/outbreaks/H5N1/#view_tab=overview",
        target: "_blank",
      },
      {
        title: "Mpox 2024",
        href: "https://www.bv-brc.org/outbreaks/Mpox/#view_tab=overview",
        target: "_blank",
      },
      {
        title: "SARS-CoV-2",
        href: "https://www.bv-brc.org/outbreaks/SARSCoV2/#view_tab=overview",
        target: "_blank",
      },
    ],
  },
} as const;

interface WorkspaceNavItem {
  title: string;
  href: string | ((encodedUsername: string) => string);
  requiresAuth: boolean;
  /**
   * Fallback href for unauthenticated users; defaults to
   * `/sign-in?redirect=/workspace`. The username is unknown signed out, so an
   * item with its own page points at a username-less route
   * (`/workspace/shared`, `/workspace/home/<folder>`) that redirects to the
   * owner's path after sign-in; otherwise every item would land on Home.
   */
  signInRedirect?: string;
}

interface WorkspaceNavSection {
  title: string;
  items: WorkspaceNavItem[];
}

/** A `public` filter, a removable chip, rather than an `rql`, an "Advanced query" chip that only its own × removes. */
const myGenomesHref = "/genome?public=false";

const workspaceNavItems: Record<string, WorkspaceNavSection> = {
  workspaces: {
    title: "Workspaces",
    items: [
      {
        title: "Home",
        href: (u) => `/workspace/${u}/home`,
        requiresAuth: true,
      },
      {
        title: "My Workspaces",
        href: (u) => `/workspace/${u}`,
        requiresAuth: true,
        signInRedirect: `/sign-in?redirect=${encodeQueryComponent("/workspace/shared")}`,
      },
      {
        title: "Public Workspaces",
        href: "/workspace/public",
        requiresAuth: true,
        signInRedirect: "/sign-in?redirect=/workspace/public",
      },
      {
        title: "BV-BRC Workshop",
        href: workshopBrowserHref,
        requiresAuth: true,
        signInRedirect: "/sign-in?redirect=/workspace/workshop",
      },
    ],
  },
  data: {
    title: "Data",
    items: [
      {
        title: "My Jobs",
        href: "/jobs",
        requiresAuth: true,
        signInRedirect: "/sign-in?redirect=/jobs",
      },
      {
        title: "My Genomes",
        href: myGenomesHref,
        requiresAuth: true,
        signInRedirect: `/sign-in?redirect=${encodeQueryComponent(myGenomesHref)}`,
      },
      {
        title: "My Genome Groups",
        href: (u) => `/workspace/${u}/home/Genome%20Groups`,
        requiresAuth: true,
        signInRedirect: `/sign-in?redirect=${encodeQueryComponent("/workspace/home/Genome%20Groups")}`,
      },
      {
        title: "My Feature Groups",
        href: (u) => `/workspace/${u}/home/Feature%20Groups`,
        requiresAuth: true,
        signInRedirect: `/sign-in?redirect=${encodeQueryComponent("/workspace/home/Feature%20Groups")}`,
      },
    ],
  },
};

export interface NavItem {
  title: string;
  href: string;
  target: "_self" | "_blank";
}

export interface NavSection {
  title: string;
  requiresAuth?: boolean;
  items: NavItem[];
}

export type { WorkspaceNavItem, WorkspaceNavSection };
export {
  resourcesItems,
  featuredVirusItems,
  browseOrganismItems,
  dataTypeItems,
  serviceItems,
  workspaceNavItems,
};
