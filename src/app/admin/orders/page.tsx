import { randomUUID } from "node:crypto";
import { Eye, Plus, Printer, X } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { productCursorCodec } from "@/api/v1/schemas";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { cn } from "@/lib/utils";
import { roleHasPermission } from "@/modules/auth/permissions";
import { readAuthSettings } from "@/modules/auth/settings";
import { DomainError } from "@/modules/domain-error";
import { type OrderRow, queuePermission, readOrders, readQueueCounts, visibleQueues } from "@/modules/orders/access";
import { classifyOrderSearch, isOrderQueue, type OrderQueue } from "@/modules/orders/queries";
import { formatOrderNumber, type OrderStatus, verificationOverdue } from "@/modules/orders/rules";
import { ActionForm } from "../_components/action-form";
import { AdminShell, noticeFor } from "../_components/shell";
import { requireAdmin } from "../_lib/session";
import { clearOrderSearchAction, orderTransitionAction } from "./actions";
import { openSearch, SEARCH_COOKIE } from "./_lib/search-cookie";
import { BulkBar } from "./_components/bulk-bar";
import { bdt, label, overdueBy, relative } from "./_components/labels";
import { OrderFilters } from "./_components/order-filters";
import { OrderQuickView } from "./_components/quick-view";
import { StateBadges } from "./_components/state-badges";

export const metadata = { title: "Orders · Admin" };

const STATUSES: OrderStatus[] = ["pending_verification", "verification_expired", "confirmed", "cancelled", "closed"];
const STATUS_LABELS: Record<OrderStatus, string> = {
  pending_verification: "Pending verification",
  verification_expired: "Verification expired",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  closed: "Closed",
};

// The queues, grouped by the work they serve and in the order it happens. "Needs attention" is a filter, not a queue. The money
// queues are listed only for a role that may open them (the page refuses them by address too).
type Chip = { label: string; queue?: OrderQueue; attention?: true; alarm?: true };
const GROUPS: { title: string; chips: Chip[] }[] = [
  { title: "Overview", chips: [{ label: "All orders" }, { label: "Needs attention", attention: true, alarm: true }] },
  {
    title: "Order work",
    chips: [
      { label: "To verify", queue: "pending" },
      { label: "To pack", queue: "to_pack" },
      { label: "To dispatch", queue: "to_dispatch" },
      { label: "In transit", queue: "in_transit" },
      { label: "Returning (RTO)", queue: "returning" },
    ],
  },
  {
    title: "Money",
    chips: [
      { label: "COD to collect", queue: "awaiting_collection" },
      { label: "Payments to verify", queue: "payment_to_verify", alarm: true },
      { label: "Not settled", queue: "unsettled" },
      // An exception, so listed only while there is one (or its list is open).
      { label: "Closed, not collected", queue: "closed_unpaid", alarm: true },
      { label: "Refunds due", queue: "refund_due", alarm: true },
    ],
  },
];
const QUEUE_TITLES: Record<OrderQueue, string> = {
  pending: "Waiting for verification",
  overdue: "Past the 24-hour verification window",
  to_pack: "Confirmed, to pack",
  to_dispatch: "Packed, to dispatch",
  in_transit: "Dispatched, awaiting delivery",
  cancellation_requests: "Cancellation requests to review",
  returning: "Returning to sender (RTO)",
  awaiting_collection: "Dispatched or delivered, money still to collect",
  unsettled: "Collected, not fully settled to you",
  closed_unpaid: "Closed with money still to collect: open each order and record what really arrived",
  payment_to_verify: "Advance payment references to verify",
  refund_due: "Cancelled or returned with advance money to refund",
};
const PAGE_SIZE = 25;

type Filters = { status?: OrderStatus; attention?: boolean; queue?: OrderQueue; number?: string; search?: boolean; from?: string; to?: string; cursor?: string };
const href = (f: Filters) => {
  const query = new URLSearchParams();
  if (f.status) query.set("status", f.status);
  if (f.attention) query.set("attention", "true");
  if (f.queue) query.set("queue", f.queue);
  if (f.number) query.set("number", f.number);
  if (f.search) query.set("search", "1");
  if (f.from) query.set("from", f.from);
  if (f.to) query.set("to", f.to);
  if (f.cursor) query.set("cursor", f.cursor);
  return query.size ? `/admin/orders?${query}` : "/admin/orders";
};

const placedAt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const longDate = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const dateText = (iso: string) => longDate.format(new Date(`${iso}T00:00:00Z`));
const phoneText = (phone: string) => `${phone.slice(0, 5)} ${phone.slice(5)}`;
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

type Row = OrderRow;
const isBulk = (step: Step) => step.kind === "action" && (step.action === "pack" || step.action === "dispatch");
type Step =
  | { kind: "action"; action: "confirm" | "pack" | "dispatch" | "deliver"; label: string; confirm?: string }
  | { kind: "link"; label: string };

const CONFIRM_TEXT = "Confirm this order? Only do this after you have verified it with the customer.";
const DELIVERY_TEXT =
  "Record this order as delivered? This is your own record: no courier system has confirmed it. It starts the 7-day return window. Money collected and settled is recorded separately.";
const OVERDUE_TEXT =
  "Confirm this order now? The 24-hour verification window has passed: stock is checked again and the confirmation is refused if there is not enough. Confirm only after you have verified this order with the customer.";

/** The next step for an order, taken from the list when it is one press; anything needing a decision opens the order. */
function nextStep(o: Row, now: Date, canWrite: boolean): Step {
  if (!canWrite) return { kind: "link", label: "Open" };
  if (o.orderStatus === "pending_verification" || o.orderStatus === "verification_expired") {
    return { kind: "action", action: "confirm", label: "Confirm", confirm: verificationOverdue(o, now) ? OVERDUE_TEXT : CONFIRM_TEXT };
  }
  if (o.openRequest) return { kind: "link", label: "Review request" };
  if (o.orderStatus === "confirmed" && o.fulfilmentStatus === "unfulfilled") return { kind: "action", action: "pack", label: "Mark packed" };
  if (o.orderStatus === "confirmed" && o.fulfilmentStatus === "packed" && o.paymentMethod !== "cod" && o.amountDuePaisa > 0) return { kind: "link", label: "Verify payment" };
  if (o.orderStatus === "confirmed" && o.fulfilmentStatus === "packed")
    return { kind: "action", action: "dispatch", label: "Dispatch", confirm: "Dispatch this order? Its stock is deducted and it can no longer be cancelled." };
  if (o.orderStatus === "confirmed" && o.fulfilmentStatus === "dispatched") return { kind: "action", action: "deliver", label: "Record delivery", confirm: DELIVERY_TEXT };
  return { kind: "link", label: "Open" };
}

/** What makes an order stand out, in words: a deadline, a customer's request, money left behind on a closed order. */
function Exception({ order, now }: { order: Row; now: Date }) {
  const line = (tone: "bad" | "wait", text: string) => <span className={cn("block text-xs font-semibold whitespace-nowrap", tone === "bad" ? "text-destructive" : "text-warning")}>{text}</span>;
  if (verificationOverdue(order, now)) return line("bad", `Overdue by ${overdueBy(order.verificationExpiresAt, now)}`);
  if (order.orderStatus === "pending_verification") return line("wait", `Verify ${relative(order.verificationExpiresAt, now)}`);
  if (order.openRequest) return line("bad", "Cancellation requested");
  if (order.dueStatus === "returned_in_full") return line("bad", "Every item returned, money unresolved");
  if (order.orderStatus === "closed" && order.toCollectPaisa > 0) return line("bad", "Closed before it was paid");
  return null;
}

function QuickAction({ order, step, returnTo, idempotencyKey }: { order: Row; step: Step; returnTo: string; idempotencyKey: string }) {
  if (step.kind === "link")
    return (
      <Button asChild size="sm" variant="outline">
        <Link prefetch={false} href={`/admin/orders/${order.id}`} aria-label={`${step.label}: ${formatOrderNumber(order.number)}`}>
          {step.label}
        </Link>
      </Button>
    );
  return (
    <ActionForm
      action={orderTransitionAction}
      idempotencyKey={idempotencyKey}
      hidden={{ orderId: order.id, version: String(order.version), action: step.action, returnTo }}
      submitLabel={step.label}
      confirm={step.confirm}
      variant={step.action === "confirm" ? "secondary" : "primary"}
      compact
    />
  );
}

function QuickViewButton({ order, className }: { order: Row; className?: string }) {
  return (
    <Button type="button" variant="ghost" size="icon-sm" data-quickview={order.id} aria-label={`Quick view ${formatOrderNumber(order.number)}`} title="Quick view" className={cn("text-muted-foreground", className)}>
      <Eye aria-hidden="true" />
    </Button>
  );
}

// Orders newest first. Filters live in the URL. A name or phone search lives in a sealed HttpOnly cookie (actions.ts,
// _lib/search-cookie.ts), so no customer's name or phone number ever appears in a URL, a request log line or the browser history.
export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdmin("orders:read");
  const canWrite = roleHasPermission(principal.role, "orders:write");
  const query = await searchParams;
  const status = STATUSES.find((s) => s === query.status);
  const attention = query.attention === "true";
  const queue = isOrderQueue(query.queue) ? query.queue : undefined;
  // A queue about money is refused like any page this role may not open, not only left without a link.
  if (queue) await requireAdmin(queuePermission(queue));
  const number = typeof query.number === "string" ? query.number.trim() : "";
  const from = isDate(query.from) ? query.from : undefined;
  const to = isDate(query.to) ? query.to : undefined;
  const cursor = typeof query.cursor === "string" ? query.cursor : undefined;
  const after = cursor ? (productCursorCodec.decode(cursor) ?? undefined) : undefined;
  const term = query.search === "1" ? (openSearch((await cookies()).get(SEARCH_COOKIE)?.value, principal.userId, readAuthSettings(process.env).secret) ?? "") : "";
  const search = term ? classifyOrderSearch(term) : null;
  const filters: Filters = { status, attention, queue, number: number || undefined, search: Boolean(term), from, to };
  const db = getDb();
  let error: string | undefined;
  let hint: string | undefined;
  let page: Awaited<ReturnType<typeof readOrders>> = { items: [], hasMore: false };
  const counting = readQueueCounts(db, principal);
  if (query.search === "1" && !term) {
    error = "That search has expired. Search again.";
  } else if (term && !search && /^[0-9+\s-]{1,15}$/.test(term) && term.replace(/\D/g, "").length < 11) {
    // Part of a phone number while it is still being typed (the list searches as you type): a calm hint, not an error.
    // Only a whole number is searched; a partial one would scan every order's phone.
    hint = "Keep typing: a phone number is found once all 11 digits are in (01XXXXXXXXX). Or search an order number or a name.";
  } else if (term && !search) {
    error = "Search with an order number (ORD-000042 or 42), a mobile number (01XXXXXXXXX) or at least two letters of the customer's name.";
  } else {
    try {
      page = await readOrders(db, principal, { limit: PAGE_SIZE, status, attention, queue, number: number || undefined, search: search ?? undefined, after, placedFrom: from, placedTo: to });
    } catch (e) {
      if (!(e instanceof DomainError)) throw e;
      error = e.message.includes("from") || e.message.includes("date") ? "Choose a start date that is not after the end date." : "Enter an order number such as ORD-000042 or 42.";
    }
  }
  const counts = await counting;
  const now = new Date();
  const last = page.items.at(-1);
  const next = page.hasMore && last ? href({ ...filters, cursor: productCursorCodec.encode(last.key) }) : null;
  const returnTo = href({ ...filters, cursor });
  const filtered = Boolean(status || attention || queue || number || term || from || to);
  const searchLabel = number ? formatOrderNumber(Number(number.replace(/\D/g, "")) || 0) : term;
  const rows = page.items.map(({ order: o }) => ({ o, step: nextStep(o, now, canWrite), key: randomUUID() }));
  const bulkable = canWrite && rows.some((r) => isBulk(r.step));
  const countOf = (c: Chip) => (c.attention ? counts.attention : c.queue ? (counts.queues[c.queue] ?? null) : null);
  const visible = visibleQueues(principal);
  const groups = GROUPS.map((g) => ({
    ...g,
    chips: g.chips.filter((c) => !c.queue || (visible.includes(c.queue) && (c.queue !== "closed_unpaid" || queue === c.queue || counts.queues.closed_unpaid))),
  })).filter((g) => g.chips.length);
  const canPrint = queue === "to_pack" && page.items.length > 0;
  const summary = [
    queue ? QUEUE_TITLES[queue] : attention ? "Needs attention" : null,
    status ? STATUS_LABELS[status] : null,
    from || to ? (from && to ? `Placed ${dateText(from)} to ${dateText(to)}` : from ? `Placed from ${dateText(from)}` : `Placed until ${dateText(to!)}`) : null,
    term || number ? `Searching for “${searchLabel}”` : null,
  ].filter(Boolean);

  return (
    <AdminShell
      title="Orders"
      current="orders"
      design="new"
      notice={noticeFor(query.done)}
      actions={
        <>
          {canPrint ? (
            <Button asChild variant="outline">
              <Link href="/admin/print/picking">
                <Printer aria-hidden="true" />
                Picking list
              </Link>
            </Button>
          ) : null}
          {canWrite ? (
            <Button asChild>
              <Link href="/admin/orders/new">
                <Plus aria-hidden="true" />
                New assisted order
              </Link>
            </Button>
          ) : null}
        </>
      }
    >
      <div className="grid grid-cols-1 items-start gap-5 min-[1400px]:grid-cols-[13.5rem_minmax(0,1fr)]">
        {/* One navigation: a swipeable row of chips up to a laptop, a column of queues beside the list from 1280 px. */}
        <nav aria-label="Order queues" className="relative -mx-4 min-w-0 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0 lg:overflow-visible min-[1400px]:sticky min-[1400px]:top-20">
          <div className="flex gap-2 lg:flex-wrap min-[1400px]:flex-col min-[1400px]:flex-nowrap min-[1400px]:gap-5">
            {groups.map((g) => (
              <div key={g.title} role="group" aria-labelledby={`queues-${g.title}`} className="flex shrink-0 gap-2 min-[1400px]:flex-col min-[1400px]:gap-0.5">
                <h2 id={`queues-${g.title}`} className="sr-only min-[1400px]:not-sr-only min-[1400px]:px-3 min-[1400px]:pb-1 min-[1400px]:text-xs min-[1400px]:font-medium min-[1400px]:text-muted-foreground">
                  {g.title}
                </h2>
                <ul className="flex gap-2 lg:flex-wrap min-[1400px]:flex-col min-[1400px]:gap-0.5">
                  {g.chips.map((c) => {
                    const active = c.attention ? attention && !queue : c.queue ? queue === c.queue : !attention && !queue;
                    const n = countOf(c);
                    return (
                      <li key={c.label} className="shrink-0">
                        <Link
                          href={href({ attention: c.attention, queue: c.queue })}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "flex h-11 items-center gap-2 rounded-full border bg-card px-3.5 text-sm font-medium whitespace-nowrap text-foreground no-underline transition-colors duration-150 hover:bg-accent lg:h-9",
                            "aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground",
                            "min-[1400px]:h-9 min-[1400px]:justify-between min-[1400px]:rounded-lg min-[1400px]:border-transparent min-[1400px]:bg-transparent min-[1400px]:px-3 min-[1400px]:aria-[current=page]:border-transparent min-[1400px]:aria-[current=page]:bg-secondary min-[1400px]:aria-[current=page]:font-semibold min-[1400px]:aria-[current=page]:text-foreground",
                          )}
                        >
                          {c.label}
                          {n !== null ? (
                            <span className={cn("text-xs tabular-nums", c.alarm && n > 0 ? "font-semibold text-destructive" : "opacity-75 min-[1400px]:text-muted-foreground min-[1400px]:opacity-100")} aria-label={`, ${n} order${n === 1 ? "" : "s"}`}>
                              {n}
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </nav>

        <section aria-label="Order list" className="min-w-0 rounded-xl border bg-card shadow-panel">
          <div role="search" aria-label="Find orders" className="border-b px-4 py-4 sm:px-5">
            <OrderFilters
              key={`${searchLabel}|${status ?? ""}|${queue ?? ""}|${attention}|${from ?? ""}|${to ?? ""}`}
              term={searchLabel}
              status={status ?? ""}
              queue={queue}
              attention={attention}
              from={from}
              to={to}
              statuses={STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
            />
          </div>
          {summary.length ? (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-4 py-2 text-sm sm:px-5">
              <span className="min-w-0">{summary.join(" · ")}</span>
              {term ? (
                <form action={clearOrderSearchAction}>
                  <Button type="submit" variant="ghost" size="sm">
                    <X aria-hidden="true" />
                    Clear search
                  </Button>
                </form>
              ) : (
                <Button asChild variant="ghost" size="sm">
                  <Link href="/admin/orders">
                    <X aria-hidden="true" />
                    Clear
                  </Link>
                </Button>
              )}
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="m-4 rounded-lg bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive sm:m-5">
              {error}
            </p>
          ) : hint ? (
            <p role="status" className="m-4 rounded-lg bg-muted px-4 py-3 text-sm sm:m-5" data-testid="search-hint">
              {hint}
            </p>
          ) : page.items.length === 0 ? (
            <div role="status" className="px-5 py-12 text-center">
              <p className="font-semibold">{filtered ? "No orders match" : "No orders yet"}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {filtered ? (
                  queue ? (
                    "Nothing is waiting here now."
                  ) : (
                    <>
                      Try another search or{" "}
                      <Link href="/admin/orders" className="text-ring underline underline-offset-4">
                        show all orders
                      </Link>
                      .
                    </>
                  )
                ) : canWrite ? (
                  <>
                    Orders from the shop appear here.{" "}
                    <Link href="/admin/orders/new" className="text-ring underline underline-offset-4">
                      Create an assisted order
                    </Link>{" "}
                    for Messenger or WhatsApp.
                  </>
                ) : (
                  "Orders from the shop appear here."
                )}
              </p>
            </div>
          ) : (
            <>
              <div className="hidden lg:block">
                <table className="w-full border-collapse text-sm" aria-label="Orders">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      {bulkable ? (
                        <th scope="col" className="w-10 py-2 pl-5">
                          <input type="checkbox" className="of-check size-4 accent-primary" data-select-all aria-label="Select every order on this page that can take a step" />
                        </th>
                      ) : null}
                      <th scope="col" className="py-2 pr-3 pl-5 font-semibold">
                        Order
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        Customer
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        Status
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">
                        Total
                      </th>
                      <th scope="col" className="py-2 pr-5 pl-3 text-right font-semibold">
                        <span className="sr-only">Next step</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ o, step, key }) => (
                      <tr key={o.id} data-order={o.id} className="border-b transition-colors duration-150 last:border-0 hover:bg-[#faf9f7]">
                        {bulkable ? (
                          <td className="py-2.5 pl-5 align-middle">
                            {isBulk(step) ? (
                              <input
                                type="checkbox"
                                className="of-check size-4 accent-primary"
                                form="orders-bulk"
                                name="order"
                                value={`${o.id}:${o.version}`}
                                data-step={step.kind === "action" ? step.action : ""}
                                aria-label={`Select ${formatOrderNumber(o.number)}: ${step.label}`}
                              />
                            ) : null}
                          </td>
                        ) : null}
                        <td className="py-2.5 pr-3 pl-5 align-middle">
                          <div className="flex items-center gap-0.5">
                            <Link prefetch={false} href={`/admin/orders/${o.id}`} className="font-semibold whitespace-nowrap text-foreground underline-offset-4 hover:underline">
                              {formatOrderNumber(o.number)}
                            </Link>
                            <QuickViewButton order={o} />
                          </div>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {label(o.source)} · <span className="whitespace-nowrap">{placedAt.format(o.createdAt)}</span>
                          </p>
                          <Exception order={o} now={now} />
                        </td>
                        <td className="max-w-40 px-3 py-2.5 align-middle">
                          <p className="truncate font-medium" title={o.customerName}>
                            {o.customerName}
                          </p>
                          <p className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{phoneText(o.customerPhone)}</p>
                        </td>
                        <td className="px-3 py-2.5 align-middle">
                          <StateBadges order={o} />
                        </td>
                        <td className="px-3 py-2.5 text-right align-middle font-semibold whitespace-nowrap tabular-nums">{bdt(o.totalPaisa)}</td>
                        <td className="py-2.5 pr-5 pl-3 align-middle">
                          <div className="flex justify-end">
                            <QuickAction order={o} step={step} returnTo={returnTo} idempotencyKey={key} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul aria-label="Orders" className="divide-y lg:hidden">
                {rows.map(({ o, step, key }) => (
                  <li key={o.id} className="space-y-1.5 px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-0.5">
                        <Link prefetch={false} href={`/admin/orders/${o.id}`} className="inline-flex min-h-11 items-center font-semibold text-foreground underline-offset-4 hover:underline">
                          {formatOrderNumber(o.number)}
                        </Link>
                        <QuickViewButton order={o} />
                      </span>
                      <span className="font-semibold whitespace-nowrap tabular-nums">{bdt(o.totalPaisa)}</span>
                    </div>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate">
                        <span className="font-medium">{o.customerName}</span>
                        <span className="text-muted-foreground tabular-nums"> · {phoneText(o.customerPhone)}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{placedAt.format(o.createdAt)}</span>
                    </div>
                    <div className="flex items-end justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <StateBadges order={o} />
                        <Exception order={o} now={now} />
                      </div>
                      <div className="shrink-0">
                        <QuickAction order={o} step={step} returnTo={returnTo} idempotencyKey={key} />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <OrderQuickView />
            </>
          )}
          {next || after ? (
            <nav aria-label="Pages" className="flex flex-wrap items-center gap-2 border-t px-4 py-3 text-sm sm:px-5">
              {after ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={href(filters)}>First page</Link>
                </Button>
              ) : null}
              {next ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={next}>Next page</Link>
                </Button>
              ) : null}
              <span className="text-muted-foreground">{page.items.length} orders on this page</span>
            </nav>
          ) : null}
        </section>
      </div>
      {/* Outside the list, so its result stays on screen when the step empties the list (all of "To pack" packed). */}
      {canWrite ? <BulkBar batch={randomUUID()} /> : null}
    </AdminShell>
  );
}
