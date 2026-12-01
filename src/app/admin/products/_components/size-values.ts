import type { SizeRow } from "../size-actions";
import { suggestSku } from "./suggest-sku";

// What the sizes editor holds for a row that is not saved yet, and the checks it can make before asking the server (which
// checks everything again). Pure, so it is unit tested.

/** Offered as choices only; any size can be typed. The sizes the shop already uses are offered too. */
export const SUGGESTED_SIZES = ["0-3M", "3-6M", "6-9M", "9-12M", "12-18M", "18-24M", "2-3Y", "3-4Y"];
export const MAX_UNITS = 2_147_483_647;

export type Row = {
  variantKey: string;
  receiptKey: string;
  /** "" until chosen; "none" is an answer (one size), "other" takes the typed name. */
  choice: string;
  other: string;
  colour: string;
  price: string;
  /** Empty: the suggestion is used. */
  sku: string;
  skuOpen: boolean;
  quantity: string;
};
export const NO_SIZE = "none";
export const OTHER_SIZE = "other";

export function newRow(over: Partial<Row> = {}): Row {
  return { variantKey: crypto.randomUUID(), receiptKey: crypto.randomUUID(), choice: "", other: "", colour: "", price: "", sku: "", skuOpen: false, quantity: "", ...over };
}

/** Digits typed on a Bangla keyboard, and grouping commas, become the plain digits the server reads. */
export const plainNumber = (text: string) => text.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6)).replace(/[,\s]/g, "");

export const sizeOf = (r: Row) => (r.choice === NO_SIZE ? "" : r.choice === OTHER_SIZE ? r.other.trim() : r.choice);
export const skuOf = (r: Row, stem: string) => (r.sku.trim() || suggestSku(stem, sizeOf(r), r.colour)).toUpperCase();
export const sameLabel = (a: { size: string | null; colour: string | null }, b: { size: string | null; colour: string | null }) =>
  (a.size ?? "").trim().toLowerCase() === (b.size ?? "").trim().toLowerCase() && (a.colour ?? "").trim().toLowerCase() === (b.colour ?? "").trim().toLowerCase();

/** A quantity as typed: empty, a whole number of 0 or more, or not a quantity (negative, a fraction, text, too large). */
export function units(text: string): number | "empty" | "invalid" {
  const plain = plainNumber(text);
  if (plain === "") return "empty";
  return /^\d{1,10}$/.test(plain) && Number(plain) <= MAX_UNITS ? Number(plain) : "invalid";
}

export type RowErrors = { size?: string; colour?: string; price?: string; sku?: string; quantity?: string; duplicate?: string };
type Saved = { sku: string; size: string | null; colour: string | null; status: string };

export function rowErrors(rows: Row[], i: number, saved: Saved[], stem: string, canReceive: boolean): RowErrors {
  const r = rows[i];
  const errors: RowErrors = {};
  const label = { size: sizeOf(r), colour: r.colour };
  if (r.choice === "") errors.size = "Choose a size, or No size";
  else if (r.choice === OTHER_SIZE && !r.other.trim()) errors.size = "Type the size";
  else {
    const twin = saved.find((v) => v.status === "active" && sameLabel(v, label));
    const earlier = rows.findIndex((o, j) => j < i && o.choice !== "" && sameLabel({ size: sizeOf(o), colour: o.colour }, label));
    if (twin) errors.duplicate = `Already saved as ${twin.sku}`;
    else if (earlier >= 0) errors.duplicate = `Same size and colour as new row ${earlier + 1}`;
  }
  if (/^[\d০-৯৳.,\s]+$/.test(r.colour) && r.colour.trim()) errors.colour = "A colour name, not a price";
  const price = plainNumber(r.price);
  if (price === "") errors.price = "Enter a price";
  else if (!/^\d{1,14}(\.\d{1,2})?$/.test(price) || Number(price) <= 0) errors.price = "Taka above 0, up to 2 decimals";
  const sku = skuOf(r, stem);
  if (!/^[A-Z0-9_-]{1,64}$/.test(sku)) errors.sku = "Letters, digits, hyphen or underscore only";
  else if (!errors.duplicate && (saved.some((v) => v.sku === sku) || rows.some((o, j) => j < i && skuOf(o, stem) === sku))) errors.sku = "This SKU is already used here";
  if (canReceive) {
    const n = units(r.quantity);
    if (n === "empty") errors.quantity = "Enter 0 if none yet";
    else if (n === "invalid") errors.quantity = "Whole pieces, 0 or more";
  }
  return errors;
}

/** The row as it is sent: exactly the same for every retry. */
export const toRequest = (r: Row, stem: string, canReceive: boolean): SizeRow => ({
  variantKey: r.variantKey,
  receiptKey: r.receiptKey,
  sku: skuOf(r, stem),
  size: sizeOf(r),
  colour: r.colour.trim(),
  price: plainNumber(r.price),
  quantity: canReceive ? plainNumber(r.quantity) : "",
});

/** A save or receipt whose outcome is not known yet, kept for this tab and person so a reload can finish it. Never throws. */
export const pendingStore = {
  read<T>(key: string): T | null {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? "null") as T | null;
    } catch {
      return null;
    }
  },
  write(key: string, value: unknown): void {
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage is off or full: the keys still live in the page, only a reload would lose them.
    }
  },
  clear(key: string): void {
    try {
      sessionStorage.removeItem(key);
    } catch {
      // As above.
    }
  },
};
export const sizesKey = (userId: string, productId: string) => `bs-admin:sizes:${userId}:${productId}`;
export const receiptKeyFor = (userId: string, sku: string) => `bs-admin:receipt:${userId}:${sku}`;

/** How long to wait for an answer before saying it is not known. */
export const ANSWER_MS = 20_000;
export const NO_ANSWER = Symbol("no answer");
export const answerWithin = <T>(answer: Promise<T>): Promise<T | typeof NO_ANSWER> =>
  Promise.race([answer, new Promise<typeof NO_ANSWER>((resolve) => setTimeout(() => resolve(NO_ANSWER), ANSWER_MS))]);
