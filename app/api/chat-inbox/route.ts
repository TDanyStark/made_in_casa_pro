import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getChatInboxConversations, getChatInboxCount } from "@/lib/queries/chatInbox";
import { PROJECT_VIEW_ROLES } from "@/lib/role-groups";
import { validateApiRole, validateHttpMethod } from "@/lib/services/api-auth";
import { decrypt } from "@/lib/session";

export async function GET(request: NextRequest) {
  const method = validateHttpMethod(request, ["GET"]);
  if (!method.isValidMethod) return method.response!;
  const role = await validateApiRole(request, PROJECT_VIEW_ROLES);
  if (!role.isAuthorized) return role.response!;

  const view = request.nextUrl.searchParams.get("view");
  if (view !== "unread" && view !== "all" && view !== "count") {
    return NextResponse.json({ error: "Vista de chat inválida" }, { status: 400 });
  }

  try {
    const cookie = (await cookies()).get("session")?.value;
    const session = cookie ? await decrypt(cookie) : null;
    if (!session?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

    const result = view === "count"
      ? { count: await getChatInboxCount(session.id, role.userRole) }
      : { conversations: await getChatInboxConversations(session.id, role.userRole, view) };
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Error al obtener la bandeja de chat:", error);
    return NextResponse.json({ error: "No se pudo obtener la bandeja de chat" }, { status: 500 });
  }
}
