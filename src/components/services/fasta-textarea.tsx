"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ServiceTextarea } from "@/components/services/form-ui/service-input";
import { cn } from "@/lib/utils";
import {
  validateFastaForBlast,
  getFastaErrorMessage,
  FastaValidationResult,
} from "@/lib/fasta-validation";

export interface FastaTextareaProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onValidationChange?: (
    isValid: boolean,
    result: FastaValidationResult | null,
  ) => void;
  inputType: "blastn" | "blastp" | "blastx" | "tblastn";
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  showValidationStatus?: boolean;
  debounceMs?: number;
  fieldError?: string | null;
}

export function FastaTextarea({
  id = "sequence-input",
  value,
  onChange,
  onValidationChange,
  inputType,
  placeholder = "Enter one or more source nucleotide or protein sequences to search. Requires FASTA format.",
  className,
  disabled = false,
  required: _required = false,
  debounceMs = 500,
  fieldError,
}: FastaTextareaProps) {
  const [validationResult, setValidationResult] =
    useState<FastaValidationResult | null>(null);
  const debounceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const validateFasta = useEffectEvent((text: string) => {
    if (!text.trim()) {
      setValidationResult(null);
      onValidationChange?.(false, null);
      return;
    }

    const result = validateFastaForBlast(text, inputType);
    setValidationResult(result);
    onValidationChange?.(result.valid, result);
  });

  const handleChange = (nextValue: string) => {
    setValidationResult(null);
    onValidationChange?.(false, null);
    onChange(nextValue);
  };

  useEffect(() => {
    if (debounceTimeoutRef.current) clearTimeout(debounceTimeoutRef.current);
    debounceTimeoutRef.current = setTimeout(() => {
      validateFasta(value);
      debounceTimeoutRef.current = null;
    }, debounceMs);

    return () => {
      if (debounceTimeoutRef.current) clearTimeout(debounceTimeoutRef.current);
    };
  }, [value, inputType, debounceMs]);

  const getErrorMessage = () => {
    if (!validationResult || validationResult.valid) {
      return "";
    }

    return getFastaErrorMessage(validationResult, inputType.toUpperCase());
  };

  const errorMessage = getErrorMessage() || fieldError || "";
  const validMessage =
    validationResult?.valid && validationResult.numseq > 0
      ? validFastaMessage(validationResult.numseq)
      : null;

  return (
    <FastaTextareaStatus
      id={id}
      value={value}
      onChange={handleChange}
      placeholder={placeholder}
      disabled={disabled}
      className={className}
      error={errorMessage}
      validMessage={validMessage}
    />
  );
}

export function validFastaMessage(numseq: number): string {
  return `✓ Valid FASTA with ${String(numseq)} sequence${numseq !== 1 ? "s" : ""}`;
}

interface FastaTextareaStatusProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder: string;
  error: string | null;
  validMessage: string | null;
  rows?: number;
  className?: string;
  disabled?: boolean;
}

export function FastaTextareaStatus({
  id,
  value,
  onChange,
  onBlur,
  placeholder,
  error,
  validMessage,
  rows,
  className,
  disabled,
}: FastaTextareaStatusProps) {
  const hasError = Boolean(error);
  return (
    <div className="space-y-2">
      <ServiceTextarea
        id={id}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onBlur={onBlur}
        placeholder={placeholder}
        rows={rows}
        disabled={disabled}
        aria-invalid={hasError || undefined}
        variant={!hasError && validMessage ? "valid" : undefined}
        className={className}
      />

      {/* Every state renders the same text in the same reserved height, so the
          card does not resize as the state changes. */}
      <p
        role="status"
        className={cn(
          "min-h-5 text-sm",
          hasError ? "text-destructive" : "text-success",
        )}
      >
        {hasError ? error : validMessage}
      </p>
    </div>
  );
}
