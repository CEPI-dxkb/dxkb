import { Info } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

/**
 * The (i) at the right end of a page-header card; opens the view's BV-BRC
 * quick reference in a new tab. Renders nothing when the view has no guide,
 * the way the rail's GUIDE tile used to hide.
 */
export function PageHelpButton({
  guideUrl,
  className,
}: {
  guideUrl?: string;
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
        buttonVariants({ variant: "ghost-accent-primary", size: "icon" }),
        "shrink-0",
        className,
      )}
    >
      <Info aria-hidden="true" strokeWidth={2.5} />
      <span className="sr-only">User guide (opens in a new tab)</span>
    </a>
  );
}
