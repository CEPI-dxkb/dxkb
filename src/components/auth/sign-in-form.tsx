"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useForm } from "@tanstack/react-form";
import { Eye, EyeOff, Loader2, Lock, User } from "lucide-react";
import * as z from "@/lib/zod-mini";

import { AuthSubmitError } from "@/components/auth/auth-submit-error";
import { RequiredFormLabel } from "@/components/forms/required-form-label";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { FieldErrors, FieldItem } from "@/components/ui/tanstack-form";
import { useAuthActions } from "@/lib/auth/provider";
import { safePostAuthDestination } from "@/lib/auth/redirect";
import { showToast } from "@/lib/lazy-toast";
import { formatUserFacingErrorMessage } from "@/lib/utils";

const formSchema = z.object({
  username: z.string().check(z.minLength(1, { error: "Username is required" })),
  password: z.string().check(z.minLength(1, { error: "Password is required" })),
});

export interface SignInFormProps {
  /** Where the visitor wanted to go; run through `safePostAuthDestination` before use. */
  redirectTo: string;
  /**
   * Called with the safe destination after a successful sign-in (the form has
   * already toasted). It must not throw or reject: it runs inside the sign-in
   * try block, so a rejection would show as a failed sign-in although the user
   * is signed in.
   */
  onSignedIn: (destination: string) => void | Promise<void>;
  /** Href of the "Sign up on DXKB" link, e.g. `authLinkHref("/sign-up", redirectTo)`. */
  signUpHref: string;
  /**
   * The fields' `InputGroup` variant. `filled` gives them the white (light) or
   * page (dark) fill service fields use, for a form on a tinted service card;
   * the default keeps the `/sign-in` page's look.
   */
  fieldVariant?: "default" | "filled";
}

/**
 * The DXKB credentials form: fields, inline errors, forgot-password and sign-up
 * links. It draws no card or title and never navigates: `/sign-in` finishes
 * with a full page load, a service page unlocks in place (`onSignedIn`).
 */
export function SignInForm({
  redirectTo,
  onSignedIn,
  signUpHref,
  fieldVariant = "default",
}: SignInFormProps) {
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  // Stays true once sign-in worked: the page is about to change, so the button must not re-arm.
  const [done, setDone] = useState(false);
  const { signIn } = useAuthActions();
  const baseId = useId();
  const usernameId = `${baseId}-username`;
  const passwordId = `${baseId}-password`;

  const form = useForm({
    defaultValues: {
      username: "",
      password: "",
    },
    validators: { onChange: formSchema },
    onSubmit: async ({ value }) => {
      setError("");
      setAttempt((count) => count + 1);
      try {
        const destination = safePostAuthDestination(redirectTo);
        await signIn(value);
        await showToast("success", "Logged in successfully. Welcome to DXKB!", {
          closeButton: true,
        });
        setDone(true);
        await onSignedIn(destination);
      } catch (cause) {
        setError(
          formatUserFacingErrorMessage(
            cause,
            "Sign in failed. Please try again.",
          ),
        );
      }
    },
  });

  return (
    <>
      {/* zod reports empty fields inline, so native `required` bubbles stay off */}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
        className="space-y-4"
      >
        {error && <AuthSubmitError key={attempt} message={error} />}

        <form.Field name="username">
          {(field) => (
            <FieldItem>
              <RequiredFormLabel htmlFor={usernameId}>
                Username or email
              </RequiredFormLabel>
              <InputGroup variant={fieldVariant}>
                <InputGroupInput
                  placeholder="Enter your username or email"
                  id={usernameId}
                  name={field.name}
                  autoComplete="username"
                  value={field.state.value}
                  onChange={(e) => {
                    field.handleChange(e.target.value);
                  }}
                  onBlur={field.handleBlur}
                />
                <InputGroupAddon align="inline-start">
                  <User />
                </InputGroupAddon>
              </InputGroup>
              <FieldErrors field={field} />
            </FieldItem>
          )}
        </form.Field>

        <form.Field name="password">
          {(field) => (
            <FieldItem>
              <div className="flex items-center justify-between">
                <RequiredFormLabel htmlFor={passwordId}>
                  Password
                </RequiredFormLabel>
                <p className="text-xs text-primary dark:text-link">
                  <Link
                    href="/forgot-password"
                    className="underline-offset-4 transition-colors duration-300 hover:text-secondary hover:underline dark:hover:text-foreground"
                  >
                    Forgot your password?
                  </Link>
                </p>
              </div>
              <InputGroup variant={fieldVariant}>
                <InputGroupInput
                  id={passwordId}
                  name={field.name}
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={field.state.value}
                  onChange={(e) => {
                    field.handleChange(e.target.value);
                  }}
                  onBlur={field.handleBlur}
                  required
                />
                <InputGroupAddon align="inline-start">
                  <Lock />
                </InputGroupAddon>
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    onClick={() => {
                      setShowPassword(!showPassword);
                    }}
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                    <span className="sr-only">
                      {showPassword ? "Hide password" : "Show password"}
                    </span>
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
              <FieldErrors field={field} />
            </FieldItem>
          )}
        </form.Field>

        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <Button
              type="submit"
              className="w-full"
              disabled={isSubmitting || done}
            >
              {isSubmitting || done ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                "Sign In"
              )}
            </Button>
          )}
        </form.Subscribe>
      </form>

      <div className="mt-6 space-y-2 text-center">
        <p className="text-sm text-muted-foreground">
          Don&apos;t have an account?{" "}
          <Link
            href={signUpHref}
            className="font-medium text-primary transition-colors duration-300 hover:font-medium hover:text-secondary dark:text-link dark:hover:text-foreground"
          >
            Sign up on DXKB
          </Link>
        </p>
        <p className="mt-6 text-xs text-muted-foreground">
          <span className="font-bold">Note: </span>
          You may use your DXKB or BV-BRC username or email to sign in to this
          resource if you already had an account on one of those resources.
          While we are merging these resources together, you may sign in at
          those sites directly as well.
        </p>
      </div>
    </>
  );
}
