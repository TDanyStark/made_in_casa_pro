import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cookies } from "next/headers";
import { decrypt } from "@/lib/session";
import { DELETION_ROLES } from "@/lib/role-groups";
import { validateApiRole, validateHttpMethod } from "@/lib/services/api-auth";
import { domainErrorResponse } from "@/lib/services/api-errors";
import { changeProjectBrand } from "@/lib/queries/changeProjectBrand";

const idSchema = z.number().int().positive().max(2147483647);
const bodySchema = z.object({ brand_id: idSchema, expected_brand_id: idSchema.optional() });

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const method = validateHttpMethod(request, ["PATCH"]);
  if (!method.isValidMethod) return method.response;
  const auth = await validateApiRole(request, DELETION_ROLES);
  if (!auth.isAuthorized) return auth.response;

  const { id } = await params;
  const project = idSchema.safeParse(/^\d+$/.test(id) ? Number(id) : null);
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!project.success || !body.success) {
    return NextResponse.json({ error: "Identificador de proyecto o de marca inválido" }, { status: 400 });
  }

  try {
    const session = await decrypt((await cookies()).get("session")?.value);
    if (!session?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    await changeProjectBrand(project.data, body.data.brand_id, session.id, body.data.expected_brand_id);
    return NextResponse.json({ success: true });
  } catch (error) {
    const domain = domainErrorResponse(error);
    if (domain) return domain;
    console.error("Error changing project brand:", error);
    return NextResponse.json({ error: "No se pudo cambiar la marca del proyecto" }, { status: 500 });
  }
}
