import { ArrowRight, CheckCircle2, Plus, Printer } from "lucide-react";
import { Suspense } from "react";
import Link from "next/link";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Scale } from "@/components/ui/scale";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { cn } from "@/lib/utils";
import { type Permission, ROLE_INFO, roleHasPermission } from "@/modules/auth/permissions";
import type { Principal } from "@/modules/auth/principal";
import { preparationOverview } from "@/modules/catalogue/preparation";
import { READINESS_ITEMS } from "@/modules/catalogue/readiness";
import { DomainError } from "@/modules/domain-error";
import { listStockCounts } from "@/modules/inventory/counts";
import { listOrders, type OrderQueue } from "@/modules/orders/queries";
import { formatOrderNumber, ZONE_LABELS } from "@/modules/orders/rules";
import { type Dashboard, getDashboard, MAX_LOW_STOCK_THRESHOLD, parseLowStockThreshold, type StockRow } from "@/modules/reports/dashboard";
import { lastDays } from "@/modules/reports/dates";
import { getPeriodReport } from "@/modules/reports/summary";
import { getDailyActivity } from "@/modules/reports/trend";
import { storeSetupProgress } from "@/modules/settings/progress";
import { AutoRefresh, RefreshButton } from "../_components/refresh-button";
import { AdminShell, formatTime } from "../_components/shell";
import { requireAdmin } from "../_lib/session";
import { bdt, label as statusLabel, relative, tone } from "../orders/_components/labels";
import { TrendChart, type TrendDay } from "./_components/trend-chart";

export const metadata = { title: "Dashboard · Admin" };

// Every role's home. The page shows each role only what its permissions allow (the queries behind each part are run only
// for a role that may see them); every figure is read from the database as it is now, nothing is a target or estimate.
// Order counts and order values are never called sales or revenue: money counts once it is recorded as received.

const RANGES = { today: { days: 1, label: "Today" }, "7d": { days: 7, label: "7 days" }, "30d": { days: 30, label: "30 days" } } as const;
type RangeKey = keyof typeof RANGES;
const isRange = (v: unknown): v is RangeKey => typeof v === "string" && Object.hasOwn(RANGES, v);

// Queues where someone must act now (a call, a decision), in that order, and the permission that may act on each.
const URGENT: OrderQueue[] = ["overdue", "cancellation_requests", "payment_to_verify", "refund_due", "pending"];
// The order tape: the day's order work in the order it happens, then parcels coming back.
const PIPELINE: OrderQueue[] = ["to_pack", "to_dispatch", "in_transit", "awaiting_collection", "unsettled", "returning"];
const QUEUE_PERMISSIONS: Partial<Record<OrderQueue, Permission[]>> = {
  payment_to_verify: ["payments:verify"],
  refund_due: ["payments:verify", "payments:record"],
  awaiting_collection: ["payments:record", "reports:read"],
  unsettled: ["payments:record", "reports:read"],
};
const TITLES: Record<OrderQueue, string> = {
  overdue: "Verification overdue",
  cancellation_requests: "Cancellation requests",
  pending: "To verify",
  to_pack: "To pack",
  to_dispatch: "To dispatch",
  in_transit: "In transit",
  returning: "Returning (RTO)",
  awaiting_collection: "COD to collect",
  unsettled: "Not settled by courier",
  payment_to_verify: "Payments to verify",
  refund_due: "Advance refunds due",
};

type Queue = Dashboard["queues"][number];

function detail(queue: OrderQueue, o: Queue["oldest"][number], now: Date) {
  if (queue === "pending" || queue === "overdue") return `deadline ${relative(o.verificationExpiresAt, now)}`;
  if (queue === "refund_due") return `${bdt(o.advanceReceivedPaisa - o.advanceRefundedPaisa)} to refund`;
  return o.createdAt.getTime() >= now.getTime() - 60_000 ? "placed just now" : `placed ${relative(o.createdAt, now)}`;
}

// What each urgent queue means and what to do about it, in the Owner's words.
const WHY: Partial<Record<OrderQueue, { why: string; action: string }>> = {
  overdue: { why: "Past the 24-hour verification window. Call, then confirm (stock is checked again) or cancel.", action: "Review overdue" },
  cancellation_requests: { why: "Approve or reject each request; a packed order cannot be dispatched until you decide.", action: "Review requests" },
  pending: { why: "Verify each with the customer before its 24-hour deadline, then confirm.", action: "Verify orders" },
  payment_to_verify: { why: "A customer sent a transfer reference. Check your bKash, Nagad or bank account, then verify or reject it. Nothing counts as paid until you do.", action: "Check payments" },
  refund_due: { why: "These cancelled orders hold advance money you verified. Pay it back by hand, then record the refund.", action: "Review refunds" },
};
const plural = (n: number, word: string) => `${word}${n === 1 ? "" : "s"}`;
const URGENT_TITLE: Partial<Record<OrderQueue, (n: number) => string>> = {
  overdue: (n) => `${plural(n, "order")} past the verification deadline`,
  pending: (n) => `${plural(n, "order")} to verify`,
  cancellation_requests: (n) => plural(n, "cancellation request"),
  payment_to_verify: (n) => `${plural(n, "order")} with a payment reference to verify`,
  refund_due: (n) => `${plural(n, "cancelled order")} with an advance to refund`,
};

type Attention = { key: string; tone: "bad" | "wait"; count: number; title: string; why: string; href: string; action: string; queue?: OrderQueue; orders?: React.ReactNode };

const BADGE: Record<string, NonNullable<Parameters<typeof badgeVariants>[0]>["tone"]> = { ok: "success", wait: "warning", move: "info", bad: "danger", quiet: "neutral" };
function Status({ value }: { value: string }) {
  return (
    <Badge tone={BADGE[tone(value)] ?? "neutral"} dot>
      {statusLabel(value)}
    </Badge>
  );
}

/** When an order was placed: "just now", minutes or hours ago within a day, else the Dhaka date and time. */
function placed(at: Date, now: Date): string {
  const minutes = (now.getTime() - at.getTime()) / 60_000;
  if (minutes < 1) return "just now";
  return minutes < 24 * 60 ? relative(at, now) : formatTime(at);
}

const productName = (r: StockRow) => r.nameEn ?? r.nameBn ?? "Product";
const variantText = (r: StockRow) => [r.size, r.colour].filter(Boolean).join(" · ") || "No size or colour";
const can = (p: Principal, permission: Permission) => roleHasPermission(p.role, permission);
const today = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", weekday: "long", day: "numeric", month: "long" });
const dayShort = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const dayLong = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** The period switch: three links (the figures are read on the server), the current one raised. */
function RangeSwitch({ range }: { range: RangeKey }) {
  return (
    <nav aria-label="Period">
      <ul className="inline-grid h-12 grid-cols-3 items-center gap-0.5 rounded-lg bg-secondary p-0.5 lg:h-9">
        {(Object.keys(RANGES) as RangeKey[]).map((k) => (
          <li key={k}>
            <Link
              href={`/admin/dashboard?range=${k}`}
              scroll={false}
              aria-current={k === range ? "page" : undefined}
              className="inline-flex h-11 w-full items-center justify-center rounded-md px-3 text-[0.8125rem] lg:h-8 font-semibold text-muted-foreground no-underline transition-colors duration-150 hover:text-foreground aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-panel"
            >
              {RANGES[k].label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Any signed-in Admin user; each part below checks its own permission before its data is read.
  const principal = await requireAdmin();
  const query = await searchParams;
  const rawLow = typeof query.low === "string" ? query.low : undefined;
  const range: RangeKey = isRange(query.range) ? query.range : "7d";
  const owner = principal.role === "owner";
  return (
    <AdminShell
      title="Dashboard"
      current="dashboard"
      design="new"
      description={owner ? today.format(new Date()) : `${today.format(new Date())}, as ${ROLE_INFO[principal.role].label}`}
      actions={
        <>
          {can(principal, "reports:read") ? <RangeSwitch range={range} /> : null}
          {can(principal, "catalog:write") ? (
            <Button asChild variant={can(principal, "orders:write") ? "outline" : "default"}>
              <Link href="/admin/products/new">
                <Plus aria-hidden="true" />
                Add product
              </Link>
            </Button>
          ) : null}
          {can(principal, "orders:write") ? (
            <Button asChild>
              <Link href="/admin/orders/new">
                <Plus aria-hidden="true" />
                New order
              </Link>
            </Button>
          ) : null}
        </>
      }
    >
      {/* Access is checked before anything is sent; only then the figures stream in behind a placeholder. */}
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardBody principal={principal} rawLow={rawLow} range={range} />
      </Suspense>
    </AdminShell>
  );
}

function DashboardSkeleton() {
  return (
    <div role="status" aria-label="Loading the dashboard" className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22.5rem]">
      <div className="space-y-6">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
      <Skeleton className="h-80 w-full rounded-xl" />
    </div>
  );
}

async function DashboardBody({ principal, rawLow, range }: { principal: Principal; rawLow: string | undefined; range: RangeKey }) {
  let lowStockThreshold: number | null = null;
  let lowError: string | undefined;
  try {
    lowStockThreshold = parseLowStockThreshold(rawLow);
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    lowError = `Enter a whole number from 1 to ${MAX_LOW_STOCK_THRESHOLD}, or leave it empty.`;
  }
  const canOrders = can(principal, "orders:read");
  const canStock = can(principal, "stock:read");
  const canReports = can(principal, "reports:read");
  const canCatalog = can(principal, "catalog:read");
  const db = getDb();
  const period = lastDays(RANGES[range].days);
  // Independent reads side by side; a part the role may not see is never read.
  const [d, setup, report, daily, catalogue, recent, counts] = await Promise.all([
    canOrders || canStock ? getDashboard(db, { lowStockThreshold }) : null,
    can(principal, "settings:write") ? storeSetupProgress(db, principal).catch(() => null) : null,
    canReports ? getPeriodReport(db, period) : null,
    canReports && range !== "today" ? getDailyActivity(db, period) : null,
    canCatalog ? preparationOverview(db, principal) : null,
    canOrders ? listOrders(db, { limit: 6 }) : null,
    can(principal, "stock:count") ? listStockCounts(db, 10) : null,
  ]);
  const now = d?.generatedAt ?? report?.generatedAt ?? new Date();
  const essential = setup ? setup.filter((s) => s.required) : [];
  const setupLeft = essential.filter((s) => !s.done);
  const byQueue = new Map((d?.queues ?? []).map((q) => [q.queue, q]));
  const mayQueue = (q: OrderQueue) => canOrders && (QUEUE_PERMISSIONS[q] ?? ["orders:read"]).some((p) => can(principal, p));
  const urgent = URGENT.filter(mayQueue).map((k) => byQueue.get(k)!);
  const inspection = d ? d.quarantine.return.units + d.quarantine.rto.units : 0;
  const returnsOpen = d ? d.returns.awaitingParcel + d.returns.awaitingDecision + d.returns.approvedOpen + d.quarantine.return.count + d.quarantine.rto.count : 0;
  const attention: Attention[] = urgent
    .filter((q) => q.count > 0)
    .map((q) => ({
      key: q.queue,
      queue: q.queue,
      tone: q.queue === "pending" ? "wait" : "bad",
      count: q.count,
      title: URGENT_TITLE[q.queue]!(q.count),
      why: WHY[q.queue]!.why,
      href: `/admin/orders?queue=${q.queue}`,
      action: WHY[q.queue]!.action,
      orders: (
        <ul className="mt-1.5 space-y-0.5 text-[0.8125rem]">
          {q.oldest.slice(0, 3).map((o) => (
            <li key={o.id} className="flex flex-wrap items-baseline gap-x-2">
              <Link prefetch={false} href={`/admin/orders/${o.id}`} className="inline-flex min-h-11 items-center font-semibold tabular-nums underline lg:min-h-0">
                {formatOrderNumber(o.number)}
              </Link>
              <span className="text-muted-foreground">{detail(q.queue, o, now)}</span>
            </li>
          ))}
        </ul>
      ),
    }));
  if (d && setup && d.unconfiguredZones.length)
    attention.push({
      key: "zones",
      tone: "bad",
      count: d.unconfiguredZones.length,
      title: plural(d.unconfiguredZones.length, "delivery zone") + " without a charge",
      why: `${d.unconfiguredZones.map((z) => ZONE_LABELS[z]).join(" and ")} cannot take orders until you set an active delivery charge.`,
      href: "/admin/settings/delivery",
      action: "Set delivery charges",
    });
  if (d && canStock && d.stock.zeroAvailable.count)
    attention.push({
      key: "stock",
      tone: "wait",
      count: d.stock.zeroAvailable.count,
      title: plural(d.stock.zeroAvailable.count, "SKU") + " out of stock",
      why: "No unit is available, so customers cannot buy these sizes. Receive stock on each SKU's page when it arrives.",
      href: "#stock-heading",
      action: "See which",
    });
  if (canOrders && inspection)
    attention.push({
      key: "inspection",
      tone: "wait",
      count: inspection,
      title: plural(inspection, "returned unit") + " awaiting inspection",
      why: "Returned and RTO goods cannot be sold until you inspect them: pass them back into stock or keep them out.",
      href: "#returns-heading",
      action: "See returns",
    });
  const openCounts = (counts ?? []).filter((c) => c.status === "draft");
  if (openCounts.length)
    attention.push({
      key: "counts",
      tone: "wait",
      count: openCounts.length,
      title: plural(openCounts.length, "stock count") + " in progress",
      why: "Enter what you counted, then apply the count (a Manager or the Owner) or discard it. Stock changes only when a count is applied.",
      href: `/admin/stock-counts/${openCounts[0].id}`,
      action: openCounts.length === 1 ? "Open the count" : "Open the latest",
    });
  // Problems first, then what is waiting; each group keeps its order.
  attention.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "bad" ? -1 : 1));
  const clear = urgent.filter((q) => q.count === 0);
  const pipeline = PIPELINE.filter(mayQueue).map((k) => byQueue.get(k)!);

  // Money for the chosen days, each kind kept apart (summary.ts): received by the business is what couriers settled to you
  // and the advance payments you verified, net of verifications you undid; COD the courier collected is not yet yours.
  const m = report?.money;
  const received = m ? m.settled.amountPaisa + m.advanceReceived.amountPaisa - m.advanceReversed.amountPaisa : 0;
  const status = report?.received.byOrderStatus ?? {};
  const waiting = (status.pending_verification?.count ?? 0) + (status.verification_expired?.count ?? 0);
  const out = report?.outstanding;
  const trend: TrendDay[] | null = daily
    ? daily.map((x) => {
        const date = new Date(`${x.date}T00:00:00Z`);
        return { date: x.date, day: dayShort.format(date), weekday: dayLong.format(date), orders: x.ordersPlaced, receivedPaisa: x.receivedPaisa, ordersText: String(x.ordersPlaced), receivedText: bdt(x.receivedPaisa) };
      })
    : null;

  const setupDone = essential.length - setupLeft.length;

  return (
    <div className="space-y-6">
      <AutoRefresh />
      <div className="-mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-muted-foreground">
        <span data-testid="generated-at">Updated {formatTime(now)}</span>
        <span>Refreshes every 5 minutes while open</span>
        <RefreshButton quiet />
      </div>

      {setupLeft.length ? (
        <Link
          href="/admin/onboarding"
          className="group flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border bg-card px-5 py-3 text-foreground no-underline shadow-panel transition-colors duration-150 hover:border-[#d6d0c6]"
          data-testid="setup-card"
        >
          <span className="text-sm font-semibold">Store setup</span>
          <Scale done={setupDone} total={essential.length} className="w-40 sm:w-56" />
          <span className="text-[0.8125rem] text-muted-foreground tabular-nums">
            {setupDone} of {essential.length} essential steps done
          </span>
          <span className="min-w-0 flex-1 text-sm">Next: {setupLeft[0].title}</span>
          <ArrowRight aria-hidden="true" className="size-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" />
        </Link>
      ) : null}

      {pipeline.length ? <OrderTape pipeline={pipeline} /> : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_23rem] xl:grid-rows-[auto_1fr]">
        {/* What needs someone now: first on a phone, beside the figures on a desktop. */}
        {canOrders || attention.length ? (
          <section aria-labelledby="attention-heading" className="overflow-hidden rounded-xl border bg-card shadow-panel xl:col-start-2 xl:row-start-1">
            <div className="flex items-baseline justify-between gap-3 border-b px-5 pt-4 pb-3">
              <h2 id="attention-heading" className="text-[0.9375rem] font-semibold">
                Needs attention
              </h2>
              <span className="text-[0.8125rem] text-muted-foreground">{attention.length ? "Problems first" : "All checked"}</span>
            </div>
            {attention.length ? (
              <ol className="divide-y" aria-label="Things that need you">
                {attention.map((a) => (
                  <AttentionRow key={a.key} a={a} />
                ))}
              </ol>
            ) : (
              <p className="flex items-center gap-2 px-5 py-4 text-sm">
                <CheckCircle2 aria-hidden="true" className="size-4.5 text-success" />
                Nothing needs you right now.
              </p>
            )}
            {clear.length ? (
              <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t bg-muted/60 px-5 py-2.5 text-xs text-muted-foreground" aria-label="Also checked, nothing waiting">
                {clear.map((q) => (
                  <li key={q.queue} data-queue={q.queue} title={q.label}>
                    {TITLES[q.queue]}{" "}
                    <span className="font-semibold tabular-nums" data-testid={`count-${q.queue}`}>
                      {q.count}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        {/* One work surface for the period, the latest orders and stock, divided by hairlines rather than cut into cards. */}
        <div className="min-w-0 divide-y overflow-hidden rounded-xl border bg-card shadow-panel xl:col-start-1 xl:row-span-2 xl:row-start-1">
          {report && m ? (
            <section aria-labelledby="business-heading" data-testid="business-summary" className="px-5 pt-5 pb-5 lg:px-6">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id="business-heading" className="text-[0.9375rem] font-semibold">
                  Orders and money, {range === "today" ? "today" : `last ${RANGES[range].days} days`}
                </h2>
                <Button asChild variant="link" size="sm">
                  <Link href="/admin/reports">Full report</Link>
                </Button>
              </div>
              <p className="text-[0.8125rem] text-muted-foreground">Orders by when they were placed (Dhaka time); money by the date you recorded it. No profit or cost of goods is recorded, so none is shown.</p>
              <div className="mt-5 grid gap-x-10 gap-y-6 2xl:grid-cols-[minmax(15rem,19rem)_minmax(0,1fr)]">
                {/* The figures, led by scale: money received first, then orders, then the two ledger lines; beside the chart only on a very wide screen. */}
                <dl className="grid gap-x-8 sm:grid-cols-2 2xl:block">
                  <div className="pb-5">
                    <dt className="text-sm font-medium text-muted-foreground">Money received by you</dt>
                    <dd className="mt-1 text-[2.75rem] leading-none font-semibold tracking-[-0.03em] tabular-nums lg:text-[3.25rem]" data-testid="metric-received">
                      {bdt(received)}
                    </dd>
                    <dd className="mt-2 text-xs leading-snug text-muted-foreground">
                      COD settled by couriers {bdt(m.settled.amountPaisa)}, advance payments verified {bdt(m.advanceReceived.amountPaisa - m.advanceReversed.amountPaisa)}.
                    </dd>
                  </div>
                  <div className="pb-5">
                    <dt className="text-sm font-medium text-muted-foreground">Orders placed</dt>
                    <dd className="mt-1 text-[2rem] leading-none font-semibold tracking-[-0.02em] tabular-nums" data-testid="metric-orders">
                      {report.received.total.count}
                    </dd>
                    <dd className="mt-2 text-xs leading-snug text-muted-foreground">
                      {bdt(report.received.total.amountPaisa)} order value, not money received. Now: {waiting} awaiting verification, {status.cancelled?.count ?? 0} cancelled.
                    </dd>
                  </div>
                  <LedgerLine term="COD collected by couriers" testId="metric-collected" value={bdt(m.collected.amountPaisa)} note="Collected from customers; yours once the courier settles it." />
                  <LedgerLine
                    term="Refunds paid"
                    testId="metric-refunds"
                    value={bdt(m.refunded.amountPaisa + m.advanceRefunded.amountPaisa)}
                    note={`Return refunds ${bdt(m.refunded.amountPaisa)}, advance refunds ${bdt(m.advanceRefunded.amountPaisa)}.`}
                    last
                  />
                </dl>
                <div className="min-w-0">
                  {trend ? (
                    <TrendChart days={trend} />
                  ) : (
                    <p className="flex h-full min-h-40 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">Choose 7 or 30 days to see the figures day by day.</p>
                  )}
                </div>
              </div>
            </section>
          ) : null}

          {recent ? (
            <section aria-labelledby="latest-heading">
              <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-2 lg:px-6">
                <h2 id="latest-heading" className="text-[0.9375rem] font-semibold">
                  Latest orders
                </h2>
                <Button asChild variant="ghost" size="sm" className="-mr-2">
                  <Link href="/admin/orders">
                    All orders
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              </div>
              {recent.items.length === 0 ? (
                <p className="px-5 pb-5 text-sm text-muted-foreground lg:px-6">No orders yet. Orders placed in the shop or entered here with New order appear first in this list.</p>
              ) : (
                <>
                  <Table data-testid="latest-orders" className="hidden md:table">
                    <caption className="sr-only">The six latest orders</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Order</TableHead>
                        <TableHead>Placed</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead num>Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {recent.items.map((o) => (
                        <TableRow key={o.id}>
                          <TableCell>
                            <Link href={`/admin/orders/${o.id}`} prefetch={false} className="font-semibold tabular-nums no-underline hover:underline">
                              {formatOrderNumber(o.number)}
                            </Link>
                          </TableCell>
                          <TableCell className="text-muted-foreground">{placed(o.createdAt, now)}</TableCell>
                          <TableCell>
                            <span className="flex flex-wrap gap-1.5">
                              <Status value={o.orderStatus} />
                              {o.orderStatus === "confirmed" ? <Status value={o.fulfilmentStatus} /> : null}
                            </span>
                          </TableCell>
                          <TableCell num className="font-semibold">
                            {bdt(o.totalPaisa)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <ul className="divide-y border-t md:hidden" aria-label="The six latest orders">
                    {recent.items.map((o) => (
                      <li key={o.id}>
                        <Link href={`/admin/orders/${o.id}`} prefetch={false} className="flex items-center gap-3 px-5 py-3 text-foreground no-underline active:bg-accent">
                          <span className="min-w-0 flex-1 space-y-1">
                            <span className="block font-semibold tabular-nums">{formatOrderNumber(o.number)}</span>
                            <span className="flex flex-wrap gap-1.5">
                              <Status value={o.orderStatus} />
                              {o.orderStatus === "confirmed" ? <Status value={o.fulfilmentStatus} /> : null}
                            </span>
                          </span>
                          <span className="text-right">
                            <span className="block font-semibold tabular-nums">{bdt(o.totalPaisa)}</span>
                            <span className="block text-xs text-muted-foreground">{placed(o.createdAt, now)}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          ) : null}

          {d && canStock ? <StockSection d={d} rawLow={rawLow} lowError={lowError} /> : null}

          {d && canOrders && returnsOpen > 0 ? (
            <section aria-labelledby="returns-heading" className="space-y-4 px-5 py-5 lg:px-6">
              <h2 id="returns-heading" className="scroll-mt-20 text-[0.9375rem] font-semibold">
                Returns and inspection
              </h2>
              <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3">
                {(
                  [
                    ["Return requested, parcel not received", d.returns.awaitingParcel],
                    ["Received, decision pending", d.returns.awaitingDecision],
                    ["Approved, refund or completion pending", d.returns.approvedOpen],
                  ] as const
                ).map(([term, n]) => (
                  <div key={term} className="bg-card px-4 py-3">
                    <dt className="text-xs text-muted-foreground">{term}</dt>
                    <dd className="text-xl font-semibold tabular-nums">{n}</dd>
                  </div>
                ))}
              </dl>
              {(["return", "rto"] as const).map((source) => {
                const q = d.quarantine[source];
                return (
                  <div key={source} data-quarantine={source}>
                    <h3 className="text-sm font-semibold">
                      {source === "return" ? "Returned goods awaiting inspection" : "RTO goods awaiting inspection"}: <span className="tabular-nums">{q.units}</span> {plural(q.units, "unit")} in{" "}
                      <span className="tabular-nums">{q.count}</span> {plural(q.count, "line")}
                      {q.count ? <span className="font-normal text-muted-foreground"> (not sellable until inspected)</span> : null}
                    </h3>
                    {q.count ? (
                      <ul className="mt-1 space-y-1 text-sm">
                        {q.oldest.map((item) => (
                          <li key={item.id}>
                            <Link href={`/admin/orders/${item.orderId}`} className="font-semibold underline">
                              {formatOrderNumber(item.orderNumber)}
                            </Link>{" "}
                            <span className="text-muted-foreground">
                              {item.sku} × {item.quantity}, received {formatTime(item.receivedAt)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                );
              })}
            </section>
          ) : null}
        </div>

        {/* Money not yet received and the catalogue: one surface in the side column. */}
        {out || catalogue ? (
          <div className="divide-y overflow-hidden rounded-xl border bg-card shadow-panel xl:col-start-2 xl:row-start-2">
            {out ? (
              <section aria-labelledby="outstanding-heading" className="space-y-3 px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 id="outstanding-heading" className="text-[0.9375rem] font-semibold">
                      Money not yet with you
                    </h2>
                    <p className="text-[0.8125rem] text-muted-foreground">As of now, whatever the period.</p>
                  </div>
                  <Badge tone={out.reconciled ? "success" : "danger"} dot data-testid="dashboard-reconciled">
                    {out.reconciled ? "Records agree" : "Check records"}
                  </Badge>
                </div>
                <dl className="divide-y text-sm" data-testid="money-outstanding">
                  {(
                    [
                      ["Held by couriers", out.heldByCourier, "Collected, not yet settled to you or recorded as a fee."],
                      ["COD to collect", out.awaitingCollection, "Dispatched or delivered, not yet collected."],
                      ["Expected COD, not dispatched", out.verifiedNotDispatched, "Confirmed orders still with you."],
                      ["Advance refunds due", out.advanceRefundDue, "Verified advance money on cancelled or returned orders."],
                    ] as const
                  ).map(([term, b, note]) => (
                    <div key={term} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                      <dt className="min-w-0">
                        <span className="font-medium">{term}</span>
                        <span className="block text-xs text-muted-foreground">
                          {note} {b.count ? `${b.count} ${plural(b.count, "order")}.` : ""}
                        </span>
                      </dt>
                      <dd className="font-semibold whitespace-nowrap tabular-nums">{bdt(b.amountPaisa)}</dd>
                    </div>
                  ))}
                </dl>
                <Button asChild variant="outline" size="sm" className="w-full">
                  <Link href="/admin/reports?tab=cod">COD reconciliation</Link>
                </Button>
              </section>
            ) : null}

            {catalogue ? (
              <section aria-labelledby="catalogue-heading" className="space-y-3 px-5 py-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 id="catalogue-heading" className="text-[0.9375rem] font-semibold">
                    Catalogue
                  </h2>
                  <Button asChild variant="ghost" size="sm" className="-mr-2">
                    <Link href="/admin/catalogue-preparation">
                      Checklist
                      <ArrowRight aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
                <p className="text-sm" data-testid="catalogue-summary">
                  <span className="font-semibold tabular-nums">{catalogue.published}</span> published, <span className="font-semibold tabular-nums">{catalogue.drafts}</span>{" "}
                  {plural(catalogue.drafts, "draft")}
                </p>
                {catalogue.drafts ? (
                  <div>
                    <p className="pb-1 text-xs font-semibold text-muted-foreground">Drafts still missing</p>
                    <ul className="divide-y text-sm">
                      {READINESS_ITEMS.filter((i) => catalogue.unmet[i.id] > 0)
                        .sort((a, b) => catalogue.unmet[b.id] - catalogue.unmet[a.id])
                        .slice(0, 4)
                        .map((i) => (
                          <li key={i.id}>
                            <Link href={`/admin?status=draft&missing=${i.id}`} className="flex min-h-11 items-center justify-between gap-3 py-1.5 text-foreground no-underline hover:underline lg:min-h-9">
                              <span className="min-w-0">{i.label}</span>
                              <span className="shrink-0 font-semibold tabular-nums">{catalogue.unmet[i.id]}</span>
                            </Link>
                          </li>
                        ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No drafts waiting.</p>
                )}
              </section>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** A subordinate figure in the period band: one ruled line, its name and meaning left, the amount right. */
function LedgerLine({ term, value, note, testId, last = false }: { term: string; value: string; note: string; testId: string; last?: boolean }) {
  return (
    <div className={cn("flex items-start justify-between gap-3 border-t py-2.5 text-sm max-2xl:sm:border-b", last && "border-b")}>
      <dt className="min-w-0">
        <span className="font-medium">{term}</span>
        <span className="block text-xs text-muted-foreground">{note}</span>
      </dt>
      <dd className="font-semibold whitespace-nowrap tabular-nums" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

/**
 * One thing that needs attention, as a ruled line led by what is due: the count and what it is, the oldest orders with
 * their deadlines, why it matters, and where to act. Problems are marked "Act now"; the rest "Waiting".
 */
function AttentionRow({ a }: { a: Attention }) {
  return (
    <li className="px-5 py-4" data-queue={a.queue}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm leading-snug font-semibold">
          <span className="tabular-nums" data-testid={a.queue ? `count-${a.queue}` : undefined}>
            {a.count}
          </span>{" "}
          {a.title}
        </p>
        <Badge tone={a.tone === "bad" ? "danger" : "warning"} className="mt-px">
          {a.tone === "bad" ? "Act now" : "Waiting"}
        </Badge>
      </div>
      {a.orders}
      <p className="mt-1.5 text-[0.8125rem] leading-snug text-muted-foreground">{a.why}</p>
      <Button asChild size="sm" variant={a.tone === "bad" ? "default" : "outline"} className="mt-3">
        <Link href={a.href}>
          {a.action}
          <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </li>
  );
}

/**
 * The order tape: today's orders measured stage by stage, read left to right. Each stage's length grows with its orders
 * and carries one amber mark per order, so the tape itself is the count; an empty stage keeps a hairline. Each stage with
 * orders opens its list.
 */
function OrderTape({ pipeline }: { pipeline: Queue[] }) {
  const total = pipeline.reduce((n, q) => n + q.count, 0);
  const columns = pipeline.map((q) => `minmax(8.5rem, ${q.count + 1}fr)`).join(" ");
  return (
    <section aria-labelledby="flow-heading" className="rounded-xl border bg-card px-5 pt-4 pb-5 shadow-panel lg:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="flow-heading" className="text-[0.9375rem] font-semibold">
          Orders in progress <span className="font-normal text-muted-foreground tabular-nums">· {total}</span>
        </h2>
        <span className="flex items-center gap-3">
          <span className="hidden text-xs text-muted-foreground sm:inline">One mark per order</span>
          <Button asChild variant="ghost" size="sm" className="-mr-2">
            <Link href="/admin/print/picking">
              <Printer aria-hidden="true" />
              Picking list
            </Link>
          </Button>
        </span>
      </div>
      <ol className="mt-3 grid grid-cols-2 gap-x-1 gap-y-5 sm:grid-cols-3 lg:[grid-template-columns:var(--cols)] lg:gap-y-0" style={{ "--cols": columns } as React.CSSProperties} aria-label="Queues in progress">
        {pipeline.map((q) => {
          const body = (
            <>
              <span className={cn("block text-[1.75rem] leading-none font-semibold tracking-[-0.02em] tabular-nums", !q.count && "text-[#b3a99e]")} data-testid={`count-${q.queue}`}>
                {q.count}
              </span>
              <span className="mt-1.5 flex items-center gap-1 text-sm font-semibold">
                {TITLES[q.queue]}
                {q.count ? <ArrowRight aria-hidden="true" className="size-3.5 opacity-60 transition-transform duration-150 group-hover:translate-x-0.5" /> : null}
              </span>
              <span className="mt-0.5 block min-h-8 text-xs leading-snug text-muted-foreground">{q.label}</span>
              {q.count ? (
                <span aria-hidden="true" className="ad-scale mt-3 block h-3 rounded-[2px] bg-tape" style={{ "--n": q.count } as React.CSSProperties} />
              ) : (
                <span aria-hidden="true" className="mt-[1.0625rem] block h-px bg-border" />
              )}
            </>
          );
          return (
            <li key={q.queue} data-queue={q.queue} data-empty={q.count === 0 ? "true" : undefined}>
              {q.count ? (
                <Link href={`/admin/orders?queue=${q.queue}`} className="group block rounded-md pr-3 text-foreground no-underline transition-opacity duration-150 hover:opacity-80">
                  {body}
                </Link>
              ) : (
                <span className="block pr-3">{body}</span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Out-of-stock SKUs and an Owner-chosen low-stock view (a view only: the system sets no low-stock level). */
function StockSection({ d, rawLow, lowError }: { d: Dashboard; rawLow: string | undefined; lowError: string | undefined }) {
  const zero = d.stock.zeroAvailable;
  return (
    <section aria-labelledby="stock-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pt-4 pb-2 lg:px-6">
        <div>
          <h2 id="stock-heading" className="scroll-mt-20 text-[0.9375rem] font-semibold">
            Stock availability
          </h2>
          <p className="text-[0.8125rem] text-muted-foreground">Active SKUs of products not archived. Available = on hand − reserved.</p>
        </div>
        <p className="text-sm">
          <span className={cn("font-semibold tabular-nums", zero.count ? "text-destructive" : "")} data-testid="zero-available">
            {zero.count}
          </span>{" "}
          {plural(zero.count, "SKU")} out of stock
        </p>
      </div>
      {zero.count === 0 ? (
        <p className="px-5 pb-4 text-sm text-muted-foreground lg:px-6">Every active SKU has at least one unit available.</p>
      ) : (
        <StockTable rows={zero.items} caption="SKUs with no units available" />
      )}
      {zero.count > zero.items.length ? (
        <p className="px-5 pt-2 text-xs text-muted-foreground lg:px-6">
          Showing {zero.items.length} of {zero.count}. Use an export for the full list.
        </p>
      ) : null}
      <form method="get" action="/admin/dashboard" className="flex flex-wrap items-end gap-x-4 gap-y-3 border-t px-5 py-4 lg:px-6">
        {/* One tap for the usual views; any other number in the field. A view only: the system sets no low-stock level. */}
        <nav aria-label="Low stock views">
          <p className="pb-1.5 text-sm font-semibold">Low stock</p>
          <ul className="flex flex-wrap gap-1.5">
            {[3, 5, 10].map((n) => (
              <li key={n}>
                <Link
                  href={`/admin/dashboard?low=${n}#stock-heading`}
                  aria-current={d.stock.low?.threshold === n ? "page" : undefined}
                  className="ad-press inline-flex h-11 items-center rounded-lg border border-[#d6d0c6] bg-card px-3 text-[0.8125rem] font-semibold text-foreground no-underline hover:border-input aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground lg:h-8"
                >
                  At most {n} available
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="space-y-1.5">
          <Label htmlFor="low" className="block">
            Other number
          </Label>
          <div className="flex gap-2">
            <Input id="low" name="low" inputMode="numeric" defaultValue={rawLow ?? ""} className="w-24" aria-describedby="low-hint" />
            <Button type="submit" variant="outline">
              Show
            </Button>
          </div>
        </div>
        <p id="low-hint" className="w-full text-xs text-muted-foreground">
          For this view only; the system sets no low-stock level.
        </p>
      </form>
      {lowError ? (
        <p role="alert" className="mx-5 mb-5 rounded-lg bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive lg:mx-6">
          {lowError}
        </p>
      ) : d.stock.low ? (
        <div className="border-t pt-4">
          <h3 className="px-5 pb-2 text-sm font-semibold lg:px-6">
            At most {d.stock.low.threshold} available: <span className="tabular-nums">{d.stock.low.count}</span>
          </h3>
          {d.stock.low.count === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground lg:px-6">No SKU matches.</p> : <StockTable rows={d.stock.low.items} caption={`SKUs with at most ${d.stock.low.threshold} available`} />}
        </div>
      ) : null}
    </section>
  );
}

/** Stock rows with the product and its variant first and the SKU second: a table from tablet width, plain rows on a phone. */
function StockTable({ rows, caption }: { rows: StockRow[]; caption: string }) {
  return (
    <>
      <ul aria-label={caption} className="divide-y border-t md:hidden">
        {rows.map((r) => (
          <li key={r.variantId}>
            <Link href={`/admin/skus/${encodeURIComponent(r.sku)}`} className="block space-y-1 px-5 py-3 text-foreground no-underline active:bg-accent">
              <span className="block font-semibold break-words" lang={r.nameEn ? undefined : "bn"}>
                {productName(r)}
              </span>
              <span className="block text-sm text-muted-foreground">
                {variantText(r)} · SKU {r.sku}
              </span>
              <span className="flex gap-4 text-sm tabular-nums">
                <span>
                  On hand <strong>{r.onHand}</strong>
                </span>
                <span>
                  Reserved <strong>{r.reserved}</strong>
                </span>
                <span>
                  Available <strong>{r.available}</strong>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Table className="hidden border-t md:table">
        <caption className="sr-only">{caption}</caption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Product</TableHead>
            <TableHead>Variant</TableHead>
            <TableHead num>On hand</TableHead>
            <TableHead num>Reserved</TableHead>
            <TableHead num>Available</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.variantId}>
              <TableCell className="font-medium" lang={r.nameEn ? undefined : "bn"}>
                {productName(r)}
              </TableCell>
              <TableCell>
                <Link href={`/admin/skus/${encodeURIComponent(r.sku)}`} className="block text-foreground no-underline hover:underline">
                  <span className="block">{variantText(r)}</span>
                  <span className="block text-xs text-muted-foreground">SKU {r.sku}</span>
                </Link>
              </TableCell>
              <TableCell num>{r.onHand}</TableCell>
              <TableCell num>{r.reserved}</TableCell>
              <TableCell num className={cn("font-semibold", r.available === 0 && "text-destructive")}>
                {r.available}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}
