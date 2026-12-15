import { Skeleton } from "@/components/ui/skeleton";

/**
 * A details panel band's strip: padding, the rule under it, the neutral tint. `PanelBand` and its
 * placeholder share it.
 *
 * The placeholder lives apart from `PanelBand` (`panel-band.tsx`): the pages draw it before their
 * lazy panel's chunk is in, so importing it from the band's module would put `PanelBand`,
 * `PanelChip` and their tone classes back in the Jobs and Workspace first loads.
 */
export const bandFrame =
  "flex shrink-0 flex-col gap-2.5 border-b bg-foreground/5 px-3 pt-2 pb-3";

/**
 * A band's stand-in while a lazy panel's code loads: the same strip, with the emblem, the kicker
 * and a one-line title (and a chip, for a record whose band has chips) as skeletons, so nothing
 * moves when the band arrives. Busy, with no heading, so a focus request waits for the band
 * (`ActionPanelShell`); `label` is what a screen reader hears.
 */
export function PanelBandPlaceholder({
  label,
  chips = false,
}: {
  label: string;
  /** Hold the chips row's place too. */
  chips?: boolean;
}) {
  return (
    <div data-testid="panel-band-placeholder" aria-busy="true">
      <div className={bandFrame}>
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-10 shrink-0" />
          <div className="flex flex-col gap-1">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-40" />
          </div>
        </div>
        {chips && <Skeleton className="h-5 w-28" />}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
