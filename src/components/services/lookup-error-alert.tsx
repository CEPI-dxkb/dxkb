import { RetryAlert } from "@/components/errors/retry-alert";

interface LookupErrorAlertProps {
  message: string;
  onRetry?: () => void;
}

/**
 * A failed field lookup, announced with the server's reason and a Retry so an
 * outage never reads as an empty result.
 */
export function LookupErrorAlert({ message, onRetry }: LookupErrorAlertProps) {
  return (
    <RetryAlert
      size="sm"
      retrySize="xs"
      keepFocus
      message={message}
      onRetry={onRetry}
    />
  );
}
