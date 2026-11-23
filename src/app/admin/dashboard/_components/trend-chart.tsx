"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/** One day: when (Dhaka date), orders placed, money received by you (paisa), both already written out for reading. */
export type TrendDay = { date: string; day: string; weekday: string; orders: number; receivedPaisa: number; ordersText: string; receivedText: string };

const MEASURES = {
  orders: { label: "Orders placed", key: "orders", text: "ordersText", colour: "var(--chart-1)" },
  received: { label: "Money received by you", key: "receivedPaisa", text: "receivedText", colour: "var(--chart-2)" },
} as const;
type Measure = keyof typeof MEASURES;

const compactTaka = (paisa: number) => {
  const taka = paisa / 100;
  if (Math.abs(taka) >= 100_000) return `৳${Math.round(taka / 100_000)}L`;
  if (Math.abs(taka) >= 1000) return `৳${Math.round(taka / 1000)}k`;
  return `৳${Math.round(taka)}`;
};

/**
 * One chart owns the period: orders placed or money received, day by day, switched with tabs (each tab controls its own
 * panel). Each bar's exact figure is in its tooltip (pointer or keyboard: the chart is focusable and the arrow keys move
 * between days), and every figure is in the table under "Show the figures". Days are Dhaka dates; money is counted on the
 * date you recorded it.
 */
export function TrendChart({ days }: { days: TrendDay[] }) {
  const [measure, setMeasure] = useState<Measure>("orders");
  const total = measure === "orders" ? days.reduce((n, d) => n + d.orders, 0) : null;
  return (
    <div className="space-y-3" data-testid={`chart-${measure}`}>
      <Tabs value={measure} onValueChange={(v) => setMeasure(v as Measure)} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList aria-label="Measure shown in the chart">
            <TabsTrigger value="orders">Orders placed</TabsTrigger>
            <TabsTrigger value="received">Money received</TabsTrigger>
          </TabsList>
          <p className="text-xs text-muted-foreground">{total !== null ? `${total} in ${days.length} days` : `By the date you recorded it, ${days.length} days`}</p>
        </div>
        {(Object.keys(MEASURES) as Measure[]).map((key) => (
          <TabsContent key={key} value={key} forceMount hidden={key !== measure} className="relative h-56 w-full lg:h-64">
            {key === measure ? <Plot days={days} measure={key} /> : null}
          </TabsContent>
        ))}
      </Tabs>
      <details className="group text-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-muted-foreground hover:text-foreground lg:min-h-8">Show the figures</summary>
        <div className="mt-2 max-h-72 overflow-auto rounded-lg border">
          <table className="w-full text-sm">
            <caption className="sr-only">Orders placed and money received by you, per day</caption>
            <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-semibold">
                  Day
                </th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">
                  Orders placed
                </th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">
                  Money received
                </th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.date} className="border-t">
                  <th scope="row" className="px-3 py-1.5 text-left font-normal">
                    {d.weekday}
                  </th>
                  <td className="px-3 py-1.5 text-right tabular-nums">{d.ordersText}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{d.receivedText}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function Plot({ days, measure }: { days: TrendDay[]; measure: Measure }) {
  const m = MEASURES[measure];
  const empty = days.every((d) => (measure === "orders" ? d.orders : d.receivedPaisa) === 0);
  // Few days: wide bars with every label; a month: thinner bars and every few labels.
  const interval = days.length > 14 ? Math.ceil(days.length / 8) - 1 : 0;
  return (
    <>
      {empty ? (
        <p className="absolute inset-x-0 top-1/2 z-10 -translate-y-1/2 text-center text-sm text-muted-foreground">
          {measure === "orders" ? "No orders were placed in these days." : "No money was recorded as received in these days."}
        </p>
      ) : null}
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={days} margin={{ top: 8, right: 4, bottom: 0, left: -4 }} barCategoryGap={days.length > 14 ? "22%" : "36%"} accessibilityLayer title={`${m.label} per day`}>
          <CartesianGrid vertical={false} stroke="#ebe7e1" />
          <XAxis dataKey="day" tickLine={false} axisLine={{ stroke: "#cfc7bc" }} tick={{ fontSize: 11, fill: "#635950" }} interval={interval} tickMargin={8} />
          <YAxis
            width={measure === "orders" ? 32 : 48}
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "#635950" }}
            tickFormatter={measure === "orders" ? (v: number) => String(v) : compactTaka}
          />
          <Tooltip
            cursor={{ fill: "rgb(194 139 86 / 0.12)" }}
            isAnimationActive={false}
            content={({ active, payload }) => {
              const d = active && payload?.[0] ? (payload[0].payload as TrendDay) : null;
              if (!d) return null;
              return (
                <div className="rounded-lg border bg-card px-3 py-2 text-xs shadow-pop">
                  <p className="font-semibold">{d.weekday}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-muted-foreground">
                    <span aria-hidden="true" className="size-2 rounded-sm" style={{ background: m.colour }} />
                    {m.label}: <span className="font-semibold text-foreground tabular-nums">{d[m.text]}</span>
                  </p>
                </div>
              );
            }}
          />
          <Bar dataKey={m.key} fill={m.colour} radius={[3, 3, 0, 0]} maxBarSize={44} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </>
  );
}
