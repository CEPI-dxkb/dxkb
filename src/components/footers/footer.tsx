import Link from "next/link";
import Logo from "@/components/ui/logo";
import ThemeContent from "@/components/ui/theme-content";

interface FooterLink {
  name: string;
  url: string;
}

interface FooterSection {
  title: string;
  titleUrl?: string;
  links: FooterLink[];
}

const isExternalUrl = (url: string): boolean => {
  return url.startsWith("http") || url.startsWith("https");
};

const footerLinks: FooterSection[] = [
  {
    title: "ABOUT",
    titleUrl: "/about",
    links: [
      { name: "Funding", url: "/funding" },
      { name: "Our Team", url: "/team" },
    ],
  },
  {
    title: "UPDATES",
    links: [
      { name: "Citations", url: "/citations" },
      { name: "Community News", url: "/news" },
      { name: "Publications", url: "/publications" },
    ],
  },
  {
    title: "FAQ",
    titleUrl: "/faq",
    links: [
      { name: "Documentation", url: "https://docs.dxkb.org/docs/help/about" },
      { name: "Related Resources", url: "/related-resources" },
    ],
  },
  {
    title: "HELP",
    titleUrl: "/help",
    links: [
      { name: "Contact Us", url: "/contact" },
      { name: "Privacy Policy", url: "/privacy-policy" },
      {
        name: "Walkthroughs",
        url: "https://docs.dxkb.org/docs/bv-brc/resources",
      },
    ],
  },
];

const Footer = () => {
  return (
    <footer data-site-footer className="bg-primary py-8 text-white">
      <div className="mx-auto w-full px-12">
        <div className="grid gap-8 md:grid-cols-[40%_60%]">
          <div id="website-info" className="order-2 flex flex-col md:order-1">
            <Logo
              variant="logo-text-white"
              alt="DXKB Logo"
              width={100}
              height={32}
              className="h-14 w-auto self-start"
              priority
            />
            <span className="mt-5 text-xl font-semibold">
              <ThemeContent type="funding-title" as="span" />
            </span>
            <span className="mt-1 text-sm text-white/80">
              <ThemeContent type="funding-statement" as="span" />
            </span>
          </div>
          <div
            id="footer-links"
            className="order-1 grid grid-cols-2 gap-4 md:order-2 md:grid-cols-4"
          >
            {footerLinks.map((section) => (
              <div key={section.title}>
                <h4 className="footer-header">
                  {section.titleUrl ? (
                    <Link
                      href={section.titleUrl}
                      prefetch={false}
                      {...(isExternalUrl(section.titleUrl) && {
                        target: "_blank",
                        rel: "noopener noreferrer",
                      })}
                    >
                      {section.title}
                    </Link>
                  ) : (
                    section.title
                  )}
                </h4>
                <ul className="mb-2 space-y-4 md:space-y-6">
                  {section.links.map((link) => (
                    <li key={link.name}>
                      <Link
                        href={link.url}
                        prefetch={false}
                        className="footer-link"
                        {...(isExternalUrl(link.url) && {
                          target: "_blank",
                          rel: "noopener noreferrer",
                        })}
                      >
                        {link.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
