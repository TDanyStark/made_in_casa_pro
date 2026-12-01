/** @jest-environment node */
import { NextRequest, NextResponse } from "next/server";
import { GET } from "@/api/projects/cc-options/route";
import { db } from "@/lib/db";
import { UserRole } from "@/lib/definitions";
import { validateApiRole } from "@/lib/services/api-auth";

jest.mock("@/lib/db", () => ({ db: { execute: jest.fn() } }));
jest.mock("@/lib/services/api-auth", () => ({
  validateApiRole: jest.fn(),
  validateHttpMethod: () => ({ isValidMethod: true }),
}));
const request = new NextRequest("http://localhost/api/projects/cc-options");
beforeEach(() => jest.clearAllMocks());

it("lists names and IDs for the three project creator roles", async () => {
  jest.mocked(validateApiRole).mockResolvedValue({isAuthorized:true, userRole:UserRole.COMERCIAL} as never);
  jest.mocked(db.execute).mockResolvedValue({rows:[{id:8,name:"Sara",email:"eva.o'neil@example.com"}, {id:9,name:"Invalid",email:"not an address"}]} as never);
  const response = await GET(request);
  expect(response?.status).toBe(200);
  expect(await response?.json()).toEqual({data:[{id:8,name:"Sara"}]});
  const roles = [UserRole.COMERCIAL, UserRole.DIRECTIVO, UserRole.ADMIN];
  expect(validateApiRole).toHaveBeenCalledWith(request, roles);
  expect(db.execute).toHaveBeenCalledWith({ sql:expect.stringContaining("u.is_active = 1"), args:[roles] });
});

it("does not query the directory when access is denied", async () => {
  jest.mocked(validateApiRole).mockResolvedValue({isAuthorized:false, response:NextResponse.json({error:"No autorizado"},{status:403})} as never);
  expect((await GET(request))?.status).toBe(403);
  expect(db.execute).not.toHaveBeenCalled();
});
