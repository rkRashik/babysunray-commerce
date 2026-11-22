"use client";

import { Wand2 } from "lucide-react";
import { useRef } from "react";
import { Field } from "../../_components/action-form";

/**
 * A SKU from the product and the variant's size and colour, in the stored form (A-Z, 0-9, hyphen; at most 64). Only a
 * suggestion for the empty field: the server still normalises, validates and refuses a SKU already in use.
 */
export function suggestSku(stem: string, size: string, colour: string): string {
  const part = (text: string, max: number) =>
    text
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, max)
      .replace(/-+$/g, "");
  return [part(stem, 28), part(size, 16), part(colour, 16)].filter(Boolean).join("-").slice(0, 64);
}

/**
 * The new-variant fields: what the variant is (size, colour), its price, then its SKU, with a button that fills the SKU
 * from the product's web address, size and colour. Labels stay plain ("Colour", "Price (BDT)") so nobody types a
 * price as a colour; the server refuses one that looks like a price anyway.
 */
export function NewVariantFields({ stem }: { stem: string }) {
  const box = useRef<HTMLDivElement>(null);
  const value = (name: string) => box.current?.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value ?? "";
  function suggest() {
    const sku = box.current?.querySelector<HTMLInputElement>('input[name="sku"]');
    if (!sku) return;
    sku.value = suggestSku(stem, value("size"), value("colour"));
    sku.dispatchEvent(new Event("input", { bubbles: true }));
    sku.focus();
  }
  return (
    <div ref={box} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field name="size" label="Size" maxLength={64} hint="For example 0-3M or 2Y." />
        <Field name="colour" label="Colour" maxLength={64} hint="A colour name, such as Navy. Empty if there is one." />
        <Field name="priceTaka" label="Price (BDT)" required inputMode="decimal" hint="In Taka, for example 850 or 850.50." />
      </div>
      <div className="space-y-2">
        <Field name="sku" label="SKU" required maxLength={64} hint="Your code for this size and colour: letters, digits, hyphen and underscore; must be unique. Cannot be changed later." />
        <button type="button" onClick={suggest} className="of-btn of-btn-line of-btn-sm">
          <Wand2 aria-hidden="true" size={16} />
          Suggest a code from the size and colour
        </button>
      </div>
    </div>
  );
}
