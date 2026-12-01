/** @jest-environment node */
jest.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "token" }) }) }));
jest.mock("@/lib/session", () => ({ decrypt: jest.fn() }));
jest.mock("@/lib/services/session-user", () => ({ getSessionUserState: jest.fn() }));
jest.mock("@/lib/queries/userEmailConnections", () => ({
  isGmailConnectionRequired: () => false,
}));
jest.mock("@/lib/queries/chatInbox", () => ({
  getChatInboxConversations: jest.fn(),
  getChatInboxCount: jest.fn(),
}));

import { NextRequest } from "next/server";
import { GET } from "@/api/chat-inbox/route";
import { UserRole } from "@/lib/definitions";
import { getChatInboxConversations, getChatInboxCount } from "@/lib/queries/chatInbox";
import { getSessionUserState } from "@/lib/services/session-user";
import { decrypt } from "@/lib/session";

const list = jest.mocked(getChatInboxConversations);
const count = jest.mocked(getChatInboxCount);
const session = jest.mocked(decrypt);
const user = jest.mocked(getSessionUserState);
const get = (query: string, method = "GET") =>
  GET(new NextRequest(`http://localhost/api/chat-inbox${query}`, { method }));

beforeEach(() => {
  jest.resetAllMocks();
  session.mockResolvedValue({ id: 21, rol_id: UserRole.ADMIN } as Awaited<ReturnType<typeof decrypt>>);
  user.mockResolvedValue({ is_active: true, rol_id: UserRole.COLABORADOR });
});

it.each(["unread", "all"])("returns the %s conversations using the authenticated viewer and their current role", async (view) => {
  const conversations = [{
    projectId: 3, projectTitle: "Campaña", authorName: "Ana", body: "Actualización",
    createdAt: "2026-01-02T03:04:05.000Z", unreadCount: 2,
  }];
  list.mockResolvedValue(conversations);

  const response = await get(`?view=${view}&userId=999&roleId=1`);

  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ conversations });
  expect(list).toHaveBeenCalledWith(21, UserRole.COLABORADOR, view);
  expect(count).not.toHaveBeenCalled();
});

it("returns only the personal message count", async () => {
  count.mockResolvedValue(3);

  const response = await get("?view=count");

  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ count: 3 });
  expect(count).toHaveBeenCalledWith(21, UserRole.COLABORADOR);
  expect(list).not.toHaveBeenCalled();
});

it.each(["", "?view=invalid"])("rejects unsupported view %j without reading any chat data", async (query) => {
  const response = await get(query);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "Vista de chat inválida" });
  expect(list).not.toHaveBeenCalled();
  expect(count).not.toHaveBeenCalled();
});

it("rejects an unauthenticated count request without querying the inbox", async () => {
  session.mockResolvedValue(null);
  const response = await get("?view=count");
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "No autorizado" });
  expect(list).not.toHaveBeenCalled();
  expect(count).not.toHaveBeenCalled();
});

it("does not reveal snippets to a viewer with a role outside the project policy", async () => {
  user.mockResolvedValue({ is_active: true, rol_id: UserRole.NO_AUTHENTICADO });
  const response = await get("?view=all");
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ error: "Acceso prohibido: No tienes permisos para esta operación" });
  expect(list).not.toHaveBeenCalled();
  expect(count).not.toHaveBeenCalled();
});

it("rejects incorrect methods before querying the inbox", async () => {
  const response = await get("?view=count", "POST");
  expect(response.status).toBe(405);
  expect(response.headers.get("Allow")).toBe("GET");
  expect(await response.json()).toEqual({ error: "Método POST no permitido" });
  expect(list).not.toHaveBeenCalled();
  expect(count).not.toHaveBeenCalled();
});
