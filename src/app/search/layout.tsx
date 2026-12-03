import Navbar from "@/components/navbars/navbar";
import { Suspense } from "react";

/**
 * A fixed frame like the organisms layout (`h-dvh overflow-hidden`), so the
 * document never scrolls, not even by the mobile Safari toolbar height. The
 * All Data Types results scroll inside their own root; `main` scrolls only
 * the short prompt and unsupported-type pages on a very small screen.
 */
export default function SearchLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <Navbar />
      <main className="flex min-h-0 flex-1 flex-col overflow-auto">
        <Suspense fallback={<div>Loading...</div>}>{children}</Suspense>
      </main>
    </div>
  );
}
