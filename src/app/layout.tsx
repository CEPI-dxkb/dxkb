import "./globals.css";
import type { Metadata } from "next";
import { siteTitle, siteTitleTemplate } from "@/lib/page-title";
import { Geist, Geist_Mono } from "next/font/google";
import { TailwindIndicator } from "@/components/ui/tailwind-indicator";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "sonner";
import { ErrorToastDefaults } from "@/components/error-toast-defaults";
import { Providers } from "./providers";
import { AuthBoundary } from "@/lib/auth/provider";
import { getCurrentUser } from "@/lib/auth/server/actions";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CommandPalette } from "@/components/search/command-palette";
import { CopilotProvider } from "@/components/copilot/copilot-provider";
import { CopilotDockShell } from "@/components/copilot/copilot-dock-shell";
import { CopilotSurfaces } from "@/components/copilot/copilot-surfaces";
import { UiPreferencesProvider } from "@/lib/ui-preferences/provider";
import { readUiPreferences } from "@/lib/ui-preferences/server";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

/**
 * One title pattern (DXKBCORE-408): a page names itself, most specific first
 * ("Porcine deltacoronavirus HKU15 | Genome", "Genomes", "BLAST"), and the
 * template appends the site. A page that sets nothing (the home page) is "DXKB".
 */
export const metadata: Metadata = {
  title: { default: siteTitle, template: siteTitleTemplate },
  description: "Next-generation Disease X Knowledge Base",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [initialUser, initialPreferences] = await Promise.all([
    getCurrentUser(),
    readUiPreferences(),
  ]);

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} min-h-full`}
      suppressHydrationWarning
    >
      <body className="min-h-screen">
        <Providers>
          <ThemeProvider>
            <AuthBoundary user={initialUser}>
              <UiPreferencesProvider initialPreferences={initialPreferences}>
                <CopilotProvider>
                  <TooltipProvider>
                    <CopilotDockShell>
                      {children}
                      <CopilotSurfaces />
                    </CopilotDockShell>
                  </TooltipProvider>
                  <CommandPalette />
                </CopilotProvider>
              </UiPreferencesProvider>
            </AuthBoundary>
            <Toaster
              richColors
              position="top-right"
              offset={{ top: "4.5rem" }}
              duration={3000}
              // A "\n" in a description is a line break, not a space.
              toastOptions={{ classNames: { description: "whitespace-pre-line" } }}
            />
            <ErrorToastDefaults />
          </ThemeProvider>
          <TailwindIndicator />
        </Providers>
      </body>
    </html>
  );
}
