"use client";

import { useFrustrampnnPage } from "./use-frustrampnn-page";
import { FieldItem, FieldErrors } from "@/components/ui/tanstack-form";
import { fieldErrorMessage } from "@/components/ui/field-error-message";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroupItem } from "@/components/ui/radio-group";

import { ServiceHeader } from "@/components/services/service-header";
import { serviceCatalog } from "@/lib/services/catalog";
import { DialogInfoPopup } from "@/components/services/dialog-info-popup";
import { ServiceOutputFields } from "@/components/services/service-output-fields";
import { RequiredFormCardTitle } from "@/components/forms/required-form-components";
import { WorkspaceObjectSelector } from "@/components/workspace/workspace-object-selector";
import { JobParamsDialog } from "@/components/services/job-params-dialog";
import { RcsbEntryIdInput } from "@/components/services/rcsb-entry-id-input";
import {
  ServiceCardContent,
  ServiceCardHeader,
  ServiceCardTitle,
} from "@/components/services/form-ui/service-card";
import { ServiceInput } from "@/components/services/form-ui/service-input";
import { ServiceLabel } from "@/components/services/form-ui/service-label";
import { ServiceRadioGroup } from "@/components/services/form-ui/service-radio-group";
import { ServiceSelectTrigger } from "@/components/services/form-ui/service-select";
import { ServiceFormFooter } from "@/components/services/form-ui/service-form-footer";
import { ServiceFieldItem } from "@/components/services/form-ui/service-field";

import {
  frustrampnnInfo,
  frustrampnnParametersInfo,
  frustrampnnProteinSelectionInfo,
} from "@/lib/services/info/frustrampnn";

import {
  frustrampnnWeightOptions,
  pdbSourceSchema,
} from "@/lib/forms/(structure-prediction)/frustrampnn/frustrampnn-form-schema";

import type { WorkspaceObject } from "@/lib/services/workspace/types";

export default function FrustrampnnPage() {
  const {
    form,
    pdbSource,
    isPdbIdUnknown,
    handlePdbSourceChange,
    handleReset,
    setIsOutputNameValid,
    isSubmitting,
    jobParamsDialogProps,
    canSubmit,
  } = useFrustrampnnPage();

  return (
    <section>
      <ServiceHeader
        {...serviceCatalog.frustrampnn}
        infoPopupTitle={frustrampnnInfo.title}
        infoPopupDescription={frustrampnnInfo.description}
        quickReferenceGuide="https://www.dxkb.org/docs/quick_references/services/frustraMPNN_service.html"
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
        className="grid grid-cols-1 gap-flow md:grid-cols-12"
      >
        <div className="md:col-span-12">
          <Card>
            <ServiceCardHeader>
              <RequiredFormCardTitle>
                Protein Selection
                <DialogInfoPopup
                  title={frustrampnnProteinSelectionInfo.title}
                  description={frustrampnnProteinSelectionInfo.description}
                  sections={frustrampnnProteinSelectionInfo.sections}
                />
              </RequiredFormCardTitle>
            </ServiceCardHeader>
            <ServiceCardContent>
              <form.Field name="pdb_source">
                {(field) => (
                  <FieldItem>
                    <ServiceRadioGroup
                      value={field.state.value}
                      onValueChange={(value) => {
                        const source = pdbSourceSchema.safeParse(value);
                        if (source.success) handlePdbSourceChange(source.data);
                      }}
                    >
                      <div className="service-radio-group-item">
                        <RadioGroupItem
                          value="pdb_id"
                          id="frustrampnn-pdb-id-source"
                        />
                        <Label htmlFor="frustrampnn-pdb-id-source">
                          Precomputed Structures
                        </Label>
                      </div>
                      <div className="service-radio-group-item">
                        <RadioGroupItem
                          value="pdb_file"
                          id="frustrampnn-pdb-file-source"
                        />
                        <Label htmlFor="frustrampnn-pdb-file-source">
                          Upload a PDB File
                        </Label>
                      </div>
                    </ServiceRadioGroup>
                    <FieldErrors field={field} />
                  </FieldItem>
                )}
              </form.Field>

              {pdbSource === "pdb_id" && (
                <form.Field name="pdb_id">
                  {(field) => {
                    const error =
                      fieldErrorMessage(field) ??
                      (isPdbIdUnknown
                        ? "Invalid PDB ID: it is not in the RCSB entry list."
                        : null);
                    return (
                      <FieldItem className="mt-4">
                        <ServiceLabel htmlFor="frustrampnn-pdb-id">
                          PDB ID
                        </ServiceLabel>
                        <div className="w-full md:w-1/2">
                          <RcsbEntryIdInput
                            id="frustrampnn-pdb-id"
                            label="PDB ID"
                            placeholder="PDB ID, for example 1UBQ"
                            value={field.state.value}
                            onValueChange={field.handleChange}
                            onBlur={() => {
                              field.handleChange(
                                field.state.value.trim().toUpperCase(),
                              );
                              field.handleBlur();
                            }}
                            invalid={error !== null}
                            describedBy={`frustrampnn-pdb-id-hint${error ? " frustrampnn-pdb-id-error" : ""}`}
                          />
                        </div>
                        <p
                          id="frustrampnn-pdb-id-hint"
                          className="text-xs text-muted-foreground"
                        >
                          A 4-character RCSB Protein Data Bank ID. Pick one
                          from the list, or type to narrow it; Page Up and Page
                          Down change pages.
                        </p>
                        {error && (
                          <p
                            id="frustrampnn-pdb-id-error"
                            className="text-sm text-destructive"
                          >
                            {error}
                          </p>
                        )}
                      </FieldItem>
                    );
                  }}
                </form.Field>
              )}

              {pdbSource === "pdb_file" && (
                <form.Field name="pdb">
                  {(field) => (
                    <FieldItem className="mt-4">
                      <WorkspaceObjectSelector
                        preset="pdb"
                        placeholder="Select or upload a PDB file to your workspace."
                        value={field.state.value}
                        invalid={fieldErrorMessage(field) !== null}
                        onObjectSelect={(object: WorkspaceObject) => {
                          field.handleChange(object.path);
                        }}
                      />
                      <FieldErrors field={field} />
                    </FieldItem>
                  )}
                </form.Field>
              )}
            </ServiceCardContent>
          </Card>
        </div>

        <div className="md:col-span-12">
          <Card>
            <ServiceCardHeader>
              <ServiceCardTitle>
                Parameters
                <DialogInfoPopup
                  title={frustrampnnParametersInfo.title}
                  description={frustrampnnParametersInfo.description}
                  sections={frustrampnnParametersInfo.sections}
                />
              </ServiceCardTitle>
            </ServiceCardHeader>

            <ServiceCardContent>
              <div className="service-card-row">
                <form.Field name="weights">
                  {(field) => (
                    <ServiceFieldItem>
                      <ServiceLabel>Weights</ServiceLabel>
                      <Select
                        items={frustrampnnWeightOptions}
                        value={field.state.value}
                        onValueChange={(value) => {
                          if (value != null) field.handleChange(value);
                        }}
                      >
                        <ServiceSelectTrigger aria-label="Weights">
                          <SelectValue />
                        </ServiceSelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {frustrampnnWeightOptions.map((option) => (
                              <SelectItem
                                key={option.value}
                                value={option.value}
                              >
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      <FieldErrors field={field} />
                    </ServiceFieldItem>
                  )}
                </form.Field>

                <form.Field name="chains">
                  {(field) => (
                    <ServiceFieldItem>
                      <ServiceLabel htmlFor="frustrampnn-chains">
                        Chains
                      </ServiceLabel>
                      <ServiceInput
                        id="frustrampnn-chains"
                        value={field.state.value}
                        onChange={(e) => {
                          field.handleChange(e.target.value);
                        }}
                        onBlur={field.handleBlur}
                        aria-describedby="frustrampnn-chains-help"
                        aria-invalid={
                          Boolean(fieldErrorMessage(field)) || undefined
                        }
                      />
                      <p
                        id="frustrampnn-chains-help"
                        className="text-sm text-muted-foreground"
                      >
                        Space-separated chain IDs. Leave empty for all chains.
                      </p>
                      <FieldErrors field={field} />
                    </ServiceFieldItem>
                  )}
                </form.Field>
              </div>
            </ServiceCardContent>
          </Card>
        </div>

        <div className="md:col-span-12">
          <Card>
            <ServiceCardHeader>
              <ServiceCardTitle>Output</ServiceCardTitle>
            </ServiceCardHeader>

            <ServiceCardContent>
              <form.Field name="output_path">
                {(outputPathField) => (
                  <form.Field name="output_file">
                    {(outputNameField) => (
                      <ServiceOutputFields
                        layout="row"
                        outputPath={{
                          value: outputPathField.state.value,
                          onChange: outputPathField.handleChange,
                          errors: <FieldErrors field={outputPathField} />,
                        }}
                        outputName={{
                          value: outputNameField.state.value,
                          onChange: outputNameField.handleChange,
                          errors: <FieldErrors field={outputNameField} />,
                        }}
                        onOutputNameValidationChange={setIsOutputNameValid}
                      />
                    )}
                  </form.Field>
                )}
              </form.Field>
            </ServiceCardContent>
          </Card>
        </div>

        <div className="space-y-flow md:col-span-12">
          <ServiceFormFooter
            form={form}
            onReset={handleReset}
            isSubmitting={isSubmitting}
            submitDisabled={!canSubmit}
            spinnerClassName="mr-2 size-4"
          />
        </div>
      </form>

      <JobParamsDialog {...jobParamsDialogProps} />
    </section>
  );
}
