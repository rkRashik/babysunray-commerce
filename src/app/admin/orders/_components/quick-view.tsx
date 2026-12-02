"use client";

import { Phone } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { CopyButton } from "../../_components/copy-button";
import { type QuickView, orderQuickViewAction } from "../actions";
import { bdt, eventLabel, label, OrderBadge } from "./labels";

// The order list's quick view: a side panel (full width on a phone) with what is needed to decide the next step without
// leaving the list. Focus stays inside while it is open, Escape and the backdrop close it, and focus returns to the button that
// opened it. The data is fetched when it opens, by a Server Action that checks the session; nothing is kept in the address bar.
// It shows the order; changing it stays in the list's row actions and on the order's own page.

const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const orderNumber = (n: number) => `ORD-${String(n).padStart(6, "0")}`;

export function OrderQuickView() {
  const [open, setOpen] = useState(false);
  const [order, setOrder] = useState<QuickView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const show = useCallback(
    (id: string) => {
      setOrder(null);
      setError(null);
      setOpen(true);
      start(async () => {
        const answer = await orderQuickViewAction(id).catch(() => ({ error: "The order could not be loaded. Close this and try again." }));
        if ("error" in answer) setError(answer.error);
        else setOrder(answer);
      });
    },
    [start],
  );

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const trigger = (event.target as HTMLElement).closest<HTMLElement>("[data-quickview]");
      if (!trigger?.dataset.quickview) return;
      show(trigger.dataset.quickview);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [show]);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>
            <span className="sr-only">Order quick view: </span>
            {order ? orderNumber(order.number) : "Order"}
          </SheetTitle>
          <SheetDescription>{order ? `${label(order.source)}, placed ${when.format(new Date(order.createdAt))}` : "Loading the order"}</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-6" aria-busy={pending}>
          {error ? (
            <p role="alert" className="rounded-lg bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive">
              {error}
            </p>
          ) : !order ? (
            <div role="status" aria-label="Loading the order" className="space-y-3">
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <OrderBadge value={order.orderStatus} dimension="Order" />
                <OrderBadge value={order.fulfilmentStatus} dimension="Fulfilment" />
                <OrderBadge value={order.paymentStatus} dimension="Payment" />
                {order.returnStatus !== "none" ? <OrderBadge value={order.returnStatus} dimension="Return" /> : null}
              </div>
              {order.overdue ? (
                <p role="note" className="rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning">
                  <strong>Verification overdue.</strong> The 24-hour window ended {when.format(new Date(order.verificationExpiresAt))}. It can still be confirmed: stock is checked again first.
                </p>
              ) : null}
              {order.openRequest ? (
                <p role="note" className="rounded-lg bg-destructive-soft px-4 py-3 text-sm text-destructive">
                  <strong>Cancellation requested.</strong> The customer asked to cancel. Decide on the order page.
                </p>
              ) : null}
              <section aria-label="Customer" className="space-y-2">
                <h3 className="text-sm font-semibold">Customer</h3>
                <p className="text-sm">
                  {order.customerName}
                  <span className="block text-muted-foreground tabular-nums">{`${order.customerPhone.slice(0, 5)} ${order.customerPhone.slice(5)}`}</span>
                  <span className="block text-muted-foreground">{order.deliveryAddress}</span>
                  <span className="block text-muted-foreground">{order.zone}</span>
                </p>
                {order.note ? <p className="text-sm text-muted-foreground">Note: {order.note}</p> : null}
                <div className="flex flex-wrap gap-2">
                  {/* tel: opens the phone's dialler; the number is not sent anywhere or kept in the browser history. */}
                  <Button asChild variant="outline" size="sm">
                    <a href={`tel:${order.customerPhone}`} aria-label="Call the customer">
                      <Phone aria-hidden="true" />
                      Call
                    </a>
                  </Button>
                  <CopyButton value={order.customerPhone} label="phone number" />
                </div>
              </section>
              <section aria-label="Items">
                <h3 className="text-sm font-semibold">Items</h3>
                <ul className="mt-1 divide-y text-sm">
                  {order.items.map((i) => (
                    <li key={i.sku} className="flex items-start justify-between gap-3 py-2">
                      <span className="min-w-0">
                        <span className="block font-medium">{i.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {[i.size, i.colour].filter(Boolean).join(", ") || "No size or colour"} · {i.sku} · × {i.quantity}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums">{bdt(i.lineTotalPaisa)}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section aria-label="Amounts">
                <h3 className="text-sm font-semibold">Amounts</h3>
                <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm tabular-nums">
                  <dt className="text-muted-foreground">Items</dt>
                  <dd className="text-right">{bdt(order.subtotalPaisa)}</dd>
                  <dt className="text-muted-foreground">Delivery</dt>
                  <dd className="text-right">{bdt(order.deliveryChargePaisa)}</dd>
                  <dt className="font-semibold">{order.paymentMethod === "cod" ? "Total (COD)" : `Total (advance ${order.paymentMethodLabel})`}</dt>
                  <dd className="text-right font-semibold">{bdt(order.totalPaisa)}</dd>
                  {!order.finance ? (
                    <>
                      <dt className="text-muted-foreground">Still due</dt>
                      <dd className="text-right">
                        {order.dueStatus === "cancelled" ? "Not owed (cancelled)" : order.dueStatus === "returned_undelivered" ? "Not owed (came back)" : bdt(order.amountDuePaisa)}
                        {order.dueStatus === "returned_in_full" ? <span className="block text-xs text-warning">Unresolved: every item came back</span> : null}
                      </dd>
                    </>
                  ) : null}
                  {order.finance && order.paymentMethod !== "cod" ? (
                    <>
                      <dt className="text-muted-foreground">Verified as received</dt>
                      <dd className="text-right">{bdt(order.finance.advanceReceivedPaisa)}</dd>
                    </>
                  ) : null}
                  {/* The courier's three amounts once money has moved; before that one line says so. */}
                  {!order.finance ? null : order.finance.codCollectedPaisa || order.finance.codSettledPaisa || order.finance.codDeductedPaisa ? (
                    <>
                      <dt className="text-muted-foreground">Collected by courier</dt>
                      <dd className="text-right">{bdt(order.finance.codCollectedPaisa)}</dd>
                      <dt className="text-muted-foreground">Settled to you</dt>
                      <dd className="text-right">{bdt(order.finance.codSettledPaisa)}</dd>
                      <dt className="text-muted-foreground">Kept by courier</dt>
                      <dd className="text-right">{bdt(order.finance.codDeductedPaisa)}</dd>
                    </>
                  ) : (
                    <>
                      <dt className="text-muted-foreground">Collected so far</dt>
                      <dd className="text-right text-muted-foreground">Nothing yet</dd>
                    </>
                  )}
                </dl>
              </section>
              <section aria-label="Recent history">
                <h3 className="text-sm font-semibold">Recent history</h3>
                <ol className="mt-2 space-y-2 border-s-2 ps-4 text-sm text-muted-foreground">
                  {order.events.map((e, n) => (
                    <li key={`${e.event}-${n}`} className="relative flex justify-between gap-3">
                      <span aria-hidden="true" className={`absolute top-1.5 -left-[1.3rem] size-2.5 rounded-full border-2 border-card ${n === 0 ? "bg-foreground" : "bg-input"}`} />
                      <span className={n === 0 ? "text-foreground" : undefined}>{eventLabel(e.event)}</span>
                      <span className="shrink-0 tabular-nums">{when.format(new Date(e.at))}</span>
                    </li>
                  ))}
                </ol>
              </section>
            </>
          )}
        </SheetBody>
        {order ? (
          <div className="border-t px-5 py-4">
            <Button asChild className="w-full">
              <Link href={`/admin/orders/${order.id}`}>Open full order</Link>
            </Button>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
