import { PackageCheck, PackagePlus } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { CountSummary } from "@/modules/inventory/counts";
import { formatCountNumber } from "@/modules/inventory/counts";
import type { Movement, Stock, StockRow, StockState } from "@/modules/reports/dashboard";
import { formatTime } from "../../_components/shell";
import { placed } from "./work";
import { Panel, RowLink } from "../../_components/work-panel";

// Stock in the words of the product pages: on hand is every piece in the room, reserved is held for orders, available is the
// rest. "None available" was stocked before; "Never stocked" has no stock record at all, which does not say stock is expected.

export const LOW_CHOICES = [3, 5, 10];
export const DEFAULT_LOW = LOW_CHOICES[0];

const name = (r: { nameEn: string | null; nameBn: string | null }) => r.nameEn ?? r.nameBn ?? "Untitled product";
const sizeText = (r: { size: string | null; colour: string | null }) => [r.size ?? "No size", r.colour].filter(Boolean).join(", ");

const STATES: { key: StockState; label: string; none: string }[] = [
  { key: "none", label: "None available", none: "Every stocked size has at least one available" },
  { key: "low", label: "Low", none: "No size is this low" },
  { key: "never", label: "Never stocked", none: "Every active size has been stocked" },
];

export function StockPanel({ stock, chosenLow, canReceive, range, className }: { stock: Stock; chosenLow: boolean; canReceive: boolean; range: string; className?: string }) {
  const { totals } = stock;
  if (totals.activeSizes === 0)
    return (
      <Panel id="stock" title="Stock" className={className}>
        <p className="border-t px-5 py-5 text-sm text-muted-foreground">No active sizes yet</p>
      </Panel>
    );
  const first = chosenLow ? "low" : (STATES.find((s) => stock.states[s.key].count)?.key ?? "none");
  return (
    <Panel id="stock" title="Stock" link={canReceive ? { href: "/admin/never-stocked", label: "Never stocked" } : undefined} className={className}>
      <dl className="flex flex-wrap gap-x-8 gap-y-3 px-5 pb-4 text-sm" data-testid="stock-summary">
        {(
          [
            ["Available", totals.available],
            ["Reserved", totals.reserved],
            ["On hand", totals.onHand],
            ["Sizes available", `${totals.availableSizes} of ${totals.activeSizes}`],
          ] as const
        ).map(([term, value]) => (
          <div key={term}>
            <dt className="text-xs text-muted-foreground">{term}</dt>
            <dd className="text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <Tabs defaultValue={first} className="border-t">
        <div className="overflow-x-auto px-5 pt-3">
          <TabsList aria-label="Stock lists">
            {STATES.map((s) => (
              <TabsTrigger key={s.key} value={s.key}>
                {s.label}
                <span className="tabular-nums" data-testid={`stock-${s.key}`}>
                  {stock.states[s.key].count}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {STATES.map((s) => {
          const list = stock.states[s.key];
          return (
            <TabsContent key={s.key} value={s.key} className="pt-3">
              {s.key === "low" ? (
                <nav aria-label="What counts as low here" className="flex flex-wrap items-center gap-x-1 px-5 pb-2 text-xs text-muted-foreground">
                  <span className="mr-1">Show sizes with at most</span>
                  {LOW_CHOICES.map((n) => (
                    <Link
                      key={n}
                      href={`/admin/dashboard?range=${range}&low=${n}#stock`}
                      scroll={false}
                      aria-label={`At most ${n} available`}
                      aria-current={stock.low === n ? "page" : undefined}
                      className="inline-flex h-11 min-w-11 items-center justify-center rounded-md px-2 font-semibold text-muted-foreground no-underline hover:bg-accent aria-[current=page]:bg-secondary aria-[current=page]:text-foreground lg:h-7 lg:min-w-8"
                    >
                      {n}
                    </Link>
                  ))}
                  <span className="ml-1">available</span>
                </nav>
              ) : null}
              {list.items.length ? (
                <ul className="divide-y border-t">
                  {list.items.map((r) => (
                    <StockLine key={r.variantId} r={r} state={s.key} canReceive={canReceive} />
                  ))}
                </ul>
              ) : (
                <p className="border-t px-5 py-5 text-sm text-muted-foreground">{s.none}</p>
              )}
              {list.count > list.items.length ? (
                <p className="border-t px-5 py-2.5 text-xs text-muted-foreground">
                  {list.items.length} of {list.count} shown, published ones first
                </p>
              ) : null}
            </TabsContent>
          );
        })}
      </Tabs>
    </Panel>
  );
}

function StockLine({ r, state, canReceive }: { r: StockRow; state: StockState; canReceive: boolean }) {
  return (
    <li className="flex items-center gap-3 px-5 py-2">
      <span className="min-w-0 flex-1 text-sm">
        <Link href={`/admin/products/${r.productId}/variants`} prefetch={false} className="group/name flex min-h-11 flex-col justify-center text-foreground no-underline lg:min-h-0">
          <span lang={r.nameEn ? undefined : "bn"} className="font-medium break-words group-hover/name:underline">
            {name(r)}
          </span>
          <span className="text-xs text-muted-foreground">
            {sizeText(r)}
            {r.published ? "" : ", draft"}
          </span>
        </Link>
      </span>
      <span className="text-right text-sm whitespace-nowrap tabular-nums">
        <span className={cn("block font-semibold", state === "none" && r.published && "text-destructive")}>{r.available} available</span>
        <span className="block text-xs text-muted-foreground">{state === "never" ? "Never stocked" : `${r.onHand} on hand${r.reserved ? `, ${r.reserved} reserved` : ""}`}</span>
      </span>
      {canReceive ? (
        <Button asChild variant="outline" size="sm" className="max-sm:px-2.5">
          <Link href={`/admin/skus/${encodeURIComponent(r.sku)}`} aria-label={`Receive stock: ${name(r)}, ${sizeText(r)}`}>
            <PackagePlus aria-hidden="true" />
            <span className="max-sm:sr-only">Receive</span>
          </Link>
        </Button>
      ) : null}
    </li>
  );
}

const SIZES_SHOWN = 8;

/** Pieces per size over the whole catalogue: available and reserved as one bar each, the figures written beside it. */
export function StockBySize({ stock, className }: { stock: Stock; className?: string }) {
  if (stock.bySize.length === 0) return null;
  const rows = stock.bySize.slice(0, SIZES_SHOWN);
  const most = Math.max(1, ...rows.map((r) => r.onHand));
  return (
    <Panel id="by-size" title="On hand by size" className={className}>
        <div className="px-5 pb-4">
          <ul aria-label="Pieces per size" className="space-y-2.5">
            {rows.map((r) => (
              <li key={r.size ?? ""} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-x-3 text-sm">
                <span className="truncate font-medium">{r.size ?? "No size"}</span>
                <span aria-hidden="true" className="flex h-2.5 gap-0.5">
                  {r.available > 0 ? <span className="rounded-r-[3px] bg-chart-1" style={{ width: `${(r.available / most) * 100}%` }} /> : null}
                  {r.reserved > 0 ? <span className="rounded-r-[3px] bg-chart-2" style={{ width: `${(r.reserved / most) * 100}%` }} /> : null}
                </span>
                <span className="text-right whitespace-nowrap tabular-nums">
                  <span className="font-semibold">{r.onHand}</span>
                  <span className="sr-only"> on hand, {r.available} available</span>
                  {r.reserved ? <span className="text-xs text-muted-foreground"> ({r.reserved} reserved)</span> : null}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-chart-1" /> Available
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-chart-2" /> Reserved for orders
            </span>
            {stock.bySize.length > rows.length ? <span>{stock.bySize.length - rows.length} more sizes not shown</span> : null}
          </p>
        </div>
    </Panel>
  );
}

export function CountsPanel({ counts, now, className }: { counts: CountSummary[]; now: Date; className?: string }) {
  const open = counts.filter((c) => c.status === "draft");
  const last = counts.find((c) => c.status === "applied");
  return (
    <Panel id="counts" title="Stock counts" link={{ href: "/admin/stock-counts", label: "All counts" }} className={className}>
      {open.length ? (
        <ul className="divide-y border-t">
          {open.map((c) => (
            <li key={c.id}>
              <RowLink href={`/admin/stock-counts/${c.id}`}>
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-medium">{formatCountNumber(c.number)}</span>
                  <span className="block text-xs text-muted-foreground">Started {placed(c.createdAt, now)}</span>
                </span>
                <span className="text-sm whitespace-nowrap tabular-nums">
                  {c.countedLines} of {c.lines}
                </span>
              </RowLink>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4 text-sm">
          <p className="text-muted-foreground">No count in progress{last ? `. Last applied ${formatTime(last.updatedAt).replace(" (Dhaka)", "")}` : ""}</p>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/stock-counts">
              <PackageCheck aria-hidden="true" />
              Start a count
            </Link>
          </Button>
        </div>
      )}
    </Panel>
  );
}

const MOVES: Record<Movement["type"], string> = { receipt: "Received", adjustment: "Adjusted", dispatch: "Dispatched", return_restock: "Back in stock" };

export function MovementsPanel({ movements, now, className }: { movements: Movement[]; now: Date; className?: string }) {
  return (
    <Panel id="movements" title="Latest stock movements" className={className}>
      {movements.length === 0 ? (
        <p className="border-t px-5 py-5 text-sm text-muted-foreground">No stock movements yet</p>
      ) : (
        <ul className="divide-y border-t">
          {movements.map((m) => (
            <li key={m.id}>
              <RowLink href={`/admin/skus/${encodeURIComponent(m.sku)}`}>
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-medium break-words" lang={m.nameEn ? undefined : "bn"}>
                    {name(m)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {sizeText(m)}, {placed(m.createdAt, now)}
                  </span>
                </span>
                <Badge tone={m.type === "dispatch" ? "neutral" : m.quantityDelta > 0 ? "success" : "warning"}>{MOVES[m.type]}</Badge>
                <span className="min-w-9 text-right text-sm font-semibold tabular-nums">{m.quantityDelta > 0 ? `+${m.quantityDelta}` : `−${-m.quantityDelta}`}</span>
              </RowLink>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
