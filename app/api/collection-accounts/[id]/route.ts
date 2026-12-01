import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { collectionRoles, reviewRoles } from "@/lib/collection-accounts";
import { getCollectionAccount, transitionCollectionAccount } from "@/lib/queries/collectionAccounts";
import { validateHttpMethod } from "@/lib/services/api-auth";
import { requireCollectionActor } from "@/lib/services/collection-account-auth";
import { collectionErrorResponse, decimalId, positiveId, privateHeaders } from "../_shared";

type Context = { params: Promise<{ id: string }> };

const transitionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }).strict(),
  z.object({ action: z.literal("pay") }).strict(),
  z.object({
    action: z.literal("cancel"),
    reason: z.string().trim().min(1).max(2000),
    taskId: positiveId.optional(),
  }).strict(),
]);

export async function GET(request: NextRequest, { params }: Context) {
  const method = validateHttpMethod(request, ["GET"]);
  if (!method.isValidMethod) return method.response!;

  try {
    const auth = await requireCollectionActor(request, collectionRoles);
    if ("response" in auth) return auth.response;

    const id = decimalId.safeParse((await params).id);
    if (!id.success) {
      return NextResponse.json({ error: "ID de cuenta de cobro inválido" }, { status: 400 });
    }

    const result = await getCollectionAccount(auth.actor, id.data);
    if (!result) {
      return NextResponse.json({ error: "La cuenta de cobro no existe" }, { status: 404 });
    }
    return NextResponse.json(result, { headers: privateHeaders });
  } catch (error) {
    return collectionErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  const method = validateHttpMethod(request, ["PATCH"]);
  if (!method.isValidMethod) return method.response!;

  try {
    const auth = await requireCollectionActor(request, reviewRoles);
    if ("response" in auth) return auth.response;

    const id = decimalId.safeParse((await params).id);
    if (!id.success) {
      return NextResponse.json({ error: "ID de cuenta de cobro inválido" }, { status: 400 });
    }

    const transition = transitionSchema.safeParse(await request.json().catch(() => null));
    if (!transition.success) {
      return NextResponse.json({ error: "Acción de la cuenta de cobro inválida" }, { status: 400 });
    }

    const result = await transitionCollectionAccount(auth.actor, id.data, transition.data);
    return NextResponse.json(result);
  } catch (error) {
    return collectionErrorResponse(error);
  }
}
