import { db } from '@/lib/db';
import { after, NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { decrypt } from "@/lib/session";
import { PROJECT_VIEW_ROLES } from "@/lib/role-groups";
import { validateApiRole, validateHttpMethod } from "@/lib/services/api-auth";
import { getProjectById, userCanAccessProject } from "@/lib/queries/projects";
import { addChatMessage, claimChatImages, getChatMessages, getChatPeople } from "@/lib/queries/projectChat";
import { boundedRequestBody, ProjectImageInputError } from "@/lib/project-images";
import { notifyProjectChat, replayProjectChat } from '@/lib/services/projectChatNotifications';

type Params = { params: Promise<{ id: string }> };
const error = (message: string, status: number) => NextResponse.json({ error: message }, { status });
const MAX_CHAT_IMAGES = 4;
const invalidMessage = "Escribe un mensaje de hasta 4000 caracteres y selecciona una respuesta válida";
const pgId = z.number().int().positive().max(2_147_483_647);
const schema = z.object({ body: z.string().optional(), replyTo: pgId.nullable().optional(), imageIds: z.unknown().optional() });

async function parseChatPost(request: NextRequest) {
  const payload = await boundedRequestBody(request, 64 * 1024, "La solicitud del chat es demasiado grande").json().catch((cause: unknown) => {
    if (cause instanceof ProjectImageInputError) throw cause;
    return null;
  });
  const input = schema.safeParse(payload);
  if (!input.success) throw new ProjectImageInputError(invalidMessage);
  const suppliedIds = input.data.imageIds === undefined ? [] : input.data.imageIds;
  if (Array.isArray(suppliedIds) && suppliedIds.length > MAX_CHAT_IMAGES) {
    throw new ProjectImageInputError(`Adjunta hasta ${MAX_CHAT_IMAGES} imágenes por mensaje`);
  }
  const images = z.array(pgId).safeParse(suppliedIds);
  if (!images.success || new Set(images.data).size !== images.data.length) {
    throw new ProjectImageInputError("Selecciona imágenes distintas y válidas");
  }
  const body = input.data.body?.trim() ?? "";
  if (body.length > 4000 || (!body && !images.data.length)) {
    throw new ProjectImageInputError(images.data.length
      ? "Escribe un mensaje de hasta 4000 caracteres o adjunta una imagen" : invalidMessage);
  }
  return { body, replyTo: input.data.replyTo ?? null, imageIds: images.data };
}

async function access(request: NextRequest, ctx: Params, method: string) {
  const check = validateHttpMethod(request, [method]);
  if (!check.isValidMethod) return { response: check.response! };
  const role = await validateApiRole(request, PROJECT_VIEW_ROLES);
  if (!role.isAuthorized) return { response: role.response! };
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return { response: error("Proyecto no válido", 400) };
  const cookie = (await cookies()).get("session")?.value;
  const session = cookie ? await decrypt(cookie) : null;
  if (!session?.id) return { response: error("No autorizado", 401) };
  if (!await userCanAccessProject(id, session.id, role.userRole)) return { response: error("No tienes acceso a este proyecto", 403) };
  const project = await getProjectById(id);
  if (!project) return { response: error("Proyecto no encontrado", 404) };
  return { id, userId: session.id, title: project.title };
}

export async function GET(request: NextRequest, ctx: Params) {
  const viewer = await access(request, ctx, "GET");
  if (viewer.response) return viewer.response;
  const [messages, people] = await Promise.all([getChatMessages(viewer.id), getChatPeople(viewer.id)]);
  after(() => replayProjectChat(viewer.id, viewer.title, people));
  return NextResponse.json({ messages, people });
}

export async function POST(request: NextRequest, ctx: Params) {
  const viewer = await access(request, ctx, "POST");
  if (viewer.response) return viewer.response;
  let input;
  try {
    input = await parseChatPost(request);
  } catch (cause) {
    if (cause instanceof ProjectImageInputError) return error(cause.message, cause.status);
    throw cause;
  }
  const { body, replyTo, imageIds } = input;
  const tx = await db.transaction('write');
  let message, deliver;
  try {
    message = await addChatMessage(viewer.id, viewer.userId, body, replyTo, tx);
    if (!message) {
      await tx.rollback();
      return error("No se puede responder a ese mensaje en este proyecto", 400);
    }
    if (imageIds.length && !await claimChatImages(viewer.id, viewer.userId, message.id, imageIds, tx)) {
      await tx.rollback();
      return error("Una o más imágenes no están disponibles para este mensaje", 400);
    }
    deliver = await notifyProjectChat({ projectId: viewer.id, title: viewer.title, authorId: viewer.userId,
      messageId: message.id, body, parentAuthorId: message.parent_author_id }, tx);
    await tx.commit();
  } catch {
    await tx.rollback();
    return error("No se pudo guardar el mensaje y sus avisos", 503);
  }
  if (deliver) after(deliver);
  return NextResponse.json({ id: message.id }, { status: 201 });
}
