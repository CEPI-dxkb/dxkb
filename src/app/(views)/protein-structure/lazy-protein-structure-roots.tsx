"use client";

import dynamic from "next/dynamic";
import ProteinStructureLoading from "./loading";

/**
 * The page is a Server Component, where `next/dynamic` does not split and Turbopack puts every
 * Client Component the server graph imports into the route's chunk group. So the page reaches the
 * collection and the member view only through these wrappers, which load the one the request's
 * mode asks for (`lazy-tab-roots-imports.test.ts` guards this). The skeleton is the route's own
 * `loading.tsx`, so the page does not change shape when the chunk lands.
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
