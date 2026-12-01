import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { markProjectChatRead } from "@/lib/queries/chatInbox";
import { getProjectById, userCanAccessProject } from "@/lib/queries/projects";
import { PROJECT_VIEW_ROLES } from "@/lib/role-groups";
import { validateApiRole, validateHttpMethod } from "@/lib/services/api-auth";
import { decrypt } from "@/lib/session";

type Params = { params: Promise<{ id: string }> };
const error = (message: string, status: number) => NextResponse.json({ error: message }, { status });
const chatId = z.number().int().positive().max(2_147_483_647);
const readReceipt = z.object({ messageIds: z.array(chatId).nonempty() });

export async function POST(request: NextRequest, { params }: Params) {
  const method = validateHttpMethod(request, ["POST"]);
  if (!method.isValidMethod) return method.response!;
  const role = await validateApiRole(request, PROJECT_VIEW_ROLES);
  if (!role.isAuthorized) return role.response!;

  const project = chatId.safeParse(Number((await params).id));
  if (!project.success) return error("Proyecto no válido", 400);

  try {
    const cookie = (await cookies()).get("session")?.value;
    const session = cookie ? await decrypt(cookie) : null;
    if (!session?.id) return error("No autorizado", 401);

    if (!await userCanAccessProject(project.data, session.id, role.userRole)) {
      return error("No tienes acceso a este proyecto", 403);
    }

    const receipt = readReceipt.safeParse(await request.json().catch(() => null));
    if (!receipt.success) return error("Mensaje no válido", 400);
    if (!await getProjectById(project.data)) return error("Proyecto no encontrado", 404);
    if (!await markProjectChatRead(project.data, session.id, receipt.data.messageIds)) {
      return error("El mensaje no pertenece a este proyecto", 400);
    }

    return NextResponse.json({ ok: true });
  } catch (cause) {
    console.error("Error al marcar el chat como leído:", cause);
    return error("No se pudo marcar el chat como leído", 500);
  }
}
