"use client";

import { Card } from "@/components/ui/card";
import SelectedItemsTable from "@/components/services/selected-items-table";
import {
  ServiceCardContent,
  ServiceCardDescription,
  ServiceCardHeader,
  ServiceCardTitle,
} from "@/components/services/form-ui/service-card";
import { ServiceHelpTip } from "@/components/services/form-ui/service-help-tip";
import type { VariationAnalysisController } from "./use-variation-analysis-form";

export function SelectedLibrariesSection({
  controller,
  className,
}: {
  controller: VariationAnalysisController;
  className: string;
}) {
  const { selectedLibraries, removeLibrary } = controller;
  return (
    <div className={className}>
      <Card className="h-full">
        <ServiceCardHeader>
          <ServiceCardTitle>
            Selected Libraries
            <ServiceHelpTip label="Selected Libraries">
              Files selected for analysis
            </ServiceHelpTip>
          </ServiceCardTitle>
          <ServiceCardDescription>
            Place read files here using the arrow buttons.
          </ServiceCardDescription>
        </ServiceCardHeader>
        <ServiceCardContent>
          <SelectedItemsTable
            items={selectedLibraries.map((library) => ({
              id: library.id,
              name: library.name,
              type: library.type,
            }))}
            onRemove={removeLibrary}
            className="max-h-84 overflow-y-auto"
          />
        </ServiceCardContent>
      </Card>
    </div>
  );
}
