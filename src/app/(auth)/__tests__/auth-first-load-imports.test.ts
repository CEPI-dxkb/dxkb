import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

// The sign-in, sign-up, forgot-password and contact pages are first visits for
// many people, so their first load carries only what the page draws:
// - `sonner` loads on the first toast (`showToast` in `src/lib/lazy-toast.ts`),
//   not in the page's chunk; the Toaster is already deferred in the root layout.
// - the field labels come from `required-form-label.tsx`, not from
//   `required-form-components.tsx`, which also pulls in the service card title
//   and the info-popup dialog.
// - the sign-in and sign-up views take `redirectTo`, `prompt` and the
//   cross-link href as props from their server pages, so they need neither
//   `useSearchParams` nor `sign-in-prompt` (whose `serviceItems` table is the
//   whole navbar's service list).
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
