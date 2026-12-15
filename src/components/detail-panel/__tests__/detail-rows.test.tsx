import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DetailRow, DetailRows } from "../detail-rows";

it("copies a long value from its row", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText } });
  render(
    <DetailRows>
      <DetailRow label="Sequence" copyValue="MKTAYIAK" mono>
        MKTAYIAK
      </DetailRow>
    </DetailRows>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Copy Sequence" }));
  expect(writeText).toHaveBeenCalledWith("MKTAYIAK");
});

it("uses the 26px pitch: 24px rows with a 2px gap", () => {
  render(
    <DetailRows>
      <DetailRow label="A">1</DetailRow>
    </DetailRows>,
  );
  expect(screen.getByRole("definition").closest("dl")).toHaveClass("gap-y-0.5");
  expect(screen.getByRole("definition")).toHaveClass("py-0.5", "leading-5");
  expect(screen.getByRole("term")).toHaveClass("py-0.5", "leading-5");
});

it("sets two pairs a line from @2xl only with pairs, and never with a marker", () => {
  const twoPairs = "@2xl:grid-cols-[6.5rem_1fr_6.5rem_1fr]";
  const { rerender } = render(
    <DetailRows>
      <DetailRow label="A">1</DetailRow>
    </DetailRows>,
  );
  const list = () => screen.getByRole("definition").closest("dl");
  expect(list()).not.toHaveClass(twoPairs);
  rerender(
    <DetailRows pairs>
      <DetailRow label="A">1</DetailRow>
    </DetailRows>,
  );
  expect(list()).toHaveClass(twoPairs);
  rerender(
    <DetailRows pairs marker>
      <DetailRow label="A" marker={<span data-testid="dot" />}>
        1
      </DetailRow>
    </DetailRows>,
  );
  expect(list()).not.toHaveClass(twoPairs);
  expect(screen.getByRole("term")).toContainElement(screen.getByTestId("dot"));
});

it("sets a code-like value in monospace and has no copy button without copyValue", () => {
  render(
    <DetailRows>
      <DetailRow label="Genome ID" mono>
        83332.12
      </DetailRow>
    </DetailRows>,
  );
  expect(screen.getByRole("definition")).toHaveClass("font-mono");
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it("cuts a long path at its start and keeps the whole path in its title", () => {
  render(
    <DetailRows>
      <DetailRow label="File" truncateStart>
        /user/home/folder/file.fa
      </DetailRow>
    </DetailRows>,
  );
  const value = screen.getByText("/user/home/folder/file.fa");
  expect(value).toHaveClass("truncate-start");
  expect(value).toHaveAttribute("title", "/user/home/folder/file.fa");
});
