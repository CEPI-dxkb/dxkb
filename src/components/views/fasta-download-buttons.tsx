"use client";

import { useRef, useState } from "react";
import { Download, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useFastaDownload } from "@/hooks/views/use-fasta-download";
import {
  fastaTypeLabels,
  type FastaResource,
  type FastaSequenceType,
  type FastaTypeFor,
} from "@/lib/data-api/fasta";
import { FastaViewerDialog } from "./fasta-viewer-dialog";

interface FastaButtonsProps<Resource extends FastaResource> {
  resource: Resource;
  ids: readonly string[];
  types: readonly FastaTypeFor<Resource>[];
  fileNameBase: string;
}

interface FastaDownloadButtonsProps<Resource extends FastaResource>
  extends FastaButtonsProps<Resource> {
  /**
   * `"download"` (the default) saves the file as soon as a button is clicked.
   * `"view"` opens the sequence in a dialog with Copy and Download instead.
   */
  mode?: "download" | "view";
}

function FastaSaveButtons<Resource extends FastaResource>({
  resource,
  ids,
  types,
  fileNameBase,
}: FastaButtonsProps<Resource>) {
  const { download, pendingType } = useFastaDownload();
  if (ids.length === 0) return null;
  return types.map((type) => {
    const pending = pendingType === type;
    return (
      <Button
        key={type}
        type="button"
        variant="outline"
        size="sm"
        aria-busy={pending || undefined}
        disabled={pendingType !== undefined}
        onClick={() => {
          download({ resource, type, ids, fileNameBase });
        }}
      >
        {pending ? <Spinner /> : <Download aria-hidden="true" />}
        {fastaTypeLabels[type]} FASTA
      </Button>
    );
  });
}

interface FastaViewState {
  /** The last type opened, kept after closing so the dialog does not change as it fades out. */
  type: FastaSequenceType;
  open: boolean;
}

function FastaViewButtons<Resource extends FastaResource>({
  resource,
  ids,
  types,
  fileNameBase,
}: FastaButtonsProps<Resource>) {
  const [view, setView] = useState<FastaViewState>({
    type: "dna",
    open: false,
  });
  // The dialog has no trigger of its own, so it is told which button to give focus back to.
  const openerRef = useRef<HTMLButtonElement | null>(null);
  if (ids.length === 0) return null;
  return (
    <>
      {types.map((type) => (
        <Button
          key={type}
          type="button"
          variant="outline"
          size="sm"
          aria-haspopup="dialog"
          onClick={(event) => {
            openerRef.current = event.currentTarget;
            setView({ type, open: true });
          }}
        >
          <Eye aria-hidden="true" />
          {fastaTypeLabels[type]} FASTA
        </Button>
      ))}
      <FastaViewerDialog
        open={view.open}
        onOpenChange={(open) => {
          setView((current) => ({ ...current, open }));
        }}
        resource={resource}
        ids={ids}
        types={[view.type]}
        title={`${fastaTypeLabels[view.type]} FASTA`}
        fileNameBase={fileNameBase}
        finalFocus={openerRef}
      />
    </>
  );
}

export function FastaDownloadButtons<Resource extends FastaResource>({
  mode = "download",
  ...buttons
}: FastaDownloadButtonsProps<Resource>) {
  return mode === "view" ? (
    <FastaViewButtons {...buttons} />
  ) : (
    <FastaSaveButtons {...buttons} />
  );
}
