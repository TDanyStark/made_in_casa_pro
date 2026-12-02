import { cookies } from "next/headers";
import { DashboardMetrics } from "@/components/dashboard/metrics/DashboardMetrics";
import { metricsForUser } from "@/lib/dashboard-metrics";
import { UserRole } from "@/lib/definitions";
import { isInternalCollaborator } from "@/lib/queries/users";
import { decrypt } from "@/lib/session";

export default async function Page() {
  const session = await decrypt((await cookies()).get("session")?.value);
  const role = session?.rol_id ?? UserRole.NO_AUTHENTICADO;
  // Only collaborators can be internal; internal ones have no quotes or collection accounts.
  const isInternal = role === UserRole.COLABORADOR && !!session && (await isInternalCollaborator(session.id));

  return (
    <section className="space-y-6">
      <h1 className="primaryH1">Inicio</h1>
      <DashboardMetrics metrics={metricsForUser(role, isInternal)} />
    </section>
  );
}
