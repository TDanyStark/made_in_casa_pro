/** @jest-environment node */
jest.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "token" }) }) }));
jest.mock("@/lib/session", () => ({ decrypt: jest.fn() }));
jest.mock("@/lib/services/session-user", () => ({ getSessionUserState: jest.fn() }));
jest.mock("@/lib/queries/userEmailConnections", () => ({ isGmailConnectionRequired: () => false }));
jest.mock("@/lib/db", () => ({ db: { execute: jest.fn() } }));
jest.mock("@/lib/queries/collectionAccounts", () => ({
  ...jest.requireActual("@/lib/queries/collectionAccounts"),
  listCollectionAccounts: jest.fn(),
  getCollectionAccount: jest.fn(),
  createCollectionAccount: jest.fn(),
  transitionCollectionAccount: jest.fn(),
}));

import { NextRequest, type NextResponse } from "next/server";
import { GET as listRoute, POST } from "@/api/collection-accounts/route";
import { GET as detailRoute, PATCH } from "@/api/collection-accounts/[id]/route";
import type { AccountDetail, AccountInbox } from "@/lib/collection-accounts";
import { db } from "@/lib/db";
import { UserRole } from "@/lib/definitions";
import {
  CollectionAccountError, createCollectionAccount, getCollectionAccount,
  listCollectionAccounts, transitionCollectionAccount,
} from "@/lib/queries/collectionAccounts";
import { getSessionUserState } from "@/lib/services/session-user";
import { decrypt } from "@/lib/session";

const list = jest.mocked(listCollectionAccounts);
const detail = jest.mocked(getCollectionAccount);
const create = jest.mocked(createCollectionAccount);
const transition = jest.mocked(transitionCollectionAccount);
const lookup = jest.mocked(db.execute);
const state = jest.mocked(getSessionUserState);
const session = jest.mocked(decrypt);
const actor = { id: 21, role: UserRole.COLABORADOR };
const recipient = { id: 6, name: "Finanzas" };
const sentAt = "2026-05-14T12:00:00.000Z";
const task = { id: 3, title: "Guía", project: "Origen", amount: 150_000 };
const account = {
  id: 35, concept: "Trabajo de mayo", owner: { id: actor.id, name: "Ana" }, recipient,
  status: "review" as const, sentAt, total: 150_000, taskCount: 1,
};
const inbox: AccountInbox = {
  data: [account], total: 20, pageCount: 2, currentPage: 2, paidTotal: 250_000, paidCount: 2,
  availableTasks: [], recipients: [], collaborators: [], notices: [],
};
const submission = { concept: "Trabajo de mayo", taskIds: [3], recipientId: 6 };
const forbidden = { error: "Acceso prohibido: No tienes permisos para esta operación" };
const notFound = { error: "La cuenta de cobro no existe" };
const url = "http://localhost/api/collection-accounts";
const read = (query = "", method = "GET") => listRoute(new NextRequest(url + query, { method }));
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const readDetail = (id = "35") => detailRoute(new NextRequest(`${url}/${id}`), params(id));
const jsonRequest = (path: string, method: string, body: unknown) => new NextRequest(path, {
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const send = (body: unknown = submission) => POST(jsonRequest(url, "POST", body));
const move = (body: unknown, id = "35") => PATCH(jsonRequest(`${url}/${id}`, "PATCH", body), params(id));

async function expectJson(response: NextResponse, status: number, body: unknown) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual(body);
}

function currentRole(role: UserRole, is_active = true) {
  state.mockResolvedValue({ rol_id: role, is_active });
}

beforeEach(() => {
  jest.resetAllMocks();
  session.mockResolvedValue({ id: actor.id, rol_id: UserRole.ADMIN, email: "test@example.invalid" });
  currentRole(UserRole.COLABORADOR);
  lookup.mockResolvedValue({ rows: [{ id: actor.id }] });
});

it("S1/S3: returns the external owner's paginated history, available tasks and recipients without accepting an owner override", async () => {
  const own = { ...inbox, availableTasks: [{ ...task, id: 5 }], recipients: [recipient] };
  list.mockResolvedValue(own);

  await expectJson(await read("?ownerId=99&page=2"), 403, { error: "El filtro de colaborador es de uso interno" });
  expect(list).not.toHaveBeenCalled();
  const response = await read("?page=2");

  await expectJson(response, 200, own);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(list).toHaveBeenCalledWith(actor, { page: 2 });
  expect(lookup).toHaveBeenCalledWith(expect.objectContaining({ args: [actor.id, UserRole.COLABORADOR] }));
});

it.each([UserRole.ADMIN, UserRole.DIRECTIVO, UserRole.FINANCIERO])("S6: leadership role %s can use both filters; paid totals still come from the owner's full history", async (role) => {
  currentRole(role);
  list.mockResolvedValue(inbox);
  await expectJson(await read("?ownerId=21&status=review&page=2"), 200, inbox);
  expect(list).toHaveBeenCalledWith({ id: actor.id, role }, { ownerId: 21, status: "review", page: 2 });
});

it("S4: only the selected recipient's own query result supplies the in-app notice", async () => {
  const notice = { accountId: account.id, sender: account.owner.name, sentAt };
  const recipientInbox = { ...inbox, currentPage: 1, notices: [notice] };
  currentRole(UserRole.FINANCIERO);
  session.mockResolvedValueOnce({ id: recipient.id, rol_id: UserRole.FINANCIERO, email: "test@example.invalid" })
    .mockResolvedValueOnce({ id: recipient.id, rol_id: UserRole.FINANCIERO, email: "test@example.invalid" });
  list.mockResolvedValueOnce(recipientInbox).mockResolvedValueOnce({ ...inbox, currentPage: 1 });
  await expectJson(await read(), 200, recipientInbox);
  expect(list).toHaveBeenLastCalledWith({ id: recipient.id, role: UserRole.FINANCIERO }, { page: 1 });
  currentRole(UserRole.ADMIN);
  await expectJson(await read(), 200, { ...inbox, currentPage: 1 });
  expect(list).toHaveBeenLastCalledWith({ id: actor.id, role: UserRole.ADMIN }, { page: 1 });
});

it("S3/S4: submits only the chosen recipient, unique task IDs and trimmed concept", async () => {
  create.mockResolvedValue({ id: 35 });
  await expectJson(await send({ ...submission, concept: ` ${submission.concept} ` }), 201, { id: 35 });
  expect(create).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledWith(actor, submission);
});

it.each([["ineligible recipient", 400, "Selecciona a quién enviarle la cuenta."], ["unavailable task", 409, "Selecciona tareas disponibles antes de enviar."]] as const)("preserves the authoritative %s error", async (_case, status, error) => {
  create.mockRejectedValue(new CollectionAccountError(error, status));
  await expectJson(await send(), status, { error });
  expect(create).toHaveBeenCalledWith(actor, submission);
});

it.each(["?page=0", "?page=1.5", "?page=1e2", "?page=", "?ownerId=2147483648", "?ownerId=1&ownerId=2", "?status=sent", "?userId=21"])("rejects invalid query %s without reading accounts", async (query) => {
  await expectJson(await read(query), 400, { error: "Parámetros de consulta inválidos" });
  expect(list).not.toHaveBeenCalled();
});

it.each([
  ["blank concept", { ...submission, concept: " " }],
  ["overlong concept", { ...submission, concept: "a".repeat(201) }],
  ["empty tasks", { ...submission, taskIds: [] }],
  ["duplicate tasks", { ...submission, taskIds: [3, 3] }],
  ["invalid task ID", { ...submission, taskIds: [0] }],
  ["missing recipient", { concept: submission.concept, taskIds: [3] }],
  ["string recipient ID", { ...submission, recipientId: "6" }],
  ["client amount and owner", { ...submission, amount: 1, ownerId: 99 }],
])("S3/S4/S10: rejects %s without submitting", async (_case, body) => {
  await expectJson(await send(body), 400, { error: "Datos de la cuenta de cobro inválidos" });
  expect(create).not.toHaveBeenCalled();
});

it("allows selecting all available tasks across the full table", async () => {
  const taskIds = Array.from({ length: 101 }, (_, i) => i + 1);
  create.mockResolvedValue({ id: 36 });
  await expectJson(await send({ ...submission, taskIds }), 201, { id: 36 });
  expect(create).toHaveBeenCalledWith(actor, { ...submission, taskIds });
});

it("rejects malformed JSON as input, not as an internal error", async () => {
  const request = new NextRequest(url, { method: "POST", body: "{" });
  await expectJson(await POST(request), 400, { error: "Datos de la cuenta de cobro inválidos" });
  expect(create).not.toHaveBeenCalled();
});

it("S8/S10: returns the persisted cancelled detail, including reason, task and original amount", async () => {
  const record: AccountDetail = { ...account, status: "cancelled", tasks: [task], events: [
    { status: "cancelled", actor: recipient, at: sentAt, reason: "Entregable incompleto", taskId: task.id },
  ] };
  detail.mockResolvedValue(record);
  const response = await readDetail();
  await expectJson(response, 200, record);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(detail).toHaveBeenCalledWith(actor, account.id);
});

it("S1: does not disclose whether an unavailable account exists", async () => {
  detail.mockResolvedValue(null);
  await expectJson(await readDetail(), 404, notFound);
  expect(detail).toHaveBeenCalledWith(actor, account.id);
});

it.each(["-1", "35abc", "0x23", "2147483648"])("rejects malformed detail ID %s for reads and writes before data access", async (id) => {
  await expectJson(await readDetail(id), 400, { error: "ID de cuenta de cobro inválido" });
  currentRole(UserRole.ADMIN);
  await expectJson(await move({ action: "approve" }, id), 400, { error: "ID de cuenta de cobro inválido" });
  expect(detail).not.toHaveBeenCalled();
  expect(transition).not.toHaveBeenCalled();
});

it.each([[UserRole.ADMIN, "approve"], [UserRole.FINANCIERO, "pay"]] as const)("S1/S2: review role %s can run %s", async (role, action) => {
  currentRole(role);
  transition.mockResolvedValue({ id: account.id });
  await expectJson(await move({ action }), 200, { id: account.id });
  expect(transition).toHaveBeenCalledWith({ id: actor.id, role }, account.id, { action });
});

it.each([undefined, 3])("S8: cancellation saves a trimmed mandatory reason and an optional flagged task (%s)", async (taskId) => {
  currentRole(UserRole.FINANCIERO);
  transition.mockResolvedValue({ id: account.id });
  const flags = taskId === undefined ? {} : { taskId };
  await expectJson(await move({ action: "cancel", reason: " Incompleta ", ...flags }), 200, { id: account.id });
  expect(transition).toHaveBeenCalledWith({ id: actor.id, role: UserRole.FINANCIERO }, account.id, { action: "cancel", reason: "Incompleta", ...flags });
});

it.each([
  ["no reason", { action: "cancel" }], ["blank reason", { action: "cancel", reason: "   " }],
  ["long reason", { action: "cancel", reason: "a".repeat(2001) }],
  ["invalid flagged task", { action: "cancel", reason: "Incompleta", taskId: -3 }],
  ["reason on pay", { action: "pay", reason: "Incompleta" }],
  ["flag on approve", { action: "approve", taskId: 3 }], ["same-ID edit", { action: "edit", concept: "Otro" }],
])("S8: rejects %s without writing", async (_case, body) => {
  currentRole(UserRole.ADMIN);
  await expectJson(await move(body), 400, { error: "Acción de la cuenta de cobro inválida" });
  expect(transition).not.toHaveBeenCalled();
});

it.each([[404, notFound.error], [409, "Esta acción no está disponible para la cuenta."]] as const)("keeps transition failures as HTTP %s", async (status, error) => {
  currentRole(UserRole.ADMIN);
  transition.mockRejectedValue(new CollectionAccountError(error, status));
  await expectJson(await move({ action: "pay" }), status, { error });
});

it("rejects a collaborator not confirmed active and external on read or submission", async () => {
  lookup.mockResolvedValue({ rows: [] });
  for (const response of [await read(), await readDetail(), await send()]) {
    await expectJson(response, 403, forbidden);
  }
  expect(list).not.toHaveBeenCalled();
  expect(detail).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});

it("denies commercial access despite an admin role in the signed session", async () => {
  currentRole(UserRole.COMERCIAL);
  for (const response of [await read(), await readDetail(), await send(), await move({ action: "approve" })]) {
    await expectJson(response, 403, forbidden);
  }
  expect(list).not.toHaveBeenCalled();
  expect(detail).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  expect(transition).not.toHaveBeenCalled();
});

it.each([UserRole.DIRECTIVO, UserRole.COLABORADOR])("denies PATCH for role %s", async (role) => {
  currentRole(role);
  await expectJson(await move({ action: "approve" }), 403, forbidden);
  expect(transition).not.toHaveBeenCalled();
});

it.each([UserRole.ADMIN, UserRole.FINANCIERO, UserRole.DIRECTIVO])("does not let leadership role %s submit as a collaborator", async (role) => {
  currentRole(role);
  await expectJson(await send(), 403, forbidden);
  expect(create).not.toHaveBeenCalled();
});

it.each(["missing session", "inactive user"])("rejects %s before calling the queries", async (cause) => {
  if (cause === "missing session") session.mockResolvedValue(null);
  else currentRole(UserRole.ADMIN, false);
  for (const response of [await read(), await readDetail(), await send(), await move({ action: "approve" })]) {
    await expectJson(response, 401, { error: "No autorizado" });
  }
  expect(list).not.toHaveBeenCalled();
  expect(detail).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  expect(transition).not.toHaveBeenCalled();
});

it("hides unexpected error details", async () => {
  list.mockRejectedValue(new Error("private query detail"));
  await expectJson(await read(), 500, { error: "No se pudo procesar la cuenta de cobro" });
});

it("rejects unsupported methods before authentication or data access", async () => {
  const response = await read("", "DELETE");
  await expectJson(response, 405, { error: "Método DELETE no permitido" });
  expect(response.headers.get("Allow")).toBe("GET");
  expect(session).not.toHaveBeenCalled();
  expect(list).not.toHaveBeenCalled();
});
