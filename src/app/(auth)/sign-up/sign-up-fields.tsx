"use client";

import { Lock, Mail, MessageCircle, User } from "lucide-react";
import type { ReactNode } from "react";
import type { AnyFieldApi } from "@tanstack/react-form";
import type { SignupForm } from "./use-signup-form";
import { RequiredFormLabel } from "@/components/forms/required-form-label";
import { PasswordInput } from "@/components/settings/password-input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import {
  FieldErrors,
  FieldItem,
  FieldLabel,
} from "@/components/ui/tanstack-form";

interface SignupFieldsProps {
  form: Pick<SignupForm, "Field">;
  disabled: boolean;
}

interface SignupTextFieldProps {
  field: AnyFieldApi;
  label: string;
  placeholder: string;
  icon: ReactNode;
  disabled: boolean;
  required?: boolean;
}

function SignupTextField({
  field,
  label,
  placeholder,
  icon,
  disabled,
  required = false,
}: SignupTextFieldProps) {
  const name = field.name as string;
  return (
    <FieldItem>
      {required ? (
        <RequiredFormLabel>{label}</RequiredFormLabel>
      ) : (
        <FieldLabel field={field}>{label}</FieldLabel>
      )}
      <InputGroup>
        <InputGroupInput
          placeholder={placeholder}
          id={name}
          name={name}
          value={field.state.value as string}
          onChange={(event) => {
            field.handleChange(event.target.value);
          }}
          onBlur={field.handleBlur}
          disabled={disabled}
        />
        <InputGroupAddon align="inline-start">{icon}</InputGroupAddon>
      </InputGroup>
      <FieldErrors field={field} />
    </FieldItem>
  );
}

export function SignupProfileFields({ form, disabled }: SignupFieldsProps) {
  return (
    <>
      <form.Field name="first_name">
        {(field) => (
          <SignupTextField
            field={field}
            label="First name"
            placeholder="John"
            icon={<User />}
            disabled={disabled}
            required
          />
        )}
      </form.Field>

      <form.Field name="middle_name">
        {(field) => (
          <SignupTextField
            field={field}
            label="Middle name"
            placeholder="James"
            icon={<User />}
            disabled={disabled}
          />
        )}
      </form.Field>

      <form.Field name="last_name">
        {(field) => (
          <SignupTextField
            field={field}
            label="Last name"
            placeholder="Doe"
            icon={<User />}
            disabled={disabled}
            required
          />
        )}
      </form.Field>

      <form.Field name="username">
        {(field) => (
          <SignupTextField
            field={field}
            label="Username"
            placeholder="john.doe"
            icon={<Mail />}
            disabled={disabled}
            required
          />
        )}
      </form.Field>

      <form.Field name="email">
        {(field) => (
          <SignupTextField
            field={field}
            label="Email"
            placeholder="john.doe@example.com"
            icon={<Mail />}
            disabled={disabled}
            required
          />
        )}
      </form.Field>

      <form.Field name="affiliation">
        {(field) => (
          <SignupTextField
            field={field}
            label="Organization"
            placeholder="John Doe Inc."
            icon={<User />}
            disabled={disabled}
          />
        )}
      </form.Field>

      <form.Field name="organisms">
        {(field) => (
          <SignupTextField
            field={field}
            label="Organisms"
            placeholder="Enter organisms"
            icon={<User />}
            disabled={disabled}
          />
        )}
      </form.Field>

      <form.Field name="interests">
        {(field) => (
          <FieldItem>
            <FieldLabel field={field}>Interests</FieldLabel>
            <InputGroup>
              <InputGroupTextarea
                placeholder="Enter interests"
                id={field.name}
                name={field.name}
                value={field.state.value}
                onChange={(event) => {
                  field.handleChange(event.target.value);
                }}
                onBlur={field.handleBlur}
                disabled={disabled}
                className="max-h-32"
              />
              <InputGroupAddon align="inline-start" className="mt-0.75 self-start">
                <MessageCircle />
              </InputGroupAddon>
            </InputGroup>
            <FieldErrors field={field} />
          </FieldItem>
        )}
      </form.Field>
    </>
  );
}

export function SignupPasswordFields({ form, disabled }: SignupFieldsProps) {
  return (
    <>
      <form.Field name="password">
        {(field) => (
          <FieldItem>
            <RequiredFormLabel>Password</RequiredFormLabel>
            <PasswordInput
              id={field.name}
              name={field.name}
              placeholder="Enter a password"
              value={field.state.value}
              onChange={(event) => {
                field.handleChange(event.target.value);
              }}
              onBlur={field.handleBlur}
              label="password"
              disabled={disabled}
              required
              leadingIcon={<Lock />}
            />
            <FieldErrors field={field} />
          </FieldItem>
        )}
      </form.Field>

      <form.Field name="password_repeat">
        {(field) => (
          <FieldItem>
            <RequiredFormLabel>Confirm password</RequiredFormLabel>
            <PasswordInput
              id={field.name}
              name={field.name}
              placeholder="Enter a password"
              value={field.state.value}
              onChange={(event) => {
                field.handleChange(event.target.value);
              }}
              onBlur={field.handleBlur}
              label="confirmation password"
              disabled={disabled}
              required
              leadingIcon={<Lock />}
            />
            <FieldErrors field={field} />
          </FieldItem>
        )}
      </form.Field>
    </>
  );
}
