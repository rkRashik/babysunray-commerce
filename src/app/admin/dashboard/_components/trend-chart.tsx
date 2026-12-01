"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/** One Dhaka day: the numbers the bars are drawn from (paisa for money) and the same figures written out. */
export type TrendDay = {
  date: string;
  day: string;
  weekday: string;
  orders: number;
  orderValue: string;
  /** Null where money was not read (finance:read). */
  money: { settled: number; advance: number; text: { settled: string; advance: string; received: string; refunds: string } } | null;
};

type Measure = "money" | "orders";
const SERIES = {
  settled: { label: "COD settled by couriers", colour: "var(--chart-1)" },
  advance: { label: "Verified advance payments", colour: "var(--chart-2)" },
} as const;

const compactTaka = (paisa: number) => {
  const taka = paisa / 100;
  const abs = Math.abs(taka);
  const short = abs >= 100_000 ? `${Math.round(abs / 10_000) / 10}L` : abs >= 1000 ? `${Math.round(abs / 100) / 10}k` : String(Math.round(abs));
  return `${taka < 0 ? "−" : ""}৳${short}`;
};

/**
 * One chart for the period: money received (settled COD and verified advance payments stacked, because together they are what
 * reached the business) or orders placed. Two measures, two views, never two scales on one plot. Every bar's exact figures are
 * in its tooltip (pointer, or the arrow keys once the chart has the focus) and all of them in the table under the chart.
 */
export function TrendChart({ days, note }: { days: TrendDay[]; note?: string }) {
  const hasMoney = days.some((d) => d.money);
  const [measure, setMeasure] = useState<Measure>(hasMoney ? "money" : "orders");
  const empty = measure === "money" ? days.every((d) => !d.money || (d.money.settled === 0 && d.money.advance === 0)) : days.every((d) => d.orders === 0);
  const plot = (key: Measure) => (
    <div className="absolute inset-0">
      {empty ? (
        <p className="flex h-full items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">{key === "money" ? "No money received in these days" : "No orders placed in these days"}</p>
      ) : (
        <Plot days={days} measure={key} />
      )}
    </div>
  );
  // One measure: nothing to switch.
  if (!hasMoney)
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="chart-orders">
        <p className="flex flex-wrap items-center justify-between gap-x-4 text-sm font-medium">
          Orders placed per day
          {note ? <span className="text-xs font-normal text-muted-foreground">{note}</span> : null}
        </p>
        <div className="relative min-h-52 w-full flex-1">{plot("orders")}</div>
      </div>
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid={`chart-${measure}`}>
      <Tabs value={measure} onValueChange={(v) => setMeasure(v as Measure)} className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <TabsList aria-label="What the chart shows">
            <TabsTrigger value="money">Money received</TabsTrigger>
            <TabsTrigger value="orders">Orders placed</TabsTrigger>
          </TabsList>
          {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
          {measure === "money" ? (
            <ul aria-label="Series" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {Object.values(SERIES).map((s) => (
                <li key={s.label} className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-2.5 rounded-[3px]" style={{ background: s.colour }} />
                  {s.label}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {(["money", "orders"] as const).map((key) => (
          <TabsContent key={key} value={key} forceMount hidden={key !== measure} className="relative min-h-52 w-full flex-1">
            {key === measure ? plot(key) : null}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

function Plot({ days, measure }: { days: TrendDay[]; measure: Measure }) {
  const money = measure === "money";
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={days} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap={days.length > 14 ? "22%" : "38%"} stackOffset="sign" accessibilityLayer title={money ? "Money received per day" : "Orders placed per day"}>
        <CartesianGrid vertical={false} stroke="#ebe9e6" />
        <XAxis dataKey="day" tickLine={false} axisLine={{ stroke: "#d6d2cc" }} tick={{ fontSize: 11, fill: "#655f59" }} interval="equidistantPreserveStart" minTickGap={10} tickMargin={8} />
        <YAxis width={money ? 48 : 32} allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#655f59" }} tickFormatter={money ? compactTaka : String} />
        <ReferenceLine y={0} stroke="#b9b3ab" />
        <Tooltip
          cursor={{ fill: "rgb(51 41 35 / 0.06)" }}
          isAnimationActive={false}
          content={({ active, payload }) => {
            const d = active && payload?.[0] ? (payload[0].payload as TrendDay) : null;
            if (!d) return null;
            return (
              <div className="min-w-44 rounded-lg border bg-card px-3 py-2 text-xs shadow-pop">
                <p className="font-semibold">{d.weekday}</p>
                {money && d.money ? (
                  <dl className="mt-1 space-y-0.5 tabular-nums">
                    <Line term={SERIES.settled.label} value={d.money.text.settled} colour={SERIES.settled.colour} />
                    <Line term={SERIES.advance.label} value={d.money.text.advance} colour={SERIES.advance.colour} />
                    <Line term="Money received" value={d.money.text.received} strong />
                  </dl>
                ) : (
                  <dl className="mt-1 space-y-0.5 tabular-nums">
                    <Line term="Orders placed" value={String(d.orders)} strong />
                    <Line term="Order value" value={d.orderValue} />
                  </dl>
                )}
              </div>
            );
          }}
        />
        {money ? (
          <>
            <Bar dataKey="money.settled" name={SERIES.settled.label} stackId="received" fill={SERIES.settled.colour} stroke="var(--card)" strokeWidth={1} radius={[2, 2, 0, 0]} maxBarSize={40} isAnimationActive={false} />
            <Bar dataKey="money.advance" name={SERIES.advance.label} stackId="received" fill={SERIES.advance.colour} stroke="var(--card)" strokeWidth={1} radius={[3, 3, 0, 0]} maxBarSize={40} isAnimationActive={false} />
          </>
        ) : (
          <Bar dataKey="orders" name="Orders placed" fill="var(--chart-1)" radius={[3, 3, 0, 0]} maxBarSize={40} isAnimationActive={false} />
        )}
      </BarChart>
    </ResponsiveContainer>
  );
}

function Line({ term, value, colour, strong = false }: { term: string; value: string; colour?: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="flex items-center gap-1.5 text-muted-foreground">
        {colour ? <span aria-hidden="true" className="size-2 rounded-[2px]" style={{ background: colour }} /> : null}
        {term}
      </dt>
      <dd className={strong ? "font-semibold" : undefined}>{value}</dd>
    </div>
  );
}
