import { fireEvent, render, screen } from "@testing-library/react";
import { RichTextEditor } from "@/components/clients/RichTextEditor";

jest.mock("lucide-react", () => new Proxy({}, {
  get: (_, name) => name === "__esModule" ? false : () => <svg aria-hidden="true" />,
}));

const allowed = "/api/projects/7/images/2147483647";
const content = [
  allowed,
  "/api/projects/8/images/1",
  "/api/projects/7/images/01",
  "/api/projects/7/images/0",
  "/api/projects/7/images/2147483648",
  "/api/projects/7/images/2?download=1",
  "/api/projects/7/images/2#image",
  "/api/projects/7/images/%32",
  "/api/projects/7/images/2/",
  " /api/projects/7/images/2",
  "/api/projects/7/images/2\n",
  "https://example.com/image.png",
  "//example.com/image.png",
  "data:image/png;base64,abcd",
].map((src) => `<img src="${src}" alt="Captura" srcset="https://example.com/image.png" onerror="alert(1)">`).join("");

beforeEach(() => {
  Object.defineProperty(Range.prototype, "getClientRects", { configurable: true, value: () => [] });
  Object.defineProperty(Range.prototype, "getBoundingClientRect", { configurable: true, value: () => new DOMRect() });
});

describe("RichTextEditor", () => {
  it("keeps ordinary editors image-free and preserves rich text", () => {
    render(<RichTextEditor value={`<p><strong>Nota</strong></p>${content}`} onChange={jest.fn()} />);
    expect(screen.queryByRole("button", { name: "Adjuntar imagen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText("Nota").closest("strong")).not.toBeNull();
  });

  it("only accepts canonical same-project image sources in initial and pasted HTML", () => {
    const onChange = jest.fn();
    const upload = jest.fn();
    const { container } = render(
      <RichTextEditor value={`<p>Nota</p>${content}`} onChange={onChange} projectImages={{ projectId: 7, upload }} />
    );
    const editor = container.querySelector<HTMLElement>(".tiptap")!;
    const expectOnlyAllowed = (count: number) => {
      const images = screen.getAllByRole("img", { name: "Captura" });
      expect(images).toHaveLength(count);
      for (const img of images) {
        expect(img).toHaveAttribute("src", allowed);
        expect(img).not.toHaveAttribute("srcset");
        expect(img).not.toHaveAttribute("onerror");
      }
    };

    expectOnlyAllowed(1);
    fireEvent.paste(editor, {
      clipboardData: { files: [], getData: (type: string) => type === "text/html" ? content : "" },
    });
    expectOnlyAllowed(2);
    expect(upload).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith(expect.stringContaining(allowed));
  });
});
