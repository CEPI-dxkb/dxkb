import { Info } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

/**
 * The (i) of a page header; opens the view's BV-BRC quick reference in a new
 * tab. `compact` is the 24px button that sits in the header's label row, beside
 * the entity type. Renders nothing when the view has no guide,
 * the way the rail's GUIDE tile used to hide.
 */
export function PageHelpButton({
  guideUrl,
  compact = false,
  className,
}: {
  guideUrl?: string;
  compact?: boolean;
  className?: string;
}) {
  if (!guideUrl) return null;
  return (
    <a
      href={guideUrl}
      target="_blank"
      rel="noopener noreferrer"
      title="User guide (opens in a new tab)"
      className={cn(
        buttonVariants({
          variant: "ghost-accent-primary",
          size: compact ? "icon-xs" : "icon",
        }),
        "shrink-0",
        className,
      )}
    >
      <Info
        aria-hidden="true"
        strokeWidth={2.5}
        className={compact ? "size-4" : undefined}
      />
      <span className="sr-only">User guide (opens in a new tab)</span>
    </a>
  );
}
