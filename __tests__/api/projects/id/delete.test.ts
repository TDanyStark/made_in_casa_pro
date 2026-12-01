/** @jest-environment node */

jest.mock("next/headers", () => ({ cookies: jest.fn() }));
jest.mock("@/lib/session", () => ({ decrypt: jest.fn() }));
jest.mock("@/lib/queries/userEmailConnections", () => ({
  isGmailConnectionRequired: jest.fn(() => false),
}));
jest.mock("@/lib/queries/projects", () => ({ deleteProject: jest.fn() }));

import { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { DELETE } from "@/api/projects/[id]/route";
import { UserRole } from "@/lib/definitions";
import { DomainError } from "@/lib/errors";
import { deleteProject } from "@/lib/queries/projects";
import { decrypt } from "@/lib/session";

const mockDelete = jest.mocked(deleteProject);

function request(id = "10", method = "DELETE") {
  return DELETE(new NextRequest("http://localhost/api/projects/10", { method }), {
    params: Promise.resolve({ id }),
  });
}

function sessionAs(role: UserRole) {
  jest.mocked(decrypt).mockResolvedValue({ id: 77, rol_id: role } as Awaited<ReturnType<typeof decrypt>>);
}

beforeEach(() => {
  mockDelete.mockReset();
  jest.mocked(cookies).mockResolvedValue({
    get: () => ({ value: "session-cookie" }),
  } as unknown as Awaited<ReturnType<typeof cookies>>);
  sessionAs(UserRole.ADMIN);
});

it.each([UserRole.ADMIN, UserRole.DIRECTIVO])("allows deletion by role %s (S1)", async (role) => {
  sessionAs(role);

  const response = await request();

  expect(response?.status).toBe(200);
  expect(await response?.json()).toEqual({ success: true });
  expect(mockDelete).toHaveBeenCalledTimes(1);
  expect(mockDelete).toHaveBeenCalledWith(10);
});

it.each([UserRole.FINANCIERO, UserRole.COMERCIAL, UserRole.COLABORADOR])(
  "denies deletion by role %s (S1)",
  async (role) => {
    sessionAs(role);

    const response = await request();

    expect(response?.status).toBe(403);
    expect(await response?.json()).toEqual({
      error: "Acceso prohibido: No tienes permisos para esta operación",
    });
    expect(mockDelete).not.toHaveBeenCalled();
  },
);

it.each(["", "0", "-1", "01", " 1 ", "1\n", "1xyz", "1.5", "1e2", "0x1", "2147483648", "9007199254740992"])(
  "rejects invalid project ID %j before calling the query (S2)",
  async (id) => {
    const response = await request(id);

    expect(response?.status).toBe(400);
    expect(await response?.json()).toEqual({ error: "ID de proyecto inválido" });
    expect(mockDelete).not.toHaveBeenCalled();
  },
);

it.each([
  ["PROJECT_NOT_FOUND", "Proyecto no encontrado", 404],
  ["PROJECT_DELETE_CONFLICT", "El proyecto debe estar archivado para eliminarlo", 409],
  ["PROJECT_DELETE_CONFLICT", "No se puede eliminar un proyecto con trabajo o dinero asociado", 409],
] as const)("returns %s (%s) as a domain response (S2)", async (code, error, status) => {
  mockDelete.mockRejectedValueOnce(new DomainError(code, error));

  const response = await request();

  expect(response?.status).toBe(status);
  expect(await response?.json()).toEqual({ error, code });
  expect(mockDelete).toHaveBeenCalledTimes(1);
  expect(mockDelete).toHaveBeenCalledWith(10);
});

it("preserves the 405 response for the wrong method", async () => {
  const response = await request("10", "GET");

  expect(response?.status).toBe(405);
  expect(response?.headers.get("Allow")).toBe("DELETE");
  expect(await response?.json()).toEqual({ error: "Método GET no permitido" });
  expect(mockDelete).not.toHaveBeenCalled();
});

it("preserves the generic response for an unexpected deletion error", async () => {
  mockDelete.mockRejectedValueOnce(new Error("database unavailable"));

  const response = await request();

  expect(response?.status).toBe(500);
  expect(await response?.json()).toEqual({ error: "Error al eliminar proyecto" });
  expect(mockDelete).toHaveBeenCalledTimes(1);
  expect(mockDelete).toHaveBeenCalledWith(10);
});
