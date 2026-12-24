"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";

/** The date-picker calendar in its own chunk, loaded when a popup first draws it. */
export const LazyCalendar = dynamic(
  () => import("@/components/ui/calendar").then((module) => module.Calendar),
  {
    ssr: false,
    loading: () => (
      <div role="status" aria-label="Loading calendar" className="p-3">
        <Skeleton className="size-64" />
      </div>
    ),
  },
);
