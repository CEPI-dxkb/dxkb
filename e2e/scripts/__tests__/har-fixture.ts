import fs from "node:fs";
import path from "node:path";

export interface MinimalEntry {
  request: {
    method: string;
    url: string;
    headers?: { name: string; value: string }[];
    postData?: { text: string };
  };
  response: {
    status: number;
    headers?: { name: string; value: string }[];
    content?: { text?: string };
    redirectURL?: string;
    cookies?: unknown[];
  };
}

// `indent` mirrors `sanitizeHar`, which rewrites the HAR with
// `JSON.stringify(…, 2)`; the guard sees that pretty-printed form.
function buildHar(entries: MinimalEntry[], indent?: number): string {
  return JSON.stringify({ log: { version: "1.2", entries } }, null, indent);
}

export function writeHar(
  dir: string,
  name: string,
  entries: MinimalEntry[],
  indent?: number,
): string {
  const harPath = path.join(dir, name);
  fs.writeFileSync(harPath, buildHar(entries, indent));
  return harPath;
}
