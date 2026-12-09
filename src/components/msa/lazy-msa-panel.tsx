"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";

/** react-msaview, MUI, emotion and mobx load only when a viewer page mounts this. */
export const LazyMsaPanel = dynamic(() => import("./msa-panel"), {
  ssr: false,
  loading: () => <Skeleton className="size-full" />,
});
