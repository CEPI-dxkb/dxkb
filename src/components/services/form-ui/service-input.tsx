import type * as React from "react";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export function ServiceInput({
  className,
  ...props
}: React.ComponentProps<typeof Input>) {
  return <Input className={cn("service-card-input", className)} {...props} />;
}

/**
 * `compact` is a short box (a list of accessions): two rows tall at least,
 * where the base is 12rem, and the text still grows it up to the same cap.
 */
export function ServiceTextarea({
  className,
  size = "default",
  ...props
}: React.ComponentProps<typeof Textarea> & { size?: "default" | "compact" }) {
  return (
    <Textarea
      data-size={size}
      className={cn("service-card-textarea", className)}
      {...props}
    />
  );
}
