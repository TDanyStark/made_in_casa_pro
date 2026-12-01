import type { ComponentProps } from "react";
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DeleteBrandDialog from "@/components/brands/DeleteBrandDialog";
import { del, get, patch } from "@/lib/services/apiService";
import { renderWithQueryClient } from "./queryTestUtils";

const mockReplace = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

jest.mock("@/lib/services/apiService", () => ({
  get: jest.fn(),
  patch: jest.fn(),
  del: jest.fn(),
}));

// Next's Jest transform doesn't load lucide-react's ESM build.
jest.mock("lucide-react", () => new Proxy({}, {
  get: () => (props: ComponentProps<"svg">) => <svg {...props} />,
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn();
});

const mockGet = jest.mocked(get);
const mockPatch = jest.mocked(patch);
const mockDelete = jest.mocked(del);
const ok = { ok: true, status: 200 };
const first = { id: 10, title: "Proyecto en curso" };
const second = { id: 20, title: "Proyecto archivado" };
const third = { id: 30, title: "Proyecto pendiente" };
const replacements = [{ id: 2, name: "Marca Norte" }, { id: 3, name: "Marca Sur" }];
const check = (projects = [first, second], options = replacements) => ({
  ...ok,
  data: { projects, replacements: options },
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

const dialog = () => screen.getByRole("alertdialog", { name: "Eliminar Marca Original" });
const confirm = (name: string) => within(dialog()).getByRole("button", { name });
const select = () => within(dialog()).getByRole("combobox", { name: "Marca de reemplazo" });

async function openDialog() {
  const user = userEvent.setup();
  renderWithQueryClient(<DeleteBrandDialog brandId={1} brandName="Marca Original" />);
  expect(mockGet).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Eliminar marca" }));
  expect(mockGet).toHaveBeenCalledTimes(1);
  expect(mockGet).toHaveBeenCalledWith("brands/1/deletion-check");
  return user;
}

async function chooseNorth(user: ReturnType<typeof userEvent.setup>) {
  act(() => select().focus());
  await user.keyboard("{ArrowDown}");
  const options = within(await screen.findByRole("listbox")).getAllByRole("option");
  expect(options.map((option) => option.textContent)).toEqual(["Marca Norte", "Marca Sur"]);
  await user.keyboard("{Enter}");
  expect(select()).toHaveTextContent("Marca Norte");
}

function expectProgress(text: string) {
  const status = within(dialog()).getByRole("status");
  expect(status).toHaveTextContent(text);
  expect(status.querySelector("svg.animate-spin")).toHaveAttribute("aria-hidden", "true");
}

describe("DeleteBrandDialog", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPatch.mockReset();
    mockDelete.mockReset();
    mockReplace.mockClear();
  });

  it("S4/S7: checks before confirming and deletes directly when there are no projects", async () => {
    const preview = deferred<ReturnType<typeof check>>();
    const deletion = deferred<typeof ok>();
    mockGet.mockReturnValue(preview.promise);
    mockDelete.mockReturnValue(deletion.promise);

    const user = await openDialog();
    expectProgress("Comprobando proyectos asociados…");
    expect(confirm("Eliminar marca")).toBeDisabled();
    expect(mockPatch).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();

    await act(async () => preview.resolve(check([])));
    expect(within(dialog()).queryByRole("combobox")).not.toBeInTheDocument();
    expect(confirm("Eliminar marca")).toBeEnabled();
    await user.click(confirm("Eliminar marca"));
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith("brands/1");
    expect(mockPatch).not.toHaveBeenCalled();
    expectProgress("Eliminando la marca…");
    expect(confirm("Eliminar marca")).toBeDisabled();
    expect(mockReplace).not.toHaveBeenCalled();

    await act(async () => deletion.resolve(ok));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(mockReplace).toHaveBeenCalledWith("/brands");
  });

  it("S4/S5/S7: lists every blocker and runs each requested reassignment before deletion", async () => {
    const firstPatch = deferred<typeof ok>();
    const secondPatch = deferred<typeof ok>();
    const deletion = deferred<typeof ok>();
    mockGet.mockResolvedValue(check());
    mockPatch.mockReturnValueOnce(firstPatch.promise).mockReturnValueOnce(secondPatch.promise);
    mockDelete.mockReturnValue(deletion.promise);

    const user = await openDialog();
    expect(within(dialog()).getByText("Asigna otra marca a estos proyectos antes de eliminar esta marca.")).toBeInTheDocument();
    expect(within(dialog()).getAllByRole("listitem").map((item) => item.textContent))
      .toEqual([first.title, second.title]);
    expect(confirm("Reasignar y eliminar")).toBeDisabled();
    expect(mockPatch).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();

    await chooseNorth(user);
    await user.click(confirm("Reasignar y eliminar"));
    const assignment = { brand_id: 2, expected_brand_id: 1 };
    expect(mockPatch.mock.calls).toEqual([["projects/10/brand", assignment]]);
    expect(mockDelete).not.toHaveBeenCalled();
    expectProgress("Reasignando proyecto 1 de 2: Proyecto en curso…");
    expect(select()).toBeDisabled();
    expect(confirm("Reasignar y eliminar")).toBeDisabled();
    expect(confirm("Cancelar")).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(dialog()).toBeInTheDocument();

    await act(async () => firstPatch.resolve(ok));
    expect(mockPatch.mock.calls).toEqual([
      ["projects/10/brand", assignment], ["projects/20/brand", assignment],
    ]);
    expect(mockDelete).not.toHaveBeenCalled();
    expectProgress("Reasignando proyecto 2 de 2: Proyecto archivado…");

    await act(async () => secondPatch.resolve(ok));
    expect(mockDelete.mock.calls).toEqual([["brands/1"]]);
    expectProgress("Eliminando la marca…");
    await act(async () => deletion.resolve(ok));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(mockReplace).toHaveBeenCalledWith("/brands");
  });

  it("S4/S5: explains how to proceed when the client has no replacement", async () => {
    mockGet.mockResolvedValue(check([second], []));
    await openDialog();

    expect(within(dialog()).getByRole("listitem")).toHaveTextContent(second.title);
    expect(within(dialog()).getByText("No hay otra marca de este cliente. Crea una marca para el mismo cliente y vuelve a comprobar.")).toBeInTheDocument();
    expect(within(dialog()).queryByRole("combobox")).not.toBeInTheDocument();
    expect(confirm("Reasignar y eliminar")).toBeDisabled();
    expect(confirm("Volver a comprobar")).toBeEnabled();
    expect(mockPatch).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("S4/S7: fails closed when the check errors and allows a new check", async () => {
    mockGet.mockResolvedValueOnce({ ok: false, status: 500, error: "Servicio no disponible" })
      .mockResolvedValueOnce(check([]));
    const user = await openDialog();

    expect(within(dialog()).getByRole("alert")).toHaveTextContent(
      "No se pudieron comprobar los proyectos. Servicio no disponible Vuelve a comprobar antes de eliminar la marca."
    );
    expect(confirm("Eliminar marca")).toBeDisabled();
    expect(mockPatch).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();

    await user.click(confirm("Volver a comprobar"));
    expect(mockGet.mock.calls).toEqual([["brands/1/deletion-check"], ["brands/1/deletion-check"]]);
    expect(within(dialog()).queryByRole("alert")).not.toBeInTheDocument();
    expect(confirm("Eliminar marca")).toBeEnabled();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("S5: stops on a failed PATCH and only retries projects still linked after a new check", async () => {
    mockGet.mockResolvedValueOnce(check([first, second, third])).mockResolvedValueOnce(check([third]));
    mockPatch.mockResolvedValueOnce(ok)
      .mockResolvedValueOnce({ ok: false, status: 409, error: "El proyecto cambió de marca." })
      .mockResolvedValueOnce(ok);
    mockDelete.mockResolvedValue(ok);
    const user = await openDialog();

    await chooseNorth(user);
    await user.click(confirm("Reasignar y eliminar"));
    expect(within(dialog()).getByRole("alert")).toHaveTextContent(
      "No se pudo reasignar «Proyecto archivado». El proyecto cambió de marca. Las reasignaciones ya realizadas se conservan. Vuelve a comprobar antes de continuar."
    );
    const assignment = { brand_id: 2, expected_brand_id: 1 };
    expect(mockPatch.mock.calls).toEqual([
      ["projects/10/brand", assignment], ["projects/20/brand", assignment],
    ]);
    expect(mockDelete).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();

    await user.click(confirm("Volver a comprobar"));
    expect(mockGet.mock.calls).toEqual([["brands/1/deletion-check"], ["brands/1/deletion-check"]]);
    expect(within(dialog()).getAllByRole("listitem").map((item) => item.textContent)).toEqual([third.title]);
    expect(confirm("Reasignar y eliminar")).toBeDisabled();
    expect(mockPatch).toHaveBeenCalledTimes(2);
    expect(mockDelete).not.toHaveBeenCalled();

    await chooseNorth(user);
    await user.click(confirm("Reasignar y eliminar"));
    expect(mockPatch.mock.calls).toEqual([
      ["projects/10/brand", assignment], ["projects/20/brand", assignment], ["projects/30/brand", assignment],
    ]);
    expect(mockDelete.mock.calls).toEqual([["brands/1"]]);
    expect(mockReplace).toHaveBeenCalledWith("/brands");
  });

  it("S4/S5: does not move new blockers after a deletion conflict without another confirmation", async () => {
    mockGet.mockResolvedValueOnce(check([])).mockResolvedValueOnce(check([third]));
    mockDelete.mockResolvedValue({ ok: false, status: 409, error: "La marca tiene proyectos asociados." });
    const user = await openDialog();

    await user.click(confirm("Eliminar marca"));
    expect(within(dialog()).getByRole("alert")).toHaveTextContent(
      "No se pudo eliminar la marca. La marca tiene proyectos asociados. Las reasignaciones ya realizadas se conservan. Vuelve a comprobar antes de continuar."
    );
    expect(mockReplace).not.toHaveBeenCalled();
    await user.click(confirm("Volver a comprobar"));
    expect(within(dialog()).getByRole("listitem")).toHaveTextContent(third.title);
    expect(confirm("Reasignar y eliminar")).toBeDisabled();
    expect(mockPatch).not.toHaveBeenCalled();
    expect(mockDelete.mock.calls).toEqual([["brands/1"]]);
  });
});
