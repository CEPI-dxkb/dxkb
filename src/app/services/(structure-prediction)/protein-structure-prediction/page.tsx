"use client";

import type { ReactNode } from "react";
import { HelpCircle } from "lucide-react";

import { useProteinStructurePredictionPage } from "./use-protein-structure-prediction-page";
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
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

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
import { ServiceInfoLabel } from "@/components/services/form-ui/service-label";
import { ServiceTextarea } from "@/components/services/form-ui/service-input";
import { ServiceSelectTrigger } from "@/components/services/form-ui/service-select";
import { ServiceFormFooter } from "@/components/services/form-ui/service-form-footer";

import {
  proteinStructurePredictionInfo,
  proteinStructurePredictionInputs,
  proteinStructurePredictionLigands,
  proteinStructurePredictionMsa,
  proteinStructurePredictionOutput,
  proteinStructurePredictionTool,
} from "@/lib/services/info/protein-structure-prediction";
import {
  ligandTypeOptions,
  msaPolicyText,
  msaSourceOptions,
  toolOptions,
} from "@/lib/forms/(structure-prediction)/protein-structure-prediction/protein-structure-prediction-form-utils";
import {
  ligandTypeSchema,
  msaSourceSchema,
  predictionToolSchema,
} from "@/lib/forms/(structure-prediction)/protein-structure-prediction/protein-structure-prediction-form-schema";

const quickReference =
  "https://www.bv-brc.org/docs/quick_references/services/predict_structure_service.html";
const tutorial =
  "https://www.bv-brc.org/docs/tutorial/predict_structure/predict_structure.html";

/** A field's help: legacy showed it as the picker's prompt message. */
function FieldHelp({ label, children }: { label: string; children: ReactNode }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger aria-label={`${label} help`}>
          <HelpCircle className="service-card-tooltip-icon" />
        </TooltipTrigger>
        <TooltipContent className="max-w-sm">{children}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export default function ProteinStructurePredictionPage() {
  const {
    form,
    tool,
    ligandType,
    msaSource,
    resultLocation,
    handleReset,
    handleMsaSourceChange,
    setIsOutputNameValid,
    isSubmitting,
    jobParamsDialogProps,
    isSubmitDisabled,
  } = useProteinStructurePredictionPage();

  const ligandLabel = ligandTypeOptions.find(
    (option) => option.value === ligandType,
  )?.label;

  return (
    <section>
      <ServiceHeader
        {...serviceCatalog["protein-structure-prediction"]}
        infoPopupTitle={proteinStructurePredictionInfo.title}
        infoPopupDescription={proteinStructurePredictionInfo.description}
        infoPopupSections={proteinStructurePredictionInfo.sections}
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
              <ServiceCardTitle>
                Prediction Tool
                <DialogInfoPopup {...proteinStructurePredictionTool} />
              </ServiceCardTitle>
            </ServiceCardHeader>
            <ServiceCardContent>
              <form.Field name="tool">
                {(field) => (
                  <FieldItem>
                    <ServiceFieldLabel field={field}>
                      Structure Prediction Engine
                    </ServiceFieldLabel>
                    <div className="md:w-1/2">
                      <Select
                        items={toolOptions}
                        value={field.state.value}
                        onValueChange={(value) => {
                          const parsed = predictionToolSchema.safeParse(value);
                          if (parsed.success) field.handleChange(parsed.data);
                        }}
                      >
                        <ServiceSelectTrigger
                          id={field.name}
                          aria-invalid={fieldErrorMessage(field) !== null || undefined}
                        >
                          <SelectValue placeholder="Select an engine" />
                        </ServiceSelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {toolOptions.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </div>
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
              <RequiredFormCardTitle>
                Biomolecular Inputs
                <DialogInfoPopup {...proteinStructurePredictionInputs} />
              </RequiredFormCardTitle>
            </ServiceCardHeader>
            <ServiceCardContent className="space-y-4">
              <form.Field name="input_file">
                {(field) => (
                  <FieldItem>
                    <ServiceInfoLabel
                      field={field}
                      info={
                        <FieldHelp label="Protein">
                          Protein sequence(s) in FASTA format (.fasta, .fa).
                          Multi-chain complexes: include multiple sequences in
                          one file. Maximum 26 sequences and 10,000 total
                          residues per job. Each engine&apos;s own residue cap
                          is lower and is the one that applies. Boltz also
                          accepts a YAML manifest for full feature support.
                        </FieldHelp>
                      }
                    >
                      Protein
                    </ServiceInfoLabel>
                    <WorkspaceObjectSelector
                      id={field.name}
                      preset="proteinFastaAlignedOrContigs"
                      placeholder="Protein FASTA file"
                      value={field.state.value}
                      invalid={fieldErrorMessage(field) !== null}
                      onSelectedObjectChange={(object) => {
                        field.handleChange(object?.path ?? "");
                      }}
                    />
                    <FieldErrors field={field} />
                  </FieldItem>
                )}
              </form.Field>

              <form.Field name="dna_file">
                {(field) => (
                  <FieldItem>
                    <ServiceInfoLabel
                      field={field}
                      info={
                        <FieldHelp label="DNA">
                          DNA sequence(s) in FASTA format. Supported by Boltz-2,
                          OpenFold 3, Chai-1, and ESMFold2.
                        </FieldHelp>
                      }
                    >
                      DNA
                    </ServiceInfoLabel>
                    <WorkspaceObjectSelector
                      id={field.name}
                      preset="dnaFastaAlignedOrContigs"
                      placeholder="DNA FASTA file"
                      value={field.state.value}
                      invalid={fieldErrorMessage(field) !== null}
                      onSelectedObjectChange={(object) => {
                        field.handleChange(object?.path ?? "");
                      }}
                    />
                    <FieldErrors field={field} />
                  </FieldItem>
                )}
              </form.Field>

              <form.Field name="rna_file">
                {(field) => (
                  <FieldItem>
                    <ServiceInfoLabel
                      field={field}
                      info={
                        <FieldHelp label="RNA">
                          RNA sequence(s) in FASTA format. Supported by Boltz-2,
                          OpenFold 3, Chai-1, and ESMFold2.
                        </FieldHelp>
                      }
                    >
                      RNA
                    </ServiceInfoLabel>
                    <WorkspaceObjectSelector
                      id={field.name}
                      preset="dnaFastaAlignedOrContigs"
                      placeholder="RNA FASTA file"
                      value={field.state.value}
                      invalid={fieldErrorMessage(field) !== null}
                      onSelectedObjectChange={(object) => {
                        field.handleChange(object?.path ?? "");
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
                Ligands
                <DialogInfoPopup {...proteinStructurePredictionLigands} />
              </ServiceCardTitle>
            </ServiceCardHeader>
            <ServiceCardContent className="space-y-4">
              <form.Field name="ligand_type">
                {(field) => (
                  <FieldItem>
                    <ServiceFieldLabel field={field}>Notation</ServiceFieldLabel>
                    <div className="md:w-1/2">
                      <Select
                        items={ligandTypeOptions}
                        value={field.state.value}
                        onValueChange={(value) => {
                          const parsed = ligandTypeSchema.safeParse(value);
                          if (parsed.success) field.handleChange(parsed.data);
                        }}
                      >
                        <ServiceSelectTrigger id={field.name}>
                          <SelectValue placeholder="Select a notation" />
                        </ServiceSelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {ligandTypeOptions.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </div>
                  </FieldItem>
                )}
              </form.Field>

              <form.Field name="ligand_input">
                {(field) => (
                  <FieldItem>
                    <ServiceFieldLabel field={field}>
                      {ligandLabel}
                    </ServiceFieldLabel>
                    <ServiceTextarea
                      id={field.name}
                      name={field.name}
                      rows={6}
                      placeholder={
                        ligandType === "smiles"
                          ? "CCO\nC1=CC=CC=C1"
                          : "ATP\nNAD\nNAG"
                      }
                      value={field.state.value}
                      onChange={(event) => {
                        field.handleChange(event.target.value);
                      }}
                      onBlur={field.handleBlur}
                      aria-invalid={fieldErrorMessage(field) !== null || undefined}
                      aria-describedby={`${field.name}-error`}
                    />
                    {/* Always mounted, so a screen reader hears the message when it appears. */}
                    <p
                      id={`${field.name}-error`}
                      role="status"
                      className="min-h-5 text-sm text-destructive"
                    >
                      {fieldErrorMessage(field)}
                    </p>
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
                Multiple Sequence Alignment
                <DialogInfoPopup {...proteinStructurePredictionMsa} />
              </ServiceCardTitle>
            </ServiceCardHeader>
            <ServiceCardContent className="space-y-4">
              <form.Field name="msa_source">
                {(field) => (
                  <FieldItem>
                    <ServiceFieldLabel field={field}>MSA Source</ServiceFieldLabel>
                    <div className="md:w-1/2">
                      <Select
                        items={msaSourceOptions}
                        value={field.state.value}
                        onValueChange={(value) => {
                          const parsed = msaSourceSchema.safeParse(value);
                          if (parsed.success) handleMsaSourceChange(parsed.data);
                        }}
                      >
                        <ServiceSelectTrigger
                          id={field.name}
                          aria-describedby={`${field.name}-policy`}
                          aria-invalid={fieldErrorMessage(field) !== null || undefined}
                        >
                          <SelectValue placeholder="Select a source" />
                        </ServiceSelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {msaSourceOptions.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </div>
                    <p
                      id={`${field.name}-policy`}
                      className="text-sm text-muted-foreground"
                    >
                      {msaPolicyText(tool)}
                    </p>
                    <FieldErrors field={field} />
                  </FieldItem>
                )}
              </form.Field>

              {msaSource === "workspace" && (
                <form.Field name="msa_file">
                  {(field) => (
                    <FieldItem>
                      <ServiceInfoLabel
                        field={field}
                        info={
                          <FieldHelp label="MSA File">
                            Pre-computed Multiple Sequence Alignment (.a3m or
                            .sto). The service converts it to each
                            engine&apos;s format; ESMFold2 takes .a3m only.
                          </FieldHelp>
                        }
                      >
                        MSA File
                      </ServiceInfoLabel>
                      <WorkspaceObjectSelector
                        id={field.name}
                        preset="msaFile"
                        placeholder="MSA data file"
                        value={field.state.value}
                        invalid={fieldErrorMessage(field) !== null}
                        onSelectedObjectChange={(object) => {
                          field.handleChange(object?.path ?? "");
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
                Output
                <DialogInfoPopup {...proteinStructurePredictionOutput} />
              </ServiceCardTitle>
            </ServiceCardHeader>
            <ServiceCardContent className="space-y-4">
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
              <p className="rounded-md border-l-4 border-primary bg-muted px-3 py-2 font-mono text-xs break-all">
                <span className="font-semibold">Result location:</span>{" "}
                <span>{resultLocation}</span>
              </p>
            </ServiceCardContent>
          </Card>
        </div>

        <div className="space-y-flow md:col-span-12">
          <ServiceFormFooter
            form={form}
            onReset={handleReset}
            isSubmitting={isSubmitting}
            submitDisabled={isSubmitDisabled}
            spinnerClassName="mr-2 size-4"
          />
        </div>
      </form>

      <JobParamsDialog {...jobParamsDialogProps} />
    </section>
  );
}
