"use client";

import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

interface PanelSectionProps {
  title: string;
  /** Quiet text after the title ("7 lines"); part of the toggle's name. */
  meta?: ReactNode;
  /** Controls at the header's right end, outside the toggle. */
  action?: ReactNode;
  /** A small mark before the title. */
  icon?: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * Take the panel's free height (inside a `fill` DetailPanel), for a body that reads best large
   * (the Workspace's Preview). Pass it only while the section is open.
   */
  grow?: boolean;
  children: ReactNode;
}

function PanelSectionBody({
  title,
  meta,
  action,
  icon,
  defaultOpen = true,
  open,
  onOpenChange,
  grow = false,
  children,
}: PanelSectionProps) {
  // Base UI warns when an uncontrolled Collapsible's defaultOpen changes after
  // mount, so keep the first value.
  const [initialOpen] = useState(defaultOpen);
  return (
    <div
      className={cn("border-b last:border-b-0", grow && "flex flex-1 flex-col")}
    >
      <Collapsible
        defaultOpen={initialOpen}
        open={open}
        onOpenChange={onOpenChange}
        className={cn(grow && "flex flex-1 flex-col")}
      >
        <div className="flex items-center gap-0.5 pr-2">
          {/* The trigger's look sits on its own `render` button, not on the
              unstyled Collapsible part (AGENTS.md "Design-system lint"). */}
          <CollapsibleTrigger
            render={
              <button
                type="button"
                className="group/section flex h-8 min-w-0 flex-1 items-center gap-1 px-2 text-left text-xs font-semibold text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"
              />
            }
          >
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-data-panel-open/section:rotate-90" />
            {icon}
            <span className="truncate">{title}</span>
            {meta && (
              <span className="shrink-0 font-normal text-muted-foreground tabular-nums">
                {meta}
              </span>
            )}
          </CollapsibleTrigger>
          {action}
        </div>
        <CollapsibleContent className={cn(grow && "flex flex-1 flex-col")}>
          {children}
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

/**
 * One collapsible part of a details panel: a full-width 32px header (chevron,
 * title, optional meta) over the section's rows, with a rule below. Open state
 * is its own unless `open`/`onOpenChange` are passed. Keyed by title, so a
 * section that replaces another in the same spot mounts with its own
 * `defaultOpen`.
 */
export function PanelSection(props: PanelSectionProps) {
  return <PanelSectionBody key={props.title} {...props} />;
}
