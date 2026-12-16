import type { Metadata } from "next";
import { authLinkHref, signInPrompt } from "@/lib/auth/sign-in-prompt";
import { redirectSignedInUser } from "@/lib/auth/server/page-auth";
import { SignupView } from "./sign-up-view";

export const metadata: Metadata = {
  title: "Sign Up",
};

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string | string[] }>;
}) {
  const { redirect } = await searchParams;
  await redirectSignedInUser(redirect);
  // The first value of a repeated `?redirect=`, as `URLSearchParams.get` read it.
  const redirectTo = (Array.isArray(redirect) ? redirect[0] : redirect) || "/";
  return (
    <SignupView
      redirectTo={redirectTo}
      prompt={signInPrompt(redirectTo)}
      signInHref={authLinkHref("/sign-in", redirectTo)}
    />
  );
}
