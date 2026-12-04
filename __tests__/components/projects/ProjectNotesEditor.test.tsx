import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProjectNotesEditor } from "@/components/projects/ProjectNotesEditor";
import { toast } from "sonner";

jest.mock("next/dynamic", () => () => jest.requireActual("@/components/clients/RichTextEditor").RichTextEditor);

jest.mock("lucide-react", () => new Proxy({}, {
  get: (_, name) => name === "__esModule" ? false : () => <svg aria-hidden="true" />,
}));

jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({
    invalidateQueries: jest.fn(),
  }),
}));

jest.mock("sonner", () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
  },
}));

const imageEndpoint = "/api/projects/7/images";
const imageUrl = `${imageEndpoint}/34`;
const originalFetch = global.fetch;
const fetch = jest.fn<Promise<Response>, Parameters<typeof global.fetch>>();
const response = (status: number, data: unknown) => ({
  status, ok: status >= 200 && status < 300, json: async () => data,
}) as Response;
const started = response(201, { uploadToken: "notes-upload" });
const uploaded = response(201, { id: 34, url: imageUrl });
const screenshot = () => new File(["image"], "captura.png", { type: "image/png" });
const editor = () => document.querySelector<HTMLElement>(".tiptap")!;
const fileInput = () => screen.getByLabelText("Adjuntar imagen", { selector: "input" });

afterEach(() => { global.fetch = originalFetch; });

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetch.mockReset();
  Object.defineProperty(Range.prototype, "getClientRects", { configurable: true, value: () => [] });
  Object.defineProperty(Range.prototype, "getBoundingClientRect", { configurable: true, value: () => new DOMRect() });
});

describe("ProjectNotesEditor", () => {
  it("renders rich text HTML in read-only mode", () => {
    const { container } = render(
      <ProjectNotesEditor
        projectId={7}
        initialContent="<p><strong>Nota importante</strong> con formato</p>"
        readOnly={true}
      />
    );

    expect(screen.getByText(/nota importante/i)).toBeInTheDocument();
    expect(container.querySelector("strong")).toHaveTextContent("Nota importante");
    expect(screen.queryByText(/<strong>Nota importante<\/strong>/i)).not.toBeInTheDocument();
  });

  it("shows an empty-state message when there are no notes", () => {
    render(
      <ProjectNotesEditor
        projectId={7}
        initialContent=""
        readOnly={true}
      />
    );

    expect(screen.getByText(/sin notas/i)).toBeInTheDocument();
  });

  it("strips script and event-handler payloads in read-only mode", () => {
    const { container } = render(
      <ProjectNotesEditor
        projectId={7}
        initialContent={'<p>ok</p><img src=x onerror="alert(1)"><script>alert(2)</script>'}
        readOnly={true}
      />
    );

    expect(screen.getByText("ok")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
  });

  it("re-syncs from new initialContent when there are no unsaved edits", () => {
    const { rerender } = render(
      <ProjectNotesEditor projectId={7} initialContent="<p>v1</p>" readOnly={true} />
    );
    rerender(<ProjectNotesEditor projectId={7} initialContent="<p>v2</p>" readOnly={true} />);

    expect(screen.getByText("v2")).toBeInTheDocument();
    expect(screen.queryByText("v1")).not.toBeInTheDocument();
  });

  it("re-syncs the editable editor when there are no unsaved edits", () => {
    const { rerender } = render(<ProjectNotesEditor projectId={7} initialContent="<p>v1</p>" />);
    rerender(<ProjectNotesEditor projectId={7} initialContent="<p>v2</p>" />);

    expect(editor()).toHaveTextContent("v2");
    expect(screen.queryByText(/guardar cambios/i)).not.toBeInTheDocument();
  });

  it("keeps unsaved edits when new initialContent arrives", () => {
    const { rerender } = render(<ProjectNotesEditor projectId={7} initialContent="<p>v1</p>" />);
    fireEvent.paste(editor(), {
      clipboardData: { files: [], getData: (type: string) => type === "text/plain" ? "edición local" : "" },
    });
    rerender(<ProjectNotesEditor projectId={7} initialContent="<p>v2</p>" />);

    expect(editor()).toHaveTextContent("edición local");
    expect(screen.getByText(/guardar cambios/i)).toBeInTheDocument();
  });

  it("pastes a screenshot, waits for the upload, saves the note and reopens the image in both views", async () => {
    let completeUpload!: (result: Response) => void;
    fetch.mockResolvedValueOnce(started)
      .mockImplementationOnce(() => new Promise(resolve => { completeUpload = resolve; }))
      .mockResolvedValueOnce(response(200, {}));
    const { rerender, unmount } = render(<ProjectNotesEditor projectId={7} initialContent="<p>Contexto</p>" />);
    const file = screenshot();

    fireEvent.paste(editor(), { clipboardData: { files: [file], getData: () => "" } });
    expect(fetch).toHaveBeenNthCalledWith(1, imageEndpoint, {
      method: "POST", mode: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ purpose: "notes", mimeType: file.type, size: file.size }),
    });
    await waitFor(() => expect(fetch).toHaveBeenNthCalledWith(2, imageEndpoint, {
      method: "PUT", mode: "same-origin",
      headers: { "Content-Type": file.type, "Content-Range": "bytes 0-4/5", "X-Upload-Token": "notes-upload" },
      body: expect.any(Blob),
    }));
    expect(fetch.mock.calls[1][1]?.body).toMatchObject({ type: file.type, size: file.size });
    expect(screen.getByRole("status")).toHaveTextContent("Subiendo imagen");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(toast.success).not.toHaveBeenCalled();
    expect(editor().querySelector("img")).toBeNull();

    rerender(<ProjectNotesEditor projectId={7} initialContent="<p>Refetch</p>" />);
    expect(editor()).toHaveTextContent("Contexto");
    await act(async () => completeUpload(uploaded));

    expect(screen.getByRole("img", { name: file.name })).toHaveAttribute("src", imageUrl);
    expect(editor()).toHaveTextContent("Contexto");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Notas guardadas"));
    expect(fetch).toHaveBeenCalledTimes(3);
    const [endpoint, request] = fetch.mock.calls[2];
    expect(endpoint).toBe("/api/projects/7");
    expect(request).toMatchObject({ method: "PATCH", headers: { "Content-Type": "application/json" } });
    const { notes } = JSON.parse(request?.body as string);
    expect(notes).toContain(`src="${imageUrl}"`);
    expect(notes).toContain("Contexto");
    expect(screen.queryByRole("button", { name: "Guardar cambios" })).not.toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    unmount();

    const reopened = render(<ProjectNotesEditor projectId={7} initialContent={notes} />);
    expect(screen.getByRole("img", { name: file.name })).toHaveAttribute("src", imageUrl);
    reopened.rerender(<ProjectNotesEditor projectId={7} initialContent={notes} readOnly />);
    expect(screen.getByRole("img", { name: file.name })).toHaveAttribute("src", imageUrl);
    expect(screen.queryByRole("button", { name: "Adjuntar imagen" })).not.toBeInTheDocument();
  });

  it("asks the user to paste again if another note upload is still in progress", async () => {
    let finish!: (result: Response) => void;
    fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce(uploaded);
    render(<ProjectNotesEditor projectId={7} initialContent="<p>Contexto</p>" />);
    for (const name of ["primera.png", "segunda.png"]) {
      const file = new File(["image"], name, { type: "image/png" });
      fireEvent.paste(editor(), { clipboardData: { files: [file], getData: () => "" } });
    }
    expect(toast.error).toHaveBeenCalledWith("Espera a que termine la operación y vuelve a adjuntar la imagen.");
    expect(fetch).toHaveBeenCalledTimes(1);
    await act(async () => finish(started));
    expect(screen.getByRole("img", { name: "primera.png" })).toHaveAttribute("src", imageUrl);
    expect(fetch.mock.calls.map(([url, request]) => [url, request?.method])).toEqual([
      [imageEndpoint, "POST"], [imageEndpoint, "PUT"],
    ]);
  });

  it("uploads an exact 10 MiB selection in five sequential chunks without saving automatically", async () => {
    let finishFirstChunk!: (result: Response) => void;
    const partial = response(202, {});
    fetch.mockResolvedValueOnce(started)
      .mockImplementationOnce(() => new Promise(resolve => { finishFirstChunk = resolve; }))
      .mockResolvedValueOnce(partial).mockResolvedValueOnce(partial).mockResolvedValueOnce(partial)
      .mockResolvedValueOnce(uploaded);
    const existingUrl = "/api/projects/7/images/1";
    render(<ProjectNotesEditor projectId={7} initialContent={`<img src="${existingUrl}" alt="Anterior">`} />);
    const input = fileInput();
    const file = new File([new Uint8Array(10 * 1024 * 1024)], "captura.webp", { type: "image/webp" });
    const click = jest.spyOn(input, "click");

    fireEvent.click(screen.getByRole("button", { name: "Adjuntar imagen" }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(input).toHaveAttribute("accept", "image/png,image/jpeg,image/webp");
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(editor().querySelector(`img[alt="${file.name}"]`)).toBeNull();
    await act(async () => finishFirstChunk(partial));
    expect(await screen.findByRole("img", { name: file.name })).toHaveAttribute("src", imageUrl);
    expect(editor().querySelector('img[alt="Anterior"]')).toHaveAttribute("src", existingUrl);
    expect(fetch).toHaveBeenCalledTimes(6);
    expect(fetch).toHaveBeenNthCalledWith(1, imageEndpoint, expect.objectContaining({
      method: "POST", body: JSON.stringify({ purpose: "notes", mimeType: "image/webp", size: 10485760 }),
    }));
    [
      "bytes 0-2097151/10485760",
      "bytes 2097152-4194303/10485760",
      "bytes 4194304-6291455/10485760",
      "bytes 6291456-8388607/10485760",
      "bytes 8388608-10485759/10485760",
    ].forEach((range, index) => {
      expect(fetch).toHaveBeenNthCalledWith(index + 2, imageEndpoint, {
        method: "PUT", mode: "same-origin",
        headers: { "Content-Type": "image/webp", "Content-Range": range, "X-Upload-Token": "notes-upload" },
        body: expect.any(Blob),
      });
      expect(fetch.mock.calls[index + 1][1]?.body).toMatchObject({ size: 2097152, type: "image/webp" });
    });
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each([
    ["unsupported", new File(["image"], "captura.svg", { type: "image/svg+xml" }), "Adjunta una imagen PNG, JPEG o WebP válida"],
    ["too large", new File([new Uint8Array(10 * 1024 * 1024 + 1)], "captura.png", { type: "image/png" }), "Las imágenes no pueden superar 10 MiB cada una"],
  ])("rejects a %s file without changing the note or calling the API", (_label, file, error) => {
    render(<ProjectNotesEditor projectId={7} initialContent="<p>Contexto</p>" />);
    fireEvent.change(fileInput(), { target: { files: [file] } });

    expect(toast.error).toHaveBeenCalledWith(error);
    expect(editor().innerHTML).toBe("<p>Contexto</p>");
    expect(screen.queryByRole("button", { name: "Guardar cambios" })).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it.each([
    [response(413, { error: "Imagen rechazada" }), "Imagen rechazada"],
    [response(201, { id: 34, url: "/api/projects/8/images/34" }), "No se pudo adjuntar la imagen"],
    [response(202, {}), "No se pudo adjuntar la imagen"],
  ])("keeps other edits and reports a failed upload: %j", async (result, error) => {
    let completeUpload!: (value: Response) => void;
    fetch.mockResolvedValueOnce(started)
      .mockImplementationOnce(() => new Promise(resolve => { completeUpload = resolve; }));
    render(<ProjectNotesEditor projectId={7} initialContent="<p>Contexto</p>" />);
    fireEvent.paste(editor(), {
      clipboardData: { files: [], getData: (type: string) => type === "text/plain" ? "edición local" : "" },
    });
    const draft = editor().innerHTML;
    const save = screen.getByRole("button", { name: "Guardar cambios" });

    fireEvent.change(fileInput(), { target: { files: [screenshot()] } });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(fetch.mock.calls.map(([, request]) => request?.method)).toEqual(["POST", "PUT"]);

    await act(async () => completeUpload(result));
    expect(toast.error).toHaveBeenCalledWith(error);
    expect(toast.success).not.toHaveBeenCalled();
    expect(editor().innerHTML).toBe(draft);
    expect(save).toBeEnabled();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
