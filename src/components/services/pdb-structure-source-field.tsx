"use client";

import type { ReactFormExtendedApi } from "@tanstack/react-form";

import { RcsbEntryIdInput } from "@/components/services/rcsb-entry-id-input";
import { ServiceFieldLabel } from "@/components/services/form-ui/service-field";
import { ServiceRadioGroup } from "@/components/services/form-ui/service-radio-group";
import { fieldErrorMessage } from "@/components/ui/field-error-message";
import { Label } from "@/components/ui/label";
import { RadioGroupItem } from "@/components/ui/radio-group";
import { FieldErrors, FieldItem } from "@/components/ui/tanstack-form";
import { WorkspaceObjectSelector } from "@/components/workspace/workspace-object-selector";
import {
  pdbSourceSchema,
  type PdbFileKey,
  type PdbSource,
  type PdbSourceValues,
} from "@/lib/forms/pdb-structure-source";

interface PdbStructureSourceFormValues {
  pdb_source: PdbSource;
  pdb_id: string;
  pdb?: string;
  pdb_file?: string;
}

type PdbStructureSourceForm = ReactFormExtendedApi<
  PdbStructureSourceFormValues,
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
// `PdbStructureSourceForm`; the parameter checks the field types, which the cast relies on.
function asPdbStructureSourceForm<K extends PdbFileKey>(form: {
  state: { values: PdbSourceValues<K> };
}): PdbStructureSourceForm {
  return form as unknown as PdbStructureSourceForm;
}

interface PdbStructureSourceFieldsProps<K extends PdbFileKey> {
  form: { state: { values: PdbSourceValues<K> } };
  fileField: K;
  idPrefix: string;
  sourceLabels: { pdbId: string; pdbFile: string };
  isPdbIdUnknown: boolean;
  pdbIdPlaceholder?: string;
  filePlaceholder?: string;
  onSourceChange?: (source: PdbSource) => void;
}

export function PdbStructureSourceFields<K extends PdbFileKey>({
  form,
  fileField,
  idPrefix,
  sourceLabels,
  isPdbIdUnknown,
  pdbIdPlaceholder,
  filePlaceholder = "Select or upload a PDB file...",
  onSourceChange,
}: PdbStructureSourceFieldsProps<K>) {
  const pdbForm = asPdbStructureSourceForm(form);
  const fileName: PdbFileKey = fileField;
  const pdbIdId = `${idPrefix}-pdb-id`;
  const pdbFileId = `${idPrefix}-pdb-file`;

  return (
    <pdbForm.Field name="pdb_source">
      {(sourceField) => (
        <div className="space-y-4">
          <FieldItem>
            <ServiceRadioGroup
              aria-label="Structure source"
              value={sourceField.state.value}
              onValueChange={(value) => {
                const parsed = pdbSourceSchema.safeParse(value);
                if (!parsed.success) return;
                sourceField.handleChange(parsed.data);
                // The input being left is hidden and no longer submitted, so its error goes too.
                pdbForm.setFieldMeta(
                  parsed.data === "pdb_id" ? fileName : "pdb_id",
                  (previous) => ({
                    ...previous,
                    errors: [],
                    errorMap: { ...previous.errorMap, onChange: undefined },
                  }),
                );
                onSourceChange?.(parsed.data);
              }}
            >
              <div className="service-radio-group-item">
                <RadioGroupItem value="pdb_id" id={`${pdbIdId}-source`} />
                <Label htmlFor={`${pdbIdId}-source`}>
                  {sourceLabels.pdbId}
                </Label>
              </div>
              <div className="service-radio-group-item">
                <RadioGroupItem value="pdb_file" id={`${pdbFileId}-source`} />
                <Label htmlFor={`${pdbFileId}-source`}>
                  {sourceLabels.pdbFile}
                </Label>
              </div>
            </ServiceRadioGroup>
          </FieldItem>

          {sourceField.state.value === "pdb_id" && (
            <pdbForm.Field name="pdb_id">
              {(field) => {
                const error =
                  fieldErrorMessage(field) ??
                  (isPdbIdUnknown
                    ? "Invalid PDB ID: it is not in the RCSB entry list."
                    : null);
                return (
                  <FieldItem>
                    <ServiceFieldLabel field={field} htmlFor={pdbIdId}>
                      PDB ID
                    </ServiceFieldLabel>
                    <div className="w-full md:w-1/2">
                      <RcsbEntryIdInput
                        id={pdbIdId}
                        label="PDB ID"
                        placeholder={pdbIdPlaceholder}
                        value={field.state.value}
                        onValueChange={field.handleChange}
                        onBlur={() => {
                          field.handleChange(
                            field.state.value.trim().toUpperCase(),
                          );
                          field.handleBlur();
                        }}
                        invalid={error !== null}
                        describedBy={`${pdbIdId}-hint${error ? ` ${pdbIdId}-error` : ""}`}
                      />
                    </div>
                    <p
                      id={`${pdbIdId}-hint`}
                      className="text-xs text-muted-foreground"
                    >
                      A 4-character RCSB Protein Data Bank ID. Pick one from
                      the list, or type to narrow it; Page Up and Page Down
                      change pages.
                    </p>
                    {error && (
                      <p
                        id={`${pdbIdId}-error`}
                        className="text-sm text-destructive"
                      >
                        {error}
                      </p>
                    )}
                  </FieldItem>
                );
              }}
            </pdbForm.Field>
          )}

          {sourceField.state.value === "pdb_file" && (
            <pdbForm.Field name={fileName}>
              {(field) => (
                <FieldItem>
                  <ServiceFieldLabel field={field} htmlFor={pdbFileId}>
                    PDB File
                  </ServiceFieldLabel>
                  <WorkspaceObjectSelector
                    id={pdbFileId}
                    preset="pdb"
                    placeholder={filePlaceholder}
                    value={field.state.value ?? ""}
                    invalid={fieldErrorMessage(field) !== null}
                    onSelectedObjectChange={(object) => {
                      field.handleChange(object?.path ?? "");
                    }}
                  />
                  <FieldErrors field={field} />
                </FieldItem>
              )}
            </pdbForm.Field>
          )}
        </div>
      )}
    </pdbForm.Field>
  );
}
