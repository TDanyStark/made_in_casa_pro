"use client";

import { Bar, BarChart, Cell, Label, LabelList, Pie, PieChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { MetricFormat, MetricItem } from "@/lib/dashboard-metrics";
import { formatCompact, formatValue } from "./format";
import { NEGATIVE_COLOR, itemColor } from "./metric-visuals";

type ChartProps = { title: string; items: MetricItem[]; format: MetricFormat };
type Datum = { key: string; label: string; value: number; fill: string };

/** Chart rows with a color each; negative values are drawn as a problem. */
function toData(items: MetricItem[]): Datum[] {
  return items.map((item, index) => {
    const value = Number(item.value);
    return { key: `item-${index}`, label: item.label, value, fill: value < 0 ? NEGATIVE_COLOR : itemColor(index) };
  });
}

const configOf = (data: Datum[]): ChartConfig =>
  Object.fromEntries(data.map((d) => [d.key, { label: d.label, color: d.fill }]));

/** Tooltip row: color dot, label and the full formatted value. */
function tooltipFor(format: MetricFormat) {
  return (
    <ChartTooltipContent
      hideLabel
      nameKey="key"
      formatter={(value, _name, entry) => (
        <div className="flex w-full items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: (entry.payload as Datum).fill }} />
          <span className="text-muted-foreground">{(entry.payload as Datum).label}</span>
          <span className="ml-auto font-mono font-medium tabular-nums">{formatValue(Number(value), format)}</span>
        </div>
      )}
    />
  );
}

/** Shares of a whole: donut with the total in the middle and a visible legend. */
export function DonutChartBox({ items, format }: ChartProps) {
  const data = toData(items);
  const total = data.reduce((sum, d) => sum + d.value, 0);

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div aria-hidden="true" className="w-44 shrink-0">
        <ChartContainer config={configOf(data)} className="aspect-square w-full">
          <PieChart>
            <ChartTooltip cursor={false} content={tooltipFor(format)} />
            <Pie data={data} dataKey="value" nameKey="key" innerRadius="62%" paddingAngle={3} cornerRadius={6} strokeWidth={0}>
              {data.map((d) => (
                <Cell key={d.key} fill={d.fill} />
              ))}
              <Label
                content={({ viewBox }) =>
                  viewBox && "cx" in viewBox && "cy" in viewBox ? (
                    <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                      <tspan x={viewBox.cx} y={(viewBox.cy ?? 0) - 6} className="fill-foreground text-lg font-bold">
                        {formatCompact(total, format)}
                      </tspan>
                      <tspan x={viewBox.cx} y={(viewBox.cy ?? 0) + 14} className="fill-muted-foreground text-xs">
                        Total
                      </tspan>
                    </text>
                  ) : null
                }
              />
            </Pie>
          </PieChart>
        </ChartContainer>
      </div>
      <ul aria-label="Leyenda" className="w-full min-w-0 space-y-1.5 text-sm">
        {items.map((item, index) => (
          <li key={item.label} className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-muted/60">
            <span className="size-3 shrink-0 rounded-full shadow-sm" style={{ backgroundColor: data[index].fill }} />
            <span className="min-w-0 truncate">
              {item.label}
              {item.detail && <span className="ml-2 text-xs text-muted-foreground">{item.detail}</span>}
            </span>
            <span className="ml-auto shrink-0 font-semibold tabular-nums">{formatValue(item.value, format)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const truncate = (text: string) => (text.length > 20 ? `${text.slice(0, 19)}…` : text);

/** Ranking: one colored horizontal bar per item; the items are also listed for screen readers. */
export function BarChartBox({ title, items, format }: ChartProps) {
  const data = toData(items);
  const values = data.map((d) => d.value);
  const domain = [Math.min(0, ...values), Math.max(0, ...values)];

  return (
    <>
      <div aria-hidden="true">
        <ChartContainer config={configOf(data)} className="aspect-auto w-full" style={{ height: data.length * 40 + 8 }}>
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 72, bottom: 4, left: 0 }}>
            <XAxis type="number" hide domain={domain} />
            <YAxis
              type="category"
              dataKey="label"
              width={132}
              tickLine={false}
              axisLine={false}
              // One line in the theme color: the default tick wraps long names and ignores dark mode.
              tick={({ x, y, payload }) => (
                <text x={Number(x)} y={Number(y)} dy={4} textAnchor="end" className="fill-muted-foreground text-xs">
                  {truncate(String(payload.value))}
                </text>
              )}
            />
            <ChartTooltip cursor={false} content={tooltipFor(format)} />
            <Bar dataKey="value" radius={6} barSize={22}>
              {data.map((d) => (
                <Cell key={d.key} fill={d.fill} />
              ))}
              <LabelList
                dataKey="value"
                // Always right of the bar's right edge: for a negative bar that is the zero line,
                // so the label never lands on the axis names.
                content={({ x, y, width, height, value }) => (
                  <text
                    x={Math.max(Number(x), Number(x) + Number(width)) + 6}
                    y={Number(y) + Number(height) / 2}
                    dy={4}
                    className="fill-foreground text-xs font-semibold"
                  >
                    {formatCompact(Number(value), format)}
                  </text>
                )}
              />
            </Bar>
          </BarChart>
        </ChartContainer>
      </div>
      <ul aria-label={title} className="sr-only">
        {items.map((item) => (
          <li key={item.label}>
            {item.label}
            {item.detail && ` (${item.detail})`}: {formatValue(item.value, format)}
          </li>
        ))}
      </ul>
    </>
  );
}
