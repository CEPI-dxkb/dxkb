"use client";

import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

interface ViewerTopBarProps {
  icon: ReactNode;
  title: string;
  /** Shown on hover over a truncated title, usually the full path. */
  titleAttr?: string;
  summary?: string;
  /** Replaces the Go back button; `null` draws no back control. */
  back?: ReactNode;
}

function goBack() {
  if (window.history.length > 1) {
    window.history.back();
  } else {
    window.close();
  }
}

export function ViewerTopBar({
  icon,
  title,
  titleAttr,
  summary,
  back,
}: ViewerTopBarProps) {
  const backControl =
    back === undefined ? (
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={goBack}
        title="Go back"
        aria-label="Go back"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
      </Button>
    ) : (
      back
    );

  return (
    <>
      <div className="flex shrink-0 items-center gap-3 px-4 py-2">
        {backControl}
        {backControl ? (
          <Separator orientation="vertical" className="h-5" />
        ) : null}
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex shrink-0 text-muted-foreground">{icon}</span>
          <h1 className="truncate text-sm font-medium" title={titleAttr}>
            {title}
          </h1>
          {summary ? (
            <span className="shrink-0 text-xs text-muted-foreground">
              {summary}
            </span>
          ) : null}
        </div>
      </div>
      <Separator />
    </>
  );
}
