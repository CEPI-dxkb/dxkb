"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { LandingMobileNav } from "@/components/organisms/landing-shell/landing-mobile-nav";
import { LandingNav } from "@/components/organisms/landing-shell/landing-nav";
import { viewIcons, type ViewIconKey } from "@/components/views/view-icons";
import { useViewNavCollapsed } from "@/hooks/use-view-nav-collapsed";
import { replaceQuery } from "@/lib/url";
import type { JobListItem } from "@/types/workspace";
import { JobDetailsView } from "./job-details-view";
import { JobLogsView } from "./job-logs-view";
import { JobWorkspaceHeader } from "./job-workspace-header";

const logsKey = "logs";
const detailsKey = "details";

/** The app's own view of a finished job (BLAST's hits): the first view in the rail, and the one the page opens on. */
export interface JobWorkspaceResults {
  /** The view's `?tab=` value; the default view omits the param. Not `logs` or `details`, which are the shell's. */
  key: string;
  /** The rail's and the section's name for the view. */
  label: string;
  /** The rail's icon: a kind of `viewIcons`, never a lucide icon at the call site. */
  icon: ViewIconKey;
}

/** Up/Down (and Home/End) move focus between the rail's views; Enter or Space opens one. */
function moveRailFocus(event: KeyboardEvent<HTMLDivElement>) {
  const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
  if (!keys.includes(event.key)) return;
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(
      "nav button[data-slot]:not([aria-label])",
    ),
  );
  const index = items.findIndex((item) => item === document.activeElement);
  if (index === -1) return;
  event.preventDefault();
  const last = items.length - 1;
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? last
        : event.key === "ArrowDown"
          ? Math.min(last, index + 1)
          : Math.max(0, index - 1);
  items[next]?.focus();
}

/**
 * The page of a finished job: the job's header over a view rail (the app's results, Logs, Job details), drawn as a
 * taxon page's collection tabs are: `OrganismLandingShell`'s and `EntityViewShell`'s frame (rail, header card, fill
 * region flush to the right edge), copied rather than reused because those switch views with `router.push`. Here the
 * three views switch in place (`replaceQuery` writes `?tab=`), and every view stays mounted once shown, so the
 * results' selection, sort and filters survive a look at the logs. Logs mount on their first visit, so their outputs
 * load when someone looks.
 *
 * `children` is the results view, in the fill region the rail's other views also sit in; `facts` go to the header
 * after the job id, and `guideUrl` (the app's quick reference, chosen by the app's own view) to its guide icon.
 */
export function JobWorkspaceShell({
  task,
  results,
  facts,
  guideUrl,
  children,
}: {
  task: JobListItem;
  results: JobWorkspaceResults;
  facts?: readonly string[];
  guideUrl?: string;
  children: ReactNode;
}) {
  const searchParams = useSearchParams();
  const views = [
    {
      key: results.key,
      label: results.label,
      icon: viewIcons[results.icon],
    },
    { key: logsKey, label: "Logs", icon: viewIcons.logs },
    // Job details is the job's overview, so it takes the rail's `overview` icon.
    { key: detailsKey, label: "Job details", icon: viewIcons.overview },
  ];
  const [view, setView] = useState(
    () =>
      views.find((entry) => entry.key === searchParams.get("tab"))?.key ??
      results.key,
  );
  const [logsVisited, setLogsVisited] = useState(view === logsKey);
  const { collapsed, toggle } = useViewNavCollapsed();

  const selectView = (key: string) => {
    setView(key);
    if (key === logsKey) setLogsVisited(true);
    replaceQuery((params) => {
      if (key === results.key) params.delete("tab");
      else params.set("tab", key);
    });
  };

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col pt-4 max-md:flex-none">
      <div className="lg:hidden">
        <LandingMobileNav
          items={views}
          activeView={view}
          onChange={selectView}
        />
      </div>
      <div className="mx-auto flex min-h-0 w-full max-w-none flex-1 flex-row gap-3 px-2 max-md:flex-none sm:px-3 lg:px-4">
        <div className="hidden lg:block" onKeyDown={moveRailFocus}>
          <LandingNav
            items={views}
            activeView={view}
            ariaLabel="Job views"
            collapsed={collapsed}
            onChange={selectView}
            onCollapseToggle={toggle}
          />
        </div>
        <article className="flex min-h-0 min-w-0 flex-1 flex-col">
          <JobWorkspaceHeader task={task} facts={facts} guideUrl={guideUrl} />
          {/* The landing shell's fill region: no top gap under the header (a collection's toolbar sits right under
              it), and past the page gutter to the right edge, so the action rail and detail panel sit flush. Logs and
              Job details put the gutter back, as the shell's scroll region does. */}
          <section className="-mr-2 flex min-h-0 flex-1 flex-col overflow-hidden max-md:flex-none max-md:overflow-visible sm:-mr-3 lg:-mr-4">
            <section
              aria-label={results.label}
              hidden={view !== results.key}
              className="flex min-h-0 flex-1 flex-col max-md:h-svh max-md:flex-none"
            >
              {children}
            </section>
            <section
              aria-label="Logs"
              hidden={view !== logsKey}
              className="flex min-h-0 flex-1 flex-col pt-2.5 pr-2 pb-4 max-md:h-svh max-md:flex-none sm:pr-3 lg:pr-4"
            >
              {logsVisited ? <JobLogsView jobId={task.id} /> : null}
            </section>
            <section
              aria-label="Job details"
              hidden={view !== detailsKey}
              className="scrollbar-themed min-h-0 flex-1 overflow-y-auto pt-2.5 pr-2 pb-4 pl-1 sm:pr-3 lg:pr-4"
            >
              <JobDetailsView task={task} />
            </section>
          </section>
        </article>
      </div>
    </div>
  );
}
