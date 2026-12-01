/** @jest-environment node */
jest.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "token" }) }) }));
jest.mock("@/lib/session", () => ({ decrypt: jest.fn() }));
jest.mock("@/lib/queries/userEmailConnections", () => ({
  isGmailConnectionRequired: () => false,
}));
jest.mock("@/lib/queries/projects", () => ({
  userCanAccessProject: jest.fn(),
  getProjectById: jest.fn(),
}));
jest.mock("@/lib/queries/chatInbox", () => ({ markProjectChatRead: jest.fn() }));

import { NextRequest } from "next/server";
import { POST } from "@/api/projects/[id]/chat/read/route";
import { UserRole } from "@/lib/definitions";
import { markProjectChatRead } from "@/lib/queries/chatInbox";
import { getProjectById, userCanAccessProject } from "@/lib/queries/projects";
import { decrypt } from "@/lib/session";

const mark = jest.mocked(markProjectChatRead);
const canAccess = jest.mocked(userCanAccessProject);
const findProject = jest.mocked(getProjectById);
const session = jest.mocked(decrypt);

function post(body: string, id = "3") {
  return POST(new NextRequest(`http://localhost/api/projects/${id}/chat/read`, {
    method: "POST", body,
  }), { params: Promise.resolve({ id }) });
}

beforeEach(() => {
  jest.resetAllMocks();
  session.mockResolvedValue({ id: 21, rol_id: UserRole.COLABORADOR } as Awaited<ReturnType<typeof decrypt>>);
  canAccess.mockResolvedValue(true);
  findProject.mockResolvedValue({ id: 3 } as NonNullable<Awaited<ReturnType<typeof getProjectById>>>);
});

it("acknowledges only the submitted message IDs for the session viewer and path project", async () => {
  mark.mockResolvedValue(true);

  const response = await post('{"messageIds":[44,47],"userId":22,"projectId":4}');

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
  expect(canAccess).toHaveBeenCalledWith(3, 21, UserRole.COLABORADOR);
  expect(mark).toHaveBeenCalledTimes(1);
  expect(mark).toHaveBeenCalledWith(3, 21, [44, 47]);
});

it("does not mark messages for someone without canonical project access", async () => {
  canAccess.mockResolvedValue(false);

  const response = await post('{"messageIds":[44]}');

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ error: "No tienes acceso a este proyecto" });
  expect(canAccess).toHaveBeenCalledWith(3, 21, UserRole.COLABORADOR);
  expect(findProject).not.toHaveBeenCalled();
  expect(mark).not.toHaveBeenCalled();
});

it("does not acknowledge an anonymous request", async () => {
  session.mockResolvedValue(null);
  const response = await post('{"messageIds":[44]}');
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "No autorizado" });
  expect(canAccess).not.toHaveBeenCalled();
  expect(mark).not.toHaveBeenCalled();
});

it.each(["0", "invalid", "2147483648"])("rejects invalid project ID %j", async (id) => {
  const response = await post('{"messageIds":[44]}', id);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "Proyecto no válido" });
  expect(canAccess).not.toHaveBeenCalled();
  expect(mark).not.toHaveBeenCalled();
});

it.each([
  "{", "{}", '{"throughMessageId":44}', '{"messageIds":44}', '{"messageIds":[]}',
  '{"messageIds":["44"]}', '{"messageIds":[44,0]}', '{"messageIds":[1.5]}',
  '{"messageIds":[-1]}', '{"messageIds":[2147483648]}',
])("rejects malformed read acknowledgement %s without writing receipts", async (body) => {
  const response = await post(body);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "Mensaje no válido" });
  expect(mark).not.toHaveBeenCalled();
});

it("does not write receipts for a missing project", async () => {
  findProject.mockResolvedValue(null);
  const response = await post('{"messageIds":[44]}');
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Proyecto no encontrado" });
  expect(mark).not.toHaveBeenCalled();
});

it("rejects the entire batch when any message cannot be verified in the project", async () => {
  mark.mockResolvedValue(false);
  const response = await post('{"messageIds":[44,99]}');
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "El mensaje no pertenece a este proyecto" });
  expect(mark).toHaveBeenCalledTimes(1);
  expect(mark).toHaveBeenCalledWith(3, 21, [44, 99]);
});
