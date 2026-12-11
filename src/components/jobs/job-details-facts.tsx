"use client";

import { useId, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import {
  Boxes,
  CalendarClock,
  CircleCheck,
  CircleX,
  Copy,
  FolderOpen,
  Hourglass,
  Play,
  Timer,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  formatDuration,
  formatTime,
  getJobResultHref,
  runSeconds,
  secondsBetween,
  toEpochSeconds,
} from "@/lib/jobs/formatting";
import {
  nonEmpty,
  outputFolderOf,
  ownerOf,
  resourceRequest,
} from "@/lib/jobs/job-details";
import { serviceDisplayName } from "@/lib/services/service-names";
import { cn } from "@/lib/utils";
import type { JobListItem } from "@/types/workspace";
import { copyText } from "@/lib/clipboard";

/** A white card whose title sits in the navbar menus' blue heading bar, inset as the menus inset theirs. */
function FactCard({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-1 rounded-lg border bg-card p-1 text-card-foreground shadow-sm"
    >
      <h3
        id={headingId}
        className="rounded-md bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground"
      >
        {title}
      </h3>
      {children}
    </section>
  );
}

function Fact({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <dt className="flex items-center gap-2">
        {icon}
        {label}
      </dt>
      <dd className="min-w-0 text-right font-semibold wrap-anywhere">
        {children}
      </dd>
    </div>
  );
}

const iconClass = "size-4 shrink-0 text-muted-foreground";

/** One step of the timeline: a tinted icon on the rail, the step's name and, at the end of the line, its time. */
function TimelineStep({
  icon,
  label,
  time,
  last = false,
}: {
  icon: ReactNode;
  label: string;
  time: string;
  last?: boolean;
}) {
  return (
    <li className="relative flex items-center gap-3">
      {last ? null : (
        <span
          aria-hidden="true"
          className="absolute top-6 -bottom-1 left-3 w-px bg-border"
        />
      )}
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full border bg-card">
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-medium">{label}</span>
        <span className="font-medium tabular-nums">{time}</span>
      </div>
    </li>
  );
}

/** The gap between two steps: how long the job waited or ran, on the rail. */
function TimelineGap({
  icon,
  verb,
  seconds,
}: {
  icon: ReactNode;
  verb: string;
  seconds: number;
}) {
  return (
    <li className="relative flex items-center gap-3 py-1.5">
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-3 w-px bg-border"
      />
      <span className="flex w-6 shrink-0 justify-center" />
      <span className="flex items-center gap-1.5 text-xs">
        {icon}
        {verb}
        <span className="font-semibold tabular-nums">
          {formatDuration(seconds)}
        </span>
      </span>
    </li>
  );
}

function finishedIcon(status: JobListItem["status"]) {
  if (status === "failed") {
    return <CircleX className="size-3.5 text-destructive" aria-hidden="true" />;
  }
  return <CircleCheck className="size-3.5 text-success" aria-hidden="true" />;
}

function JobCard({ task }: { task: JobListItem }) {
  // The app id's display name, never `app_spec.label`, which is a description ("Perform homology searches").
  const serviceName = nonEmpty(serviceDisplayName(task.app, task.parameters));
  const owner = ownerOf(task);
  const description = nonEmpty(task.app_spec?.description);
  if (!serviceName && !owner && !description) return null;
  return (
    <FactCard title="Job">
      {serviceName || owner ? (
        <dl className="divide-y px-3">
          {serviceName ? (
            <Fact
              icon={<Boxes className={iconClass} aria-hidden="true" />}
              label="Service"
            >
              {serviceName}
            </Fact>
          ) : null}
          {owner ? (
            <Fact
              icon={<User className={iconClass} aria-hidden="true" />}
              label="Owner"
            >
              {owner}
            </Fact>
          ) : null}
        </dl>
      ) : null}
      {description ? <p className="px-3 pb-2">{description}</p> : null}
    </FactCard>
  );
}

function TimelineCard({ task }: { task: JobListItem }) {
  const submitted = toEpochSeconds(task.submit_time) !== undefined;
  const started = toEpochSeconds(task.start_time) !== undefined;
  const finished = toEpochSeconds(task.completed_time) !== undefined;
  if (!submitted && !started && !finished) return null;
  const waited = secondsBetween(task.submit_time, task.start_time);
  const ran = runSeconds(task);
  return (
    <FactCard title="Timeline">
      <ol className="px-3 py-2">
        {submitted ? (
          <TimelineStep
            icon={
              <CalendarClock
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
            }
            label="Submitted"
            time={formatTime(task.submit_time)}
            last={!started && !finished}
          />
        ) : null}
        {started ? (
          <>
            {waited === undefined ? null : (
              <TimelineGap
                icon={
                  <Hourglass
                    className="size-3 text-muted-foreground"
                    aria-hidden="true"
                  />
                }
                verb="Waited"
                seconds={waited}
              />
            )}
            <TimelineStep
              icon={
                <Play
                  className="size-3.5 text-primary dark:text-link"
                  aria-hidden="true"
                />
              }
              label="Started"
              time={formatTime(task.start_time)}
              last={!finished}
            />
          </>
        ) : null}
        {finished ? (
          <>
            {ran === undefined ? null : (
              <TimelineGap
                icon={
                  <Timer
                    className="size-3 text-muted-foreground"
                    aria-hidden="true"
                  />
                }
                verb="Ran"
                seconds={ran}
              />
            )}
            <TimelineStep
              icon={finishedIcon(task.status)}
              label={task.status === "failed" ? "Failed" : "Finished"}
              time={formatTime(task.completed_time)}
              last
            />
          </>
        ) : null}
      </ol>
    </FactCard>
  );
}

/**
 * What the job asked the scheduler for: CPU cores, Memory and Time limit tiles, then how long it ran against that
 * limit. The scheduler's other options are in the Parameters' Scheduler settings. No card without a request.
 */
function ResourcesCard({ task }: { task: JobListItem }) {
  const { tiles, limit } = resourceRequest(task);
  if (tiles.length === 0) return null;
  const ran = runSeconds(task);
  const share =
    limit !== undefined && ran !== undefined
      ? Math.min(1, ran / limit)
      : undefined;
  return (
    <FactCard title="Resources requested">
      <div className="@container flex flex-col gap-3 px-2 pt-1 pb-2">
        <dl className="grid grid-cols-2 gap-2 @3xs:grid-cols-3">
          {tiles.map((tile) => (
            <div
              key={tile.label}
              className="flex flex-col-reverse rounded-md border bg-muted/40 px-3 py-2"
            >
              <dt className="text-xs">{tile.label}</dt>
              <dd className="text-lg font-semibold whitespace-nowrap tabular-nums">
                {tile.value}
              </dd>
            </div>
          ))}
        </dl>
        {share !== undefined && ran !== undefined && limit !== undefined ? (
          <div className="flex flex-col gap-1.5 px-1">
            <p className="text-xs">
              Ran{" "}
              <span className="font-semibold tabular-nums">
                {formatDuration(ran)}
              </span>{" "}
              of its {formatDuration(limit)} limit
            </p>
            <div
              aria-hidden="true"
              className="h-1.5 overflow-hidden rounded-full bg-muted"
            >
              {/* `chart-1`, not `secondary`, which some dark themes draw in the track's own color. */}
              <div
                data-testid="run-time-bar"
                className="h-full w-(--used) min-w-1 rounded-full bg-chart-1"
                style={
                  {
                    "--used": `${String(Math.round(share * 1000) / 10)}%`,
                  } as CSSProperties
                }
              />
            </div>
          </div>
        ) : null}
      </div>
    </FactCard>
  );
}

/** A path that may wrap after any slash, so a long folder breaks between names rather than inside one. */
export function PathText({ path }: { path: string }) {
  const parts = path.split("/");
  return (
    <>
      {parts.map((part, index) => (
        // Segments repeat ("home/home") and never reorder; the position is the identity.
        <span key={String(index)}>
          {index > 0 ? "/" : null}
          {part}
          {index < parts.length - 1 ? <wbr /> : null}
        </span>
      ))}
    </>
  );
}

function OutputCard({ task }: { task: JobListItem }) {
  const outputFolder = outputFolderOf(task);
  const folderHref = getJobResultHref(task);
  if (!outputFolder) return null;
  return (
    <FactCard title="Output folder">
      <div className="flex flex-col gap-2.5 px-3 pt-1 pb-2">
        <p className="font-mono text-xs font-medium wrap-anywhere">
          <PathText path={outputFolder} />
        </p>
        <div className="flex flex-wrap gap-2">
          {folderHref ? (
            <Link
              href={folderHref}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              <FolderOpen data-icon="inline-start" aria-hidden="true" />
              Open folder
            </Link>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              copyText("Output folder", outputFolder);
            }}
          >
            <Copy data-icon="inline-start" aria-hidden="true" />
            Copy path
          </Button>
        </div>
      </div>
    </FactCard>
  );
}

/**
 * The Job details view's left pane: who ran the job, when it ran, what it asked for, and where its output went, each
 * a card that is left out when it would be empty, as is any fact without a value.
 */
export function JobDetailsFacts({ task }: { task: JobListItem }) {
  return (
    <div className="flex flex-col gap-3 p-3 text-sm">
      <JobCard task={task} />
      <TimelineCard task={task} />
      <ResourcesCard task={task} />
      <OutputCard task={task} />
    </div>
  );
}
