import { NextRequest, NextResponse } from "next/server";
import { getBrandDeletionCheck } from "@/lib/queries/brandDeletion";
import { DELETION_ROLES } from "@/lib/role-groups";
import { validateApiRole, validateHttpMethod } from "@/lib/services/api-auth";
import { domainErrorResponse } from "@/lib/services/api-errors";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const method = validateHttpMethod(request, ["GET"]);
  if (!method.isValidMethod) return method.response;

  const auth = await validateApiRole(request, DELETION_ROLES);
  if (!auth.isAuthorized) return auth.response;

  const { id } = await params;
  const brandId = Number(id);
  if (!/^[1-9]\d*$/.test(id) || brandId > 2_147_483_647) {
    return NextResponse.json({ error: "ID de marca inválido" }, { status: 400 });
  }

  try {
    return NextResponse.json(await getBrandDeletionCheck(brandId));
  } catch (error) {
    const domain = domainErrorResponse(error);
    if (domain) return domain;
    console.error("Error checking brand deletion:", error);
    return NextResponse.json({ error: "Error al comprobar si se puede eliminar la marca" }, { status: 500 });
  }
}
