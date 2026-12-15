import { Label } from "@/components/ui/label";

/**
 * A form label with the red "*". In a module of its own so the auth and
 * settings forms do not load `required-form-components.tsx`, which also pulls
 * in the service card title and the info-popup dialog.
 */
export function RequiredFormLabel({
  className,
  children,
  htmlFor,
}: {
  className?: string;
  children: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <Label htmlFor={htmlFor} variant="required" className={className}>
      {children}
      <span className="text-destructive">*</span>
    </Label>
  );
}
