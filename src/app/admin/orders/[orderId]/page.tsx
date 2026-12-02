import { randomUUID } from "node:crypto";
import { Check, Phone, Printer } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { cn } from "@/lib/utils";
import { type Permission, roleHasPermission } from "@/modules/auth/permissions";
import { userNames } from "@/modules/auth/staff";
import { DomainError } from "@/modules/domain-error";
import { formatPaisa } from "@/modules/money";
import { duplicateReferences, type OrderView, readOrder } from "@/modules/orders/access";
import { dhakaToday, formatOrderNumber, type OrderAction, returnWindowEnd, verificationOverdue, ZONE_LABELS } from "@/modules/orders/rules";
import { MANUAL_METHODS, METHOD_LABELS } from "@/modules/settings/payments";
import { ActionForm, Choice, Field } from "../../_components/action-form";
import { CopyButton } from "../../_components/copy-button";
import { FormDialog } from "../../_components/form-dialog";
import { AdminShell, formatTime, noticeFor } from "../../_components/shell";
import { Panel } from "../../_components/work-panel";
import { requireAdmin } from "../../_lib/session";
import {
  createReturnAction,
  createTrackingLinkAction,
  inspectAction,
  orderTransitionAction,
  recordPaymentAction,
  refundAdvanceAction,
  rejectReferenceAction,
  returnStepAction,
  reverseAdvanceAction,
  reviewCancellationAction,
  revokeTrackingLinkAction,
  rtoChargeAction,
  verifyAdvanceAction,
} from "../actions";
import { bdt, eventLabel, label, relative, tone } from "../_components/labels";

export const metadata = { title: "Order · Admin" };

type Props = { params: Promise<{ orderId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

type Step = { action: OrderAction & ("confirm" | "pack" | "dispatch" | "deliver" | "mark_rto" | "receive_rto" | "close" | "cancel"); label: string; confirm?: string; secondary?: boolean };
// The lifecycle buttons, in the order a normal order moves. Each asks first where it is hard to undo.
const STEPS: Step[] = [
  { action: "confirm", label: "Confirm order (verified with the customer)", confirm: "Confirm this order? Only after you have verified it with the customer. Its stock stays reserved." },
  { action: "pack", label: "Mark packed" },
  { action: "dispatch", label: "Dispatch", confirm: "Dispatch this order? Its stock is deducted and it can no longer be cancelled." },
  { action: "deliver", label: "Record delivery", confirm: "Record this order as delivered? This is your own record, not courier evidence, and it starts the 7-day return window." },
  { action: "receive_rto", label: "Receive returned parcel into inspection", confirm: "Receive the returned parcel? Its pieces wait for inspection and are not back on sale until they pass." },
  { action: "close", label: "Close order", confirm: "Close this order? The tracking link stops working 30 days from now." },
  {
    action: "mark_rto",
    label: "Mark returned to sender (refused or undelivered)",
    confirm: "Mark this order as returned to sender? Use this when the courier says it was refused or could not be delivered. Nothing is owed for it.",
    secondary: true,
  },
  { action: "cancel", label: "Cancel order", confirm: "Cancel this order? Any reserved stock is released. This cannot be undone.", secondary: true },
];

const RETURN_STATES: Record<string, string> = { requested: "Requested", received: "Received, decision pending", approved: "Approved", rejected: "Rejected", completed: "Completed" };
const INSPECTION_STATES: Record<string, string> = { awaiting_inspection: "Awaiting inspection", restocked: "Passed: back in stock", rejected: "Failed: kept out of stock" };
const words = (map: Record<string, string>, value: string) => map[value] ?? value.replace(/_/g, " ");
const ADVANCE_STATES: Record<string, string> = { submitted: "Awaiting your check", verified: "Verified", rejected: "Rejected", reversed: "Undone" };
const PAYMENT_KINDS: Record<NonNullable<OrderView["finance"]>["payments"][number]["kind"], string> = {
  collected: "Courier collected",
  settled: "Settled",
  deducted: "Kept by courier",
  refunded: "Return refunded",
  advance_received: "Advance verified as received",
  advance_reversed: "Advance verification undone",
  advance_refunded: "Advance refunded",
};
const BADGE = { wait: "warning", ok: "success", move: "info", bad: "danger", quiet: "neutral" } as const;
const openReturn = (o: OrderView) => o.returns.find((r) => r.status === "requested" || r.status === "received" || r.status === "approved");

/**
 * Where a normal order is on its way, read only from its recorded statuses. Fulfilment moves one step at a time (rules.ts), so a
 * step shown done was recorded. Cancelled and expired orders show no strip: the status alone cannot say whether they were verified.
 */
function OrderProgress({ order }: { order: OrderView }) {
  if (order.orderStatus !== "pending_verification" && order.orderStatus !== "confirmed" && order.orderStatus !== "closed") return null;
  const f = order.fulfilmentStatus;
  const returned = f === "rto" || f === "rto_received";
  const steps: [string, boolean][] = [
    ["Verified", order.orderStatus !== "pending_verification"],
    ["Packed", f !== "unfulfilled"],
    ["Dispatched", f === "dispatched" || f === "delivered" || returned],
    [f === "rto" ? "Returning to sender" : returned ? "Returned to sender" : "Delivered", f === "delivered" || f === "rto_received"],
    ["Closed", order.orderStatus === "closed"],
  ];
  const next = steps.findIndex(([, done]) => !done);
  return (
    <ol aria-label="Progress" className="grid grid-cols-5 border-b text-center text-xs sm:text-sm" data-testid="order-progress">
      {steps.map(([name, done], i) => {
        const bad = returned && i === 3;
        return (
          <li key={name} className="relative flex flex-col items-center gap-1.5 px-1 py-3" data-done={done} aria-current={i === next ? "step" : undefined}>
            {i > 0 ? <span aria-hidden="true" className={cn("absolute top-[1.45rem] right-1/2 left-[-50%] -z-0 h-px", done || i === next ? "bg-foreground/40" : "bg-border")} /> : null}
            <span
              aria-hidden="true"
              className={cn(
                "relative z-10 flex size-6 items-center justify-center rounded-full text-[0.6875rem] font-semibold tabular-nums",
                done ? (bad ? "bg-destructive text-white" : "bg-success text-white") : i === next ? (bad ? "bg-destructive-soft text-destructive ring-2 ring-destructive" : "bg-tape-soft text-foreground ring-2 ring-tape") : "bg-secondary text-muted-foreground",
              )}
            >
              {done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <span className={cn("leading-tight", done || i === next ? "font-medium text-foreground" : "text-muted-foreground")}>
              {name}
              <span className="sr-only">{done ? " (done)" : i === next ? " (next)" : " (not yet)"}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** The four states side by side, never merged; each named. */
function States({ order }: { order: Pick<OrderView, "orderStatus" | "fulfilmentStatus" | "paymentStatus" | "returnStatus"> }) {
  const items: [string, string][] = [
    ["Order", order.orderStatus],
    ["Fulfilment", order.fulfilmentStatus],
    ["Payment", order.paymentStatus],
    ["Return", order.returnStatus],
  ];
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-2">
      {items.map(([name, value]) => (
        <div key={name} className="flex items-center gap-2">
          <dt className="text-xs text-muted-foreground">{name}</dt>
          <dd>
            <Badge tone={BADGE[tone(value)]} data-dimension={name.toLowerCase()}>
              {label(value)}
            </Badge>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Money figures in one row of cells; the first is the one that matters now. */
function Figures({ items, testId }: { items: { term: string; value: number | string; note?: string; tone?: "wait" | "ok"; testId?: string }[]; testId?: string }) {
  return (
    <dl className="grid grid-cols-2 border-y sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none" data-testid={testId}>
      {items.map((f) => (
        <div key={f.term} className="min-w-0 px-5 py-3 odd:border-r sm:border-r sm:last:border-r-0 [&:nth-child(n+3)]:border-t sm:[&:nth-child(n+3)]:border-t-0">
          <dt className="text-xs text-muted-foreground">{f.term}</dt>
          <dd className={cn("mt-0.5 text-lg font-semibold whitespace-nowrap tabular-nums", f.tone === "wait" && "text-warning", f.tone === "ok" && "text-success")} data-testid={f.testId}>
            {typeof f.value === "number" ? bdt(f.value) : f.value}
          </dd>
          {f.note ? <dd className="text-xs text-muted-foreground">{f.note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

const Note = ({ children, tone: t = "info", testId, role }: { children: React.ReactNode; tone?: "info" | "wait" | "bad"; testId?: string; role?: string }) => (
  <p
    role={role}
    data-testid={testId}
    className={cn("rounded-lg px-4 py-3 text-sm", t === "wait" ? "bg-warning-soft text-[#5c3a14]" : t === "bad" ? "bg-destructive-soft text-[#7a2a1e]" : "bg-muted text-foreground")}
  >
    {children}
  </p>
);

export default async function OrderPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("orders:read");
  // Buttons show only for what this role may do (ADR-0013); every action checks its permission again on the server.
  const can = (permission: Permission) => roleHasPermission(principal.role, permission);
  const { orderId } = await params;
  const { done } = await searchParams;
  const order = await readOrder(getDb(), principal, orderId).catch((error: unknown) => {
    if (error instanceof DomainError && (error.code === "ORDER_NOT_FOUND" || error.code === "INVALID_INPUT")) notFound();
    throw error;
  });
  const now = new Date();
  // The order's money, or null for a role without finance:read (access.ts): such a role gets what is still due and no more.
  const { allowed, finance } = order;
  const [names, duplicates] = await Promise.all([
    userNames(getDb(), order.events.map((e) => e.actorUserId ?? "")),
    order.referenceWaiting ? duplicateReferences(getDb(), principal, order.id) : Promise.resolve(new Set<string>()),
  ]);
  const due = order.amountDuePaisa;
  // A cancelled order and a parcel that came back undelivered owe nothing, whatever was not paid (a late transfer can still be
  // recorded, and paid back). Only a delivered order is still owed its amount due.
  const notOwed = order.dueStatus === "cancelled" ? "cancelled" : order.dueStatus === "returned_undelivered" ? "returned" : null;
  // A late advance transfer can still be verified on a cancelled order (it is money that arrived): the Owner's forms cap at
  // what is unpaid of the total, not at what is owed now.
  const unresolved = order.dueStatus === "returned_in_full" ? "Unresolved: every item came back." : undefined;
  const unpaid = finance ? order.totalPaisa - finance.codCollectedPaisa - finance.advanceReceivedPaisa : due;
  const refundDue = finance?.refundDuePaisa ?? 0;
  const ref = { orderId: order.id, version: String(order.version) };
  const overdue = verificationOverdue(order, now);
  const request = order.cancellationRequests.find((r) => r.status === "open");
  const current = openReturn(order);
  const itemBy = new Map(order.items.map((i) => [i.id, i]));
  const reservedBy = new Map(order.reservations.filter((r) => r.status === "active").map((r) => [r.variantId, r.quantity]));
  const holdsStock = reservedBy.size > 0;
  const toCollect = order.toCollectPaisa;
  const today = dhakaToday(now);
  const windowEnd = order.deliveredAt ? returnWindowEnd(order.deliveredAt) : null;
  // What closing still waits for, from the same conditions as the rules (rules.ts, allowedActions "close"), in this order's terms:
  // a parcel that came back owes nothing, so it never waits for money to be collected.
  const waitingPieces = order.quarantine.filter((q) => q.status === "awaiting_inspection").reduce((n, q) => n + q.quantity, 0);
  const closeWaits = [
    windowEnd && now.getTime() <= windowEnd.getTime() ? `the 7-day return window ends on ${formatTime(windowEnd)}` : null,
    order.dueStatus === "due" && due > 0 ? `${bdt(due)} still to collect is collected` : null,
    order.dueStatus === "returned_in_full" ? "the unresolved money below is resolved" : null,
    finance && finance.unsettledPaisa > 0 ? `the ${bdt(finance.unsettledPaisa)} the courier collected is settled to you or recorded as kept by it` : null,
    current ? "the open return is finished" : null,
    waitingPieces ? `${waitingPieces} returned ${waitingPieces === 1 ? "piece is" : "pieces are"} inspected` : null,
    order.fulfilmentStatus === "rto_received" && (finance ? finance.refundDuePaisa > 0 : order.holdsAdvance) ? (finance ? `the advance refund of ${bdt(finance.refundDuePaisa)} is recorded` : "the Owner records the advance refund") : null,
  ].filter((x): x is string => x !== null);
  // Closing guidance replaces "nothing to do": it says what the order still waits for.
  const closeHint = (order.fulfilmentStatus === "delivered" || order.fulfilmentStatus === "rto_received") && order.orderStatus === "confirmed" && !allowed.has("close");
  if (closeWaits.length === 0) closeWaits.push("the Owner completes this order's money records");
  const steps = can("orders:write") ? STEPS.filter((b) => allowed.has(b.action) && (b.action !== "cancel" || !order.holdsAdvance || can("payments:verify"))) : [];
  const primary = steps.filter((b) => !b.secondary);
  const secondary = steps.filter((b) => b.secondary);
  const canRecordMoney = Boolean(finance) && can("payments:record") && (allowed.has("record_collection") || allowed.has("record_settlement"));
  const method = order.paymentMethod === "cod" ? null : METHOD_LABELS[order.paymentMethod].en;
  const delivered = order.fulfilmentStatus === "delivered";
  const showReturns = allowed.has("create_return") || order.returns.length > 0;
  const showCod = order.paymentMethod === "cod" || toCollect > 0 || Boolean(finance && (finance.codCollectedPaisa || finance.codSettledPaisa));
  // Courier money exists only from dispatch on: before that (or on an order that never left) one sentence says what will happen.
  const courierStage = order.fulfilmentStatus === "dispatched" || delivered || Boolean(finance && finance.codCollectedPaisa + finance.codSettledPaisa + finance.codDeductedPaisa + finance.refundedPaisa > 0);
  // The side column spans every row of the main column from a laptop up, so its height never stretches a card beside it.
  const mainRows = 3 + [method, showCod, finance?.payments.length, showReturns, order.quarantine.length].filter(Boolean).length;

  return (
    <AdminShell
      title={`Order ${formatOrderNumber(order.number)}`}
      current="orders"
      design="new"
      notice={noticeFor(done)}
      breadcrumbs={[{ href: "/admin/orders", label: "Orders" }]}
      description={
        <>
          {label(order.source)} · placed {formatTime(order.createdAt)} · <span data-testid="order-payment-method">{method ? `advance ${method}` : "cash on delivery"}</span> · {bdt(order.totalPaisa)}
          <span className="sr-only">
            {" "}
            · version <span data-testid="order-version">{order.version}</span>
          </span>
        </>
      }
      actions={
        <Button asChild variant="outline">
          <Link href={`/admin/print/orders/${order.id}`}>
            <Printer aria-hidden="true" />
            Print packing document
          </Link>
        </Button>
      }
    >
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] xl:grid-cols-[minmax(0,1fr)_23rem]">
        {/* What to do now comes first, with where the order is and why. */}
        <Panel id="next-step" title="Next step" className="lg:col-start-1">
          <OrderProgress order={order} />
          <div className="space-y-4 px-5 pt-4 pb-5">
            <States order={order} />

            {order.orderStatus === "pending_verification" && !overdue ? (
              <p className="text-sm" data-testid="verification">
                Verify with the customer by <strong>{formatTime(order.verificationExpiresAt)}</strong> ({relative(order.verificationExpiresAt, now)}). Its stock is reserved until then.
              </p>
            ) : null}
            {overdue ? (
              <Note tone="wait" role="status" testId="verification">
                <strong>Verification expired — Owner review.</strong> The 24-hour window ended {relative(order.verificationExpiresAt, now)}; its stock{" "}
                {order.orderStatus === "verification_expired" ? "was released" : "is being released"}. Confirming now reserves the stock again, only if it is still available. The order is not cancelled
                unless you cancel it.
              </Note>
            ) : null}
            {order.orderStatus === "confirmed" && order.fulfilmentStatus === "unfulfilled" && !request ? <p className="text-sm">Pack the items below, then mark the order packed.</p> : null}
            {order.orderStatus === "confirmed" && order.fulfilmentStatus === "packed" && !request ? <p className="text-sm">Hand the parcel to the courier, then dispatch it here. Its stock is deducted at dispatch.</p> : null}
            {order.orderStatus === "confirmed" && order.fulfilmentStatus === "rto" ? <p className="text-sm">Coming back to you. When the parcel arrives, receive it: its pieces wait for inspection.</p> : null}
            {order.orderStatus === "cancelled" ? <p className="text-sm">Cancelled. Nothing is owed for it, and its reserved stock was released.</p> : null}

            {request && can("orders:write") ? (
              <section className="space-y-3 rounded-lg border border-[#efc6bd] bg-destructive-soft/50 p-4" aria-label="Cancellation request">
                <p className="text-sm">
                  <strong>The customer asked to cancel</strong> on {formatTime(request.createdAt)}.{request.reason ? <> Reason: “{request.reason}”.</> : null} Stock stays reserved and dispatch waits until you
                  decide.
                  {order.holdsAdvance ? " This order holds a verified advance payment: approving makes a refund due." : null}
                </p>
                <div className="flex flex-wrap gap-2">
                  <ActionForm
                    action={reviewCancellationAction}
                    idempotencyKey={randomUUID()}
                    hidden={{ ...ref, decision: "approve" }}
                    submitLabel="Approve: cancel the order"
                    confirm="Cancel this order as the customer asked? Its stock is released."
                    danger
                  />
                  <ActionForm action={reviewCancellationAction} idempotencyKey={randomUUID()} hidden={{ ...ref, decision: "reject" }} submitLabel="Reject the request" variant="secondary" />
                </div>
              </section>
            ) : null}

            {primary.length ? (
              <div className="flex flex-wrap gap-2">
                {primary.map((b) => (
                  <ActionForm key={b.action} action={orderTransitionAction} idempotencyKey={randomUUID()} hidden={{ ...ref, action: b.action }} submitLabel={b.label} confirm={b.confirm} />
                ))}
              </div>
            ) : !request && order.orderStatus !== "cancelled" && order.fulfilmentStatus !== "rto" && !closeHint ? (
              <p className="text-sm text-muted-foreground">
                {canRecordMoney ? (
                  <>
                    No step to take on the order now.{" "}
                    <a href="#payment" className="text-ring underline underline-offset-4">
                      Record its money
                    </a>{" "}
                    as it happens.
                  </>
                ) : steps.length ? (
                  "No step to take on the order now."
                ) : (
                  "Nothing to do on this order now."
                )}
              </p>
            ) : null}

            {order.fulfilmentStatus === "packed" && request ? <p className="text-sm text-muted-foreground">Dispatch waits until the cancellation request is decided.</p> : null}
            {method && due > 0 && order.orderStatus === "confirmed" && (order.fulfilmentStatus === "unfulfilled" || order.fulfilmentStatus === "packed") ? (
              <Note tone="wait" testId="dispatch-due-note">
                {bdt(due)} of the advance payment is not verified yet. The order can be dispatched only after the full amount is verified.
              </Note>
            ) : null}
            {order.holdsAdvance && allowed.has("cancel") && !can("payments:verify") ? <p className="text-xs text-muted-foreground">This order holds a verified advance payment, so only the Owner can cancel it.</p> : null}
            {allowed.has("deliver") ? (
              <p className="text-xs text-muted-foreground" data-testid="deliver-note">
                Record the delivery when you know the parcel arrived, from the courier or the customer. No courier system is connected, so nothing here confirms a delivery by itself.
              </p>
            ) : null}
            {closeHint ? (
              <p className="text-sm" data-testid="close-hint">
                {order.fulfilmentStatus === "rto_received" ? <>Nothing is owed for this returned parcel. </> : null}
                Can be closed once {closeWaits.join("; ")}.
              </p>
            ) : null}
            {order.dueStatus === "returned_in_full" ? (
              <Note tone="wait" testId="returned-unpaid">
                <strong>Unresolved: every item came back, and {bdt(due)} of this order was never received.</strong> This is not ordinary cash on delivery to collect. Whether anything is still owed, such
                as the delivery charge, has no rule yet: the order stays open and listed until you record what really arrived. Nothing is written off by itself.
              </Note>
            ) : null}
            {order.orderStatus === "closed" && toCollect > 0 ? (
              <Note tone="wait" role="status" testId="closed-unpaid">
                <strong>Closed with {bdt(toCollect)} still to collect.</strong> Closing did not collect it.{" "}
                {can("payments:record")
                  ? `Check the courier's statement or your account. If the money arrived, record it under ${method ? "Manual payment" : "Cash on delivery"} with the date it arrived; then record its settlement. If it did not, leave it: it stays listed until it is resolved.`
                  : "Only the Owner can record money for it."}
              </Note>
            ) : null}
            {secondary.length ? (
              <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                <span className="mr-1 text-xs text-muted-foreground">If the order cannot go ahead</span>
                {secondary.map((b) => (
                  <ActionForm key={b.action} action={orderTransitionAction} idempotencyKey={randomUUID()} hidden={{ ...ref, action: b.action }} submitLabel={b.label} confirm={b.confirm} variant="secondary" danger={b.action === "cancel"} />
                ))}
              </div>
            ) : null}
          </div>
        </Panel>

        {/* Reference details: beside the work on a desktop, right after the next step on a phone. */}
        <div className="space-y-5 lg:col-start-2 lg:[grid-row:1/span_var(--main-rows)]" style={{ "--main-rows": mainRows } as React.CSSProperties}>
          <Panel id="customer" title="Customer and delivery">
            <dl className="space-y-3 border-t px-5 py-4 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Name</dt>
                <dd className="font-medium">{order.customerName}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Phone</dt>
                <dd className="flex flex-wrap items-center justify-between gap-2">
                  <span className="tabular-nums">{`${order.customerPhone.slice(0, 5)} ${order.customerPhone.slice(5)}`}</span>
                  <span className="flex flex-wrap gap-2">
                    {/* tel: opens the phone's dialler; the number is not sent anywhere or kept in the browser history. */}
                    <Button asChild variant="outline" size="sm">
                      <a href={`tel:${order.customerPhone}`} aria-label="Call the customer">
                        <Phone aria-hidden="true" />
                        Call
                      </a>
                    </Button>
                    <CopyButton value={order.customerPhone} label="phone number" />
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Address</dt>
                <dd className="flex flex-wrap items-start justify-between gap-2">
                  <span className="min-w-0 whitespace-pre-line">{order.deliveryAddress}</span>
                  <CopyButton value={order.deliveryAddress} label="address" />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Delivery zone</dt>
                <dd>{ZONE_LABELS[order.deliveryZone]}</dd>
              </div>
              {order.note ? (
                <div>
                  <dt className="text-xs text-muted-foreground">Note</dt>
                  <dd className="whitespace-pre-line">{order.note}</dd>
                </div>
              ) : null}
            </dl>
          </Panel>

          <Panel id="tracking" title="Customer tracking link">
            <div className="space-y-3 border-t px-5 py-4">
              <p className="text-sm text-muted-foreground">
                {order.trackingLink ? `Active since ${formatTime(order.trackingLink.createdAt)}.` : "No active link."} A link is shown once, when created; a new one stops the old one. It works until 30 days after the
                order is closed.
              </p>
              {can("orders:write") ? (
                <div className="flex flex-wrap items-start gap-2">
                  <ActionForm
                    action={createTrackingLinkAction}
                    idempotencyKey={randomUUID()}
                    hidden={{ orderId: order.id }}
                    submitLabel={order.trackingLink ? "Create a new link" : "Create link"}
                    variant={order.trackingLink ? "secondary" : "primary"}
                    confirm={order.trackingLink ? "Create a new link? The current one stops working." : undefined}
                  />
                  {order.trackingLink ? (
                    <ActionForm action={revokeTrackingLinkAction} idempotencyKey={randomUUID()} hidden={{ orderId: order.id }} submitLabel="Revoke link" variant="secondary" danger confirm="Revoke the tracking link? It stops working at once." />
                  ) : null}
                </div>
              ) : null}
            </div>
          </Panel>
        </div>

        <Panel id="items" title="Items" className="lg:col-start-1">
          <ul className="divide-y border-t sm:hidden" aria-label="Items">
            {order.items.map((i) => (
              <li key={i.id} className="px-5 py-3" data-testid="order-item">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 font-medium">{i.productNameEn ?? <span lang="bn">{i.productNameBn}</span>}</p>
                  <p className="shrink-0 font-semibold tabular-nums">{bdt(i.lineTotalPaisa)}</p>
                </div>
                <p className="text-sm text-muted-foreground">
                  {[i.size, i.colour].filter(Boolean).join(", ") || "No size or colour"} · {i.quantity} × {bdt(i.unitPricePaisa)}
                  {holdsStock ? ` · ${reservedBy.get(i.variantId) ?? 0} reserved` : ""}
                </p>
                <Link href={`/admin/skus/${encodeURIComponent(i.sku)}`} className="inline-flex min-h-11 items-center font-mono text-xs text-ring underline underline-offset-2">
                  {i.sku}
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden border-t sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 pl-5 font-semibold">
                    Product (as ordered)
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Size
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Price
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Qty
                  </th>
                  {holdsStock ? (
                    <th scope="col" className="px-3 py-2 text-right font-semibold">
                      Reserved now
                    </th>
                  ) : null}
                  <th scope="col" className="py-2 pr-5 pl-3 text-right font-semibold">
                    Line total
                  </th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((i) => (
                  <tr key={i.id} className="border-b last:border-0">
                    <th scope="row" className="py-2.5 pr-3 pl-5 text-left font-normal">
                      <span className="block font-medium">{i.productNameEn ?? <span lang="bn">{i.productNameBn}</span>}</span>
                      <Link href={`/admin/skus/${encodeURIComponent(i.sku)}`} className="font-mono text-xs text-ring underline underline-offset-2">
                        {i.sku}
                      </Link>
                    </th>
                    <td className="px-3 py-2.5">{[i.size, i.colour].filter(Boolean).join(", ") || "—"}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{bdt(i.unitPricePaisa)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{i.quantity}</td>
                    {holdsStock ? <td className="px-3 py-2.5 text-right tabular-nums">{reservedBy.get(i.variantId) ?? 0}</td> : null}
                    <td className="py-2.5 pr-5 pl-3 text-right font-medium tabular-nums">{bdt(i.lineTotalPaisa)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="ml-auto grid w-full grid-cols-[1fr_auto] gap-x-6 gap-y-1 border-t px-5 py-3 text-sm sm:w-96">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="text-right tabular-nums">{bdt(order.subtotalPaisa)}</dd>
            <dt className="text-muted-foreground">Delivery ({ZONE_LABELS[order.deliveryZone]})</dt>
            <dd className="text-right tabular-nums">{bdt(order.deliveryChargePaisa)}</dd>
            <dt className="border-t pt-1 font-semibold">{method ? "Order total" : "Expected COD"}</dt>
            <dd className="border-t pt-1 text-right font-semibold tabular-nums">{bdt(order.totalPaisa)}</dd>
          </dl>
        </Panel>

        {method ? (
          <Panel id="payment" title="Manual payment" className="lg:col-start-1">
            <div className="space-y-4 pb-5" data-testid="manual-payment">
              <Figures
                items={[
                  { term: "Order total", value: order.totalPaisa },
                  ...(finance ? [{ term: "Verified as received", value: finance.advanceReceivedPaisa, tone: finance.advanceReceivedPaisa > 0 ? ("ok" as const) : undefined, testId: "advance-received" }] : []),
                  notOwed
                    ? { term: "Still due", value: "Not owed", note: notOwed === "cancelled" ? "The order was cancelled." : "The parcel came back undelivered.", testId: "advance-due" }
                    : { term: "Still due", value: due, tone: due > 0 ? ("wait" as const) : ("ok" as const), note: due > 0 ? (toCollect > 0 ? "The courier may collect it." : "Dispatched only once paid in full.") : undefined, testId: "advance-due" },
                  ...(finance ? [{ term: "Refunded", value: finance.advanceRefundedPaisa, testId: "advance-refunded" }] : []),
                ]}
              />
              <div className="space-y-4 px-5">
                <p className="text-sm text-muted-foreground">
                  The customer pays in advance by {method}.{" "}
                  {finance
                    ? `A transaction ID proves nothing by itself: check your ${method} account and verify only the money that really arrived.`
                    : order.referenceWaiting
                      ? "The customer sent a transaction ID; it waits for the Owner's check."
                      : due > 0 && !notOwed
                        ? "The Owner verifies the money when it arrives."
                        : "Only the Owner verifies payments."}
                </p>
                {refundDue > 0 ? (
                  <Note tone="bad" role="status" testId="refund-due">
                    <strong>Refund due: {bdt(refundDue)}.</strong> This order {order.orderStatus === "cancelled" ? "is cancelled" : "came back undelivered"} but holds advance money you verified. Pay it back by hand,
                    then record the refund. Nothing is refunded automatically.{order.orderStatus === "confirmed" ? " The order can be closed once the refund is recorded." : ""}
                  </Note>
                ) : null}
                {!finance ? null : finance.advancePayments.length ? (
                  <ul className="divide-y rounded-lg border" aria-label="Payment references">
                    {finance.advancePayments.map((a) => (
                      <li key={a.id} className="space-y-3 px-4 py-3 text-sm" data-testid="advance-reference" data-status={a.status}>
                        <p className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <span className="font-mono font-semibold">{a.reference}</span> · {METHOD_LABELS[a.method].en}, {a.source === "customer" ? "sent by the customer" : "recorded by you"} {formatTime(a.createdAt)}
                          </span>
                          <Badge tone={a.status === "verified" ? "success" : a.status === "submitted" ? "warning" : "danger"}>{ADVANCE_STATES[a.status]}</Badge>
                        </p>
                        {a.amountPaisa !== null ? (
                          <p className="text-muted-foreground">
                            {bdt(a.amountPaisa)} received on {a.receivedOn}
                            {a.note ? `. ${a.status === "reversed" ? "Undone" : "Note"}: ${a.note}` : ""}
                          </p>
                        ) : a.note ? (
                          <p className="text-muted-foreground">Why it was rejected: {a.note}</p>
                        ) : null}
                        {duplicates.has(`${a.method}:${a.reference}`) && a.status === "submitted" ? (
                          <p className="font-semibold text-destructive">This reference was also sent for another order. Check it carefully: one transfer counts once.</p>
                        ) : null}
                        {a.status === "submitted" && can("payments:verify") && allowed.has("record_advance") ? (
                          <div className="grid gap-4 border-t pt-3 sm:grid-cols-2">
                            <ActionForm action={verifyAdvanceAction} idempotencyKey={randomUUID()} hidden={{ ...ref, advancePaymentId: a.id }} submitLabel="Verify: money received">
                              <Field name="amountTaka" label="Amount that arrived (BDT)" required inputMode="decimal" defaultValue={formatPaisa(unpaid)} hint={`At most ${bdt(unpaid)} unpaid. Enter less if less arrived.`} />
                              <Field name="receivedOn" label="Date it arrived" required defaultValue={today} hint="YYYY-MM-DD, as on your statement." />
                            </ActionForm>
                            <ActionForm action={rejectReferenceAction} idempotencyKey={randomUUID()} hidden={{ ...ref, advancePaymentId: a.id }} submitLabel="Reject reference" variant="secondary">
                              <Field name="note" label="Why (for your records)" required maxLength={300} hint="For example: no such transfer in the account. The customer is asked to contact you." />
                            </ActionForm>
                          </div>
                        ) : null}
                        {a.status === "verified" && can("payments:verify") && allowed.has("reverse_advance") ? (
                          <FormDialog key={`undo-${a.id}-${order.version}`} label="Undo this verification" size="sm" variant="destructive-outline" description="Its amount stops counting as received. The record of both stays in the history.">
                            <ActionForm
                              action={reverseAdvanceAction}
                              idempotencyKey={randomUUID()}
                              hidden={{ ...ref, advancePaymentId: a.id }}
                              submitLabel="Undo verification"
                              danger
                              confirm="Undo this verification? Its amount stops counting as received."
                            >
                              <Field name="note" label="Why it was a mistake" required maxLength={300} />
                            </ActionForm>
                          </FormDialog>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : !notOwed ? (
                  <p className="text-sm text-muted-foreground">No transaction ID yet. The customer sends one from their order page after paying.</p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {refundDue > 0 && can("payments:record") ? (
                    <FormDialog key={`advance-refund-${order.version}`} label="Record the advance refund" variant="default" description={`Record what you actually paid back, by hand. At most ${bdt(refundDue)}.`}>
                      <ActionForm action={refundAdvanceAction} idempotencyKey={randomUUID()} hidden={ref} submitLabel="Record refund paid" confirm="Record a refund of ৳ {amountTaka}? It is kept in the order's money records.">
                        <Field name="amountTaka" label="Refund amount (BDT)" required inputMode="decimal" defaultValue={formatPaisa(refundDue)} />
                        <Choice name="method" legend="Paid by" defaultValue={order.paymentMethod} options={MANUAL_METHODS.map((m) => ({ value: m, label: METHOD_LABELS[m].en }))} />
                        <Field name="occurredOn" label="Date paid" required defaultValue={today} />
                        <Field name="reference" label="Transaction reference" maxLength={100} />
                      </ActionForm>
                    </FormDialog>
                  ) : null}
                  {can("payments:verify") && allowed.has("record_advance") ? (
                    <FormDialog key={`advance-${order.version}`} label="Record a payment the customer did not send an ID for" title="Record a verified payment" description="Only money you found in your account.">
                      <ActionForm action={verifyAdvanceAction} idempotencyKey={randomUUID()} hidden={ref} submitLabel="Record verified payment">
                        <Choice name="method" legend="Received by" defaultValue={order.paymentMethod} options={MANUAL_METHODS.map((m) => ({ value: m, label: METHOD_LABELS[m].en }))} />
                        <Field name="reference" label="Transaction ID from your statement" required maxLength={40} />
                        <Field name="amountTaka" label="Amount that arrived (BDT)" required inputMode="decimal" defaultValue={formatPaisa(unpaid)} hint={`At most ${bdt(unpaid)} unpaid.`} />
                        <Field name="receivedOn" label="Date it arrived" required defaultValue={today} />
                      </ActionForm>
                    </FormDialog>
                  ) : null}
                </div>
              </div>
            </div>
          </Panel>
        ) : null}

        {showCod ? (
          <Panel id={method ? "cod" : "payment"} title="Cash on delivery" className="lg:col-start-1">
            <div className={cn("space-y-4 pb-5", !courierStage && "pt-4")} data-testid="cod">
              {!courierStage ? (
                <p className="px-5 text-sm">
                  {notOwed
                    ? `Nothing is owed: ${notOwed === "cancelled" ? "the order was cancelled" : "the parcel came back undelivered"}. Nothing was collected.`
                    : `The courier collects ${bdt(due)} on delivery. Not money received; it is recorded after dispatch.`}
                </p>
              ) : (
              <Figures
                items={
                  finance
                    ? [
                        { term: "Expected", value: order.totalPaisa - finance.advanceReceivedPaisa, note: "Not money received." },
                        { term: "Collected by courier", value: finance.codCollectedPaisa },
                        { term: "Settled to you", value: finance.codSettledPaisa, tone: finance.codSettledPaisa > 0 ? "ok" : undefined },
                        notOwed
                          ? { term: "Still to collect", value: "Not owed", note: notOwed === "cancelled" ? "The order was cancelled." : "The parcel came back undelivered.", testId: "to-collect" }
                          : { term: "Still to collect", value: toCollect, tone: toCollect > 0 ? "wait" : undefined, note: unresolved, testId: "to-collect" },
                      ]
                    : [
                        { term: "Order total", value: order.totalPaisa, note: "Not money received." },
                        notOwed
                          ? { term: "Still to collect", value: "Not owed", note: notOwed === "cancelled" ? "The order was cancelled." : "The parcel came back undelivered.", testId: "to-collect" }
                          : { term: "Still to collect", value: toCollect, tone: toCollect > 0 ? "wait" : undefined, note: unresolved ?? (toCollect > 0 ? "The courier collects it on delivery." : undefined), testId: "to-collect" },
                      ]
                }
              />
              )}
              <div className="space-y-4 px-5">
                {finance ? (
                  <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm empty:hidden sm:w-96">
                    {(
                      [
                        ["Collected, not settled or deducted", finance.unsettledPaisa],
                        ["Kept by courier (deductions)", finance.codDeductedPaisa],
                        ["Refunded", finance.refundedPaisa],
                        ["RTO charge", finance.rtoChargePaisa],
                      ] as const
                    )
                      .filter(([, value]) => value !== null && value !== 0)
                      .map(([term, value]) => (
                        <div key={term} className="contents">
                          <dt className="text-muted-foreground">{term}</dt>
                          <dd className="text-right tabular-nums">{bdt(value!)}</dd>
                        </div>
                      ))}
                  </dl>
                ) : null}
                <p className={cn("text-xs text-muted-foreground", !courierStage && "hidden")}>
                  {finance ? "Delivered does not mean collected or settled: record each amount as it actually happens." : "Delivered does not mean collected. The Owner records each amount as it actually happens."}
                </p>
                <div className="flex flex-wrap gap-2">
                  {canRecordMoney && finance ? (
                    <FormDialog
                      key={`pay-${order.version}`}
                      label="Record a payment"
                      variant={delivered && finance.codCollectedPaisa === 0 ? "default" : "outline"}
                      description={`Up to ${bdt(due)} to collect, and up to ${bdt(finance.unsettledPaisa)} collected and not yet settled or recorded as kept by the courier. Partial amounts are fine.`}
                    >
                      <ActionForm action={recordPaymentAction} idempotencyKey={randomUUID()} hidden={ref} submitLabel="Record amount">
                        <Choice
                          name="kind"
                          legend="What happened"
                          options={[
                            ...(allowed.has("record_collection") ? [{ value: "collected", label: "Courier collected" }] : []),
                            ...(allowed.has("record_settlement") ? [{ value: "settled", label: "Settled to me" }] : []),
                            ...(allowed.has("record_deduction") ? [{ value: "deducted", label: "Kept by the courier (fee or deduction on its statement)" }] : []),
                          ]}
                        />
                        <Field name="amountTaka" label="Amount (BDT)" required inputMode="decimal" />
                        <Field name="occurredOn" label="Date" required defaultValue={today} hint="YYYY-MM-DD, not in the future." />
                        <Field name="reference" label="Reference" maxLength={100} hint="Optional, for example the courier's statement number." />
                      </ActionForm>
                    </FormDialog>
                  ) : null}
                  {allowed.has("record_rto_charge") && can("payments:record") && finance ? (
                    <FormDialog key={`rto-${order.version}`} label="Record the RTO charge" description="What the courier billed for bringing the parcel back.">
                      <ActionForm action={rtoChargeAction} idempotencyKey={randomUUID()} hidden={ref} submitLabel="Save RTO charge">
                        <Field name="chargeTaka" label="RTO charge billed by the courier (BDT)" required inputMode="decimal" defaultValue={finance.rtoChargePaisa === null ? "" : formatPaisa(finance.rtoChargePaisa)} />
                      </ActionForm>
                    </FormDialog>
                  ) : null}
                </div>
              </div>
            </div>
          </Panel>
        ) : null}

        {finance?.payments.length ? (
          <Panel id="payment-records" title="Payment records" className="lg:col-start-1">
            <ul aria-label="Payment records" className="divide-y border-t text-sm">
              {finance.payments.map((p) => (
                <li key={p.id} className="flex flex-wrap justify-between gap-2 px-5 py-2.5">
                  <span>
                    {PAYMENT_KINDS[p.kind]}
                    {p.method ? ` (${p.method === "bank_transfer" ? "bank transfer" : p.method})` : ""} on {p.occurredOn}
                    {p.reference ? <span className="text-muted-foreground"> · {p.reference}</span> : null}
                  </span>
                  <span className="font-medium tabular-nums">{bdt(p.amountPaisa)}</span>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}

        {showReturns ? (
          <Panel id="returns" title="Returns and exchanges" className="lg:col-start-1">
            <div className="space-y-4 border-t px-5 py-4">
              {order.returns.length ? (
                <ul className="space-y-3">
                  {order.returns.map((r) => (
                    <li key={r.id} className="space-y-3 rounded-lg border p-4 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium">
                          {r.kind === "return" ? "Return" : "Exchange"} · {r.reason === "wrong_or_defective" ? "wrong or defective" : "size or preference"}
                        </p>
                        <Badge tone={r.status === "completed" ? "success" : r.status === "rejected" ? "danger" : "warning"} data-testid="return-status">
                          {words(RETURN_STATES, r.status)}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">
                        {r.items.map((i) => `${itemBy.get(i.orderItemId)?.sku} × ${i.quantity}`).join(", ")} · return shipping paid by {r.shippingPaidBy === "business" ? "us" : "the customer"}
                        {finance && finance.returnShippingCosts[r.id] !== null ? ` (${bdt(finance.returnShippingCosts[r.id]!)})` : !finance && r.costRecorded ? " (cost recorded; only the Owner sees it)" : ""}
                      </p>
                      {r.id === current?.id && r.status === "requested" && can("orders:write") ? (
                        <ActionForm
                          action={returnStepAction}
                          idempotencyKey={randomUUID()}
                          hidden={{ ...ref, returnId: r.id, step: "receive" }}
                          submitLabel="Goods received: send to inspection"
                          confirm={
                            finance
                              ? "Record the goods as received? They wait for inspection. Return shipping cost (BDT): {costTaka}."
                              : "Record the goods as received? They wait for inspection. Return shipping cost (BDT): {costTaka}. Check it: once saved, only the Owner sees it and it cannot be changed here."
                          }
                        >
                          <Field name="costTaka" label="Actual return shipping cost (BDT)" inputMode="decimal" hint={finance ? "Optional; record it when you know it." : "Optional. Only the Owner sees it once saved."} />
                        </ActionForm>
                      ) : null}
                      {r.id === current?.id && r.status === "received" && can("returns:decide") ? (
                        <div className="flex flex-wrap gap-2">
                          <ActionForm action={returnStepAction} idempotencyKey={randomUUID()} hidden={{ ...ref, returnId: r.id, step: "approve" }} submitLabel="Approve request" />
                          <ActionForm action={returnStepAction} idempotencyKey={randomUUID()} hidden={{ ...ref, returnId: r.id, step: "reject" }} submitLabel="Reject request" variant="secondary" danger confirm="Reject this request?" />
                        </div>
                      ) : null}
                      {r.id === current?.id && r.status === "received" && !can("returns:decide") ? <p className="text-muted-foreground">Waiting for the Owner to approve or reject it.</p> : null}
                      {r.id === current?.id && r.status === "approved" && r.kind === "return" && finance && finance.heldPaisa > 0 && can("payments:record") ? (
                        <ActionForm action={returnStepAction} idempotencyKey={randomUUID()} hidden={{ ...ref, returnId: r.id, step: "refund" }} submitLabel="Record refund paid" confirm="Record a refund of ৳ {amountTaka}? It is kept in the order's money records.">
                          <p className="text-xs text-muted-foreground">Pay within 7 working days of approval, by hand. Never more than was received ({bdt(finance.heldPaisa)} available).</p>
                          <Field name="amountTaka" label="Refund amount (BDT)" required inputMode="decimal" />
                          <Choice
                            name="method"
                            legend="Paid by"
                            options={[
                              { value: "bkash", label: "bKash" },
                              { value: "nagad", label: "Nagad" },
                              { value: "bank_transfer", label: "Bank transfer" },
                            ]}
                          />
                          <Field name="occurredOn" label="Date paid" required defaultValue={today} />
                          <Field name="reference" label="Transaction reference" maxLength={100} />
                        </ActionForm>
                      ) : null}
                      {r.id === current?.id && r.status === "approved" && (r.kind === "exchange" || order.nothingReceived) && can("orders:write") ? (
                        <>
                          {r.kind === "exchange" ? <p className="text-xs text-muted-foreground">Send the replacement as a new assisted order (it reserves stock normally), then complete this request.</p> : null}
                          <ActionForm action={returnStepAction} idempotencyKey={randomUUID()} hidden={{ ...ref, returnId: r.id, step: "complete" }} submitLabel="Mark completed" />
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No return or exchange. Accepted until {windowEnd ? formatTime(windowEnd) : "—"} (7 days after delivery).</p>
              )}
              {allowed.has("create_return") && can("orders:write") ? (
                <FormDialog
                  key={`return-${order.version}`}
                  label="Record a return or exchange"
                  wide
                  description="Size or preference changes need unused, unwashed goods with tags; wrong or defective goods do not. Who pays return shipping follows the reason."
                >
                  <div role="region" aria-label="Record a return or exchange">
                    <ActionForm action={createReturnAction} idempotencyKey={randomUUID()} hidden={{ ...ref, ...Object.fromEntries(order.items.map((i, n) => [`itemId${n}`, i.id])) }} submitLabel="Record request">
                      <Choice
                        name="kind"
                        legend="Request"
                        options={[
                          { value: "return", label: "Return (refund)" },
                          { value: "exchange", label: "Exchange" },
                        ]}
                      />
                      <Choice
                        name="reason"
                        legend="Reason"
                        options={[
                          { value: "size_or_preference", label: "Size or preference (customer pays return shipping)" },
                          { value: "wrong_or_defective", label: "Wrong or defective item (we pay return shipping)" },
                        ]}
                      />
                      {order.items.map((i, n) => (
                        <Field key={i.id} name={`itemQty${n}`} label={`Units of ${i.sku} coming back (of ${i.quantity})`} inputMode="numeric" maxLength={4} />
                      ))}
                      <Field name="note" label="Note" multiline maxLength={500} />
                    </ActionForm>
                  </div>
                </FormDialog>
              ) : null}
            </div>
          </Panel>
        ) : null}

        {order.quarantine.length ? (
          <Panel id="inspection" title="Inspection (quarantine)" className="lg:col-start-1">
            <div className="space-y-3 border-t px-5 py-4">
              <p className="text-sm text-muted-foreground">Returned pieces stay out of stock until inspected. Passing puts them back on hand once; failing keeps them out.</p>
              <ul className="space-y-3">
                {order.quarantine.map((q) => (
                  <li key={q.id} className="space-y-3 rounded-lg border p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p>
                        <span className="font-mono">{itemBy.get(q.orderItemId)?.sku}</span> × {q.quantity} · from {q.source === "rto" ? "a returned parcel (RTO)" : "a return"}
                        {q.note ? <span className="text-muted-foreground"> · {q.note}</span> : null}
                      </p>
                      <Badge tone={q.status === "restocked" ? "success" : q.status === "rejected" ? "danger" : "warning"} data-testid="inspection-status">
                        {words(INSPECTION_STATES, q.status)}
                      </Badge>
                    </div>
                    {q.status === "awaiting_inspection" && can("stock:receive") ? (
                      <div className="grid gap-4 border-t pt-3 sm:grid-cols-2">
                        <ActionForm action={inspectAction} idempotencyKey={randomUUID()} hidden={{ ...ref, quarantineItemId: q.id, outcome: "restock" }} submitLabel="Passed: back to stock" confirm="Put these pieces back on hand? They can be sold again.">
                          <Field name="note" label="Inspection note" maxLength={500} />
                        </ActionForm>
                        <ActionForm action={inspectAction} idempotencyKey={randomUUID()} hidden={{ ...ref, quarantineItemId: q.id, outcome: "reject" }} submitLabel="Failed: keep out of stock" variant="secondary">
                          <Field name="note" label="Why it failed" maxLength={500} />
                        </ActionForm>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          </Panel>
        ) : null}

        <Panel id="history" title="History" className="lg:col-start-1">
          <ol className="border-t px-5 py-4 text-sm" aria-label="Order history">
            {order.events.map((e, n) => (
              <li key={e.id} className="relative border-l pb-4 pl-5 last:border-transparent last:pb-0">
                <span aria-hidden="true" className={cn("absolute top-1 -left-[0.3125rem] size-2.5 rounded-full border-2 border-card", n === order.events.length - 1 ? "bg-foreground" : "bg-input")} />
                <p className="font-medium">{eventLabel(e.event)}</p>
                <p className="text-xs text-muted-foreground">
                  {formatTime(e.createdAt)} ·{" "}
                  {e.actorType === "user" ? (names.get(e.actorRef) ?? "Staff") : e.actorType === "customer" ? (e.actorRef === "guest-checkout" ? "Customer (website checkout)" : "Customer (tracking link)") : `System (${e.actorRef})`}
                </p>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </AdminShell>
  );
}
