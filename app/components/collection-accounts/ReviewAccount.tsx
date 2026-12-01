import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { accountNumber, type AccountActor, type AccountPerson, type AccountTask } from "@/lib/collection-accounts";
import { collectionInboxKey, submitAccount } from "@/lib/services/collectionAccounts";
import { AccountError, formatAccountMoney } from "./account-ui";

const MAX_CONCEPT_LENGTH = 200;

export function ReviewAccount({ actor, tasks, total, recipients, onSuccess }: {
  actor: AccountActor; tasks: AccountTask[]; total: number; recipients: AccountPerson[]; onSuccess: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [concept, setConcept] = useState("");
  const [recipientId, setRecipientId] = useState<number>();
  const recipient = recipientId ? recipients.find(({ id }) => id === recipientId) : recipients[0];
  const trimmedConcept = concept.trim();
  const invalidLength = trimmedConcept.length > MAX_CONCEPT_LENGTH;
  const queryClient = useQueryClient();
  const submission = useMutation({
    mutationFn: submitAccount,
    onSuccess: async ({ id }, { recipientId }) => {
      const recipientName = recipients.find((person) => person.id === recipientId)?.name;
      setOpen(false);
      setConcept("");
      setRecipientId(undefined);
      onSuccess(recipientName ? `${accountNumber(id)} enviada a ${recipientName}.` : `${accountNumber(id)} enviada.`);
      await queryClient.invalidateQueries({ queryKey: collectionInboxKey(actor) });
    },
  });
  const canSubmit = Boolean(trimmedConcept) && !invalidLength && Boolean(recipient) && tasks.length > 0 && !submission.isPending;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!submission.isPending) setOpen(next); }}>
      <DialogTrigger asChild><Button disabled={!tasks.length || submission.isPending}>Revisar cuenta</Button></DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader className="pr-5">
          <DialogTitle>Revisar cuenta de cobro</DialogTitle>
          <DialogDescription>Confirma las tareas, los valores y la persona que recibirá el aviso.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(event) => {
          event.preventDefault();
          if (!canSubmit || !recipient) return;
          submission.mutate({ concept: trimmedConcept, taskIds: tasks.map(({ id }) => id), recipientId: recipient.id });
        }}>
          <div className="grid gap-2">
            <Label htmlFor="account-concept">Concepto de la cuenta</Label>
            <Input
              id="account-concept" value={concept} onChange={(event) => setConcept(event.target.value)}
              required disabled={submission.isPending}
              aria-invalid={invalidLength} aria-describedby={invalidLength ? "account-concept-error" : undefined}
            />
            {invalidLength && (
              <p id="account-concept-error" role="alert" className="text-sm text-destructive">
                El concepto no puede superar los {MAX_CONCEPT_LENGTH} caracteres.
              </p>
            )}
          </div>
          <ul aria-label="Tareas seleccionadas" className="divide-y rounded-lg border px-3 text-sm">
            {tasks.map((task) => (
              <li key={task.id} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0 break-words">
                  <p className="font-medium">{task.title}</p>
                  <p className="text-xs text-muted-foreground">{task.project}</p>
                </div>
                <strong className="shrink-0 tabular-nums">{formatAccountMoney(task.amount)}</strong>
              </li>
            ))}
          </ul>
          <p className="flex justify-between gap-3 border-b pb-3 text-sm">Total (COP) <strong className="tabular-nums">{formatAccountMoney(total)}</strong></p>
          <fieldset className="grid min-w-0 gap-2" disabled={submission.isPending}>
            <Label className="grid gap-2">
              <span>Enviar a</span>
              <SearchableSelect
                value={recipient ? String(recipient.id) : ""}
                onValueChange={(value) => setRecipientId(Number(value))}
                options={recipients.map(({ id, name }) => ({ value: String(id), label: name }))}
                placeholder="Selecciona un destinatario"
                searchPlaceholder="Buscar destinatario..."
                emptyMessage="No hay destinatarios disponibles."
              />
            </Label>
            <p className="text-xs text-muted-foreground">
              {recipients.length ? "Solo la persona elegida recibe el aviso. Administración, Finanzas y Dirección pueden consultar la cuenta."
                : "No hay destinatarios disponibles para recibir la cuenta."}
            </p>
          </fieldset>
          {submission.isError && <AccountError error={submission.error} />}
          <DialogFooter>
            <DialogClose asChild><Button type="button" variant="outline" disabled={submission.isPending}>Volver a las tareas</Button></DialogClose>
            <Button type="submit" disabled={!canSubmit}>
              {submission.isPending ? "Enviando…" : "Enviar cuenta"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
