import type { Metadata } from "next";
import { Suspense } from "react";
import {
  parseExperimentCollectionState,
  parseExperimentCollectionTab,
} from "@/lib/experiment-view";
import type { SearchParamsRecord } from "@/lib/views/rql";
import { ExperimentCollection } from "./experiment-collection";
import ExperimentLoading from "./loading";

export const metadata: Metadata = {
  title: "Experiments",
};

export default async function ExperimentCollectionPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const params = await searchParams;
  const state = parseExperimentCollectionState(params);
  const activeTab = parseExperimentCollectionTab(params.tab);
  return (
    <Suspense fallback={<ExperimentLoading />}>
      <ExperimentCollection
        initialState={state}
        activeTab={activeTab}
      />
    </Suspense>
  );
}
