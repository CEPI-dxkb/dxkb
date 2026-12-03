import type { Metadata } from "next";

import { RunsPageClient } from "./components/runs-page-client";

export const metadata: Metadata = { title: "Vaxpipe runs" };

export default function VaxpipeRunsPage() {
  return <RunsPageClient />;
}
