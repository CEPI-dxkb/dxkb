import type { Metadata } from "next";
import { JobLiveView } from "@/components/jobs/job-live-view";
import { readRouteParam } from "@/lib/views/route-params";

interface JobPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({
  params,
}: JobPageProps): Promise<Metadata> {
  const { id } = await params;
  return { title: `Job ${readRouteParam(id, "metadata")}` };
}

/** Client-driven: the job view polls the task itself. Sign-in is enforced by `src/app/jobs/layout.tsx`. */
export default async function JobPage({ params }: JobPageProps) {
  const { id } = await params;
  return <JobLiveView jobId={readRouteParam(id, "page")} />;
}
