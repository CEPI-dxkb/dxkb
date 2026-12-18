import type { OrganismLandingConfig } from "@/components/organisms/types";
import { taxonIdsGenomesClause } from "@/components/organisms/taxon-views/scope";

/** The roots All Organisms spans: cellular organisms and Viruses. */
export const allOrganismRootIds = [131567, 10239] as const;

/**
 * Both roots' genomes, less Deprecated: what the Genomes tab the charts link to
 * lists. It scopes Host Group, Isolation Country and the taxonomic (genus and
 * species) donut, which the All config has no sentinel for, so
 * `MetadataDistributions` adds it after the configured fields.
 */
export const allOrganismGenomeQuery = {
  fieldRql: taxonIdsGenomesClause(allOrganismRootIds),
};

export const allOrganismsLandingConfig: OrganismLandingConfig = {
  displayName: "All Organisms",
  taxonId: allOrganismRootIds[0],
  accent: "all",
  defaultView: "overview",
  metadataFields: ["host_group", "isolation_country"],
};
