import type { Metadata } from "next";
import ContactUs from "./components/contact-us";
import HelpTopics from "./components/help-topics";
import HelpFAQs from "./components/help-faqs";
import FooterHeader from "@/components/headers/footer-header";

export const metadata: Metadata = {
  title: "Help",
};

const Help = () => {
  return (
    <div className="min-h-screen bg-background">
      <FooterHeader title="How can we help you?" />

      <p className="mx-auto max-w-2xl px-4 pt-12 text-center text-muted-foreground">
        Find your way around DXKB, read the documentation for its analysis
        services, or get in touch with the team.
      </p>

      <HelpTopics />

      <HelpFAQs />

      <ContactUs />
    </div>
  );
};

export default Help;
