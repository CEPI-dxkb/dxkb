import { ErrorPanel } from "@/components/errors/error-panel";
import { RefreshRetryButton } from "@/components/errors/retry-button";
import { OrganismLandingShell } from "@/components/organisms/landing-shell/landing-shell";
import { taxonHeaderProps } from "@/components/organisms/taxon-header";
import type { OrganismLandingView } from "@/components/organisms/types";
import { viewIcons } from "@/components/views/view-icons";

import { buildTaxonomyConfig } from "./_config";

interface TaxonUnavailableProps {
  taxonId: number;
  tab: string | undefined;
  message: string;
}

function makeUnavailableView(title: string, message: string) {
  return function TaxonUnavailableView() {
    return (
      <ErrorPanel
        headingLevel="h2"
        title={title}
        message={message}
        retry={<RefreshRetryButton />}
        backHref="/taxonomy"
        backLabel="Browse taxa"
      />
    );
  };
}

export function TaxonUnavailable({ taxonId, tab, message }: TaxonUnavailableProps) {
  const config = buildTaxonomyConfig(taxonId, null);
  const views: OrganismLandingView[] = [
    {
      key: "overview",
      label: "Overview",
      icon: viewIcons.overview,
      Component: makeUnavailableView(
        `${config.displayName} could not be loaded`,
        message,
      ),
    },
  ];

  return (
    <OrganismLandingShell
      config={config}
      views={views}
      activeViewKey="overview"
      tabParam={tab ?? null}
      header={taxonHeaderProps(null, config.displayName)}
    />
  );
}
