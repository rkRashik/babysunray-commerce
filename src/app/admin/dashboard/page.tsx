import { AlertTriangle, ArrowRight, CheckCircle2, CircleX, ListChecks, type LucideIcon, PackageX, PhoneCall, Plus, Printer, SearchCheck, Truck, Wallet } from "lucide-react";
import { Suspense } from "react";
import Link from "next/link";
import { getDb } from "@/db/client";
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
import { DailyBarChart } from "../_components/bar-chart";
import { AutoRefresh, RefreshButton } from "../_components/refresh-button";
import { PageSkeleton } from "../_components/skeleton";
import { AdminShell, Section, formatTime } from "../_components/shell";
import { requireAdmin } from "../_lib/session";
import { bdt, relative, StatusPill } from "../orders/_components/labels";

export const metadata = { title: "Dashboard · Admin" };

// Every role's home. The page shows each role only what its permissions allow (the queries behind each part are run only
// for a role that may see them); every figure is read from the database as it is now, nothing is a target or estimate.
// Order counts and order values are never called sales or revenue: money counts once it is recorded as received.

const RANGES = { today: { days: 1, label: "Today" }, "7d": { days: 7, label: "Last 7 days" }, "30d": { days: 30, label: "Last 30 days" } } as const;
type RangeKey = keyof typeof RANGES;
const isRange = (v: unknown): v is RangeKey => typeof v === "string" && Object.hasOwn(RANGES, v);

// Queues where someone must act now (a call, a decision), in that order, and the permission that may act on each.
const URGENT: OrderQueue[] = ["overdue", "cancellation_requests", "payment_to_verify", "refund_due", "pending"];
// The day's order work, in the order it happens.
const PIPELINE: OrderQueue[] = ["to_pack", "to_dispatch", "in_transit", "returning", "awaiting_collection", "unsettled"];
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

type Attention = { key: string; tone: "bad" | "wait"; icon: LucideIcon; count: number; title: string; why: string; href: string; action: string; queue?: OrderQueue; orders?: React.ReactNode };

/** One thing that needs attention: what happened (count and title), why it matters, the oldest orders, and where to act. */
function AttentionRow({ a }: { a: Attention }) {
  const Icon = a.icon;
  return (
    <li className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center" data-queue={a.queue}>
      <span className="flex min-w-0 flex-1 gap-3">
        <span className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${a.tone === "bad" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`} aria-hidden="true">
          <Icon size={18} strokeWidth={2} />
        </span>
        <span className="min-w-0 space-y-0.5">
          <span className="block font-semibold">
            <span className="tabular-nums" data-testid={a.queue ? `count-${a.queue}` : undefined}>
              {a.count}
            </span>{" "}
            {a.title}
          </span>
          <span className="block text-sm text-gray-700">{a.why}</span>
          {a.orders}
        </span>
      </span>
      {/* Problems get the filled button; the rest an outline, so the eye goes to the overdue first. */}
      <Link href={a.href} className={`of-btn of-btn-sm self-start sm:self-center ${a.tone === "bad" ? "of-btn-ink" : "of-btn-line"}`}>
        {a.action}
        <ArrowRight aria-hidden="true" size={16} />
      </Link>
    </li>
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

/** Stock rows with the product and its variant first and the SKU second: a table from tablet width, plain rows on a phone. */
function StockTable({ rows, caption }: { rows: StockRow[]; caption: string }) {
  return (
    <>
      <ul aria-label={caption} className="divide-y divide-gray-200 rounded-xl border border-gray-200 md:hidden">
        {rows.map((r) => (
          <li key={r.variantId}>
            <Link href={`/admin/skus/${encodeURIComponent(r.sku)}`} className="of-row-link block space-y-1 px-4 py-3">
              <span className="of-row-title block font-semibold break-words" lang={r.nameEn ? undefined : "bn"}>
                {productName(r)}
              </span>
              <span className="block text-sm text-gray-700">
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
      <div className="hidden overflow-hidden rounded-xl border border-gray-200 md:block">
        <table className="of-table">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th scope="col">Product</th>
              <th scope="col">Variant</th>
              <th scope="col" className="num">
                On hand
              </th>
              <th scope="col" className="num">
                Reserved
              </th>
              <th scope="col" className="num">
                Available
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.variantId}>
                <td className="font-medium" lang={r.nameEn ? undefined : "bn"}>
                  {productName(r)}
                </td>
                <td>
                  <Link href={`/admin/skus/${encodeURIComponent(r.sku)}`} className="of-row-link block">
                    <span className="of-row-title block text-sm">{variantText(r)}</span>
                    <span className="block text-xs text-gray-600">SKU {r.sku}</span>
                  </Link>
                </td>
                <td className="num">{r.onHand}</td>
                <td className="num">{r.reserved}</td>
                <td className="num font-semibold">{r.available}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** One figure in a strip of figures: its name, the number, and what it does and does not include. */
function Metric({ term, value, note, testId }: { term: string; value: React.ReactNode; note: React.ReactNode; testId?: string }) {
  return (
    <div className="of-metric">
      <dt>{term}</dt>
      <dd data-testid={testId}>{value}</dd>
      <dd className="of-metric-note">{note}</dd>
    </div>
  );
}

/** A titled card for the side column. */
const Panel = Section;

const can = (p: Principal, permission: Permission) => roleHasPermission(p.role, permission);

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
      wide
      description={owner ? "Your shop at a glance: what needs you, orders, money and stock." : `What needs you today, as ${ROLE_INFO[principal.role].label}.`}
      actions={
        <>
          {can(principal, "catalog:write") ? (
            <Link href="/admin/products/new" className={`of-btn ${can(principal, "orders:write") ? "of-btn-line" : "of-btn-primary"}`}>
              <Plus aria-hidden="true" size={18} strokeWidth={2} />
              Add product
            </Link>
          ) : null}
          {can(principal, "orders:write") ? (
            <Link href="/admin/orders/new" className="of-btn of-btn-primary">
              <Plus aria-hidden="true" size={18} strokeWidth={2} />
              New order
            </Link>
          ) : null}
        </>
      }
    >
      {/* Access is checked before anything is sent; only then the figures stream in behind a placeholder. */}
      <Suspense fallback={<PageSkeleton />}>
        <DashboardBody principal={principal} rawLow={rawLow} range={range} />
      </Suspense>
    </AdminShell>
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
      icon: q.queue === "pending" ? PhoneCall : q.queue === "overdue" ? AlertTriangle : q.queue === "payment_to_verify" || q.queue === "refund_due" ? Wallet : CircleX,
      count: q.count,
      title: URGENT_TITLE[q.queue]!(q.count),
      why: WHY[q.queue]!.why,
      href: `/admin/orders?queue=${q.queue}`,
      action: WHY[q.queue]!.action,
      orders: (
        <span className="block text-sm text-gray-700">
          Oldest:{" "}
          {q.oldest.slice(0, 3).map((o, i) => (
            <span key={o.id}>
              {i ? ", " : null}
              <Link prefetch={false} href={`/admin/orders/${o.id}`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4 lg:min-h-0">
                {formatOrderNumber(o.number)}
              </Link>{" "}
              <span className="text-gray-600">({detail(q.queue, o, now)})</span>
            </span>
          ))}
        </span>
      ),
    }));
  if (d && setup && d.unconfiguredZones.length)
    attention.push({
      key: "zones",
      tone: "bad",
      icon: Truck,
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
      icon: PackageX,
      count: d.stock.zeroAvailable.count,
      title: plural(d.stock.zeroAvailable.count, "SKU") + " out of stock",
      why: "No unit is available, so customers cannot buy these sizes. Receive stock on each SKU's page when it arrives.",
      href: "#section-stock-availability",
      action: "See which",
    });
  if (canOrders && inspection)
    attention.push({
      key: "inspection",
      tone: "wait",
      icon: SearchCheck,
      count: inspection,
      title: plural(inspection, "returned unit") + " awaiting inspection",
      why: "Returned and RTO goods cannot be sold until you inspect them: pass them back into stock or keep them out.",
      href: "#section-returns-and-inspection",
      action: "See returns",
    });
  const openCounts = (counts ?? []).filter((c) => c.status === "draft");
  if (openCounts.length)
    attention.push({
      key: "counts",
      tone: "wait",
      icon: ListChecks,
      count: openCounts.length,
      title: plural(openCounts.length, "stock count") + " in progress",
      why: "Enter what you counted, then apply the count (a Manager or the Owner) or discard it. Stock changes only when a count is applied.",
      href: `/admin/stock-counts/${openCounts[0].id}`,
      action: openCounts.length === 1 ? "Open the count" : "Open the latest",
    });
  const clear = urgent.filter((q) => q.count === 0);
  const pipeline = PIPELINE.filter(mayQueue).map((k) => byQueue.get(k)!);

  // Money for the chosen days, each kind kept apart (summary.ts): received by the business is what couriers settled to you
  // and the advance payments you verified, net of verifications you undid; COD the courier collected is not yet yours.
  const m = report?.money;
  const received = m ? m.settled.amountPaisa + m.advanceReceived.amountPaisa - m.advanceReversed.amountPaisa : 0;
  const status = report?.received.byOrderStatus ?? {};
  const waiting = (status.pending_verification?.count ?? 0) + (status.verification_expired?.count ?? 0);
  const out = report?.outstanding;

  return (
    <div className="space-y-6">
      <AutoRefresh />
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">
        <span data-testid="generated-at">Updated {formatTime(now)}</span>
        <span aria-hidden="true">·</span>
        <span>Refreshes every 5 minutes while open</span>
        <RefreshButton />
      </p>

      {setupLeft.length ? (
        <Link href="/admin/onboarding" className="of-card flex items-center gap-4 px-4 py-3 hover:bg-[#fdfaf5]" data-testid="setup-card">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">
              Store setup: {essential.length - setupLeft.length} of {essential.length} essential steps done
            </span>
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-gray-200" aria-hidden="true">
              <span className="block h-full rounded-full bg-sf-sun" style={{ width: `${Math.round(((essential.length - setupLeft.length) / essential.length) * 100)}%` }} />
            </span>
            <span className="mt-1 block text-xs text-gray-600">Next: {setupLeft[0].title}</span>
          </span>
          <ArrowRight aria-hidden="true" size={18} className="shrink-0 text-gray-600" />
        </Link>
      ) : null}

      {report && m ? (
        <section aria-labelledby="business-heading" className="of-card overflow-hidden" data-testid="business-summary">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 lg:px-6">
            <h2 id="business-heading" className="text-[1.0625rem] font-bold">
              Orders and money
            </h2>
            <nav aria-label="Period">
              <ul className="flex flex-wrap gap-1.5">
                {(Object.keys(RANGES) as RangeKey[]).map((k) => (
                  <li key={k}>
                    <Link href={`/admin/dashboard?range=${k}`} aria-current={k === range ? "page" : undefined} className="of-chip" scroll={false}>
                      {RANGES[k].label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
          <dl className="of-metrics mt-4">
            <Metric
              term="Orders placed"
              testId="metric-orders"
              value={report.received.total.count}
              note={
                <>
                  {bdt(report.received.total.amountPaisa)} order value, not money received. Now: {waiting} awaiting verification, {status.cancelled?.count ?? 0} cancelled.
                </>
              }
            />
            <Metric
              term="Money received by you"
              testId="metric-received"
              value={bdt(received)}
              note={
                <>
                  COD settled by couriers {bdt(m.settled.amountPaisa)}, advance payments verified {bdt(m.advanceReceived.amountPaisa - m.advanceReversed.amountPaisa)}.
                </>
              }
            />
            <Metric term="COD collected by couriers" testId="metric-collected" value={bdt(m.collected.amountPaisa)} note="Collected from customers; yours once the courier settles it." />
            <Metric
              term="Refunds paid"
              testId="metric-refunds"
              value={bdt(m.refunded.amountPaisa + m.advanceRefunded.amountPaisa)}
              note={
                <>
                  Return refunds {bdt(m.refunded.amountPaisa)}, advance refunds {bdt(m.advanceRefunded.amountPaisa)}.
                </>
              }
            />
          </dl>
          {daily ? (
            <div className="grid gap-6 border-t border-gray-200 px-5 py-5 lg:grid-cols-2 lg:px-6">
              <DailyBarChart title="Orders placed per day" testId="chart-orders" integer points={daily.map((x) => ({ date: x.date, value: x.ordersPlaced }))} format={(n) => String(n)} />
              <DailyBarChart
                title="Money received by you per day"
                testId="chart-received"
                points={daily.map((x) => ({ date: x.date, value: x.receivedPaisa }))}
                format={bdt}
                axisFormat={(p) => (p >= 100_000_00 ? `৳${Math.round(p / 100_000_00)}L` : p >= 100_000 ? `৳${Math.round(p / 100_000)}k` : `৳${Math.round(p / 100)}`)}
              />
            </div>
          ) : (
            <p className="border-t border-gray-200 px-5 py-3 text-sm text-gray-600 lg:px-6">Choose 7 or 30 days to see the figures day by day.</p>
          )}
          <p className="border-t border-gray-200 bg-[#fbf8f3] px-5 py-2.5 text-xs text-gray-600 lg:px-6">
            Orders by when they were placed (Dhaka time); money by the date you recorded for it. No profit or cost of goods is recorded, so none is shown.{" "}
            <Link href="/admin/reports" className="font-semibold text-gray-800 underline underline-offset-4">
              Full report
            </Link>
          </p>
        </section>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          {canOrders || attention.length ? (
            <Section title="Needs attention">
              {attention.length ? (
                <ul className="divide-y divide-gray-200" aria-label="Things that need you">
                  {attention.map((a) => (
                    <AttentionRow key={a.key} a={a} />
                  ))}
                </ul>
              ) : (
                <p className="flex items-center gap-2 text-sm text-gray-700">
                  <CheckCircle2 aria-hidden="true" size={18} className="text-green-700" />
                  Nothing needs you right now.
                </p>
              )}
              {clear.length ? (
                <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t border-gray-200 pt-3 text-sm text-gray-600" aria-label="Also checked, nothing waiting">
                  {clear.map((q) => (
                    <li key={q.queue} data-queue={q.queue} title={q.label}>
                      {TITLES[q.queue]}{" "}
                      <span className="font-semibold tabular-nums text-gray-500" data-testid={`count-${q.queue}`}>
                        {q.count}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Section>
          ) : null}

          {pipeline.length ? (
            <section aria-labelledby="flow-heading" className="of-card overflow-hidden">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pt-5 lg:px-6">
                <h2 id="flow-heading" className="text-[1.0625rem] font-bold">
                  Orders in progress
                </h2>
                <Link href="/admin/print/picking" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline lg:min-h-0">
                  <Printer aria-hidden="true" size={16} />
                  Picking list
                </Link>
              </div>
              <ul className="of-pipeline mt-4" aria-label="Queues in progress">
                {pipeline.map((q) => (
                  <li key={q.queue} data-queue={q.queue} data-empty={q.count === 0 ? "true" : undefined}>
                    {q.count ? (
                      <Link href={`/admin/orders?queue=${q.queue}`} className="of-pipeline-cell">
                        <span className="of-pipeline-n" data-testid={`count-${q.queue}`}>
                          {q.count}
                        </span>
                        <span className="of-pipeline-title">
                          {TITLES[q.queue]}
                          <ArrowRight aria-hidden="true" size={14} />
                        </span>
                        <span className="of-pipeline-note">{q.label}</span>
                      </Link>
                    ) : (
                      <span className="of-pipeline-cell">
                        <span className="of-pipeline-n" data-testid={`count-${q.queue}`}>
                          0
                        </span>
                        <span className="of-pipeline-title">{TITLES[q.queue]}</span>
                        <span className="of-pipeline-note">{q.label}</span>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {recent ? (
            <Section
              title="Latest orders"
              action={
                <Link href="/admin/orders" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline lg:min-h-0">
                  All orders
                  <ArrowRight aria-hidden="true" size={15} />
                </Link>
              }
            >
              {recent.items.length === 0 ? (
                <p className="text-sm text-gray-700">No orders yet. Orders placed in the shop or entered here with New order appear first in this list.</p>
              ) : (
                <ul className="divide-y divide-gray-200" data-testid="latest-orders">
                  {recent.items.map((o) => (
                    <li key={o.id}>
                      <Link href={`/admin/orders/${o.id}`} prefetch={false} className="of-row-link flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                        <span className="of-row-title min-w-[7.5rem] font-semibold tabular-nums">{formatOrderNumber(o.number)}</span>
                        <span className="text-sm text-gray-600">{placed(o.createdAt, now)}</span>
                        <span className="flex flex-1 flex-wrap gap-1.5">
                          <StatusPill value={o.orderStatus} />
                          {o.orderStatus === "confirmed" ? <StatusPill value={o.fulfilmentStatus} /> : null}
                        </span>
                        <span className="ml-auto font-semibold tabular-nums">{bdt(o.totalPaisa)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          ) : null}
        </div>

        <aside aria-label="Summary" className="space-y-6">
          {out ? (
            <Panel title="Money not yet with you" action={<span className="of-pill" data-tone={out.reconciled ? "ok" : "bad"} data-testid="dashboard-reconciled">{out.reconciled ? "Records agree" : "Check records"}</span>}>
              <dl className="divide-y divide-gray-200 text-sm" data-testid="money-outstanding">
                {(
                  [
                    ["Held by couriers", out.heldByCourier, "Collected, not yet settled to you or recorded as a fee."],
                    ["COD to collect", out.awaitingCollection, "Dispatched or delivered, not yet collected."],
                    ["Expected COD, not dispatched", out.verifiedNotDispatched, "Confirmed orders still with you."],
                    ["Advance refunds due", out.advanceRefundDue, "Verified advance money on cancelled or returned orders."],
                  ] as const
                ).map(([term, b, note]) => (
                  <div key={term} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <dt>
                      <span className="font-medium">{term}</span>
                      <span className="block text-xs text-gray-600">
                        {note} {b.count ? `${b.count} ${plural(b.count, "order")}.` : ""}
                      </span>
                    </dt>
                    <dd className="font-semibold whitespace-nowrap tabular-nums">{bdt(b.amountPaisa)}</dd>
                  </div>
                ))}
              </dl>
              <Link href="/admin/reports?tab=cod" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline lg:min-h-0">
                COD reconciliation
                <ArrowRight aria-hidden="true" size={15} />
              </Link>
            </Panel>
          ) : null}

          {catalogue ? (
            <Panel
              title="Catalogue"
              action={
                <Link href="/admin/catalogue-preparation" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline lg:min-h-0">
                  Checklist
                  <ArrowRight aria-hidden="true" size={15} />
                </Link>
              }
            >
              <dl className="grid grid-cols-2 gap-3" data-testid="catalogue-summary">
                <div className="rounded-xl bg-[var(--color-sf-mist)] px-3 py-2">
                  <dt className="text-xs text-gray-600">Published</dt>
                  <dd className="text-xl font-bold tabular-nums">{catalogue.published}</dd>
                </div>
                <div className="rounded-xl bg-[var(--color-sf-mist)] px-3 py-2">
                  <dt className="text-xs text-gray-600">Drafts</dt>
                  <dd className="text-xl font-bold tabular-nums">{catalogue.drafts}</dd>
                </div>
              </dl>
              {catalogue.drafts ? (
                <ul className="space-y-1 text-sm">
                  {READINESS_ITEMS.filter((i) => catalogue.unmet[i.id] > 0)
                    .sort((a, b) => catalogue.unmet[b.id] - catalogue.unmet[a.id])
                    .slice(0, 4)
                    .map((i) => (
                      <li key={i.id}>
                        <Link href={`/admin?status=draft&missing=${i.id}`} className="of-row-link flex min-h-11 items-center justify-between gap-3 lg:min-h-8">
                          <span className="of-row-title">{i.label}</span>
                          <span className="shrink-0 text-gray-600 tabular-nums">
                            {catalogue.unmet[i.id]} {plural(catalogue.unmet[i.id], "draft")}
                          </span>
                        </Link>
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="text-sm text-gray-700">No drafts waiting.</p>
              )}
            </Panel>
          ) : null}

          {d && canStock ? (
            <Panel
              title="Stock"
              action={
                <Link href="#section-stock-availability" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline lg:min-h-0">
                  Details
                  <ArrowRight aria-hidden="true" size={15} />
                </Link>
              }
            >
              <p className="text-sm">
                <span className={`text-xl font-bold tabular-nums ${d.stock.zeroAvailable.count ? "text-red-800" : ""}`}>{d.stock.zeroAvailable.count}</span>{" "}
                {plural(d.stock.zeroAvailable.count, "SKU")} out of stock
              </p>
              {can(principal, "stock:count") ? (
                <Link href="/admin/stock-counts" className="of-btn of-btn-line of-btn-sm w-full">
                  Stock counts
                </Link>
              ) : null}
            </Panel>
          ) : null}
        </aside>
      </div>

      {d && canOrders && returnsOpen > 0 ? (
        <Section title="Returns and inspection">
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="of-stat">
              <dt>Return requested, parcel not received</dt>
              <dd>{d.returns.awaitingParcel}</dd>
            </div>
            <div className="of-stat">
              <dt>Received, decision pending</dt>
              <dd>{d.returns.awaitingDecision}</dd>
            </div>
            <div className="of-stat">
              <dt>Approved, refund or completion pending</dt>
              <dd>{d.returns.approvedOpen}</dd>
            </div>
          </dl>
          {(["return", "rto"] as const).map((source) => {
            const q = d.quarantine[source];
            return (
              <div key={source} data-quarantine={source}>
                <h3 className="text-sm font-medium">
                  {source === "return" ? "Returned goods awaiting inspection" : "RTO goods awaiting inspection"}: <span className="tabular-nums">{q.units}</span> {plural(q.units, "unit")} in{" "}
                  <span className="tabular-nums">{q.count}</span> {plural(q.count, "line")}
                  {q.count ? <span className="font-normal text-gray-600"> (not sellable until inspected)</span> : null}
                </h3>
                {q.count ? (
                  <ul className="mt-1 space-y-1 text-sm">
                    {q.oldest.map((item) => (
                      <li key={item.id}>
                        <Link href={`/admin/orders/${item.orderId}`} className="underline">
                          {formatOrderNumber(item.orderNumber)}
                        </Link>{" "}
                        · {item.sku} × {item.quantity} · received {formatTime(item.receivedAt)}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </Section>
      ) : null}

      {d && canStock ? (
        <Section title="Stock availability">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold">
              Out of stock: <span className="tabular-nums" data-testid="zero-available">{d.stock.zeroAvailable.count}</span> {plural(d.stock.zeroAvailable.count, "SKU")}
            </h3>
            <p className="text-xs text-gray-600">Active SKUs of products not archived. Available = on hand − reserved.</p>
          </div>
          {d.stock.zeroAvailable.count === 0 ? (
            <p className="text-sm text-gray-700">Every active SKU has at least one unit available.</p>
          ) : (
            <StockTable rows={d.stock.zeroAvailable.items} caption="SKUs with no units available" />
          )}
          {d.stock.zeroAvailable.count > d.stock.zeroAvailable.items.length ? (
            <p className="text-xs text-gray-600">
              Showing {d.stock.zeroAvailable.items.length} of {d.stock.zeroAvailable.count}. Use an export for the full list.
            </p>
          ) : null}
          <form method="get" action="/admin/dashboard" className="flex flex-wrap items-end gap-x-4 gap-y-3 border-t border-gray-200 pt-4">
            {/* One tap for the usual views; any other number in the field. A view only: the system sets no low-stock level. */}
            <nav aria-label="Low stock views">
              <p className="pb-1.5 text-sm font-semibold">Low stock</p>
              <ul className="flex flex-wrap gap-2">
                {[3, 5, 10].map((n) => (
                  <li key={n}>
                    <Link href={`/admin/dashboard?low=${n}#section-stock-availability`} aria-current={d.stock.low?.threshold === n ? "page" : undefined} className="of-chip">
                      At most {n} available
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <div>
              <label htmlFor="low" className="block pb-1.5 text-sm font-semibold">
                Other number
              </label>
              <div className="flex gap-2">
                <input id="low" name="low" inputMode="numeric" defaultValue={rawLow ?? ""} className="of-input w-24" aria-describedby="low-hint" />
                <button type="submit" className="of-btn of-btn-line of-btn-sm">
                  Show
                </button>
              </div>
            </div>
            <p id="low-hint" className="w-full text-xs text-gray-600">
              For this view only; the system sets no low-stock level.
            </p>
          </form>
          {lowError ? (
            <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
              {lowError}
            </p>
          ) : d.stock.low ? (
            <>
              <h3 className="text-sm font-semibold">
                At most {d.stock.low.threshold} available: <span className="tabular-nums">{d.stock.low.count}</span>
              </h3>
              {d.stock.low.count === 0 ? <p className="text-sm text-gray-700">No SKU matches.</p> : <StockTable rows={d.stock.low.items} caption={`SKUs with at most ${d.stock.low.threshold} available`} />}
            </>
          ) : null}
        </Section>
      ) : null}
    </div>
  );
}
