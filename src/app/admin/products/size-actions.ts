"use server";

import { unstable_rethrow } from "next/navigation";
import { getDb } from "@/db/client";
import { pgErrorCode } from "@/db/database";
import { DomainError } from "@/modules/domain-error";
import { committedKeys } from "@/modules/idempotency/service";
import { receiveStockOnce } from "@/modules/inventory/operations";
import { addSizesOnce, MAX_NEW_SIZES, NewSizeError, type SavedSize } from "@/modules/inventory/opening-stock";
import { parseTakaToPaisa } from "@/modules/money";
import { formError, wholeNumber } from "../_lib/form";
import { requireAdmin } from "../_lib/session";

// The sizes editor's Server Actions. They answer in data instead of redirecting, because the editor has to tell three
// outcomes apart: saved, refused (nothing saved, with the reason), and unknown (the answer was lost, or the commit could not be
// confirmed). Unknown is never reported as "nothing was saved": the editor checks the committed keys, or sends the same
// request again with the same keys, which can never count stock twice.

export type SizeRow = { variantKey: string; receiptKey: string; sku: string; size: string; colour: string; price: string; quantity: string };
export type RefusedField = "size" | "colour" | "price" | "sku" | "quantity" | null;
export type SizesAnswer = { status: "saved"; saved: SavedSize[] } | { status: "refused"; message: string; row: number | null; field: RefusedField; /** An earlier version of these rows was saved after all. */ earlier?: true } | { status: "unknown" };
export type ReceiptAnswer = { status: "recorded"; onHand: number; replayed: boolean } | { status: "refused"; message: string } | { status: "unknown" };

const str = (value: unknown, max = 300): string => (typeof value === "string" ? value.slice(0, max) : "");
const record = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {});

const FIELDS: [RefusedField, string][] = [
  ["sku", "SKU"],
  ["colour", "Colour"],
  ["price", "Price"],
  ["size", "Size"],
  ["quantity", "Units received"],
];

/** The message as the Owner reads it and the field it names; null for anything but a refusal written to be shown. */
function refusal(error: unknown): { message: string; field: RefusedField } | null {
  if (!(error instanceof DomainError)) return null;
  const message = formError(error, new FormData()).error!;
  return { message, field: error.code === "SKU_TAKEN" ? "sku" : (FIELDS.find(([, label]) => message.startsWith(label))?.[0] ?? null) };
}

/** Logged without any typed value. The database did not say whether the change was kept. */
function unconfirmed(error: unknown, event: string): { status: "unknown" } {
  console.error(JSON.stringify({ level: "error", event, errorName: error instanceof Error ? error.name : typeof error, sqlState: pgErrorCode(error) ?? null }));
  return { status: "unknown" };
}

export async function saveSizesAction(input: unknown): Promise<SizesAnswer> {
  const body = record(input);
  const raw = Array.isArray(body.rows) ? body.rows.slice(0, MAX_NEW_SIZES + 1) : [];
  try {
    const principal = await requireAdmin("catalog:write");
    const rows = raw.map((value, i) => {
      const r = record(value);
      try {
        return {
          variantKey: str(r.variantKey),
          receiptKey: str(r.receiptKey),
          sku: str(r.sku),
          size: str(r.size).trim() || null,
          colour: str(r.colour).trim() || null,
          pricePaisa: parseTakaToPaisa(str(r.price)),
          // Only someone who may receive stock sends a quantity; an empty one means no receipt.
          quantity: str(r.quantity).trim() === "" ? 0 : wholeNumber(str(r.quantity), "Units received"),
        };
      } catch (error) {
        throw error instanceof DomainError ? new NewSizeError(i, error) : error;
      }
    });
    return { status: "saved", saved: await addSizesOnce(getDb(), principal, str(body.productId), rows) };
  } catch (error) {
    unstable_rethrow(error);
    // The keys belong to a first attempt that was kept after the rows were changed: "nothing was saved" would be untrue.
    if (error instanceof DomainError && error.code === "IDEMPOTENCY_KEY_REUSED")
      return { status: "refused", row: null, field: null, earlier: true, message: "Your first attempt was saved after all, before these changes. Discard these rows and reload the page to see what is recorded." };
    const refused = refusal(error);
    return refused ? { status: "refused", row: error instanceof NewSizeError ? error.row : null, ...refused } : unconfirmed(error, "admin_sizes_unconfirmed");
  }
}

export async function receiveSizeAction(input: unknown): Promise<ReceiptAnswer> {
  const body = record(input);
  try {
    const principal = await requireAdmin("stock:receive");
    const { value, replayed } = await receiveStockOnce(getDb(), principal, str(body.key), {
      sku: str(body.sku),
      quantity: wholeNumber(str(body.quantity), "Units received"),
      reason: str(body.note, 600).trim() || null,
    });
    return { status: "recorded", onHand: value.onHand, replayed };
  } catch (error) {
    unstable_rethrow(error);
    const refused = refusal(error);
    return refused ? { status: "refused", message: refused.message } : unconfirmed(error, "admin_receipt_unconfirmed");
  }
}

/** Which of these keys are recorded as done for the signed-in user. Reads only. */
export async function recordedKeysAction(input: unknown): Promise<{ recorded: string[] }> {
  const principal = await requireAdmin("stock:read");
  const keys = (Array.isArray(input) ? input : []).map((k) => str(k)).slice(0, 2 * MAX_NEW_SIZES);
  return { recorded: [...(await committedKeys(getDb(), principal.userId, keys))] };
}
