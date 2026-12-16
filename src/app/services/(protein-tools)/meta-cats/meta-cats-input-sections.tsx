import type { ReactNode } from "react";
import { metaCatsGroupsGridEmptyMessage } from "@/lib/forms/(protein-tools)/meta-cats/meta-cats-form-utils";

interface MetaCatsInputSectionProps {
  active: boolean;
  /** Margins add to the parent's `gap-6`; Auto Grouping passes "space-y-4" for its 24px offset. Do not normalise the two. */
  className?: string;
  children: ReactNode;
}

export function MetaCatsInputSection({
  active,
  className = "mt-4 space-y-4",
  children,
}: MetaCatsInputSectionProps) {
  return active ? <div className={className}>{children}</div> : null;
}

/** Stands where the Groups Grid is until a feature group adds rows, so the grid's code loads only for a form that has some; the same height as the grid, so nothing shifts when it arrives. */
export function MetaCatsGroupsGridEmpty() {
  return (
    <div className="flex h-96 flex-col rounded border">
      <p className="p-3 text-sm text-muted-foreground">
        {metaCatsGroupsGridEmptyMessage}
      </p>
    </div>
  );
}
