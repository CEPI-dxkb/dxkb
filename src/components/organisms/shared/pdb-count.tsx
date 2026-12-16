import { Suspense, use } from "react";
import { failedCountDescription } from "@/components/organisms/shared/failed-count";
import { UnavailableCount } from "@/components/organisms/shared/unavailable-count";
import {
  StatTile,
  type StatTileProps,
} from "@/components/organisms/stat-tile/stat-tile";
import { Skeleton } from "@/components/ui/skeleton";
import type { CountResult } from "@/lib/services/organisms/types";
import { numberFormatter } from "@/lib/services/organisms/utils";

interface PdbStatTileProps extends Omit<StatTileProps, "value"> {
  pdb: Promise<CountResult>;
  /** The failure's reason, as the tile's Unavailable gives it. */
  formatReason: (reason: unknown) => string;
}

function SettledPdbStatTile({ pdb, formatReason, ...tile }: PdbStatTileProps) {
  const result = use(pdb);
  if (result.status === "fulfilled") {
    return <StatTile {...tile} value={numberFormatter.format(result.value)} />;
  }
  // Unlinked: the Unavailable button cannot sit inside the tile's link.
  const reason = formatReason(result.reason);
  return (
    <StatTile
      {...tile}
      href={undefined}
      description={failedCountDescription(tile.description, reason)}
      value={<UnavailableCount reason={reason} />}
    />
  );
}

/**
 * The PDB tile: the structure join takes about 23 s cold for large taxa, so it has its own
 * `Suspense` boundary and the other tiles do not wait. A failed count shows an `UnavailableCount`
 * in an unlinked tile, so a `CountRetryScope` must wrap it.
 */
export function PdbStatTile({ pdb, formatReason, ...tile }: PdbStatTileProps) {
  return (
    <Suspense
      fallback={
        <StatTile
          {...tile}
          value={
            <>
              <Skeleton className="h-5.5 w-16" />
              <span className="sr-only">Loading</span>
            </>
          }
        />
      }
    >
      <SettledPdbStatTile {...tile} pdb={pdb} formatReason={formatReason} />
    </Suspense>
  );
}
