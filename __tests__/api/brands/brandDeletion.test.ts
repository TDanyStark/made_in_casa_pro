/** @jest-environment node */
// Spec: odd/tasks/delete-brands-projects.md — S1, S4
jest.mock("@/lib/queries/brands", () => ({ getBrandById: jest.fn(), updateBrand: jest.fn() }));
jest.mock("@/lib/queries/brandDeletion", () => ({
  deleteBrand: jest.fn(),
  getBrandDeletionCheck: jest.fn(),
}));
jest.mock("@/lib/queries/userEmailConnections", () => ({
  getUserConnectedEmailStatus: jest.fn(),
  isGmailConnectionRequired: jest.fn(() => false),
}));
jest.mock("next/headers", () => ({
  cookies: jest.fn(async () => ({ get: () => ({ value: "test-session" }) })),
}));
jest.mock("@/lib/session", () => ({ decrypt: jest.fn() }));

import { revalidatePath } from "next/cache";
import { NextRequest } from "next/server";
import { DELETE } from "@/api/brands/[id]/route";
import { GET } from "@/api/brands/[id]/deletion-check/route";
import { UserRole } from "@/lib/definitions";
import { DomainError } from "@/lib/errors";
import { deleteBrand, getBrandDeletionCheck } from "@/lib/queries/brandDeletion";
import { decrypt } from "@/lib/session";

const preview = {
  projects: [{ id: 11, title: "Proyecto archivado" }],
  replacements: [{ id: 6, name: "Otra marca" }],
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(deleteBrand).mockResolvedValue(7);
  jest.mocked(getBrandDeletionCheck).mockResolvedValue(preview);
  jest.mocked(decrypt).mockResolvedValue(null);
});

function signIn(rol_id: UserRole) {
  jest.mocked(decrypt).mockResolvedValue({ id: 1, email: "actor@example.test", rol_id });
}

describe.each([
  { handler: DELETE, method: "DELETE", suffix: "", query: deleteBrand, body: { success: true } },
  { handler: GET, method: "GET", suffix: "/deletion-check", query: getBrandDeletionCheck, body: preview },
])("$method /api/brands/[id]$suffix", ({ handler, method, suffix, query, body }) => {
  function request(id = "5", httpMethod = method) {
    const req = new NextRequest(`http://localhost/api/brands/${encodeURIComponent(id)}${suffix}`, {
      method: httpMethod,
    });
    return handler(req, { params: Promise.resolve({ id }) });
  }

  function expectNoChanges() {
    expect(deleteBrand).not.toHaveBeenCalled();
    expect(getBrandDeletionCheck).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  }

  it.each([UserRole.ADMIN, UserRole.DIRECTIVO])("S1: allows role %d", async (role) => {
    signIn(role);
    const res = await request();
    expect(res?.status).toBe(200);
    expect(await res?.json()).toEqual(body);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(5);
    if (method === "GET") {
      expect(deleteBrand).not.toHaveBeenCalled();
      expect(revalidatePath).not.toHaveBeenCalled();
    } else {
      expect(getBrandDeletionCheck).not.toHaveBeenCalled();
      expect(revalidatePath).toHaveBeenCalledWith("/brands");
      expect(revalidatePath).toHaveBeenCalledWith("/brands/5");
      expect(revalidatePath).toHaveBeenCalledWith("/clients/7");
    }
  });

  it.each([UserRole.FINANCIERO, UserRole.COMERCIAL, UserRole.COLABORADOR])(
    "S1: forbids role %d without querying or mutating brands",
    async (role) => {
      signIn(role);
      const res = await request();
      expect(res?.status).toBe(403);
      expect(await res?.json()).toEqual({
        error: "Acceso prohibido: No tienes permisos para esta operación",
      });
      expectNoChanges();
    },
  );

  it("rejects unauthenticated requests", async () => {
    const res = await request();
    expect(res?.status).toBe(401);
    expect(await res?.json()).toEqual({ error: "No autorizado" });
    expectNoChanges();
  });

  it("rejects other methods", async () => {
    const res = await request("5", "POST");
    expect(res?.status).toBe(405);
    expect(res?.headers.get("Allow")).toBe(method);
    expect(await res?.json()).toEqual({ error: "Método POST no permitido" });
    expectNoChanges();
  });

  it.each(["5x", "5.0", "1e2", "+5", "05", "0", "-5", " 5 ", "2147483648"])(
    "rejects invalid ID %j without querying or mutating brands",
    async (id) => {
      signIn(UserRole.ADMIN);
      const res = await request(id);
      expect(res?.status).toBe(400);
      expect(await res?.json()).toEqual({ error: "ID de marca inválido" });
      expectNoChanges();
    },
  );

  it("returns 404 when the brand does not exist", async () => {
    signIn(UserRole.ADMIN);
    jest.mocked(query).mockRejectedValueOnce(new DomainError("BRAND_NOT_FOUND", "La marca no existe"));
    const res = await request();
    expect(res?.status).toBe(404);
    expect(await res?.json()).toEqual({ error: "La marca no existe", code: "BRAND_NOT_FOUND" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

it("S4: returns 409 with reassignment guidance when a principal project blocks deletion", async () => {
  signIn(UserRole.ADMIN);
  const message = "Debes asignar otra marca a los proyectos antes de eliminar esta marca";
  jest.mocked(deleteBrand).mockRejectedValueOnce(new DomainError("BRAND_HAS_PROJECTS", message));
  const req = new NextRequest("http://localhost/api/brands/5", { method: "DELETE" });
  const res = await DELETE(req, { params: Promise.resolve({ id: "5" }) });
  expect(res?.status).toBe(409);
  expect(await res?.json()).toEqual({ error: message, code: "BRAND_HAS_PROJECTS" });
  expect(deleteBrand).toHaveBeenCalledWith(5);
  expect(revalidatePath).not.toHaveBeenCalled();
});
