import { ViewerShell } from "@/components/viewer/viewer-shell";
import { requireCurrentUserOrRedirect } from "@/lib/auth/server/page-auth";

export default async function StructureViewerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireCurrentUserOrRedirect("/viewer/structure");

  return <ViewerShell>{children}</ViewerShell>;
}
