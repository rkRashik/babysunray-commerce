import { CheckCircle2, Printer } from "lucide-react";
import Link from "next/link";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { type Permission, roleHasPermission } from "@/modules/auth/permissions";
import type { Principal } from "@/modules/auth/principal";
import type { CountSummary } from "@/modules/inventory/counts";
import type { OrderQueue } from "@/modules/orders/queries";
import { formatOrderNumber, ZONE_LABELS } from "@/modules/orders/rules";
import type { Dashboard, QueueOrder, ReturnQueue, Work } from "@/modules/reports/dashboard";
import type { SetupStep } from "@/modules/settings/progress";
import { bdt, label as statusLabel, relative, tone } from "../../orders/_components/labels";
import { Panel, plural, RowLink } from "../../_components/work-panel";

// Order work: what needs someone, the orders to move on, and the latest ones. The counts are the order list's own queues, so a
// count and the list it opens always agree. Each thing to do appears in one place only: the everyday steps under "Orders to
// move", the exceptions under "Needs attention".

type Alert = { key: string; count: number; title: string; note?: string; href: string };

const queueHref = (q: OrderQueue) => `/admin/orders?queue=${q}`;
const firstOf = (q: ReturnQueue) => (q.count === 1 ? "" : "oldest ") + formatOrderNumber(q.oldest[0].number);

/** When an order was placed: "just now", minutes or hours ago within a day, else the Dhaka date and time. */
export function placed(at: Date, now: Date): string {
  const minutes = (now.getTime() - at.getTime()) / 60_000;
  if (minutes < 1) return "just now";
  return minutes < 24 * 60 ? relative(at, now) : shortDate.format(at);
}
const shortDate = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Whole days for an old thing, hours and minutes for a recent one. */
function age(at: Date, now: Date): string {
  const days = Math.floor((now.getTime() - at.getTime()) / 86_400_000);
  return days >= 1 ? `${days} ${plural(days, "day")}` : now.getTime() - at.getTime() < 60_000 ? "1 min" : relative(at, now).replace(" ago", "");
}

/** Exceptions only, the ones that cannot wait first. A part the role may not see has no data and makes no alert. */
export function alerts(d: Dashboard, extra: { principal: Principal; now: Date; setup: SetupStep[] | null; counts: CountSummary[] | null }): { now: Alert[]; later: Alert[] } {
  const { now } = extra;
  const can = (p: Permission) => roleHasPermission(extra.principal.role, p);
  const urgent: Alert[] = [];
  const later: Alert[] = [];
  const queue = (q: OrderQueue, title: (n: number) => string, note: (o: QueueOrder) => string) => {
    const found = d.work?.queues[q];
    if (found?.count) urgent.push({ key: q, count: found.count, title: title(found.count), note: `${found.count === 1 ? "" : "Oldest "}${formatOrderNumber(found.oldest[0].number)}, ${note(found.oldest[0])}`, href: queueHref(q) });
  };
  if (d.money && !d.money.outstanding.reconciled) urgent.push({ key: "records", count: 1, title: "Money records do not agree", note: "Open the reconciliation and check", href: "/admin/reports?tab=cod" });
  queue("overdue", (n) => plural(n, "order past its verification deadline", "orders past their verification deadline"), (o) => `due ${relative(o.verificationExpiresAt, now)}`);
  queue("payment_to_verify", (n) => plural(n, "payment to verify", "payments to verify"), (o) => `placed ${placed(o.createdAt, now)}`);
  queue("cancellation_requests", (n) => plural(n, "cancellation request"), (o) => `placed ${placed(o.createdAt, now)}`);
  queue("closed_unpaid", (n) => plural(n, "closed order with money still to collect", "closed orders with money still to collect"), (o) => `placed ${placed(o.createdAt, now)}`);
  queue("refund_due", (n) => plural(n, "advance refund to pay", "advance refunds to pay"), (o) => bdt(o.refundDuePaisa));
  const ret = (key: keyof Work["returns"], list: Alert[], title: (n: number) => string) => {
    const found = d.work?.returns[key];
    if (found?.count) list.push({ key, count: "units" in found ? found.units : found.count, title: title("units" in found ? found.units : found.count), note: `${firstOf(found)}, ${age(found.oldest[0].at, now)} ago`.replace(/^o/, "O"), href: `/admin/orders/${found.oldest[0].orderId}` });
  };
  ret("toRefund", urgent, (n) => plural(n, "return refund to pay", "return refunds to pay"));
  if (d.work?.unconfiguredZones.length) urgent.push({ key: "zones", count: d.work.unconfiguredZones.length, title: plural(d.work.unconfiguredZones.length, "delivery area without a charge", "delivery areas without a charge"), note: `${d.work.unconfiguredZones.map((z) => ZONE_LABELS[z]).join(" and ")} cannot take orders`, href: "/admin/settings/delivery" });
  ret("toDecide", later, (n) => plural(n, "return to decide", "returns to decide"));
  ret("toReceive", later, (n) => plural(n, "returned parcel to receive", "returned parcels to receive"));
  ret("toComplete", later, (n) => plural(n, "exchange to complete", "exchanges to complete"));
  ret("toInspect", later, (n) => plural(n, "returned piece to inspect", "returned pieces to inspect"));
  if (d.stock && can("stock:receive")) {
    const { none, never } = d.stock.states;
    const published = none.published + never.published;
    if (published) later.push({ key: "stock", count: published, title: plural(published, "published size with none available", "published sizes with none available"), note: never.published ? `${never.published} of them never stocked` : undefined, href: "#stock" });
  }
  const open = (extra.counts ?? []).filter((c) => c.status === "draft");
  if (open.length) later.push({ key: "counts", count: open.length, title: plural(open.length, "stock count in progress", "stock counts in progress"), note: `${open[0].countedLines} of ${open[0].lines} counted`, href: `/admin/stock-counts/${open[0].id}` });
  const steps = (extra.setup ?? []).filter((s) => s.required && !s.done);
  if (steps.length) later.push({ key: "setup", count: steps.length, title: plural(steps.length, "store setup step left", "store setup steps left"), note: `Next: ${steps[0].title}`, href: "/admin/onboarding" });
  return { now: urgent, later };
}

export function Attention({ now, later, className }: { now: Alert[]; later: Alert[]; className?: string }) {
  const group = (heading: string, list: Alert[], bad: boolean) =>
    list.length ? (
      <div>
        <h3 className="border-t bg-muted/60 px-5 py-1.5 text-xs font-medium text-muted-foreground">{heading}</h3>
        <ul className="divide-y border-t">
          {list.map((a) => (
            <li key={a.key} data-queue={a.key}>
              <RowLink href={a.href}>
                <span className={cn("min-w-7 text-right text-lg leading-none font-semibold tabular-nums", bad && "text-destructive")} data-testid={`count-${a.key}`}>
                  {a.count}
                </span>
                <span className="min-w-0 flex-1 text-sm leading-snug">
                  <span className="font-medium">{a.title}</span>
                  {a.note ? <span className="block text-xs text-muted-foreground">{a.note}</span> : null}
                </span>
              </RowLink>
            </li>
          ))}
        </ul>
      </div>
    ) : null;
  return (
    <Panel id="attention" title="Needs attention" className={className}>
      {now.length + later.length === 0 ? (
        <p className="flex items-center gap-2 border-t px-5 py-5 text-sm">
          <CheckCircle2 aria-hidden="true" className="size-4.5 text-success" />
          Nothing needs you now
        </p>
      ) : (
        <>
          {group("Now", now, true)}
          {group("When you can", later, false)}
        </>
      )}
    </Panel>
  );
}

const STAGES: { queue: OrderQueue; label: string; short: string }[] = [
  { queue: "pending", label: "To verify", short: "Verify" },
  { queue: "to_pack", label: "To pack", short: "Pack" },
  { queue: "to_dispatch", label: "To dispatch", short: "Dispatch" },
  { queue: "in_transit", label: "In transit", short: "Transit" },
  { queue: "returning", label: "Coming back", short: "Back" },
];

/** The day's order work in the order it happens, left to right; each stage opens its list. */
export function OrdersToMove({ work, now, canPrint }: { work: Work; now: Date; canPrint: boolean }) {
  if (STAGES.every((s) => !work.queues[s.queue]?.count))
    return (
      <Panel id="orders-to-move" title="Orders to move">
        <p className="border-t px-5 py-5 text-sm text-muted-foreground">No orders to verify, pack or dispatch</p>
      </Panel>
    );
  return (
    <section id="orders-to-move" aria-labelledby="orders-to-move-heading" className="rounded-xl border bg-card lg:flex">
      <div className="flex items-center justify-between gap-3 px-5 pt-3 pb-2 lg:contents">
        <h2 id="orders-to-move-heading" className="text-[0.9375rem] font-semibold lg:sr-only">
          Orders to move
        </h2>
        {canPrint && work.queues.to_pack?.count ? (
          <Button asChild variant="outline" size="sm" className="lg:order-last lg:mx-4 lg:self-center">
            <Link href="/admin/print/picking">
              <Printer aria-hidden="true" />
              Picking list
            </Link>
          </Button>
        ) : null}
      </div>
      <ol className="grid min-w-0 flex-1 grid-cols-5 divide-x border-t lg:border-t-0 lg:border-r lg:last:border-r-0" aria-label="Orders by step">
        {STAGES.map(({ queue, label, short }) => {
          const q = work.queues[queue];
          const n = q?.count ?? 0;
          const oldest = q?.oldest[0];
          const body = (
            <>
              <span className={cn("block text-2xl leading-none font-semibold tabular-nums lg:text-[1.75rem]", n === 0 && "text-muted-foreground")} data-testid={`count-${queue}`}>
                {n}
              </span>
              <span className="block min-w-0 max-lg:mt-1.5">
                <span className="block text-xs leading-snug font-medium sm:text-sm">
                  <span aria-hidden="true" className="sm:hidden">
                    {short}
                  </span>
                  <span className="max-sm:sr-only">{label}</span>
                </span>
                <span className="hidden text-xs text-muted-foreground sm:block">{!oldest ? "None" : queue === "pending" ? `Due ${relative(oldest.verificationExpiresAt, now)}` : `Oldest ${age(oldest.createdAt, now)}`}</span>
              </span>
            </>
          );
          const box = "block h-full min-h-[4.25rem] px-2 py-3 text-center sm:px-4 sm:text-left lg:flex lg:items-center lg:gap-3";
          return (
            <li key={queue} data-queue={queue} className="min-w-0">
              {n ? (
                <Link href={queueHref(queue)} prefetch={false} className={cn(box, "text-foreground no-underline transition-colors duration-150 hover:bg-accent")}>
                  {body}
                </Link>
              ) : (
                <span className={box}>{body}</span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** For whoever moves orders all day: the three steps as lists of orders, oldest first, each order one press away. */
export function OrderBoard({ work, now, canPrint }: { work: Work; now: Date; canPrint: boolean }) {
  const columns: { queue: OrderQueue; title: string; action: string }[] = [
    { queue: "pending", title: "Verify", action: "All to verify" },
    { queue: "to_pack", title: "Pack", action: "All to pack" },
    { queue: "to_dispatch", title: "Dispatch", action: "All to dispatch" },
  ];
  return (
    <section aria-label="Orders to move" className="grid min-w-0 gap-5 md:grid-cols-3">
      {columns.map(({ queue, title, action }) => {
        const q = work.queues[queue];
        return (
          <section key={queue} aria-labelledby={`board-${queue}`} data-queue={queue} className="flex min-w-0 flex-col rounded-xl border bg-card">
            <div className="flex items-baseline justify-between gap-3 px-5 pt-4 pb-3">
              <h2 id={`board-${queue}`} className="text-[0.9375rem] font-semibold">
                {title}
              </h2>
              <span className={cn("text-2xl leading-none font-semibold tabular-nums", !q?.count && "text-muted-foreground")} data-testid={`count-${queue}`}>
                {q?.count ?? 0}
              </span>
            </div>
            {q?.count ? (
              <ul className="divide-y border-t">
                {q.oldest.map((o) => (
                  <li key={o.id}>
                    <RowLink href={`/admin/orders/${o.id}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold tabular-nums">{formatOrderNumber(o.number)}</span>
                        <span className="block text-xs text-muted-foreground">
                          {queue === "pending" ? `Due ${relative(o.verificationExpiresAt, now)}` : `Placed ${placed(o.createdAt, now)}`}
                          {o.paymentMethod === "cod" ? "" : ", advance payment"}
                        </span>
                      </span>
                      <span className="text-sm whitespace-nowrap tabular-nums">{bdt(o.totalPaisa)}</span>
                    </RowLink>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border-t px-5 py-5 text-sm text-muted-foreground">None</p>
            )}
            {q && (q.count > q.oldest.length || (queue === "to_pack" && canPrint && q.count > 0)) ? (
              <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 border-t px-5">
                {q.count > q.oldest.length ? (
                  <Link href={queueHref(queue)} className="inline-flex min-h-11 items-center text-sm font-medium text-ring">
                    {action} ({q.count})
                  </Link>
                ) : null}
                {queue === "to_pack" && canPrint ? (
                  <Link href="/admin/print/picking" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ring">
                    <Printer aria-hidden="true" className="size-4" />
                    Picking list
                  </Link>
                ) : null}
              </div>
            ) : null}
          </section>
        );
      })}
    </section>
  );
}

/** Where the parcels that left are. */
export function OnTheRoad({ work, now }: { work: Work; now: Date }) {
  const rows = STAGES.filter((s) => s.queue === "in_transit" || s.queue === "returning");
  return (
    <Panel id="on-the-road" title="With the courier">
      <ul className="divide-y border-t">
        {rows.map(({ queue, label }) => {
          const q = work.queues[queue];
          const body = (
            <>
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-medium">{label}</span>
                <span className="block text-xs text-muted-foreground">{q?.oldest[0] ? `Oldest ${age(q.oldest[0].createdAt, now)}` : "None"}</span>
              </span>
              <span className="text-lg font-semibold tabular-nums" data-testid={`count-${queue}`}>
                {q?.count ?? 0}
              </span>
            </>
          );
          return (
            <li key={queue} data-queue={queue}>
              {q?.count ? <RowLink href={queueHref(queue)}>{body}</RowLink> : <span className="flex min-h-12 items-center gap-3 px-5 py-2.5">{body}</span>}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

const BADGE: Record<string, NonNullable<Parameters<typeof badgeVariants>[0]>["tone"]> = { ok: "success", wait: "warning", move: "info", bad: "danger", quiet: "neutral" };
/** The one state that says where the order stands: its commercial status until confirmed, then its fulfilment. */
function State({ o }: { o: Work["latest"][number] }) {
  const value = o.orderStatus === "confirmed" ? o.fulfilmentStatus : o.orderStatus;
  return <Badge tone={BADGE[tone(value)] ?? "neutral"}>{value === "unfulfilled" ? "Confirmed, not packed" : value === "verification_expired" ? "Verification expired" : statusLabel(value)}</Badge>;
}

export function LatestOrders({ work, now, className }: { work: Work; now: Date; className?: string }) {
  return (
    <Panel id="latest" title="Recent orders" link={work.latest.length ? { href: "/admin/orders", label: "All orders" } : undefined} className={className}>
      {work.latest.length === 0 ? (
        <p className="border-t px-5 py-5 text-sm text-muted-foreground">No orders yet</p>
      ) : (
        <>
          <Table data-testid="latest-orders" className="hidden border-t sm:table">
            <caption className="sr-only">The latest orders</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Order</TableHead>
                <TableHead>Placed</TableHead>
                <TableHead className="hidden lg:table-cell">From</TableHead>
                <TableHead>State</TableHead>
                <TableHead num>Order value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {work.latest.map((o) => (
                <TableRow key={o.id}>
                  <TableCell>
                    <Link href={`/admin/orders/${o.id}`} prefetch={false} className="inline-flex min-h-11 items-center font-semibold whitespace-nowrap tabular-nums no-underline hover:underline lg:min-h-0">
                      {formatOrderNumber(o.number)}
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{placed(o.createdAt, now)}</TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">{statusLabel(o.source)}</TableCell>
                  <TableCell>
                    <State o={o} />
                  </TableCell>
                  <TableCell num className="font-medium whitespace-nowrap">
                    {bdt(o.totalPaisa)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <ul className="divide-y border-t sm:hidden" aria-label="The latest orders">
            {work.latest.map((o) => (
              <li key={o.id}>
                <RowLink href={`/admin/orders/${o.id}`}>
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="block text-sm font-semibold tabular-nums">{formatOrderNumber(o.number)}</span>
                    <State o={o} />
                  </span>
                  <span className="text-right">
                    <span className="block text-sm font-medium tabular-nums">{bdt(o.totalPaisa)}</span>
                    <span className="block text-xs text-muted-foreground">{placed(o.createdAt, now)}</span>
                  </span>
                </RowLink>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}
