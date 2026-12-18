"use client";

import type { ReactFormExtendedApi } from "@tanstack/react-form";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { FieldErrors, FieldItem } from "@/components/ui/tanstack-form";
import { DialogInfoPopup } from "@/components/services/dialog-info-popup";
import { TreeMetadataOptions } from "@/components/services/tree-metadata-options";
import { TreeThresholdSelect } from "@/components/services/tree-threshold-select";
import { ServiceFormOutputFields } from "@/components/services/service-output-fields";
import { RequiredFormCardTitle } from "@/components/forms/required-form-components";
import {
  ServiceCardContent,
  ServiceCardHeader,
} from "@/components/services/form-ui/service-card";
import { ServiceRadioGroup } from "@/components/services/form-ui/service-radio-group";
import { ServiceRequiredLabel } from "@/components/services/form-ui/service-required-label";
import { ServiceSelectTrigger } from "@/components/services/form-ui/service-select";
import type { GeneTreeFormBase } from "@/lib/forms/gene-tree/gene-tree-shared";
import type {
  MetadataField,
  MetadataFieldSection,
} from "@/lib/forms/genome-metadata-fields";
import {
  phylogeneticTreeAlignmentParameters,
  phylogeneticTreeTreeParameters,
} from "@/lib/services/info/phylogenetic-tree";

type GeneTreeForm = ReactFormExtendedApi<
  GeneTreeFormBase,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  unknown
>;

// `ReactFormExtendedApi` is invariant in its generics, so no service form is assignable to
// `GeneTreeForm`; the parameter checks the field types, which the cast relies on.
function asGeneTreeForm(form: {
  state: { values: GeneTreeFormBase };
}): GeneTreeForm {
  return form as unknown as GeneTreeForm;
}

export function GeneTreeParameters({
  form: serviceForm,
  modelOptions,
  setIsOutputNameValid,
}: {
  form: { state: { values: GeneTreeFormBase } };
  modelOptions: readonly { value: string; label: string }[];
  setIsOutputNameValid: (valid: boolean) => void;
}) {
  const form = asGeneTreeForm(serviceForm);
  return (
    <div className="space-y-4">
      <Card>
        <ServiceCardHeader>
          <RequiredFormCardTitle>
            Alignment Parameters
            <DialogInfoPopup {...phylogeneticTreeAlignmentParameters} />
          </RequiredFormCardTitle>
        </ServiceCardHeader>
        <ServiceCardContent>
          <div className="space-y-4">
            <ThresholdField
              form={form}
              name="trim_threshold"
              label="Trim Ends of Alignment Threshold"
              ariaLabel="Trim ends of alignment threshold"
            />
            <ThresholdField
              form={form}
              name="gap_threshold"
              label="Remove Gappy Sequences Threshold"
              ariaLabel="Remove gappy sequences threshold"
            />
          </div>
        </ServiceCardContent>
      </Card>
      <Card>
        <ServiceCardHeader>
          <RequiredFormCardTitle>
            Tree Parameters
            <DialogInfoPopup {...phylogeneticTreeTreeParameters} />
          </RequiredFormCardTitle>
        </ServiceCardHeader>
        <ServiceCardContent>
          <div className="space-y-4">
            <form.Field name="recipe">
              {(field) => (
                <FieldItem>
                  <ServiceRadioGroup
                    value={field.state.value}
                    onValueChange={(value) => {
                      if (value != null) {
                        field.handleChange(value as GeneTreeFormBase["recipe"]);
                      }
                    }}
                  >
                    {(["RAxML", "PhyML", "FastTree"] as const).map((recipe) => (
                      <div key={recipe} className="flex items-center gap-3">
                        <RadioGroupItem
                          value={recipe}
                          id={recipe.toLowerCase()}
                        />
                        <Label htmlFor={recipe.toLowerCase()}>{recipe}</Label>
                      </div>
                    ))}
                  </ServiceRadioGroup>
                  <FieldErrors field={field} />
                </FieldItem>
              )}
            </form.Field>
            <form.Field name="substitution_model">
              {(field) => (
                <FieldItem>
                  <ServiceRequiredLabel>Model</ServiceRequiredLabel>
                  <Select
                    items={modelOptions}
                    value={field.state.value}
                    onValueChange={(value) => {
                      if (value != null) field.handleChange(value);
                    }}
                  >
                    <ServiceSelectTrigger
                      id="model"
                      aria-label="Substitution model"
                    >
                      <SelectValue placeholder="Select" />
                    </ServiceSelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {modelOptions.map((model) => (
                          <SelectItem key={model.value} value={model.value}>
                            {model.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <FieldErrors field={field} />
                </FieldItem>
              )}
            </form.Field>
            <ServiceFormOutputFields
              form={form}
              onOutputNameValidationChange={setIsOutputNameValid}
            />
          </div>
        </ServiceCardContent>
      </Card>
    </div>
  );
}

function ThresholdField({
  form,
  name,
  label,
  ariaLabel,
}: {
  form: GeneTreeForm;
  name: "trim_threshold" | "gap_threshold";
  label: string;
  ariaLabel: string;
}) {
  return (
    <form.Field name={name}>
      {(field) => (
        <FieldItem>
          <TreeThresholdSelect
            label={<ServiceRequiredLabel>{label}</ServiceRequiredLabel>}
            ariaLabel={ariaLabel}
            value={field.state.value}
            onValueChange={field.handleChange}
          />
          <FieldErrors field={field} />
        </FieldItem>
      )}
    </form.Field>
  );
}

interface GeneTreeMetadataController {
  showAdvanced: boolean;
  setShowAdvanced: (open: boolean) => void;
  metadataSections: MetadataFieldSection[];
  selectedMetadataField: string;
  handleMetadataSelection: (fieldId: string) => void;
  addMetadataField: () => void;
  selectedMetadataFields: MetadataField[];
  removeMetadataField: (fieldId: string) => void;
}

export function GeneTreeMetadata({
  controller,
}: {
  controller: GeneTreeMetadataController;
}) {
  return (
    <TreeMetadataOptions
      open={controller.showAdvanced}
      onOpenChange={controller.setShowAdvanced}
      sections={controller.metadataSections}
      selectedField={controller.selectedMetadataField}
      onSelectField={controller.handleMetadataSelection}
      onAdd={controller.addMetadataField}
      fields={controller.selectedMetadataFields}
      onRemove={controller.removeMetadataField}
    />
  );
}
