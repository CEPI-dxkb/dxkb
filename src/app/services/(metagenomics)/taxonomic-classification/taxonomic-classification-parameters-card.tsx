"use client";

import type { TaxonomicClassificationController } from "./use-taxonomic-classification-controller";
import { RequiredFormCardTitle } from "@/components/forms/required-form-components";
import { DialogInfoPopup } from "@/components/services/dialog-info-popup";
import { ServiceFormOutputFields } from "@/components/services/service-output-fields";
import { Card, CardContent } from "@/components/ui/card";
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
import { ServiceCardHeader } from "@/components/services/form-ui/service-card";
import { ServiceFieldLabel } from "@/components/services/form-ui/service-field";
import { ServiceHelpTip } from "@/components/services/form-ui/service-help-tip";
import { ServiceInfoLabel } from "@/components/services/form-ui/service-label";
import { ServiceRadioGroup } from "@/components/services/form-ui/service-radio-group";
import { ServiceSelectTrigger } from "@/components/services/form-ui/service-select";
import {
  confidenceIntervalOptions,
  hostGenomeOptions,
  type TaxonomicClassificationFormData,
} from "@/lib/forms/(metagenomics)/taxonomic-classification/taxonomic-classification-form-schema";
import {
  isAnalysisTypeSelectable,
  isHostFilteringAvailable,
} from "@/lib/forms/(metagenomics)/taxonomic-classification/taxonomic-classification-form-utils";
import {
  taxonomyClassificatioConfidenceInterval,
  taxonomyClassificationAnalysisType,
  taxonomyClassificationDatabase,
  taxonomyClassificationFilterHostReads,
  taxonomyClassificationParameters,
} from "@/lib/services/info/taxonomic-classification";

type Controller = TaxonomicClassificationController;
interface Option<TValue extends string> {
  value: TValue;
  label: string;
}

function OptionSelect<TValue extends string>({
  id,
  items,
  value,
  onChange,
  label,
  placeholder,
  disabled,
}: {
  id: string;
  items: readonly Option<TValue>[];
  value: TValue;
  onChange: (value: TValue) => void;
  label: string;
  placeholder: string;
  disabled?: boolean;
}) {
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(next) => {
        if (next != null) onChange(next);
      }}
      disabled={disabled}
    >
      <ServiceSelectTrigger id={id} aria-label={label}>
        <SelectValue placeholder={placeholder} />
      </ServiceSelectTrigger>
      <SelectContent>
        <SelectGroup>
          {items.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

function BooleanRadio({
  value,
  onChange,
  id,
  labelId,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
  id: string;
  labelId: string;
}) {
  return (
    <ServiceRadioGroup
      aria-labelledby={labelId}
      value={value ? "yes" : "no"}
      onValueChange={(next) => {
        if (next != null) onChange(next === "yes");
      }}
    >
      <div className="flex items-center gap-3">
        <RadioGroupItem value="no" id={`${id}-no`} />
        <Label htmlFor={`${id}-no`} leading="normal">
          No
        </Label>
      </div>
      <div className="flex items-center gap-3">
        <RadioGroupItem value="yes" id={`${id}-yes`} />
        <Label htmlFor={`${id}-yes`} leading="normal">
          Yes
        </Label>
      </div>
    </ServiceRadioGroup>
  );
}

export function ClassificationParametersCard({
  controller,
}: {
  controller: Controller;
}) {
  const {
    form,
    sequenceType,
    analysisTypeOptions,
    databaseOptions,
    setState,
  } = controller;
  return (
    <div className="md:col-span-12">
      <Card>
        <ServiceCardHeader>
          <RequiredFormCardTitle>
            Parameters
            <DialogInfoPopup
              title={taxonomyClassificationParameters.title}
              description={taxonomyClassificationParameters.description}
              sections={taxonomyClassificationParameters.sections}
            />
          </RequiredFormCardTitle>
        </ServiceCardHeader>
        <CardContent>
          <div className="space-y-6">
            <form.Field name="sequence_type">
              {(field) => (
                <FieldItem>
                  <ServiceInfoLabel
                    field={field}
                    id={`${field.name}-label`}
                    htmlFor={undefined}
                    info={
                      <ServiceHelpTip label="Sequencing Type">
                        Select the sequencing type according to your input
                        reads
                      </ServiceHelpTip>
                    }
                  >
                    Sequencing Type
                  </ServiceInfoLabel>
                  <ServiceRadioGroup
                    aria-labelledby={`${field.name}-label`}
                    value={field.state.value}
                    onValueChange={(value) => {
                      if (value != null) {
                        field.handleChange(
                          value as TaxonomicClassificationFormData["sequence_type"],
                        );
                      }
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <RadioGroupItem value="wgs" id="wgs" />
                      <Label htmlFor="wgs" leading="normal">
                        Whole Genome Sequencing (WGS)
                      </Label>
                    </div>
                    <div className="flex items-center gap-3">
                      <RadioGroupItem value="16s" id="16s" />
                      <Label htmlFor="16s" leading="normal">
                        16S Ribosomal RNA
                      </Label>
                    </div>
                  </ServiceRadioGroup>
                  <FieldErrors field={field} />
                </FieldItem>
              )}
            </form.Field>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <form.Field name="analysis_type">
                {(field) => (
                  <FieldItem>
                    <ServiceInfoLabel
                      field={field}
                      info={
                        <DialogInfoPopup {...taxonomyClassificationAnalysisType} />
                      }
                    >
                      Analysis Type
                    </ServiceInfoLabel>
                    <OptionSelect
                      id={field.name}
                      items={analysisTypeOptions}
                      value={field.state.value}
                      onChange={(value) => {
                        field.handleChange(value);
                      }}
                      label="Analysis Type"
                      placeholder="Select analysis type"
                      disabled={!isAnalysisTypeSelectable(sequenceType)}
                    />
                    <FieldErrors field={field} />
                  </FieldItem>
                )}
              </form.Field>
              <form.Field name="database">
                {(field) => (
                  <FieldItem>
                    <ServiceInfoLabel
                      field={field}
                      info={
                        <DialogInfoPopup {...taxonomyClassificationDatabase} />
                      }
                    >
                      Database
                    </ServiceInfoLabel>
                    <OptionSelect
                      id={field.name}
                      items={databaseOptions}
                      value={field.state.value}
                      onChange={(value) => {
                        field.handleChange(value);
                      }}
                      label="Database"
                      placeholder="Select database"
                    />
                    <FieldErrors field={field} />
                  </FieldItem>
                )}
              </form.Field>
              <form.Field name="host_genome">
                {(field) => (
                  <FieldItem>
                    <ServiceInfoLabel
                      field={field}
                      info={
                        <DialogInfoPopup
                          title={taxonomyClassificationFilterHostReads.title}
                          description={
                            taxonomyClassificationFilterHostReads.description
                          }
                        />
                      }
                    >
                      Filter Host Reads
                    </ServiceInfoLabel>
                    <OptionSelect
                      id={field.name}
                      items={hostGenomeOptions}
                      value={field.state.value}
                      onChange={(value) => {
                        field.handleChange(value);
                      }}
                      label="Filter Host Reads"
                      placeholder="Select filter option"
                      disabled={!isHostFilteringAvailable(sequenceType)}
                    />
                    <FieldErrors field={field} />
                  </FieldItem>
                )}
              </form.Field>
              <form.Field name="confidence_interval">
                {(field) => (
                  <FieldItem>
                    <ServiceInfoLabel
                      field={field}
                      info={
                        <DialogInfoPopup
                          title={taxonomyClassificatioConfidenceInterval.title}
                          description={
                            taxonomyClassificatioConfidenceInterval.description
                          }
                        />
                      }
                    >
                      Confidence Interval
                    </ServiceInfoLabel>
                    <OptionSelect
                      id={field.name}
                      items={confidenceIntervalOptions}
                      value={field.state.value}
                      onChange={(value) => {
                        field.handleChange(value);
                      }}
                      label="Confidence Interval"
                      placeholder="Select confidence interval"
                    />
                    <FieldErrors field={field} />
                  </FieldItem>
                )}
              </form.Field>
              <form.Field name="save_classified_sequences">
                {(field) => (
                  <FieldItem>
                    <ServiceFieldLabel
                      field={field}
                      id={`${field.name}-label`}
                      htmlFor={undefined}
                    >
                      Save Classified Sequences
                    </ServiceFieldLabel>
                    <BooleanRadio
                      id="classified"
                      labelId={`${field.name}-label`}
                      value={field.state.value}
                      onChange={(value) => {
                        field.handleChange(value);
                      }}
                    />
                    <FieldErrors field={field} />
                  </FieldItem>
                )}
              </form.Field>
              <form.Field name="save_unclassified_sequences">
                {(field) => (
                  <FieldItem>
                    <ServiceFieldLabel
                      field={field}
                      id={`${field.name}-label`}
                      htmlFor={undefined}
                    >
                      Save Unclassified Sequences
                    </ServiceFieldLabel>
                    <BooleanRadio
                      id="unclassified"
                      labelId={`${field.name}-label`}
                      value={field.state.value}
                      onChange={(value) => {
                        field.handleChange(value);
                      }}
                    />
                    <FieldErrors field={field} />
                  </FieldItem>
                )}
              </form.Field>
            </div>
            <ServiceFormOutputFields
              form={form}
              onOutputNameValidationChange={setState("isOutputNameValid")}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
