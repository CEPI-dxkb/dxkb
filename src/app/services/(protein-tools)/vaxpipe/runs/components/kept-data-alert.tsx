import { CloudOff } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { formatUserFacingErrorMessage } from "@/lib/utils";

interface KeptDataAlertProps {
  /** The failed read: its own message is shown, condensed. */
  error: unknown;
  /** Used when `error` carries no message. */
  fallbackMessage: string;
  /** What stays on screen: "state" (a run) or "list" (the runs list). */
  kept: "state" | "list";
  /** The clock time of the last good read, already formatted. */
  lastUpdated: string;
  /** Whether the page still polls, so the next read is automatic. */
  retryingAutomatically: boolean;
  /** A read is in flight. */
  retrying: boolean;
  onRetry: () => void;
}

/**
 * Shown over data that stays on screen after a failed read (TanStack keeps
 * `data` through a failed poll): when it is from, GoWe's real error, and a Retry.
 */
export function KeptDataAlert({
  error,
  fallbackMessage,
  kept,
  lastUpdated,
  retryingAutomatically,
  retrying,
  onRetry,
}: KeptDataAlertProps) {
  return (
    <Alert size="sm" role="status">
      <CloudOff aria-hidden="true" />
      <AlertDescription>
        <p className="text-foreground">
          {`Could not reach GoWe on the last update — showing the last known ${kept} from ${lastUpdated}.${retryingAutomatically ? " Retrying automatically." : ""}`}
        </p>
        <p>{formatUserFacingErrorMessage(error, fallbackMessage)}</p>
        <QueryRetryButton retrying={retrying} onRetry={onRetry} />
      </AlertDescription>
    </Alert>
  );
}
