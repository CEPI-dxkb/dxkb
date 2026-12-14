import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { formatUserFacingErrorMessage } from "@/lib/utils";

/**
 * A part whose code did not load (a lazy details panel, a toolbar menu's popup): what did not
 * load, the original reason condensed (`fallback` when it has none), and a Retry that loads it
 * again. Kept apart from `PanelBand`, so a toolbar menu's first load does not carry the band.
 */
export function PanelLoadError({
  title,
  error,
  fallback,
  retrying,
  onRetry,
}: {
  title: string;
  error: unknown;
  fallback: string;
  /** The Retry's load is running. */
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="p-3">
      <Alert variant="destructive">
        <AlertCircle />
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>
          <p>{formatUserFacingErrorMessage(error, fallback)}</p>
          <QueryRetryButton retrying={retrying} onRetry={onRetry} />
        </AlertDescription>
      </Alert>
    </div>
  );
}
