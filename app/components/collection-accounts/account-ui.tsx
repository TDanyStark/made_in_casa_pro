import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { accountStatuses, statusLabels, type AccountStatus } from "@/lib/collection-accounts";

export function positiveParam(value: string | null) {
  const number = Number(value);
  return value && /^\d+$/.test(value) && Number.isSafeInteger(number) && number > 0 ? number : undefined;
}

export function accountFilters(params: Pick<URLSearchParams, "get">, external: boolean) {
  return {
    page: positiveParam(params.get("page")) ?? 1,
    ownerId: external ? undefined : positiveParam(params.get("ownerId")),
    status: external ? undefined : accountStatuses.find((status) => status === params.get("status")),
  };
}

const amounts = new Intl.NumberFormat("es-CO", {
  style: "currency", currency: "COP", minimumFractionDigits: 0, maximumFractionDigits: 2,
});
export const formatAccountMoney = (value: number) => amounts.format(value);

const date = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeZone: "America/Bogota" });
const dateTime = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });

export function AccountDate({ at, withTime = false }: { at: string; withTime?: boolean }) {
  return <time dateTime={at}>{(withTime ? dateTime : date).format(new Date(at))}</time>;
}

const statusVariant = {
  review: "outline", approved: "secondary", paid: "default", cancelled: "destructive",
} as const;

export function AccountBadge({ status }: { status: AccountStatus }) {
  return <Badge variant={statusVariant[status]}>{statusLabels[status]}</Badge>;
}

export function AccountError({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div className="space-y-2">
      <p role="alert" className="text-sm text-destructive">{error.message}</p>
      {retry && <Button type="button" variant="outline" size="sm" onClick={retry}>Reintentar</Button>}
    </div>
  );
}
