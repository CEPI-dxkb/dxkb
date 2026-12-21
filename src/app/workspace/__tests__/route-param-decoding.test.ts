import type { ComponentProps, ReactElement } from "react";
import { requireCurrentUserOrRedirect } from "@/lib/auth/server/page-auth";
import type { AuthUser } from "@/lib/auth/types";
import type { WorkspaceBrowser } from "@/components/workspace/workspace-browser";
import WorkspaceHomePage from "../[username]/home/[[...path]]/page";
import WorkspaceFolderPage from "../[username]/[folder]/[[...path]]/page";
import PublicUserWorkspacesPage from "../public/[username]/page";
import PublicWorkspacePathPage from "../public/[username]/[...path]/page";

vi.mock("next/navigation", () => ({
  redirect: vi.fn((href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  }),
}));
vi.mock("@/lib/auth/server/page-auth", () => ({
  requireCurrentUserOrRedirect: vi.fn(),
}));
vi.mock("@/components/workspace/workspace-browser", () => ({
  WorkspaceBrowser: () => null,
}));

type BrowserElement = ReactElement<ComponentProps<typeof WorkspaceBrowser>>;

const user: AuthUser = {
  id: "alice",
  username: "alice",
  email: "alice@example.org",
  realm: "bvbrc",
};

async function browserProps(page: Promise<unknown>) {
  return ((await page) as BrowserElement).props;
}

// Next hands a page `encodeURIComponent` of each segment: a folder named "a%20b" arrives as "a%2520b".
describe("workspace pages read their route params once", () => {
  beforeEach(() => {
    vi.mocked(requireCurrentUserOrRedirect).mockResolvedValue(user);
    vi.stubEnv("WORKSPACE_GUIDE_URL", "https://example.test/workspace-guide");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("hands the browser a home folder's own name, % included", async () => {
    await expect(
      browserProps(
        WorkspaceHomePage({
          params: Promise.resolve({
            username: "alice%40bvbrc",
            path: ["a%2520b", "50%25"],
          }),
        }),
      ),
    ).resolves.toMatchObject({
      mode: "home",
      username: "alice@bvbrc",
      path: "a%20b/50%",
    });
  });

  it("hands the browser a shared folder's own name", async () => {
    await expect(
      browserProps(
        WorkspaceFolderPage({
          params: Promise.resolve({
            username: "bob%40bvbrc",
            folder: "a%2520b",
            path: ["50%25"],
          }),
        }),
      ),
    ).resolves.toMatchObject({
      mode: "shared",
      username: "bob@bvbrc",
      path: "bob@bvbrc/a%20b/50%",
    });
  });

  it("hands the browser a public user's and a public folder's own names", async () => {
    await expect(
      browserProps(
        PublicUserWorkspacesPage({
          params: Promise.resolve({ username: "bob%40bvbrc" }),
        }),
      ),
    ).resolves.toMatchObject({ mode: "public", path: "bob@bvbrc" });
    await expect(
      browserProps(
        PublicWorkspacePathPage({
          params: Promise.resolve({
            username: "bob%40bvbrc",
            path: ["a%2520b"],
          }),
        }),
      ),
    ).resolves.toMatchObject({ mode: "public", path: "bob@bvbrc/a%20b" });
  });

  it("keeps a malformed escape as it is instead of failing the route", async () => {
    await expect(
      browserProps(
        WorkspaceHomePage({
          params: Promise.resolve({ username: "alice%40bvbrc", path: ["50%"] }),
        }),
      ),
    ).resolves.toMatchObject({ path: "50%" });
  });
});
