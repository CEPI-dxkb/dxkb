import type { ReactNode } from "react";
import Link from "next/link";
import { Dna, LifeBuoy } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const linkClassName =
  "text-primary underline dark:text-link dark:hover:text-foreground";

interface ContactOption {
  title: string;
  description: string;
  icon: ReactNode;
  body: ReactNode;
  action: ReactNode;
}

const contactOptions: ContactOption[] = [
  {
    title: "DXKB Support",
    description: "Questions about DXKB, bug reports and feedback",
    icon: <LifeBuoy className="size-6 text-secondary" />,
    body: (
      <>
        Email{" "}
        <a href="mailto:help@dxkb.org" className={linkClassName}>
          help@dxkb.org
        </a>{" "}
        or use the contact form. For a problem, include the page address, what
        you did and any error message you saw.
      </>
    ),
    action: (
      <Button variant="cta" nativeButton={false} render={<Link href="/contact" />}>
        Contact Us
      </Button>
    ),
  },
  {
    title: "BV-BRC Support",
    description: "Questions about BV-BRC data and analysis tools",
    icon: <Dna className="size-6 text-secondary" />,
    body: (
      <>
        DXKB is built on BV-BRC. Questions about its data, annotations or
        analysis methods can also go to{" "}
        <a href="mailto:help@bv-brc.org" className={linkClassName}>
          help@bv-brc.org
        </a>
        .
      </>
    ),
    action: (
      <Button
        variant="cta"
        nativeButton={false}
        render={
          <a
            href="https://www.bv-brc.org/docs/"
            target="_blank"
            rel="noopener noreferrer"
          />
        }
      >
        BV-BRC Documentation
      </Button>
    ),
  },
];

const ContactUs = () => {
  return (
    <section className="py-12">
      <div className="container mx-auto px-4">
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="mb-4 text-2xl font-bold">Still Need Help?</h2>
          <p className="mb-8 text-muted-foreground">
            Reach us by email or through the contact form.
          </p>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {contactOptions.map((option) => (
              <Card key={option.title}>
                <CardHeader>
                  <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-secondary/20">
                    {option.icon}
                  </div>
                  <CardTitle className="text-center">{option.title}</CardTitle>
                  <CardDescription className="text-center">
                    {option.description}
                  </CardDescription>
                </CardHeader>
                <CardContent className="text-center">
                  <p className="mb-4 text-sm">{option.body}</p>
                  {option.action}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default ContactUs;
