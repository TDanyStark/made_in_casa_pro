"use client";

import type { DashboardMetric } from "@/lib/dashboard-metrics";
import { MetricCard } from "./MetricCard";

/** Grid of independent boxes: single values first, then the wider lists. */
export function DashboardMetrics({ metrics }: { metrics: DashboardMetric[] }) {
  if (metrics.length === 0) {
    return <p className="text-sm text-muted-foreground">No hay métricas para tu rol todavía.</p>;
  }
  const ordered = [...metrics.filter((m) => m.kind === "stat"), ...metrics.filter((m) => m.kind === "list")];
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {ordered.map((metric) => (
        <MetricCard key={metric.id} metric={metric} />
      ))}
    </div>
  );
}
