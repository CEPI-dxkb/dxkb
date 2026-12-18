"use client";

import { useStabilityPredictionPage } from "./use-stability-prediction-page";
import { FieldItem, FieldErrors } from "@/components/ui/tanstack-form";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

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
import { ServiceInput } from "@/components/services/form-ui/service-input";
import { ServiceSelectTrigger } from "@/components/services/form-ui/service-select";
import { ServiceFormFooter } from "@/components/services/form-ui/service-form-footer";

import {
  stabilityPredictionOutput,
  stabilityPredictionParameters,
  stabilityPredictionStructure,
} from "@/lib/services/info/stability-prediction";
import { stabilityPredictionModeSchema } from "@/lib/forms/(protein-tools)/stability-prediction/stability-prediction-form-schema";
import {
  distanceOptions,
  modeDescriptions,
  modeOptions,
  thresholdOptions,
} from "@/lib/forms/(protein-tools)/stability-prediction/stability-prediction-form-utils";

// Path follows dxkb-docs docroot/quick_references/services/ on docs.dxkb.org; not click-verified (no tutorial exists).
const quickReference =
  "https://docs.dxkb.org/docs/quick_references/services/stability_prediction_service.html";

export default function StabilityPredictionPage() {
  const {
    form,
    mode,
    isDistanceApplicable,
    isPdbIdUnknown,
    handleReset,
    setIsOutputNameValid,
    isSubmitting,
    jobParamsDialogProps,
    isSubmitDisabled,
  } = useStabilityPredictionPage();

  return (
    <section>
      <ServiceHeader
        {...serviceCatalog["stability-prediction"]}
        quickReferenceGuide={quickReference}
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
                Protein Structure
                <DialogInfoPopup
                  title={stabilityPredictionStructure.title}
                  description={stabilityPredictionStructure.description}
                  sections={stabilityPredictionStructure.sections}
                />
              </RequiredFormCardTitle>
            </ServiceCardHeader>

            <ServiceCardContent>
              <PdbStructureSourceFields
                form={form}
                fileField="pdb_file"
                idPrefix="stability-prediction"
                sourceLabels={{
                  pdbId: "PDB ID",
                  pdbFile: "Upload a PDB file",
                }}
                isPdbIdUnknown={isPdbIdUnknown}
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
                  title={stabilityPredictionParameters.title}
                  description={stabilityPredictionParameters.description}
                  sections={stabilityPredictionParameters.sections}
                />
              </ServiceCardTitle>
            </ServiceCardHeader>

            <ServiceCardContent>
              <div className="service-card-content-grid">
                <form.Field name="mode">
                  {(field) => (
                    <FieldItem>
                      <ServiceFieldLabel field={field}>SSM Mode</ServiceFieldLabel>
                      <Select
                        items={modeOptions}
                        value={field.state.value}
                        onValueChange={(value) => {
                          const parsed =
                            stabilityPredictionModeSchema.safeParse(value);
                          if (parsed.success) field.handleChange(parsed.data);
                        }}
                      >
                        <ServiceSelectTrigger
                          id={field.name}
                          aria-describedby={`${field.name}-hint`}
                        >
                          <SelectValue />
                        </ServiceSelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {modeOptions.map((option) => (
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
                      <p
                        id={`${field.name}-hint`}
                        className="text-xs text-muted-foreground"
                      >
                        {modeDescriptions[mode]}
                      </p>
                      <FieldErrors field={field} />
                    </FieldItem>
                  )}
                </form.Field>

                <form.Field name="chains">
                  {(field) => (
                    <FieldItem>
                      <ServiceFieldLabel field={field}>Chains</ServiceFieldLabel>
                      <ServiceInput
                        id={field.name}
                        placeholder="All chains"
                        autoComplete="off"
                        spellCheck={false}
                        value={field.state.value}
                        onChange={(e) => {
                          field.handleChange(e.target.value);
                        }}
                        onBlur={field.handleBlur}
                        aria-describedby={`${field.name}-hint`}
                      />
                      <p
                        id={`${field.name}-hint`}
                        className="text-xs text-muted-foreground"
                      >
                        Leave blank for all chains, e.g. A B C
                      </p>
                      <FieldErrors field={field} />
                    </FieldItem>
                  )}
                </form.Field>

                <form.Field name="threshold">
                  {(field) => (
                    <FieldItem>
                      <ServiceFieldLabel field={field}>Threshold</ServiceFieldLabel>
                      <Select
                        items={thresholdOptions.map((value) => ({
                          value,
                          label: value,
                        }))}
                        value={field.state.value}
                        onValueChange={(value) => {
                          if (value != null) field.handleChange(value);
                        }}
                      >
                        <ServiceSelectTrigger
                          id={field.name}
                          aria-describedby={`${field.name}-hint`}
                        >
                          <SelectValue />
                        </ServiceSelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {thresholdOptions.map((value) => (
                              <SelectItem key={value} value={value}>
                                {value}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      <p
                        id={`${field.name}-hint`}
                        className="text-xs text-muted-foreground"
                      >
                        Keeps mutations with a predicted ddG at or below this
                        value (kcal/mol); 100 keeps them all.
                      </p>
                      <FieldErrors field={field} />
                    </FieldItem>
                  )}
                </form.Field>

                <form.Field name="distance">
                  {(field) => (
                    <FieldItem>
                      <ServiceFieldLabel field={field}>Distance</ServiceFieldLabel>
                      <Select
                        items={distanceOptions.map((value) => ({
                          value,
                          label: value,
                        }))}
                        value={field.state.value}
                        disabled={!isDistanceApplicable}
                        onValueChange={(value) => {
                          if (value != null) field.handleChange(value);
                        }}
                      >
                        <ServiceSelectTrigger
                          id={field.name}
                          aria-describedby={`${field.name}-hint`}
                        >
                          <SelectValue />
                        </ServiceSelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {distanceOptions.map((value) => (
                              <SelectItem key={value} value={value}>
                                {value}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      <p
                        id={`${field.name}-hint`}
                        className="text-xs text-muted-foreground"
                      >
                        {isDistanceApplicable
                          ? "The largest CA-CA distance (Å) between the two residues of a double mutation."
                          : "Applies to Additive and Epistatic modes only."}
                      </p>
                      <FieldErrors field={field} />
                    </FieldItem>
                  )}
                </form.Field>

                <form.Field name="ss_penalty">
                  {(field) => (
                    <FieldItem>
                      <ServiceFieldLabel field={field}>
                        SS Penalty
                      </ServiceFieldLabel>
                      <div className="flex min-h-8 items-center gap-3">
                        <Switch
                          id={field.name}
                          checked={field.state.value}
                          onCheckedChange={(checked) => {
                            field.handleChange(checked);
                          }}
                          aria-describedby={`${field.name}-hint`}
                        />
                        <p
                          id={`${field.name}-hint`}
                          className="text-xs text-muted-foreground"
                        >
                          Penalizes mutations to or from disulfide-bonded
                          cysteines.
                        </p>
                      </div>
                    </FieldItem>
                  )}
                </form.Field>
              </div>
            </ServiceCardContent>
          </Card>
        </div>

        <div className="md:col-span-12">
          <Card>
            <ServiceCardHeader>
              <RequiredFormCardTitle>
                Output
                <DialogInfoPopup
                  title={stabilityPredictionOutput.title}
                  description={stabilityPredictionOutput.description}
                />
              </RequiredFormCardTitle>
            </ServiceCardHeader>
            <ServiceCardContent>
              <ServiceFormOutputFields
                form={form}
                className="space-y-6"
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
            submitDisabled={isSubmitDisabled}
          />
        </div>
      </form>

      <JobParamsDialog {...jobParamsDialogProps} />
    </section>
  );
}
