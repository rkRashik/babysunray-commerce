import { Info } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { Activity, Money, PeriodMoney } from "@/modules/reports/dashboard";
import { bdt } from "../../orders/_components/labels";
import { Panel, PanelLink, plural } from "../../_components/work-panel";
import { TrendChart, type TrendDay } from "./trend-chart";

// Money as it is recorded, each kind kept apart. "Received" is what reached the business: COD the couriers settled and advance
// payments the Owner verified, less verifications undone. COD a courier holds, orders placed and amounts still expected are
// never part of it. No profit (no cost of goods is recorded) and no conversion (no visitors are counted).

export const RANGES = { today: { days: 1, label: "Today", words: "today", before: "yesterday" }, "7d": { days: 7, label: "7 days", words: "last 7 days", before: "in the 7 days before" }, "30d": { days: 30, label: "30 days", words: "last 30 days", before: "in the 30 days before" } } as const;
export type RangeKey = keyof typeof RANGES;
export const isRange = (v: unknown): v is RangeKey => typeof v === "string" && Object.hasOwn(RANGES, v);

const dayShort = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const dayLong = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const utc = (date: string) => new Date(`${date}T00:00:00Z`);

/** The period switch: links (the figures are read on the server), the current one raised. */
function RangeSwitch({ range }: { range: RangeKey }) {
  return (
    <nav aria-label="Period" className="max-sm:w-full">
      <ul className="grid h-12 grid-cols-3 items-center gap-0.5 rounded-lg bg-secondary p-0.5 lg:h-9">
        {(Object.keys(RANGES) as RangeKey[]).map((k) => (
          <li key={k}>
            <Link
              href={`/admin/dashboard?range=${k}`}
              scroll={false}
              aria-label={RANGES[k].days === 1 ? "Today" : `Last ${RANGES[k].days} days`}
              aria-current={k === range ? "page" : undefined}
              className="inline-flex h-11 w-full items-center justify-center rounded-md px-3 text-[0.8125rem] font-semibold text-muted-foreground no-underline transition-colors duration-150 hover:text-foreground aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-panel lg:h-8"
            >
              {RANGES[k].label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Figure({ term, value, note, testId, lead = false }: { term: string; value: string; note: React.ReactNode; testId: string; lead?: boolean }) {
  return (
    <div className={cn("min-w-0", lead && "max-sm:col-span-2")}>
      <dt className="text-[0.8125rem] text-muted-foreground">{term}</dt>
      <dd className={cn("mt-1 leading-none font-semibold tracking-[-0.02em] whitespace-nowrap tabular-nums", lead ? "text-[2.25rem] lg:text-[2.75rem]" : "text-[1.625rem] lg:text-[1.75rem]")} data-testid={testId}>
        {value}
      </dd>
      <dd className="mt-2 text-xs leading-snug text-muted-foreground">{note}</dd>
    </div>
  );
}

/** The same figure in the period before, as a figure: no percentage, which says nothing over a small or empty base. */
const before = (value: string, entries: number, range: RangeKey) => `${entries ? value : "None"} ${RANGES[range].before}`;

/** Orders placed for whoever has reports; the money beside them only where it was read (finance:read). */
export function Business({ activity, money, range, className }: { activity: Activity; money: Money | null; range: RangeKey; className?: string }) {
  const { period: p, previous } = activity;
  const days: TrendDay[] = activity.daily.map((x, i) => {
    const m = money?.daily[i];
    return {
      date: x.date,
      day: dayShort.format(utc(x.date)),
      weekday: dayLong.format(utc(x.date)),
      orders: x.ordersPlaced,
      orderValue: bdt(x.orderValuePaisa),
      money: m ? { settled: m.settledPaisa, advance: m.advancePaisa, text: { settled: bdt(m.settledPaisa), advance: bdt(m.advancePaisa), received: bdt(m.receivedPaisa), refunds: bdt(m.refundsPaisa) } } : null,
    };
  });
  const caption = `${money ? "Orders and money" : "Orders"} per day, ${dayLong.format(utc(activity.chart.from))} to ${dayLong.format(utc(activity.chart.to))}`;
  return (
    <Panel id="business" title={`Business, ${RANGES[range].words}`} aside={<RangeSwitch range={range} />} className={className}>
      <div className="flex flex-1 flex-col gap-5 px-5 pb-4" data-testid="business-summary">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-[minmax(max-content,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] sm:gap-x-8">
          {money ? <Figure lead term="Money received" value={bdt(money.period.receivedPaisa)} note={before(bdt(money.previous.receivedPaisa), money.previous.settled.count + money.previous.advanceReceived.count + money.previous.advanceReversed.count, range)} testId="metric-received" /> : null}
          <Figure
            lead={!money}
            term="Orders placed"
            value={String(p.orders.count)}
            note={
              <>
                {before(String(previous.orders.count), previous.orders.count, range)}
                <span className="block">{bdt(p.orders.amountPaisa)} order value, not money received</span>
              </>
            }
            testId="metric-orders"
          />
          {money ? <Figure term="Refunds paid" value={bdt(money.period.refundsPaisa)} note={money.period.refundsPaisa ? `Returns ${bdt(money.period.returnRefunds.amountPaisa)}, advances ${bdt(money.period.advanceRefunds.amountPaisa)}. Not taken off money received` : "None recorded"} testId="metric-refunds" /> : null}
        </dl>
        {money ? <Received p={money.period} /> : null}
        <TrendChart days={days} note={range === "today" ? "Last 7 days, today last" : undefined} />
        <div className="-mx-5 mt-auto -mb-4 flex flex-wrap items-start gap-x-6 border-t px-5 py-2">
          <Figures days={days} caption={caption} />
          <Meanings cancelled={p.cancelled} awaiting={p.awaitingVerification} money={money !== null} />
          <span aria-hidden="true" className="flex-1" />
          <span className="inline-flex min-h-11 items-center lg:min-h-8">
            <PanelLink href={`/admin/reports?from=${p.range.from}&to=${p.range.to}`} label="Full report" />
          </span>
        </div>
      </div>
    </Panel>
  );
}

/** How the received figure is made, and the courier's collections that are not part of it. */
function Received({ p }: { p: PeriodMoney }) {
  if (p.settled.count + p.advanceReceived.count + p.advanceReversed.count + p.collected.count === 0) return null;
  const rows: [string, string, string][] = [
    ["COD settled by couriers", bdt(p.settled.amountPaisa), "metric-settled"],
    ["Verified advance payments", bdt(p.advanceReceived.amountPaisa), "metric-advance"],
    ...(p.advanceReversed.amountPaisa ? ([["Verifications undone", bdt(-p.advanceReversed.amountPaisa), "metric-reversed"]] as [string, string, string][]) : []),
  ];
  return (
    <dl className="grid gap-x-8 rounded-lg bg-muted/60 px-4 py-2 text-[0.8125rem] sm:grid-cols-2">
      {rows.map(([term, value, testId]) => (
        <div key={term} className="flex justify-between gap-3 py-1">
          <dt className="text-muted-foreground">{term}</dt>
          <dd className="font-medium whitespace-nowrap tabular-nums" data-testid={testId}>
            {value}
          </dd>
        </div>
      ))}
      <div className="flex justify-between gap-3 py-1">
        <dt className="text-muted-foreground">Collected by couriers (not counted)</dt>
        <dd className="font-medium whitespace-nowrap tabular-nums" data-testid="metric-collected">
          {bdt(p.collected.amountPaisa)}
        </dd>
      </div>
    </dl>
  );
}

function Figures({ days, caption }: { days: TrendDay[]; caption: string }) {
  const money = days.some((d) => d.money);
  return (
    <details className="min-w-0 text-sm open:order-last open:basis-full">
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted-foreground hover:text-foreground lg:min-h-8">Show the figures</summary>
      <div className="mt-1 mb-3 max-h-72 overflow-auto rounded-lg border" tabIndex={0} role="region" aria-label="Figures per day">
        <table className="w-full text-xs tabular-nums">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-muted text-muted-foreground">
            <tr>
              {["Day", "Orders placed", "Order value", ...(money ? ["COD settled", "Verified advance", "Money received", "Refunds paid"] : [])].map((h, i) => (
                <th key={h} scope="col" className={`px-3 py-2 font-semibold whitespace-nowrap ${i ? "text-right" : "text-left"}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.date} className="border-t">
                <th scope="row" className="px-3 py-1.5 text-left font-normal whitespace-nowrap">
                  {d.weekday}
                </th>
                {[String(d.orders), d.orderValue, ...(d.money ? [d.money.text.settled, d.money.text.advance, d.money.text.received, d.money.text.refunds] : [])].map((v, i) => (
                  <td key={i} className="px-3 py-1.5 text-right whitespace-nowrap">
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function Meanings({ cancelled, awaiting, money }: { cancelled: number; awaiting: number; money: boolean }) {
  const words = ([
    ["Money received", "COD the couriers settled plus verified advance payments, less verifications undone, by the date recorded for each. COD a courier has collected and not settled is not in it."],
    ["Orders placed", `Counted on the Dhaka day the customer ordered, whatever happened later (of these, ${awaiting} still to verify and ${cancelled} cancelled now). Order value is not money received.`],
    ["Expected, not received", "What is still to be paid on confirmed orders (their totals less what is collected or paid in advance), plus what couriers hold. It is not income: an order can be cancelled, refused or come back. Only the amount held by couriers has been paid by customers."],
    ["Refunds paid", "Return and advance refunds recorded as paid. They stand on their own and are not taken off money received."],
    ["Not shown", "Profit, because no cost of goods is recorded, and conversion, because visitors are not counted."],
  ] as [string, string][]).filter(([term]) => money || term === "Orders placed");
  return (
    <details className="min-w-0 text-sm open:order-last open:basis-full">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-muted-foreground hover:text-foreground lg:min-h-8 [&::-webkit-details-marker]:hidden">
        <Info aria-hidden="true" className="size-4" />
        What these figures mean
      </summary>
      <dl className="space-y-2 pb-3">
        {words.map(([term, text]) => (
          <div key={term}>
            <dt className="font-medium">{term}</dt>
            <dd className="max-w-[72ch] text-[0.8125rem] text-muted-foreground">{text}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** Money on its way, in the order it comes closer, and what is owed to customers. As of now, whatever the period. */
export function MoneyPosition({ money, className }: { money: Money; className?: string }) {
  const out = money.outstanding;
  const beforeDispatch = { count: out.codBeforeDispatch.count + out.advanceBeforeDispatch.count, amountPaisa: out.codBeforeDispatch.amountPaisa + out.advanceBeforeDispatch.amountPaisa };
  const parts = [
    { key: "expected", term: "Confirmed, not dispatched", if: "only if sent and delivered", b: beforeDispatch, href: "/admin/orders?queue=to_pack", colour: "#d9a55f" },
    { key: "transit", term: "With couriers, not delivered", if: "only if delivered", b: out.inTransit, href: "/admin/orders?queue=awaiting_collection", colour: "#c08338" },
    { key: "collect", term: "Delivered, collection not recorded", if: null, b: out.deliveredToCollect, href: "/admin/orders?queue=awaiting_collection", colour: "#a2601f" },
    { key: "held", term: "Collected, held by couriers", if: "paid by customers", b: out.heldByCourier, href: "/admin/orders?queue=unsettled", colour: "#85480f" },
  ];
  const total = parts.reduce((n, x) => n + x.b.amountPaisa, 0);
  if (total === 0 && out.advanceRefundDue.count === 0)
    return (
      <Panel id="money-position" title="Expected, not received" link={{ href: "/admin/reports?tab=cod", label: "Reconciliation" }} className={className}>
        <p className="border-t px-5 py-5 text-sm text-muted-foreground">Nothing expected and nothing owed</p>
        <Reconciled ok={out.reconciled} />
      </Panel>
    );
  return (
    <Panel id="money-position" title="Expected, not received" link={{ href: "/admin/reports?tab=cod", label: "Reconciliation" }} className={className}>
      <div className="px-5 pb-1">
        <p className="text-[1.625rem] leading-none font-semibold tracking-[-0.02em] tabular-nums lg:text-[1.75rem]" data-testid="expected-total">
          {bdt(total)}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">If all are delivered and paid. Not guaranteed</p>
        {total > 0 ? (
          <div aria-hidden="true" className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-[4px]">
            {parts.map((x) => (x.b.amountPaisa > 0 ? <span key={x.key} style={{ width: `${(x.b.amountPaisa / total) * 100}%`, background: x.colour }} className="min-w-1" /> : null))}
          </div>
        ) : null}
        <ul className="-mx-5 mt-2 divide-y text-sm" data-testid="money-outstanding">
          {parts.map((x) => {
            const row = (
              <>
                <span aria-hidden="true" className="mt-1.5 size-2.5 shrink-0 self-start rounded-[3px]" style={{ background: x.colour }} />
                <span className="min-w-0 flex-1">
                  {x.term}
                  <span className="block text-xs text-muted-foreground">{x.b.count ? `${x.b.count} ${plural(x.b.count, "order")}${x.key === "collect" && out.closedToCollect.count ? `, ${out.closedToCollect.count} already closed` : ""}${x.key === "collect" && out.returnedToCollect.count ? `, ${out.returnedToCollect.count} with every item returned (unresolved)` : ""}${x.if ? `, ${x.if}` : ""}` : "None"}</span>
                </span>
                <span className="font-semibold whitespace-nowrap tabular-nums" data-testid={`outstanding-${x.key}`}>
                  {bdt(x.b.amountPaisa)}
                </span>
              </>
            );
            const box = "flex min-h-12 items-center gap-2.5 px-5 py-2";
            return (
              <li key={x.key}>
                {x.b.count ? (
                  <Link href={x.href} prefetch={false} className={cn(box, "text-foreground no-underline transition-colors duration-150 hover:bg-accent")}>
                    {row}
                  </Link>
                ) : (
                  <span className={box}>{row}</span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <dl className="mt-auto border-t px-5 py-3 text-sm">
        <div className="flex justify-between gap-3">
          <dt>
            Advance refunds owed
            <span className="block text-xs text-muted-foreground">{out.advanceRefundDue.count ? `${out.advanceRefundDue.count} cancelled or returned ${plural(out.advanceRefundDue.count, "order")}` : "None"}</span>
          </dt>
          <dd className="font-semibold whitespace-nowrap tabular-nums" data-testid="refund-due">
            {bdt(out.advanceRefundDue.amountPaisa)}
          </dd>
        </div>
      </dl>
      <Reconciled ok={out.reconciled} />
    </Panel>
  );
}

const Reconciled = ({ ok }: { ok: boolean }) => (
  <p className="border-t px-5 py-2 text-xs text-muted-foreground">
    <span data-testid="dashboard-reconciled" className={ok ? "font-medium text-success" : "font-semibold text-destructive"}>
      {ok ? "Records agree" : "Check records"}
    </span>
    : order totals {ok ? "match" : "do not match"} the payment entries
  </p>
);
