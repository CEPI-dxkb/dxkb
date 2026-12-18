"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAuthActions } from "@/lib/auth/provider";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { hardNavigate } from "@/lib/auth/hard-navigate";
import { safePostAuthDestination } from "@/lib/auth/redirect";
import { showToast } from "@/lib/lazy-toast";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import { AuthSubmitError } from "@/components/auth/auth-submit-error";
import { SignupPasswordFields, SignupProfileFields } from "./sign-up-fields";
import { useSignupForm } from "./use-signup-form";

export interface SignupViewProps {
  /** The page's `?redirect=` (first value, `/` when absent); run through `safePostAuthDestination` before use. */
  redirectTo: string;
  /** What the visitor was opening, from `signInPrompt(redirectTo)`; `null` keeps the usual description. */
  prompt: string | null;
  /** Href of the "Sign in" link, from `authLinkHref("/sign-in", redirectTo)`. */
  signInHref: string;
}

/** Both the prompt and the cross-link are computed on the server, so the view reads no search params. */
export function SignupView({ redirectTo, prompt, signInHref }: SignupViewProps) {
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { signUp } = useAuthActions();

  const form = useSignupForm(async (value) => {
    setIsSubmitting(true);
    setError("");
    setAttempt((count) => count + 1);
    await signUp(value)
      .then(async () => {
        await showToast(
          "success",
          "Account created successfully. Welcome to DXKB!",
          { closeButton: true },
        );
        hardNavigate(safePostAuthDestination(redirectTo));
      })
      .catch((cause: unknown) => {
        setError(
          formatUserFacingErrorMessage(cause, "Sign up failed. Please try again."),
        );
      })
      .finally(() => {
        setIsSubmitting(false);
      });
  });

  return (
    <div className="flex items-center justify-center p-4">
      <Card className="w-full max-w-lg">
        <CardHeader className="space-y-1">
          <CardTitle variant="page" className="text-center">
            Create an account
          </CardTitle>
          <CardDescription variant="balanced" className="text-center">
            {prompt ?? "Enter your information to create your account"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* zod reports empty fields inline, so native `required` bubbles stay off */}
          <form
            noValidate
            action={() => {
              void form.handleSubmit();
            }}
            className="space-y-4"
          >
            {error && <AuthSubmitError key={attempt} message={error} />}

            <SignupProfileFields form={form} disabled={isSubmitting} />
            <SignupPasswordFields form={form} disabled={isSubmitting} />

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? "Creating account..." : "Create account"}
            </Button>

            <div className="text-center text-sm">
              Already have an account?{" "}
              <Link
                href={signInHref}
                className="font-medium text-primary hover:underline dark:text-link"
              >
                Sign in
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
