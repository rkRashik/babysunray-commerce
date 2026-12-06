import { invalidInput } from "../domain-error";

// Input validation for the catalogue. The same limits are enforced by CHECK constraints in src/db/schema.ts.
// Length limits are technical bounds, not merchandising policy.

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Canonical stored SKU: ASCII uppercase letters, digits, hyphen and underscore (founder-approved, Gate G.3a).
const SKU = /^[A-Z0-9_-]{1,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Canonical SKU: surrounding whitespace removed and lowercase ASCII letters uppercased, then validated.
 * Only a-z is converted (not toUpperCase()), so a Unicode letter can never turn into ASCII; it is rejected.
 */
export function normalizeSku(raw: string): string {
  if (typeof raw !== "string") throw invalidInput("sku", "must be text");
  const sku = raw.trim().replace(/[a-z]/g, (c) => c.toUpperCase());
  if (sku.length === 0) throw invalidInput("sku", "is required");
  if (!SKU.test(sku)) {
    throw invalidInput("sku", "must be 1-64 characters: letters A-Z, digits, hyphen and underscore only");
  }
  return sku;
}

/**
 * A web-address stem from a product name: lowercase ASCII letters and digits joined by single hyphens, at most 60 characters.
 * Accents are dropped; a name with no Latin letters or digits (for example a Bangla-only name) gives "product".
 */
export function slugify(name: string): string {
  const stem = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return stem || "product";
}

/** URL slug: lowercase ASCII letters and digits separated by single hyphens. */
export function validateSlug(raw: string): string {
  if (typeof raw !== "string") throw invalidInput("slug", "must be text");
  const slug = raw.trim();
  if (!SLUG.test(slug) || slug.length > 100) {
    throw invalidInput("slug", "must be 1-100 lowercase letters, digits and single hyphens");
  }
  return slug;
}

/** Optional free text: trimmed; empty or missing becomes null. */
export function optionalText(raw: string | null | undefined, field: string, maxLength: number): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") throw invalidInput(field, "must be text");
  const text = raw.trim();
  if (text.length > maxLength) throw invalidInput(field, `must be at most ${maxLength} characters`);
  return text.length === 0 ? null : text;
}

// A number on its own, optionally with a Taka sign or word: what a price looks like when typed into the wrong field.
const PRICE_LIKE = /^(৳|tk\.?|bdt|taka)?\s*[0-9০-৯][0-9০-৯,.\s]*(৳|tk\.?|bdt|taka|\/-)?$/i;

/**
 * A variant's colour: optional free text like optionalText, but never something that reads as a price ("850", "৳ 850",
 * "Tk 1,200", "৮৫০"), so a price typed into the Colour field cannot become a colour option in the shop.
 */
export const looksLikePrice = (text: string) => PRICE_LIKE.test(text.trim());

export function validateColour(raw: string | null | undefined): string | null {
  const colour = optionalText(raw, "colour", 64);
  if (colour !== null && looksLikePrice(colour)) throw invalidInput("colour", "looks like a price; enter a colour name such as Navy, or leave it empty");
  return colour;
}

/** Price in integer paisa: positive, and exact as a JavaScript number. */
export function validatePricePaisa(raw: number): number {
  if (!Number.isSafeInteger(raw) || raw <= 0) throw invalidInput("pricePaisa", "must be a positive whole number of paisa");
  return raw;
}

/** The version an edit was based on (optimistic concurrency): a positive whole number. */
export function validateVersion(raw: number): number {
  if (!Number.isSafeInteger(raw) || raw < 1 || raw > 2_147_483_647) throw invalidInput("version", "must be a positive whole number");
  return raw;
}

export const MAX_SEARCH_LENGTH = 100;

/**
 * A search term: Unicode NFC, trimmed, inner whitespace collapsed to one space. Empty means "no search".
 * Control characters (PostgreSQL text cannot even hold NUL) and terms over 100 characters are refused.
 */
export function normalizeSearch(raw: string): string | null {
  if (typeof raw !== "string") throw invalidInput("q", "must be text");
  const term = raw.normalize("NFC").trim().replace(/\s+/g, " ");
  if (/[\u0000-\u001f\u007f-\u009f]/.test(term)) throw invalidInput("q", "must not contain control characters");
  if (term.length > MAX_SEARCH_LENGTH) throw invalidInput("q", `must be at most ${MAX_SEARCH_LENGTH} characters`);
  return term.length === 0 ? null : term;
}

export function validateId(raw: string, field: string): string {
  if (typeof raw !== "string" || !UUID.test(raw)) throw invalidInput(field, "must be a UUID");
  return raw.toLowerCase();
}
