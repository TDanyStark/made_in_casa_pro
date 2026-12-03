"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { DashboardMetric, MetricData, MetricItem } from "@/lib/dashboard-metrics";
import { get } from "@/lib/services/apiService";
import { cn } from "@/lib/utils";
import { formatValue } from "./format";
import { BarChartBox, DonutChartBox } from "./MetricCharts";
import { METRIC_VISUALS, TONE_STYLES, itemColor } from "./metric-visuals";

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
  const { icon: Icon, tone } = METRIC_VISUALS[metric.id];
  const styles = TONE_STYLES[tone];

  return (
    <Card
      className={cn(
        "gap-3 bg-linear-to-br via-card to-card py-5 transition-shadow hover:shadow-md",
        styles.card,
        isList && "sm:col-span-2"
      )}
    >
      <CardHeader className="px-5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <span
              data-testid="metric-icon"
              data-tone={tone}
              className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 [&>svg]:size-5", styles.chip)}
            >
              <Icon aria-hidden="true" />
            </span>
            <CardTitle>
              <h2 className="text-sm font-semibold">{metric.title}</h2>
            </CardTitle>
          </div>
          {metric.href && (
            <Link
              href={metric.href}
              aria-label={`Ver ${metric.title}`}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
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
            <Skeleton className={isList ? "h-5 w-full" : "h-10 w-28"} />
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
          ) : metric.chart === "donut" ? (
            <DonutChartBox title={metric.title} items={data.items} format={metric.format} />
          ) : metric.chart === "bar" ? (
            <BarChartBox title={metric.title} items={data.items} format={metric.format} />
          ) : (
            <ItemList items={data.items} metric={metric} />
          )
        ) : (
          <p className={cn("text-3xl font-bold tracking-tight tabular-nums", styles.value)}>
            {formatValue(data.value, metric.format)}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** Plain rows (date lists): a color dot, the label and the value as a pill. */
function ItemList({ items, metric }: { items: MetricItem[]; metric: DashboardMetric }) {
  const pill = TONE_STYLES[METRIC_VISUALS[metric.id].tone].chip;
  return (
    <ul className="space-y-1.5 text-sm">
      {items.map((item, index) => (
        <li key={item.label} className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted/60">
          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: itemColor(index) }} />
          <span className="min-w-0 truncate">
            {item.label}
            {item.detail && <span className="ml-2 text-xs text-muted-foreground">{item.detail}</span>}
          </span>
          <span className={cn("ml-auto shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ring-1", pill)}>
            {formatValue(item.value, metric.format)}
          </span>
        </li>
      ))}
    </ul>
  );
}
