import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { movementCursorCodec } from "@/api/v1/schemas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { cn } from "@/lib/utils";
import { roleHasPermission } from "@/modules/auth/permissions";
import { userNames } from "@/modules/auth/staff";
import { getProductWithVariants, getVariant } from "@/modules/catalogue/service";
import { DomainError } from "@/modules/domain-error";
import { getStockLevel, listStockMovementsPage } from "@/modules/inventory/service";
import { adjustStockAction, receiveStockAction } from "../../actions";
import { ActionForm, Choice, Field } from "../../_components/action-form";
import { FormDialog } from "../../_components/form-dialog";
import { AdminShell, formatTime, noticeFor, productTitle } from "../../_components/shell";
import { Panel } from "../../_components/work-panel";
import { requireAdmin } from "../../_lib/session";
import { bdt } from "../../orders/_components/labels";

export const metadata = { title: "Stock · Admin" };

type Props = { params: Promise<{ sku: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const PAGE_SIZE = 50;

// Stock movement types in plain words.
const MOVEMENTS: Record<string, string> = { receipt: "Received", adjustment: "Adjusted by hand", dispatch: "Sent with an order", return_restock: "Returned to stock" };

// One size's stock: its figures, receiving (everyday work, so in view), a correction behind its own button, and every movement.
export default async function SkuPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("stock:read");
  const { sku } = await params;
  const { done, cursor } = await searchParams;
  const db = getDb();
  const afterId = typeof cursor === "string" ? (movementCursorCodec.decode(cursor) ?? undefined) : undefined;
  const [level, page] = await Promise.all([getStockLevel(db, sku), listStockMovementsPage(db, sku, { limit: PAGE_SIZE, afterId })]).catch((error: unknown) => {
    if (error instanceof DomainError && (error.code === "VARIANT_NOT_FOUND" || error.code === "INVALID_INPUT")) notFound();
    throw error;
  });
  // Each form only for a role that may use it (the actions check again on the server).
  const canReceive = roleHasPermission(principal.role, "stock:receive");
  const canAdjust = roleHasPermission(principal.role, "stock:adjust");
  const variant = await getVariant(db, level.variantId);
  const [product, names] = await Promise.all([getProductWithVariants(db, variant.productId), userNames(db, page.items.filter((m) => m.actorType === "user").map((m) => m.actorRef))]);
  const { title, lang } = productTitle(product);
  const last = page.items.at(-1);
  const size = [variant.size, variant.colour].filter(Boolean).join(", ") || "No size or colour";
  const active = variant.status === "active" && product.status !== "archived";
  const actor = (type: string, ref: string) => (type === "user" ? (ref === principal.userId ? "You" : (names.get(ref) ?? "Staff")) : `System (${ref})`);

  return (
    <AdminShell
      title={`${title} · ${size}`}
      titleLang={lang}
      current="inventory"
      design="new"
      notice={noticeFor(done)}
      breadcrumbs={[
        { href: "/admin/inventory", label: "Inventory" },
        { href: `/admin/products/${product.id}/variants`, label: title, lang },
      ]}
      description={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-mono text-sm">{variant.sku}</span>
          <span aria-hidden="true">·</span>
          <span>{bdt(variant.pricePaisa)}</span>
          <Badge tone={active ? "success" : "outline"}>{variant.status !== "active" ? "Size deactivated" : product.status === "archived" ? "Product archived" : "Active size"}</Badge>
        </span>
      }
    >
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          <section aria-label="Current stock">
          <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border bg-border shadow-panel">
            {(
              [
                ["Available for new orders", level.available, "available", "On hand minus reserved."],
                ["On hand", level.onHand, "on-hand", "Every piece in the room."],
                ["Reserved for orders", level.reserved, "reserved", "Held until dispatch."],
              ] as const
            ).map(([term, value, id, note], i) => (
              <div key={id} className="bg-card px-5 py-4">
                <dt className="text-xs text-muted-foreground">{term}</dt>
                <dd className={cn("font-semibold tabular-nums", i === 0 ? "text-[1.75rem] leading-tight" : "text-xl leading-snug", i === 0 && value <= 0 && "text-warning")} data-testid={id}>
                  {value}
                </dd>
                <dd className="hidden text-xs text-muted-foreground sm:block">{note}</dd>
              </div>
            ))}
          </dl>
          </section>

          <Panel id="movements" title="Movement history" aside={<span className="text-xs text-muted-foreground">Oldest first · cannot be edited</span>}>
            {page.items.length === 0 ? (
              <p className="border-t px-5 py-5 text-sm text-muted-foreground">No movements yet: this size has never been stocked. Receipts and corrections appear here with who made them.</p>
            ) : (
              <div className="overflow-x-auto border-t">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th scope="col" className="py-2 pr-3 pl-5 font-semibold">
                        When
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        What
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">
                        Change
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        Reason
                      </th>
                      <th scope="col" className="py-2 pr-5 pl-3 font-semibold">
                        By
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.items.map((m) => (
                      <tr key={m.id} className="border-b last:border-0">
                        <td className="py-2 pr-3 pl-5 whitespace-nowrap text-muted-foreground">{formatTime(m.createdAt)}</td>
                        <td className="px-3 py-2">{MOVEMENTS[m.movementType] ?? m.movementType}</td>
                        <td className={cn("px-3 py-2 text-right font-semibold tabular-nums", m.quantityDelta > 0 ? "text-success" : "text-destructive")}>
                          {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                          <span className="sr-only">{m.quantityDelta > 0 ? " added" : " removed"}</span>
                        </td>
                        <td className="max-w-72 px-3 py-2 break-words">{m.reason ?? <span className="text-muted-foreground">—</span>}</td>
                        <td className="py-2 pr-5 pl-3 whitespace-nowrap">{actor(m.actorType, m.actorRef)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {(page.hasMore && last) || afterId !== undefined ? (
              <nav aria-label="Pages" className="flex gap-2 border-t px-5 py-3">
                {afterId !== undefined ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/admin/skus/${encodeURIComponent(variant.sku)}`}>First page</Link>
                  </Button>
                ) : null}
                {page.hasMore && last ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`?cursor=${movementCursorCodec.encode(last.id)}`}>Next page</Link>
                  </Button>
                ) : null}
              </nav>
            ) : null}
          </Panel>
        </div>

        {canReceive ? (
          <Panel id="receive" title="Receive stock" className="lg:sticky lg:top-20">
            <div className="space-y-4 border-t px-5 py-4">
              <p className="text-sm text-muted-foreground">
                Pieces that arrived, added to on hand as a receipt with your name. {level.onHand} on hand now.
              </p>
              <ActionForm action={receiveStockAction} idempotencyKey={randomUUID()} hidden={{ sku: variant.sku }} submitLabel="Record receipt">
                <Field name="quantity" label="Units received" required inputMode="numeric" hint="A whole number of pieces." />
                <Field name="reason" label="Note" maxLength={500} hint="Optional, for example a delivery reference." />
              </ActionForm>
              {canAdjust ? (
                <div className="space-y-2 border-t pt-4">
                  <p className="text-xs text-muted-foreground">Counted a different number, or found damage? Correct it with a reason.</p>
                  <FormDialog key={`adjust-${level.onHand}-${level.reserved}`} label="Adjust stock" description={`For corrections only. ${level.onHand} on hand now${level.reserved ? `, of which ${level.reserved} are reserved for orders and cannot be removed` : ""}.`}>
                    <ActionForm
                      action={adjustStockAction}
                      idempotencyKey={randomUUID()}
                      hidden={{ sku: variant.sku }}
                      submitLabel="Record adjustment"
                    >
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
                  </FormDialog>
                </div>
              ) : null}
            </div>
          </Panel>
        ) : null}
      </div>
    </AdminShell>
  );
}
