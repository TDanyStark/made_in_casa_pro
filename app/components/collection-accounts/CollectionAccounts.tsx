"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { COLLECTION_ROUTE, accountNumber } from "@/lib/collection-accounts";
import { UserRole } from "@/lib/definitions";
import { accountDetailOptions, accountInboxOptions, collectionFilterQuery } from "@/lib/services/collectionAccounts";
import { AccountHistory } from "./AccountHistory";
import { AvailableTasks } from "./AvailableTasks";
import { AccountError, accountFilters, positiveParam } from "./account-ui";

export function CollectionAccounts({ userId, role }: { userId: number; role: UserRole }) {
  const actor = { id: userId, role };
  const params = useSearchParams();
  const { replace } = useRouter();
  const external = role === UserRole.COLABORADOR;
  const filters = accountFilters(params, external);
  const from = external ? positiveParam(params.get("from")) : undefined;
  const inbox = useQuery(accountInboxOptions(actor, filters));
  const source = useQuery({ ...accountDetailOptions(actor, from ?? 0), enabled: Boolean(from) });
  const originalTasks = source.data?.status === "cancelled" ? source.data.tasks : [];
  const preselected = inbox.data?.availableTasks
    .filter(({ id }) => originalTasks.some((task) => task.id === id)).map(({ id }) => id) ?? [];

  return (
    <div className="min-w-0 space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Cuentas de cobro</h1>
        <p className="text-sm text-muted-foreground">
          {external ? "Cobra tus tareas completadas y consulta el estado de tus cuentas."
            : role === UserRole.DIRECTIVO ? "Consulta las cuentas y los pagos registrados. Esta vista es de solo lectura."
            : "Revisa las cuentas recibidas, registra pagos y consulta el historial por colaborador."}
        </p>
      </header>
      {inbox.isPending ? <p role="status">Cargando cuentas de cobro…</p>
        : inbox.isError ? <AccountError error={inbox.error} retry={() => void inbox.refetch()} />
        : (
          <>
            {external && (
              <section id="tareas-pendientes" aria-labelledby="available-task-title" className="scroll-mt-4 space-y-3">
                <div>
                  <h2 id="available-task-title" className="text-lg font-semibold">Tareas pendientes de cobro</h2>
                  <p className="text-sm text-muted-foreground">Selecciona las tareas completadas que quieres incluir en una cuenta.</p>
                </div>
                {from && source.isPending ? <p role="status">Comprobando las tareas de la cuenta anterior…</p> : (
                  <>
                    {from && source.isError ? <AccountError error={source.error} />
                      : from && preselected.length ? (
                        <p role="status" className="text-sm text-muted-foreground">
                          Seleccionamos las tareas aún disponibles de {accountNumber(from)} para una cuenta nueva.
                        </p>
                      ) : from ? <p className="text-sm text-muted-foreground">No quedan tareas disponibles de esa cuenta.</p> : null}
                    <AvailableTasks
                      key={`${userId}:${role}:${from ?? ""}`}
                      actor={actor}
                      tasks={inbox.data.availableTasks}
                      recipients={inbox.data.recipients}
                      preselected={preselected}
                    />
                  </>
                )}
              </section>
            )}
            <AccountHistory
              inbox={inbox.data}
              external={external}
              filters={filters}
              navigate={(next) => replace(COLLECTION_ROUTE + collectionFilterQuery(next))}
            />
          </>
        )}
    </div>
  );
}
