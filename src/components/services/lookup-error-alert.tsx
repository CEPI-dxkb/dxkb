import { RetryAlert } from "@/components/errors/retry-alert";

interface LookupErrorAlertProps {
  message: string;
  onRetry?: () => void;
  retrying?: boolean;
}

/**
 * A failed field lookup, announced with the server's reason and a Retry so an
 * outage never reads as an empty result.
 */
export function LookupErrorAlert({
  message,
  onRetry,
  retrying,
}: LookupErrorAlertProps) {
  return (
    <RetryAlert
      size="sm"
      retrySize="xs"
      keepFocus
      message={message}
      onRetry={onRetry}
      retrying={retrying}
    />
  );
}
