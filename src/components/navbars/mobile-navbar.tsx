"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";

import { NavbarThemeSwitcher } from "@/components/navbars/theme-switcher-navbar";
import { Command as CommandIcon, Menu, Search, ChevronUp } from "lucide-react";

import { workspaceUsername } from "@/lib/services/workspace/path-utils";
import { SearchBar } from "@/components/search/search-bar";
import { openCommandPalette } from "@/components/search/command-palette-events";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { useAuth } from "@/lib/auth/provider";
import Logo from "@/components/ui/logo";
import { SuBanner } from "@/components/auth/su-banner";
import { SessionUnverifiedBanner } from "@/components/auth/session-unverified-banner";

// The mobile sheet (Sheet primitive, favorites/recents queries, navigation sections)
// loads on first tap, keeping it out of every route's initial bundle.
const MobileNavSheet = dynamic(
  () =>
    import("@/components/navbars/mobile-nav-sheet").then(
      (module) => module.MobileNavSheet,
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

const useMobileNavbar = () => {
  const { isAuthenticated, user } = useAuth();
  const wsUsername = workspaceUsername(user);
  const pathname = usePathname();
  const isHome = pathname === "/";
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [sheetMounted, setSheetMounted] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 63.999rem)");
    const updateViewport = () => {
      setIsMobileViewport(mediaQuery.matches);
    };
    updateViewport();
    mediaQuery.addEventListener("change", updateViewport);
    return () => {
      mediaQuery.removeEventListener("change", updateViewport);
    };
  }, []);

  return (
    <header className="flex flex-col bg-primary lg:hidden">
      <div className="flex h-16 items-center justify-between px-3 text-primary-foreground sm:px-4">
        <div className="flex items-center gap-2 sm:gap-4">
          <Button
            ref={menuTriggerRef}
            variant="ghost-inverse"
            aria-label="Open navigation menu"
            aria-expanded={isSheetOpen}
            aria-haspopup="dialog"
            className="group"
            onClick={() => {
              setSheetMounted(true);
              setIsSheetOpen(true);
            }}
          >
            <Menu
              aria-hidden="true"
              className="scale-125 text-primary-foreground transition-transform duration-300 group-hover:scale-150"
              data-icon="inline-start"
            />
          </Button>
          {sheetMounted && (
            <MobileNavSheet
              open={isSheetOpen}
              onOpenChange={setIsSheetOpen}
              isAuthenticated={isAuthenticated}
              wsUsername={wsUsername}
              finalFocus={menuTriggerRef}
            />
          )}

          <Link id="dxkb-logo-mobile" href="/">
            <Logo
              variant="logo-icon"
              width={474}
              height={527}
              className="h-10 w-auto"
              priority
            />
          </Link>
          <span className="mt-0 self-start text-2xs font-semibold text-white/90 italic max-sm:hidden">
            v{process.env.NEXT_PUBLIC_APP_VERSION}
          </span>
        </div>

        <div className="flex items-center space-x-1 sm:space-x-2">
          <Button
            variant="ghost-inverse"
            size="header-icon"
            className="max-sm:hidden"
            onClick={openCommandPalette}
            aria-label="Open command palette"
            aria-keyshortcuts="Meta+K Control+K"
          >
            <CommandIcon size={18} />
          </Button>
          {!isHome && (
            <Button
              variant="ghost-inverse"
              size="header-icon"
              onClick={() => {
                setIsSearchOpen(!isSearchOpen);
              }}
              aria-label={isSearchOpen ? "Close search" : "Open search"}
            >
              {isSearchOpen ? <ChevronUp size={18} /> : <Search size={18} />}
            </Button>
          )}

          {!isAuthenticated && <NavbarThemeSwitcher />}

          {!isAuthenticated && (
            <>
              <Link
                href="/sign-in"
                className={buttonVariants({
                  variant: "ghost",
                  size: "sm",
                  className: "text-primary-foreground hover:bg-white/15",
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
                    "border-primary-foreground text-foreground hover:bg-primary-foreground hover:text-primary",
                })}
              >
                Sign Up
              </Link>
            </>
          )}

          {isAuthenticated && (
            <>
              <CopilotLauncher compact />
              {isMobileViewport && <JobStatusPill />}
              <UserAvatarDropdown />
            </>
          )}
        </div>
      </div>

      {!isHome && (
        <div
          className={`grid transition-[grid-template-rows] duration-150 ease-in-out ${
            isSearchOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
          }`}
          inert={!isSearchOpen ? true : undefined}
        >
          <div className="overflow-hidden">
            <div className="px-4 pb-3">
              <SearchBar showAdvanced />
            </div>
          </div>
        </div>
      )}
      <SuBanner />
      <SessionUnverifiedBanner />
    </header>
  );
};

const MobileNavbar = () => useMobileNavbar();

export default MobileNavbar;
