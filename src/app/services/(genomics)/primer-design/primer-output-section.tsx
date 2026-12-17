"use client";

import { Card } from "@/components/ui/card";
import { ServiceFormOutputFields } from "@/components/services/service-output-fields";
import {
  ServiceCardContent,
  ServiceCardHeader,
  ServiceCardTitle,
} from "@/components/services/form-ui/service-card";
import type { PrimerDesignController } from "./use-primer-design-form";

export function PrimerOutputSection({
  controller,
}: {
  controller: PrimerDesignController;
}) {
  const { form, setIsOutputNameValid } = controller;
  return (
    <Card>
      <ServiceCardHeader>
        <ServiceCardTitle>Output</ServiceCardTitle>
      </ServiceCardHeader>
      <ServiceCardContent>
        <ServiceFormOutputFields
          form={form}
          className="space-y-6"
          onOutputNameValidationChange={setIsOutputNameValid}
        />
      </ServiceCardContent>
    </Card>
  );
}
