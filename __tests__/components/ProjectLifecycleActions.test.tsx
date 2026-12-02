import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectDetailClient } from "@/components/projects/ProjectDetailClient";
import { UserRole } from "@/lib/definitions";
import { del, get, patch } from "@/lib/services/apiService";
import { useRouter } from "next/navigation";

jest.mock("lucide-react", () => new Proxy({}, {
  get: (_, iconName: string) => {
    const MockIcon = (props: React.ComponentProps<"svg">) => <svg data-icon={String(iconName)} {...props} />;
    MockIcon.displayName = String(iconName);
    return MockIcon;
  },
}));
jest.mock("@/lib/services/apiService", () => ({ get: jest.fn(), patch: jest.fn(), del: jest.fn() }));
jest.mock("@/components/brands/AdditionalBrandsSelect", () => ({ AdditionalBrandsSelect: () => null }));
jest.mock("@/components/input/EditableText", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/projects/ProjectAdjustmentsTab", () => ({ ProjectAdjustmentsTab: () => null }));
jest.mock("@/components/projects/ProjectChatTab", () => ({ ProjectChatTab: () => null }));
jest.mock("@/components/projects/ProjectCoManagersTab", () => ({ ProjectCoManagersTab: () => null }));
jest.mock("@/components/projects/ProjectCostsTab", () => ({ ProjectCostsTab: () => null }));
jest.mock("@/components/projects/ProjectFinancialCards", () => ({ ProjectFinancialCards: () => null }));
jest.mock("@/components/projects/ProjectInfoTab", () => ({ ProjectInfoTab: () => null }));
jest.mock("@/components/projects/ProjectManagerCard", () => ({ ProjectManagerCard: () => null }));
jest.mock("@/components/projects/ProjectNotesEditor", () => ({ ProjectNotesEditor: () => null }));
jest.mock("@/components/projects/ProjectSalePrice", () => ({ ProjectSalePrice: () => null }));

const project = {
  id: 6,
  title: "Proyecto seis",
  status: "archived",
  client_id: 3,
  brand_id: 1,
  brand_name: "Marca original",
  manager_name: "Ana",
  progress: 0,
  co_managers: [],
  additional_brands: [{ id: 2, name: "Marca alternativa" }],
  created_at: "2026-04-01T00:00:00.000Z",
};
const listKey = ["projects", "1"];
const mockReplace = jest.fn();
const mockGet = jest.mocked(get);
const mockPatch = jest.mocked(patch);
const mockDel = jest.mocked(del);

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn();
});

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(useRouter).mockReturnValue({ replace: mockReplace } as ReturnType<typeof useRouter>);
  mockGet.mockImplementation(async (endpoint) => {
    if (endpoint === "projects/6") return { ok: true, status: 200, data: project };
    if (endpoint === "brands?client_id=3&page=1") {
      return {
        ok: true,
        status: 200,
        data: { data: [{ id: 1, brand_name: "Marca original" }, { id: 2, brand_name: "Marca alternativa" }] },
      };
    }
    throw new Error(`Unexpected GET ${endpoint}`);
  });
});

function renderDetail(userRole: UserRole = UserRole.ADMIN, status = "archived") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(["project", 6], { ...project, status });
  queryClient.setQueryData(listKey, [project]);
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={queryClient}>
      <ProjectDetailClient projectId={6} userRole={userRole} />
    </QueryClientProvider>
  );
  return { user, queryClient };
}

const changeBrand = "Cambiar marca principal";
const deleteProject = "Eliminar proyecto";
const infoTab = "Información";

it.each([UserRole.ADMIN, UserRole.DIRECTIVO])("puts the archived project's trash button next to the status selector for role %s (S1/S2)", (role) => {
  renderDetail(role);
  const status = screen.getByRole("combobox");
  const trash = screen.getByRole("button", { name: deleteProject });
  expect(status.nextElementSibling).toBe(trash);
  expect(trash).toBeEnabled();
  expect(trash).toHaveAttribute("data-variant", "ghost");
  expect(trash).toHaveAttribute("data-size", "icon-sm");
  expect(trash).toHaveTextContent(/^$/);
  expect(trash.querySelector("svg")).toHaveAttribute("data-icon", "Trash2");
  expect(trash.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  expect(mockGet).not.toHaveBeenCalled();
});

it("shows the secondary brand action only in Información's Marcas card (S1)", async () => {
  const { user } = renderDetail(UserRole.ADMIN, "completed");
  expect(screen.queryByRole("button", { name: changeBrand })).not.toBeInTheDocument();
  await user.click(screen.getByRole("tab", { name: infoTab }));

  const info = within(screen.getByRole("tabpanel", { name: infoTab }));
  const brands = within(info.getByRole("region", { name: "Marcas" }));
  const trigger = brands.getByRole("button", { name: changeBrand });
  expect(trigger).toBeVisible();
  expect(trigger).toBeEnabled();
  expect(trigger).toHaveAttribute("data-variant", "outline");
  expect(screen.getByRole("button", { name: changeBrand })).toBe(trigger);
  expect(brands.getByRole("button", { name: "Guardar marcas" })).toBeDisabled();
  expect(mockGet).not.toHaveBeenCalled();
});

it.each([UserRole.FINANCIERO, UserRole.COMERCIAL, UserRole.COLABORADOR])(
  "does not offer either action to role %s (S1)", async (role) => {
    const { user } = renderDetail(role);
    if (role === UserRole.COLABORADOR) {
      expect(screen.queryByRole("tab", { name: infoTab })).not.toBeInTheDocument();
    } else {
      await user.click(screen.getByRole("tab", { name: infoTab }));
    }
    expect(screen.queryByRole("button", { name: changeBrand })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: deleteProject })).not.toBeInTheDocument();
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockDel).not.toHaveBeenCalled();
    expect(mockPatch).not.toHaveBeenCalled();
  }
);

it("hides the trash button and old instructions until the project is archived using the existing selector (S2)", async () => {
  const { user } = renderDetail(UserRole.ADMIN, "active");
  expect(screen.queryByText("Para eliminar el proyecto, primero cambia su estado a Archivado.")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: deleteProject })).not.toBeInTheDocument();
  expect(mockDel).not.toHaveBeenCalled();

  mockPatch.mockResolvedValueOnce({ ok: true, status: 200 });
  mockGet.mockResolvedValueOnce({ ok: true, status: 200, data: project });
  const status = screen.getByRole("combobox");
  status.focus();
  await user.keyboard("{ArrowDown}");
  await user.click(await screen.findByRole("option", { name: "Archivado" }));

  expect(mockPatch).toHaveBeenCalledWith("projects/6", { status: "archived" });
  expect(status.nextElementSibling).toBe(await screen.findByRole("button", { name: deleteProject }));
  expect(mockDel).not.toHaveBeenCalled();
});

it("confirms permanent deletion, shows progress and conflict, then invalidates the list and leaves on success (S2/S3/S7)", async () => {
  const { user, queryClient } = renderDetail();
  const conflict = "No se puede eliminar un proyecto con trabajo o dinero asociado";
  let finishDelete!: (result: Awaited<ReturnType<typeof del>>) => void;
  mockDel.mockReturnValueOnce(new Promise((resolve) => { finishDelete = resolve; }));
  mockDel.mockResolvedValueOnce({ ok: true, status: 200 });

  await user.click(screen.getByRole("button", { name: deleteProject }));
  const firstDialog = screen.getByRole("alertdialog", { name: deleteProject });
  expect(firstDialog).toHaveAccessibleDescription("Esta acción es irreversible. Se eliminarán el proyecto, sus tareas pendientes, el chat y el historial de notificaciones. La carpeta de Drive no se eliminará.");
  await user.click(within(firstDialog).getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(mockDel).not.toHaveBeenCalled();

  await user.click(screen.getByRole("button", { name: deleteProject }));
  const confirmation = within(screen.getByRole("alertdialog", { name: deleteProject }));
  await user.click(confirmation.getByRole("button", { name: deleteProject }));
  const deleting = confirmation.getByRole("button", { name: "Eliminando proyecto…" });
  expect(deleting).toBeDisabled();
  expect(deleting.querySelector("svg.animate-spin")).toBeInTheDocument();
  expect(confirmation.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  await user.keyboard("{Escape}");
  expect(mockDel).toHaveBeenCalledTimes(1);
  expect(mockDel).toHaveBeenCalledWith("projects/6");

  finishDelete({ ok: false, status: 409, error: conflict });
  expect(await confirmation.findByRole("alert")).toHaveTextContent(conflict);
  expect(mockReplace).not.toHaveBeenCalled();
  expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(false);
  expect(queryClient.getQueryData(["project", 6])).toEqual(project);

  await user.click(confirmation.getByRole("button", { name: deleteProject }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/projects"));
  expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(["project", 6])?.isInvalidated).toBe(true);
  expect(mockPatch).not.toHaveBeenCalled();
});

async function chooseBrand(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("tab", { name: infoTab }));
  await user.click(screen.getByRole("button", { name: changeBrand }));
  const dialog = within(screen.getByRole("alertdialog", { name: changeBrand }));
  await user.click(dialog.getByRole("combobox", { name: "Nueva marca principal" }));
  expect(await dialog.findByRole("option", { name: "Marca alternativa" })).toBeVisible();
  expect(dialog.queryByRole("option", { name: "Marca original" })).not.toBeInTheDocument();
  await user.click(dialog.getByRole("option", { name: "Marca alternativa" }));
  return dialog;
}

it("changes to another brand of the same client, explains the effects and refreshes project and list (S6/S7)", async () => {
  const { user, queryClient } = renderDetail(UserRole.DIRECTIVO);
  let finishChange!: (result: Awaited<ReturnType<typeof patch>>) => void;
  mockPatch.mockReturnValueOnce(new Promise((resolve) => { finishChange = resolve; }));
  const dialog = await chooseBrand(user);
  expect(screen.getByRole("alertdialog", { name: changeBrand })).toHaveAccessibleDescription("El gerente del proyecto pasará a ser el gerente de la nueva marca. Si la marca estaba entre las marcas asociadas, dejará de figurar allí. La carpeta de Drive no se modificará.");
  expect(mockGet).toHaveBeenCalledWith("brands?client_id=3&page=1");
  expect(mockPatch).not.toHaveBeenCalled();
  const brandInput = dialog.getByRole("combobox", { name: "Nueva marca principal" });

  await user.click(dialog.getByRole("button", { name: "Cambiar marca" }));
  expect(mockPatch).toHaveBeenCalledTimes(1);
  expect(mockPatch).toHaveBeenCalledWith("projects/6/brand", { brand_id: 2, expected_brand_id: 1 });
  const changing = dialog.getByRole("button", { name: "Cambiando marca…" });
  expect(changing).toBeDisabled();
  expect(changing.querySelector("svg.animate-spin")).toBeInTheDocument();
  expect(brandInput).toBeDisabled();
  expect(dialog.getByRole("button", { name: "Cancelar" })).toBeDisabled();

  const updated = { ...project, brand_id: 2, brand_name: "Marca alternativa", manager_name: "Bea", additional_brands: [] };
  mockGet.mockResolvedValueOnce({ ok: true, status: 200, data: updated });
  finishChange({ ok: true, status: 200 });
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(screen.getByText("Bea")).toBeVisible();
  const brands = within(screen.getByRole("region", { name: "Marcas" }));
  expect(brands.getByText("Marca alternativa")).toBeVisible();
  expect(queryClient.getQueryData(["project", 6])).toEqual(updated);
  expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
  expect(mockReplace).not.toHaveBeenCalled();
  expect(mockDel).not.toHaveBeenCalled();
});

it("shows a stale-brand conflict without applying the rejected change (S6)", async () => {
  const { user, queryClient } = renderDetail();
  const conflict = "La marca principal ha cambiado";
  mockPatch.mockResolvedValueOnce({ ok: false, status: 409, error: conflict });
  const dialog = await chooseBrand(user);
  const current = { ...project, brand_id: 4, brand_name: "Otra marca" };
  mockGet.mockResolvedValueOnce({ ok: true, status: 200, data: current });
  await user.click(dialog.getByRole("button", { name: "Cambiar marca" }));

  expect(await dialog.findByRole("alert")).toHaveTextContent(conflict);
  expect(dialog.getByRole("button", { name: "Cambiar marca" })).toBeDisabled();
  expect(queryClient.getQueryData(["project", 6])).toEqual(current);
  expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(false);
  expect(mockPatch).toHaveBeenCalledTimes(1);
  expect(mockReplace).not.toHaveBeenCalled();
});
