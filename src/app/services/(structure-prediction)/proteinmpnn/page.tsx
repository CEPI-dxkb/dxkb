"use client";

import { useProteinMpnnPage } from "./use-proteinmpnn-page";
import { FieldItem, FieldErrors } from "@/components/ui/tanstack-form";
import { fieldErrorMessage } from "@/components/ui/field-error-message";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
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
import { ServiceFieldLabel } from "@/components/services/form-ui/service-field";
import { ServiceHelpTip } from "@/components/services/form-ui/service-help-tip";
import { ServiceInput } from "@/components/services/form-ui/service-input";
import { ServiceNumberInput } from "@/components/services/form-ui/service-number-input";
import { ServiceSelectTrigger } from "@/components/services/form-ui/service-select";
import { ServiceFormFooter } from "@/components/services/form-ui/service-form-footer";

import {
  proteinMpnnInfo,
  proteinMpnnParametersInfo,
  proteinMpnnPdbSelectionInfo,
} from "@/lib/services/info/proteinmpnn";

import {
  caOnlyUnsupportedModel,
  proteinMpnnModelOptions,
} from "@/lib/forms/(structure-prediction)/proteinmpnn/proteinmpnn-form-schema";

export default function ProteinMpnnPage() {
  const {
    form,
    isPdbIdUnknown,
    caOnlyDisabled,
    handleReset,
    setIsOutputNameValid,
    isSubmitting,
    jobParamsDialogProps,
    canSubmit,
  } = useProteinMpnnPage();

  return (
    <section>
      <ServiceHeader
        {...serviceCatalog.proteinmpnn}
        infoPopupTitle={proteinMpnnInfo.title}
        infoPopupDescription={proteinMpnnInfo.description}
        quickReferenceGuide="https://www.dxkb.org/docs/quick_references/services/structure_sequence_prediction_service.html"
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
                  title={proteinMpnnPdbSelectionInfo.title}
                  description={proteinMpnnPdbSelectionInfo.description}
                  sections={proteinMpnnPdbSelectionInfo.sections}
                />
              </RequiredFormCardTitle>
            </ServiceCardHeader>
            <ServiceCardContent>
              <PdbStructureSourceFields
                form={form}
                fileField="pdb"
                idPrefix="proteinmpnn"
                sourceLabels={{
                  pdbId: "Precomputed Structures",
                  pdbFile: "Upload a PDB File",
                }}
                isPdbIdUnknown={isPdbIdUnknown}
                onSourceChange={(source) => {
                  // Only a user's choice clears the other source: a rerun sets
                  // `pdb_source` after it has copied `pdb_id`/`pdb` in.
                  form.setFieldValue(source === "pdb_id" ? "pdb" : "pdb_id", "", {
                    dontUpdateMeta: true,
                    dontValidate: true,
                  });
                }}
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
                  title={proteinMpnnParametersInfo.title}
                  description={proteinMpnnParametersInfo.description}
                  sections={proteinMpnnParametersInfo.sections}
                />
              </ServiceCardTitle>
            </ServiceCardHeader>
            <ServiceCardContent>
              <div className="grid grid-cols-1 items-start gap-flow sm:grid-cols-2 lg:grid-cols-12">
                <form.Field name="model_name">
                  {(field) => (
                    <FieldItem className="lg:col-span-4">
                      <ServiceFieldLabel field={field}>
                        Model Name
                      </ServiceFieldLabel>
                      <Select
                        items={proteinMpnnModelOptions}
                        value={field.state.value}
                        onValueChange={(value) => {
                          if (value == null) return;
                          // Untick CA Only first: the model change validates the form, and a
                          // later clear with `dontValidate` would leave its error standing.
                          if (value === caOnlyUnsupportedModel) {
                            form.setFieldValue("ca_only", false, {
                              dontUpdateMeta: true,
                              dontValidate: true,
                            });
                          }
                          field.handleChange(value);
                        }}
                      >
                        <ServiceSelectTrigger
                          id={field.name}
                          aria-invalid={
                            fieldErrorMessage(field) !== null || undefined
                          }
                        >
                          <SelectValue placeholder="Select a model" />
                        </ServiceSelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {proteinMpnnModelOptions.map((option) => (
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
                    </FieldItem>
                  )}
                </form.Field>

                <form.Field name="pdb_path_chains">
                  {(field) => (
                    <FieldItem className="lg:col-span-4">
                      {/* `h-3.5` is the label's line height, so the 16px help icon does not push this input 2px below its neighbours'. */}
                      <div className="flex h-3.5 items-center gap-2">
                        {/* `mb-0!` beats the unlayered `.service-card-label` margin, which the label keeps outside a direct child of the field. */}
                        <ServiceFieldLabel field={field} className="mb-0!">
                          Chains
                        </ServiceFieldLabel>
                        <ServiceHelpTip label="Chains">
                          Leave blank to design all chains. To design only
                          some, enter their chain letters separated by
                          spaces, e.g. A B C.
                        </ServiceHelpTip>
                      </div>
                      <ServiceInput
                        id={field.name}
                        name={field.name}
                        placeholder="All chains"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => {
                          field.handleChange(e.target.value);
                        }}
                        aria-describedby={`${field.name}-help`}
                        aria-invalid={
                          fieldErrorMessage(field) !== null || undefined
                        }
                      />
                      <p
                        id={`${field.name}-help`}
                        className="sr-only"
                      >
                        Blank designs all chains; enter e.g. A B C
                      </p>
                      <FieldErrors field={field} />
                    </FieldItem>
                  )}
                </form.Field>

                <form.Field name="omit_AAs">
                  {(field) => (
                    <FieldItem className="sm:col-span-2 lg:col-span-4">
                      <ServiceFieldLabel field={field}>
                        Omit Amino Acids
                      </ServiceFieldLabel>
                      <ServiceInput
                        id={field.name}
                        name={field.name}
                        placeholder="X"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => {
                          field.handleChange(e.target.value);
                        }}
                        aria-invalid={
                          fieldErrorMessage(field) !== null || undefined
                        }
                      />
                      <FieldErrors field={field} />
                    </FieldItem>
                  )}
                </form.Field>

                <div className="flex flex-wrap items-start gap-x-8 gap-y-3 py-2 sm:col-span-2 lg:col-span-12">
                  <form.Field name="ca_only">
                    {(field) => (
                      <FieldItem>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id={field.name}
                            name={field.name}
                            checked={field.state.value}
                            // The `!field.state.value` half is a safety net: every path to v_48_030 unticks ca_only first, so a ticked, disabled box is not a reachable state.
                            disabled={caOnlyDisabled && !field.state.value}
                            onCheckedChange={(checked) => {
                              field.handleChange(checked);
                            }}
                            aria-describedby={
                              caOnlyDisabled ? `${field.name}-help` : undefined
                            }
                            aria-invalid={
                              fieldErrorMessage(field) !== null || undefined
                            }
                          />
                          <Label htmlFor={field.name} leading="normal">
                            CA Only
                          </Label>
                        </div>
                        {caOnlyDisabled && (
                          <p
                            id={`${field.name}-help`}
                            className="text-xs text-muted-foreground"
                          >
                            {`Not available for ${caOnlyUnsupportedModel}`}
                          </p>
                        )}
                        <FieldErrors field={field} />
                      </FieldItem>
                    )}
                  </form.Field>

                  <form.Field name="use_soluble_model">
                    {(field) => (
                      <FieldItem>
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id={field.name}
                            name={field.name}
                            checked={field.state.value}
                            onCheckedChange={(checked) => {
                              field.handleChange(checked);
                            }}
                            aria-invalid={
                              fieldErrorMessage(field) !== null || undefined
                            }
                          />
                          <Label htmlFor={field.name} leading="normal">
                            Use Soluble Model
                          </Label>
                        </div>
                        <FieldErrors field={field} />
                      </FieldItem>
                    )}
                  </form.Field>
                </div>

                <form.Field name="backbone_noise">
                  {(field) => (
                    <FieldItem className="lg:col-span-3">
                      <ServiceFieldLabel field={field}>
                        Backbone Noise
                      </ServiceFieldLabel>
                      <ServiceNumberInput
                        id={field.name}
                        name={field.name}
                        value={field.state.value}
                        min={0}
                        stepper={0.01}
                        decimalScale={2}
                        onBlur={field.handleBlur}
                        onValueChange={(value) => {
                          if (value !== undefined) field.handleChange(value);
                        }}
                        aria-invalid={
                          fieldErrorMessage(field) !== null || undefined
                        }
                      />
                      <FieldErrors field={field} />
                    </FieldItem>
                  )}
                </form.Field>

                <form.Field name="num_seq_per_target">
                  {(field) => (
                    <FieldItem className="lg:col-span-3">
                      <ServiceFieldLabel field={field}>
                        Number of Sequences per Target
                      </ServiceFieldLabel>
                      <ServiceNumberInput
                        id={field.name}
                        name={field.name}
                        value={field.state.value}
                        min={1}
                        stepper={1}
                        decimalScale={0}
                        onBlur={field.handleBlur}
                        onValueChange={(value) => {
                          if (value !== undefined) field.handleChange(value);
                        }}
                        aria-invalid={
                          fieldErrorMessage(field) !== null || undefined
                        }
                      />
                      <FieldErrors field={field} />
                    </FieldItem>
                  )}
                </form.Field>

                <form.Field name="sampling_temp">
                  {(field) => (
                    <FieldItem className="lg:col-span-3">
                      <ServiceFieldLabel field={field}>
                        Sampling Temperature
                      </ServiceFieldLabel>
                      <ServiceNumberInput
                        id={field.name}
                        name={field.name}
                        value={field.state.value}
                        min={0}
                        stepper={0.05}
                        decimalScale={2}
                        onBlur={field.handleBlur}
                        onValueChange={(value) => {
                          if (value !== undefined) field.handleChange(value);
                        }}
                        aria-invalid={
                          fieldErrorMessage(field) !== null || undefined
                        }
                      />
                      <FieldErrors field={field} />
                    </FieldItem>
                  )}
                </form.Field>

                <form.Field name="pssm_multi">
                  {(field) => (
                    <FieldItem className="lg:col-span-3">
                      <ServiceFieldLabel field={field}>
                        PSSM Multi
                      </ServiceFieldLabel>
                      <ServiceNumberInput
                        id={field.name}
                        name={field.name}
                        value={field.state.value}
                        min={0}
                        max={1}
                        stepper={0.1}
                        decimalScale={2}
                        onBlur={field.handleBlur}
                        onValueChange={(value) => {
                          if (value !== undefined) field.handleChange(value);
                        }}
                        aria-invalid={
                          fieldErrorMessage(field) !== null || undefined
                        }
                      />
                      <FieldErrors field={field} />
                    </FieldItem>
                  )}
                </form.Field>
              </div>
            </ServiceCardContent>
          </Card>
        </div>

        <div className="md:col-span-12">
          <Card>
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
