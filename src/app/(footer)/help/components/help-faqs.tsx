import type { ReactNode } from "react";
import Link from "next/link";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { footerPageLinkClass } from "@/components/footers/footer-page-link";

interface HelpFaq {
  question: string;
  answer: ReactNode;
}

const helpFaqs: HelpFaq[] = [
  {
    question: "Do I need an account?",
    answer: (
      <>
        No account is needed to browse organisms, search the database or read
        about the analysis services. Signing in is required to submit jobs,
        use your workspace, view your jobs and use the Copilot.{" "}
        <Link href="/sign-up" className={footerPageLinkClass}>
          Create an account
        </Link>{" "}
        to get started.
      </>
    ),
  },
  {
    question: "Can I sign in with my BV-BRC account?",
    answer:
      "Yes. DXKB and BV-BRC share accounts, so the same username and password work on both sites. Jobs and workspace files are shared between them too.",
  },
  {
    question: "How do I run an analysis?",
    answer: (
      <>
        Pick a service from the{" "}
        <Link href="/services" className={footerPageLinkClass}>
          services catalog
        </Link>
        , fill in its form and submit it. Each service page links its own
        tutorial, quick reference and, where one exists, an instructional
        video.
      </>
    ),
  },
  {
    question: "Where do my job results go?",
    answer: (
      <>
        Each job writes its results to the output folder you choose in your{" "}
        <Link href="/workspace" className={footerPageLinkClass}>
          workspace
        </Link>
        . You can follow a job&apos;s progress on the{" "}
        <Link href="/jobs" className={footerPageLinkClass}>
          Jobs
        </Link>{" "}
        page and set a default output folder in{" "}
        <Link href="/settings" className={footerPageLinkClass}>
          Settings
        </Link>
        .
      </>
    ),
  },
  {
    question: "How do I use my own data?",
    answer:
      "Upload files to your workspace, then select them as inputs on any service form.",
  },
  {
    question: "How do I cite DXKB?",
    answer: (
      <>
        See the{" "}
        <Link href="/citations" className={footerPageLinkClass}>
          Citations
        </Link>{" "}
        page for how to cite DXKB and BV-BRC in publications and proposals.
      </>
    ),
  },
];

const HelpFAQs = () => {
  return (
    <section className="bg-background py-12">
      <div className="container mx-auto px-4">
        <h2 className="mb-8 text-center text-2xl font-bold">
          Frequently Asked Questions
        </h2>
        <div className="mx-auto max-w-3xl">
          <Accordion multiple>
            {helpFaqs.map((faq) => (
              <AccordionItem key={faq.question} value={faq.question}>
                <AccordionTrigger>{faq.question}</AccordionTrigger>
                <AccordionContent>{faq.answer}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
          <p className="mt-6 text-center text-sm text-muted-foreground">
            More questions are answered on the{" "}
            <Link href="/faq" className={footerPageLinkClass}>
              FAQ page
            </Link>
            .
          </p>
        </div>
      </div>
    </section>
  );
};

export default HelpFAQs;
