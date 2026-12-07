import {
  LandingShellClient,
  type LandingHeaderProps,
} from "./landing-shell-client";

import { DownloadNameScopeProvider } from "@/components/views/download-name-scope";

export type { LandingHeaderProps };
import type {
  OrganismLandingConfig,
  OrganismLandingNavItem,
  OrganismLandingView,
  OrganismViewKey,
} from "@/components/organisms/types";

interface OrganismLandingShellProps {
  config: OrganismLandingConfig;
  views: readonly OrganismLandingView[];
  activeViewKey?: string;
  /** The raw `tab` search param the page was rendered for (null: none); apart from `activeViewKey` because a legacy `?view=` link opens a view without a `tab`. */
  tabParam: string | null;
  /** The header's parts (e.g. `taxonHeaderProps(...)`); defaults to an "Organisms" header. */
  header?: LandingHeaderProps;
  /**
   * Views that replace `views` in the rail once they resolve (a data check
   * that disables empty tabs). The active view is still chosen from `views`.
   * Must not reject.
   */
  streamedViews?: Promise<readonly OrganismLandingView[]>;
}

function toNavItems(
  views: readonly OrganismLandingView[],
): OrganismLandingNavItem[] {
  return views.map(
    ({ key, label, icon, enabled, disabledReason, guideUrl }) => ({
      key,
      label,
      icon,
      enabled,
      disabledReason,
      guideUrl,
    }),
  );
}

/**
 * What the page's table downloads are named after: the page's own name ("Bacteria",
 * a taxon's name, "All Organisms"). Never the bare `taxonId` on All Organisms, which
 * holds only the first of its roots; a taxon page names its taxon "Taxon <id>" when
 * it has no record, so the id is only a fallback for a blank name.
 */
function organismSubject(config: OrganismLandingConfig): string {
  return config.displayName.trim() || `taxon-${String(config.taxonId)}`;
}

function isOrganismViewKey(
  value: string | undefined,
  views: readonly OrganismLandingView[],
): value is OrganismViewKey {
  return views.some((view) => view.key === value && view.enabled !== false);
}

export function OrganismLandingShell({
  config,
  views,
  activeViewKey,
  tabParam,
  header,
  streamedViews,
}: OrganismLandingShellProps) {
  const defaultView = config.defaultView ?? "overview";
  const requestedKey = isOrganismViewKey(activeViewKey, views) ? activeViewKey : defaultView;
  // requestedKey may point at a disabled defaultView; .at(0) types the result as
  // T | undefined for the null guard below.
  const activeView =
    views.find((view) => view.key === requestedKey && view.enabled !== false) ??
    views.find((view) => view.enabled !== false) ??
    views.at(0);
  const navItems = toNavItems(views);
  if (!activeView) return null;
  const ActiveViewComponent = activeView.Component;

  return (
    <LandingShellClient
      displayName={config.displayName}
      activeView={activeView.key}
      defaultView={defaultView}
      navItems={navItems}
      streamedNavItems={streamedViews?.then(toNavItems)}
      header={header}
      layout={activeView.layout ?? "scroll"}
      tabParam={tabParam}
    >
      <DownloadNameScopeProvider subject={organismSubject(config)}>
        <ActiveViewComponent />
      </DownloadNameScopeProvider>
    </LandingShellClient>
  );
}
