import type { ReactNode } from "react";
import Link from "next/link";
import { BookOpen, FlaskConical, Rocket, UserCog } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { publicWorkspacesLabel } from "@/lib/services/workspace/path-utils";
import { footerPageHoverLinkClass } from "@/components/footers/footer-page-link";

interface HelpLink {
  name: string;
  href: string;
  external?: boolean;
}

interface HelpTopic {
  title: string;
  description: string;
  icon: ReactNode;
  links: HelpLink[];
}

const bvbrcDocs = "https://www.bv-brc.org/docs";

const helpTopics: HelpTopic[] = [
  {
    title: "Getting Started",
    description: "Find your way around DXKB",
    icon: <Rocket className="size-6 text-secondary" />,
    links: [
      { name: "Create an account", href: "/sign-up" },
      { name: "Sign in", href: "/sign-in" },
      { name: "Browse viruses", href: "/organisms/viruses" },
      { name: "Browse bacteria", href: "/organisms/bacteria" },
      { name: "Search the database", href: "/search" },
      { name: "Ask the DXKB Copilot", href: "/copilot" },
    ],
  },
  {
    title: "Running Analyses",
    description: "Submit jobs and work with their results",
    icon: <FlaskConical className="size-6 text-secondary" />,
    links: [
      { name: "Browse analysis services", href: "/services" },
      { name: "Track your jobs", href: "/jobs" },
      { name: "Open your workspace", href: "/workspace" },
      { name: `Explore ${publicWorkspacesLabel}`, href: "/workspace/public" },
    ],
  },
  {
    title: "Your Account",
    description: "Manage your profile and preferences",
    icon: <UserCog className="size-6 text-secondary" />,
    links: [
      { name: "Edit your profile", href: "/settings" },
      { name: "Change your password", href: "/settings" },
      { name: "Set a default job output folder", href: "/settings" },
      { name: "Reset a forgotten password", href: "/forgot-password" },
      { name: "Privacy policy", href: "/privacy-policy" },
    ],
  },
  {
    title: "Documentation",
    description: "Guides from BV-BRC, which powers DXKB",
    icon: <BookOpen className="size-6 text-secondary" />,
    links: [
      { name: "Documentation home", href: `${bvbrcDocs}/`, external: true },
      {
        name: "Service tutorials",
        href: `${bvbrcDocs}/tutorial/index.html`,
        external: true,
      },
      {
        name: "Quick references",
        href: `${bvbrcDocs}/quick_references/index.html`,
        external: true,
      },
      {
        name: "Video tutorials",
        href: `${bvbrcDocs}/videos/index.html`,
        external: true,
      },
    ],
  },
];

const HelpTopics = () => {
  return (
    <section className="py-12">
      <div className="container mx-auto px-4">
        <h2 className="mb-8 text-center text-2xl font-bold">Help Topics</h2>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
          {helpTopics.map((topic) => (
            <Card key={topic.title}>
              <CardHeader className="pb-4">
                <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-secondary/20">
                  {topic.icon}
                </div>
                <CardTitle>{topic.title}</CardTitle>
                <CardDescription>{topic.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 text-sm">
                  {topic.links.map((link) => (
                    <li key={link.name}>
                      {link.external ? (
                        <a
                          href={link.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={footerPageHoverLinkClass}
                        >
                          {link.name}
                        </a>
                      ) : (
                        <Link href={link.href} className={footerPageHoverLinkClass}>
                          {link.name}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
        <p className="mx-auto mt-6 max-w-3xl text-center text-sm text-muted-foreground">
          Every service page also links its own tutorial and quick reference
          from its header.
        </p>
      </div>
    </section>
  );
};

export default HelpTopics;
