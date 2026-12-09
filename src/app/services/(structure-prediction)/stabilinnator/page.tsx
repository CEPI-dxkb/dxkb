"use client";

import { useStabilinnatorPage } from "./use-stabilinnator-page";
import { FieldItem, FieldErrors } from "@/components/ui/tanstack-form";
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
import { ServiceOutputFields } from "@/components/services/service-output-fields";
import { RequiredFormCardTitle } from "@/components/forms/required-form-components";
import { WorkspaceObjectSelector } from "@/components/workspace/workspace-object-selector";
import { JobParamsDialog } from "@/components/services/job-params-dialog";
import {
  ServiceCardContent,
  ServiceCardHeader,
  ServiceCardTitle,
} from "@/components/services/form-ui/service-card";
import { ServiceFieldLabel } from "@/components/services/form-ui/service-field";
import { ServiceLabel } from "@/components/services/form-ui/service-label";
import { ServiceSelectTrigger } from "@/components/services/form-ui/service-select";
import { ServiceFormFooter } from "@/components/services/form-ui/service-form-footer";

import {
  stabilinnatorAnalysisInfo,
  stabilinnatorInfo,
  stabilinnatorInputInfo,
} from "@/lib/services/info/stabilinnator";
import {
  stabilinnatorAnalysisTypeOptions,
  stabilinnatorThemeOptions,
} from "@/lib/forms/(structure-prediction)/stabilinnator/stabilinnator-form-utils";
import {
  stabilinnatorAnalysisTypeSchema,
  stabilinnatorThemeSchema,
} from "@/lib/forms/(structure-prediction)/stabilinnator/stabilinnator-form-schema";

import type { WorkspaceObject } from "@/lib/services/workspace/types";

const quickReference =
  "https://www.bv-brc.org/docs/quick_references/services/stabilinnator_service.html";
const tutorial =
  "https://www.bv-brc.org/docs/tutorial/stabilinnator/stabilinnator.html";

export default function StabilinnatorPage() {
  const {
    form,
    handleReset,
    setIsOutputNameValid,
    isSubmitting,
    jobParamsDialogProps,
    canSubmit,
  } = useStabilinnatorPage();

  return (
    <section>
      <ServiceHeader
        {...serviceCatalog.stabilinnator}
        infoPopupTitle={stabilinnatorInfo.title}
        infoPopupDescription={stabilinnatorInfo.description}
        quickReferenceGuide={quickReference}
        tutorial={tutorial}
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
                Input Structure
                <DialogInfoPopup
                  title={stabilinnatorInputInfo.title}
                  description={stabilinnatorInputInfo.description}
                />
              </RequiredFormCardTitle>
            </ServiceCardHeader>
            <ServiceCardContent>
              <form.Field name="input_file">
                {(field) => (
                  <FieldItem>
                    <ServiceFieldLabel field={field}>
                      Protein Structure
                    </ServiceFieldLabel>
                    <WorkspaceObjectSelector
                      id={field.name}
                      preset="pdb"
                      placeholder="Select or upload a PDB structure in your workspace."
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
            </ServiceCardContent>
          </Card>
        </div>

        <div className="md:col-span-12">
          <Card>
            <ServiceCardHeader>
              <ServiceCardTitle>
                Analysis
                <DialogInfoPopup
                  title={stabilinnatorAnalysisInfo.title}
                  description={stabilinnatorAnalysisInfo.description}
                />
              </ServiceCardTitle>
            </ServiceCardHeader>
            <ServiceCardContent>
              <form.Field name="analysis_type">
                {(field) => (
                  <FieldItem>
                    <ServiceLabel>Analysis Type</ServiceLabel>
                    <Select
                      items={stabilinnatorAnalysisTypeOptions}
                      value={field.state.value}
                      onValueChange={(value) => {
                        const parsed =
                          stabilinnatorAnalysisTypeSchema.safeParse(value);
                        if (parsed.success) field.handleChange(parsed.data);
                      }}
                    >
                      <ServiceSelectTrigger
                        aria-label="Analysis Type"
                        aria-describedby="stabilinnator-analysis-help"
                      >
                        <SelectValue placeholder="Select analysis type" />
                      </ServiceSelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {stabilinnatorAnalysisTypeOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <p
                      id="stabilinnator-analysis-help"
                      className="text-xs text-muted-foreground"
                    >
                      {
                        stabilinnatorAnalysisTypeOptions.find(
                          (option) => option.value === field.state.value,
                        )?.help
                      }
                    </p>
                    <FieldErrors field={field} />
                  </FieldItem>
                )}
              </form.Field>
            </ServiceCardContent>
          </Card>
        </div>

        <div className="md:col-span-12">
          <Card>
            <ServiceCardHeader>
              <ServiceCardTitle>Output</ServiceCardTitle>
            </ServiceCardHeader>
            <ServiceCardContent className="space-y-6">
              <form.Field name="theme">
                {(field) => (
                  <FieldItem>
                    <ServiceLabel>Report Theme</ServiceLabel>
                    <Select
                      items={stabilinnatorThemeOptions}
                      value={field.state.value}
                      onValueChange={(value) => {
                        const parsed = stabilinnatorThemeSchema.safeParse(value);
                        if (parsed.success) field.handleChange(parsed.data);
                      }}
                    >
                      <ServiceSelectTrigger aria-label="Report Theme">
                        <SelectValue placeholder="Select report theme" />
                      </ServiceSelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {stabilinnatorThemeOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FieldErrors field={field} />
                  </FieldItem>
                )}
              </form.Field>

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
                          invalid: fieldErrorMessage(outputPathField) !== null,
                        }}
                        outputName={{
                          value: outputNameField.state.value,
                          onChange: outputNameField.handleChange,
                          errors: <FieldErrors field={outputNameField} />,
                          invalid: fieldErrorMessage(outputNameField) !== null,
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
