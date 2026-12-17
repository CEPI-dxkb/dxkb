import { AlertCircle } from "lucide-react";
import type { ReactNode } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { formatUserFacingErrorMessage } from "@/lib/utils";

type RetryAlertText =
  | {
      /** The condensed `error` text, or `fallback` when it has no message of its own. */
      error: unknown;
      fallback: string;
      message?: undefined;
    }
  | { message: NonNullable<ReactNode>; error?: undefined; fallback?: undefined };

type RetryAlertProps = RetryAlertText & {
  title?: ReactNode;
  /** The Retry's request is running. */
  retrying?: boolean;
  /** Without it the alert has no Retry. */
  onRetry?: () => void;
  size?: "default" | "sm";
  retrySize?: "xs" | "sm" | "toolbar";
  keepFocus?: boolean;
  className?: string;
  /** Extra content between the message and the Retry. */
  children?: ReactNode;
};

export function RetryAlert({
  title,
  retrying = false,
  onRetry,
  size,
  retrySize,
  keepFocus,
  className,
  children,
  ...text
}: RetryAlertProps) {
  return (
    <Alert
      variant="destructive"
      size={size}
      className={className}
      aria-busy={retrying || undefined}
    >
      <AlertCircle aria-hidden="true" />
      {title !== undefined && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription>
        <p className="wrap-break-word">
          {text.fallback === undefined
            ? text.message
            : formatUserFacingErrorMessage(text.error, text.fallback)}
        </p>
        {children}
        {onRetry !== undefined && (
          <QueryRetryButton
            retrying={retrying}
            onRetry={onRetry}
            size={retrySize}
            keepFocus={keepFocus}
            variant="outline-foreground"
          />
        )}
      </AlertDescription>
    </Alert>
  );
}
