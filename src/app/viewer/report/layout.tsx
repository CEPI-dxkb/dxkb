import { ViewerShell } from "@/components/viewer/viewer-shell";
import { requireCurrentUserOrRedirect } from "@/lib/auth/server/page-auth";

export default async function ReportViewerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireCurrentUserOrRedirect("/viewer/report");

  return <ViewerShell>{children}</ViewerShell>;
}
