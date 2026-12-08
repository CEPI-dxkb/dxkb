"use client";

import { useState } from "react";
import { Download, Maximize, ZoomIn, ZoomOut } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";

import type { MsaControls, MsaTrackId } from "./msa-controls";
import { defaultSchemeFor, schemesFor } from "./msa-schemes";

const trackToggles: { track: MsaTrackId; label: string }[] = [
  { track: "conservation", label: "Conservation" },
  { track: "sequence-logo", label: "Sequence logo" },
  { track: "position-ruler", label: "Ruler" },
];

/** What a new viewer shows: react-msaview's conservation default, plus the ruler `MsaPanel` turns on. */
const initialTracksShown: Record<MsaTrackId, boolean> = {
  conservation: true,
  "sequence-logo": false,
  "position-ruler": true,
};

function exportSvg(controls: MsaControls, scope: "viewport" | "entire") {
  controls.exportSvg(scope).catch((error: unknown) => {
    toast.error("Could not export the SVG", {
      description: error instanceof Error ? error.message : String(error),
    });
  });
}

interface MsaToolbarProps {
  /** The viewer's controls; `null` until it is ready, which disables every control. */
  controls: MsaControls | null;
  nucleotide: boolean;
  /** Why "Entire alignment" is unavailable (an alignment too big for one SVG); `null` or absent leaves it enabled. */
  entireExportDisabledReason?: string | null;
}

/**
 * The MSA viewer's controls. Its state mirrors what its own buttons did and is
 * set once on mount (the scheme from `nucleotide`), so it must remount with
 * the viewer: the route keeps a generation counter, bumps it in `onReady`, and
 * passes it as this toolbar's `key`. That also covers a change of
 * `nucleotide`, which arrives with a new alignment and so a new viewer.
 */
export function MsaToolbar({
  controls,
  nucleotide,
  entireExportDisabledReason,
}: MsaToolbarProps) {
  const schemes = schemesFor(nucleotide);
  const [scheme, setScheme] = useState(() => defaultSchemeFor(nucleotide));
  const [tracksShown, setTracksShown] = useState(initialTracksShown);
  const disabled = !controls;

  return (
    <div
      role="group"
      aria-label="Alignment controls"
      className="flex flex-wrap items-center gap-2 border-b bg-card px-2 py-1.5"
    >
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Zoom out"
          title="Zoom out"
          disabled={disabled}
          onClick={() => controls?.zoomOut()}
        >
          <ZoomOut aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Zoom in"
          title="Zoom in"
          disabled={disabled}
          onClick={() => controls?.zoomIn()}
        >
          <ZoomIn aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Fit to window"
          title="Fit to window"
          disabled={disabled}
          onClick={() => controls?.fit()}
        >
          <Maximize aria-hidden />
        </Button>
      </div>

      <Separator orientation="vertical" />

      <Select
        items={Object.fromEntries(schemes.map(({ id, label }) => [id, label]))}
        value={scheme}
        disabled={disabled}
        onValueChange={(value) => {
          if (typeof value !== "string") return;
          setScheme(value);
          controls?.setScheme(value);
        }}
      >
        <SelectTrigger size="sm" aria-label="Color scheme" className="w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {schemes.map(({ id, label }) => (
              <SelectItem key={id} value={id}>
                {label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>

      <Separator orientation="vertical" />

      <div className="flex items-center gap-1">
        {trackToggles.map(({ track, label }) => {
          const shown = tracksShown[track];
          return (
            <Button
              key={track}
              variant={shown ? "secondary" : "outline"}
              size="sm"
              aria-pressed={shown}
              disabled={disabled}
              onClick={() => {
                setTracksShown({ ...tracksShown, [track]: !shown });
                controls?.setTrackShown(track, !shown);
              }}
            >
              {label}
            </Button>
          );
        })}
      </div>

      <Separator orientation="vertical" />

      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={disabled}
          render={
            <Button variant="outline" size="sm">
              <Download aria-hidden />
              Export SVG
            </Button>
          }
        />
        <DropdownMenuContent>
          <DropdownMenuItem
            onClick={() => {
              if (controls) exportSvg(controls, "viewport");
            }}
          >
            Current view
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!!entireExportDisabledReason}
            className={
              entireExportDisabledReason ? "flex-col items-start" : undefined
            }
            onClick={() => {
              if (controls) exportSvg(controls, "entire");
            }}
          >
            Entire alignment
            {entireExportDisabledReason ? (
              <span className="max-w-56 text-xs text-muted-foreground">
                {entireExportDisabledReason}
              </span>
            ) : null}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <p className="ml-auto text-xs text-muted-foreground">
        Shift + drag to select sequences
      </p>
    </div>
  );
}
