import { Fragment } from "react";
import Link from "next/link";
import { FolderOpen } from "lucide-react";

import { buildFolderHref } from "@/components/navbars/workspace-nav-utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getProxyUrl } from "@/components/workspace/file-viewer/file-viewer-registry";
import {
  branchLabels,
  type BranchFiles,
  type ResultFile,
  type ResultsManifest,
} from "@/lib/vaxpipe/results/types";

const linkClass =
  "font-medium text-link underline-offset-4 hover:underline dark:hover:text-foreground";
const folderLinkClass =
  "inline-flex items-center gap-1.5 font-medium text-link underline-offset-4 hover:underline dark:hover:text-foreground";

/** The files a branch delivered, in the order the row names them. */
function filesOf(
  branch: BranchFiles,
): { name: string; file: ResultFile }[] {
  const candidates = [
    { name: "frequency", file: branch.frequency },
    { name: "energy summary", file: branch.energySummary },
    { name: "energy samples", file: branch.energySamples },
  ];
  return candidates.flatMap(({ name, file }) => (file === null ? [] : [{ name, file }]));
}

/**
 * Where the files are. The view route answers `inline`, so each link carries
 * `download` to save the file instead of opening it; the folder link goes to
 * the workspace page, which lists everything the run wrote.
 */
export function ResultsDownloads({ manifest }: { manifest: ResultsManifest }) {
  const branches = manifest.branches
    .map((branch) => ({ branch: branch.branch, files: filesOf(branch) }))
    .filter(({ files }) => files.length > 0);
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>
          <h3>Downloads</h3>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 text-sm">
          {manifest.folderPath === null ? (
            <p className="text-muted-foreground">No output folder was reported.</p>
          ) : (
            <Link
              href={buildFolderHref(manifest.folderPath)}
              className={folderLinkClass}
            >
              <FolderOpen className="size-4" aria-hidden="true" />
              Output folder
            </Link>
          )}
          {branches.length > 0 && (
            <ul role="list" className="grid gap-2">
              {branches.map(({ branch, files }) => (
                <li key={branch}>
                  <span className="font-medium">{branchLabels[branch]}</span> —{" "}
                  {files.map(({ name, file }, index) => (
                    <Fragment key={name}>
                      {index > 0 && <span aria-hidden="true"> / </span>}
                      <a
                        href={getProxyUrl(file.path)}
                        download={file.basename}
                        aria-label={`${branchLabels[branch]} ${name}`}
                        className={linkClass}
                      >
                        {name}
                      </a>
                    </Fragment>
                  ))}{" "}
                  <span className="text-muted-foreground">(.csv)</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
