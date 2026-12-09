"use client";

import { GenomadOptions } from "./genomad-options";
import type { MobileElementDetectionController } from "./use-mobile-element-detection-controller";
import { DialogInfoPopup } from "@/components/services/dialog-info-popup";
import {
  AssemblyAdvancedOptions,
  AssemblyRecipeField,
  asAssemblyParamsForm,
} from "@/components/services/assembly/assembly-advanced-options";
import { ServiceOutputFields } from "@/components/services/service-output-fields";
import { Card } from "@/components/ui/card";
import { fieldErrorMessage } from "@/components/ui/field-error-message";
import { FieldErrors } from "@/components/ui/tanstack-form";
import {
  ServiceCardContent,
  ServiceCardHeader,
  ServiceCardTitle,
} from "@/components/services/form-ui/service-card";
import { mobileElementRecipes } from "@/lib/forms/(metagenomics)/mobile-element-detection/mobile-element-detection-form-utils";
import {
  mobileElementDetectionAssemblyStrategyInfo,
  mobileElementDetectionOutputInfo,
  mobileElementDetectionThresholdsInfo,
} from "@/lib/services/info/mobile-element-detection";

type Controller = MobileElementDetectionController;

/** Reads mode only: the assembly strategy and Advanced Options, geNomad group last. */
export function AssemblyParametersCard({ controller }: { controller: Controller }) {
  const { form, assemblyState, dispatch } = controller;
  const paramsForm = asAssemblyParamsForm(form);
  return (
    <div className="md:col-span-12">
      <Card>
        <ServiceCardHeader>
          <ServiceCardTitle>
            {mobileElementDetectionAssemblyStrategyInfo.title}
            <DialogInfoPopup
              title={mobileElementDetectionAssemblyStrategyInfo.title}
              description={mobileElementDetectionAssemblyStrategyInfo.description}
              sections={mobileElementDetectionAssemblyStrategyInfo.sections}
            />
          </ServiceCardTitle>
        </ServiceCardHeader>
        <ServiceCardContent>
          <div className="space-y-6">
            <AssemblyRecipeField form={paramsForm} recipes={mobileElementRecipes} />
            <AssemblyAdvancedOptions
              form={paramsForm}
              state={assemblyState}
              dispatch={dispatch}
              showMaxBases
              thresholdsInfo={mobileElementDetectionThresholdsInfo}
            >
              <GenomadOptions form={form} />
            </AssemblyAdvancedOptions>
          </div>
        </ServiceCardContent>
      </Card>
    </div>
  );
}

/** Both modes: the output folder and name. */
export function OutputCard({ controller }: { controller: Controller }) {
  const { form, dispatch } = controller;
  return (
    <div className="md:col-span-12">
      <Card>
        <ServiceCardHeader>
          <ServiceCardTitle>
            Output
            <DialogInfoPopup
              title={mobileElementDetectionOutputInfo.title}
              description={mobileElementDetectionOutputInfo.description}
              sections={mobileElementDetectionOutputInfo.sections}
            />
          </ServiceCardTitle>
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
                      invalid: fieldErrorMessage(outputPathField) !== null,
                    }}
                    outputName={{
                      value: outputNameField.state.value,
                      onChange: outputNameField.handleChange,
                      errors: <FieldErrors field={outputNameField} />,
                      invalid: fieldErrorMessage(outputNameField) !== null,
                    }}
                    onOutputNameValidationChange={(valid) => {
                      dispatch({ type: "set-output-valid", value: valid });
                    }}
                  />
                )}
              </form.Field>
            )}
          </form.Field>
        </ServiceCardContent>
      </Card>
    </div>
  );
}
