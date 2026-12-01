/** @jest-environment node */
import { NextRequest } from "next/server";
import { PATCH } from "@/api/projects/[id]/brand/route";
import { changeProjectBrand } from "@/lib/queries/changeProjectBrand";
import { getSessionUserState } from "@/lib/services/session-user";
import { UserRole } from "@/lib/definitions";
import { DomainError } from "@/lib/errors";

jest.mock("next/headers", () => ({ cookies: async () => ({get: () => ({value: "session"})}) }));
jest.mock("@/lib/session", () => ({ decrypt: async () => ({id: 7, rol_id: 1}) }));
jest.mock("@/lib/services/session-user", () => ({getSessionUserState: jest.fn()}));
jest.mock("@/lib/queries/userEmailConnections", () => ({isGmailConnectionRequired: () => false}));
jest.mock("@/lib/queries/changeProjectBrand", () => ({changeProjectBrand: jest.fn()}));

function patch(body: unknown, id = "9") {
  return PATCH(new NextRequest("http://localhost/api/projects/9/brand", {
    method: "PATCH", body: JSON.stringify(body),
  }), {params: Promise.resolve({id})});
}

beforeEach(() => jest.clearAllMocks());
it.each([UserRole.ADMIN, UserRole.DIRECTIVO])("permite al rol %i cambiar la marca con el actor de la sesión", async role => {
  jest.mocked(getSessionUserState).mockResolvedValue({rol_id: role, is_active: true});
  const res = await patch({brand_id: 5, expected_brand_id: 3});
  expect(res?.status).toBe(200);
  expect(await res?.json()).toEqual({success:true});
  expect(changeProjectBrand).toHaveBeenCalledWith(9, 5, 7, 3);
});
it.each([UserRole.COMERCIAL, UserRole.COLABORADOR, UserRole.FINANCIERO])("deniega al rol actual %i aunque la cookie diga admin", async role => {
  jest.mocked(getSessionUserState).mockResolvedValue({rol_id: role, is_active: true});
  const res = await patch({brand_id: 5});
  expect(res?.status).toBe(403);
  expect(changeProjectBrand).not.toHaveBeenCalled();
});
it("no escribe con identificadores inválidos", async () => {
  jest.mocked(getSessionUserState).mockResolvedValue({rol_id: UserRole.ADMIN, is_active: true});
  expect((await patch({brand_id: 5}, "9x"))?.status).toBe(400);
  expect((await patch({brand_id: 0}))?.status).toBe(400);
  expect(changeProjectBrand).not.toHaveBeenCalled();
});
it("devuelve el conflicto si otro usuario ya cambió la marca", async () => {
  jest.mocked(getSessionUserState).mockResolvedValue({rol_id: UserRole.ADMIN, is_active: true});
  jest.mocked(changeProjectBrand).mockRejectedValueOnce(new DomainError("PROJECT_BRAND_CHANGED", "La marca principal ha cambiado"));
  const res = await patch({brand_id: 5, expected_brand_id: 3});
  expect(res?.status).toBe(409);
  expect(await res?.json()).toEqual({error:"La marca principal ha cambiado", code:"PROJECT_BRAND_CHANGED"});
});
