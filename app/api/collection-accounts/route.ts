import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { accountStatuses, collectionRoles } from "@/lib/collection-accounts";
import { UserRole } from "@/lib/definitions";
import { createCollectionAccount, listCollectionAccounts } from "@/lib/queries/collectionAccounts";
import { validateHttpMethod } from "@/lib/services/api-auth";
import { requireCollectionActor } from "@/lib/services/collection-account-auth";
import { collectionErrorResponse, decimalId, positiveId, privateHeaders } from "./_shared";

const filtersSchema = z.object({
  ownerId: decimalId.optional(),
  status: z.enum(accountStatuses).optional(),
  page: decimalId.optional().transform((page) => page ?? 1),
}).strict();

const submissionSchema = z.object({
  concept: z.string().trim().min(1).max(200),
  taskIds: z.array(positiveId).min(1)
    .refine((ids) => new Set(ids).size === ids.length),
  recipientId: positiveId,
}).strict();

export async function GET(request: NextRequest) {
  const method = validateHttpMethod(request, ["GET"]);
  if (!method.isValidMethod) return method.response!;

  try {
    const auth = await requireCollectionActor(request, collectionRoles);
    if ("response" in auth) return auth.response;

    const entries = [...request.nextUrl.searchParams];
    const raw = Object.fromEntries(entries);
    const filters = filtersSchema.safeParse(raw);
    if (!filters.success || entries.length !== Object.keys(raw).length) {
      return NextResponse.json({ error: "Parámetros de consulta inválidos" }, { status: 400 });
    }

    if (auth.actor.role === UserRole.COLABORADOR && filters.data.ownerId !== undefined) {
      return NextResponse.json({ error: "El filtro de colaborador es de uso interno" }, { status: 403 });
    }
    const result = await listCollectionAccounts(auth.actor, filters.data);
    return NextResponse.json(result, { headers: privateHeaders });
  } catch (error) {
    return collectionErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  const method = validateHttpMethod(request, ["POST"]);
  if (!method.isValidMethod) return method.response!;

  try {
    const auth = await requireCollectionActor(request, [UserRole.COLABORADOR]);
    if ("response" in auth) return auth.response;

    const submission = submissionSchema.safeParse(await request.json().catch(() => null));
    if (!submission.success) {
      return NextResponse.json({ error: "Datos de la cuenta de cobro inválidos" }, { status: 400 });
    }

    // The persisted recipient is the notice; no independent delivery can fail or duplicate it.
    const result = await createCollectionAccount(auth.actor, submission.data);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return collectionErrorResponse(error);
  }
}
