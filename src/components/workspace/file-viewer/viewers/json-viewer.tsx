"use client";

import { previewMaxBytes } from "../file-viewer-registry";
import { CodeMirrorViewer } from "./codemirror-viewer";

interface JsonViewerProps {
  filePath: string;
  fileName: string;
  objectId: string;
  fileSize?: number;
}

export function JsonViewer({
  filePath,
  fileName,
  objectId,
  fileSize,
}: JsonViewerProps) {
  const isLargeFile = !!(fileSize && fileSize > previewMaxBytes);

  return (
    <CodeMirrorViewer
      filePath={filePath}
      fileName={fileName}
      objectId={objectId}
      fileSize={fileSize}
      foldable
      startFolded={isLargeFile}
    />
  );
}
