import { fireEvent, render, screen } from "@testing-library/react";
import type { AuthUser } from "@/lib/auth/types";

const { mockAuth, exitImpersonation, suLoginDialogRender } = vi.hoisted(() => ({
  exitImpersonation: vi.fn(),
  suLoginDialogRender: vi.fn(),
  mockAuth: {
    user: null as AuthUser | null,
    isAdmin: false,
    isImpersonating: false,
    originalUsername: null as string | null,
  },
}));

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => mockAuth,
  useAuthActions: () => ({ sendVerificationEmail: vi.fn() }),
  useExitImpersonation: () => exitImpersonation,
  useResendVerificationEmail: () => vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));

vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DropdownMenuGroup: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DropdownMenuLabel: ({
    children,
    className,
  }: {
    children: React.ReactNode;
    className?: string;
  }) => <div className={className}>{children}</div>,
  DropdownMenuItem: ({
    children,
    render: renderProp,
    onClick,
  }: {
    children: React.ReactNode;
    render?: React.ReactNode;
    onClick?: () => void;
  }) => (
    <div onClick={onClick}>
      {renderProp}
      {children}
    </div>
  ),
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuSub: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DropdownMenuSubTrigger: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DropdownMenuSubContent: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

vi.mock("@/components/navbars/theme-menu-options", () => ({
  ThemeMenuOptions: () => <div data-testid="theme-menu-options" />,
}));

vi.mock("@/components/ui/avatar", () => ({
  Avatar: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  AvatarFallback: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));

vi.mock("@/components/auth/signout-button", () => ({
  SignoutButton: () => <button>Sign Out</button>,
}));

vi.mock("@/components/auth/su-login-dialog", () => ({
  SuLoginDialog: (props: { open: boolean }) => {
    suLoginDialogRender(props);
    return props.open ? <div role="dialog">SU Login Dialog</div> : null;
  },
}));

vi.mock("lucide-react", () => {
  const icon = (name: string) =>
    function Icon() {
      return <svg data-icon={name} />;
    };
  return {
    NotebookPen: icon("notebook-pen"),
    BriefcaseBusiness: icon("briefcase-business"),
    Settings: icon("settings"),
    Contrast: icon("contrast"),
    Mail: icon("mail"),
    ShieldUser: icon("shield-user"),
    ShieldX: icon("shield-x"),
  };
});

import { UserAvatarDropdown } from "../user-avatar-dropdown";

function setUser(user: Partial<AuthUser> | null) {
  mockAuth.user = user as AuthUser | null;
  mockAuth.isAdmin = user?.roles?.includes("admin") ?? false;
  mockAuth.isImpersonating = user?.isImpersonating ?? false;
}

describe("UserAvatarDropdown", () => {
  beforeEach(() => {
    exitImpersonation.mockClear();
    suLoginDialogRender.mockClear();
    setUser(null);
  });

  describe("impersonation menu items", () => {
    const alice = {
      id: "alice",
      username: "alice",
      email: "alice@example.com",
    };

    it("shows Exit SU, not SU Login, while impersonating, and calls exitImpersonation on click", () => {
      setUser({ ...alice, isImpersonating: true, roles: ["admin"] });
      render(<UserAvatarDropdown />);

      expect(screen.queryByText("SU Login")).not.toBeInTheDocument();
      fireEvent.click(screen.getByText("Exit SU"));
      expect(exitImpersonation).toHaveBeenCalledTimes(1);
    });

    it("shows SU Login, not Exit SU, for an admin who is not impersonating, and loads the dialog only on click", async () => {
      setUser({ ...alice, roles: ["admin"] });
      render(<UserAvatarDropdown />);

      expect(screen.getByText("SU Login")).toBeInTheDocument();
      expect(screen.queryByText("Exit SU")).not.toBeInTheDocument();
      expect(exitImpersonation).not.toHaveBeenCalled();
      expect(suLoginDialogRender).not.toHaveBeenCalled();

      fireEvent.click(screen.getByText("SU Login"));
      expect(await screen.findByRole("dialog")).toHaveTextContent("SU Login Dialog");
      expect(suLoginDialogRender).toHaveBeenCalledWith(
        expect.objectContaining({ open: true }),
      );
    });

    it("shows neither for a regular user", () => {
      setUser(alice);
      render(<UserAvatarDropdown />);

      expect(screen.queryByText("SU Login")).not.toBeInTheDocument();
      expect(screen.queryByText("Exit SU")).not.toBeInTheDocument();
    });
  });

  describe("greeting label", () => {
    it("shows the username when user is authenticated", () => {
      setUser({ id: "alice", username: "alice", email: "alice@example.com" });
      render(<UserAvatarDropdown />);
      expect(screen.getByText("alice")).toBeInTheDocument();
    });
  });

  describe("avatar fallback letter", () => {
    it("shows the first letter of the username uppercased", () => {
      setUser({ id: "bob", username: "bob", email: "bob@example.com" });
      render(<UserAvatarDropdown />);
      expect(screen.getByText("B")).toBeInTheDocument();
    });
  });
});
