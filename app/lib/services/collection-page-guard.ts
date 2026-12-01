import "server-only";
import { redirect } from "next/navigation";
import { UserRole } from "@/lib/definitions";
import { collectionRoles } from "@/lib/collection-accounts";
import { isExternalAccountCollaborator } from "@/lib/queries/collectionAccounts";
import { getCurrentSession } from "./api-session";
import { getSessionUserState } from "./session-user";

export async function collectionPageActor(): Promise<{ id: number; role: UserRole }> {
  const session = await getCurrentSession();
  if (!session) redirect("/");
  const state = await getSessionUserState(session);
  if (!state?.is_active) redirect("/");
  if (!collectionRoles.some(role => role === state.rol_id) ||
      (state.rol_id === UserRole.COLABORADOR && !(await isExternalAccountCollaborator(session.id)))) {
    redirect("/dashboard");
  }
  return { id: session.id, role: state.rol_id };
}
