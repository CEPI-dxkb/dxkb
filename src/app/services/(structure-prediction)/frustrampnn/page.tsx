"use client";

import { useFrustrampnnPage } from "./use-frustrampnn-page";
import { FieldErrors } from "@/components/ui/tanstack-form";
import { fieldErrorMessage } from "@/components/ui/field-error-message";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";

import { ServiceHeader } from "@/components/services/service-header";
import { serviceCatalog } from "@/lib/services/catalog";
import { DialogInfoPopup } from "@/components/services/dialog-info-popup";
import { ServiceFormOutputFields } from "@/components/services/service-output-fields";
import { RequiredFormCardTitle } from "@/components/forms/required-form-components";
import { JobParamsDialog } from "@/components/services/job-params-dialog";
import { PdbStructureSourceFields } from "@/components/services/pdb-structure-source-field";
import {
  ServiceCardContent,
  ServiceCardHeader,
  ServiceCardTitle,
} from "@/components/services/form-ui/service-card";
import { ServiceInput } from "@/components/services/form-ui/service-input";
import { ServiceLabel } from "@/components/services/form-ui/service-label";
import { ServiceSelectTrigger } from "@/components/services/form-ui/service-select";
import { ServiceFormFooter } from "@/components/services/form-ui/service-form-footer";
import { ServiceFieldItem } from "@/components/services/form-ui/service-field";

import {
  frustrampnnInfo,
  frustrampnnParametersInfo,
  frustrampnnProteinSelectionInfo,
} from "@/lib/services/info/frustrampnn";

import { frustrampnnWeightOptions } from "@/lib/forms/(structure-prediction)/frustrampnn/frustrampnn-form-schema";

export default function FrustrampnnPage() {
  const {
    form,
    isPdbIdUnknown,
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
              <PdbStructureSourceFields
                form={form}
                fileField="pdb"
                idPrefix="frustrampnn"
                sourceLabels={{
                  pdbId: "Precomputed Structures",
                  pdbFile: "Upload a PDB File",
                }}
                isPdbIdUnknown={isPdbIdUnknown}
                pdbIdPlaceholder="PDB ID, for example 1UBQ"
                filePlaceholder="Select or upload a PDB file to your workspace."
              />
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
              <ServiceFormOutputFields
                form={form}
                layout="row"
                onOutputNameValidationChange={setIsOutputNameValid}
              />
            </ServiceCardContent>
          </Card>
        </div>

        <div className="space-y-flow md:col-span-12">
          <ServiceFormFooter
            form={form}
            onReset={handleReset}
            isSubmitting={isSubmitting}
            submitDisabled={!canSubmit}
          />
        </div>
      </form>

      <JobParamsDialog {...jobParamsDialogProps} />
    </section>
  );
}
