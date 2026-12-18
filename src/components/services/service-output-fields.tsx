"use client";

import type { ReactNode } from "react";
import type { AnyFieldApi, ReactFormExtendedApi } from "@tanstack/react-form";
import OutputFolder from "@/components/services/output-folder";
import { fieldErrorMessage } from "@/components/ui/field-error-message";
import { FieldErrors, FieldItem } from "@/components/ui/tanstack-form";

export interface ServiceOutputFieldBinding {
  value: string;
  onChange: (value: string) => void;
  errors?: ReactNode;
  invalid?: boolean;
}

interface ServiceOutputFieldsProps {
  outputPath: ServiceOutputFieldBinding;
  outputName: ServiceOutputFieldBinding;
  onOutputNameValidationChange: (valid: boolean) => void;
  /** Marks both labels required; defaults to true, unlike `OutputFolder`. */
  required?: boolean;
  /** For a name the page generates; the name then shows no "*". */
  nameDisabled?: boolean;
  layout?: "column" | "row";
  className?: string;
}

export function ServiceOutputFields({
  outputPath,
  outputName,
  onOutputNameValidationChange,
  required = true,
  nameDisabled = false,
  layout = "column",
  className,
}: ServiceOutputFieldsProps) {
  const pathField = (
    <FieldItem>
      <OutputFolder
        required={required}
        value={outputPath.value}
        onChange={outputPath.onChange}
        invalid={outputPath.invalid}
      />
      {outputPath.errors}
    </FieldItem>
  );
  const nameField = (
    <FieldItem>
      <OutputFolder
        variant="name"
        required={required && !nameDisabled}
        disabled={nameDisabled}
        value={outputName.value}
        onChange={outputName.onChange}
        outputFolderPath={outputPath.value}
        onValidationChange={onOutputNameValidationChange}
        invalid={outputName.invalid}
      />
      {outputName.errors}
    </FieldItem>
  );

  if (layout === "row") {
    return (
      <div className={className ?? "service-card-row"}>
        <div className="service-card-row-item">{pathField}</div>
        <div className="service-card-row-item">{nameField}</div>
      </div>
    );
  }

  return (
    <div className={className ?? "flex flex-col space-y-4"}>
      {pathField}
      {nameField}
    </div>
  );
}

interface OutputFieldsValues {
  output_path?: string;
  output_file?: string;
}

type OutputFieldsForm = ReactFormExtendedApi<
  OutputFieldsValues,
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
// `OutputFieldsForm`; the parameter checks the field types, which the cast relies on.
function asOutputFieldsForm(form: {
  state: { values: OutputFieldsValues };
}): OutputFieldsForm {
  return form as unknown as OutputFieldsForm;
}

function fieldBinding(field: AnyFieldApi): ServiceOutputFieldBinding {
  return {
    value: (field.state.value as string | undefined) ?? "",
    onChange: field.handleChange,
    errors: <FieldErrors field={field} />,
    invalid: fieldErrorMessage(field) !== null,
  };
}

interface ServiceFormOutputFieldsProps
  extends Omit<ServiceOutputFieldsProps, "outputPath" | "outputName"> {
  form: { state: { values: OutputFieldsValues } };
}

export function ServiceFormOutputFields({
  form,
  ...props
}: ServiceFormOutputFieldsProps) {
  const outputForm = asOutputFieldsForm(form);
  return (
    <outputForm.Field name="output_path">
      {(pathField) => (
        <outputForm.Field name="output_file">
          {(nameField) => (
            <ServiceOutputFields
              {...props}
              outputPath={fieldBinding(pathField)}
              outputName={fieldBinding(nameField)}
            />
          )}
        </outputForm.Field>
      )}
    </outputForm.Field>
  );
}
