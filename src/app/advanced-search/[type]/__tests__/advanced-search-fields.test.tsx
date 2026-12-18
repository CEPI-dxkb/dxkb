import { render, screen } from "@testing-library/react";
import {
  FieldCard,
  KeywordCard,
  RangeCard,
} from "../advanced-search-fields";
import { advancedSearchSpecs } from "../advanced-search-specs";

const noop = () => undefined;

describe("advanced search field cards", () => {
  it("pairs the keyword label with its input", () => {
    render(<KeywordCard value="abc" onChange={noop} />);
    const input = screen.getByLabelText("Keyword", { selector: "input" });
    expect(input).toHaveAttribute("id", "keyword");
    expect(input).toHaveAttribute("placeholder", "Search term");
    expect(input).toHaveValue("abc");
    expect(input).not.toHaveAttribute("type", "number");
  });

  it.each([
    ["surveillance", "Collection Country", "collection-country"],
    ["strain", "Isolation Country", "isolation-country"],
  ] as const)("names the country field of the %s geography card", (typeId, label, id) => {
    const card = advancedSearchSpecs[typeId]?.cards.find(
      ({ title }) => title === "Geography",
    );
    if (!card) throw new Error(`No ${typeId} geography card`);
    render(<FieldCard card={card} values={{}} onChange={noop} />);
    expect(screen.getByLabelText(label)).toHaveAttribute("id", id);
    expect(screen.getByLabelText("Geographic Group")).toHaveAttribute(
      "id",
      "geographic-group",
    );
  });

  it("draws bounded number inputs for a year range", () => {
    render(
      <RangeCard
        kind="year"
        from="2000"
        to="2020"
        onFromChange={noop}
        onToChange={noop}
      />,
    );
    const from = screen.getByLabelText("From");
    const to = screen.getByLabelText("To");
    expect(from).toHaveAttribute("id", "year-from");
    expect(to).toHaveAttribute("id", "year-to");
    for (const input of [from, to]) {
      expect(input).toHaveAttribute("type", "number");
      expect(input).toHaveAttribute("min", "1900");
      expect(input).toHaveAttribute("max", "2100");
    }
    expect(from).toHaveAttribute("placeholder", "e.g. 2010");
    expect(to).toHaveAttribute("placeholder", "e.g. 2024");
  });

  it("draws free-text inputs for a date range", () => {
    render(
      <RangeCard
        kind="date"
        from=""
        to=""
        onFromChange={noop}
        onToChange={noop}
      />,
    );
    const from = screen.getByLabelText("From");
    const to = screen.getByLabelText("To");
    expect(from).toHaveAttribute("id", "date-from");
    expect(to).toHaveAttribute("id", "date-to");
    for (const input of [from, to]) {
      expect(input).not.toHaveAttribute("type", "number");
      expect(input).not.toHaveAttribute("min");
      expect(input).not.toHaveAttribute("max");
      expect(input).toHaveAttribute(
        "placeholder",
        "YYYY or YYYY-MM or YYYY-MM-DD",
      );
    }
  });

  it("draws bounded number inputs with a unit for a length range", () => {
    render(
      <RangeCard
        kind="length"
        from=""
        to=""
        onFromChange={noop}
        onToChange={noop}
      />,
    );
    expect(screen.getByText("Genome Length")).toBeInTheDocument();
    const from = screen.getByLabelText("From (bp)");
    const to = screen.getByLabelText("To (bp)");
    expect(from).toHaveAttribute("id", "length-from");
    expect(to).toHaveAttribute("id", "length-to");
    for (const input of [from, to]) {
      expect(input).toHaveAttribute("type", "number");
      expect(input).toHaveAttribute("min", "0");
      expect(input).not.toHaveAttribute("max");
    }
    expect(from).toHaveAttribute("placeholder", "e.g. 10000");
    expect(to).toHaveAttribute("placeholder", "e.g. 50000");
  });
});
