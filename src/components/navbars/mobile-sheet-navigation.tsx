import { Fragment } from "react";
import {
  BookOpen,
  Bug,
  ChevronDown,
  FlaskConical,
  FolderOpen,
} from "lucide-react";
import { SignInRequiredIcon } from "@/components/auth/sign-in-required-icon";

import { MobileDecoratedSubSection } from "@/components/navbars/mobile-decorated-subsection";
import { MobileNavLink } from "@/components/navbars/mobile-nav-link";
import { MobileSubSectionLabel } from "@/components/navbars/mobile-subsection-label";
import { MobileSubSectionTrigger } from "@/components/navbars/mobile-subsection-trigger";
import { MobileWorkspaceSection } from "@/components/navbars/mobile-workspace-section";
import {
  browseOrganismItems,
  dataTypeItems,
  featuredVirusItems,
  resourcesItems,
  serviceItems,
  workspaceNavItems,
  type NavSection,
} from "@/components/navbars/navbar-links";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import Logo from "@/components/ui/logo";
import type { RecentFolder } from "@/lib/recent-workspace-folders";

interface MobileSheetNavigationProps {
  favoritePaths: string[];
  favoritesLoading?: boolean;
  favoritesError?: unknown;
  favoritesRetrying?: boolean;
  onRetryFavorites?: () => void;
  isAuthenticated: boolean;
  recentFolders: RecentFolder[];
  wsUsername: string;
}

const browseGroups = [
  { title: "Viruses", items: featuredVirusItems },
  { title: "Organisms", items: browseOrganismItems },
  { title: "Data types", items: dataTypeItems },
];
const totalBrowseItems = browseGroups.reduce(
  (count, group) => count + group.items.length,
  0,
);

function SectionTrigger({
  icon: Icon,
  count,
  children,
}: {
  icon: React.ElementType;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <CollapsibleTrigger className="group flex w-full items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 data-open:bg-secondary/5">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary/10 text-secondary transition-colors group-hover:bg-secondary/20 group-data-open:bg-secondary/20">
        <Icon className="size-4" />
      </div>
      <span className="flex-1 text-left text-sm font-semibold text-foreground">
        {children}
      </span>
      {count != null && (
        <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-white">
          {count}
        </span>
      )}
      <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-open:rotate-180" />
    </CollapsibleTrigger>
  );
}

export function MobileSheetNavigation({
  favoritePaths,
  favoritesLoading,
  favoritesError,
  favoritesRetrying,
  onRetryFavorites,
  isAuthenticated,
  recentFolders,
  wsUsername,
}: MobileSheetNavigationProps) {
  const totalServiceItems = Object.values(serviceItems).reduce(
    (count, section) => count + section.items.length,
    0,
  );
  const totalWorkspaceItems =
    workspaceNavItems.workspaces.items.length +
    workspaceNavItems.data.items.length +
    favoritePaths.length +
    recentFolders.length;

  return (
    <>
      <div className="relative bg-primary p-4 pb-5">
        <div className="flex items-start gap-1">
          <Logo
            variant="logo-white"
            width={100}
            height={40}
            className="h-8 w-auto"
            priority
          />
          <span className="mt-0.5 text-3xs font-semibold text-white/70">
            v{process.env.NEXT_PUBLIC_APP_VERSION}
          </span>
        </div>
        <div className="absolute inset-x-0 bottom-0 h-3 bg-linear-to-b from-primary to-transparent" />
      </div>

      <nav className="flex flex-col pb-6">
        <Collapsible>
          <SectionTrigger icon={Bug} count={totalBrowseItems}>
            Browse
          </SectionTrigger>
          <CollapsibleContent className="*:data-[slot=collapsible-divider]:hidden">
            <div className="flex flex-col px-5 pt-2 pb-3">
              {browseGroups.map((group) => (
                <Fragment key={group.title}>
                  <MobileSubSectionLabel>{group.title}</MobileSubSectionLabel>
                  {group.items.map((item) => (
                    <MobileNavLink key={item.href} href={item.href}>
                      {item.title}
                    </MobileNavLink>
                  ))}
                </Fragment>
              ))}
            </div>
          </CollapsibleContent>
        </Collapsible>

        <div className="mx-4 h-px bg-border" />

        <Collapsible>
          <SectionTrigger icon={FlaskConical} count={totalServiceItems}>
            Services
          </SectionTrigger>
          <CollapsibleContent className="*:data-[slot=collapsible-divider]:hidden">
            <div className="flex flex-col gap-1.5 px-5 pt-2 pb-3">
              {(
                Object.entries(serviceItems) as unknown as [
                  string,
                  NavSection,
                ][]
              ).map(([key, section]) => (
                <Collapsible key={key} className="group/sub">
                  <MobileDecoratedSubSection>
                    <MobileSubSectionTrigger>
                      {section.title}
                    </MobileSubSectionTrigger>
                    <CollapsibleContent className="*:data-[slot=collapsible-divider]:hidden">
                      <div className="flex flex-col pb-1">
                        {section.items.map((item) => (
                          <MobileNavLink
                            key={item.href}
                            href={item.href}
                            target={item.target}
                          >
                            {item.title}
                            {!isAuthenticated && section.requiresAuth && (
                              <SignInRequiredIcon />
                            )}
                          </MobileNavLink>
                        ))}
                      </div>
                    </CollapsibleContent>
                  </MobileDecoratedSubSection>
                </Collapsible>
              ))}
            </div>
          </CollapsibleContent>
        </Collapsible>

        <div className="mx-4 h-px bg-border" />

        <Collapsible>
          <SectionTrigger icon={FolderOpen} count={totalWorkspaceItems}>
            Workspace
          </SectionTrigger>
          <CollapsibleContent className="*:data-[slot=collapsible-divider]:hidden">
            <MobileWorkspaceSection
              favoritePaths={favoritePaths}
              favoritesLoading={favoritesLoading}
              favoritesError={favoritesError}
              favoritesRetrying={favoritesRetrying}
              onRetryFavorites={onRetryFavorites}
              isAuthenticated={isAuthenticated}
              recentFolders={recentFolders}
              wsUsername={wsUsername}
            />
          </CollapsibleContent>
        </Collapsible>

        <div className="mx-4 h-px bg-border" />

        <Collapsible>
          <SectionTrigger icon={BookOpen} count={resourcesItems.length}>
            Resources
          </SectionTrigger>
          <CollapsibleContent className="*:data-[slot=collapsible-divider]:hidden">
            <div className="flex flex-col px-5 pt-2 pb-3">
              {resourcesItems.map((item) => (
                <MobileNavLink
                  key={item.href}
                  href={item.href}
                  target={item.target}
                >
                  {item.title}
                </MobileNavLink>
              ))}
            </div>
          </CollapsibleContent>
        </Collapsible>
      </nav>
    </>
  );
}
