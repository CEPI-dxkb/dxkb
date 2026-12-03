import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Updates",
};

/** Only gives the client page its title. */
export default function UpdatesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
