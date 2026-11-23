"use client";

import { Wand2 } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "../../_components/action-form";

/**
 * A SKU from the product and the variant's size and colour, in the stored form (A-Z, 0-9, hyphen; at most 64). Only a
 * suggestion: the server still normalises, validates and refuses a SKU already in use.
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
 * The new-variant fields: what the variant is (size, colour), its price in taka (with the taka sign in the field and a
 * number keyboard, so a price is never typed as a colour; the server refuses a colour that looks like a price anyway),
 * then its SKU. The SKU follows the size and colour as a suggestion until it is typed by hand.
 */
export function NewVariantFields({ stem }: { stem: string }) {
  const box = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  const [suggestion, setSuggestion] = useState(suggestSku(stem, "", ""));
  const input = (name: string) => box.current?.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  function follow() {
    const next = suggestSku(stem, input("size")?.value ?? "", input("colour")?.value ?? "");
    setSuggestion(next);
    const sku = input("sku");
    if (sku && !touched.current) sku.value = next;
  }
  function useSuggestion() {
    const sku = input("sku");
    if (!sku) return;
    sku.value = suggestion;
    sku.dispatchEvent(new Event("input", { bubbles: true }));
    touched.current = false;
    sku.focus();
  }
  return (
    <div
      ref={box}
      className="space-y-4"
      onInput={(e) => {
        const name = (e.target as HTMLInputElement).name;
        if (name === "sku") touched.current = true;
        if (name === "size" || name === "colour") follow();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="size" label="Size" maxLength={64} hint="For example 0-3M or 2Y." placeholder="0-3M" wide />
        <Field name="colour" label="Colour" maxLength={64} hint="A colour name. Empty if there is only one." placeholder="Natural" wide />
      </div>
      <Field name="priceTaka" label="Price (BDT)" required inputMode="decimal" prefix="৳" placeholder="850" hint="In taka, for example 850 or 850.50." />
      <div className="space-y-2">
        <Field name="sku" label="SKU" required maxLength={64} defaultValue={suggestion} hint="Your code for this size and colour: letters, digits, hyphen and underscore; must be unique. Cannot be changed later." wide />
        <Button type="button" variant="ghost" size="sm" onClick={useSuggestion} className="-ml-2">
          <Wand2 aria-hidden="true" />
          Suggest a code from the size and colour
        </Button>
      </div>
    </div>
  );
}
