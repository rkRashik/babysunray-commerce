import { Plus, Upload } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/db/client";
import { type Permission, roleHasPermission } from "@/modules/auth/permissions";
import type { Principal } from "@/modules/auth/principal";
import { draftsInProgress, preparationOverview, requiredItems } from "@/modules/catalogue/preparation";
import { publicationRuleFor } from "@/modules/catalogue/publication";
import { listStockCounts } from "@/modules/inventory/counts";
import { readDashboard, recentMovements } from "@/modules/reports/dashboard";
import { storeSetupProgress } from "@/modules/settings/progress";
import { AutoRefresh, RefreshButton } from "../_components/refresh-button";
import { AdminShell, formatTime } from "../_components/shell";
import { requireAdmin } from "../_lib/session";
import { Drafts, Missing } from "./_components/catalogue";
import { Business, isRange, MoneyPosition, type RangeKey, RANGES } from "./_components/money";
import { CountsPanel, DEFAULT_LOW, LOW_CHOICES, MovementsPanel, StockBySize, StockPanel } from "./_components/stock";
import { alerts, Attention, LatestOrders, OnTheRoad, OrderBoard, OrdersToMove } from "./_components/work";

export const metadata = { title: "Dashboard · Admin" };

// Every role's home: how the business is doing, what needs someone, what to do next. The same parts, arranged for what each
// role does; a part is read only for a role that holds its permission (src/modules/reports/dashboard.ts).

const can = (p: Principal, permission: Permission) => roleHasPermission(p.role, permission);
const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", weekday: "long" });

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Any signed-in Admin user; each part checks its own permission before its data is read.
  const principal = await requireAdmin();
  const query = await searchParams;
  const range: RangeKey = isRange(query.range) ? query.range : "7d";
  const chosen = LOW_CHOICES.find((n) => String(n) === query.low);
  return (
    <AdminShell
      title="Dashboard"
      current="dashboard"
      design="new"
      actions={
        <>
          {principal.role === "catalogue" ? (
            <Button asChild variant="outline">
              <Link href="/admin/import">
                <Upload aria-hidden="true" />
                Import products
              </Link>
            </Button>
          ) : null}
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
        <DashboardBody principal={principal} range={range} chosenLow={chosen ?? null} />
      </Suspense>
    </AdminShell>
  );
}

function DashboardSkeleton() {
  return (
    <div role="status" aria-label="Loading the dashboard" className="space-y-5">
      <Skeleton className="h-9 w-64 rounded-lg" />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Skeleton className="h-[34rem] w-full rounded-xl" />
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
    </div>
  );
}

const TWO = "grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]";

async function DashboardBody({ principal, range, chosenLow }: { principal: Principal; range: RangeKey; chosenLow: number | null }) {
  const { role } = principal;
  const db = getDb();
  // Orders, money and stock are one snapshot; the catalogue, counts and setup lists stand on their own beside it.
  const [d, setup, overview, drafts, counts, movements] = await Promise.all([
    // Orders and Catalogue Staff may look stock up, but their dashboards have no stock part.
    readDashboard(db, principal, { days: RANGES[range].days, low: chosenLow ?? DEFAULT_LOW, parts: { stock: role !== "orders" && role !== "catalogue" } }),
    can(principal, "settings:write") ? storeSetupProgress(db, principal).catch(() => null) : null,
    can(principal, "catalog:write") ? preparationOverview(db, principal) : null,
    can(principal, "catalog:write") ? publicationRuleFor(db).then((rule) => draftsInProgress(db, principal, requiredItems(rule))) : null,
    can(principal, "stock:count") ? listStockCounts(db, 10) : null,
    role === "inventory" ? recentMovements(db, principal) : null,
  ]);
  const now = d.generatedAt;
  const found = alerts(d, { principal, now, setup, counts });
  const canReceive = can(principal, "stock:receive");
  const attention = <Attention {...found} className={role === "owner" ? undefined : "max-xl:order-first"} />;
  const stock = d.stock ? <StockPanel stock={d.stock} chosenLow={chosenLow !== null} canReceive={canReceive} range={range} /> : null;
  const bySize = d.stock ? <StockBySize stock={d.stock} /> : null;
  const catalogue = overview ? <Missing overview={overview} complete={drafts?.complete ?? null} limit={role === "catalogue" ? 10 : 4} /> : null;
  const business = d.activity ? <Business activity={d.activity} money={d.money} range={range} /> : null;
  const position = d.money ? <MoneyPosition money={d.money} /> : null;
  const steps = d.work ? <OrdersToMove work={d.work} now={now} canPrint={can(principal, "orders:write")} /> : null;
  const latest = d.work ? <LatestOrders work={d.work} now={now} /> : null;

  return (
    <div className="space-y-5">
      <AutoRefresh />
      <div className="-mt-5 flex flex-wrap items-center gap-x-1 text-[0.8125rem] text-muted-foreground">
        <span data-testid="generated-at">
          Updated {weekday.format(now)} {formatTime(now)}
        </span>
        <RefreshButton quiet />
      </div>
      {role === "orders" && d.work ? (
        <div className="grid items-start gap-5 min-[1400px]:grid-cols-[minmax(0,1fr)_22rem] min-[1400px]:grid-rows-[auto_1fr]">
          {attention}
          <div className="min-w-0 space-y-5 min-[1400px]:col-start-1 min-[1400px]:row-span-2 min-[1400px]:row-start-1">
            <OrderBoard work={d.work} now={now} canPrint={can(principal, "orders:write")} />
            {latest}
          </div>
          <OnTheRoad work={d.work} now={now} />
        </div>
      ) : role === "catalogue" ? (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_26rem]">
          <Drafts drafts={drafts?.drafts ?? []} now={now} />
          {catalogue}
        </div>
      ) : role === "inventory" ? (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="min-w-0 space-y-5">
            {stock}
            <MovementsPanel movements={movements ?? []} now={now} />
          </div>
          <div className="space-y-5">
            <CountsPanel counts={counts ?? []} now={now} />
            {bySize}
          </div>
        </div>
      ) : role === "manager" ? (
        <>
          {steps}
          <div className={TWO}>
            {latest}
            {attention}
          </div>
          <div className={`${TWO} items-start`}>
            {business}
            <div className="space-y-5">
              {position}
              {bySize}
            </div>
          </div>
          <div className={`${TWO} items-start`}>
            {stock}
            {catalogue}
          </div>
        </>
      ) : (
        <>
          {steps}
          <div className={TWO}>
            {business}
            {attention}
          </div>
          <div className={TWO}>
            {latest}
            {position}
          </div>
          <div className={`${TWO} items-start`}>
            <div className="min-w-0 space-y-5">
              {stock}
              {bySize}
            </div>
            {catalogue}
          </div>
        </>
      )}
    </div>
  );
}
