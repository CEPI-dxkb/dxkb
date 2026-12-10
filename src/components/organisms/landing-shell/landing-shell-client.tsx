"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  use,
  useOptimistic,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useViewNavCollapsed } from "@/hooks/use-view-nav-collapsed";
import { restoreHistoryScroll } from "@/lib/history-scroll-restoration";
import { deleteChildCollectionParams } from "@/lib/views/child-collection-state";
import {
  toSearchParamsRecord,
  unionCollectionManagedParamNames,
} from "@/lib/views/collection-state";
import { toQueryString } from "@/lib/url";
import {
  PageHeader,
  type PageHeaderProps,
} from "@/components/headers/page-header";
import { PageHelpButton } from "@/components/views/page-help-button";
import { resolveGuideUrl } from "@/lib/guides/guide-urls";
import { TabContentSearchParams } from "@/components/views/tab-content-search-params";

import { LandingNav } from "./landing-nav";
import { LandingMobileNav } from "./landing-mobile-nav";
import { organismTabCollectionOptions } from "./organism-tab-collection-options";
import {
  applyTabAvailabilityDelta,
  type TabAvailabilityMap,
} from "./tab-availability-delta";
import type {
  OrganismLandingNavItem,
  OrganismViewKey,
} from "@/components/organisms/types";

/**
 * The parts of a landing page's header. The shell renders the one `PageHeader`
 * from them, so it can add parts of its own (a view description, a help icon)
 * in one place.
 */
export type LandingHeaderProps = Pick<
  PageHeaderProps,
  "entityType" | "title" | "crumbs" | "meta"
>;

interface LandingShellClientProps {
  displayName: string;
  activeView: OrganismViewKey;
  defaultView: OrganismViewKey;
  navItems: readonly OrganismLandingNavItem[];
  /**
   * Availability deltas merged onto `navItems` once they resolve, for a rail
   * whose availability needs a slow lookup; only the rail suspends, showing
   * `navItems` meanwhile. Must not reject.
   */
  streamedAvailability?: Promise<TabAvailabilityMap<OrganismViewKey>>;
  /** The header's parts; defaults to an "Organisms" header titled `displayName`. */
  header?: LandingHeaderProps;
  /** "scroll": the region scrolls (doc-style); "fill": a bounded box the view fills (table views own their scroll). */
  layout?: "scroll" | "fill";
  /** The `tab` search param the server rendered for (null: none); keeps the active view on its URL while Back/Forward replaces it. */
  tabParam?: string | null;
  children: ReactNode;
}

function ResolvedNavItems({
  baseItems,
  availability,
  children,
}: {
  baseItems: readonly OrganismLandingNavItem[];
  availability: Promise<TabAvailabilityMap<OrganismViewKey>>;
  children: (items: readonly OrganismLandingNavItem[]) => ReactNode;
}) {
  return children(applyTabAvailabilityDelta(baseItems, use(availability)));
}

export function LandingShellClient({
  displayName,
  activeView: serverActiveView,
  defaultView,
  navItems,
  streamedAvailability,
  header,
  layout = "scroll",
  tabParam,
  children,
}: LandingShellClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [optimisticView, setOptimisticView] = useOptimistic(serverActiveView);
  const guideUrl = resolveGuideUrl(navItems, optimisticView);
  const { collapsed: navCollapsed, toggle: toggleNav } = useViewNavCollapsed();
  // The streamed items swap the mobile rail for a new one, so the shell holds
  // the sheet's open state and a sheet opened while they load stays open.
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  function handleViewChange(
    nextView: OrganismViewKey,
    shown: readonly OrganismLandingNavItem[],
  ) {
    const target = shown.find((item) => item.key === nextView);
    if (target?.enabled === false) return;

    const params = new URLSearchParams(searchParams.toString());
    params.delete("view");
    if (nextView !== serverActiveView) {
      const current = toSearchParamsRecord(params);
      for (const name of unionCollectionManagedParamNames(
        current,
        organismTabCollectionOptions,
      )) {
        params.delete(name);
      }
      deleteChildCollectionParams(params);
    }
    if (nextView === defaultView) {
      params.delete("tab");
    } else {
      params.set("tab", nextView);
    }
    const queryString = toQueryString(params);
    const destination = queryString ? `${pathname}?${queryString}` : pathname;
    startTransition(() => {
      setOptimisticView(nextView);
      router.push(destination);
    });
  }

  // Each rail suspends on its own; the fallback is the same rail over `navItems`.
  const rail = (
    render: (shown: readonly OrganismLandingNavItem[]) => ReactNode,
  ) =>
    streamedAvailability ? (
      <Suspense fallback={render(navItems)}>
        <ResolvedNavItems baseItems={navItems} availability={streamedAvailability}>
          {render}
        </ResolvedNavItems>
      </Suspense>
    ) : (
      render(navItems)
    );

  const content =
    tabParam === undefined ? (
      children
    ) : (
      <TabContentSearchParams tab={tabParam}>{children}</TabContentSearchParams>
    );

  return (
    <>
      <div className="lg:hidden">
        {rail((shown) => (
          <LandingMobileNav
            items={shown}
            activeView={optimisticView}
            onChange={(view) => {
              handleViewChange(view, shown);
            }}
            open={streamedAvailability ? mobileNavOpen : undefined}
            onOpenChange={streamedAvailability ? setMobileNavOpen : undefined}
          />
        ))}
      </div>
      <div className="mx-auto flex min-h-0 w-full max-w-none flex-1 flex-row gap-flow px-gutter">
        <div className="hidden lg:block">
          {rail((shown) => (
            <LandingNav
              items={shown}
              activeView={optimisticView}
              collapsed={navCollapsed}
              onChange={(view) => {
                handleViewChange(view, shown);
              }}
              onCollapseToggle={toggleNav}
            />
          ))}
        </div>
        <section
          aria-busy={isPending || undefined}
          data-pending={isPending ? "" : undefined}
          className="flex min-h-0 min-w-0 flex-1 flex-col data-pending:opacity-60 motion-safe:transition-opacity"
        >
          <PageHeader
            {...(header ?? { entityType: "Organisms", title: displayName })}
            help={
              guideUrl ? (
                <PageHelpButton guideUrl={guideUrl} compact />
              ) : undefined
            }
          />
          {layout === "fill" ? (
            // Bounded non-scrolling region. It sits inside the row's px-gutter, so a
            // fill tab keeps the page gutter on its right; py-flow gives the only
            // offsets from the header card and the window bottom (a tab root adds
            // none of its own).
            <div className="flex min-h-0 flex-1 overflow-hidden py-flow">
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                {content}
              </div>
            </div>
          ) : (
            // Doc-style scroll region. -mr-gutter cancels the row's px-gutter so the
            // scrollbar rides the viewport edge, and pr-gutter insets the content back
            // to the header card. -ml-1/pl-1 keep borders and shadows off the left clip
            // edge without indenting content. py-flow is the only offset from
            // the header card (a tab root adds none of its own).
            <div
              ref={restoreHistoryScroll}
              data-testid="landing-scroll-region"
              className="scrollbar-themed -mr-gutter -ml-1 min-h-0 flex-1 overflow-y-auto py-flow pr-gutter pl-1"
            >
              {content}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
