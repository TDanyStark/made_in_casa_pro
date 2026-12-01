import { NextRequest, NextResponse } from "next/server";
import { PROJECT_CREATOR_ROLES } from "@/lib/role-groups";
import { validateApiRole, validateHttpMethod } from "@/lib/services/api-auth";
import { getProjectCcOptions } from "@/lib/queries/projectNotificationCc";

export async function GET(request: NextRequest) {
  const method = validateHttpMethod(request, ["GET"]);
  if (!method.isValidMethod) return method.response;
  const auth = await validateApiRole(request, PROJECT_CREATOR_ROLES);
  if (!auth.isAuthorized) return auth.response;
  try {
    return NextResponse.json({ data: await getProjectCcOptions() });
  } catch {
    return NextResponse.json({ error: "No se pudieron cargar los usuarios para CC" }, { status: 500 });
  }
}
