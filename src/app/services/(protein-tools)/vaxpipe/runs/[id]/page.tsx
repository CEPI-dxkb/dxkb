import type { Metadata } from "next";

import { readRouteParam } from "@/lib/views/route-params";

import { RunPageClient } from "../components/run-page-client";

export const metadata: Metadata = { title: "Vaxpipe run" };

interface VaxpipeRunPageProps {
  params: Promise<{ id: string }>;
}

export default async function VaxpipeRunPage({ params }: VaxpipeRunPageProps) {
  const { id } = await params;
  return <RunPageClient id={readRouteParam(id, "page")} />;
}
