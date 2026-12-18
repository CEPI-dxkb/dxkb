import type { Metadata } from "next";

import { viewerFileTitle } from "@/components/viewer/viewer-title";
import { StructureViewer } from "./structure-viewer";

interface StructurePageProps {
  params: Promise<{ path?: string[] }>;
}

/** "model.cif | Structure Viewer | DXKB" (DXKBCORE-408). */
export async function generateMetadata({
  params,
}: StructurePageProps): Promise<Metadata> {
  return {
    title: viewerFileTitle((await params).path, "Structure Viewer"),
  };
}

/** The viewer is interactive (Mol*, a back button), so it is a client component; this server page only adds the title. */
export default async function StructureViewerPage({
  params,
}: StructurePageProps) {
  const { path } = await params;
  return <StructureViewer path={path} />;
}
