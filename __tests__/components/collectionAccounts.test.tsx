import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter, useSearchParams } from "next/navigation";
import { CollectionAccounts } from "@/components/collection-accounts/CollectionAccounts";
import { CollectionAccountDetail } from "@/components/collection-accounts/CollectionAccountDetail";
import type { AccountDetail, AccountInbox } from "@/lib/collection-accounts";
import { UserRole } from "@/lib/definitions";

jest.mock("lucide-react", () => new Proxy({}, { get: () => () => <svg aria-hidden="true" /> }));

const base = "/api/collection-accounts";
const tasks = [
  { id: 21, title: "Portada", project: "Raíz", amount: 100_000 },
  { id: 22, title: "Banners", project: "Raíz", amount: 200_000 },
  { id: 23, title: "Catálogo", project: "Origen", amount: 300_000 },
  { id: 24, title: "Pauta", project: "Origen", amount: 400_000 },
];
const owner = { id: 3, name: "Laura" };
const finance = { id: 5, name: "Camila Finanzas" };
const admin = { id: 6, name: "Valentina Administración" };
const sentAt = "2026-06-10T15:00:00.000Z";
const cancelledAt = "2026-06-11T16:00:00.000Z";
const reason = "Falta el soporte de la portada.";
const receipt: AccountDetail = {
  id: 7, concept: "Diseño original", owner, recipient: finance, status: "review",
  sentAt, total: 300_000, taskCount: 2, tasks: tasks.slice(0, 2),
  events: [{ status: "review", actor: owner, at: sentAt, reason: null, taskId: null }],
};
const cancelled: AccountDetail = {
  ...receipt, status: "cancelled",
  events: [...receipt.events, { status: "cancelled", actor: admin, at: cancelledAt, reason, taskId: 21 }],
};
const inbox: AccountInbox = {
  data: [receipt], pageCount: 1, currentPage: 1, total: 1, paidTotal: 890_000, paidCount: 2,
  collaborators: [owner], availableTasks: tasks, recipients: [finance, admin],
  notices: [{ accountId: receipt.id, sender: owner.name, sentAt }],
};

const push = jest.fn();
const replace = jest.fn();
let fetchMock: jest.Mock;
let originalFetch: typeof fetch;

function respond(data: unknown, status = 200) {
  return { status, ok: status < 400, json: async () => data };
}

function show(page: React.ReactElement, search = "") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  jest.mocked(useSearchParams).mockReturnValue(new URLSearchParams(search) as ReturnType<typeof useSearchParams>);
  const wrap = (content: React.ReactElement) => <QueryClientProvider client={client}>{content}</QueryClientProvider>;
  const result = render(wrap(page));
  return { ...result, rerenderPage: (content: React.ReactElement) => result.rerender(wrap(content)) };
}

const calls = (method: string) => fetchMock.mock.calls
  .filter(([, options]) => options?.method === method)
  .map(([url, options]) => [url, JSON.parse(options.body ?? "null")]);

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn();
});

beforeEach(() => {
  jest.clearAllMocks();
  originalFetch = globalThis.fetch;
  fetchMock = jest.fn(async (url, options) => {
    if (options.method === "POST" && url === base) return respond({ id: 31 }, 201);
    if (options.method === "GET" && url === `${base}/7`) return respond(receipt);
    if (options.method === "GET" && (url === base || url.startsWith(`${base}?`))) return respond(inbox);
    throw new Error(`Unexpected request: ${options.method} ${url}`);
  });
  globalThis.fetch = fetchMock;
  jest.mocked(useRouter).mockReturnValue({ push, replace } as unknown as ReturnType<typeof useRouter>);
});

afterEach(() => { globalThis.fetch = originalFetch; });

it("selects, clears and extends a task range, then reviews before sending to a chosen recipient", async () => {
  const user = userEvent.setup();
  show(<CollectionAccounts userId={owner.id} role={UserRole.COLABORADOR} />);
  const all = await screen.findByRole("checkbox", { name: "Seleccionar todas las tareas" });
  const task = (title: string) => screen.getByRole("checkbox", { name: `Seleccionar ${title}` });

  await user.click(all);
  expect(task("Pauta")).toBeChecked();
  await user.click(screen.getByRole("button", { name: "Limpiar selección" }));
  expect(task("Portada")).not.toBeChecked();
  expect(task("Pauta")).not.toBeChecked();
  expect(screen.getByRole("button", { name: "Revisar cuenta" })).toBeDisabled();

  await user.click(task("Portada"));
  fireEvent.click(task("Catálogo"), { shiftKey: true });
  expect(task("Banners")).toBeChecked();
  expect(task("Catálogo")).toBeChecked();
  expect(task("Pauta")).not.toBeChecked();

  await user.click(screen.getByRole("button", { name: "Revisar cuenta" }));
  const dialog = within(screen.getByRole("dialog", { name: "Revisar cuenta de cobro" }));
  expect(dialog.getByText(/600[.,]000/)).toBeInTheDocument();
  const recipient = dialog.getByRole("combobox", { name: "Enviar a" });
  expect(recipient).toHaveTextContent(finance.name);
  expect(calls("POST")).toEqual([]);
  await user.click(recipient);
  await user.click(await screen.findByRole("option", { name: admin.name }));
  await user.type(dialog.getByRole("textbox", { name: "Concepto de la cuenta" }), "Diseño de junio");
  await user.click(dialog.getByRole("button", { name: "Enviar cuenta" }));

  expect(await screen.findByText("CC-0031 enviada a Valentina Administración.")).toBeInTheDocument();
  expect(calls("POST")).toEqual([[base, { concept: "Diseño de junio", taskIds: [21, 22, 23], recipientId: admin.id }]]);
  expect(task("Portada")).not.toBeChecked();
  await waitFor(() => expect(calls("GET")).toEqual([[base, null], [base, null]]));
});

it("uses the inbox filters for the API and keeps them on links, return and pagination", async () => {
  fetchMock.mockResolvedValue(respond({ ...inbox, data: [{ ...receipt, status: "paid" }], pageCount: 3, currentPage: 2 }));
  const user = userEvent.setup();
  const params = "ownerId=3&status=paid&page=2";
  const result = show(<CollectionAccounts userId={finance.id} role={UserRole.FINANCIERO} />, params);
  const table = await screen.findByRole("table", { name: "Cuentas recibidas" });
  expect(within(table).getByText("Pagada")).toBeInTheDocument();
  expect(screen.getByText(/890[.,]000/)).toBeInTheDocument();
  expect(screen.getByText("2 cuentas pagadas")).toBeInTheDocument();
  const collaborator = screen.getByRole("combobox", { name: "Colaborador" });
  expect(collaborator).toHaveTextContent(owner.name);
  expect(screen.getByRole("combobox", { name: "Estado de la cuenta" })).toHaveTextContent("Pagada");
  expect(calls("GET")).toEqual([[`${base}?${params}`, null]]);
  const href = `/collection-accounts/7?${params}`;
  expect(within(table).getByRole("link", { name: "CC-0007" })).toHaveAttribute("href", href);
  await user.click(screen.getByText(/Mis avisos/));
  expect(within(screen.getByRole("list", { name: "Avisos recibidos" })).getByRole("link", { name: "CC-0007" })).toHaveAttribute("href", href);
  await user.click(screen.getByRole("button", { name: "Página siguiente" }));
  expect(replace).toHaveBeenLastCalledWith("/collection-accounts?ownerId=3&status=paid&page=3");
  await user.click(collaborator);
  await user.click(await screen.findByRole("option", { name: "Todos los colaboradores" }));
  expect(replace).toHaveBeenLastCalledWith("/collection-accounts?status=paid");
  screen.getByRole("combobox", { name: "Estado de la cuenta" }).focus();
  await user.keyboard("{ArrowDown}");
  await user.click(await screen.findByRole("option", { name: "En revisión" }));
  expect(replace).toHaveBeenLastCalledWith("/collection-accounts?ownerId=3&status=review");
  result.unmount();

  fetchMock.mockResolvedValueOnce(respond({ ...receipt, status: "paid" }));
  show(<CollectionAccountDetail id={7} userId={finance.id} role={UserRole.FINANCIERO} />, params);
  expect(screen.getByRole("link", { name: "Volver a las cuentas recibidas" })).toHaveAttribute("href", `/collection-accounts?${params}`);
  expect(await screen.findByText("Diseño original")).toBeInTheDocument();
});

it("requires a cancellation reason, flags a task, and preserves the original receipt", async () => {
  const original = { ...receipt, total: 300_000.5, tasks: [{ ...tasks[0], amount: 100_000.5 }, tasks[1]] };
  let account = original;
  fetchMock.mockImplementation(async (url, options) => {
    if (url === `${base}/7` && options.method === "PATCH") {
      account = { ...original, status: cancelled.status, events: cancelled.events };
      return respond({ id: 7 });
    }
    return respond(account);
  });
  const user = userEvent.setup();
  show(<CollectionAccountDetail id={7} userId={admin.id} role={UserRole.ADMIN} />);
  await user.click(await screen.findByRole("button", { name: "Devolver y anular" }));
  const reasonInput = screen.getByRole("textbox", { name: /Motivo de la anulación/ });
  await user.type(reasonInput, "   ");
  await user.click(screen.getByRole("button", { name: "Confirmar anulación" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Escribe el motivo de la anulación.");
  expect(calls("PATCH")).toEqual([]);
  expect(screen.getByText("En revisión")).toBeInTheDocument();

  await user.clear(reasonInput);
  await user.type(reasonInput, reason);
  const taskFilter = screen.getByRole("combobox", { name: "Tarea a señalar (opcional)" });
  expect(taskFilter).toHaveAttribute("aria-expanded", "false");
  taskFilter.focus();
  await user.keyboard("{ArrowDown}");
  await user.click(await screen.findByRole("option", { name: "Portada" }));
  await user.click(screen.getByRole("button", { name: "Confirmar anulación" }));

  const cancellation = within(await screen.findByRole("region", { name: "Motivo de la anulación" }));
  expect(cancellation.getByText(reason)).toBeInTheDocument();
  expect(cancellation.getByText("Tarea señalada: Portada")).toBeInTheDocument();
  expect(cancellation.getByText(/Anulada por Valentina Administración/)).toBeInTheDocument();
  expect(cancellation.getByText(/Anulada por/).querySelector("time")).toHaveAttribute("datetime", cancelledAt);
  expect(screen.getByText("Diseño original")).toBeInTheDocument();
  expect(screen.getByText(/300\.000,5/)).toBeInTheDocument();
  expect(screen.getByText(/100\.000,5/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Registrar pago" })).not.toBeInTheDocument();
  expect(calls("PATCH")).toEqual([[`${base}/7`, { action: "cancel", reason, taskId: 21 }]]);
});

it("creates a distinct account using only the original tasks that are still eligible", async () => {
  fetchMock.mockImplementation(async (url, options) => {
    if (url === `${base}/7`) return respond(cancelled);
    if (options.method === "POST") return respond({ id: 31 }, 201);
    return respond({ ...inbox, data: [cancelled], availableTasks: [tasks[1], tasks[2]] });
  });
  const user = userEvent.setup();
  const detail = show(<CollectionAccountDetail id={7} userId={owner.id} role={UserRole.COLABORADOR} />);
  const href = (await screen.findByRole("link", { name: "Crear nueva cuenta" })).getAttribute("href");
  expect(href).toBe("/collection-accounts?from=7#tareas-pendientes");
  detail.unmount();
  show(<CollectionAccounts userId={owner.id} role={UserRole.COLABORADOR} />, "from=7");
  expect(await screen.findByRole("checkbox", { name: "Seleccionar Banners" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Seleccionar Catálogo" })).not.toBeChecked();
  expect(screen.queryByRole("checkbox", { name: "Seleccionar Portada" })).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Revisar cuenta" }));
  const dialog = within(screen.getByRole("dialog", { name: "Revisar cuenta de cobro" }));
  expect(dialog.getByRole("textbox", { name: "Concepto de la cuenta" })).toHaveValue("");
  await user.type(dialog.getByRole("textbox", { name: "Concepto de la cuenta" }), "Nuevo diseño");
  await user.click(dialog.getByRole("button", { name: "Enviar cuenta" }));
  expect(await screen.findByText("CC-0031 enviada a Camila Finanzas.")).toBeInTheDocument();
  expect(calls("POST")).toEqual([[base, { concept: "Nuevo diseño", taskIds: [22], recipientId: 5 }]]);
  expect(calls("PATCH")).toEqual([]);
  expect(screen.getByText("Anulada")).toBeInTheDocument();
});

it("shows the director a read-only receipt and lets finance approve then record payment", async () => {
  let account = receipt;
  fetchMock.mockImplementation(async (_url, options) => {
    if (options.method === "PATCH") {
      const status = JSON.parse(options.body).action === "approve" ? "approved" : "paid";
      account = { ...account, status };
      return respond({ id: 7 });
    }
    return respond(account);
  });
  const director = show(<CollectionAccountDetail id={7} userId={9} role={UserRole.DIRECTIVO} />);
  expect(await screen.findByText("Diseño original")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Aprobar cuenta" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Devolver y anular" })).not.toBeInTheDocument();
  expect(calls("PATCH")).toEqual([]);
  director.unmount();

  const user = userEvent.setup();
  show(<CollectionAccountDetail id={7} userId={finance.id} role={UserRole.FINANCIERO} />);
  await user.click(await screen.findByRole("button", { name: "Aprobar cuenta" }));
  expect(await screen.findByText("Aprobada")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Registrar pago" }));
  await waitFor(() => expect(screen.getByText("Pagada")).toBeInTheDocument());
  expect(calls("PATCH")).toEqual([[`${base}/7`, { action: "approve" }], [`${base}/7`, { action: "pay" }]]);
});

it("does not show the first finance user's cached notices while the next finance user's inbox loads", async () => {
  const user = userEvent.setup();
  const { rerenderPage } = show(<CollectionAccounts userId={finance.id} role={UserRole.FINANCIERO} />);
  await user.click(await screen.findByText(/Mis avisos/));
  expect(screen.getByText("Enviada por Laura")).toBeInTheDocument();

  fetchMock.mockResolvedValue(respond({ ...inbox, data: [], total: 0, paidTotal: 0, paidCount: 0, notices: [] }));
  rerenderPage(<CollectionAccounts userId={10} role={UserRole.FINANCIERO} />);
  expect(screen.queryByText("Enviada por Laura")).not.toBeInTheDocument();
  expect(screen.queryByText(/890[.,]000/)).not.toBeInTheDocument();
  expect(await screen.findByText("No tienes avisos.")).toBeInTheDocument();
  expect(calls("GET")).toEqual([[base, null], [base, null]]);
});

it("does not show a cached external receipt after switching to a different collaborator", async () => {
  const { rerenderPage } = show(<CollectionAccountDetail id={7} userId={owner.id} role={UserRole.COLABORADOR} />);
  expect(await screen.findByText("Diseño original")).toBeInTheDocument();

  fetchMock.mockResolvedValue(respond({ error: "La cuenta de cobro no existe" }, 404));
  rerenderPage(<CollectionAccountDetail id={7} userId={10} role={UserRole.COLABORADOR} />);
  expect(screen.queryByText("Diseño original")).not.toBeInTheDocument();
  expect(screen.queryByText(/300[.,]000/)).not.toBeInTheDocument();
  expect(await screen.findByRole("alert")).toHaveTextContent("La cuenta de cobro no existe");
  expect(calls("GET")).toEqual([[`${base}/7`, null], [`${base}/7`, null]]);
});

it("discards the other collaborator's open draft and selection when switching to an already loaded inbox", async () => {
  const user = userEvent.setup();
  const collaborator = (userId: number) => <CollectionAccounts userId={userId} role={UserRole.COLABORADOR} />;
  const { rerenderPage } = show(collaborator(owner.id));
  const checkbox = () => screen.getByRole("checkbox", { name: "Seleccionar Portada" });
  await screen.findByRole("checkbox", { name: "Seleccionar Portada" });

  rerenderPage(collaborator(10));
  await user.click(await screen.findByRole("checkbox", { name: "Seleccionar Portada" }));
  await user.click(screen.getByRole("button", { name: "Revisar cuenta" }));
  const draft = screen.getByRole("textbox", { name: "Concepto de la cuenta" });
  await user.type(draft, "Borrador de otra persona");

  rerenderPage(collaborator(owner.id));
  expect(screen.queryByRole("dialog", { name: "Revisar cuenta de cobro" })).not.toBeInTheDocument();
  expect(checkbox()).not.toBeChecked();
  expect(screen.getByRole("button", { name: "Revisar cuenta" })).toBeDisabled();
  expect(calls("POST")).toEqual([]);
});

it("explains the concept limit and accepts exactly 200 characters with all 101 tasks selected", async () => {
  const manyTasks = Array.from({ length: 101 }, (_, index) => ({ ...tasks[0], id: index + 1, title: `Tarea ${index + 1}` }));
  fetchMock.mockResolvedValueOnce(respond({ ...inbox, availableTasks: manyTasks }));
  const user = userEvent.setup();
  show(<CollectionAccounts userId={owner.id} role={UserRole.COLABORADOR} />);
  await user.click(await screen.findByRole("checkbox", { name: "Seleccionar todas las tareas" }));
  await user.click(screen.getByRole("button", { name: "Revisar cuenta" }));
  const dialog = within(screen.getByRole("dialog", { name: "Revisar cuenta de cobro" }));
  const field = dialog.getByRole("textbox", { name: "Concepto de la cuenta" });
  const send = dialog.getByRole("button", { name: "Enviar cuenta" });
  const concept = "a".repeat(200);

  fireEvent.change(field, { target: { value: `${concept}b` } });
  expect(field).toHaveAccessibleDescription("El concepto no puede superar los 200 caracteres.");
  expect(send).toBeDisabled();
  await user.click(send);
  expect(calls("POST")).toEqual([]);

  fireEvent.change(field, { target: { value: ` ${concept} ` } });
  expect(send).toBeEnabled();
  await user.click(send);
  expect(await screen.findByText("CC-0031 enviada a Camila Finanzas.")).toBeInTheDocument();
  expect(calls("POST")).toEqual([[base, { concept, taskIds: manyTasks.map(({ id }) => id), recipientId: finance.id }]]);
});

it("explains the reason limit and accepts exactly 2000 characters without requiring a flagged task", async () => {
  let account = receipt;
  fetchMock.mockImplementation(async (_url, options) => {
    if (options.method === "PATCH") {
      const { reason } = JSON.parse(options.body);
      account = { ...cancelled, events: [...receipt.events, { ...cancelled.events[1], reason, taskId: null }] };
      return respond({ id: 7 });
    }
    return respond(account);
  });
  const user = userEvent.setup();
  show(<CollectionAccountDetail id={7} userId={admin.id} role={UserRole.ADMIN} />);
  await user.click(await screen.findByRole("button", { name: "Devolver y anular" }));
  const field = screen.getByRole("textbox", { name: /Motivo de la anulación/ });
  const confirm = screen.getByRole("button", { name: "Confirmar anulación" });
  const reason = "a".repeat(2000);

  fireEvent.change(field, { target: { value: `${reason}b` } });
  expect(field).toHaveAccessibleDescription("El motivo no puede superar los 2000 caracteres.");
  expect(confirm).toBeDisabled();
  await user.click(confirm);
  expect(calls("PATCH")).toEqual([]);
  expect(screen.getByText("En revisión")).toBeInTheDocument();

  fireEvent.change(field, { target: { value: ` ${reason} ` } });
  expect(confirm).toBeEnabled();
  await user.click(confirm);
  expect(await screen.findByText(reason)).toBeInTheDocument();
  expect(calls("PATCH")).toEqual([[`${base}/7`, { action: "cancel", reason }]]);
});
