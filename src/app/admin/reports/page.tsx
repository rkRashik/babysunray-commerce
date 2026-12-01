import { Printer } from "lucide-react";
import { Suspense } from "react";
import Link from "next/link";
import { getDb } from "@/db/client";
import { dhakaToday } from "@/modules/orders/rules";
import type { DateRange } from "@/modules/reports/dates";
import { seesFinance } from "@/modules/orders/access";
import type { Principal } from "@/modules/auth/principal";
import { COD_LIST_LIMIT, getCodReconciliation, getPeriodReport } from "@/modules/reports/summary";
import { RefreshButton } from "../_components/refresh-button";
import { PageSkeleton } from "../_components/skeleton";
import { ScrollArea } from "../_components/scroll-area";
import { AdminShell, Section, formatTime } from "../_components/shell";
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
      wide
      actions={
        range && finance ? (
          <Link href={`/admin/print/cod?from=${range.from}&to=${range.to}`} className="of-btn of-btn-line">
            <Printer aria-hidden="true" size={18} />
            Printable reconciliation
          </Link>
        ) : null
      }
    >
      <div className="of-card space-y-3 p-4 lg:p-5">
        <nav aria-label="Quick date ranges">
          <ul className="flex flex-wrap gap-2">
            {presets.map((p) => {
              const active = range?.from === p.range.from && range?.to === p.range.to;
              return (
                <li key={p.label}>
                  <Link href={`/admin/reports?from=${p.range.from}&to=${p.range.to}&tab=${tab}`} aria-current={active ? "page" : undefined} className="of-chip">
                    {p.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        {/* From and To side by side even on a phone, Show under them; one row on a wider screen. */}
        <form method="get" action="/admin/reports" className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
          <input type="hidden" name="tab" value={tab} />
          <div className="min-w-0">
            <label htmlFor="from" className="block text-sm font-semibold">
              From
            </label>
            <input id="from" type="date" name="from" defaultValue={range?.from ?? (typeof query.from === "string" ? query.from : "")} className="of-input mt-1.5 w-full sm:w-auto" />
          </div>
          <div className="min-w-0">
            <label htmlFor="to" className="block text-sm font-semibold">
              To (included)
            </label>
            <input id="to" type="date" name="to" defaultValue={range?.to ?? (typeof query.to === "string" ? query.to : "")} className="of-input mt-1.5 w-full sm:w-auto" />
          </div>
          <button type="submit" className="of-btn of-btn-ink col-span-2 sm:col-span-1">
            Show
          </button>
          <span className="col-span-2 text-xs text-gray-600 sm:pb-3">Bangladesh dates.</span>
        </form>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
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
  const [report, cod] = await Promise.all([range ? getPeriodReport(db, principal, range) : null, seesFinance(principal) ? getCodReconciliation(db, principal) : null]);
  const f = report?.finance ?? null;
  const tabHref = (id: Tab) => `/admin/reports?from=${range?.from ?? ""}&to=${range?.to ?? ""}&tab=${id}`;
  return (
    <>
      {cod && !cod.outstanding.reconciled ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          The COD payment entries and the orders&apos; running totals disagree. Do not rely on COD figures until this is looked into. Details are under COD &amp; reconciliation.
        </p>
      ) : null}

      {report ? (
        <Section title={`${dateText(report.range.from)} – ${dateText(report.range.to)}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-gray-600" data-testid="report-scope">
              From {formatTime(report.start)} up to, not including, {formatTime(report.end)}. Figures as of {formatTime(report.generatedAt)}.
            </p>
            <RefreshButton />
          </div>
          <KpiTiles r={report} f={f} />
          <details className="text-sm">
            <summary className="cursor-pointer py-3 font-semibold lg:py-1">What these words mean</summary>
            <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-[12rem_1fr]" data-testid="report-glossary">
              <dt className="font-semibold">Order value</dt>
              <dd className="text-gray-700">The total of orders placed, whatever happened to them later. It is not sales, revenue or profit.</dd>
              {f ? <>
              <dt className="font-semibold">Expected COD</dt>
              <dd className="text-gray-700">The cash a confirmed order would bring if it is delivered and paid, less what is already paid. Expected is not money. It is not certain either: an order can be cancelled, refused or come back.</dd>
              <dt className="font-semibold">To collect</dt>
              <dd className="text-gray-700">An order&apos;s total less the COD already collected and the advance payments you verified, once it is dispatched. A fully prepaid order has nothing to collect.</dd>
              <dt className="font-semibold">Collected</dt>
              <dd className="text-gray-700">Cash the courier took from the customer. It stays with the courier until it is settled to you or recorded as kept by the courier.</dd>
              <dt className="font-semibold">Settled</dt>
              <dd className="text-gray-700">Money the courier has paid to you.</dd>
              <dt className="font-semibold">Kept by the courier</dt>
              <dd className="text-gray-700">Fees or deductions you recorded from the courier&apos;s statements.</dd>
              <dt className="font-semibold">Refunded</dt>
              <dd className="text-gray-700">Money you paid back to customers, for returns or for advance payments on cancelled or returned orders. It is not taken off the money received.</dd>
              </> : null}
            </dl>
          </details>
          <ScrollArea label="Report section tabs" fade>
          <nav aria-label="Report sections">
            <ul className="flex gap-1 border-b border-gray-300">
              {TABS.filter((t) => cod || t.id !== "cod").map((t) => (
                <li key={t.id} className="shrink-0">
                  <Link href={tabHref(t.id)} aria-current={t.id === tab ? "page" : undefined} className="of-ltab no-underline">
                    <span className="sm:hidden">{t.short}</span>
                    <span className="hidden sm:inline">{t.id === "inventory" && !cod ? "Inventory" : t.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          </ScrollArea>
          {tab === "orders" ? <OrdersSection r={report} f={f} charts /> : null}
          {tab === "cod" && f ? <CodMoneySection f={f} /> : null}
          {tab === "inventory" ? <CostsStockSection r={report} f={f} /> : null}
        </Section>
      ) : null}

      {cod && (tab === "cod" || !report) ? (
        <Section title="COD reconciliation">
          <p className="text-sm text-gray-700">
            Every order with COD money still open, whatever its date. Delivered is not collected, and collected by the courier is not yet received by you. Figures as
            of {formatTime(cod.generatedAt)}.
          </p>
          <OutstandingView o={cod.outstanding} charts />
          {cod.rows.length === 0 ? <p className="text-sm text-gray-700">No order has COD money open.</p> : <CodTable rows={cod.rows} />}
          {cod.truncated ? <p className="text-sm">Only the oldest {COD_LIST_LIMIT} are listed; the totals above cover all of them. Use an export for the full list.</p> : null}
        </Section>
      ) : null}
    </>
  );
}
