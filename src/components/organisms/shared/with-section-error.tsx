import type { ReactElement } from "react";

import { SectionError } from "./section-error";

/**
 * Renders a server section or its error with a Retry, since production redacts a thrown
 * server-component error to a digest. SectionError gets the message, not the error: dev React
 * cannot serialize a cause with no stack frame outside Node internals ("frame.join is not a
 * function"; docs/architecture.md → Data fetching).
 */
export async function withSectionError(
  section: string,
  load: () => Promise<ReactElement>,
): Promise<ReactElement> {
  try {
    return await load();
  } catch (error) {
    console.error(`[overview] ${section} could not be loaded:`, error);
    const message = error instanceof Error ? error.message : error;
    return <SectionError section={section} error={message} />;
  }
}
