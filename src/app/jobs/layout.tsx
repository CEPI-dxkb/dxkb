import type { Metadata } from "next";
import Navbar from "@/components/navbars/navbar";
import { requireCurrentUserOrRedirect } from "@/lib/auth/server/page-auth";
import { siteTitleTemplate } from "@/lib/page-title";

// Passes the template on: the job page below titles itself ("Job 21474836").
export const metadata: Metadata = {
  title: { default: "Jobs", template: siteTitleTemplate },
};

export default async function JobsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireCurrentUserOrRedirect("/jobs");

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <Navbar />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</main>
    </div>
  );
}
