import type { Metadata } from "next";

import { InfluenzaSearch } from "./influenza-search";

/** "Influenza Search | Advanced Search | DXKB": the root template adds the site, as for the `[type]` pages. */
export const metadata: Metadata = {
  title: "Influenza Search | Advanced Search",
};

/** The form is a client component and reads its `#fluSearch=` bookmark after mount: a server never sees the address fragment. */
export default function InfluenzaSearchPage() {
  return <InfluenzaSearch />;
}
