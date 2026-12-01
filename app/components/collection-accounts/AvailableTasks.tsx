import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AccountActor, AccountPerson, AccountTask } from "@/lib/collection-accounts";
import { formatAccountMoney } from "./account-ui";
import { ReviewAccount } from "./ReviewAccount";

export function AvailableTasks({ actor, tasks, recipients, preselected }: {
  actor: AccountActor; tasks: AccountTask[]; recipients: AccountPerson[]; preselected: number[];
}) {
  const [selection, setSelection] = useState(() => new Set(preselected));
  const [feedback, setFeedback] = useState("");
  const anchor = useRef<number | null>(null);
  const allCheckbox = useRef<HTMLButtonElement>(null);
  const selected = tasks.filter(({ id }) => selection.has(id));
  const all = tasks.length > 0 && selected.length === tasks.length;
  const total = selected.reduce((sum, { amount }) => sum + amount, 0);

  function toggleTask(index: number, extend: boolean) {
    const id = tasks[index].id;
    const start = extend ? tasks.findIndex((task) => task.id === anchor.current) : -1;
    const range = start < 0 ? [tasks[index]] : tasks.slice(Math.min(start, index), Math.max(start, index) + 1);
    if (start < 0) anchor.current = id;
    setSelection((previous) => {
      const next = new Set(previous);
      for (const task of range) {
        if (previous.has(id)) next.delete(task.id);
        else next.add(task.id);
      }
      return next;
    });
  }

  function selectAll(checked: boolean) {
    anchor.current = null;
    setSelection(new Set(checked ? tasks.map(({ id }) => id) : []));
  }

  return (
    <>
      {feedback && <p role="status" className="rounded-lg border bg-muted/50 px-4 py-3 text-sm">{feedback}</p>}
      <div className="rounded-xl border bg-card">
        <Table aria-labelledby="available-task-title" aria-describedby={tasks.length > 1 ? "task-range-hint" : undefined}>
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className="w-11 text-center">
                <Checkbox
                  ref={allCheckbox}
                  aria-label={all ? "Deseleccionar todas las tareas" : "Seleccionar todas las tareas"}
                  checked={all || (selected.length > 0 && "indeterminate")}
                  disabled={!tasks.length}
                  onCheckedChange={(checked) => selectAll(checked === true)}
                />
              </TableHead>
              <TableHead scope="col">Tarea</TableHead>
              <TableHead scope="col" className="hidden sm:table-cell">Proyecto</TableHead>
              <TableHead scope="col" className="text-right">Valor (COP)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tasks.map((task, index) => (
              <TableRow key={task.id} data-state={selection.has(task.id) ? "selected" : undefined}>
                <TableCell className="text-center">
                  <Checkbox
                    aria-label={`Seleccionar ${task.title}`}
                    checked={selection.has(task.id)}
                    onClick={(event) => toggleTask(index, event.shiftKey)}
                    onKeyDown={(event) => {
                      if (event.key === " " && event.shiftKey) {
                        event.preventDefault();
                        if (!event.repeat) toggleTask(index, true);
                      }
                    }}
                  />
                </TableCell>
                <TableCell className="whitespace-normal font-medium">
                  {task.title}<span className="block text-xs text-muted-foreground sm:hidden">{task.project}</span>
                </TableCell>
                <TableCell className="hidden sm:table-cell">{task.project}</TableCell>
                <TableCell className="text-right tabular-nums">{formatAccountMoney(task.amount)}</TableCell>
              </TableRow>
            ))}
            {!tasks.length && (
              <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">No hay tareas disponibles para cobrar.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4">
          <div role="status" aria-atomic="true" className="text-sm">
            <p className="text-muted-foreground">{selected.length === 1 ? "1 tarea seleccionada" : `${selected.length} tareas seleccionadas`}</p>
            <p>Total a cobrar (COP) <strong className="tabular-nums">{formatAccountMoney(total)}</strong></p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" disabled={!selected.length} onClick={() => {
              selectAll(false);
              allCheckbox.current?.focus();
            }}>Limpiar selección</Button>
            <ReviewAccount actor={actor} tasks={selected} total={total} recipients={recipients} onSuccess={(message) => {
              selectAll(false);
              setFeedback(message);
            }} />
          </div>
        </div>
      </div>
      {tasks.length > 1 && <p id="task-range-hint" className="text-xs text-muted-foreground">Para marcar un rango, mantén Mayús (Shift) al seleccionar otra casilla.</p>}
    </>
  );
}
