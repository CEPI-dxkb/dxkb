"use client";

import { Loader2, RotateCw } from "lucide-react";

import { Button } from "@/components/ui/button";

interface QueryRetryButtonProps {
  retrying: boolean;
  onRetry: () => void;
  size?: "xs" | "sm" | "toolbar";
  /**
   * `outline-foreground` keeps the page's text color where the button sits in
   * a destructive `Alert`, which an `outline` button would take the red of.
   */
  variant?: "outline" | "outline-foreground";
  label?: string;
}

export function QueryRetryButton({
  retrying,
  onRetry,
  size = "sm",
  variant = "outline",
  label = "Retry",
}: QueryRetryButtonProps) {
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      disabled={retrying}
      aria-busy={retrying || undefined}
      onClick={onRetry}
    >
      {retrying ? (
        <Loader2
          className="animate-spin"
          data-icon="inline-start"
          aria-hidden="true"
        />
      ) : (
        <RotateCw data-icon="inline-start" aria-hidden="true" />
      )}
      {retrying ? "Retrying…" : label}
    </Button>
  );
}
