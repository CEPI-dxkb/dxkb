"use client";

import type { MobileElementDetectionController } from "./use-mobile-element-detection-controller";
import { RequiredFormCardTitle } from "@/components/forms/required-form-components";
import { DialogInfoPopup } from "@/components/services/dialog-info-popup";
import { ReadLibraryInputSection } from "@/components/services/read-library-input-section";
import { SelectedLibrariesCard } from "@/components/services/selected-libraries-card";
import SraRunAccessionWithValidation from "@/components/services/sra-run-accession-with-validation";
import { WorkspaceObjectSelector } from "@/components/workspace/workspace-object-selector";
import { Card } from "@/components/ui/card";
import { fieldErrorMessage } from "@/components/ui/field-error-message";
import { Label } from "@/components/ui/label";
import { RadioGroupItem } from "@/components/ui/radio-group";
import { FieldErrors, FieldItem } from "@/components/ui/tanstack-form";
import {
  ServiceCardContent,
  ServiceCardHeader,
} from "@/components/services/form-ui/service-card";
import { ServiceFieldLabel } from "@/components/services/form-ui/service-field";
import { ServiceRadioGroup } from "@/components/services/form-ui/service-radio-group";
import { mobileElementInputTypeOptions } from "@/lib/forms/(metagenomics)/mobile-element-detection/mobile-element-detection-form-utils";
import { mobileElementDetectionInputConfigInfo } from "@/lib/services/info/mobile-element-detection";
import type { WorkspaceObject } from "@/lib/services/workspace/types";

type Controller = MobileElementDetectionController;

/** Contigs or Reads. The swap only sets `input_type`: each mode keeps its picks for a switch back. */
export function InputTypeCard({ controller }: { controller: Controller }) {
  return (
    <div className="md:col-span-12">
      <Card>
        <ServiceCardHeader>
          <RequiredFormCardTitle>
            Input Type
            <DialogInfoPopup
              title={mobileElementDetectionInputConfigInfo.title}
              description={mobileElementDetectionInputConfigInfo.description}
              sections={mobileElementDetectionInputConfigInfo.sections}
            />
          </RequiredFormCardTitle>
        </ServiceCardHeader>
        <ServiceCardContent>
          <controller.form.Field name="input_type">
            {(field) => (
              <FieldItem>
                <ServiceRadioGroup
                  aria-label="Input type"
                  value={field.state.value}
                  onValueChange={(value) => {
                    const option = mobileElementInputTypeOptions.find(
                      (item) => item.value === value,
                    );
                    if (option) field.handleChange(option.value);
                  }}
                >
                  {mobileElementInputTypeOptions.map((option) => (
                    <div key={option.value} className="flex items-center gap-3">
                      <RadioGroupItem
                        value={option.value}
                        id={`input_type_${option.value}`}
                      />
                      <Label htmlFor={`input_type_${option.value}`}>
                        {option.label}
                      </Label>
                    </div>
                  ))}
                </ServiceRadioGroup>
                <FieldErrors field={field} />
              </FieldItem>
            )}
          </controller.form.Field>
        </ServiceCardContent>
      </Card>
    </div>
  );
}

export function ContigsCard({ controller }: { controller: Controller }) {
  return (
    <div className="md:col-span-12">
      <Card>
        <ServiceCardHeader>
          <RequiredFormCardTitle>Input File</RequiredFormCardTitle>
        </ServiceCardHeader>
        <ServiceCardContent>
          <controller.form.Field name="input_file">
            {(field) => (
              <FieldItem>
                <ServiceFieldLabel field={field}>Contigs</ServiceFieldLabel>
                <WorkspaceObjectSelector
                  id={field.name}
                  preset="contigs"
                  placeholder="Select FASTA file"
                  value={field.state.value}
                  invalid={fieldErrorMessage(field) !== null}
                  onSelectedObjectChange={(object: WorkspaceObject | null) => {
                    field.handleChange(object?.path ?? "");
                  }}
                />
                <FieldErrors field={field} />
              </FieldItem>
            )}
          </controller.form.Field>
        </ServiceCardContent>
      </Card>
    </div>
  );
}

export function ReadsInputCards({ controller }: { controller: Controller }) {
  const { state, dispatch, selectedLibraries } = controller;
  return (
    <>
      <div className="md:col-span-7">
        <Card className="h-full">
          <ServiceCardHeader>
            <RequiredFormCardTitle>Input Libraries</RequiredFormCardTitle>
          </ServiceCardHeader>
          <ServiceCardContent className="space-y-6">
            <ReadLibraryInputSection
              pairedRead1={state.pairedRead1}
              pairedRead2={state.pairedRead2}
              singleRead={state.singleRead}
              onPairedRead1Change={(value) => {
                dispatch({ type: "set-read", read: "pairedRead1", value });
              }}
              onPairedRead2Change={(value) => {
                dispatch({ type: "set-read", read: "pairedRead2", value });
              }}
              onSingleReadChange={(value) => {
                dispatch({ type: "set-read", read: "singleRead", value });
              }}
              onAddPairedLibrary={controller.addPaired}
              onAddSingleLibrary={controller.addSingle}
            />
            <SraRunAccessionWithValidation
              key={state.sraResetKey}
              title="SRA Run Accession"
              placeholder="SRR..."
              selectedLibraries={selectedLibraries}
              setSelectedLibraries={controller.setLibraries}
              allowDuplicates={false}
            />
            <controller.form.Field name="paired_end_libs">
              {(field) => <FieldErrors field={field} />}
            </controller.form.Field>
          </ServiceCardContent>
        </Card>
      </div>
      <div className="md:col-span-5">
        <SelectedLibrariesCard
          items={selectedLibraries}
          onRemove={controller.removeLibrary}
        />
      </div>
    </>
  );
}
