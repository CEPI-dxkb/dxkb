import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

// First visits to sign-in, sign-up, forgot-password and contact keep `sonner`, the
// service card title and the navbar's `serviceItems` table out of the first load:
// toasts go through `showToast`, labels come from `required-form-label.tsx`, and
// the sign-in and sign-up views take their redirect props from the server page.
const srcDir = resolve(__dirname, "../../..");

function valueImports(file: string, target: RegExp): string[] {
  const path = resolve(srcDir, file);
  return valueImportsMatching(readFileSync(path, "utf8"), dirname(path), target);
}

describe("auth and contact first load", () => {
  it("recognizes a static sonner import, type imports excepted", () => {
    const source = [
      'import { toast } from "sonner";',
      'import type { ExternalToast } from "sonner";',
    ].join("\n");

    expect(valueImportsMatching(source, srcDir, /^sonner$/)).toEqual(["sonner"]);
  });

  it.each([
    "components/auth/sign-in-form.tsx",
    "components/auth/su-login-dialog.tsx",
    "app/(auth)/sign-up/sign-up-view.tsx",
    "app/(footer)/contact/components/contact-form.tsx",
  ])("%s toasts through showToast, with no static sonner import", (file) => {
    expect(valueImports(file, /^sonner(?:\/|$)/)).toEqual([]);
    expect(valueImports(file, /^@\/lib\/lazy-toast$/)).toEqual([
      "@/lib/lazy-toast",
    ]);
  });

  it.each([
    "components/auth/sign-in-form.tsx",
    "app/(auth)/sign-in/sign-in-view.tsx",
    "app/(auth)/sign-up/sign-up-view.tsx",
    "app/(auth)/sign-up/sign-up-fields.tsx",
    "app/(auth)/forgot-password/forgot-password-view.tsx",
  ])("%s does not import the service form parts", (file) => {
    expect(
      valueImports(
        file,
        /^@\/components\/(?:forms\/required-form-components|services\/dialog-info-popup|services\/form-ui\/service-card)$/,
      ),
    ).toEqual([]);
  });

  it.each([
    "app/(auth)/sign-in/sign-in-view.tsx",
    "app/(auth)/sign-up/sign-up-view.tsx",
  ])("%s reads no search params and builds no prompt itself", (file) => {
    expect(valueImports(file, /^next\/navigation$/)).toEqual([]);
    expect(valueImports(file, /^@\/lib\/auth\/sign-in-prompt$/)).toEqual([]);
  });
});
