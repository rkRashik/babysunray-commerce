import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { movementCursorCodec } from "@/api/v1/schemas";
import { getDb } from "@/db/client";
import { getProductWithVariants, getVariant } from "@/modules/catalogue/service";
import { DomainError } from "@/modules/domain-error";
import { getStockLevel, listStockMovementsPage } from "@/modules/inventory/service";
import { adjustStockAction, receiveStockAction } from "../../actions";
import { ActionForm, Choice, Field } from "../../_components/action-form";
import { AdminShell, Section, formatTime, noticeFor, productTitle } from "../../_components/shell";
import { ActionPanel } from "../../_components/panel";
import { ScrollArea } from "../../_components/scroll-area";
import { Stat } from "../../_components/stat";
import { roleHasPermission } from "@/modules/auth/permissions";
import { requireAdmin } from "../../_lib/session";
import { bdt } from "../../orders/_components/labels";

export const metadata = { title: "Stock · Admin" };

type Props = { params: Promise<{ sku: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const PAGE_SIZE = 50;

// Stock movement types in plain words.
const MOVEMENTS: Record<string, string> = { receipt: "Received", adjustment: "Adjusted by hand", dispatch: "Sent with an order", return_restock: "Returned to stock" };

export default async function SkuPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("stock:read");
  const { sku } = await params;
  const { done, cursor } = await searchParams;
  const db = getDb();
  const afterId = typeof cursor === "string" ? (movementCursorCodec.decode(cursor) ?? undefined) : undefined;
  const loaded = await Promise.all([getStockLevel(db, sku), listStockMovementsPage(db, sku, { limit: PAGE_SIZE, afterId })]).catch((error: unknown) => {
    if (error instanceof DomainError && (error.code === "VARIANT_NOT_FOUND" || error.code === "INVALID_INPUT")) notFound();
    throw error;
  });
  const [level, page] = loaded;
  // Each form only for a role that may use it (the actions check again on the server): receiving is everyday work,
  // an adjustment is a correction and waits behind its own panel.
  const canReceive = roleHasPermission(principal.role, "stock:receive");
  const canAdjust = roleHasPermission(principal.role, "stock:adjust");
  const variant = await getVariant(db, level.variantId);
  const product = await getProductWithVariants(db, variant.productId);
  const { title, lang } = productTitle(product);
  const last = page.items.at(-1);
  const actor = (type: string, ref: string) => (type === "user" ? (ref === principal.userId ? "You" : `User ${ref.slice(0, 8)}`) : `System: ${ref}`);
  const onHandNow = (
    <p className="text-sm text-gray-700">
      On hand now: <span className="font-semibold tabular-nums">{level.onHand}</span>
      {level.reserved > 0 ? ` (${level.reserved} reserved for orders cannot be removed)` : ""}
    </p>
  );

  return (
    <AdminShell
      title={`Stock · ${variant.sku}`}
      description={`${title} · ${[variant.size, variant.colour].filter(Boolean).join(", ") || "No size or colour"}`}
      notice={noticeFor(done)}
      breadcrumbs={[
        { href: "/admin", label: "Products" },
        { href: `/admin/products/${product.id}`, label: title, lang },
      ]}
    >
      <Section title="Current stock">
        <p className="text-sm text-gray-700">
          {[variant.size, variant.colour].filter(Boolean).join(", ") || "No size or colour"} · {bdt(variant.pricePaisa)} · variant {variant.status === "active" ? "active" : "inactive"}
        </p>
        <dl className="grid gap-3 sm:grid-cols-3">
          <Stat term="On hand" value={level.onHand} note="Units you have, by your records." testId="on-hand" />
          <Stat term="Reserved for orders" value={level.reserved} note="Held for orders not yet dispatched." testId="reserved" />
          <Stat
            term="Available for new orders"
            value={level.available}
            note="On hand minus reserved."
            tone={level.available > 0 ? "ok" : "wait"}
            testId="available"
          />
        </dl>
      </Section>

      {canReceive ? (
        <Section title="Receive stock">
          {onHandNow}
          <ActionForm action={receiveStockAction} idempotencyKey={randomUUID()} hidden={{ sku: variant.sku }} submitLabel="Record receipt">
            <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
              <Field name="quantity" label="Units received" required inputMode="numeric" hint="A whole number of units, added to stock." />
              <Field name="reason" label="Note" maxLength={500} hint="Optional, for example a delivery reference." />
            </div>
          </ActionForm>
          {canAdjust ? (
            <div className="border-t border-gray-200 pt-4">
              <ActionPanel label="Adjust stock">
                <p className="text-sm text-gray-700">For corrections only, such as a recount or damaged units. Each adjustment is recorded with your name and reason.</p>
                {onHandNow}
                <ActionForm action={adjustStockAction} idempotencyKey={randomUUID()} hidden={{ sku: variant.sku }} submitLabel="Record adjustment">
                  <Choice
                    name="direction"
                    legend="Change"
                    options={[
                      { value: "add", label: "Add units" },
                      { value: "remove", label: "Remove units" },
                    ]}
                  />
                  <Field name="units" label="Units" required inputMode="numeric" hint="A whole number. Stock cannot go below zero." />
                  <Field name="reason" label="Reason" required maxLength={500} hint="Recorded with your name, for example a recount or damage." />
                </ActionForm>
              </ActionPanel>
            </div>
          ) : null}
        </Section>
      ) : null}

      <Section title="Movement history (oldest first)">
        <p className="text-sm text-gray-700">Every change to this SKU&apos;s stock, with who made it. Entries cannot be edited or deleted here; a mistake is corrected with a new adjustment.</p>
        {page.items.length === 0 ? (
          <p className="text-sm text-gray-700">No movements yet. Receipts and adjustments appear here with who made them.</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-gray-200">
            <ScrollArea label="Movement history table">
            <table className="of-table">
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Type</th>
                  <th scope="col" className="num">
                    Change
                  </th>
                  <th scope="col">Reason</th>
                  <th scope="col">By</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((m) => (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap">{formatTime(m.createdAt)}</td>
                    <td>{MOVEMENTS[m.movementType] ?? m.movementType}</td>
                    <td className={`num font-semibold ${m.quantityDelta > 0 ? "text-green-800" : "text-red-800"}`}>
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      <span className="sr-only">{m.quantityDelta > 0 ? " added" : " removed"}</span>
                    </td>
                    <td className="break-words">{m.reason ?? "—"}</td>
                    <td>{actor(m.actorType, m.actorRef)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </ScrollArea>
          </div>
        )}
        {page.hasMore && last ? (
          <Link href={`?cursor=${movementCursorCodec.encode(last.id)}`} className="inline-block text-sm underline">
            Next page
          </Link>
        ) : null}
        {afterId !== undefined ? (
          <Link href={`/admin/skus/${encodeURIComponent(variant.sku)}`} className="ml-4 inline-block text-sm underline">
            First page
          </Link>
        ) : null}
      </Section>
    </AdminShell>
  );
}
