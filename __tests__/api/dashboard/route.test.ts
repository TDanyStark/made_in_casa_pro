/**
 * @jest-environment node
 */

jest.mock("@/lib/services/api-auth", () => ({
  validateHttpMethod: jest.fn(),
  validateApiRole: jest.fn(),
}));
jest.mock("@/lib/queries/dashboard", () => ({ resolveDashboardMetric: jest.fn() }));
jest.mock("@/lib/queries/users", () => ({ isInternalCollaborator: jest.fn() }));
jest.mock("@/lib/session", () => ({ decrypt: jest.fn() }));
jest.mock("next/headers", () => ({ cookies: jest.fn() }));

import { NextRequest, NextResponse } from "next/server";
import { GET } from "@/api/dashboard/[metric]/route";
import { validateApiRole, validateHttpMethod } from "@/lib/services/api-auth";
import { resolveDashboardMetric } from "@/lib/queries/dashboard";
import { isInternalCollaborator } from "@/lib/queries/users";
import { decrypt } from "@/lib/session";
import { cookies } from "next/headers";
import { UserRole } from "@/lib/definitions";
import { AUTHENTICATED_ROLES } from "@/lib/role-groups";

const call = async (metric: string) =>
  (await GET(new NextRequest(`http://localhost/api/dashboard/${metric}`), { params: Promise.resolve({ metric }) }))!;

describe("GET /api/dashboard/[metric]", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    (validateHttpMethod as jest.Mock).mockReturnValue({ isValidMethod: true });
    (validateApiRole as jest.Mock).mockResolvedValue({ isAuthorized: true, userRole: UserRole.COLABORADOR });
    (cookies as jest.Mock).mockResolvedValue({ get: jest.fn().mockReturnValue({ value: "cookie" }) });
    (decrypt as jest.Mock).mockResolvedValue({ id: 9 });
    (isInternalCollaborator as jest.Mock).mockResolvedValue(false);
    (resolveDashboardMetric as jest.Mock).mockResolvedValue({ value: 4 });
  });

  it("returns the metric data resolved for the session user and their database role", async () => {
    const response = await call("my-active-tasks");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ value: 4 });
    expect(resolveDashboardMetric).toHaveBeenCalledWith("my-active-tasks", { userId: 9, role: UserRole.COLABORADOR });
  });

  it("authorizes with the roles of the requested metric", async () => {
    await call("users-by-role");
    expect((validateApiRole as jest.Mock).mock.calls[0][1]).toEqual([UserRole.ADMIN]);
  });

  it("returns the role rejection and resolves nothing", async () => {
    const forbidden = NextResponse.json({ error: "No autorizado" }, { status: 403 });
    (validateApiRole as jest.Mock).mockResolvedValue({ isAuthorized: false, response: forbidden });

    const response = await call("users-by-role");

    expect(response.status).toBe(403);
    expect(resolveDashboardMetric).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown metric, only to authenticated users", async () => {
    const response = await call("nope");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Métrica no encontrada" });
    expect((validateApiRole as jest.Mock).mock.calls[0][1]).toEqual(AUTHENTICATED_ROLES);
    expect(resolveDashboardMetric).not.toHaveBeenCalled();
  });

  it("returns 401 without a session", async () => {
    (decrypt as jest.Mock).mockResolvedValue(null);

    const response = await call("my-active-tasks");

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "No autenticado" });
    expect(resolveDashboardMetric).not.toHaveBeenCalled();
  });

  it("returns 403 to an internal collaborator on an external-only metric", async () => {
    (isInternalCollaborator as jest.Mock).mockResolvedValue(true);

    const response = await call("my-pending-quotes");

    expect(response.status).toBe(403);
    expect(resolveDashboardMetric).not.toHaveBeenCalled();
  });

  it("does not check internal status for metrics open to every collaborator", async () => {
    await call("my-active-tasks");
    expect(isInternalCollaborator).not.toHaveBeenCalled();
  });

  it("returns 500 when the query fails", async () => {
    (resolveDashboardMetric as jest.Mock).mockRejectedValue(new Error("db down"));

    const response = await call("my-active-tasks");

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Error al obtener la métrica" });
  });
});
