import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

class ResizeObserverStub {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}
// jsdom does not ship ResizeObserver or scrollIntoView; stub both
// unconditionally.
globalThis.ResizeObserver = ResizeObserverStub;
Element.prototype.scrollIntoView = vi.fn();

const { mockPush, mockSignOut, mockAuth } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockSignOut: vi.fn(),
  mockAuth: {
    isAuthenticated: false,
    user: null as { username?: string; realm?: string } | null,
    status: "guest",
    signOut: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => mockAuth,
}));

vi.mock("@/app/(auth)/redirect-action", () => ({
  signOutAndRedirect: mockSignOut,
}));

import * as accountCaches from "@/lib/account-caches";
import { CommandPalette } from "../command-palette";
import { openCommandPalette } from "../command-palette-events";

function setAuth(authed: boolean, user?: { username: string; realm?: string }) {
  Object.assign(mockAuth, {
    isAuthenticated: authed,
    user: authed && user ? user : null,
    status: authed ? "authed" : "guest",
  });
}

function renderPalette() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <CommandPalette />
    </QueryClientProvider>,
  );
}

describe("CommandPalette", () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockSignOut.mockClear();
    setAuth(false);
  });

  describe("keyboard shortcut", () => {
    it("opens with Cmd+K", async () => {
      renderPalette();
      act(() => {
        fireEvent.keyDown(document, { key: "k", metaKey: true });
      });
      await waitFor(() => {
        expect(screen.getByRole("dialog")).toBeInTheDocument();
      });
    });

    it("opens with Ctrl+K", async () => {
      renderPalette();
      act(() => {
        fireEvent.keyDown(document, { key: "k", ctrlKey: true });
      });
      await waitFor(() => {
        expect(screen.getByRole("dialog")).toBeInTheDocument();
      });
    });

    it("toggles closed when shortcut pressed twice", async () => {
      renderPalette();
      act(() => {
        fireEvent.keyDown(document, { key: "k", metaKey: true });
      });
      await waitFor(() => {
        expect(screen.getByRole("dialog")).toBeInTheDocument();
      });
      act(() => {
        fireEvent.keyDown(document, { key: "k", metaKey: true });
      });
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
    });

    it("opens via openCommandPalette() helper", async () => {
      renderPalette();
      act(() => {
        openCommandPalette();
      });
      await waitFor(() => {
        expect(screen.getByRole("dialog")).toBeInTheDocument();
      });
    });
  });

  describe("navigation items", () => {
    async function openPalette() {
      act(() => {
        fireEvent.keyDown(document, { key: "k", metaKey: true });
      });
      await waitFor(() => {
        expect(screen.getByRole("dialog")).toBeInTheDocument();
      });
    }

    it("Home item routes to /", async () => {
      renderPalette();
      await openPalette();

      const homeItem = screen.getByRole("option", { name: /home/i });
      const user = userEvent.setup();
      await user.click(homeItem);

      expect(mockPush).toHaveBeenCalledWith("/");
    });

    it("Workspace item routes to encoded username path when authenticated", async () => {
      setAuth(true, { username: "alice", realm: "bvbrc" });
      renderPalette();
      await openPalette();

      const workspaceItem = screen.getByRole("option", { name: /workspace/i });
      const user = userEvent.setup();
      await user.click(workspaceItem);

      expect(mockPush).toHaveBeenCalledWith("/workspace/alice@bvbrc/home");
    });

    it("Jobs item routes to /jobs when authenticated", async () => {
      setAuth(true, { username: "alice", realm: "bvbrc" });
      renderPalette();
      await openPalette();

      const jobsItem = screen.getByRole("option", { name: /jobs/i });
      const user = userEvent.setup();
      await user.click(jobsItem);

      expect(mockPush).toHaveBeenCalledWith("/jobs");
    });

    it("Sign in item routes to /sign-in when unauthenticated", async () => {
      renderPalette();
      await openPalette();

      const signIn = screen.getByRole("option", { name: /sign in/i });
      const user = userEvent.setup();
      await user.click(signIn);

      expect(mockPush).toHaveBeenCalledWith("/sign-in");
    });

    it("does not show authenticated items when guest", async () => {
      renderPalette();
      await openPalette();

      expect(
        screen.queryByRole("option", { name: /^jobs$/i }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("option", { name: /sign out/i }),
      ).not.toBeInTheDocument();
    });
  });

  describe("services", () => {
    async function openPalette() {
      act(() => {
        fireEvent.keyDown(document, { key: "k", metaKey: true });
      });
      await waitFor(() => {
        expect(screen.getByRole("dialog")).toBeInTheDocument();
      });
    }

    it("marks sign-in-required services with a lock while signed out", async () => {
      renderPalette();
      await openPalette();

      const blast = screen.getByRole("option", { name: /BLAST/ });
      expect(blast).toHaveAccessibleName("BLAST (sign-in required)");
      expect(blast.querySelector("svg.lucide-lock")).not.toBeNull();
      const measles = screen.getByRole("option", { name: /Measles 2025/ });
      expect(measles.querySelector("svg.lucide-lock")).toBeNull();
    });

    it("shows no service locks once signed in", async () => {
      setAuth(true, { username: "alice" });
      renderPalette();
      await openPalette();

      const blast = screen.getByRole("option", { name: /BLAST/ });
      expect(blast).toHaveAccessibleName("BLAST");
      expect(screen.queryByTestId("sign-in-required-icon")).toBeNull();
    });

    it("internal service item calls router.push", async () => {
      renderPalette();
      await openPalette();

      const blast = screen.getByRole("option", { name: /BLAST/ });
      expect(blast).not.toHaveTextContent("(opens in a new tab)");
      expect(blast.querySelector("svg.lucide-external-link")).toBeNull();
      const user = userEvent.setup();
      await user.click(blast);

      expect(mockPush).toHaveBeenCalledWith("/services/blast");
    });

    it("StabiliNNator is a native item that calls router.push", async () => {
      renderPalette();
      await openPalette();

      const stabilinnator = screen.getByRole("option", {
        name: /StabiliNNator/,
      });
      expect(stabilinnator).not.toHaveTextContent("(opens in a new tab)");
      expect(
        stabilinnator.querySelector("svg.lucide-external-link"),
      ).toBeNull();
      const user = userEvent.setup();
      await user.click(stabilinnator);

      expect(mockPush).toHaveBeenCalledWith("/services/stabilinnator");
    });

    it("Protein Structure Prediction is a native page that calls router.push", async () => {
      const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
      renderPalette();
      await openPalette();

      const option = screen.getByRole("option", {
        name: /Protein Structure Prediction/,
      });
      expect(option).toHaveAccessibleName(
        "Protein Structure Prediction (sign-in required)",
      );
      expect(option.querySelector("svg.lucide-external-link")).toBeNull();
      const user = userEvent.setup();
      await user.click(option);

      expect(mockPush).toHaveBeenCalledWith(
        "/services/protein-structure-prediction",
      );
      expect(openSpy).not.toHaveBeenCalled();

      openSpy.mockRestore();
    });

    it("ThermoMPNN opens in the app through router.push, not a new tab", async () => {
      const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
      renderPalette();
      await openPalette();

      const option = screen.getByRole("option", {
        name: /^ThermoMPNN\b/,
      });
      expect(option).not.toHaveTextContent("(opens in a new tab)");
      expect(option.querySelector("svg.lucide-external-link")).toBeNull();
      const user = userEvent.setup();
      await user.click(option);

      expect(mockPush).toHaveBeenCalledWith("/services/stability-prediction");
      expect(openSpy).not.toHaveBeenCalled();

      openSpy.mockRestore();
    });

    it.each([
      {
        name: "outbreak-tracker external item calls window.open instead of router.push",
        label: "Measles 2025",
        url: "https://www.bv-brc.org/outbreaks/Measles/#view_tab=overview",
        accessibleName: "Measles 2025 (opens in a new tab)",
      },
    ])("$name", async ({ label, url, accessibleName }) => {
      const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
      renderPalette();
      await openPalette();

      const user = userEvent.setup();
      const option = screen.getByRole("option", {
        name: new RegExp(label),
      });
      expect(option).toHaveAccessibleName(accessibleName);
      const icon = option.querySelector("svg.lucide-external-link");
      expect(icon).toHaveAttribute("aria-hidden", "true");
      const children = Array.from(option.childNodes);
      const labelIndex = children.findIndex(
        (node) => node.textContent === label,
      );
      expect(labelIndex).toBeGreaterThanOrEqual(0);
      expect(children.findIndex((node) => node === icon)).toBeGreaterThan(
        labelIndex,
      );
      await user.click(option);

      expect(openSpy).toHaveBeenCalledWith(url, "_blank", "noopener,noreferrer");
      expect(mockPush).not.toHaveBeenCalled();

      openSpy.mockRestore();
    });

    it.each([
      {
        name: "typing 'struct' lists the five structure prediction services",
        query: "struct",
        shown: [
          /Protein Structure Prediction/,
          /StabiliNNator/,
          /FrustraMPNN/,
          /ProteinMPNN/,
          /^ThermoMPNN\b/,
        ],
        hidden: [/BLAST/],
      },
      {
        name: "typing 'mobile' finds Mobile Element Detection",
        query: "mobile",
        shown: [/Mobile Element Detection/],
        hidden: [],
      },
    ])("$name", async ({ query, shown, hidden }) => {
      renderPalette();
      await openPalette();

      const user = userEvent.setup();
      await user.type(screen.getByRole("combobox"), query);

      for (const name of shown) {
        expect(screen.getByRole("option", { name })).toBeInTheDocument();
      }
      for (const name of hidden) {
        expect(screen.queryByRole("option", { name })).not.toBeInTheDocument();
      }
    });

    it("typing 'data types' lists the ten data types", async () => {
      renderPalette();
      await openPalette();

      const user = userEvent.setup();
      await user.type(screen.getByRole("combobox"), "data types");

      // The "Search for …" item also shows while there is input.
      const dataTypes = screen
        .getAllByRole("option")
        .filter((option) => !option.textContent.startsWith("Search for"));
      expect(dataTypes).toHaveLength(10);
      expect(
        screen.getByRole("option", { name: /Protein Structures/ }),
      ).toBeInTheDocument();
    });

    it("selecting a data type opens its list", async () => {
      renderPalette();
      await openPalette();

      const user = userEvent.setup();
      await user.type(screen.getByRole("combobox"), "epitope");
      await user.click(screen.getByRole("option", { name: /Epitopes/ }));

      expect(mockPush).toHaveBeenCalledWith("/epitope");
    });
  });

  describe("search submission", () => {
    async function openPalette() {
      act(() => {
        fireEvent.keyDown(document, { key: "k", metaKey: true });
      });
      await waitFor(() => {
        expect(screen.getByRole("dialog")).toBeInTheDocument();
      });
    }

    it("typing then selecting Search routes to /search", async () => {
      renderPalette();
      await openPalette();

      const input = screen.getByRole("combobox");
      const user = userEvent.setup();
      await user.type(input, "influenza");

      const searchItem = await screen.findByRole("option", {
        name: /search for/i,
      });
      await user.click(searchItem);

      expect(mockPush).toHaveBeenCalledWith(
        "/search?type=everything&q=influenza",
      );
    });

    it("URL-encodes special characters in the search query", async () => {
      renderPalette();
      await openPalette();

      const input = screen.getByRole("combobox");
      const user = userEvent.setup();
      await user.type(input, "test & more");

      const searchItem = await screen.findByRole("option", {
        name: /search for/i,
      });
      await user.click(searchItem);

      expect(mockPush).toHaveBeenCalledWith(
        "/search?type=everything&q=test+%26+more",
      );
    });
  });

  describe("redesign elements", () => {
    async function openPalette() {
      act(() => {
        fireEvent.keyDown(document, { key: "k", metaKey: true });
      });
      await waitFor(() => {
        expect(screen.getByRole("dialog")).toBeInTheDocument();
      });
    }

    it("renders ⌘K shortcut chips in the input's trailing addon", async () => {
      renderPalette();
      await openPalette();

      const input = screen.getByRole("combobox");
      const inputGroup = input.closest('[data-slot="input-group"]');
      const chipAddon = screen
        .getByText("⌘")
        .closest('[data-slot="input-group-addon"]');
      expect(inputGroup).toContainElement(chipAddon as HTMLElement);
      expect(chipAddon).toHaveAttribute("data-align", "inline-end");
      expect(chipAddon).toContainElement(screen.getByText("K"));
      expect(screen.getByText("⌘").tagName).toBe("KBD");
      expect(screen.getByText("K").tagName).toBe("KBD");
    });

    it("renders each footer hint with its own keys", async () => {
      renderPalette();
      await openPalette();

      const hintKeys = (label: string) => {
        const hint = screen
          .getByText(label)
          .closest('[data-slot="command-footer-hint"]') as HTMLElement;
        expect(hint).not.toBeNull();
        return within(hint)
          .getAllByText(/./, { selector: "kbd" })
          .map((chip) => chip.textContent);
      };

      expect(hintKeys("Select")).toEqual(["↑", "↓"]);
      expect(hintKeys("Open")).toEqual(["ENTER"]);
      expect(hintKeys("Close")).toEqual(["ESC"]);
    });

    it("renders each description inside its own Navigate option", async () => {
      renderPalette();
      await openPalette();

      expect(
        within(screen.getByRole("option", { name: /^Home/ })).getByText(
          "Global dashboard and situational overview",
        ),
      ).toBeInTheDocument();
      expect(
        within(screen.getByRole("option", { name: /^Sign In/i })).getByText(
          "Access your workspace and tools",
        ),
      ).toBeInTheDocument();
      expect(
        within(screen.getByRole("option", { name: /^Sign Up/i })).getByText(
          "Create a new DXKB account",
        ),
      ).toBeInTheDocument();
    });
  });

  describe("sign out", () => {
    async function openPalette() {
      act(() => {
        fireEvent.keyDown(document, { key: "k", metaKey: true });
      });
      await waitFor(() => {
        expect(screen.getByRole("dialog")).toBeInTheDocument();
      });
    }

    it("drops the account caches, which outlive the query cache", async () => {
      setAuth(true, { username: "alice", realm: "bvbrc" });
      const clearSpy = vi.spyOn(accountCaches, "clearAccountCaches");

      renderPalette();
      await openPalette();

      const user = userEvent.setup();
      await user.click(screen.getByRole("option", { name: /sign out/i }));

      await waitFor(() => {
        expect(mockSignOut).toHaveBeenCalled();
      });
      expect(clearSpy).toHaveBeenCalledOnce();
    });

    it("empties the query cache, so the next account never reads this one's data", async () => {
      setAuth(true, { username: "alice", realm: "bvbrc" });
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      render(
        <QueryClientProvider client={queryClient}>
          <CommandPalette />
        </QueryClientProvider>,
      );
      queryClient.setQueryData(["workspace", "/alice@bvbrc/home"], ["Genomes"]);
      queryClient.setQueryData(["jobs", "alice@bvbrc"], [{ id: "job-1" }]);
      await openPalette();

      const user = userEvent.setup();
      await user.click(screen.getByRole("option", { name: /sign out/i }));

      await waitFor(() => {
        expect(mockSignOut).toHaveBeenCalled();
      });
      expect(queryClient.getQueryCache().getAll()).toEqual([]);
    });
  });
});
