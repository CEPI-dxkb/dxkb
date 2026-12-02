import { ServiceSignInGate } from "@/components/services/service-sign-in-gate";

export default function ProteinToolsServicesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ServiceSignInGate>{children}</ServiceSignInGate>;
}
