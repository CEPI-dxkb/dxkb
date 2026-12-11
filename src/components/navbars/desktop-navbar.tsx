"use client";

import dynamic from "next/dynamic";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  resourcesItems,
  featuredVirusItems,
  browseOrganismItems,
  dataTypeItems,
  serviceItems,
  type NavSection,
} from "@/components/navbars/navbar-links";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu";
import { ExternalLink, Search } from "lucide-react";
import { openCommandPalette } from "@/components/search/command-palette-events";
import { searchTypeIcon } from "@/components/search/all-types/search-type-icon";
import { SearchBar } from "@/components/search/search-bar";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import Logo from "@/components/ui/logo";
import { useAuth } from "@/lib/auth/provider";
import { workspaceUsername } from "@/lib/services/workspace/path-utils";
import { SuBanner } from "@/components/auth/su-banner";
import { SessionUnverifiedBanner } from "@/components/auth/session-unverified-banner";
import { NavbarThemeSwitcher } from "@/components/navbars/theme-switcher-navbar";
import {
  SignInRequiredIcon,
  signInRequiredLabel,
} from "@/components/auth/sign-in-required-icon";

// Workspace dropdown loads on first open (NavigationMenuContent mounts its children while open),
// keeping favorites/recents queries and workspace API helpers off every route's initial bundle.
const WorkspaceDropdownContent = dynamic(
  () =>
    import("@/components/navbars/workspace-dropdown-content").then(
      (module) => module.WorkspaceDropdownContent,
    ),
  { ssr: false },
);

// Signed-in navbar widgets load only for authenticated sessions.
const JobStatusPill = dynamic(
  () =>
    import("@/components/jobs/job-status-pill").then(
      (module) => module.JobStatusPill,
    ),
  { ssr: false },
);

const CopilotLauncher = dynamic(
  () =>
    import("@/components/copilot/copilot-launcher").then(
      (module) => module.CopilotLauncher,
    ),
  { ssr: false },
);

function AvatarPlaceholder() {
  return <div className="size-9 shrink-0" aria-hidden="true" />;
}

const UserAvatarDropdown = dynamic(
  () =>
    import("@/components/navbars/user-avatar-dropdown").then(
      (module) => module.UserAvatarDropdown,
    ),
  { ssr: false, loading: AvatarPlaceholder },
);

const serviceEntries = Object.entries(serviceItems) as unknown as [
  string,
  NavSection,
][];
const serviceColumns = [
  serviceEntries.slice(0, Math.ceil(serviceEntries.length / 2)),
  serviceEntries.slice(Math.ceil(serviceEntries.length / 2)),
];

const menuHeadingClass =
  "my-0.5 rounded-md bg-primary p-2 text-sm font-bold text-white";

const DesktopNavbar = () => {
  const { isAuthenticated, user } = useAuth();
  const wsUsername = workspaceUsername(user);

  const showServiceLock = (section: NavSection) =>
    !isAuthenticated && section.requiresAuth === true;

  const pathname = usePathname();
  const isHome = pathname === "/";

  return (
    <header className="hidden flex-col bg-primary text-white lg:flex">
      <div className="flex h-16 items-center justify-between px-4">
        <div className="flex shrink-0 items-center space-x-2">
          <Link id="dxkb-logo-desktop" href="/" className="shrink-0">
            <Logo
              variant="logo-white"
              width={100}
              height={44}
              className="h-8 w-auto shrink-0"
              priority
            />
          </Link>
          <span className="mt-0 self-start text-2xs font-semibold text-white/90 italic">
            v{process.env.NEXT_PUBLIC_APP_VERSION}
          </span>

          <NavigationMenu className="hidden w-full items-center justify-between lg:flex">
            <NavigationMenuList>
              <NavigationMenuItem id="browse-nav">
                <NavigationMenuTrigger variant="inverse">
                  Browse
                </NavigationMenuTrigger>
                <NavigationMenuContent>
                  <div className="grid grid-cols-2 gap-2 p-2 lg:w-115">
                    <div>
                      <h4 className={menuHeadingClass}>Viruses</h4>
                      <div className="grid">
                        <MenuLinks items={featuredVirusItems} />
                      </div>
                      <h4 className={menuHeadingClass}>Organisms</h4>
                      <div className="grid">
                        <MenuLinks items={browseOrganismItems} />
                      </div>
                    </div>
                    <div>
                      <h4 className={menuHeadingClass}>Data types</h4>
                      <div className="grid">
                        {dataTypeItems.map((item) => (
                          <NavigationMenuLink
                            key={item.href}
                            render={<Link href={item.href} />}
                            variant="workspace-nav"
                          >
                            <span className="flex items-center gap-2">
                              <span className="text-muted-foreground">
                                {searchTypeIcon(item.id)}
                              </span>
                              <span className="min-w-0 truncate">
                                {item.title}
                              </span>
                            </span>
                          </NavigationMenuLink>
                        ))}
                      </div>
                    </div>
                  </div>
                </NavigationMenuContent>
              </NavigationMenuItem>

              <NavigationMenuItem id="services-nav">
                <NavigationMenuTrigger variant="inverse">
                  Services
                </NavigationMenuTrigger>
                <NavigationMenuContent>
                  <div className="grid grid-cols-2 gap-2 p-2 lg:w-140">
                    {serviceColumns.map((column, colIdx) => (
                      <div key={colIdx} className="space-y-0">
                        {column.map(([key, section]) => (
                          <div key={key}>
                            <h4 className="my-0.5 rounded-md bg-primary p-2 text-sm font-bold text-white">
                              {section.title}
                            </h4>
                            <div className="space-y-0">
                              {section.items.map((item) => (
                                <NavigationMenuLink
                                  key={item.href}
                                  render={
                                    item.target === "_blank" ? (
                                      <a
                                        href={item.href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label={`${item.title} (opens in a new tab${showServiceLock(section) ? `, ${signInRequiredLabel}` : ""})`}
                                        className="my-0.5 block p-2 font-medium hover:bg-secondary/20"
                                      />
                                    ) : (
                                      <Link
                                        href={item.href}
                                        className="my-0.5 block p-2 font-medium hover:bg-secondary/20"
                                      />
                                    )
                                  }
                                >
                                  {item.title}
                                  {showServiceLock(section) && (
                                    <SignInRequiredIcon
                                      labelled={item.target === "_blank"}
                                    />
                                  )}
                                  {item.target === "_blank" && (
                                    <ExternalLink
                                      className="size-3 shrink-0 text-muted-foreground"
                                      strokeWidth={2.75}
                                      aria-hidden="true"
                                    />
                                  )}
                                </NavigationMenuLink>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </NavigationMenuContent>
              </NavigationMenuItem>

              <NavigationMenuItem id="workspace-nav">
                <NavigationMenuTrigger variant="inverse">
                  Workspace
                </NavigationMenuTrigger>
                <NavigationMenuContent>
                  <WorkspaceDropdownContent
                    isAuthenticated={isAuthenticated}
                    wsUsername={wsUsername}
                  />
                </NavigationMenuContent>
              </NavigationMenuItem>

              <NavigationMenuItem id="resources-nav">
                <NavigationMenuTrigger variant="inverse">
                  Resources
                </NavigationMenuTrigger>
                <NavigationMenuContent>
                  <ul className="grid w-100 gap-3 p-4 md:w-125 md:grid-cols-2 lg:w-125">
                    {resourcesItems.map((item) => (
                      <ListItem
                        key={item.title}
                        title={item.title}
                        href={item.href}
                        target={item.target}
                      >
                        {item.description}
                      </ListItem>
                    ))}
                  </ul>
                </NavigationMenuContent>
              </NavigationMenuItem>
            </NavigationMenuList>
          </NavigationMenu>
        </div>

        {/* The full search bar needs about 1280px: with the AskClark button, the job counters and the
            avatar, it pushes the navbar wider than the window, so the page scrolls sideways. Below that
            a button opens the command palette instead. The wrapper is a container so the bar can drop
            the "Advanced Search" label for an icon when what is left of the row is narrow (a signed-in
            header with jobs, where the job pill widens the right-hand group): the text field keeps
            around 150px at 1280px with all four job groups, instead of the 50-115px it had when the
            label never collapsed. */}
        {!isHome && (
          <div className="@container hidden flex-1 items-center justify-end px-2 xl:flex">
            <SearchBar className="max-w-250" showAdvanced collapseAdvanced />
          </div>
        )}
        {!isHome && (
          <div className="flex flex-1 items-center justify-end px-2 xl:hidden">
            <Button
              variant="ghost-inverse"
              size="sm"
              onClick={openCommandPalette}
              aria-label="Search"
              aria-keyshortcuts="Meta+K Control+K"
            >
              <Search size={18} aria-hidden />
            </Button>
          </div>
        )}

        <div className="flex items-center space-x-2">
          {!isAuthenticated && <NavbarThemeSwitcher />}
          <div className="flex items-center space-x-2">
            {!isAuthenticated && (
              <>
                <Link
                  href="/sign-in"
                  className={buttonVariants({
                    variant: "ghost",
                    size: "sm",
                    className: "text-white hover:bg-white/10 hover:text-white",
                  })}
                >
                  Sign In
                </Link>
                <Link
                  href="/sign-up"
                  className={buttonVariants({
                    variant: "outline",
                    size: "sm",
                    className:
                      "text-foreground hover:text-secondary hover:bg-white",
                  })}
                >
                  Sign Up
                </Link>
              </>
            )}

            {isAuthenticated && (
              <>
                <CopilotLauncher />
                <JobStatusPill />
                <UserAvatarDropdown />
              </>
            )}
          </div>
        </div>
      </div>
      <SuBanner />
      <SessionUnverifiedBanner />
    </header>
  );
};

function MenuLinks({
  items,
}: {
  items: { title: string; href: string }[];
}) {
  return items.map((item) => (
    <NavigationMenuLink
      key={item.href}
      render={<Link href={item.href} />}
      variant="workspace-nav"
    >
      {item.title}
    </NavigationMenuLink>
  ));
}

function ListItem({
  title,
  children,
  href,
  target,
  ...props
}: React.ComponentPropsWithoutRef<"li"> & {
  href: string;
  target?: "_self" | "_blank";
}) {
  const isExternal = target === "_blank";

  return (
    <li {...props}>
      <NavigationMenuLink
        render={
          isExternal ? (
            <a href={href} target="_blank" rel="noopener noreferrer" />
          ) : (
            <Link href={href} />
          )
        }
      >
        <div className="flex flex-col gap-1 text-sm">
          <div className="flex items-center gap-2 leading-none font-medium">
            {title}
            {isExternal && (
              <>
                <ExternalLink
                  className="size-3 shrink-0 text-muted-foreground"
                  strokeWidth={2.75}
                  aria-hidden="true"
                />{" "}
                <span className="sr-only">(opens in a new tab)</span>
              </>
            )}
          </div>
          <div className="line-clamp-2 text-muted-foreground">{children}</div>
        </div>
      </NavigationMenuLink>
    </li>
  );
}

export default DesktopNavbar;
