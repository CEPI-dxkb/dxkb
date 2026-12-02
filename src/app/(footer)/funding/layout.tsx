import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Our Funding",
};

/** Only gives the client page its title. */
export default function FundingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
