import type { ReactNode } from "react";
import type { AnyFieldApi } from "@tanstack/react-form";
import { DialogInfoPopup } from "@/components/services/dialog-info-popup";
import { FieldErrorDetails } from "@/components/services/field-error-details";
import { RequiredFormCardTitle } from "@/components/forms/required-form-components";
import { Card } from "@/components/ui/card";
import { fieldErrorMessage } from "@/components/ui/field-error-message";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { FieldErrors, FieldItem } from "@/components/ui/tanstack-form";
import {
  ServiceCardContent,
  ServiceCardHeader,
} from "@/components/services/form-ui/service-card";
import { ServiceLabel } from "@/components/services/form-ui/service-label";
import { ServiceSelectTrigger } from "@/components/services/form-ui/service-select";
import {
  msaSNPAnalysisParameters,
  msaSNPAnalysisSelectSequences,
} from "@/lib/services/info/msa-snp-analysis";

export function MsaSequenceSelectionCard({ children }: { children: ReactNode }) {
  return (
    <Card>
      <ServiceCardHeader>
        <RequiredFormCardTitle>
          Select sequences:
          <DialogInfoPopup
            title={msaSNPAnalysisSelectSequences.title}
            description={msaSNPAnalysisSelectSequences.description}
            sections={msaSNPAnalysisSelectSequences.sections}
          />
        </RequiredFormCardTitle>
      </ServiceCardHeader>
      <ServiceCardContent>{children}</ServiceCardContent>
    </Card>
  );
}

export function MsaReferenceSequenceCard({ children }: { children: ReactNode }) {
  return (
    <Card>
      <ServiceCardHeader>
        <RequiredFormCardTitle>
          Select a reference sequence:
        </RequiredFormCardTitle>
      </ServiceCardHeader>
      <ServiceCardContent>{children}</ServiceCardContent>
    </Card>
  );
}

export function MsaParametersCard({ children }: { children: ReactNode }) {
  return (
    <Card>
      <ServiceCardHeader>
        <RequiredFormCardTitle>
          Parameters:
          <DialogInfoPopup
            title={msaSNPAnalysisParameters.title}
            description={msaSNPAnalysisParameters.description}
            sections={msaSNPAnalysisParameters.sections}
          />
        </RequiredFormCardTitle>
      </ServiceCardHeader>
      <ServiceCardContent>{children}</ServiceCardContent>
    </Card>
  );
}

interface GroupMemberSelectProps {
  noun: "feature" | "genome";
  label: string;
  options: readonly { value: string; label: string }[];
  isLoading: boolean;
  hasGroup: boolean;
  waitingPlaceholder: string;
  value: string;
  onChange: (value: string) => void;
  loadError: string | null;
  errorTitle: string;
  field: AnyFieldApi;
}

export function GroupMemberSelect({
  noun,
  label,
  options,
  isLoading,
  hasGroup,
  waitingPlaceholder,
  value,
  onChange,
  loadError,
  errorTitle,
  field,
}: GroupMemberSelectProps) {
  const nouns = `${noun}s`;
  const group = `${noun} group`;
  let placeholder = `Select ${noun} ID`;
  if (!hasGroup) placeholder = waitingPlaceholder;
  else if (isLoading) placeholder = `Loading ${nouns}...`;
  else if (options.length === 0) placeholder = `No ${nouns} available`;

  return (
    <FieldItem>
      <ServiceLabel>{label}</ServiceLabel>
      <Select
        value={value}
        onValueChange={(next) => {
          if (next != null) onChange(next);
        }}
        disabled={isLoading || !hasGroup}
      >
        <ServiceSelectTrigger
          aria-label={`Select ${noun} ID`}
          aria-invalid={
            Boolean(loadError ?? fieldErrorMessage(field)) || undefined
          }
        >
          <SelectValue placeholder={placeholder} />
        </ServiceSelectTrigger>
        <SelectContent>
          {isLoading ? (
            <div className="flex items-center justify-center p-4">
              <Spinner className="mr-2 size-4" />
              <span className="text-sm text-muted-foreground">
                Loading {nouns}...
              </span>
            </div>
          ) : options.length === 0 ? (
            <div className="p-4 text-center text-sm text-muted-foreground">
              No {nouns} found in the selected {group}
            </div>
          ) : (
            <SelectGroup>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
        </SelectContent>
      </Select>
      {isLoading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner className="size-4" />
          <span>
            Loading {nouns} from {group}...
          </span>
        </div>
      )}
      {loadError ? (
        <FieldErrorDetails summary={errorTitle} details={loadError} />
      ) : (
        <FieldErrors field={field} />
      )}
    </FieldItem>
  );
}
