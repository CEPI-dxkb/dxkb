import type { Metadata } from "next";

import { readRouteParamSegments } from "@/lib/views/route-params";
import { StructureViewer } from "./structure-viewer";

interface StructurePageProps {
  params: Promise<{ path?: string[] }>;
}

/** "model.cif | Structure Viewer | DXKB" (DXKBCORE-408). */
export async function generateMetadata({
  params,
}: StructurePageProps): Promise<Metadata> {
  // `generateMetadata` gets the param already decoded (`route-params.ts`).
  const segments = readRouteParamSegments(
    (await params).path ?? [],
    "metadata",
  );
  const fileName = segments.filter(Boolean).at(-1);
  return {
    title: fileName ? `${fileName} | Structure Viewer` : "Structure Viewer",
  };
}

/** The viewer is interactive (Mol*, a back button), so it is a client component; this server page only adds the title. */
export default async function StructureViewerPage({
  params,
}: StructurePageProps) {
  const { path } = await params;
  return <StructureViewer path={path} />;
}
