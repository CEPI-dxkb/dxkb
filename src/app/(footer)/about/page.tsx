import type { Metadata } from "next";
import React from "react";
import FooterHeader from "@/components/headers/footer-header";

export const metadata: Metadata = {
  title: "About",
};

const About = () => {
  return (
    <div id="about-container">
      <FooterHeader title="About DXKB" />
      <div className="about-section">
        <div id="about-text" className="flex flex-col gap-4 text-center text-sm md:text-lg">
          <p>
            The Disease X Knowledge Base (DXKB) is an information system designed
            to support the discovery and development of immunogens for vaccine
            design, focusing on viral pathogens that may cause outbreaks of human
            disease. The DXKB contains curated data, custom visualizations,
            services, and artificial intelligence-based models intended to
            accelerate vaccine development.
          </p>
          <p>
            The DXKB is hosted by researchers at the University of Chicago
            Consortium for Advanced Science and Engineering (CASE). The resource
            is freely available to the public.
          </p>
        </div>
      </div>
    </div>
  );
};

export default About;
