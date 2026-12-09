"use client";

import { useId } from "react";
import Link from "next/link";

import type { MsaSelectionInfo } from "@/components/msa/msa-controls";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { parseLeafId } from "@/lib/msa/leaf-id";
import { formatInteger } from "@/lib/number-format";
import { genomeHref, genomesHrefFromIds } from "@/lib/views/hrefs";

/** Ids past this many are counted, not drawn, so selecting a whole alignment cannot put thousands of rows in the DOM. */
const maxListedIds = 200;

const linkClassName =
  "text-link underline-offset-4 hover:underline dark:hover:text-foreground";

function countLabel(count: number, one: string, many: string): string {
  return `${formatInteger(count)} ${count === 1 ? one : many}`;
}

/** The genomes the ids belong to, each once, in the order they first appear. */
function genomeIdsOf(names: readonly string[]): string[] {
  const genomeIds = new Set<string>();
  for (const name of names) {
    const identity = parseLeafId(name);
    if (identity.kind !== "unknown") genomeIds.add(identity.genomeId);
  }
  return [...genomeIds];
}

/** One selected id: a link to its genome when the id names a feature or a genome, plain text otherwise. */
function SelectedId({ name }: { name: string }) {
  const identity = parseLeafId(name);
  return (
    <li className="wrap-break-word">
      {identity.kind === "unknown" ? (
        name
      ) : (
        <Link href={genomeHref(identity.genomeId)} className={linkClassName}>
          {name}
        </Link>
      )}
    </li>
  );
}

interface MsaSelectionPanelProps {
  selection: MsaSelectionInfo;
  /** The rows the viewer draws; the selection holds none of its own when it covers them all. */
  rowNames: readonly string[];
  onClear: () => void;
}

/** What Shift + drag on the alignment selected: its size, the ids (each linked to its genome), and a way to open those genomes. */
export function MsaSelectionPanel({
  selection,
  rowNames,
  onClear,
}: MsaSelectionPanelProps) {
  const reasonId = useId();
  const { start, end, rows } = selection;

  const selected = rows ?? rowNames;
  const heading =
    rows === undefined
      ? `All ${countLabel(rowNames.length, "sequence", "sequences")}`
      : countLabel(rows.length, "sequence", "sequences");
  const genomeIds = genomeIdsOf(selected);
  const genomesLabel = `Open ${countLabel(genomeIds.length, "genome", "genomes")}`;
  // `null` for no genomes, and past the Data API's `in(...)` ceiling, so the
  // link never targets a list the backend would reject.
  const genomesHref = genomesHrefFromIds(genomeIds);
  const tooManyGenomes = genomeIds.length > 0 && genomesHref === null;
  const listed = rows?.slice(0, maxListedIds) ?? [];
  const unlisted = (rows?.length ?? 0) - listed.length;

  return (
    <div className="h-full overflow-auto p-5">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        Selected sequences
      </p>
      <h2 className="mt-1 text-lg font-semibold wrap-break-word">{heading}</h2>
      <dl className="mt-5 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Columns</dt>
        <dd>{`${formatInteger(start)}–${formatInteger(end)}`}</dd>
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {genomesHref !== null ? (
          <Link
            href={genomesHref}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {genomesLabel}
          </Link>
        ) : null}
        {tooManyGenomes ? (
          <Button
            variant="outline"
            size="sm"
            disabled
            aria-describedby={reasonId}
          >
            {genomesLabel}
          </Button>
        ) : null}
        <Button variant="outline" size="sm" onClick={onClear}>
          Clear selection
        </Button>
      </div>
      {tooManyGenomes ? (
        <p id={reasonId} className="mt-2 text-xs text-muted-foreground">
          Too many genomes to open at once
        </p>
      ) : null}

      {listed.length > 0 ? (
        <ul className="mt-4 space-y-1 text-sm">
          {listed.map((name, index) => (
            // A row name can repeat (a tree may name two leaves alike).
            <SelectedId key={`${String(index)}:${name}`} name={name} />
          ))}
        </ul>
      ) : null}
      {unlisted > 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">
          {`and ${formatInteger(unlisted)} more`}
        </p>
      ) : null}
    </div>
  );
}
