"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";

import { SignInForm } from "@/components/auth/sign-in-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { hardNavigate } from "@/lib/auth/hard-navigate";
import { authLinkHref, signInPrompt } from "@/lib/auth/sign-in-prompt";

function SigninCard() {
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirect") || "/";
  const prompt = signInPrompt(redirectTo);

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
            signUpHref={authLinkHref("/sign-up", redirectTo)}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export function SigninView() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
          <Card className="w-full max-w-md">
            <CardHeader className="mb-2 space-y-1">
              <CardTitle variant="page" className="text-center">
                Sign in to DXKB
              </CardTitle>
              <CardDescription className="text-center">
                Loading...
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-center py-8">
                <Loader2 className="size-6 animate-spin" />
              </div>
            </CardContent>
          </Card>
        </div>
      }
    >
      <SigninCard />
    </Suspense>
  );
}
