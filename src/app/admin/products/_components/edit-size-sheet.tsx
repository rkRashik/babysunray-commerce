"use client";

import { useState } from "react";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { deactivateVariantAction, updateVariantAction } from "../../actions";
import { ActionForm, Field } from "../../_components/action-form";
import { useSheetSide } from "./receive-sheet";

export type EditableSize = { id: string; version: number; sku: string; size: string | null; colour: string | null; priceTaka: string; status: "active" | "inactive"; reserved: number };

/**
 * One saved size: its name, colour and price (a draft's only), and deactivating it. The SKU and the stock are never changed
 * here. A deactivated size cannot be turned back on, so that waits behind its own heading and asks first.
 */
export function EditSizeSheet({ size, draft, product, productLang, onClose }: { size: EditableSize | null; draft: boolean; product: string; productLang?: string; onClose: () => void }) {
  const side = useSheetSide();
  return (
    <Sheet open={size !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side={side}>
        {size ? (
          <>
            <SheetHeader>
              <SheetTitle>{[size.size ?? "No size", size.colour].filter(Boolean).join(", ")}</SheetTitle>
              <SheetDescription>
                <span lang={productLang}>{product}</span>
              </SheetDescription>
            </SheetHeader>
            <SheetBody className="space-y-6">
              <EditForms key={`${size.id}:${size.version}`} size={size} draft={draft} />
            </SheetBody>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function EditForms({ size, draft }: { size: EditableSize; draft: boolean }) {
  // One key per opening, the same on every press: a retry after a lost answer is the same change.
  const [keys] = useState(() => ({ edit: crypto.randomUUID(), off: crypto.randomUUID() }));
  return (
    <>
      <dl className="text-sm">
        <dt className="text-xs text-muted-foreground">SKU, cannot be changed</dt>
        <dd className="font-mono text-[0.8125rem] break-all">{size.sku}</dd>
      </dl>
      {draft ? (
        <ActionForm action={updateVariantAction} idempotencyKey={keys.edit} hidden={{ variantId: size.id, version: String(size.version) }} submitLabel="Save size" keepsUnsaved>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="size" label="Size" maxLength={64} defaultValue={size.size ?? ""} placeholder="No size" wide />
            <Field name="colour" label="Colour" maxLength={64} defaultValue={size.colour ?? ""} placeholder="No colour" wide />
          </div>
          <Field name="priceTaka" label="Price (BDT)" required inputMode="decimal" prefix="৳" defaultValue={size.priceTaka} wide />
        </ActionForm>
      ) : (
        <p className="text-sm text-muted-foreground">Size, colour and price are changed while the product is a draft.</p>
      )}
      <section aria-labelledby={`${size.id}-off`} className="space-y-2.5 border-t pt-5">
        <h3 id={`${size.id}-off`} className="text-sm font-semibold">
          Stop selling this size
        </h3>
        <p className="text-[0.8125rem] text-muted-foreground">It keeps its stock and history. It cannot be turned back on here{size.reserved > 0 ? `; ${size.reserved} reserved for orders stay reserved` : ""}.</p>
        <ActionForm
          action={deactivateVariantAction}
          idempotencyKey={keys.off}
          hidden={{ variantId: size.id }}
          submitLabel="Deactivate"
          variant="secondary"
          danger
          keepsUnsaved
          confirm={`Deactivate ${size.sku}? It keeps its stock and history, but there is no way to reactivate it here.`}
        />
      </section>
    </>
  );
}
