import { useState } from "react";
import type { ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { WorkspaceObjectSelector } from "../workspace-object-selector";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { InMemoryWorkspaceRepository } from "@/test-helpers/in-memory-workspace-repository";
import { createQueryClientHarness, testAuthUser } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";

function Providers({ children }: { children: ReactNode }) {
  const repo = new InMemoryWorkspaceRepository({
    directories: {
      "/testuser@bvbrc/home": [
        { name: "Group A", type: "genome_group" },
        { name: "Group B", type: "genome_group" },
      ],
    },
  });
  const { queryClient } = createQueryClientHarness();
  return (
    <QueryClientProvider client={queryClient}>
      <AuthBoundary user={testAuthUser}>
        <WorkspaceRepositoryProvider
          value={{ authenticated: repo, public: repo }}
        >
          {children}
        </WorkspaceRepositoryProvider>
      </AuthBoundary>
    </QueryClientProvider>
  );
}

function ControlledSelector({ invalid }: { invalid?: boolean }) {
  const [value, setValue] = useState<string>();
  return (
    <>
      <WorkspaceObjectSelector
        placeholder="Select group"
        value={value}
        invalid={invalid}
        onSelectedObjectChange={(object) => {
          setValue(object?.path);
        }}
      />
      <output aria-label="Picked path">{value ?? ""}</output>
      <button
        type="button"
        onClick={() => {
          setValue(undefined);
        }}
      >
        Reset
      </button>
    </>
  );
}

async function pick(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole("button", { name: "Show suggestions" }));
  await user.click(
    await screen.findByRole("option", { name: new RegExp(name) }),
  );
  await waitFor(() => {
    expect(screen.getByLabelText("Picked path")).toHaveTextContent(name);
  });
}

describe("WorkspaceObjectSelector", () => {
  it("keeps the text typed over a pick when the parent clears its value", async () => {
    const user = userEvent.setup();
    render(<ControlledSelector />, { wrapper: Providers });
    await pick(user, "Group A");

    const input = screen.getByPlaceholderText("Select group");
    await user.type(input, "x");

    expect(screen.getByLabelText("Picked path")).toHaveTextContent("");
    await waitFor(() => {
      expect(input).toHaveValue("Group Ax");
    });
  });

  it("empties the box when the parent clears the value itself", async () => {
    const user = userEvent.setup();
    render(<ControlledSelector />, { wrapper: Providers });
    await pick(user, "Group A");

    await user.click(screen.getByRole("button", { name: "Reset" }));

    await waitFor(() => {
      expect(screen.getByPlaceholderText("Select group")).toHaveValue("");
    });
  });

  it("draws its error state from `invalid`", () => {
    const { rerender } = render(<ControlledSelector />, { wrapper: Providers });
    const input = screen.getByPlaceholderText("Select group");
    expect(input).not.toHaveAttribute("aria-invalid");

    rerender(<ControlledSelector invalid />);
    expect(input).toHaveAttribute("aria-invalid", "true");
  });

  async function pickWithKeyboard(
    user: ReturnType<typeof userEvent.setup>,
    name: string,
  ) {
    const input = screen.getByPlaceholderText("Select group");
    await user.type(input, name);
    await screen.findByRole("option", { name: new RegExp(name) });
    await user.keyboard("{ArrowDown}{Enter}");
    return input;
  }

  it("keeps a direct pick when Enter is pressed again", async () => {
    const user = userEvent.setup();
    render(<ControlledSelector />, { wrapper: Providers });
    const input = await pickWithKeyboard(user, "Group A");
    await waitFor(() => {
      expect(screen.getByLabelText("Picked path")).toHaveTextContent("Group A");
    });

    await user.keyboard("{Enter}");

    expect(screen.getByLabelText("Picked path")).toHaveTextContent("Group A");
    expect(input).toHaveValue("Group A");
  });

  it("still commits a staged pick on Enter when the caller adds on select", async () => {
    const onObjectSelect = vi.fn();
    const user = userEvent.setup();
    render(
      <WorkspaceObjectSelector
        placeholder="Select group"
        onObjectSelect={onObjectSelect}
        onSelectedObjectChange={vi.fn()}
      />,
      { wrapper: Providers },
    );
    await pickWithKeyboard(user, "Group A");
    expect(onObjectSelect).not.toHaveBeenCalled();

    await user.keyboard("{Enter}");

    expect(onObjectSelect).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Group A" }),
    );
  });

  it.each([
    ["folder", true],
    ["reads", false],
  ] as const)("a %s field excludes hidden items: %s", async (preset, excluded) => {
    const repo = new InMemoryWorkspaceRepository({ directories: {} });
    const { queryClient } = createQueryClientHarness();
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthBoundary user={testAuthUser}>
          <WorkspaceRepositoryProvider value={{ authenticated: repo, public: repo }}>
            <WorkspaceObjectSelector preset={preset} />
          </WorkspaceRepositoryProvider>
        </AuthBoundary>
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Show suggestions" }));

    await waitFor(() => {
      expect(repo.calls).toContainEqual({
        method: "searchObjects",
        input: expect.objectContaining({ excludeHidden: excluded }) as unknown,
      });
    });
  });

  it("offers a folder field neither a dot folder nor a folder inside one", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/testuser@bvbrc/home": [
          { name: "Visible", type: "folder" },
          { name: ".Hidden", type: "folder" },
        ],
        "/testuser@bvbrc/home/.Hidden": [{ name: "Child", type: "folder" }],
      },
    });
    const { queryClient } = createQueryClientHarness();
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthBoundary user={testAuthUser}>
          <WorkspaceRepositoryProvider value={{ authenticated: repo, public: repo }}>
            <WorkspaceObjectSelector preset="folder" />
          </WorkspaceRepositoryProvider>
        </AuthBoundary>
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Show suggestions" }));

    const options = await screen.findAllByRole("option");
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent("Visible/home/Visible");
  });
});

describe("WorkspaceObjectSelector with more matches than it draws", () => {
  const numbered = (prefix: string, length: number) =>
    Array.from({ length }, (_, index) => `${prefix} ${String(index)}`);

  function renderGroupField({
    names = numbered("Group", 150),
    filter,
  }: {
    names?: string[];
    filter?: React.ComponentProps<typeof WorkspaceObjectSelector>["filter"];
  } = {}) {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/testuser@bvbrc/home": names.map((name) => ({
          name,
          type: "genome_group",
        })),
      },
    });
    const { queryClient } = createQueryClientHarness();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthBoundary user={testAuthUser}>
          <WorkspaceRepositoryProvider value={{ authenticated: repo, public: repo }}>
            <WorkspaceObjectSelector
              preset="genomeGroup"
              placeholder="Select group"
              filter={filter}
              onSelectedObjectChange={vi.fn()}
            />
          </WorkspaceRepositoryProvider>
        </AuthBoundary>
      </QueryClientProvider>,
    );
    return userEvent.setup();
  }

  it("draws 100 suggestions and says how many match", async () => {
    const user = renderGroupField();

    await user.click(screen.getByRole("button", { name: "Show suggestions" }));

    expect(await screen.findAllByRole("option")).toHaveLength(100);
    expect(
      screen.getByText("Showing 100 of 150. Type to narrow the list, or use Browse."),
    ).toBeInTheDocument();
  });

  it("counts and draws only what the field's filter keeps", async () => {
    const user = renderGroupField({
      filter: (object) => !object.name.endsWith("0"),
    });

    await user.click(screen.getByRole("button", { name: "Show suggestions" }));

    expect(await screen.findAllByRole("option")).toHaveLength(100);
    expect(
      screen.getByText("Showing 100 of 135. Type to narrow the list, or use Browse."),
    ).toBeInTheDocument();
  });

  it("reaches a row past the first 100 by typing, and drops the note", async () => {
    const user = renderGroupField();

    await user.type(screen.getByPlaceholderText("Select group"), "Group 14");

    expect(
      await screen.findByRole("option", { name: /Group 149/ }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(11);
    expect(screen.queryByText(/^Showing/)).not.toBeInTheDocument();
  });

  it("stops the arrow keys at the last drawn row", async () => {
    const user = renderGroupField();
    const input = screen.getByPlaceholderText("Select group");
    await user.type(input, "Group");
    await screen.findByRole("option", { name: /Group 99/ });

    await user.keyboard("{ArrowDown>101/}");

    expect(input.getAttribute("aria-activedescendant")).toMatch(/-option-99$/);
    await user.keyboard("{Enter}");
    expect(input).toHaveValue("Group 99");
  });

  it("tells assistive technology the full size of a cut list", async () => {
    const user = renderGroupField();

    await user.click(screen.getByRole("button", { name: "Show suggestions" }));

    const options = await screen.findAllByRole("option");
    expect(options[0]).toHaveAttribute("aria-posinset", "1");
    expect(options[99]).toHaveAttribute("aria-posinset", "100");
    expect(options[99]).toHaveAttribute("aria-setsize", "150");
    expect(screen.getByRole("combobox")).toHaveAccessibleDescription(
      "Showing 100 of 150. Type to narrow the list, or use Browse.",
    );
  });

  it("reaches a file past the cut by its folder when many share its name", async () => {
    const folders = numbered("job", 101);
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/testuser@bvbrc/home": folders.map((name) => ({
          name,
          type: "folder",
        })),
        ...Object.fromEntries(
          folders.map((name) => [
            `/testuser@bvbrc/home/${name}`,
            [{ name: "reads.fq", type: "reads" }],
          ]),
        ),
      },
    });
    const { queryClient } = createQueryClientHarness();
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthBoundary user={testAuthUser}>
          <WorkspaceRepositoryProvider value={{ authenticated: repo, public: repo }}>
            <WorkspaceObjectSelector preset="reads" />
          </WorkspaceRepositoryProvider>
        </AuthBoundary>
      </QueryClientProvider>,
    );

    await user.type(screen.getByRole("combobox"), `${folders[100]}/reads`);

    const option = await screen.findByRole("option");
    expect(option).toHaveTextContent(`/home/${folders[100]}/reads.fq`);
  });

  const exactAndPrefixLast = [
    ...numbered("old run", 120),
    "Run notes",
    "RUN",
    "run two",
  ];

  it("keeps the exact name, then prefixes, when the cut would drop them", async () => {
    const user = renderGroupField({ names: exactAndPrefixLast });
    const input = screen.getByPlaceholderText("Select group");

    await user.type(input, "run");

    const options = await screen.findAllByRole("option");
    expect(options).toHaveLength(100);
    expect(options[0]).toHaveTextContent("RUN/home/RUN");
    expect(options[1]).toHaveTextContent("Run notes/home/Run notes");
    expect(options[2]).toHaveTextContent("run two/home/run two");
    expect(options[3]).toHaveTextContent("old run 0/home/old run 0");
    expect(options[99]).toHaveTextContent("old run 96/home/old run 96");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(input).toHaveValue("RUN");
  });

  it("keeps the listing order of a list that needs no cut", async () => {
    const user = renderGroupField({ names: [...numbered("old run", 99), "run"] });

    await user.type(screen.getByPlaceholderText("Select group"), "run");

    const options = await screen.findAllByRole("option");
    expect(options).toHaveLength(100);
    expect(options[0]).toHaveTextContent("old run 0/home/old run 0");
    expect(options[99]).toHaveTextContent("run/home/run");
  });

  it("keeps the listing order when the whole list is opened over typed text", async () => {
    const user = renderGroupField({ names: exactAndPrefixLast });

    await user.type(screen.getByPlaceholderText("Select group"), "run");
    await screen.findAllByRole("option");
    await user.click(screen.getByRole("button", { name: "Hide suggestions" }));
    await user.click(screen.getByRole("button", { name: "Show suggestions" }));

    const options = await screen.findAllByRole("option");
    expect(options[0]).toHaveTextContent("old run 0/home/old run 0");
  });
});

describe("WorkspaceObjectSelector searchOnInteraction", () => {
  const home = "/testuser@bvbrc/home";

  function renderFolderSelector({
    searchOnInteraction,
    value,
  }: {
    searchOnInteraction?: boolean;
    value?: string;
  }) {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        [home]: [
          { name: "Genome Groups", type: "folder" },
          { name: "Other", type: "folder" },
        ],
      },
    });
    const { queryClient } = createQueryClientHarness();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthBoundary user={testAuthUser}>
          <WorkspaceRepositoryProvider
            value={{ authenticated: repo, public: repo }}
          >
            <WorkspaceObjectSelector
              preset="folder"
              placeholder="Search for folders..."
              value={value}
              browse={false}
              searchOnInteraction={searchOnInteraction}
              onSelectedObjectChange={vi.fn()}
            />
          </WorkspaceRepositoryProvider>
        </AuthBoundary>
      </QueryClientProvider>,
    );
    return {
      user: userEvent.setup(),
      searchCount: () =>
        repo.calls.filter((call) => call.method === "searchObjects").length,
    };
  }

  it("searches on mount when asked to", async () => {
    const { searchCount } = renderFolderSelector({
      searchOnInteraction: false,
      value: `${home}/Genome Groups`,
    });
    expect(await screen.findByDisplayValue("Genome Groups")).toBeVisible();
    expect(searchCount()).toBe(1);
  });

  it("names the value from its path without searching until the field is focused", async () => {
    const { user, searchCount } = renderFolderSelector({
      searchOnInteraction: true,
      value: `${home}/Genome Groups`,
    });
    expect(await screen.findByDisplayValue("Genome Groups")).toBeVisible();
    expect(searchCount()).toBe(0);

    await user.click(screen.getByPlaceholderText("Search for folders..."));

    await waitFor(() => {
      expect(searchCount()).toBe(1);
    });
    expect(screen.getByPlaceholderText("Search for folders...")).toHaveValue(
      "Genome Groups",
    );
  });

  it("searches once the suggestions are opened", async () => {
    const { user, searchCount } = renderFolderSelector({
      searchOnInteraction: true,
    });
    expect(searchCount()).toBe(0);

    await user.click(screen.getByRole("button", { name: "Show suggestions" }));

    expect(
      await screen.findByRole("option", { name: /Other/ }),
    ).toBeInTheDocument();
    expect(searchCount()).toBe(1);
  });
});

describe("WorkspaceObjectSelector fields on one form", () => {
  it("list nothing on mount, then once per type set, sharing it between fields of the same types", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/testuser@bvbrc/home": [
          { name: "Output", type: "folder" },
          { name: "sample.fq", type: "reads" },
          { name: "draft.fasta", type: "contigs" },
        ],
      },
    });
    const { queryClient } = createQueryClientHarness();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthBoundary user={testAuthUser}>
          <WorkspaceRepositoryProvider
            value={{ authenticated: repo, public: repo }}
          >
            <WorkspaceObjectSelector
              placeholder="Read file 1"
              types="reads"
              browse={false}
              onSelectedObjectChange={vi.fn()}
            />
            <WorkspaceObjectSelector
              placeholder="Read file 2"
              types="reads"
              browse={false}
              onSelectedObjectChange={vi.fn()}
            />
            <WorkspaceObjectSelector
              placeholder="Contigs"
              types="contigs"
              browse={false}
              onSelectedObjectChange={vi.fn()}
            />
          </WorkspaceRepositoryProvider>
        </AuthBoundary>
      </QueryClientProvider>,
    );
    const searches = () =>
      repo.calls.flatMap((call) =>
        call.method === "searchObjects" ? [call.input.types] : [],
      );
    const user = userEvent.setup();

    await settleBackgroundWork();
    expect(searches()).toEqual([]);

    await user.type(screen.getByPlaceholderText("Read file 1"), "s");
    expect(
      await screen.findByRole("option", { name: /sample\.fq/ }),
    ).toBeInTheDocument();
    expect(searches()).toEqual([["reads"]]);

    await user.type(screen.getByPlaceholderText("Read file 2"), "s");
    expect(
      await screen.findByRole("option", { name: /sample\.fq/ }),
    ).toBeInTheDocument();
    expect(searches()).toEqual([["reads"]]);

    await user.type(screen.getByPlaceholderText("Contigs"), "d");
    expect(
      await screen.findByRole("option", { name: /draft\.fasta/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: /sample\.fq/ }),
    ).not.toBeInTheDocument();
    expect(searches()).toEqual([["reads"], ["contigs"]]);
  });
});
