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
