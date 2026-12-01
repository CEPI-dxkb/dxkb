import { ServiceSignInGate } from "@/components/services/service-sign-in-gate";

export default function UtilitiesServicesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ServiceSignInGate>{children}</ServiceSignInGate>;
}
