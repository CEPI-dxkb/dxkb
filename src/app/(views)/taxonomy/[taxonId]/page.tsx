import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";

import { upstreamOutageMessage } from "@/components/errors/record-load-failure";
import { TaxonBreadcrumb } from "@/components/organisms/taxon-breadcrumb";
import { TaxonGenomeCount } from "@/components/organisms/taxon-genome-count";
import { upstreamServices } from "@/lib/api/upstream-failure";
import { OrganismLandingShell } from "@/components/organisms/landing-shell/landing-shell";
import { buildTaxonViews } from "@/components/organisms/taxon-views";
import type {
  OrganismLandingConfig,
  OrganismLandingView,
} from "@/components/organisms/types";
import { TaxonomyNotFoundError, getSharedOrganismTaxonomy } from "@/lib/services/organisms/taxonomy";
import type { OrganismTaxonomy } from "@/lib/services/organisms/types";

import { firstSearchParam } from "@/lib/views/search-params";

import { getSharedPhyloManifest } from "@/lib/taxon-view/phylo-manifest";
import type { PhyloManifest } from "@/lib/taxon-view/tab-context";
import { getSharedTabAvailability } from "@/lib/taxon-view/tab-availability";
import { applyTabAvailability } from "@/lib/taxon-view/tab-policy";

import { buildTaxonomyConfig } from "./_config";
import { TaxonUnavailable } from "./taxon-unavailable";

export const dynamic = "force-dynamic";

const taxonomyUnavailableFallback =
  "The taxonomy service did not respond. This is usually temporary; please try again.";

interface TaxonomyPageProps {
  params: Promise<{ taxonId: string }>;
  searchParams?: Promise<{
    tab?: string | string[];
  }>;
}

// The shared cache does not hold an uncached failure and is bypassed in E2E,
// so `cache()` still gives generateMetadata and the page one promise per request.
const getOrganismTaxonomy = cache(getSharedOrganismTaxonomy);
const getPhyloManifest = cache(getSharedPhyloManifest);

function routeTaxonId(rawTaxonId: string): number | null {
  const taxonId = Number(rawTaxonId);
  return Number.isInteger(taxonId) && taxonId > 0 ? taxonId : null;
}

function taxonomyViews(
  taxonId: number,
  taxon: OrganismTaxonomy,
  phyloManifest: PhyloManifest | null,
): { config: OrganismLandingConfig; navItems: OrganismLandingView[] } {
  const config = buildTaxonomyConfig(taxonId, taxon);
  const navItems = buildTaxonViews({
    config,
    scope: { kind: "lineage", taxon },
    taxon,
    phyloManifest,
    surface: "taxonomy",
  });
  return { config, navItems };
}

/**
 * Never throws. The title names the taxon, not the open tab ("Coronaviridae |
 * Taxonomy | DXKB", DXKBCORE-408); when the taxon cannot be loaded it falls
 * back to the ID, as the record pages do.
 */
export async function generateMetadata({
  params,
}: TaxonomyPageProps): Promise<Metadata> {
  const taxonId = routeTaxonId((await params).taxonId);
  if (taxonId === null) return {};
  try {
    const taxon = await getOrganismTaxonomy(taxonId);
    return { title: `${taxon.taxonName} | Taxonomy` };
  } catch {
    return { title: `${String(taxonId)} | Taxonomy` };
  }
}

export default async function TaxonomyPage({ params, searchParams }: TaxonomyPageProps) {
  const { taxonId: rawTaxonId } = await params;
  const taxonId = routeTaxonId(rawTaxonId);
  if (taxonId === null) {
    notFound();
  }

  // No legacy `view` param: the raw `tab` both picks the view and matches the
  // shell's tab content.
  const tab = firstSearchParam(await searchParams, "tab");

  // Started before the try so notFound/unavailable control flow is unchanged;
  // the manifest read never rejects, so a broken manifest only disables the
  // Phylogeny tab.
  const phyloManifestPromise = getPhyloManifest();

  let taxon: OrganismTaxonomy;
  try {
    taxon = await getOrganismTaxonomy(taxonId);
  } catch (err) {
    if (err instanceof TaxonomyNotFoundError) {
      notFound();
    }
    // Only an outage is rendered; anything else is thrown to the boundary
    // because its message can name server configuration.
    const unavailable = upstreamOutageMessage(err, upstreamServices.dataApi, {
      fallback: taxonomyUnavailableFallback,
    });
    if (unavailable === null) throw err;
    return <TaxonUnavailable taxonId={taxonId} tab={tab} message={unavailable} />;
  }
  const phyloManifest = await phyloManifestPromise;

  const { config, navItems } = taxonomyViews(taxonId, taxon, phyloManifest);
  // Never rejects. Streamed so the counts never hold the page: the rail first
  // shows the policy gates alone, then the data check disables empty tabs.
  const streamedViews = getSharedTabAvailability(taxonId).then((availability) =>
    applyTabAvailability(navItems, availability),
  );

  return (
    <OrganismLandingShell
      config={config}
      views={navItems}
      activeViewKey={tab}
      tabParam={tab ?? null}
      streamedViews={streamedViews}
      headerContent={
        <TaxonBreadcrumb
          taxon={taxon}
          displayName={config.displayName}
          genomeCount={
            <Suspense fallback={null}>
              <TaxonGenomeCount taxonId={taxon.taxonId} />
            </Suspense>
          }
        />
      }
    />
  );
}
