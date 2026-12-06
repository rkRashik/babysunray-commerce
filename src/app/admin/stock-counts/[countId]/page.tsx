import { randomUUID } from "node:crypto";
import { Printer } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { cn } from "@/lib/utils";
import { roleHasPermission } from "@/modules/auth/permissions";
import { DomainError } from "@/modules/domain-error";
import { type CountLineView, formatCountNumber, getStockCount } from "@/modules/inventory/counts";
import { ActionForm, Checkbox, Field } from "../../_components/action-form";
import { AdminShell, formatTime, noticeFor } from "../../_components/shell";
import { Panel } from "../../_components/work-panel";
import { requireAdmin } from "../../_lib/session";
import { CountingConvention } from "../_components/convention";
import { LiveDifference } from "../_components/live-difference";
import { applyCountAction, discardCountAction, recordCountsAction } from "../actions";

export const metadata = { title: "Stock count · Admin" };

type Props = { params: Promise<{ countId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const productName = (l: CountLineView) => l.nameEn ?? l.nameBn ?? l.sku;
const sizeText = (l: CountLineView) => [l.size, l.colour].filter(Boolean).join(", ") || "No size";
const STATUS = { draft: { text: "In progress", tone: "warning" }, applied: { text: "Corrections applied", tone: "success" }, discarded: { text: "Discarded: nothing changed", tone: "neutral" } } as const;

export default async function StockCountPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("stock:read", "stock:count");
  // Applying changes stock: only a role with stock:adjust (Store Manager, Owner) sees it; the action checks it again.
  const canApply = roleHasPermission(principal.role, "stock:adjust");
  const { countId } = await params;
  const { done } = await searchParams;
  const count = await getStockCount(getDb(), countId).catch((error: unknown) => {
    if (error instanceof DomainError && (error.code === "STOCK_COUNT_NOT_FOUND" || error.code === "INVALID_INPUT")) notFound();
    throw error;
  });
  const draft = count.status === "draft";
  const counted = count.lines.filter((l) => l.counted !== null);
  const differing = counted.filter((l) => l.variance !== 0);
  const stale = counted.filter((l) => l.stale);
  const blocked = differing.filter((l) => l.counted !== null && l.counted < l.reservedNow);
  const hidden = { countId: count.id, version: String(count.version) };
  const ids = Object.fromEntries(count.lines.map((l, i) => [`id${i}`, l.variantId]));

  return (
    <AdminShell
      title={`Stock count ${formatCountNumber(count.number)}`}
      current="counts"
      design="new"
      notice={noticeFor(done)}
      breadcrumbs={[{ href: "/admin/stock-counts", label: "Stock counts" }]}
      description={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1" data-testid="count-status">
          <Badge tone={STATUS[count.status].tone}>{STATUS[count.status].text}</Badge>
          <span>
            Started {formatTime(count.createdAt)} · {count.lines.length} SKU{count.lines.length === 1 ? "" : "s"}
            {count.closedAt ? ` · ${count.status} ${formatTime(count.closedAt)}` : ""}
          </span>
        </span>
      }
      actions={
        <Button asChild variant="outline">
          <Link href={`/admin/print/stock-counts/${count.id}`}>
            <Printer aria-hidden="true" />
            {draft ? "Print count sheet" : "Print summary"}
          </Link>
        </Button>
      }
    >
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border shadow-panel sm:grid-cols-4">
        {(
          [
            ["SKUs in the count", count.lines.length],
            ["Counted", counted.length],
            ["With a difference", differing.length],
            [draft ? "To recount" : "Net correction", draft ? stale.length : signed(count.lines.reduce((n, l) => n + (l.appliedDelta ?? 0), 0))],
          ] as const
        ).map(([term, value]) => (
          <div key={term} className="bg-card px-5 py-3">
            <dt className="text-xs text-muted-foreground">{term}</dt>
            <dd className="text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      {draft ? (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Panel id="enter" title="Enter counted units" aside={<span className="text-xs text-muted-foreground">Leave a SKU empty if you did not count it</span>}>
            <ActionForm action={recordCountsAction} idempotencyKey={randomUUID()} hidden={{ ...hidden, ...ids }} submitLabel="Save counts" className="space-y-0 [&_input]:scroll-mb-36 [&>button]:sticky [&>button]:bottom-[calc(var(--ad-bar-h)+env(safe-area-inset-bottom,0px)+0.75rem)] [&>button]:z-10 [&>button]:mx-5 [&>button]:my-4 [&>button]:shadow-pop lg:[&_input]:scroll-mb-20 lg:[&>button]:bottom-4" keepsUnsaved>
              <LiveDifference>
                <ul className="divide-y border-y" aria-label="SKUs in this count">
                  {count.lines.map((l, i) => (
                    <li key={l.variantId} className="grid gap-x-4 gap-y-2 px-5 py-3 sm:grid-cols-[minmax(0,1fr)_9rem_6rem] sm:items-center" data-sku={l.sku} data-system={l.onHandNow}>
                      <div className="min-w-0 text-sm">
                        <p>
                          <span lang={l.nameEn ? undefined : "bn"} className="font-medium">
                            {productName(l)}
                          </span>
                          <span className="text-muted-foreground"> · {sizeText(l)}</span>
                        </p>
                        <Link href={`/admin/skus/${encodeURIComponent(l.sku)}`} className="font-mono text-xs text-ring underline underline-offset-2">
                          {l.sku}
                        </Link>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          System now: <strong className="font-semibold text-foreground">{l.onHandNow}</strong> on hand ({l.reservedNow} reserved, {l.onHandNow - l.reservedNow} available)
                          {l.awaitingInspection ? ` · ${l.awaitingInspection} awaiting inspection, not counted` : ""}
                        </p>
                        {l.counted !== null ? (
                          <p className={cn("text-xs", l.stale ? "font-semibold text-destructive" : "text-muted-foreground")} data-testid={`line-state-${l.sku}`}>
                            {l.stale
                              ? `Stock moved after you counted ${l.counted} (then ${l.basisOnHand} on hand, now ${l.onHandNow}). Recount and tick the box, or change the number.`
                              : `Counted ${l.counted} against ${l.basisOnHand} on hand: difference ${signed(l.variance ?? 0)}.`}
                          </p>
                        ) : null}
                      </div>
                      <div className="space-y-2">
                        <Field name={`count${i}`} label={`Counted units of ${l.sku}`} shortLabel="Counted" inputMode="numeric" defaultValue={l.counted === null ? "" : String(l.counted)} />
                        {l.stale ? <Checkbox name={`recount${i}`} label="I recounted it now" /> : null}
                      </div>
                      <p className="text-sm tabular-nums sm:text-right">
                        <span className="text-xs text-muted-foreground sm:block">Difference </span>
                        <output className="font-semibold">
                          {l.counted === null ? "—" : signed(l.counted - l.onHandNow)}
                        </output>
                      </p>
                    </li>
                  ))}
                </ul>
              </LiveDifference>
            </ActionForm>
          </Panel>

          <div className="space-y-5 lg:sticky lg:top-20">
            <Panel id="review" title="Review and apply">
              <div className="space-y-4 border-t px-5 py-4">
                <p className="text-sm" data-testid="review-summary">
                  {counted.length} of {count.lines.length} counted · {differing.length} with a difference · {stale.length} to recount.
                </p>
                {differing.length ? (
                  <ul className="space-y-1.5 text-sm" aria-label="Proposed corrections">
                    {differing.map((l) => (
                      <li key={l.variantId} className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="font-mono text-xs">{l.sku}</span>
                        <span className="tabular-nums">
                          {l.basisOnHand} → {l.counted} <strong className={cn("ml-1", (l.variance ?? 0) < 0 ? "text-destructive" : "text-success")}>{signed(l.variance ?? 0)}</strong>
                        </span>
                        {l.counted !== null && l.counted < l.reservedNow ? <strong className="basis-full text-xs text-destructive">Below the {l.reservedNow} reserved units: cannot be applied</strong> : null}
                        {l.stale ? <strong className="basis-full text-xs text-destructive">Recount first</strong> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No difference to correct yet. Save the counts first.</p>
                )}
                {canApply ? (
                  <ActionForm
                    action={applyCountAction}
                    idempotencyKey={randomUUID()}
                    hidden={hidden}
                    submitLabel="Apply corrections"
                    // Asked only when stock would change; a count without differences just closes.
                    confirm={differing.length ? `Apply ${differing.length} correction${differing.length === 1 ? "" : "s"} to stock? Each is recorded as a stock adjustment with your name and this reason.` : undefined}
                  >
                    <Field name="reason" label="Reason" maxLength={400} hint="Required when any count differs, for example “Monthly shelf count”." />
                  </ActionForm>
                ) : (
                  <p className="rounded-lg bg-muted px-4 py-3 text-sm" data-testid="apply-needs-manager">
                    When the counts are saved, ask a Store Manager or the Owner to review and apply them. Your account can count but not change stock.
                  </p>
                )}
                {blocked.length || stale.length ? <p className="text-xs text-muted-foreground">Applying is refused while a line needs a recount or is below what orders hold.</p> : null}
              </div>
              <div className="border-t px-5 py-4">
                <ActionForm action={discardCountAction} idempotencyKey={randomUUID()} hidden={hidden} submitLabel="Discard count" variant="secondary" danger confirm="Discard this count? Nothing in stock changes, and what was entered stays in the history." />
              </div>
            </Panel>
            <Panel id="how" title="How to count">
              <div className="border-t px-5 py-4">
                <CountingConvention plain />
              </div>
            </Panel>
          </div>
        </div>
      ) : (
        <Panel id="result" title={count.status === "applied" ? "Corrections applied" : "Discarded: nothing was changed"} aside={count.reason ? <span className="text-sm text-muted-foreground">Reason: {count.reason}</span> : undefined}>
          <div className="overflow-x-auto border-t">
            <table className="w-full text-sm" data-testid="count-result">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 pl-5 font-semibold">
                    SKU
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    System when counted
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Counted
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Correction
                  </th>
                  <th scope="col" className="py-2 pr-5 pl-3 text-right font-semibold">
                    On hand now
                  </th>
                </tr>
              </thead>
              <tbody>
                {count.lines.map((l) => (
                  <tr key={l.variantId} className="border-b last:border-0">
                    <td className="py-2 pr-3 pl-5">
                      <span className="font-mono text-xs">{l.sku}</span>
                      <span className="block text-xs text-muted-foreground">
                        {productName(l)} · {sizeText(l)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.basisOnHand ?? "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.counted ?? <span className="text-muted-foreground">not counted</span>}</td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums">{l.appliedDelta === null ? "—" : signed(l.appliedDelta)}</td>
                    <td className="py-2 pr-5 pl-3 text-right tabular-nums">{l.onHandNow}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </AdminShell>
  );
}
