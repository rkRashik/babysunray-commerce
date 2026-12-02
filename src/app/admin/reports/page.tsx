import { Printer } from "lucide-react";
import { Suspense } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { getDb } from "@/db/client";
import { cn } from "@/lib/utils";
import { roleHasPermission } from "@/modules/auth/permissions";
import type { Principal } from "@/modules/auth/principal";
import { readInventory } from "@/modules/inventory/stock-list";
import { seesFinance } from "@/modules/orders/access";
import { dhakaToday } from "@/modules/orders/rules";
import type { DateRange } from "@/modules/reports/dates";
import { COD_LIST_LIMIT, getCodReconciliation, getPeriodReport } from "@/modules/reports/summary";
import { RefreshButton } from "../_components/refresh-button";
import { AdminShell, formatTime } from "../_components/shell";
import { PageSkeleton } from "../_components/skeleton";
import { Panel } from "../_components/work-panel";
import { requireAdmin } from "../_lib/session";
import { rangePresets, readRange } from "./_components/range";
import { CodMoneySection, CodTable, CostsStockSection, KpiTiles, OrdersSection, OutstandingView } from "./_components/report-view";

export const metadata = { title: "Reports · Admin" };

// `short` is the phone's label, so all three tabs fit on one line there.
const TABS = [
  { id: "orders", label: "Orders & performance", short: "Orders" },
  { id: "cod", label: "COD & reconciliation", short: "COD" },
  { id: "inventory", label: "Inventory & costs", short: "Inventory" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const day = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const dateText = (date: string) => day.format(new Date(`${date}T00:00:00Z`));
const CHIP =
  "flex h-11 items-center rounded-full border bg-card px-3.5 text-sm font-medium whitespace-nowrap text-foreground no-underline transition-colors duration-150 hover:bg-accent aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground lg:h-9";

// Period report and COD reconciliation. Dates are Bangladesh calendar dates, both included; they are in the URL
// (no personal data), so a refresh or a printed copy shows the same figures.
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdmin("reports:read");
  const finance = seesFinance(principal);
  const query = await searchParams;
  const { range, error } = readRange(query);
  const presets = rangePresets(dhakaToday());
  const tab: Tab = TABS.find((t) => t.id === query.tab)?.id ?? "orders";
  // The COD tab is money only: refused by its address too, and nothing of it is read (ADR-0014).
  if (tab === "cod") await requireAdmin("finance:read");

  return (
    <AdminShell
      title="Reports"
      description={finance ? "Orders, money, stock and costs for the dates you choose, and the COD reconciliation with your couriers." : "Orders, fulfilment and stock for the dates you choose."}
      current="reports"
      design="new"
      actions={
        range && finance ? (
          <Button asChild variant="outline">
            <Link href={`/admin/print/cod?from=${range.from}&to=${range.to}`}>
              <Printer aria-hidden="true" />
              Printable reconciliation
            </Link>
          </Button>
        ) : null
      }
    >
      <section aria-label="Period" className="flex flex-wrap items-end gap-x-5 gap-y-3 rounded-xl border bg-card px-4 py-3 shadow-panel sm:px-5">
        <nav aria-label="Quick date ranges" className="-mx-4 min-w-0 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <ul className="flex gap-2">
            {presets.map((p) => {
              const active = range?.from === p.range.from && range?.to === p.range.to;
              return (
                <li key={p.label} className="shrink-0">
                  <Link href={`/admin/reports?from=${p.range.from}&to=${p.range.to}&tab=${tab}`} aria-current={active ? "page" : undefined} className={CHIP}>
                    {p.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        {/* From and To side by side even on a phone, Show beside them; Bangladesh calendar dates, both included. */}
        <form method="get" action="/admin/reports" className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 sm:ml-auto">
          <input type="hidden" name="tab" value={tab} />
          <div className="min-w-0 space-y-1">
            <Label htmlFor="from" className="text-xs">
              From
            </Label>
            <Input id="from" type="date" name="from" defaultValue={range?.from ?? (typeof query.from === "string" ? query.from : "")} />
          </div>
          <div className="min-w-0 space-y-1">
            <Label htmlFor="to" className="text-xs">
              To (included)
            </Label>
            <Input id="to" type="date" name="to" defaultValue={range?.to ?? (typeof query.to === "string" ? query.to : "")} />
          </div>
          <Button type="submit" variant="outline">
            Show
          </Button>
        </form>
      </section>

      {error ? (
        <p role="alert" className="rounded-lg bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive">
          {error}
        </p>
      ) : null}

      <Suspense fallback={<PageSkeleton cards={5} />}>
        <ReportBody principal={principal} range={range} tab={tab} />
      </Suspense>
    </AdminShell>
  );
}

async function ReportBody({ principal, range, tab }: { principal: Principal; range: DateRange | null; tab: Tab }) {
  const db = getDb();
  const stockNow = tab === "inventory" && roleHasPermission(principal.role, "stock:read");
  const [report, cod, inventory] = await Promise.all([
    range ? getPeriodReport(db, principal, range) : null,
    seesFinance(principal) ? getCodReconciliation(db, principal) : null,
    stockNow ? readInventory(db, principal, { filter: "all", low: 3, limit: 1 }) : null,
  ]);
  const f = report?.finance ?? null;
  const tabHref = (id: Tab) => `/admin/reports?from=${range?.from ?? ""}&to=${range?.to ?? ""}&tab=${id}`;
  return (
    <>
      {cod && !cod.outstanding.reconciled ? (
        <p role="alert" className="rounded-lg bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive">
          The COD payment entries and the orders&apos; running totals disagree. Do not rely on COD figures until this is looked into. Details are under COD &amp; reconciliation.
        </p>
      ) : null}

      {report ? (
        <Panel
          id="period"
          title={`${dateText(report.range.from)} – ${dateText(report.range.to)}`}
          aside={
            <span className="flex items-center gap-3">
              <span className="hidden text-xs text-muted-foreground md:inline">Figures as of {formatTime(report.generatedAt)}</span>
              <RefreshButton />
            </span>
          }
        >
          <div className="space-y-4 border-t px-5 py-4">
            <p className="text-xs text-muted-foreground" data-testid="report-scope">
              From {formatTime(report.start)} up to, not including, {formatTime(report.end)}.
            </p>
            <KpiTiles r={report} f={f} />
            <details className="text-sm">
              <summary className="cursor-pointer py-3 font-medium text-muted-foreground lg:py-1">What these words mean</summary>
              <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-[12rem_1fr]" data-testid="report-glossary">
                <dt className="font-semibold">Order value</dt>
                <dd className="text-muted-foreground">The total of orders placed, whatever happened to them later. It is not sales, revenue or profit.</dd>
                {f ? (
                  <>
                    <dt className="font-semibold">Expected COD</dt>
                    <dd className="text-muted-foreground">
                      The cash a confirmed order would bring if it is delivered and paid, less what is already paid. Expected is not money. It is not certain either: an order can be cancelled, refused or come back.
                    </dd>
                    <dt className="font-semibold">To collect</dt>
                    <dd className="text-muted-foreground">An order&apos;s total less the COD already collected and the advance payments you verified, once it is dispatched. A fully prepaid order has nothing to collect.</dd>
                    <dt className="font-semibold">Collected</dt>
                    <dd className="text-muted-foreground">Cash the courier took from the customer. It stays with the courier until it is settled to you or recorded as kept by the courier.</dd>
                    <dt className="font-semibold">Settled</dt>
                    <dd className="text-muted-foreground">Money the courier has paid to you.</dd>
                    <dt className="font-semibold">Kept by the courier</dt>
                    <dd className="text-muted-foreground">Fees or deductions you recorded from the courier&apos;s statements.</dd>
                    <dt className="font-semibold">Refunded</dt>
                    <dd className="text-muted-foreground">Money you paid back to customers, for returns or for advance payments on cancelled or returned orders. It is not taken off the money received.</dd>
                  </>
                ) : null}
              </dl>
            </details>
          </div>
          <nav aria-label="Report sections" className="overflow-x-auto border-t px-5">
            <ul className="flex gap-5">
              {TABS.filter((t) => cod || t.id !== "cod").map((t) => (
                <li key={t.id} className="shrink-0">
                  <Link
                    href={tabHref(t.id)}
                    aria-current={t.id === tab ? "page" : undefined}
                    className={cn(
                      "-mb-px flex h-11 items-center border-b-2 border-transparent text-sm font-medium text-muted-foreground no-underline hover:text-foreground",
                      "aria-[current=page]:border-foreground aria-[current=page]:text-foreground",
                    )}
                  >
                    <span className="sm:hidden">{t.short}</span>
                    <span className="hidden sm:inline">{t.id === "inventory" && !cod ? "Inventory" : t.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="border-t px-5 py-4">
            {tab === "orders" ? <OrdersSection r={report} f={f} charts /> : null}
            {tab === "cod" && f ? <CodMoneySection f={f} /> : null}
            {tab === "inventory" ? (
              <div className="space-y-5">
                {inventory ? (
                  <section aria-labelledby="stock-now">
                    <h3 id="stock-now" className="pb-2 text-sm font-semibold">
                      Stock now <span className="font-normal text-muted-foreground">(every size, not limited to the dates above)</span>
                    </h3>
                    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-4" data-testid="report-stock-now">
                      {(
                        [
                          ["Available to sell", inventory.totals.available, "Active sizes, less what orders hold."],
                          ["On hand", inventory.totals.onHand, "Every piece physically held."],
                          ["Reserved for orders", inventory.totals.reserved, "Held until dispatch."],
                          ["Awaiting inspection", inventory.totals.awaitingInspection, "Returned, not on hand yet."],
                        ] as const
                      ).map(([term, value, note]) => (
                        <div key={term} className="bg-card px-4 py-3">
                          <dt className="text-xs text-muted-foreground">{term}</dt>
                          <dd className="text-xl font-semibold tabular-nums">{value.toLocaleString("en-IN")}</dd>
                          <dd className="text-xs text-muted-foreground">{note}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ) : null}
                <CostsStockSection r={report} f={f} />
              </div>
            ) : null}
          </div>
        </Panel>
      ) : null}

      {cod && (tab === "cod" || !report) ? (
        <Panel id="reconciliation" title="COD reconciliation" aside={<span className="text-xs text-muted-foreground">Every date · as of {formatTime(cod.generatedAt)}</span>}>
          <div className="space-y-4 border-t px-5 py-4">
            <p className="text-sm text-muted-foreground">Every order with COD money still open, whatever its date. Delivered is not collected, and collected by the courier is not yet received by you.</p>
            <OutstandingView o={cod.outstanding} charts />
            {cod.rows.length === 0 ? <p className="text-sm text-muted-foreground">No order has COD money open.</p> : <CodTable rows={cod.rows} />}
            {cod.truncated ? <p className="text-sm">Only the oldest {COD_LIST_LIMIT} are listed; the totals above cover all of them. Use an export for the full list.</p> : null}
          </div>
        </Panel>
      ) : null}
    </>
  );
}
