"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { COLLECTION_ROUTE, accountNumber, reviewRoles, type AccountStatus, type AccountTransition } from "@/lib/collection-accounts";
import { UserRole } from "@/lib/definitions";
import { hasAnyRole } from "@/lib/role-groups";
import { accountDetailOptions, accountInboxOptions, collectionFilterQuery, collectionInboxKey, transitionAccount } from "@/lib/services/collectionAccounts";
import { AccountBadge, AccountDate, AccountError, accountFilters, formatAccountMoney } from "./account-ui";

const movement: Record<AccountStatus, string> = {
  review: "Envío", approved: "Aprobación", paid: "Pago registrado", cancelled: "Anulación",
};

const MAX_REASON_LENGTH = 2000;

function focusField(element: HTMLTextAreaElement | null) {
  element?.focus();
}

type DetailProps = { id: number; userId: number; role: UserRole };

export function CollectionAccountDetail(props: DetailProps) {
  return <Detail key={`${props.userId}:${props.role}:${props.id}`} {...props} />;
}

function Detail({ id, userId, role }: DetailProps) {
  const actor = { id: userId, role };
  const params = useSearchParams();
  const external = role === UserRole.COLABORADOR;
  const back = COLLECTION_ROUTE + collectionFilterQuery(accountFilters(params, external));
  const detailOptions = accountDetailOptions(actor, id);
  const detail = useQuery(detailOptions);
  const account = detail.data;
  const available = useQuery({ ...accountInboxOptions(actor), enabled: external && account?.status === "cancelled" });
  const reusable = available.data?.availableTasks.some(({ id }) => account?.tasks.some((task) => task.id === id));
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [taskId, setTaskId] = useState("");
  const [reasonRequired, setReasonRequired] = useState(false);
  const trimmedReason = reason.trim();
  const reasonTooLong = trimmedReason.length > MAX_REASON_LENGTH;
  const reasonError = reasonTooLong ? `El motivo no puede superar los ${MAX_REASON_LENGTH} caracteres.`
    : reasonRequired ? "Escribe el motivo de la anulación." : null;
  const queryClient = useQueryClient();

  const transition = useMutation({
    mutationFn: (change: AccountTransition) => transitionAccount(id, change),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: detailOptions.queryKey }),
        queryClient.invalidateQueries({ queryKey: collectionInboxKey(actor) }),
      ]);
      setCancelling(false);
    },
  });
  const canReview = hasAnyRole(role, reviewRoles);
  const cancellation = account?.events.find((event) => event.status === "cancelled");
  const flagged = cancellation && account?.tasks.find((task) => task.id === cancellation.taskId);

  return (
    <article className="min-w-0 space-y-6">
      <Button variant="ghost" className="-ml-3" asChild>
        <Link href={back}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          {external ? "Volver a mis cuentas" : "Volver a las cuentas recibidas"}
        </Link>
      </Button>
      {detail.isPending ? <p role="status">Cargando cuenta…</p>
        : detail.isError ? <AccountError error={detail.error} retry={() => void detail.refetch()} />
        : account && (
          <>
            <header className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Cuenta {accountNumber(account.id)}</h1>
                  <div aria-live="polite"><AccountBadge status={account.status} /></div>
                </div>
                <p className="break-words text-lg font-medium">{account.concept}</p>
                <p className="text-sm text-muted-foreground">
                  {account.owner.name} · Enviada a {account.recipient.name} · <AccountDate at={account.sentAt} />
                </p>
              </div>
              {canReview && account.status === "review" && !cancelling && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" disabled={transition.isPending} onClick={() => {
                    transition.reset();
                    setReason("");
                    setTaskId("");
                    setReasonRequired(false);
                    setCancelling(true);
                  }}>Devolver y anular</Button>
                  <Button disabled={transition.isPending} onClick={() => transition.mutate({ action: "approve" })}>Aprobar cuenta</Button>
                </div>
              )}
              {canReview && account.status === "approved" && (
                <div className="space-y-2">
                  <Button disabled={transition.isPending} onClick={() => transition.mutate({ action: "pay" })}>Registrar pago</Button>
                  <p className="text-xs text-muted-foreground">Registrar un pago no mueve dinero.</p>
                </div>
              )}
              {external && account.status === "cancelled" && (
                available.isPending ? <p role="status" className="text-sm">Comprobando tareas disponibles…</p>
                : available.isError ? <AccountError error={available.error} retry={() => void available.refetch()} />
                : reusable ? (
                  <Button asChild><Link href={`${COLLECTION_ROUTE}?from=${account.id}#tareas-pendientes`}>Crear nueva cuenta</Link></Button>
                ) : <p className="text-sm text-muted-foreground">No quedan tareas disponibles de esta cuenta.</p>
              )}
            </header>

            {!cancelling && transition.isError && <AccountError error={transition.error} />}
            {cancellation && (
              <section aria-labelledby="cancellation-title" className="space-y-2 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
                <h2 id="cancellation-title" className="font-semibold text-destructive">Motivo de la anulación</h2>
                <p className="whitespace-pre-wrap break-words">{cancellation.reason}</p>
                {flagged && <p className="text-sm">Tarea señalada: {flagged.title}</p>}
                <p className="text-sm text-muted-foreground">Anulada por {cancellation.actor.name} · <AccountDate at={cancellation.at} withTime /></p>
              </section>
            )}
            {cancelling && account.status === "review" && (
              <form
                aria-labelledby="cancel-account-title"
                className="grid gap-4 rounded-xl border bg-card p-4"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  if (transition.isPending || reasonTooLong) return;
                  if (!trimmedReason) return setReasonRequired(true);
                  transition.mutate({ action: "cancel", reason: trimmedReason, ...(taskId ? { taskId: Number(taskId) } : {}) });
                }}
              >
                <div>
                  <h2 id="cancel-account-title" className="font-semibold">Devolver y anular la cuenta completa</h2>
                  <p className="text-sm text-muted-foreground">El motivo quedará visible en el historial y las tareas volverán a estar disponibles. La cuenta original no se podrá editar ni pagar.</p>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="cancel-reason">Motivo de la anulación (obligatorio)</Label>
                  <Textarea ref={focusField} id="cancel-reason" rows={3} required value={reason} disabled={transition.isPending}
                    aria-invalid={Boolean(reasonError)} aria-describedby={reasonError ? "cancel-reason-error" : undefined}
                    onChange={(event) => { setReason(event.target.value); setReasonRequired(false); }}
                  />
                  {reasonError && <p id="cancel-reason-error" role="alert" className="text-sm text-destructive">{reasonError}</p>}
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="cancel-task">Tarea a señalar (opcional)</Label>
                  <Select value={taskId || "none"} disabled={transition.isPending} onValueChange={value => setTaskId(value === "none" ? "" : value)}>
                    <SelectTrigger id="cancel-task" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Ninguna</SelectItem>
                      {account.tasks.map(task => <SelectItem key={task.id} value={String(task.id)}>{task.title}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                {transition.isError && <AccountError error={transition.error} />}
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" disabled={transition.isPending} onClick={() => setCancelling(false)}>Volver al detalle</Button>
                  <Button type="submit" variant="destructive" disabled={transition.isPending || reasonTooLong}>
                    {transition.isPending ? "Anulando…" : "Confirmar anulación"}
                  </Button>
                </div>
              </form>
            )}
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <section className="rounded-xl border bg-card p-4">
                <h2 className="font-semibold">Tareas de la cuenta</h2>
                <ul className="mt-2 divide-y">
                  {account.tasks.map((task) => (
                    <li key={task.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                      <div className="min-w-0 break-words">
                        <p className="font-medium">{task.title}</p>
                        <p className="text-xs text-muted-foreground">{task.project}</p>
                      </div>
                      <strong className="shrink-0 tabular-nums">{formatAccountMoney(task.amount)}</strong>
                    </li>
                  ))}
                </ul>
                <p className="flex justify-between gap-3 border-t pt-3 text-sm">Total enviado (COP) <strong className="tabular-nums">{formatAccountMoney(account.total)}</strong></p>
              </section>
              <section className="rounded-xl border bg-card p-4">
                <h2 className="font-semibold">Historial de movimientos</h2>
                <ol className="mt-3 space-y-3 border-l pl-3 text-sm">
                  {[...account.events].reverse().map((event) => (
                    <li key={event.status}>
                      <p className="font-medium">{movement[event.status]}</p>
                      <p className="text-muted-foreground">{event.actor.name} · <AccountDate at={event.at} withTime /></p>
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          </>
        )}
    </article>
  );
}
