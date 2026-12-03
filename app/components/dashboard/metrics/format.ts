import type { MetricFormat } from "@/lib/dashboard-metrics";
import { formatMoney } from "@/lib/utils/format-money";

const numberFormat = new Intl.NumberFormat("es-CO");
const compactNumber = new Intl.NumberFormat("es-CO", { notation: "compact", maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", timeZone: "America/Bogota" });

export function formatValue(value: number | string, format: MetricFormat) {
  if (format === "date") return dateFormat.format(new Date(value));
  return format === "money" ? formatMoney(Number(value)) : numberFormat.format(Number(value));
}

/** Short form for chart labels where space is tight ("$ 1,2 M"). */
export function formatCompact(value: number, format: MetricFormat) {
  const short = compactNumber.format(Math.abs(value));
  const sign = value < 0 ? "-" : "";
  return format === "money" ? `${sign}$ ${short}` : `${sign}${short}`;
}
