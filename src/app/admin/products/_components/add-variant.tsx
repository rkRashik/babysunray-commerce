"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { FormState } from "../../actions";
import { ActionForm } from "../../_components/action-form";
import { NewVariantFields } from "./variant-fields";

type Props = { action: (state: FormState, form: FormData) => Promise<FormState>; idempotencyKey: string; productId: string; stem: string };

/** The add-variant form itself (used inline for a product's first variant, and in the side panel after that). */
export function AddVariantForm({ action, idempotencyKey, productId, stem }: Props) {
  return (
    <ActionForm action={action} idempotencyKey={idempotencyKey} hidden={{ productId }} submitLabel="Add variant">
      <NewVariantFields stem={stem} />
    </ActionForm>
  );
}

/** "Add a variant" opens a side panel over the variant list, so the sizes already added stay in view. */
export function AddVariantSheet(props: Props) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button>
          <Plus aria-hidden="true" />
          Add a variant
        </Button>
      </SheetTrigger>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>Add a variant</SheetTitle>
          <SheetDescription>One size and colour, with its own price, SKU and stock. Stock is received on the SKU&apos;s page afterwards.</SheetDescription>
        </SheetHeader>
        <SheetBody>
          <AddVariantForm {...props} />
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
