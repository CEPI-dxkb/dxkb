"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { Separator } from "@/components/ui/separator";
import { iframeNeedsScripts } from "@/components/workspace/file-viewer/file-viewer-registry";
import { IframeViewer } from "@/components/workspace/file-viewer/viewers/iframe-viewer";
import { reportBackLink } from "@/lib/services/workspace/report-location";
import { readRouteParamSegments } from "@/lib/views/route-params";

interface ReportPageProps {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<{ back?: string | string[] }>;
}

/**
 * A job's HTML report inside the app shell. The report itself is framed from
 * `/api/workspace/view/…`, so it keeps that route's sandbox CSP and `nosniff`
 * headers and the iframe's own `sandbox`: it renders exactly as it did opened
 * bare, with an opaque origin (see "Serving file bytes" in docs/architecture.md).
 */
export default function ReportViewerPage({
  params,
  searchParams,
}: ReportPageProps) {
  // A catch-all param arrives percent-encoded per segment;
  // `readRouteParamSegments` undoes it.
  const { path } = use(params);
  // The workspace page the report was opened from (`getReportViewerUrl`).
  const { back: backParam } = use(searchParams);
  const from = typeof backParam === "string" ? backParam : null;
  const filePath = readRouteParamSegments(path ?? [], "page").join("/");

  if (!filePath) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        No file path provided.
      </div>
    );
  }

  const fileName = filePath.split("/").filter(Boolean).pop() ?? filePath;
  const back = reportBackLink(filePath, from);

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 px-4 py-2">
        {back && (
          <>
            <Link
              href={back.href}
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              {back.kind === "job" ? "Back to job" : "Back to folder"}
              <span className="sr-only">: {back.name}</span>
            </Link>
            <Separator orientation="vertical" className="h-5" />
          </>
        )}
        <h1 className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <FileText
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="truncate" title={filePath}>
            {fileName}
          </span>
        </h1>
      </div>

      <Separator />

      <div className="relative min-h-0 flex-1">
        <IframeViewer
          filePath={filePath}
          allowScripts={iframeNeedsScripts(fileName)}
        />
      </div>
    </div>
  );
}
