import { useId, type ReactNode } from "react";
import { HelpCircle } from "lucide-react";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

// `className` goes on the icon, for the spacing its row needs.
export function ServiceHelpTip({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const descriptionId = useId();

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          type="button"
          aria-label={`${label} help`}
          aria-describedby={descriptionId}
        >
          <HelpCircle
            className={cn("service-card-tooltip-icon", className)}
            aria-hidden="true"
          />
        </TooltipTrigger>
        <TooltipContent className="max-w-sm">{children}</TooltipContent>
        {/* Base UI's tooltip sets no aria-describedby, so assistive technology reads the help from this copy. */}
        <span id={descriptionId} hidden>
          {children}
        </span>
      </Tooltip>
    </TooltipProvider>
  );
}
