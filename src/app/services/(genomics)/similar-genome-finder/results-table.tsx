"use client";

import { DataTable } from "@/components/shared/data-table";
import { useGridDensity } from "@/components/shared/grid/use-grid-density";
import type { SimilarGenomeFinderController } from "./use-similar-genome-finder-form";

const columns = [
  { id: "genome_id", label: "Genome ID" },
  { id: "genome_name", label: "Genome Name", valueHref: "/genome/{genome_id}" },
  { id: "organism_name", label: "Organism" },
  { id: "genome_status", label: "Genome Status" },
  { id: "genome_quality", label: "Genome Quality" },
  { id: "distance", label: "Distance" },
  { id: "pvalue", label: "P Value" },
  { id: "counts", label: "K-mer Counts" },
] as const;

interface ResultsTableProps {
  results: SimilarGenomeFinderController["results"];
  isSubmitting: boolean;
}

export function ResultsTable({ results, isSubmitting }: ResultsTableProps) {
  const [density] = useGridDensity();
  return (
    <DataTable
      id="similar-genome-finder-results"
      density={density}
      data={results as unknown as Record<string, unknown>[]}
      columns={[...columns]}
      totalItems={results.length}
      resource="similar-genome-finder-results"
      isLoading={isSubmitting}
    />
  );
}
