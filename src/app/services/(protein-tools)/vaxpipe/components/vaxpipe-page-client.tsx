"use client";

import { VaxpipePipeline } from "./vaxpipe-pipeline";
import { useVaxpipePage } from "../use-vaxpipe-page";

export function VaxpipePageClient() {
  const page = useVaxpipePage();
  return <VaxpipePipeline page={page} />;
}
