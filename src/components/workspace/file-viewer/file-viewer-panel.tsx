"use client";

import { ExternalLink } from "lucide-react";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";
import { formatFileSize } from "@/lib/services/workspace/helpers";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { WorkspaceItemHeader } from "@/components/workspace/workspace-item-header";
import { WorkspaceItemDetails } from "@/components/workspace/workspace-item-details";
import { Separator } from "@/components/ui/separator";

import { FileViewerContent } from "./file-viewer-content";
import {
  getProxyUrl,
  getReportViewerUrl,
  isHtmlFile,
} from "./file-viewer-registry";

interface FileViewerPanelProps {
  item: WorkspaceItem;
  onClose: () => void;
}

export function FileViewerPanel({ item, onClose }: FileViewerPanelProps) {
  // The folder being browsed, so the report page's Back returns to this view.
  const pathname = usePathname();
  // An HTML file (a job report) opens in the in-app report page, with the navbar
  // and a way back; anything else (PDF, image, text) opens as the file itself.
  const handleOpenInNewTab = () => {
    const url = isHtmlFile(item.name)
      ? getReportViewerUrl(item.path, pathname)
      : getProxyUrl(item.path);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <WorkspaceItemHeader item={item} onClose={onClose}>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={handleOpenInNewTab}
          title="Open in new tab"
        >
          <ExternalLink />
        </Button>
      </WorkspaceItemHeader>

      <WorkspaceItemDetails item={item} defaultExpanded={false}>
        <div>
          <dt className="text-muted-foreground">Size</dt>
          <dd>{formatFileSize(item.size) || "\u2014"}</dd>
        </div>
      </WorkspaceItemDetails>

      <Separator />

      <div className="min-h-0 flex-1 overflow-hidden">
        <FileViewerContent key={item.path} item={item} />
      </div>
    </div>
  );
}
