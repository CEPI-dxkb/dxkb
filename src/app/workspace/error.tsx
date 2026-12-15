"use client";

import {
  type RouteErrorProps,
  ViewErrorBoundary,
} from "@/components/errors/view-error-boundary";

export default function WorkspaceError(props: RouteErrorProps) {
  return (
    <ViewErrorBoundary
      {...props}
      title="Workspace could not be loaded"
      backHref="/workspace"
      backLabel="Back to Workspace"
    />
  );
}
