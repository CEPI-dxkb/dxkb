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
