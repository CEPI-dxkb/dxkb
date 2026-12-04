"use client";

import React from "react";

import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from "@/components/ui/tooltip";
import { RetryButton } from "@/components/errors/retry-button";
import { WorkspaceObjectSelector } from "@/components/workspace/workspace-object-selector";
import { useOutputNameValidation } from "@/hooks/services/use-output-name-validation";
import { ServiceInput } from "@/components/services/form-ui/service-input";
import { ServiceLabel } from "@/components/services/form-ui/service-label";
import { Spinner } from "@/components/ui/spinner";
import { isSelectableOutputFolder } from "@/lib/services/workspace/picker-views";

import { HelpCircle } from "lucide-react";

const nameTakenMessage =
  "An object with this name already exists in the selected folder.";
function validationErrorMessage(reason: string | null): string {
  const detail = reason?.trim().replace(/\.$/, "");
  return detail
    ? `Unable to validate this name: ${detail}.`
    : "Unable to validate this name.";
}
const validatingMessage = "Checking name availability...";

interface OutputFolderProps {
  title?: boolean;
  required?: boolean;
  tooltipContent?: boolean;
  placeholder?: string;
  buttonIcon?: React.ReactNode;
  value?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  variant?: "default" | "name";
  outputFolderPath?: string;
  onValidationChange?: (valid: boolean) => void;
  /** True while the availability check is under way; see `useOutputNameValidation`. */
  onValidatingChange?: (validating: boolean) => void;
  invalid?: boolean;
  /**
   * Keeps one line of height under the name field for the availability check, so
   * "Checking name availability..." appears and goes without moving what is
   * below it (or toggling the page's scrollbar). A longer message, such as the
   * failed check's Retry, still grows it.
   */
  reserveStatusLine?: boolean;
}

const OutputFolder = ({
  title = true,
  required = false,
  tooltipContent = true,
  placeholder,
  value = "",
  onChange,
  disabled = false,
  variant = "default",
  outputFolderPath = "",
  onValidationChange,
  onValidatingChange,
  invalid = false,
  reserveStatusLine = false,
}: OutputFolderProps) => {
  const needsValidation =
    variant === "name" && !!outputFolderPath.trim() && !!value.trim();
  const validation = useOutputNameValidation({
    enabled: needsValidation,
    outputFolderPath,
    outputName: value,
    onValidationChange,
    onValidatingChange,
  });

  const resolvedTitle = variant === "default" ? "Output Folder" : "Output Name";

  const resolvedPlaceholder =
    placeholder ??
    (variant === "default"
      ? "Select Output Folder..."
      : "Select Output Name...");

  const resolvedTooltipText =
    variant === "default"
      ? "The workspace folder where results will be placed."
      : "The name of the output file. This will appear in the specified output folder when the annotation job is complete.";

  // The name field's availability check: checking, taken, or failed (with Retry).
  const status = (
    <>
      {validation.isValidating && (
        <p
          className="flex items-center gap-2 text-sm text-muted-foreground"
          role="status"
        >
          {/* The paragraph is the status; the spinner's own "Loading" status would announce twice. */}
          <Spinner aria-hidden className="size-3" />
          {validatingMessage}
        </p>
      )}
      {validation.status === "taken" && (
        <p className="text-sm text-destructive" role="alert">
          {nameTakenMessage}
        </p>
      )}
      {validation.status === "error" && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-destructive" role="alert">
            {validationErrorMessage(validation.errorMessage)}
          </p>
          {/* Without it, a failed check blocks Submit until the name is edited. */}
          <RetryButton retry={validation.retry} label="Retry name check" />
        </div>
      )}
    </>
  );

  return (
    <div className="space-y-0">
      {title && (
        <div className="flex flex-row items-center gap-2">
          <ServiceLabel>{resolvedTitle}</ServiceLabel>
          {tooltipContent && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger aria-label={`${resolvedTitle} help`}>
                  <HelpCircle className="service-card-tooltip-icon mb-2" />
                </TooltipTrigger>
                <TooltipContent className="max-w-sm">
                  {resolvedTooltipText}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          {required && <span className="text-destructive">*</span>}
        </div>
      )}
      <div className="flex flex-col gap-1">
        <div className="flex gap-2">
          {variant === "default" && (
            <WorkspaceObjectSelector
              preset="folder"
              placeholder="Search for folders..."
              value={value}
              filter={isSelectableOutputFolder}
              invalid={invalid}
              browseTitle="Select an Output Folder"
              disabled={disabled}
              onObjectSelect={(object) => {
                onChange?.(object.path || "");
              }}
            />
          )}
          {variant === "name" && (
            <div className="flex flex-1 items-center gap-2">
              <ServiceInput
                placeholder={resolvedPlaceholder}
                value={value}
                onChange={(e) => onChange?.(e.target.value)}
                disabled={disabled}
                aria-invalid={validation.isInvalid || invalid}
                aria-label={resolvedTitle}
              />
            </div>
          )}
        </div>
        {variant === "name" &&
          (reserveStatusLine ? <div className="min-h-5">{status}</div> : status)}
      </div>
    </div>
  );
};

export default OutputFolder;
