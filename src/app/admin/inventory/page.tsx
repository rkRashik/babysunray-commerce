import { ClipboardList, Search } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { getDb } from "@/db/client";
import { cn } from "@/lib/utils";
import { roleHasPermission } from "@/modules/auth/permissions";
import { DomainError } from "@/modules/domain-error";
import { isStockFilter, readInventory, type StockFilter } from "@/modules/inventory/stock-list";
import { AutoFilterForm } from "../_components/auto-submit";
import { AdminShell, productTitle } from "../_components/shell";
import { requireAdmin } from "../_lib/session";
import { DEFAULT_LOW, LOW_CHOICES } from "../dashboard/_components/stock";
import { type Group, InventoryList } from "./inventory-list";

export const metadata = { title: "Inventory · Admin" };

// Every size's stock in one place, product by product, in the words of the product pages. The filters are views of the same
// rows; the low-stock line (3, 5 or 10) is a view, not a rule. Receiving goes through the same ledger receipt as everywhere else.
const FILTERS: { key: StockFilter; label: string }[] = [
  { key: "all", label: "All sizes" },
  { key: "low", label: "Low" },
  { key: "none", label: "None available" },
  { key: "never", label: "Never stocked" },
  { key: "inspection", label: "Awaiting inspection" },
  { key: "inactive", label: "Not for sale" },
];

export default async function InventoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdmin("stock:read");
  const query = await searchParams;
  const filter: StockFilter = isStockFilter(query.state) ? query.state : "all";
  const low = LOW_CHOICES.find((n) => String(n) === query.low) ?? DEFAULT_LOW;
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const canReceive = roleHasPermission(principal.role, "stock:receive");
  const canCount = roleHasPermission(principal.role, "stock:count");
  const data = await readInventory(getDb(), principal, { q, filter, low }).catch((e: unknown) => {
    if (!(e instanceof DomainError)) throw e;
    return null;
  });
  const error = data ? null : "Search with letters, digits or a SKU.";
  const groups: Group[] = [];
  for (const r of data?.rows ?? []) {
    const last = groups.at(-1);
    if (last?.productId === r.productId) last.rows.push(r);
    else groups.push({ productId: r.productId, ...productTitle({ nameEn: r.nameEn, nameBn: r.nameBn, slug: r.slug }), status: r.productStatus, rows: [r] });
  }
  const href = (f: StockFilter, n = low) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (f !== "all") params.set("state", f);
    if (n !== DEFAULT_LOW) params.set("low", String(n));
    return params.size ? `/admin/inventory?${params}` : "/admin/inventory";
  };
  const totals = data?.totals;

  return (
    <AdminShell
      title="Inventory"
      current="inventory"
      design="new"
      actions={
        canCount ? (
          <Button asChild variant="outline">
            <Link href="/admin/stock-counts">
              <ClipboardList aria-hidden="true" />
              Stock counts
            </Link>
          </Button>
        ) : null
      }
    >
      {totals ? (
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border shadow-panel sm:grid-cols-4" data-testid="inventory-totals">
          {(
            [
              ["Available to sell", totals.available, "Active sizes, less what orders hold"],
              ["On hand", totals.onHand, "Every piece in the room"],
              ["Reserved for orders", totals.reserved, "Held until dispatch"],
              ["Awaiting inspection", totals.awaitingInspection, "Returned, not on hand yet"],
            ] as const
          ).map(([term, value, note], i) => (
            <div key={term} className="bg-card px-5 py-4">
              <dt className="text-xs text-muted-foreground">{term}</dt>
              <dd className={cn("font-semibold tabular-nums", i === 0 ? "text-[1.75rem] leading-tight" : "text-xl leading-snug")}>{value.toLocaleString("en-IN")}</dd>
              <dd className="text-xs text-muted-foreground">{note}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <section aria-label="Stock list" className="min-w-0 rounded-xl border bg-card shadow-panel">
        <div className="space-y-3 border-b px-4 py-4 sm:px-5">
          <AutoFilterForm action="/admin/inventory" ariaLabel="Find stock" className="flex flex-wrap items-end gap-3">
            {filter !== "all" ? <input type="hidden" name="state" value={filter} /> : null}
            <div className="min-w-0 flex-1 basis-64 space-y-1.5">
              <Label htmlFor="inventory-q">Search stock</Label>
              <div className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="inventory-q" name="q" type="search" defaultValue={q} maxLength={100} autoComplete="off" className="pl-9" placeholder="Product name or SKU" />
              </div>
            </div>
            <div className="w-36 space-y-1.5">
              <Label htmlFor="inventory-low">Low means</Label>
              <NativeSelect id="inventory-low" name="low" defaultValue={String(low)}>
                {LOW_CHOICES.map((n) => (
                  <option key={n} value={n}>
                    {n} or fewer
                  </option>
                ))}
              </NativeSelect>
            </div>
          </AutoFilterForm>
          <nav aria-label="Stock states" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <ul className="flex gap-2">
              {FILTERS.map((f) => (
                <li key={f.key} className="shrink-0">
                  <Link
                    href={href(f.key)}
                    aria-current={filter === f.key ? "page" : undefined}
                    className="flex h-11 items-center gap-2 rounded-full border bg-card px-3.5 text-sm font-medium whitespace-nowrap text-foreground no-underline transition-colors duration-150 hover:bg-accent aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground lg:h-9"
                  >
                    {f.label}
                    {data ? (
                      <span className="text-xs tabular-nums opacity-75" aria-label={`, ${data.counts[f.key]} size${data.counts[f.key] === 1 ? "" : "s"}`}>
                        {data.counts[f.key]}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        {error ? (
          <p role="alert" className="m-5 rounded-lg bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive">
            {error}
          </p>
        ) : groups.length === 0 ? (
          <p role="status" className="px-5 py-12 text-center text-sm text-muted-foreground">
            {filter !== "all" ? "No size is in this state now." : q ? "No size matches that search." : "No sizes yet. Sizes are added on a product's Sizes and stock page."}
          </p>
        ) : (
          <InventoryList groups={groups} userId={principal.userId} canReceive={canReceive} />
        )}
        {data?.truncated ? (
          <p role="status" data-testid="inventory-truncated" className="border-t bg-warning-soft px-5 py-3 text-sm">
            Showing the first {data.rows.length.toLocaleString("en-IN")} of {data.counts[filter].toLocaleString("en-IN")} sizes. The figures and counts above cover all of
            them. Search or choose a state to find the others.
          </p>
        ) : null}
      </section>
    </AdminShell>
  );
}
