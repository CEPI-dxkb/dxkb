import type { Metadata } from "next";
import { authLinkHref, signInPrompt } from "@/lib/auth/sign-in-prompt";
import { redirectSignedInUser } from "@/lib/auth/server/page-auth";
import { SigninView } from "./sign-in-view";

export const metadata: Metadata = {
  title: "Sign In",
};

export default async function SigninPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string | string[] }>;
}) {
  const { redirect } = await searchParams;
  await redirectSignedInUser(redirect);
  // The first value of a repeated `?redirect=`, as `URLSearchParams.get` read it.
  const redirectTo = (Array.isArray(redirect) ? redirect[0] : redirect) || "/";
  return (
    <SigninView
      redirectTo={redirectTo}
      prompt={signInPrompt(redirectTo)}
      signUpHref={authLinkHref("/sign-up", redirectTo)}
    />
  );
}
