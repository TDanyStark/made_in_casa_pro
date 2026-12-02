import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { validateApiRole, validateHttpMethod } from "@/lib/services/api-auth";
import { AUTHENTICATED_ROLES } from "@/lib/role-groups";
import { findDashboardMetric } from "@/lib/dashboard-metrics";
import { resolveDashboardMetric } from "@/lib/queries/dashboard";
import { isInternalCollaborator } from "@/lib/queries/users";
import { decrypt } from "@/lib/session";

/**
 * GET /api/dashboard/[metric]
 * Data of one home dashboard box, so each box loads on its own. The metric's
 * roles authorize it and the session user scopes it.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ metric: string }> }) {
  const methodValidation = validateHttpMethod(request, ["GET"]);
  if (!methodValidation.isValidMethod) return methodValidation.response;

  const metric = findDashboardMetric((await params).metric);
  const roleValidation = await validateApiRole(request, metric?.roles ?? AUTHENTICATED_ROLES);
  if (!roleValidation.isAuthorized) return roleValidation.response;
  if (!metric) return NextResponse.json({ error: "Métrica no encontrada" }, { status: 404 });

  try {
    const cookie = (await cookies()).get("session")?.value;
    const session = cookie ? await decrypt(cookie) : null;
    if (!session?.id) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

    if (metric.externalOnly && (await isInternalCollaborator(session.id))) {
      return NextResponse.json({ error: "Métrica no disponible para colaboradores internos" }, { status: 403 });
    }

    const data = await resolveDashboardMetric(metric.id, { userId: session.id, role: roleValidation.userRole });
    return NextResponse.json(data);
  } catch (error) {
    console.error(`Error fetching dashboard metric ${metric.id}:`, error);
    return NextResponse.json({ error: "Error al obtener la métrica" }, { status: 500 });
  }
}
