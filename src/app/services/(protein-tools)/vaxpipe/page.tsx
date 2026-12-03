import { serviceMetadata } from "@/lib/services/catalog";

import { VaxpipePageClient } from "./components/vaxpipe-page-client";

// The page carries its own title (not a layout): the run pages below it set
// theirs, and a plain-string layout title above them would clear the site
// suffix the root template adds.
export const metadata = serviceMetadata("vaxpipe");

export default function VaxpipePage() {
  return <VaxpipePageClient />;
}
