"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { DashboardMetric, MetricData, MetricFormat } from "@/lib/dashboard-metrics";
import { get } from "@/lib/services/apiService";
import { formatMoney } from "@/lib/utils/format-money";
import { cn } from "@/lib/utils";

const numberFormat = new Intl.NumberFormat("es-CO");
const dateFormat = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", timeZone: "America/Bogota" });

function formatValue(value: number | string, format: MetricFormat) {
  if (format === "date") return dateFormat.format(new Date(value));
  return format === "money" ? formatMoney(Number(value)) : numberFormat.format(Number(value));
}

/** One dashboard box: it fetches its own endpoint, so it never waits for the others. */
export function MetricCard({ metric }: { metric: DashboardMetric }) {
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["dashboard-metric", metric.id],
    queryFn: async () => {
      const res = await get<MetricData>(`dashboard/${metric.id}`);
      if (!res.ok) throw new Error(res.error);
      return res.data as MetricData;
    },
    staleTime: 1000 * 60,
  });
  const isList = metric.kind === "list";

  return (
    <Card className={cn("gap-3 py-5", isList && "sm:col-span-2")}>
      <CardHeader className="px-5">
        <div className="flex items-start justify-between gap-2">
          <CardTitle>
            <h2 className="text-sm font-medium">{metric.title}</h2>
          </CardTitle>
          {metric.href && (
            <Link
              href={metric.href}
              aria-label={`Ver ${metric.title}`}
              className="text-muted-foreground hover:text-foreground"
            >
              <ArrowUpRight className="size-4" />
            </Link>
          )}
        </div>
        <CardDescription className="text-xs">{metric.description}</CardDescription>
      </CardHeader>
      <CardContent className="px-5">
        {isPending ? (
          <div role="status" aria-label="Cargando" className="space-y-2">
            <Skeleton className={isList ? "h-5 w-full" : "h-9 w-24"} />
            {isList && <Skeleton className="h-5 w-4/5" />}
            {isList && <Skeleton className="h-5 w-3/5" />}
          </div>
        ) : isError || !data ? (
          <div className="flex items-center justify-between gap-2 text-sm text-destructive">
            <span>No se pudo cargar</span>
            <Button variant="outline" size="xs" onClick={() => refetch()}>
              Reintentar
            </Button>
          </div>
        ) : "items" in data ? (
          data.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin datos por ahora</p>
          ) : (
            <ul className="divide-y text-sm">
              {data.items.map((item) => (
                <li key={item.label} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0 truncate">
                    {item.label}
                    {item.detail && <span className="ml-2 text-xs text-muted-foreground">{item.detail}</span>}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatValue(item.value, metric.format)}</span>
                </li>
              ))}
            </ul>
          )
        ) : (
          <p className="text-3xl font-bold tabular-nums">{formatValue(data.value, metric.format)}</p>
        )}
      </CardContent>
    </Card>
  );
}
