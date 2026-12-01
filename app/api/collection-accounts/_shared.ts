import { NextResponse } from "next/server";
import { z } from "zod";
import { CollectionAccountError } from "@/lib/queries/collectionAccounts";

export const positiveId = z.number().int().positive().max(2_147_483_647);
export const decimalId = z.string().regex(/^\d+$/).transform(Number).pipe(positiveId);

export const privateHeaders = { "Cache-Control": "private, no-store" };

export function collectionErrorResponse(error: unknown) {
  if (error instanceof CollectionAccountError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error("Error en cuentas de cobro:", error);
  return NextResponse.json({ error: "No se pudo procesar la cuenta de cobro" }, { status: 500 });
}
