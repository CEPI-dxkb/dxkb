"use client";

import { VaxpipePipeline } from "./components/vaxpipe-pipeline";
import { useVaxpipePage } from "./use-vaxpipe-page";

export default function VaxpipePage() {
  const page = useVaxpipePage();
  return <VaxpipePipeline page={page} />;
}
