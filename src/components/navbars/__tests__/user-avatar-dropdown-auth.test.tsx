import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { AuthBoundary } from "@/lib/auth/provider";
import type { AuthUser } from "@/lib/auth/types";
import { createQueryClientWrapper } from "@/test-helpers/react";

import { UserAvatarDropdown } from "../user-avatar-dropdown";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const alice: AuthUser = {
  id: "alice",
  username: "alice",
  email: "alice@example.org",
  realm: "bvbrc",
  email_verified: true,
  roles: [],
};

/**
 * The menu reads `isAdmin`, `isImpersonating` and `isVerified` from the real
 * `AuthBoundary`, as the navbar does; e2e (auth-lifecycle.spec.ts) covers an
 * admin's SU Login, the impersonation banner and Exit SU.
 */
async function openMenuFor(user: AuthUser) {
  const QueryWrapper = createQueryClientWrapper();
  render(
    <QueryWrapper>
      <AuthBoundary user={user}>
        <UserAvatarDropdown />
      </AuthBoundary>
    </QueryWrapper>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
  return screen.findByRole("menu");
}

describe("UserAvatarDropdown under the real AuthBoundary", () => {
  it.each([[["user"]], [[]]])(
    "offers no SU Login to a user without the admin role (roles %j)",
    async (roles) => {
      const menu = await openMenuFor({ ...alice, roles });

      expect(
        within(menu).getByRole("menuitem", { name: "Settings" }),
      ).toBeInTheDocument();
      expect(
        within(menu).queryByRole("menuitem", { name: "SU Login" }),
      ).not.toBeInTheDocument();
    },
  );

  it("offers SU Login to an admin who is not impersonating", async () => {
    const menu = await openMenuFor({ ...alice, roles: ["admin"] });

    expect(
      within(menu).getByRole("menuitem", { name: "SU Login" }),
    ).toBeInTheDocument();
    expect(
      within(menu).queryByRole("menuitem", { name: "Exit SU" }),
    ).not.toBeInTheDocument();
  });

  it("offers no nested SU Login to an admin who is already impersonating", async () => {
    const menu = await openMenuFor({
      ...alice,
      roles: ["admin"],
      isImpersonating: true,
      originalUsername: "root",
    });

    expect(
      within(menu).getByRole("menuitem", { name: "Exit SU" }),
    ).toBeInTheDocument();
    expect(
      within(menu).queryByRole("menuitem", { name: "SU Login" }),
    ).not.toBeInTheDocument();
  });

  it("names the impersonated user's workspace and jobs", async () => {
    const menu = await openMenuFor({
      ...alice,
      isImpersonating: true,
      originalUsername: "root",
    });

    expect(
      within(menu).getByRole("menuitem", { name: "alice's Workspace" }),
    ).toHaveAttribute("href", "/workspace/alice@bvbrc/home");
    expect(
      within(menu).getByRole("menuitem", { name: "alice's Jobs" }),
    ).toHaveAttribute("href", "/jobs");
    expect(
      within(menu).queryByRole("menuitem", { name: "My Workspace" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    { emailVerified: false, offered: true },
    { emailVerified: true, offered: false },
  ])(
    "offers Resend Verification Email only when unverified (email_verified $emailVerified)",
    async ({ emailVerified, offered }) => {
      const menu = await openMenuFor({ ...alice, email_verified: emailVerified });

      expect(
        within(menu).queryByRole("menuitem", {
          name: "Resend Verification Email",
        }) !== null,
      ).toBe(offered);
    },
  );

  it("links My Workspace to the realm-qualified home of a legacy user", async () => {
    const menu = await openMenuFor({
      ...alice,
      id: "bob",
      username: "bob",
      realm: "patricbrc.org",
    });

    expect(
      within(menu).getByRole("menuitem", { name: "My Workspace" }),
    ).toHaveAttribute("href", "/workspace/bob@patricbrc.org/home");
  });
});
