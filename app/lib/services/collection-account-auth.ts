import { NextRequest, NextResponse } from "next/server";
import type { AccountActor } from "@/lib/collection-accounts";
import { isExternalAccountCollaborator } from "@/lib/queries/collectionAccounts";
import { UserRole } from "@/lib/definitions";
import { validateApiRole } from "./api-auth";
import { getCurrentSession } from "./api-session";

export async function requireCollectionActor(
  request: NextRequest,
  allowedRoles: readonly UserRole[]
): Promise<{ actor: AccountActor } | { response: NextResponse }> {
  const auth = await validateApiRole(request, allowedRoles);
  if (!auth.isAuthorized) return { response: auth.response! };

  const session = await getCurrentSession();
  if (!session || !Number.isSafeInteger(session.id) || session.id < 1) {
    return { response: NextResponse.json({ error: "No autorizado" }, { status: 401 }) };
  }

  if (auth.userRole === UserRole.COLABORADOR) {
    // Require positive evidence of external classification, not merely "not internal".
    if (!(await isExternalAccountCollaborator(session.id))) {
      return {
        response: NextResponse.json(
          { error: "Acceso prohibido: No tienes permisos para esta operación" },
          { status: 403 }
        ),
      };
    }
  }

  return { actor: { id: session.id, role: auth.userRole } };
}
