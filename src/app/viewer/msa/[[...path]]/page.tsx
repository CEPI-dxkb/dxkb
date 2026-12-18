import type { Metadata } from "next";

import { viewerFileTitle } from "@/components/viewer/viewer-title";
import { MsaViewer } from "./msa-viewer";

interface MsaPageProps {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<{ tree?: string | string[] }>;
}

/** "Ftsl.afa | MSA Viewer | DXKB". */
export async function generateMetadata({
  params,
}: MsaPageProps): Promise<Metadata> {
  return { title: viewerFileTitle((await params).path, "MSA Viewer") };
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
