"use client";

import { SignInForm } from "@/components/auth/sign-in-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { hardNavigate } from "@/lib/auth/hard-navigate";

export interface SigninViewProps {
  /** The page's `?redirect=` (first value, `/` when absent); run through `safePostAuthDestination` before use. */
  redirectTo: string;
  /** What the visitor was opening, from `signInPrompt(redirectTo)`; `null` keeps the usual description. */
  prompt: string | null;
  /** Href of the "Sign up on DXKB" link, from `authLinkHref("/sign-up", redirectTo)`. */
  signUpHref: string;
}

/** Both the prompt and the cross-link are computed on the server, so the view reads no search params. */
export function SigninView({ redirectTo, prompt, signUpHref }: SigninViewProps) {
  return (
    <div className="flex items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
      <Card className="w-full max-w-md">
        <CardHeader className="mb-2 space-y-1">
          <CardTitle variant="page" className="text-center">
            Sign in to DXKB
          </CardTitle>
          <CardDescription variant="balanced" className="text-center">
            {prompt ?? "Enter your DXKB credentials to access your workspace"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SignInForm
            redirectTo={redirectTo}
            onSignedIn={hardNavigate}
            signUpHref={signUpHref}
          />
        </CardContent>
      </Card>
    </div>
  );
}
