"use client";

import {
  type RouteErrorProps,
  ViewErrorBoundary,
} from "@/components/errors/view-error-boundary";

export default function JobsError(props: RouteErrorProps) {
  return <ViewErrorBoundary {...props} title="Jobs could not be loaded" />;
}
