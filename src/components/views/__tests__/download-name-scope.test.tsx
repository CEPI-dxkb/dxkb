import { render, screen } from "@testing-library/react";
import {
  DownloadNameScopeProvider,
  useDownloadNameScope,
} from "../download-name-scope";

function SubjectProbe() {
  const { subject } = useDownloadNameScope();
  return <output>{subject === undefined ? "none" : subject}</output>;
}

describe("DownloadNameScopeProvider", () => {
  it("gives a child the provider's subject", () => {
    render(
      <DownloadNameScopeProvider subject="Escherichia coli">
        <SubjectProbe />
      </DownloadNameScopeProvider>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Escherichia coli");
  });

  it("gives no subject outside any provider", () => {
    render(<SubjectProbe />);
    expect(screen.getByRole("status")).toHaveTextContent("none");
  });

  it("lets a nested provider override the outer subject", () => {
    render(
      <DownloadNameScopeProvider subject="Bacteria">
        <DownloadNameScopeProvider subject="genome-511145.12">
          <SubjectProbe />
        </DownloadNameScopeProvider>
      </DownloadNameScopeProvider>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("genome-511145.12");
  });

  it("gives no subject under a provider without one", () => {
    render(
      <DownloadNameScopeProvider>
        <SubjectProbe />
      </DownloadNameScopeProvider>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("none");
  });
});

function OuterProbe({ onRender }: { onRender?: () => void }) {
  const { outer } = useDownloadNameScope();
  onRender?.();
  return <output>{outer === undefined ? "none" : JSON.stringify(outer)}</output>;
}

describe("DownloadNameScopeProvider outer scope", () => {
  it("gives a child the outer list's filters, keyword and query flag", () => {
    render(
      <DownloadNameScopeProvider
        outer={{
          filters: { isolation_country: ["China"] },
          keyword: "coli",
          customQuery: true,
        }}
      >
        <OuterProbe />
      </DownloadNameScopeProvider>,
    );
    expect(JSON.parse(screen.getByRole("status").textContent)).toEqual({
      filters: { isolation_country: ["China"] },
      keyword: "coli",
      customQuery: true,
    });
  });

  it("gives no outer scope outside any provider or under one without it", () => {
    render(
      <>
        <OuterProbe />
        <DownloadNameScopeProvider subject="Bacteria">
          <OuterProbe />
        </DownloadNameScopeProvider>
      </>,
    );
    expect(
      screen.getAllByRole("status").map((output) => output.textContent),
    ).toEqual(["none", "none"]);
  });

  it("keeps the value when the outer scope is rebuilt equal, so the tables below do not re-render", () => {
    let renders = 0;
    // One element for every render: only a context change can re-render it.
    const probe = <OuterProbe onRender={() => (renders += 1)} />;
    function Harness({ country }: { country: string }) {
      return (
        <DownloadNameScopeProvider
          subject="Bacteria"
          outer={{ filters: { isolation_country: [country] }, keyword: "coli" }}
        >
          {probe}
        </DownloadNameScopeProvider>
      );
    }

    const { rerender } = render(<Harness country="China" />);
    rerender(<Harness country="China" />);
    rerender(<Harness country="China" />);
    expect(renders).toBe(1);

    rerender(<Harness country="Peru" />);
    expect(renders).toBe(2);
    expect(screen.getByRole("status")).toHaveTextContent("Peru");
  });
});
