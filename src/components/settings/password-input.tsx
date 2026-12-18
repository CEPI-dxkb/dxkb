"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";

interface PasswordInputProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBlur?: () => void;
  /** Names the field in the toggle's label: "Show {label}" / "Hide {label}". */
  label: string;
  placeholder?: string;
  autoComplete?: string;
  disabled?: boolean;
  required?: boolean;
  variant?: ComponentProps<typeof InputGroup>["variant"];
  leadingIcon?: ReactNode;
}

export function PasswordInput({
  id,
  name,
  value,
  onChange,
  onBlur,
  label,
  placeholder,
  autoComplete,
  disabled,
  required,
  variant,
  leadingIcon,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <InputGroup variant={variant}>
      <InputGroupInput
        id={id}
        name={name}
        type={visible ? "text" : "password"}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        placeholder={placeholder}
        autoComplete={autoComplete}
        disabled={disabled}
        required={required}
      />
      {leadingIcon && (
        <InputGroupAddon align="inline-start">{leadingIcon}</InputGroupAddon>
      )}
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          type="button"
          size="icon-xs"
          onClick={() => { setVisible(!visible); }}
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}
