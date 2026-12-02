import { Lock } from "lucide-react";

/** The visually hidden phrase beside the lock, also used in `aria-label`s that replace a link's content. */
export const signInRequiredLabel = "sign-in required";

/**
 * The lock beside a menu item that needs an account, shown while signed out.
 * Inside an element with its own `aria-label` the hidden text is not read, so
 * that element adds `signInRequiredLabel` to its label and passes `labelled`.
 */
export function SignInRequiredIcon({
  labelled = false,
}: {
  labelled?: boolean;
}) {
  return (
    <>
      <Lock
        className="size-3 shrink-0 text-muted-foreground"
        strokeWidth={2.75}
        aria-hidden="true"
        data-testid="sign-in-required-icon"
      />
      {!labelled && (
        <>
          {" "}
          <span className="sr-only">({signInRequiredLabel})</span>
        </>
      )}
    </>
  );
}
