"use client";

import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CodeMirrorText } from "@/components/workspace/file-viewer/viewers/codemirror-text";
import {
  humanizeKey,
  isRecord,
  isScalar,
  isStructured,
  otherTaskFields,
  readableParameters,
  timeFieldText,
  workspaceHref,
  type ParameterEntry,
  type ScalarValue,
  type SchedulerRow,
} from "@/lib/jobs/job-details";
import { cn, downloadBlob } from "@/lib/utils";
import type { JobListItem } from "@/types/workspace";
import { copyText } from "@/lib/clipboard";
import { PathText } from "./job-details-facts";

type ParametersMode = "readable" | "json";

/** How deep the Readable list draws nested lists and objects; deeper ones show as one line of JSON. */
const maxDepth = 4;

function ScalarText({ value }: { value: ScalarValue }) {
  if (typeof value !== "string") return <>{String(value)}</>;
  if (value === "") {
    return <span className="text-muted-foreground italic">empty</span>;
  }
  const href = workspaceHref(value);
  if (!href) return <>{value}</>;
  return (
    <Link
      href={href}
      className="text-link underline-offset-2 hover:underline dark:hover:text-foreground"
    >
      <PathText path={value} />
    </Link>
  );
}

function isEmptyStructure(value: unknown): boolean {
  if (Array.isArray(value)) return value.length === 0;
  return isRecord(value) && Object.keys(value).length === 0;
}

/**
 * A nested entry: a scalar sits beside its key, a list or object hangs under it, indented behind a guide line that
 * starts at the key it belongs to.
 */
function NestedEntry({
  label,
  value,
  depth,
}: {
  label: ReactNode;
  value: unknown;
  depth: number;
}) {
  if (isStructured(value) && !isEmptyStructure(value) && depth < maxDepth) {
    return (
      <div className="flex flex-col gap-1">
        <div className="font-sans text-sm text-foreground/80">{label}</div>
        <div
          data-testid="nested-guide"
          className="ml-1 border-l-2 border-border pl-3"
        >
          <ParameterValue value={value} depth={depth + 1} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-x-4 sm:flex-row sm:items-baseline">
      <div className="shrink-0 font-sans text-sm text-foreground/80 sm:w-36">
        {label}
      </div>
      <div className="min-w-0">
        <ParameterValue value={value} depth={depth + 1} />
      </div>
    </div>
  );
}

/** A value of any shape: a scalar as text, a list one numbered item per line, an object as key/value lines. */
function ParameterValue({
  value,
  depth,
}: {
  value: unknown;
  depth: number;
}): ReactNode {
  if (isScalar(value)) return <ScalarText value={value} />;
  if (value === null || value === undefined) {
    return <span className="text-muted-foreground italic">not set</span>;
  }
  if (depth >= maxDepth) return <span>{JSON.stringify(value)}</span>;
  if (Array.isArray(value)) {
    const items: unknown[] = value;
    if (items.length === 0) {
      return <span className="text-muted-foreground italic">empty list</span>;
    }
    return (
      <ol className="grid gap-1.5">
        {items.map((item, index) => (
          // Items have no identity of their own; the read-only list never reorders.
          <li key={String(index)}>
            {isStructured(item) ? (
              <NestedEntry
                label={`Item ${String(index + 1)}`}
                value={item}
                depth={depth}
              />
            ) : (
              <div className="flex gap-2">
                <span className="text-muted-foreground tabular-nums select-none">
                  {index + 1}.
                </span>
                <div className="min-w-0">
                  <ParameterValue value={item} depth={depth + 1} />
                </div>
              </div>
            )}
          </li>
        ))}
      </ol>
    );
  }
  if (isRecord(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) {
      return <span className="text-muted-foreground italic">empty</span>;
    }
    return (
      <div className="grid gap-1.5">
        {entries.map(([key, nested]) => (
          <NestedEntry
            key={key}
            label={<span title={key}>{humanizeKey(key)}</span>}
            value={nested}
            depth={depth}
          />
        ))}
      </div>
    );
  }
  return <span>{JSON.stringify(value)}</span>;
}

/** A row's label and value, in the rhythm the Settings, groups, Scheduler settings and Other fields rows share. */
const rowClass =
  "flex flex-col gap-1 border-b px-4 py-2 last:border-b-0 sm:flex-row sm:gap-4";
const termClass = "shrink-0 text-sm text-foreground/80 sm:w-56 xl:w-64";
const valueClass =
  "min-w-0 flex-1 font-mono text-xs/5 wrap-break-word whitespace-pre-wrap";

/**
 * One value of the Readable list. With `formatDates`, a `*_time` field that holds a date reads as the page writes
 * dates, its own text on hover.
 */
function FieldValue({
  name,
  value,
  formatDates,
}: {
  name: string;
  value: unknown;
  formatDates: boolean;
}) {
  const time = formatDates ? timeFieldText(name, value) : undefined;
  if (time !== undefined) return <span title={String(value)}>{time}</span>;
  return <ParameterValue value={value} depth={0} />;
}

function ParameterRows({
  entries,
  formatDates = false,
}: {
  entries: readonly ParameterEntry[];
  formatDates?: boolean;
}) {
  return (
    <dl>
      {entries.map(([key, value]) => (
        <div
          key={key}
          className={cn(rowClass, "transition-colors hover:bg-muted/40")}
        >
          <dt className={termClass}>
            <span title={key}>{humanizeKey(key)}</span>
          </dt>
          <dd className={valueClass}>
            <FieldValue name={key} value={value} formatDates={formatDates} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ParameterGroup({
  title,
  entries,
}: {
  title: string;
  entries: readonly ParameterEntry[];
}) {
  if (entries.length === 0) return null;
  return (
    <section>
      <h3 className="sticky top-0 z-10 border-y bg-muted px-4 py-1.5 text-xs font-semibold text-foreground">
        {title}
      </h3>
      <ParameterRows entries={entries} />
    </section>
  );
}

/**
 * A section the list ends with, behind a disclosure: collapsed by default, and set apart by its own tinted strip so it
 * does not read as one of the service's settings. Each keeps its own open state.
 */
function Disclosure({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  return (
    <section className="border-t">
      {/* Opaque under the tinted button, so the strip stays solid while it sticks over the rows. */}
      <h3 className="sticky top-0 z-10 bg-card">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            setOpen((value) => !value);
          }}
          className="flex w-full items-center gap-2 bg-primary/8 px-4 py-2 text-left text-xs font-semibold text-foreground transition-colors hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset dark:bg-primary/20 dark:hover:bg-primary/30"
        >
          <ChevronRight
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 transition-transform motion-reduce:transition-none",
              open && "rotate-90",
            )}
          />
          {/* The space keeps the count a word apart in the button's name; the flex gap spaces it on screen. */}
          {title}{" "}
          <span className="font-normal tabular-nums">({count})</span>
          <span aria-hidden="true" className="ml-auto font-normal">
            {open ? "Hide" : "Show"}
          </span>
        </button>
      </h3>
      <div id={panelId} hidden={!open} className="border-t">
        {children}
      </div>
    </section>
  );
}

/**
 * The `_preflight` parameter, the scheduler's request, behind a disclosure: collapsed by default because the
 * Resources requested card already shows its CPUs, memory and time limit.
 */
function SchedulerSettings({ rows }: { rows: readonly SchedulerRow[] }) {
  return (
    <Disclosure title="Scheduler settings" count={rows.length}>
      <dl>
        {rows.map((row) => (
          <div key={row.key} className={rowClass}>
            <dt className={termClass}>{row.label}</dt>
            <dd className={valueClass}>{row.value}</dd>
          </div>
        ))}
      </dl>
    </Disclosure>
  );
}

/**
 * The task's own fields that nothing else on the page shows (`otherTaskFields`), behind a disclosure after the
 * Scheduler settings, in the Readable list's rows.
 */
function OtherFields({ entries }: { entries: readonly ParameterEntry[] }) {
  return (
    <Disclosure title="Other fields" count={entries.length}>
      <ParameterRows entries={entries} formatDates />
    </Disclosure>
  );
}

/**
 * The submitted parameters as a readable list: single values first, then lists and objects, then the scheduler's
 * `_preflight` as Scheduler settings, then the task's other fields. The JSON tab keeps the parameters as they were
 * sent.
 */
function ReadableParameters({ task }: { task: JobListItem }) {
  const { settings, groups, scheduler } = readableParameters(task.parameters);
  const other = otherTaskFields(task);
  const hasParameters =
    settings.length > 0 || groups.length > 0 || scheduler !== undefined;
  if (!hasParameters && other.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
        This job was submitted without parameters.
      </div>
    );
  }
  return (
    <div className="scrollbar-themed min-h-0 flex-1 overflow-y-auto max-lg:max-h-svh">
      {hasParameters ? null : (
        <p className="px-4 py-3 text-sm text-muted-foreground">
          This job was submitted without parameters.
        </p>
      )}
      <ParameterGroup title="Settings" entries={settings} />
      <ParameterGroup title="Lists and groups" entries={groups} />
      {scheduler ? <SchedulerSettings rows={scheduler} /> : null}
      {other.length > 0 ? <OtherFields entries={other} /> : null}
    </div>
  );
}

/**
 * The Job details view's right pane: the submitted parameters under the Logs card's toolbar ("Parameters", Readable |
 * JSON, Wrap lines on JSON, Copy and Download of the JSON).
 */
export function JobDetailsParameters({ task }: { task: JobListItem }) {
  const wrapId = useId();
  const [mode, setMode] = useState<ParametersMode>("readable");
  const [wrap, setWrap] = useState(true);
  const json = JSON.stringify(task.parameters, null, 2);
  const hasParameters = Object.keys(task.parameters).length > 0;

  return (
    <Tabs
      value={mode}
      onValueChange={(value: ParametersMode) => {
        setMode(value);
      }}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      {/* One child, so <Tabs>' own gap never opens between the toolbar and the list. */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b px-3 py-2">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold">Parameters</h2>
            <TabsList aria-label="Parameters view">
              <TabsTrigger value="readable">Readable</TabsTrigger>
              <TabsTrigger value="json">JSON</TabsTrigger>
            </TabsList>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
            {mode === "json" ? (
              <div className="flex items-center gap-2">
                <Switch
                  id={wrapId}
                  size="sm"
                  checked={wrap}
                  onCheckedChange={setWrap}
                />
                <Label htmlFor={wrapId} variant="caption">
                  Wrap lines
                </Label>
              </div>
            ) : null}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!hasParameters}
                onClick={() => {
                  copyText("Parameters", json);
                }}
              >
                <Copy data-icon="inline-start" aria-hidden="true" />
                Copy
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!hasParameters}
                onClick={() => {
                  downloadBlob(
                    new Blob([json], { type: "application/json" }),
                    `job-${task.id}-parameters.json`,
                  );
                }}
              >
                <Download data-icon="inline-start" aria-hidden="true" />
                Download
              </Button>
            </div>
          </div>
        </div>
        <TabsContent value="readable" className="flex min-h-0 flex-1 flex-col">
          <ReadableParameters task={task} />
        </TabsContent>
        <TabsContent
          value="json"
          className="flex min-h-0 flex-1 flex-col max-lg:h-96"
        >
          <CodeMirrorText
            text={json}
            label="Parameters"
            name="Parameters JSON"
            wrap={wrap}
            className="min-h-0 flex-1"
          />
        </TabsContent>
      </div>
    </Tabs>
  );
}
