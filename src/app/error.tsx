"use client";

import dynamic from "next/dynamic";
import {
  type RouteErrorProps,
  ViewErrorBoundary,
} from "@/components/errors/view-error-boundary";

// Only a failed page draws the navbar and footer, and this file is in every
// route's first load (the root layout's error boundary), so both chunks load
// only when the boundary renders. Keep them behind `dynamic()`;
// `root-error-lazy-imports.test.ts` fails on a static import.
const Navbar = dynamic(() => import("@/components/navbars/navbar"));
const Footer = dynamic(() => import("@/components/footers/footer"));

// Replaces the segment's layout, so it brings the navbar and footer itself.
export default function RootError(props: RouteErrorProps) {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="mx-auto flex w-full max-w-3xl grow flex-col py-8">
        <ViewErrorBoundary
          {...props}
          title="This page could not be loaded"
          backHref="/"
          backLabel="Go to the home page"
        />
      </main>
      <Footer />
    </div>
  );
}
