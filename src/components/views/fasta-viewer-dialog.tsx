"use client";

import { useState, type RefObject } from "react";
import { Copy, Download } from "lucide-react";
import { copyText } from "@/components/jobs/copy-text";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useFastaText } from "@/hooks/views/use-fasta-text";
import {
  fastaContentType,
  fastaFileName,
  fastaSequenceTypes,
  fastaTypeLabels,
  type FastaResource,
  type FastaSequenceType,
} from "@/lib/data-api/fasta";
import {
  fastaPreviewMaxChars,
  previewFastaText,
  type FastaText,
} from "@/lib/fasta-text";
import { formatInteger } from "@/lib/number-format";
import { downloadBlob, formatUserFacingErrorMessage } from "@/lib/utils";
import { QueryRetryButton } from "./query-retry-button";
import { useRetryKeepingError } from "./use-retry-keeping-error";

/**
 * One id list for every type, or a list per type (a table selection, where
 * only some rows have a protein): a type whose list is missing or empty is
 * shown disabled, with the reason, and never asked for.
 */
export type FastaViewerIds =
  | readonly string[]
  | Partial<Record<FastaSequenceType, readonly string[]>>;

export interface FastaViewerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resource: FastaResource;
  ids: FastaViewerIds;
  /** Types the dialog may show; one entry hides the switch. */
  types: readonly FastaSequenceType[];
  defaultType?: FastaSequenceType; // else types[0]
  /** Dialog title, e.g. "FASTA" or the feature name. */
  title: string;
  fileNameBase: string;
  /** Opener to refocus on close (no DialogTrigger). */
  finalFocus?: RefObject<HTMLElement | null>;
  /**
   * How many records the selection holds, when `ids` leaves some out of a
   * type (a table selection): the dialog says how many the shown type lacks.
   */
  selectedCount?: number;
}

type FastaViewerRequest = Omit<
  FastaViewerDialogProps,
  "open" | "onOpenChange" | "finalFocus"
>;

const selectedNouns: Record<FastaResource, { one: string; many: string }> = {
  genome_feature: { one: "feature", many: "features" },
  genome_sequence: { one: "sequence", many: "sequences" },
};

const sequenceNouns: Record<FastaSequenceType, string> = {
  dna: "DNA",
  protein: "protein",
};

/** Why a selection offers none of `types`: "None of the selected features has a protein sequence." */
export function fastaUnavailableMessage(
  resource: FastaResource,
  types: readonly FastaSequenceType[],
): string {
  const kinds = types.map((type) => sequenceNouns[type]).join(" or ");
  return `None of the selected ${selectedNouns[resource].many} has a ${kinds} sequence.`;
}

function isIdList(ids: FastaViewerIds): ids is readonly string[] {
  return Array.isArray(ids);
}

function idsOfType(
  ids: FastaViewerIds,
  type: FastaSequenceType,
): readonly string[] {
  return isIdList(ids) ? ids : (ids[type] ?? []);
}

/** A single list serves every type; a per-type map offers only the types it has ids for. */
function availableTypes(
  ids: FastaViewerIds,
  types: readonly FastaSequenceType[],
): readonly FastaSequenceType[] {
  if (isIdList(ids)) return types;
  return types.filter((type) => idsOfType(ids, type).length > 0);
}

function sameIds(first: FastaViewerIds, second: FastaViewerIds): boolean {
  return (
    isIdList(first) === isIdList(second) &&
    fastaSequenceTypes.every((type) =>
      sameList(idsOfType(first, type), idsOfType(second, type)),
    )
  );
}

function countLabel(count: number, one: string, many: string): string {
  return `${formatInteger(count)} ${count === 1 ? one : many}`;
}

function sameList(first: readonly string[], second: readonly string[]) {
  return (
    first.length === second.length &&
    first.every((value, index) => value === second[index])
  );
}

function sameRequest(first: FastaViewerRequest, second: FastaViewerRequest) {
  return (
    first.resource === second.resource &&
    first.title === second.title &&
    first.fileNameBase === second.fileNameBase &&
    first.defaultType === second.defaultType &&
    first.selectedCount === second.selectedCount &&
    sameIds(first.ids, second.ids) &&
    sameList(first.types, second.types)
  );
}

function firstType(
  types: readonly FastaSequenceType[],
  defaultType: FastaSequenceType | undefined,
): FastaSequenceType {
  return defaultType !== undefined && types.includes(defaultType)
    ? defaultType
    : types[0];
}

function describeText(
  data: FastaText | undefined,
  failed: boolean,
): string {
  if (data) {
    return `${countLabel(data.recordCount, "record", "records")} · ${countLabel(data.residueCount, "residue", "residues")}`;
  }
  return failed
    ? "The sequences could not be loaded."
    : "Loading the sequences…";
}

/** Header-only records the response held for ids without a sequence of the type. */
function skippedLabel(
  count: number,
  resource: FastaResource,
  type: FastaSequenceType,
): string {
  const nouns = selectedNouns[resource];
  return count === 1
    ? `1 ${nouns.one} without a ${sequenceNouns[type]} sequence was skipped.`
    : `${formatInteger(count)} ${nouns.many} without a ${sequenceNouns[type]} sequence were skipped.`;
}

/** Selected records the caller left out of the type's request because they have no such sequence. */
function notShownLabel(
  count: number,
  resource: FastaResource,
  type: FastaSequenceType,
): string {
  const kind = sequenceNouns[type];
  return count === 1
    ? `1 of the selected ${selectedNouns[resource].many} has no ${kind} sequence and is not shown.`
    : `${formatInteger(count)} of the selected ${selectedNouns[resource].many} have no ${kind} sequence and are not shown.`;
}

/** The text on show, cut at a record boundary when it is long; Copy and Download always use the whole of it. */
function FastaSequence({
  data,
  label,
}: {
  data: FastaText;
  label: string;
}) {
  const { preview, truncated, shownRecords, lastRecordCut } = previewFastaText(
    data.text,
    fastaPreviewMaxChars,
  );
  return (
    <>
      {/* Focusable, so a keyboard user can scroll a sequence wider or taller than the dialog. */}
      <pre
        role="region"
        aria-label={`${label} FASTA sequence`}
        tabIndex={0}
        className="scrollbar-themed min-h-0 max-w-full flex-1 overflow-auto rounded-md bg-muted p-3 font-mono text-xs leading-snug whitespace-pre"
      >
        {preview}
      </pre>
      {truncated ? (
        <p className="shrink-0 text-xs text-muted-foreground">
          {`Showing the first ${formatInteger(shownRecords)} of ${formatInteger(data.recordCount)} records${lastRecordCut ? ", the last one cut short" : ""}. Copy and Download include all of them.`}
        </p>
      ) : null}
    </>
  );
}

function FastaViewerContent({
  data,
  error,
  retrying,
  onRetry,
  label,
}: {
  data: FastaText | undefined;
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
  label: string;
}) {
  if (error != null) {
    return (
      <Alert variant="destructive" className="shrink-0">
        <AlertDescription>
          <p>
            {formatUserFacingErrorMessage(
              error,
              "The FASTA could not be loaded. Please try again.",
            )}
          </p>
          <QueryRetryButton retrying={retrying} onRetry={onRetry} />
        </AlertDescription>
      </Alert>
    );
  }
  if (data) return <FastaSequence data={data} label={label} />;
  return (
    <Skeleton
      role="status"
      aria-busy="true"
      aria-label={`Loading the ${label} FASTA sequence`}
      className="h-64 w-full"
    />
  );
}

/**
 * The part that asks for the FASTA. It lives in the dialog's popup, which is
 * mounted from open until the exit animation ends, so closing unmounts the
 * query's observer and aborts a request still in flight.
 */
function FastaViewerBody({
  resource,
  ids,
  types,
  defaultType,
  title,
  fileNameBase,
  selectedCount,
}: FastaViewerRequest) {
  const [picked, setPicked] = useState<FastaSequenceType | null>(null);
  const offered = availableTypes(ids, types);
  const unavailable = types.filter((option) => !offered.includes(option));
  const type =
    picked !== null && offered.includes(picked)
      ? picked
      : firstType(offered.length > 0 ? offered : types, defaultType);
  const label = fastaTypeLabels[type];
  const typeIds = idsOfType(ids, type);
  const query = useFastaText({ resource, type, ids: typeIds });
  const notShownCount =
    selectedCount === undefined ? 0 : selectedCount - typeIds.length;
  // Retry would otherwise swap the alert for the placeholder while it asks again.
  const retry = useRetryKeepingError(query, type);
  // A background refetch that fails leaves the text already loaded; keep showing it.
  const data = query.data;
  const error = data === undefined ? retry.error : null;

  const body = (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <FastaViewerContent
        data={data}
        error={error}
        retrying={retry.retrying}
        onRetry={retry.retry}
        label={label}
      />
    </div>
  );

  return (
    <>
      {/* The margin keeps the title clear of the Close button. */}
      <DialogHeader className="mr-8">
        <DialogTitle>
          <span className="block leading-snug break-all">{title}</span>
        </DialogTitle>
        <DialogDescription>
          {describeText(data, error != null)}
        </DialogDescription>
        {notShownCount > 0 ? (
          <p className="text-xs text-muted-foreground">
            {notShownLabel(notShownCount, resource, type)}
          </p>
        ) : null}
        {data && data.droppedCount > 0 ? (
          <p className="text-xs text-muted-foreground">
            {skippedLabel(data.droppedCount, resource, type)}
          </p>
        ) : null}
      </DialogHeader>
      {types.length > 1 ? (
        <Tabs
          value={type}
          onValueChange={(value: FastaSequenceType) => {
            setPicked(value);
          }}
          className="min-h-0 flex-1"
        >
          <TabsList className="w-fit shrink-0" aria-label="Sequence type">
            {types.map((option) => (
              <TabsTrigger
                key={option}
                value={option}
                disabled={unavailable.includes(option)}
              >
                {fastaTypeLabels[option]}
              </TabsTrigger>
            ))}
          </TabsList>
          {unavailable.length > 0 ? (
            <p className="shrink-0 text-xs text-muted-foreground">
              {fastaUnavailableMessage(resource, unavailable)}
            </p>
          ) : null}
          {types.map((option) => (
            <TabsContent
              key={option}
              value={option}
              className="flex min-h-0 flex-1 flex-col"
            >
              {/* Base UI keeps the leaving panel mounted through its exit transition (WebKit holds it longer), and `body` follows `type`: render it in the active panel only, or the leaving one shows a second copy. */}
              {option === type ? body : null}
            </TabsContent>
          ))}
        </Tabs>
      ) : (
        body
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!data}
          onClick={() => {
            if (data) copyText("FASTA", data.text);
          }}
        >
          <Copy aria-hidden="true" />
          Copy
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!data}
          onClick={() => {
            if (data) {
              downloadBlob(
                new Blob([data.text], { type: fastaContentType }),
                fastaFileName(fileNameBase, type),
              );
            }
          }}
        >
          <Download aria-hidden="true" />
          Download
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * A read-only view of FASTA text with Copy and Download. It asks for the text
 * only while open, and keeps showing what it opened with until its exit
 * animation ends, so the content does not empty out or ask again if the owner
 * changes the request as it closes.
 */
export function FastaViewerDialog({
  open,
  onOpenChange,
  finalFocus,
  ...request
}: FastaViewerDialogProps) {
  const [shown, setShown] = useState(request);
  if (open && !sameRequest(shown, request)) setShown(request);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        finalFocus={finalFocus}
        className="flex max-h-[85dvh] flex-col overflow-hidden sm:max-w-3xl"
      >
        <FastaViewerBody {...shown} />
      </DialogContent>
    </Dialog>
  );
}
