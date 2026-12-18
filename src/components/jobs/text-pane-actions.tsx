"use client";

import { useId } from "react";
import { Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { copyText } from "@/lib/clipboard";
import { downloadBlob } from "@/lib/utils";

interface TextPaneActionsProps {
  wrap: boolean;
  onWrapChange: (wrap: boolean) => void;
  showWrap?: boolean;
  text: string | undefined;
  copyLabel: string;
  fileName: string;
  mimeType: string;
}

export function TextPaneActions({
  wrap,
  onWrapChange,
  showWrap = true,
  text,
  copyLabel,
  fileName,
  mimeType,
}: TextPaneActionsProps) {
  const wrapId = useId();
  const hasText = Boolean(text?.trim());
  return (
    <>
      {showWrap ? (
        <div className="flex items-center gap-2">
          <Switch
            id={wrapId}
            size="sm"
            checked={wrap}
            onCheckedChange={onWrapChange}
          />
          <Label htmlFor={wrapId} variant="caption">
            Wrap lines
          </Label>
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!hasText}
          onClick={() => {
            if (text) copyText(copyLabel, text);
          }}
        >
          <Copy data-icon="inline-start" aria-hidden="true" />
          Copy
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!hasText}
          onClick={() => {
            if (text) downloadBlob(new Blob([text], { type: mimeType }), fileName);
          }}
        >
          <Download data-icon="inline-start" aria-hidden="true" />
          Download
        </Button>
      </div>
    </>
  );
}
