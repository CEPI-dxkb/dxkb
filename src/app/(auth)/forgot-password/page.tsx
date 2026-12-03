import type { Metadata } from "next";
import { redirectSignedInUser } from "@/lib/auth/server/page-auth";
import { ForgotPasswordView } from "./forgot-password-view";

export const metadata: Metadata = {
  title: "Forgot Password",
};

export default async function ForgotPasswordPage() {
  await redirectSignedInUser(undefined);
  return <ForgotPasswordView />;
}
