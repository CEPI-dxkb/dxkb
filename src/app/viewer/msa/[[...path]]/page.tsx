import type { Metadata } from "next";

import { readRouteParamSegments } from "@/lib/views/route-params";
import { MsaViewer } from "./msa-viewer";

interface MsaPageProps {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<{ tree?: string | string[] }>;
}

/** "Ftsl.afa | MSA Viewer | DXKB". */
export async function generateMetadata({
  params,
}: MsaPageProps): Promise<Metadata> {
  // `generateMetadata` gets the param already decoded (`route-params.ts`).
  const segments = readRouteParamSegments(
    (await params).path ?? [],
    "metadata",
  );
  const fileName = segments.filter(Boolean).at(-1);
  return { title: fileName ? `${fileName} | MSA Viewer` : "MSA Viewer" };
}

/** The viewer is interactive, so it is a client component; this server page adds the title and reads `?tree=`. */
export default async function MsaViewerPage({
  params,
  searchParams,
}: MsaPageProps) {
  const { path } = await params;
  const { tree } = await searchParams;
  // `searchParams` arrive decoded: do not run `readRouteParam` over `tree`.
  return <MsaViewer path={path} tree={Array.isArray(tree) ? tree[0] : tree} />;
}
