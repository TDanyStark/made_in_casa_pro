import Link from "next/link";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import Pagination from "@/components/pagination/Pagination";
import { COLLECTION_ROUTE, accountNumber, accountStatuses, statusLabels, type AccountFilters, type AccountInbox } from "@/lib/collection-accounts";
import { collectionFilterQuery } from "@/lib/services/collectionAccounts";
import { AccountBadge, AccountDate, formatAccountMoney } from "./account-ui";

export function AccountHistory({ inbox, external, filters, navigate }: {
  inbox: AccountInbox; external: boolean; filters: AccountFilters; navigate: (filters: AccountFilters) => void;
}) {
  const title = external ? "Mis cuentas de cobro" : "Cuentas recibidas";
  const suffix = collectionFilterQuery(filters);
  const accountLink = (id: number) => (
    <Button variant="link" className="h-auto p-0" asChild>
      <Link href={`${COLLECTION_ROUTE}/${id}${suffix}`}>{accountNumber(id)}</Link>
    </Button>
  );

  return (
    <section aria-labelledby="account-history" className="space-y-4">
      {!external && (
        <>
          <details className="rounded-xl border bg-card p-4">
            <summary className="cursor-pointer font-medium focus-visible:outline-ring">
              <Bell aria-hidden="true" className="mr-2 inline size-4" />
              Mis avisos <span className="ml-1 text-sm text-muted-foreground">({inbox.notices.length})</span>
            </summary>
            {inbox.notices.length ? (
              <ul aria-label="Avisos recibidos" className="mt-2 divide-y text-sm">
                {inbox.notices.map((notice) => (
                  <li key={notice.accountId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    {accountLink(notice.accountId)}
                    <span>Enviada por {notice.sender}</span>
                    <span className="text-muted-foreground"><AccountDate at={notice.sentAt} /></span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted-foreground">No tienes avisos.</p>}
          </details>
          <div className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3">
            <Label className="grid min-w-0 content-start gap-2">
              <span>Colaborador</span>
              <SearchableSelect
                value={String(filters.ownerId ?? "all")}
                onValueChange={(value) => navigate({ ...filters, ownerId: value === "all" ? undefined : Number(value), page: 1 })}
                options={[{ value: "all", label: "Todos los colaboradores" }, ...inbox.collaborators.map(({ id, name }) => ({ value: String(id), label: name }))]}
                placeholder="Colaborador"
                searchPlaceholder="Buscar colaborador..."
                emptyMessage="Sin colaboradores."
              />
            </Label>
            <div className="min-w-0 space-y-2">
              <p id="account-status-filter" className="text-sm font-medium">Estado de la cuenta</p>
              <Select
                value={filters.status ?? "all"}
                onValueChange={(value) => navigate({ ...filters, status: accountStatuses.find((status) => status === value), page: 1 })}
              >
                <SelectTrigger className="w-full" aria-labelledby="account-status-filter"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los estados</SelectItem>
                  {accountStatuses.map((status) => <SelectItem key={status} value={status}>{statusLabels[status]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1 border-t pt-3 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
              <p className="text-sm text-muted-foreground">
                Pagado (COP) · {filters.ownerId ? inbox.collaborators.find(({ id }) => id === filters.ownerId)?.name ?? "Colaborador seleccionado" : "Todos los colaboradores"}
              </p>
              <p className="text-xl font-semibold tabular-nums">{formatAccountMoney(inbox.paidTotal)}</p>
              <p className="text-sm text-muted-foreground">{inbox.paidCount === 1 ? "1 cuenta pagada" : `${inbox.paidCount} cuentas pagadas`}</p>
            </div>
          </div>
        </>
      )}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="account-history" className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">Abre una cuenta para consultar sus tareas y movimientos.</p>
        </div>
        <span className="text-sm text-muted-foreground">{inbox.total === 1 ? "1 cuenta" : `${inbox.total} cuentas`}</span>
      </div>
      <div className="rounded-xl border bg-card">
        <Table aria-labelledby="account-history">
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Cuenta</TableHead>
              <TableHead scope="col" className="hidden md:table-cell">Concepto</TableHead>
              <TableHead scope="col" className="hidden md:table-cell">Fecha de envío</TableHead>
              <TableHead scope="col">Estado</TableHead>
              <TableHead scope="col" className="text-right">Total (COP)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {inbox.data.map((account) => (
              <TableRow key={account.id}>
                <TableCell>
                  {accountLink(account.id)}
                  {!external && <p className="text-xs text-muted-foreground">{account.owner.name}</p>}
                  <p className="break-words text-xs text-muted-foreground md:hidden">{account.concept}</p>
                  <p className="text-xs text-muted-foreground md:hidden"><AccountDate at={account.sentAt} /></p>
                </TableCell>
                <TableCell className="hidden whitespace-normal md:table-cell">{account.concept}</TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell"><AccountDate at={account.sentAt} /></TableCell>
                <TableCell><AccountBadge status={account.status} /></TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatAccountMoney(account.total)}</TableCell>
              </TableRow>
            ))}
            {!inbox.data.length && (
              <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                {filters.ownerId || filters.status ? "No hay cuentas con estos filtros." : "Aún no hay cuentas de cobro."}
              </TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {inbox.pageCount > 1 && (
        <Pagination currentPage={inbox.currentPage} pageCount={inbox.pageCount} onPageChange={(page) => navigate({ ...filters, page })} />
      )}
    </section>
  );
}
