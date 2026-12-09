import { render, screen } from "@testing-library/react";
import ServicesIndexPage from "../page";

describe("ServicesIndexPage", () => {
  it.each([
    ["Genomics", "/services/genome-assembly"],
    ["Metagenomics", "/services/metagenomic-binning"],
    ["Phylogenomics", "/services/viral-genome-tree"],
    ["Protein Tools", "/services/gene-protein-tree"],
    ["Structure Prediction", "/services/protein-structure-prediction"],
    ["Utilities", "/services/fastq-utilities"],
    ["Viral Tools", "/services/viral-assembly"],
  ])("sends the %s category to %s", (label, href) => {
    render(<ServicesIndexPage />);

    expect(screen.getByRole("link", { name: label })).toHaveAttribute(
      "href",
      href,
    );
  });
});
