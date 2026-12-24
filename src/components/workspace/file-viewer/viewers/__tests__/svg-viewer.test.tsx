import { render, screen, fireEvent } from "@testing-library/react";
import { SvgViewer } from "../svg-viewer";

vi.mock("../codemirror-viewer", () => ({
  CodeMirrorViewer: vi.fn(() => <div data-testid="codemirror-viewer" />),
}));

vi.mock("../zoomable-image", () => ({
  ZoomableImage: vi.fn((props: Record<string, unknown>) => (
    <div data-testid="zoomable-image" data-src={props.src as string}>
      {props.toolbarLeading as React.ReactNode}
    </div>
  )),
}));

describe("SvgViewer", () => {
  it("defaults to image mode", () => {
    render(<SvgViewer
        filePath="/user/diagram.svg"
        fileName="diagram.svg"
        objectId="obj-1"
      />);
    expect(screen.getByTestId("zoomable-image")).toBeInTheDocument();
    expect(screen.queryByTestId("codemirror-viewer")).not.toBeInTheDocument();
  });

  it("switches back to image mode when Image button is clicked", () => {
    render(<SvgViewer
        filePath="/user/diagram.svg"
        fileName="diagram.svg"
        objectId="obj-1"
      />);
    fireEvent.click(screen.getByText("Code"));
    expect(screen.getByTestId("codemirror-viewer")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Image"));
    expect(screen.getByTestId("zoomable-image")).toBeInTheDocument();
  });

  it("passes proxy URL to ZoomableImage in image mode", () => {
    render(<SvgViewer
        filePath="/user/diagram.svg"
        fileName="diagram.svg"
        objectId="obj-1"
      />);
    const image = screen.getByTestId("zoomable-image");
    expect(image).toHaveAttribute("data-src", "/api/workspace/view/user/diagram.svg");
  });
});
