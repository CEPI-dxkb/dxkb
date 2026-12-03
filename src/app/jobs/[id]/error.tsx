"use client";

import {
  type RouteErrorProps,
  ViewErrorBoundary,
} from "@/components/errors/view-error-boundary";

export default function JobError(props: RouteErrorProps) {
  return (
    <ViewErrorBoundary
      {...props}
      title="Job could not be loaded"
      backHref="/jobs"
      backLabel="Back to jobs"
    />
  );
}
