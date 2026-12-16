"use client";

import { useRouter } from "next/navigation";
import {
  Suspense,
  use,
  useOptimistic,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useViewNavCollapsed } from "@/hooks/use-view-nav-collapsed";
import { PageHeader } from "@/components/headers/page-header";
import { LandingMobileNav } from "@/components/organisms/landing-shell/landing-mobile-nav";
import { LandingNav } from "@/components/organisms/landing-shell/landing-nav";
import {
  applyTabAvailabilityDelta,
  type TabAvailabilityMap,
} from "@/components/organisms/landing-shell/tab-availability-delta";
import { PageHelpButton } from "@/components/views/page-help-button";
import { resolveGuideUrl } from "@/lib/guides/guide-urls";
import { restoreHistoryScroll } from "@/lib/history-scroll-restoration";
import { toQueryString } from "@/lib/url";
import { deleteChildCollectionParams } from "@/lib/views/child-collection-state";
import { TabContentSearchParams } from "@/components/views/tab-content-search-params";
import { DownloadNameScopeProvider } from "@/components/views/download-name-scope";

export interface EntityViewTab<Key extends string = string> {
  key: Key;
  label: string;
  icon?: ReactNode;
  enabled?: boolean;
  disabledReason?: string;
  /** The BV-BRC quick reference the header's help icon opens while this tab is active; else the shell's `guideUrl`. */
  guideUrl?: string;
}

export interface EntityViewShellProps<Key extends string = string> {
  viewLabel: string;
  /** The page's one h1: the record name, or the collection name. */
  title: string;
  /** The ancestor trail under the title (a `PageHeaderCrumbs`), never the h1. */
  breadcrumbs?: ReactNode;
  /** Inline after the title: a streamed count, a status badge. */
  meta?: ReactNode;
  headerContent?: ReactNode;
  metadataSummary?: ReactNode;
  metadataActions?: ReactNode;
  tabs: readonly EntityViewTab<Key>[];
  /**
   * Availability deltas merged onto `tabs` once they resolve, for a rail whose
   * availability needs a slow lookup. Only the tab rail suspends on them (showing
   * `tabs` meanwhile), so the header and content never wait; the promise must not reject.
   */
  streamedAvailability?: Promise<TabAvailabilityMap<Key>>;
  activeTab: Key;
  defaultTab: Key;
  layout?: "scroll" | "fill";
  /**
   * Set when `activeTab` is the server page's canonical `tab` param; keeps the
   * tab's content on its own URL while Back or Forward replaces it.
   */
  serverTab?: boolean;
  /** Page-level guide for a tab that names none. Omit for a page with no guide: the icon is hidden. */
  guideUrl?: string;
  /** What the tabs' table downloads are named after (`genome-511145.12`); omit on a page with no record to scope them to. */
  downloadSubject?: string;
  children: ReactNode;
}

function toNavItems<Key extends string>(tabs: readonly EntityViewTab<Key>[]) {
  return tabs.map((tab) => ({ ...tab, icon: tab.icon ?? null }));
}

function ResolvedTabs<Key extends string>({
  baseTabs,
  availability,
  children,
}: {
  baseTabs: readonly EntityViewTab<Key>[];
  availability: Promise<TabAvailabilityMap<Key>>;
  children: (tabs: readonly EntityViewTab<Key>[]) => ReactNode;
}) {
  return children(applyTabAvailabilityDelta(baseTabs, use(availability)));
}

export function EntityViewShell<Key extends string>({
  viewLabel,
  title,
  breadcrumbs,
  meta,
  headerContent,
  metadataSummary,
  metadataActions,
  tabs,
  streamedAvailability,
  activeTab,
  defaultTab,
  layout = "scroll",
  serverTab = false,
  guideUrl: pageGuideUrl,
  downloadSubject,
  children,
}: EntityViewShellProps<Key>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [optimisticTab, setOptimisticTab] = useOptimistic(activeTab);
  // The static `tabs` carry the guide URLs; `streamedAvailability` only changes availability.
  const guideUrl = resolveGuideUrl(tabs, optimisticTab, pageGuideUrl);
  const { collapsed: navCollapsed, toggle: toggleNav } = useViewNavCollapsed();
  // The streamed availability swaps the mobile rail for a new one, so the shell holds
  // the sheet's open state and a sheet opened while they load stays open.
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const navigate = (key: Key, shown: readonly EntityViewTab<Key>[]) => {
    const tab = shown.find((item) => item.key === key);
    if (tab?.enabled === false) return;
    const url = new URL(window.location.href);
    const params = new URLSearchParams(url.search);
    if (key !== activeTab) deleteChildCollectionParams(params);
    if (key === defaultTab) params.delete("tab");
    else params.set("tab", key);
    const query = toQueryString(params);
    const destination = `${url.pathname}${query ? `?${query}` : ""}${url.hash}`;
    startTransition(() => {
      setOptimisticTab(key);
      router.push(destination);
    });
  };

  // Each rail suspends on its own; the fallback is the same rail over `tabs`.
  const rail = (render: (shown: readonly EntityViewTab<Key>[]) => ReactNode) =>
    streamedAvailability ? (
      <Suspense fallback={render(tabs)}>
        <ResolvedTabs baseTabs={tabs} availability={streamedAvailability}>
          {render}
        </ResolvedTabs>
      </Suspense>
    ) : (
      render(tabs)
    );

  const scopedChildren = (
    <DownloadNameScopeProvider subject={downloadSubject}>
      {children}
    </DownloadNameScopeProvider>
  );
  const content = serverTab ? (
    <TabContentSearchParams tab={activeTab === defaultTab ? null : activeTab}>
      {scopedChildren}
    </TabContentSearchParams>
  ) : (
    scopedChildren
  );

  return (
    <>
      <div className="lg:hidden">
        {rail((shown) => (
          <LandingMobileNav
            items={toNavItems(shown)}
            activeView={optimisticTab}
            onChange={(key) => {
              navigate(key, shown);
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
              items={toNavItems(shown)}
              activeView={optimisticTab}
              ariaLabel="Entity views"
              collapsed={navCollapsed}
              onChange={(key) => {
                navigate(key, shown);
              }}
              onCollapseToggle={toggleNav}
            />
          ))}
        </div>
        <article
          aria-busy={isPending || undefined}
          data-pending={isPending ? "" : undefined}
          className="flex min-h-0 min-w-0 flex-1 flex-col data-pending:opacity-60 motion-safe:transition-opacity"
        >
          <PageHeader
            entityType={viewLabel}
            title={title}
            crumbs={breadcrumbs}
            meta={meta}
            details={headerContent}
            actions={metadataActions}
            help={
              guideUrl ? (
                <PageHelpButton guideUrl={guideUrl} compact />
              ) : undefined
            }
          />
          {metadataSummary}
          {layout === "fill" ? (
            <section
              data-testid="entity-view-fill-region"
              className="flex min-h-0 flex-1 overflow-hidden py-flow"
            >
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                {content}
              </div>
            </section>
          ) : (
            <section
              ref={restoreHistoryScroll}
              data-testid="entity-view-scroll-region"
              aria-label={`${viewLabel} content`}
              tabIndex={0}
              className="scrollbar-themed -mr-gutter -ml-1 min-h-0 flex-1 overflow-y-auto py-flow pr-gutter pl-1"
            >
              {content}
            </section>
          )}
        </article>
      </div>
    </>
  );
}
