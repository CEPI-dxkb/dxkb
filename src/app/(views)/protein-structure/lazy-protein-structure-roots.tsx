"use client";

import dynamic from "next/dynamic";
import ProteinStructureLoading from "./loading";

/**
 * The page is a Server Component, where `next/dynamic` does not split, so it reaches
 * the collection and the member view only through these wrappers
 * (`lazy-tab-roots-imports.test.ts` guards this). The skeleton is the route's
 * `loading.tsx`, so nothing shifts when the chunk lands.
 */
export const LazyProteinStructureCollection = dynamic(
  () =>
    import("./protein-structure-collection").then(
      (module) => module.ProteinStructureCollection,
    ),
  { loading: ProteinStructureLoading },
);

export const LazyProteinStructureMember = dynamic(
  () =>
    import("./protein-structure-member").then(
      (module) => module.ProteinStructureMember,
    ),
  { loading: ProteinStructureLoading },
);
