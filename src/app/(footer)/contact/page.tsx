import type { Metadata } from "next";
import ContactForm from "./components/contact-form";
import FooterHeader from "@/components/headers/footer-header";

export const metadata: Metadata = {
  title: "Contact Us",
};

const ContactUs = () => {
  return (
    <div>
      <FooterHeader title="Contact Us" />

      <ContactForm />
    </div>
  )
}

export default ContactUs