"use client";

import { Info } from "lucide-react";
import { RetryAlert } from "@/components/errors/retry-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import {
  ServiceCardContent,
  ServiceCardHeader,
  ServiceCardTitle,
} from "@/components/services/form-ui/service-card";
import { LazyResultsTable } from "./lazy-results-table";
import type { SimilarGenomeFinderController } from "./use-similar-genome-finder-form";

export function ResultsSection({
  controller,
}: {
  controller: SimilarGenomeFinderController;
}) {
  const {
    results,
    isSubmitting,
    hasSearched,
    searchError,
    genomeDetailsError,
    retrySearch,
  } = controller;
  return (
    <div className="mt-flow">
      <Card>
        <ServiceCardHeader>
          <ServiceCardTitle>Results</ServiceCardTitle>
        </ServiceCardHeader>
        <ServiceCardContent>
          {searchError ? (
            <RetryAlert
              title="Search failed"
              message={searchError}
              onRetry={retrySearch}
            />
          ) : !hasSearched ? (
            <p className="text-sm text-muted-foreground">
              Run a search to see similar genomes.
            </p>
          ) : (
            <>
              {genomeDetailsError ? (
                <Alert className="mb-4">
                  <Info aria-hidden="true" />
                  <AlertTitle>Genome names could not be loaded</AlertTitle>
                  <AlertDescription>
                    <p>{genomeDetailsError}</p>
                  </AlertDescription>
                </Alert>
              ) : null}
              <LazyResultsTable
                results={results}
                isSubmitting={isSubmitting}
              />
            </>
          )}
        </ServiceCardContent>
      </Card>
    </div>
  );
}
