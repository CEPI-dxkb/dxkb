import { PageHeaderCrumbs } from "@/components/headers/page-header";
import type { LandingHeaderProps } from "@/components/organisms/landing-shell/landing-shell";
import type { OrganismTaxonomy } from "@/lib/services/organisms/types";
import { taxonViewHeader } from "@/lib/taxonomy-view";
import { taxonomyHref } from "@/lib/views/hrefs";

/**
 * BV-BRC's Taxon View header parts: the taxon as the title, its ranked
 * ancestors as the trail. The landing shell renders them as its one
 * `PageHeader`. An unknown taxon (null) shows `displayName` with no trail.
 */
export function taxonHeaderProps(
  taxon: OrganismTaxonomy | null,
  displayName: string,
): LandingHeaderProps {
  if (!taxon) {
    return { entityType: "Taxon View", title: displayName };
  }

  const { ancestors } = taxonViewHeader(taxon);

  return {
    entityType: "Taxon View",
    title: taxon.taxonName,
    crumbs: (
      <PageHeaderCrumbs
        items={ancestors.map(({ taxonId, name }) => ({
          label: name,
          href: taxonomyHref(taxonId),
        }))}
      />
    ),
  };
}
