/** @jest-environment node */
jest.mock("server-only", () => ({}));
jest.mock("next/navigation", () => ({ redirect: (to: string) => { throw Error(to) } }));
jest.mock("@/lib/services/api-session", () => ({ getCurrentSession: jest.fn() }));
jest.mock("@/lib/services/session-user", () => ({ getSessionUserState: jest.fn() }));
jest.mock("@/lib/queries/collectionAccounts", () => ({ isExternalAccountCollaborator: jest.fn() }));
import { getCurrentSession } from "@/lib/services/api-session";
import { getSessionUserState } from "@/lib/services/session-user";
import { isExternalAccountCollaborator } from "@/lib/queries/collectionAccounts";
import { collectionPageActor } from "@/lib/services/collection-page-guard";
import { UserRole } from "@/lib/definitions";
beforeEach(() => { jest.clearAllMocks(); (getCurrentSession as jest.Mock).mockResolvedValue({id: 8,rol_id:UserRole.ADMIN}); });
it.each([[UserRole.COMERCIAL, false],[UserRole.COLABORADOR,true]] as const)("rejects the current role %s, internal %s",async (role,internal) => {
  jest.mocked(getSessionUserState).mockResolvedValue({is_active:true,rol_id:role});
  jest.mocked(isExternalAccountCollaborator).mockResolvedValue(!internal);
  await expect(collectionPageActor()).rejects.toThrow("/dashboard");
});
it("uses the live role rather than a prior session role",async () => {
  jest.mocked(getSessionUserState).mockResolvedValue({is_active:true,rol_id:UserRole.FINANCIERO});
  expect(await collectionPageActor()).toEqual({id: 8, role: UserRole.FINANCIERO});
});
