"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

import { QueryRetryButton } from "@/components/views/query-retry-button";

interface RetryButtonProps {
  /**
   * An `error.tsx` boundary passes its `retry` prop: `reset` alone re-renders
   * the same failed server payload.
   */
  retry: () => void;
  label?: string;
}

export function RetryButton({ retry, label = "Retry" }: RetryButtonProps) {
  const [isRetrying, startRetry] = useTransition();

  return (
    <QueryRetryButton
      retrying={isRetrying}
      onRetry={() => {
        startRetry(retry);
      }}
      label={label}
    />
  );
}

export function RefreshRetryButton({ label }: { label?: string }) {
  const router = useRouter();
  return (
    <RetryButton
      retry={() => {
        router.refresh();
      }}
      label={label}
    />
  );
}
